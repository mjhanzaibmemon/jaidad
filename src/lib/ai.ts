// Optional AI features powered by DeepSeek (OpenAI-compatible chat API).
// Every function returns null when no API key is set or the call fails, so callers
// always have a rule-based / template fallback.
import { z } from "zod";
import type { SearchFilters } from "./nlsearch";

const BASE = (process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com/v1").replace(/\/$/, "");
const MODEL = process.env.DEEPSEEK_MODEL || "deepseek-flash"; // DeepSeek-V4.1-Flash; "deepseek-v4-pro" = smarter, slower
const TIMEOUT_MS = 45_000;

export const aiEnabled = () => Boolean(process.env.DEEPSEEK_API_KEY);
export const aiProviderLabel = () => `DeepSeek (${MODEL})`;

/**
 * One chat completion. With `schema`, the model is told to answer with JSON matching it
 * (DeepSeek json_object mode) and the caller validates the result with zod.
 */
async function ask(system: string, user: string, schema?: Record<string, unknown>): Promise<string | null> {
  const key = process.env.DEEPSEEK_API_KEY;
  if (!key) return null;
  const sys = schema
    ? `${system}\n\nRespond with ONLY a valid JSON object (no markdown) that matches this JSON schema; use null for unknown values:\n${JSON.stringify(schema)}`
    : system;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await fetch(`${BASE}/chat/completions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        body: JSON.stringify({
          model: MODEL,
          max_tokens: 1500,
          temperature: schema ? 0.2 : 0.6,
          // V4 models reason before answering by default; off = fast replies for chat/WhatsApp
          thinking: { type: "disabled" },
          ...(schema ? { response_format: { type: "json_object" } } : {}),
          messages: [{ role: "system", content: sys }, { role: "user", content: user }],
        }),
      });
      if (res.status === 429 || res.status >= 500) {
        console.warn("[ai] DeepSeek busy", res.status);
        if (attempt === 1) { await new Promise((r) => setTimeout(r, 800)); continue; }
        return null;
      }
      const json = (await res.json().catch(() => null)) as { choices?: { message?: { content?: string } }[]; error?: { message?: string } } | null;
      if (!res.ok) { console.warn("[ai] DeepSeek error", res.status, json?.error?.message); return null; }
      const text = json?.choices?.[0]?.message?.content?.trim();
      return text || null;
    } catch (err) {
      console.warn("[ai] DeepSeek request failed", err instanceof Error ? err.message : err);
      if (attempt === 2) return null;
    }
  }
  return null;
}

/** json_object mode can still wrap output in ```json fences on rare occasions. */
function parseJson(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, "").trim();
  return JSON.parse(t);
}

const FilterSchema = z.object({
  category: z.enum(["SALE", "RENT"]).nullable(),
  type: z.enum(["PLOT", "HOUSE", "FLAT", "SHOP", "OFFICE", "FILE", "FARMHOUSE", "LAND"]).nullable(),
  city: z.string().nullable(),
  area: z.string().nullable(),
  sizeMinMarla: z.number().nullable(),
  sizeMaxMarla: z.number().nullable(),
  priceMin: z.number().nullable(),
  priceMax: z.number().nullable(),
  bedrooms: z.number().nullable(),
  corner: z.boolean().nullable(),
  parkFacing: z.boolean().nullable(),
});

const nullable = (t: string | string[]) => ({ type: Array.isArray(t) ? [...t, "null"] : [t, "null"] });
const FILTER_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["category", "type", "city", "area", "sizeMinMarla", "sizeMaxMarla", "priceMin", "priceMax", "bedrooms", "corner", "parkFacing"],
  properties: {
    category: { ...nullable("string"), enum: ["SALE", "RENT", null] },
    type: { ...nullable("string"), enum: ["PLOT", "HOUSE", "FLAT", "SHOP", "OFFICE", "FILE", "FARMHOUSE", "LAND", null] },
    city: nullable("string"),
    area: nullable("string"),
    sizeMinMarla: nullable("number"),
    sizeMaxMarla: nullable("number"),
    priceMin: nullable("number"),
    priceMax: nullable("number"),
    bedrooms: nullable("integer"),
    corner: nullable("boolean"),
    parkFacing: nullable("boolean"),
  },
};

export async function aiParseQuery(query: string, knownAreas: string[]): Promise<SearchFilters | null> {
  const text = await ask(
    "You convert Pakistani real-estate search requests (English, Urdu or Roman Urdu) into filters. " +
      "Sizes are in marla (1 kanal = 20 marla, 1 marla = 225 sq ft). Prices are PKR (1 crore = 10,000,000; 1 lakh = 100,000). " +
      "'se kam'/'tak'/'under' means a maximum; 'se zyada'/'above' means a minimum. For an exact size, use +/-5%. " +
      "If an area matches one of the agency's known areas, return that exact spelling. Use null for anything not stated.",
    `Known areas: ${knownAreas.slice(0, 200).join("; ") || "(none)"}\n\nRequest: ${query}`,
    FILTER_JSON_SCHEMA,
  );
  if (!text) return null;
  try {
    const parsed = FilterSchema.parse(parseJson(text));
    const out: SearchFilters = {};
    for (const [k, v] of Object.entries(parsed)) if (v !== null) (out as Record<string, unknown>)[k] = v;
    return out;
  } catch {
    return null;
  }
}

export async function aiListingDescription(p: Record<string, unknown>, lang: "en" | "ur"): Promise<string | null> {
  return ask(
    "You write property listing ads for Pakistani portals (Zameen, Graana, OLX) and WhatsApp. " +
      "Be accurate: use only the facts given, never invent amenities, prices or legal status. " +
      "Keep it under 120 words, with a short headline line, 3-5 bullet points with emojis, and a call-to-action line. " +
      (lang === "ur" ? "Write in Urdu script." : "Write in simple English, add one Roman Urdu line at the end."),
    `Property facts (JSON): ${JSON.stringify(p)}`,
  );
}

// ---------- Document extraction ----------
const DocSchema = z.object({
  kind: z.string(),
  summary: z.string(),
  fields: z.array(z.object({ key: z.string(), label: z.string(), value: z.string().nullable(), confidence: z.number(), source: z.string().nullable() })),
  missing: z.array(z.string()),
  red_flags: z.array(z.string()),
});
export type DocExtraction = z.infer<typeof DocSchema>;

const DOC_JSON_SCHEMA = {
  type: "object", additionalProperties: false, required: ["kind", "summary", "fields", "missing", "red_flags"],
  properties: {
    kind: { type: "string", description: "CNIC | FARD | ALLOTMENT | AGREEMENT | BRIEF | OTHER" },
    summary: { type: "string", description: "3-5 line plain-language summary for the agent (Roman Urdu ok)" },
    fields: {
      type: "array",
      items: {
        type: "object", additionalProperties: false, required: ["key", "label", "value", "confidence", "source"],
        properties: { key: { type: "string" }, label: { type: "string" }, value: nullable("string"), confidence: { type: "number", description: "0-1" }, source: { ...nullable("string"), description: "exact short quote from the document that supports the value" } },
      },
    },
    missing: { type: "array", items: { type: "string" }, description: "expected details that are absent or unreadable" },
    red_flags: { type: "array", items: { type: "string" }, description: "inconsistencies or risks (mismatched names/CNIC, overwriting, expired, unusual terms)" },
  },
};

export async function aiExtractDocument(input: { kindHint: string; expected: { key: string; label: string }[]; text: string; leadContext: string }): Promise<DocExtraction | null> {
  const text = input.text.slice(0, 60_000);
  const out = await ask(
    "You extract structured data from Pakistani real-estate documents (CNIC, fard/land record, society allotment/transfer letters, sale agreements, client requirement briefs, emails). " +
      "Use ONLY what the document says — never guess. If a value is not clearly present, set it to null with confidence 0 and list it under missing. " +
      "Every non-null value must include a short exact quote from the text in `source`. Confidence: 0.9+ only when the text is explicit. " +
      "Add red_flags for things a careful agent should verify (name/CNIC mismatches between parties, figures that disagree, missing signatures/stamps mentioned, expired dates, unusual clauses).",
    `Document type hint: ${input.kindHint}\nExpected fields: ${JSON.stringify(input.expected)}\nCRM context: ${input.leadContext}\n\n--- DOCUMENT TEXT ---\n${text}`,
    DOC_JSON_SCHEMA,
  );
  if (!out) return null;
  try { return DocSchema.parse(parseJson(out)); } catch { return null; }
}

// ---------- Proposal writing ----------
const ProposalSchema = z.object({ intro: z.string(), requirement: z.string(), why: z.string(), next: z.string() });
export type ProposalAi = z.infer<typeof ProposalSchema>;

export async function aiProposalSections(input: { agencyName: string; template: string; lead: Record<string, unknown>; properties: Record<string, unknown>[]; documents: string[]; tone?: string | null }): Promise<ProposalAi | null> {
  const out = await ask(
    `You write the narrative parts of a client proposal for ${input.agencyName}, a Pakistani real estate agency. Proposal type: ${input.template}. ` +
      "Write in clear, warm professional English with an occasional Roman Urdu courtesy phrase. Use ONLY the facts given — never invent prices, discounts, " +
      "returns, possession dates, legal status or amenities. Prices and payment terms are shown elsewhere in the proposal, so do not restate numbers you are not given. " +
      "intro: 2-3 sentences addressed to the client by name. requirement: what the client asked for, as short bullet lines starting with '• '. " +
      "why: 3-5 bullet lines on why the shortlisted options fit, each tied to a stated fact. next: 2 sentences with a clear next step (visit / token) — no pressure tactics." +
      (input.tone ? ` Agency style: ${input.tone}` : ""),
    `Client: ${JSON.stringify(input.lead)}\nShortlisted properties: ${JSON.stringify(input.properties)}\nFrom client documents: ${JSON.stringify(input.documents)}`,
    { type: "object", additionalProperties: false, required: ["intro", "requirement", "why", "next"], properties: { intro: { type: "string" }, requirement: { type: "string" }, why: { type: "string" }, next: { type: "string" } } },
  );
  if (!out) return null;
  try { return ProposalSchema.parse(parseJson(out)); } catch { return null; }
}

// ---------- WhatsApp AI sales assistant (one turn) ----------
const BotSchema = z.object({
  reply: z.string(),
  handoff: z.boolean(),
  handoff_reason: z.string().nullable(),
  lead: z.object({
    name: z.string().nullable(),
    purpose: z.enum(["BUY", "SELL", "RENT", "RENT_OUT", "INVEST"]).nullable(),
    propertyType: z.enum(["PLOT", "HOUSE", "FLAT", "SHOP", "OFFICE", "FILE", "FARMHOUSE", "LAND"]).nullable(),
    city: z.string().nullable(),
    area: z.string().nullable(),
    sizeMarla: z.number().nullable(),
    budgetMax: z.number().nullable(),
    temperature: z.enum(["HOT", "WARM", "COLD"]).nullable(),
    visitRequested: z.boolean().nullable(),
  }),
});
export type BotTurn = z.infer<typeof BotSchema>;

const BOT_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["reply", "handoff", "handoff_reason", "lead"],
  properties: {
    reply: { type: "string" },
    handoff: { type: "boolean" },
    handoff_reason: nullable("string"),
    lead: {
      type: "object",
      additionalProperties: false,
      required: ["name", "purpose", "propertyType", "city", "area", "sizeMarla", "budgetMax", "temperature", "visitRequested"],
      properties: {
        name: nullable("string"),
        purpose: { ...nullable("string"), enum: ["BUY", "SELL", "RENT", "RENT_OUT", "INVEST", null] },
        propertyType: { ...nullable("string"), enum: ["PLOT", "HOUSE", "FLAT", "SHOP", "OFFICE", "FILE", "FARMHOUSE", "LAND", null] },
        city: nullable("string"),
        area: nullable("string"),
        sizeMarla: nullable("number"),
        budgetMax: nullable("number"),
        temperature: { ...nullable("string"), enum: ["HOT", "WARM", "COLD", null] },
        visitRequested: nullable("boolean"),
      },
    },
  },
};

export async function aiBotTurn(input: {
  agencyName: string; city: string; tone?: string | null;
  history: { from: "customer" | "agency"; text: string }[];
  knownLead: Record<string, unknown>;
  inventory: Record<string, unknown>[];
}): Promise<BotTurn | null> {
  const system =
    `You are the WhatsApp sales assistant of ${input.agencyName}, a real estate agency in ${input.city}, Pakistan. ` +
    "Reply in the customer's own style: Roman Urdu by default, Urdu script if they write Urdu, English if they write English. " +
    "Goals, in order: answer politely, understand the requirement (buy/rent, area, size in marla/kanal, budget, timeline), " +
    "suggest up to 3 options ONLY from the inventory list given (size, area, price in lakh/crore), and offer a site visit or call. " +
    "Ask at most one question per message. Keep replies under 70 words. " +
    "Never invent properties, prices, discounts, legal status, possession dates or guarantees. Never ask for CNIC, card or bank details. " +
    "Set handoff=true (and say a team member will call shortly) when the customer asks to talk to a person, wants to negotiate price, " +
    "confirms a visit time, wants to pay/token, complains, or asks anything you cannot answer from the facts given. " +
    "Fill `lead` with what the customer has said so far (convert kanal to marla x20; budget in PKR: 1 crore = 10,000,000, 1 lakh = 100,000); null if unknown. " +
    "temperature HOT = ready to visit/buy soon with budget, COLD = just browsing." +
    (input.tone ? ` Agency instructions: ${input.tone}` : "");
  const user =
    `Known lead details: ${JSON.stringify(input.knownLead)}\n` +
    `Available inventory (only these may be offered): ${JSON.stringify(input.inventory)}\n\n` +
    `Conversation so far (oldest first):\n${input.history.map((m) => `${m.from === "customer" ? "Customer" : "Agency"}: ${m.text}`).join("\n")}\n\n` +
    "Write the agency's next WhatsApp message.";
  const text = await ask(system, user, BOT_JSON_SCHEMA);
  if (!text) return null;
  try {
    return BotSchema.parse(parseJson(text));
  } catch {
    return null;
  }
}

export async function aiLeadReply(lead: Record<string, unknown>, matches: Record<string, unknown>[], agencyName: string): Promise<string | null> {
  return ask(
    `You are a polite sales assistant for ${agencyName}, a Pakistani real estate agency. ` +
      "Draft one WhatsApp reply in the same language style the lead used (Roman Urdu by default). " +
      "Greet by name, confirm their requirement, mention up to 3 matching options with size, area and price in lakh/crore, " +
      "and ask one question to qualify them (budget, timeline or visit time). Under 90 words. No false promises.",
    `Lead: ${JSON.stringify(lead)}\nMatching inventory: ${JSON.stringify(matches)}`,
  );
}
