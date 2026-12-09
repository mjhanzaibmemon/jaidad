"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { isManager, requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { nextAgent } from "@/lib/matching";
import { toMarla } from "@/lib/format";
import { parseAmount } from "@/lib/parse";
import { emitSafe } from "@/lib/workflows";

function leadData(form: FormData) {
  const num = (k: string) => parseAmount(String(form.get(k) || ""));
  const sizeUnit = String(form.get("sizeUnit") || "MARLA");
  const sizeMin = num("sizeMin");
  const sizeMax = num("sizeMax");
  const follow = String(form.get("nextFollowUp") || "");
  return {
    name: String(form.get("name") || "").trim(),
    phone: String(form.get("phone") || "").trim(),
    email: String(form.get("email") || "").trim() || null,
    cnic: String(form.get("cnic") || "").trim() || null,
    source: String(form.get("source") || "WALK_IN"),
    temperature: String(form.get("temperature") || "WARM"),
    purpose: String(form.get("purpose") || "BUY"),
    propertyType: String(form.get("propertyType") || "") || null,
    city: String(form.get("city") || "") || null,
    area: String(form.get("area") || "").trim() || null,
    sizeMin: sizeMin != null ? toMarla(sizeMin, sizeUnit) : null,
    sizeMax: sizeMax != null ? toMarla(sizeMax, sizeUnit) : null,
    budgetMin: num("budgetMin"),
    budgetMax: num("budgetMax"),
    notes: String(form.get("notes") || "").trim() || null,
    overseas: form.get("overseas") === "on",
    country: String(form.get("country") || "").trim() || null,
    timezone: String(form.get("timezone") || "").trim() || null,
    nextFollowUp: follow ? new Date(follow) : null,
  };
}

export async function createLead(form: FormData) {
  const user = await requireUser();
  const data = leadData(form);
  if (!data.name || !data.phone) redirect("/leads/new?error=Naam%20aur%20phone%20zaroori%20hain");

  // duplicate check within agency (same phone)
  const digits = data.phone.replace(/\D/g, "").slice(-10);
  const dup = await db.lead.findFirst({ where: { agencyId: user.agencyId, phone: { contains: digits } } });
  if (dup) {
    await db.activity.create({ data: { agencyId: user.agencyId, leadId: dup.id, userId: user.id, type: "SYSTEM", body: `Duplicate inquiry again via ${data.source}` } });
    redirect(`/leads/${dup.id}?dup=1`);
  }

  let assignedId = String(form.get("assignedId") || "") || null;
  if (!assignedId) assignedId = user.role === "AGENT" ? user.id : (await nextAgent(user.agencyId))?.id ?? user.id;

  const lead = await db.lead.create({
    data: { ...data, agencyId: user.agencyId, assignedId, nextFollowUp: data.nextFollowUp ?? new Date(Date.now() + 2 * 3600_000) },
  });
  await db.activity.create({ data: { agencyId: user.agencyId, leadId: lead.id, userId: user.id, type: "SYSTEM", body: `Lead created (${data.source})` } });
  await audit(user, "CREATE", "Lead", lead.id, lead.name);
  await emitSafe("lead.created", user.agencyId, lead.id, { source: lead.source });
  redirect(`/leads/${lead.id}`);
}

export async function updateLead(id: string, form: FormData) {
  const user = await requireUser();
  const lead = await db.lead.findFirst({ where: { id, agencyId: user.agencyId } });
  if (!lead) redirect("/leads");
  const data = leadData(form);
  // agents cannot read the real phone when masking is on, so keep it unless provided by a manager
  if (!isManager(user) && user.maskNumbers) data.phone = lead.phone;
  const assignedId = isManager(user) ? String(form.get("assignedId") || "") || lead.assignedId : lead.assignedId;
  await db.lead.update({ where: { id }, data: { ...data, assignedId } });
  await audit(user, "UPDATE", "Lead", id, data.name);
  revalidatePath(`/leads/${id}`);
  redirect(`/leads/${id}`);
}

export async function setLeadStage(id: string, stage: string, lostReason?: string) {
  const user = await requireUser();
  const lead = await db.lead.findFirst({ where: { id, agencyId: user.agencyId } });
  if (!lead) return;
  await db.lead.update({ where: { id }, data: { stage, lostReason: stage === "LOST" ? lostReason ?? lead.lostReason : null } });
  await db.activity.create({ data: { agencyId: user.agencyId, leadId: id, userId: user.id, type: "STAGE", body: `Stage: ${lead.stage} → ${stage}` } });
  revalidatePath("/leads");
  revalidatePath(`/leads/${id}`);
  revalidatePath("/leads/pipeline");
}

export async function stageFromForm(id: string, form: FormData) {
  await setLeadStage(id, String(form.get("stage")), String(form.get("lostReason") || "") || undefined);
}

export async function addActivity(id: string, form: FormData) {
  const user = await requireUser();
  const lead = await db.lead.findFirst({ where: { id, agencyId: user.agencyId } });
  if (!lead) return;
  const body = String(form.get("body") || "").trim();
  const type = String(form.get("type") || "NOTE");
  const follow = String(form.get("nextFollowUp") || "");
  if (body) await db.activity.create({ data: { agencyId: user.agencyId, leadId: id, userId: user.id, type, body } });
  await db.lead.update({
    where: { id },
    data: {
      lastContactAt: ["CALL", "WHATSAPP", "VISIT", "MEETING"].includes(type) ? new Date() : lead.lastContactAt,
      nextFollowUp: follow ? new Date(follow) : lead.nextFollowUp,
      stage: lead.stage === "NEW" && ["CALL", "WHATSAPP"].includes(type) ? "CONTACTED" : type === "VISIT" && ["NEW", "CONTACTED"].includes(lead.stage) ? "VISIT" : lead.stage,
    },
  });
  revalidatePath(`/leads/${id}`);
}

export async function logWhatsApp(leadId: string, body: string) {
  const user = await requireUser();
  const lead = await db.lead.findFirst({ where: { id: leadId, agencyId: user.agencyId } });
  if (!lead) return;
  await db.message.create({ data: { agencyId: user.agencyId, leadId, to: lead.phone, body, status: "OPENED_LINK", category: "SERVICE" } });
  await db.activity.create({ data: { agencyId: user.agencyId, leadId, userId: user.id, type: "WHATSAPP", body: body.slice(0, 500) } });
  await db.lead.update({ where: { id: leadId }, data: { lastContactAt: new Date(), stage: lead.stage === "NEW" ? "CONTACTED" : lead.stage } });
  revalidatePath(`/leads/${leadId}`);
}

export async function deleteLead(id: string) {
  const user = await requireUser();
  if (!isManager(user)) return;
  await db.lead.deleteMany({ where: { id, agencyId: user.agencyId } });
  await audit(user, "DELETE", "Lead", id);
  redirect("/leads");
}

/** CSV import: name,phone,source,area,purpose,budget,notes (header row required) */
export async function importLeads(form: FormData) {
  const user = await requireUser();
  const file = form.get("file") as File | null;
  if (!file || file.size === 0) redirect("/leads/import?error=File%20select%20karein");
  const text = await file.text();
  const rows = text.split(/\r?\n/).filter((l) => l.trim());
  const header = rows.shift()!.toLowerCase().split(",").map((h) => h.trim());
  const idx = (k: string) => header.findIndex((h) => h.includes(k));
  let created = 0, skipped = 0;
  for (const row of rows) {
    const cols = row.split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
    const name = cols[idx("name")] ?? "";
    const phone = cols[idx("phone")] ?? cols[idx("mobile")] ?? "";
    if (!name || !phone) { skipped++; continue; }
    const digits = phone.replace(/\D/g, "").slice(-10);
    if (await db.lead.findFirst({ where: { agencyId: user.agencyId, phone: { contains: digits } } })) { skipped++; continue; }
    const agent = await nextAgent(user.agencyId);
    const src = (cols[idx("source")] || "OTHER").toUpperCase().replace(/\s+/g, "_");
    const imported = await db.lead.create({
      data: {
        agencyId: user.agencyId,
        assignedId: agent?.id ?? user.id,
        name, phone,
        source: src,
        area: idx("area") >= 0 ? cols[idx("area")] || null : null,
        purpose: idx("purpose") >= 0 ? (cols[idx("purpose")] || "BUY").toUpperCase() : "BUY",
        budgetMax: idx("budget") >= 0 ? parseAmount(cols[idx("budget")]) : null,
        notes: idx("note") >= 0 ? cols[idx("note")] || null : null,
        nextFollowUp: new Date(Date.now() + 3600_000),
      },
    });
    await emitSafe("lead.created", user.agencyId, imported.id, { source: imported.source });
    created++;
  }
  await audit(user, "IMPORT", "Lead", undefined, `${created} created, ${skipped} skipped`);
  redirect(`/leads?imported=${created}&skipped=${skipped}`);
}
