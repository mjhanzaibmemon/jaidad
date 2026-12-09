// Document pipeline: store file -> extract text (PDF / DOCX / TXT) -> AI structured extraction
// (with rule-based fallback) -> fill empty lead fields -> emit "document.processed".
import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import { db } from "./db";
import { aiEnabled, aiExtractDocument, type DocExtraction } from "./ai";
import { parseQuery } from "./nlsearch";
import { emitSafe } from "./workflows";

// built dynamically so the bundler does not trace (and copy) customer files into the build output
const DEFAULT_DIR = ["up", "loads"].join("");
const runtimeCwd = (globalThis as unknown as { process: { cwd(): string } }).process["cwd"]();
export const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(runtimeCwd, DEFAULT_DIR);
export const MAX_DOC_BYTES = 10 * 1024 * 1024;
export const ALLOWED_MIME: Record<string, string> = {
  "application/pdf": "pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "text/plain": "txt",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export const DOC_KINDS: Record<string, { label: string; expected: { key: string; label: string }[] }> = {
  CNIC: { label: "CNIC / NICOP", expected: [{ key: "name", label: "Name" }, { key: "father_name", label: "Father / husband name" }, { key: "cnic", label: "CNIC number" }, { key: "dob", label: "Date of birth" }, { key: "expiry", label: "Expiry date" }, { key: "address", label: "Address" }] },
  FARD: { label: "Fard / land record", expected: [{ key: "mauza", label: "Mauza" }, { key: "khewat", label: "Khewat / khatooni no." }, { key: "owners", label: "Owner(s)" }, { key: "share", label: "Owner share" }, { key: "area", label: "Area (kanal/marla)" }, { key: "issue_date", label: "Issue date" }] },
  ALLOTMENT: { label: "Allotment / transfer letter", expected: [{ key: "member", label: "Member name" }, { key: "cnic", label: "Member CNIC" }, { key: "membership_no", label: "Membership no." }, { key: "plot_no", label: "Plot / file no." }, { key: "size", label: "Size" }, { key: "block", label: "Block / phase" }, { key: "society", label: "Society" }, { key: "date", label: "Letter date" }] },
  AGREEMENT: { label: "Sale / rent agreement", expected: [{ key: "buyer", label: "Buyer / tenant" }, { key: "seller", label: "Seller / landlord" }, { key: "property", label: "Property" }, { key: "price", label: "Price / rent" }, { key: "token", label: "Token / advance" }, { key: "payment_terms", label: "Payment terms" }, { key: "dates", label: "Key dates" }, { key: "witnesses", label: "Witnesses" }] },
  BRIEF: { label: "Client requirement / email", expected: [{ key: "purpose", label: "Buy / rent / invest" }, { key: "area", label: "Preferred area" }, { key: "size", label: "Size" }, { key: "budget", label: "Budget" }, { key: "timeline", label: "Timeline" }, { key: "financing", label: "Payment / financing" }, { key: "must_haves", label: "Must-haves" }] },
  OTHER: { label: "Other", expected: [{ key: "parties", label: "Parties" }, { key: "amounts", label: "Amounts" }, { key: "dates", label: "Dates" }] },
};

export async function storeFile(id: string, buf: Buffer, ext: string) {
  await mkdir(UPLOAD_DIR, { recursive: true });
  const key = `${id}.${ext}`;
  await writeFile(path.join(UPLOAD_DIR, key), buf);
  return key;
}

export const readStored = (key: string) => readFile(path.join(UPLOAD_DIR, path.basename(key)));

export async function extractText(buf: Buffer, mime: string): Promise<string | null> {
  if (mime === "application/pdf") {
    const { getDocumentProxy, extractText } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(buf));
    const { text } = await extractText(pdf, { mergePages: true });
    return text?.trim() || null;
  }
  if (mime.endsWith("wordprocessingml.document")) {
    const mammoth = await import("mammoth");
    const r = await mammoth.extractRawText({ buffer: buf });
    return r.value?.trim() || null;
  }
  if (mime === "text/plain") return buf.toString("utf8").trim() || null;
  return null; // images / scans need OCR
}

/** Offline extraction: patterns that are reliable without an AI model. */
function ruleExtract(kind: string, text: string): DocExtraction {
  const fields: DocExtraction["fields"] = [];
  const add = (key: string, label: string, m: RegExpMatchArray | null, i = 0) => m && fields.push({ key, label, value: m[i].trim(), confidence: 0.7, source: m[0].slice(0, 80) });
  add("cnic", "CNIC number", text.match(/\b\d{5}-\d{7}-\d\b/));
  add("phone", "Phone", text.match(/\b(?:\+92|0)3\d{2}[- ]?\d{7}\b/));
  add("email", "Email", text.match(/[\w.+-]+@[\w-]+\.[\w.]+/));
  add("amount", "Amount", text.match(/(?:Rs\.?|PKR)\s?[\d,]+(?:\.\d+)?(?:\s?(?:lakh|crore|million))?/i));
  add("size", "Size", text.match(/\b\d+(?:\.\d+)?\s?(?:marla|kanal|sq\.?\s?ft|sq\.?\s?yd)\b/i));
  add("date", "Date", text.match(/\b\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}\b/));
  const f = parseQuery(text.slice(0, 2000));
  if (f.area) fields.push({ key: "area", label: "Area", value: f.area, confidence: 0.6, source: null });
  const have = new Set(fields.map((x) => x.key));
  const missing = (DOC_KINDS[kind] ?? DOC_KINDS.OTHER).expected.filter((e) => !have.has(e.key)).map((e) => e.label);
  return { kind, summary: text.replace(/\s+/g, " ").slice(0, 400) + (text.length > 400 ? "…" : ""), fields, missing, red_flags: [] };
}

// Order matters: many documents *mention* a CNIC number, so the CNIC card itself is checked last.
function guessKind(text: string, name: string) {
  const t = (text.slice(0, 3000) + " " + name).toLowerCase();
  if (/allot|membership no|transfer letter|balloting|provisional|possession letter/.test(t)) return "ALLOTMENT";
  if (/fard|khewat|khatooni|mauza|jamabandi|intiqal|mutation/.test(t)) return "FARD";
  if (/agreement|bayana|vendor|vendee|tenancy|lessor|lessee|sale deed/.test(t)) return "AGREEMENT";
  if (/requirement|looking for|looking to|budget|chahiye|interested|subject:/.test(t)) return "BRIEF";
  if (/identity card|nadra|date of expiry|national identity/.test(t)) return "CNIC";
  return "OTHER";
}

/** AI may answer "Allotment letter", "SALE_AGREEMENT"… — map it to our keys. */
function normalizeKind(k: string | undefined, fallback: string) {
  const u = (k ?? "").toUpperCase();
  if (DOC_KINDS[u]) return u === "OTHER" && fallback !== "OTHER" ? fallback : u;
  if (/ALLOT|MEMBERSHIP|TRANSFER/.test(u)) return "ALLOTMENT";
  if (/FARD|LAND|MUTATION/.test(u)) return "FARD";
  if (/AGREE|DEED|TENANCY|LEASE/.test(u)) return "AGREEMENT";
  if (/BRIEF|REQUIRE|EMAIL/.test(u)) return "BRIEF";
  if (/CNIC|IDENTITY|NICOP/.test(u)) return "CNIC";
  return fallback;
}

export async function processDocument(docId: string) {
  const doc = await db.document.findUnique({ where: { id: docId } });
  if (!doc) return;
  await db.document.update({ where: { id: docId }, data: { status: "PROCESSING", error: null } });
  try {
    const buf = await readStored(doc.path);
    const text = await extractText(buf, doc.mime);
    if (!text || text.length < 20) {
      await db.document.update({ where: { id: docId }, data: { status: "NEEDS_OCR", processedAt: new Date(), missing: JSON.stringify(["Text nahi mila — scan/photo hai, OCR chahiye"]) } });
      return;
    }
    const kind = doc.kind === "AUTO" ? guessKind(text, doc.name) : doc.kind;
    const lead = doc.leadId ? await db.lead.findUnique({ where: { id: doc.leadId } }) : null;
    const ctx = lead ? `Lead ${lead.name}, CNIC ${lead.cnic ?? "?"}, wants ${lead.purpose} ${lead.propertyType ?? ""} in ${lead.area ?? "?"}` : "none";
    const ai = aiEnabled() ? await aiExtractDocument({ kindHint: kind, expected: (DOC_KINDS[kind] ?? DOC_KINDS.OTHER).expected, text, leadContext: ctx }) : null;
    const x = ai ?? ruleExtract(kind, text);
    const finalKind = normalizeKind(x.kind, kind);

    // CNIC mismatch is a classic fraud signal — check it ourselves, not only via AI
    const flags = [...x.red_flags];
    const docCnic = x.fields.find((f) => f.key === "cnic" && f.value)?.value;
    if (lead?.cnic && docCnic && docCnic.replace(/\D/g, "") !== lead.cnic.replace(/\D/g, "") && finalKind === "CNIC") flags.push(`CNIC ${docCnic} lead ke CNIC ${lead.cnic} se match nahi karta`);

    await db.document.update({
      where: { id: docId },
      data: { kind: finalKind, status: "DONE", text: text.slice(0, 100_000), summary: x.summary + (ai ? "" : "\n(rule-based — AI key ke saath behtar)"), fields: JSON.stringify(x.fields), missing: JSON.stringify(x.missing), flags: JSON.stringify(flags), processedAt: new Date() },
    });

    // fill only EMPTY lead fields from a requirement brief / CNIC (never overwrite what a person typed)
    if (lead) {
      const val = (k: string) => x.fields.find((f) => f.key === k && f.value && f.confidence >= 0.6)?.value ?? null;
      const upd: Record<string, unknown> = {};
      if (!lead.cnic && val("cnic")) upd.cnic = val("cnic");
      if (!lead.email && val("email")) upd.email = val("email");
      if (finalKind === "BRIEF") {
        const f = parseQuery([val("area"), val("size"), val("budget"), val("purpose")].filter(Boolean).join(" "));
        if (!lead.area && f.area) upd.area = f.area;
        if (!lead.budgetMax && f.priceMax) upd.budgetMax = f.priceMax;
        if (!lead.sizeMax && f.sizeMaxMarla) { upd.sizeMin = f.sizeMinMarla; upd.sizeMax = f.sizeMaxMarla; }
      }
      if (Object.keys(upd).length) await db.lead.update({ where: { id: lead.id }, data: upd });
      await db.activity.create({ data: { agencyId: doc.agencyId, leadId: lead.id, type: "SYSTEM", body: `📄 ${doc.name} process hua (${DOC_KINDS[finalKind]?.label ?? finalKind})${Object.keys(upd).length ? ` — lead mein bhara: ${Object.keys(upd).join(", ")}` : ""}${x.missing.length ? ` — missing: ${x.missing.join(", ")}` : ""}` } });
    }
    await emitSafe("document.processed", doc.agencyId, doc.id, { leadId: doc.leadId, name: doc.name, kind: finalKind, missing: x.missing, flags });
  } catch (e) {
    await db.document.update({ where: { id: docId }, data: { status: "FAILED", error: e instanceof Error ? e.message.slice(0, 300) : "failed" } });
  }
}
