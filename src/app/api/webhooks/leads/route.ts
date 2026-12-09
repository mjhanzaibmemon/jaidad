import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { nextAgent } from "@/lib/matching";
import { parseQuery } from "@/lib/nlsearch";
import { emitSafe } from "@/lib/workflows";

const SOURCES = new Set(["ZAMEEN", "GRAANA", "OLX", "FACEBOOK", "INSTAGRAM", "WEBSITE", "WHATSAPP", "WALK_IN", "REFERRAL", "OTHER"]);

/**
 * POST /api/webhooks/leads
 * Header: x-api-key: <agency api key>   (or ?key=)
 * Body (JSON or form): { name, phone, email?, source?, message?, area?, city?, budget? }
 * Also accepts Facebook-style { full_name, phone_number } field names.
 */
export async function POST(req: Request) {
  const url = new URL(req.url);
  const key = req.headers.get("x-api-key") ?? url.searchParams.get("key");
  if (!key) return NextResponse.json({ error: "missing api key" }, { status: 401 });
  const agency = await db.agency.findUnique({ where: { apiKey: key } });
  if (!agency) return NextResponse.json({ error: "invalid api key" }, { status: 401 });

  let body: Record<string, unknown> = {};
  const ct = req.headers.get("content-type") ?? "";
  try {
    body = ct.includes("application/json") ? await req.json() : Object.fromEntries(await req.formData());
  } catch {
    return NextResponse.json({ error: "invalid body" }, { status: 400 });
  }
  const s = (k: string) => (body[k] == null ? "" : String(body[k]).trim());
  const name = s("name") || s("full_name") || "Unknown";
  const phone = s("phone") || s("phone_number") || s("mobile");
  if (!phone) return NextResponse.json({ error: "phone required" }, { status: 400 });

  const message = s("message") || s("notes") || s("inquiry");
  const f = parseQuery(`${message} ${s("area")} ${s("city")} ${s("budget")}`);
  const source = SOURCES.has(s("source").toUpperCase()) ? s("source").toUpperCase() : "WEBSITE";

  const digits = phone.replace(/\D/g, "").slice(-10);
  const dup = await db.lead.findFirst({ where: { agencyId: agency.id, phone: { contains: digits } } });
  if (dup) {
    await db.activity.create({ data: { agencyId: agency.id, leadId: dup.id, type: "SYSTEM", body: `Repeat inquiry via ${source}: ${message}`.slice(0, 1000) } });
    await db.lead.update({ where: { id: dup.id }, data: { nextFollowUp: new Date(), temperature: "HOT" } });
    return NextResponse.json({ ok: true, duplicate: true, leadId: dup.id });
  }

  const agent = await nextAgent(agency.id);
  const lead = await db.lead.create({
    data: {
      agencyId: agency.id,
      assignedId: agent?.id ?? null,
      name, phone, email: s("email") || null, source,
      purpose: f.category === "RENT" ? "RENT" : "BUY",
      propertyType: f.type ?? null,
      city: f.city ?? (s("city") || null),
      area: f.area ?? (s("area") || null),
      sizeMin: f.sizeMinMarla ?? null,
      sizeMax: f.sizeMaxMarla ?? null,
      budgetMin: f.priceMin ?? null,
      budgetMax: f.priceMax ?? null,
      notes: message || null,
      nextFollowUp: new Date(), // speed-to-lead: call now
    },
  });
  await db.activity.create({ data: { agencyId: agency.id, leadId: lead.id, type: "SYSTEM", body: `Lead received via ${source} webhook${agent ? `, assigned to ${agent.name}` : ""}` } });
  await emitSafe("lead.created", agency.id, lead.id, { source });
  return NextResponse.json({ ok: true, leadId: lead.id, assignedTo: agent?.name ?? null });
}
