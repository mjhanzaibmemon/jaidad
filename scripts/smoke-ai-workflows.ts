// Smoke test for documents -> AI extraction -> workflows -> sequences -> proposal draft.
// Run: npx tsx --env-file=.env scripts/smoke-ai-workflows.ts   (uses the real AI key if set; writes demo rows)
import { db } from "../src/lib/db";
import { createId } from "../src/lib/id";
import { processDocument, storeFile } from "../src/lib/documents";
import { emit } from "../src/lib/workflows";
import { buildSections } from "../src/lib/proposals";
import { matchesForLead } from "../src/lib/matching";

function makePdf(lines: string[]) {
  const content = `BT /F1 11 Tf 50 780 Td 14 TL ${lines.map((l) => `(${l.replace(/[()\\]/g, "")}) Tj T*`).join(" ")} ET`;
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("")}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, "latin1");
}

async function upload(agencyId: string, leadId: string, name: string, mime: string, ext: string, buf: Buffer) {
  const id = createId();
  const path = await storeFile(id, buf, ext);
  await db.document.create({ data: { id, agencyId, leadId, name, mime, size: buf.length, path, uploadedBy: "smoke-test" } });
  const t = Date.now();
  await processDocument(id);
  const d = (await db.document.findUnique({ where: { id } }))!;
  console.log(`\n=== ${name} → ${d.status} / ${d.kind} (${Date.now() - t} ms)`);
  console.log("summary:", d.summary?.slice(0, 300));
  console.log("fields:", (JSON.parse(d.fields ?? "[]") as { label: string; value: string; confidence: number }[]).map((f) => `${f.label}=${f.value} (${Math.round(f.confidence * 100)}%)`).join(" | "));
  console.log("missing:", d.missing, "flags:", d.flags);
}

async function main() {
  const agency = (await db.agency.findFirst({ where: { name: "Al-Noor Estate & Builders" } }))!;
  const A = agency.id;
  const lead = (await db.lead.findFirst({ where: { agencyId: A, name: "Ahmed Raza" } }))!;
  await db.lead.update({ where: { id: lead.id }, data: { cnic: "35202-1234567-1" } });

  await upload(A, lead.id, "allotment-letter.pdf", "application/pdf", "pdf", makePdf([
    "DEFENCE HOUSING AUTHORITY LAHORE - ALLOTMENT LETTER",
    "Membership No: DHA-P6-44812     Date: 12-03-2026",
    "Member Name: Ahmed Raza  S/O Muhammad Raza",
    "CNIC: 35202-7654321-9",
    "Plot No: 412, Block C, Phase 6, Size: 10 Marla (Corner)",
    "This allotment is subject to clearance of all dues and NDC before transfer.",
  ]));

  await upload(A, lead.id, "client-email.txt", "text/plain", "txt", Buffer.from(
    "Subject: Plot requirement\n\nHi, I am Ahmed Raza, currently in Dubai. Looking to buy a 10 marla plot in DHA Phase 6 Lahore, preferably corner or park facing. " +
      "Budget around 3 crore, can pay 50% upfront and rest in 3 months. Want to close before March. Please share options with documents. Email: ahmed.raza@example.com",
  ));

  // new lead -> workflow 'auto-nurture' -> sequence enrollment -> day-0 step
  const nl = await db.lead.create({ data: { agencyId: A, name: "Smoke Test Lead", phone: "03007770011", source: "ZAMEEN", area: "Bahria Town", budgetMax: 1.2e7, nextFollowUp: new Date() } });
  await emit("lead.created", A, nl.id, { source: "ZAMEEN" });
  const enr = await db.sequenceEnrollment.findMany({ where: { leadId: nl.id }, include: { sequence: true } });
  console.log("\n=== enrollments:", enr.map((e) => `${e.sequence.name} step ${e.step} ${e.status}`));
  console.log("tasks for new lead:", (await db.task.findMany({ where: { leadId: nl.id } })).map((t) => t.title.slice(0, 90)));

  // proposal draft with AI
  const fresh = (await db.lead.findUnique({ where: { id: lead.id } }))!;
  const matches = await matchesForLead(A, fresh);
  const t = Date.now();
  const { sections, usedAi } = await buildSections(A, fresh, "SALE", matches.slice(0, 3) as never, new Date(Date.now() + 7 * 86_400_000), { downPct: 25, count: 12, quarterly: false });
  console.log(`\n=== proposal (${usedAi ? "AI" : "fallback"}, ${Date.now() - t} ms)`);
  for (const s of sections) console.log(`[${s.ai ? "AI" : "data"}] ${s.title}:\n${s.key === "options" ? JSON.stringify(s.data).slice(0, 200) : s.body.slice(0, 400)}\n`);

  console.log("=== workflow runs:", (await db.workflowRun.findMany({ where: { agencyId: A }, orderBy: { createdAt: "asc" } })).map((r) => `${r.workflow}:${r.status}${r.detail ? " (" + r.detail.slice(0, 60) + ")" : ""}`));
}

main().finally(() => db.$disconnect());
