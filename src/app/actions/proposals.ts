"use server";

import { randomBytes } from "crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { isManager, requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { buildSections, parseSections, TEMPLATES } from "@/lib/proposals";
import { appUrl } from "@/lib/payments";
import { sendEmail } from "@/lib/email";
import { emitSafe } from "@/lib/workflows";
import { enroll, ensureDefaultSequences } from "@/lib/sequences";

async function loadLead(leadId: string) {
  const user = await requireUser();
  const lead = await db.lead.findFirst({ where: { id: leadId, agencyId: user.agencyId, ...(isManager(user) ? {} : { assignedId: user.id }) } });
  return { user, lead };
}

async function loadProposal(id: string) {
  const user = await requireUser();
  const p = await db.proposal.findFirst({ where: { id, agencyId: user.agencyId } });
  if (p && !isManager(user)) {
    const lead = await db.lead.findUnique({ where: { id: p.leadId }, select: { assignedId: true } });
    if (lead?.assignedId !== user.id) return { user, p: null };
  }
  return { user, p };
}

export async function createProposal(leadId: string, form: FormData) {
  const { user, lead } = await loadLead(leadId);
  if (!lead) return;
  const template = TEMPLATES[String(form.get("template"))] ? String(form.get("template")) : "SALE";
  const ids = form.getAll("propertyIds").map(String).slice(0, 5);
  const props = await db.property.findMany({ where: { id: { in: ids }, OR: [{ agencyId: user.agencyId }, { sharedOnMarket: true }] } });
  const validUntil = new Date(Date.now() + (parseInt(String(form.get("validDays") || "7")) || 7) * 86_400_000);
  const plan = { downPct: parseFloat(String(form.get("downPct") || "25")) || 25, count: parseInt(String(form.get("count") || "12")) || 12, quarterly: form.get("quarterly") === "on" };
  const { sections, usedAi } = await buildSections(user.agencyId, lead, template, props, validUntil, plan);
  const p = await db.proposal.create({
    data: {
      agencyId: user.agencyId, leadId, template, title: `${TEMPLATES[template].name} — ${lead.name}`, sections: JSON.stringify(sections),
      propertyIds: JSON.stringify(props.map((x) => x.id)), token: randomBytes(18).toString("base64url"), validUntil, createdBy: user.name,
    },
  });
  await db.activity.create({ data: { agencyId: user.agencyId, leadId, userId: user.id, type: "SYSTEM", body: `📝 Proposal draft bana (${usedAi ? "AI" : "template"}): ${p.title}` } });
  await audit(user, "CREATE", "Proposal", p.id, p.title);
  redirect(`/proposals/${p.id}`);
}

export async function saveSections(id: string, form: FormData) {
  const { user, p } = await loadProposal(id);
  if (!p || !["DRAFT", "APPROVED"].includes(p.status)) return;
  const sections = parseSections(p.sections).map((s) => ({ ...s, body: form.has(`s_${s.key}`) ? String(form.get(`s_${s.key}`)).slice(0, 6000) : s.body }));
  await db.proposal.update({ where: { id }, data: { sections: JSON.stringify(sections), title: String(form.get("title") || p.title).slice(0, 200), status: "DRAFT", approvedBy: null } });
  await audit(user, "UPDATE", "Proposal", id);
  redirect(`/proposals/${id}?saved=1`);
}

export async function regenerateProposal(id: string) {
  const { user, p } = await loadProposal(id);
  if (!p || p.status !== "DRAFT") return;
  const lead = await db.lead.findUnique({ where: { id: p.leadId } });
  if (!lead) return;
  const props = await db.property.findMany({ where: { id: { in: JSON.parse(p.propertyIds) as string[] } } });
  const old = parseSections(p.sections);
  const { sections } = await buildSections(user.agencyId, lead, p.template, props, p.validUntil, { downPct: 25, count: 12, quarterly: false });
  // only AI sections are rewritten; numbers and manual edits to fixed sections are kept
  const merged = sections.map((s) => (s.ai ? s : old.find((o) => o.key === s.key) ?? s));
  await db.proposal.update({ where: { id }, data: { sections: JSON.stringify(merged) } });
  redirect(`/proposals/${id}?regen=1`);
}

export async function approveProposal(id: string) {
  const { user, p } = await loadProposal(id);
  if (!p || p.status !== "DRAFT") return;
  await db.proposal.update({ where: { id }, data: { status: "APPROVED", approvedBy: user.name } });
  await audit(user, "APPROVE", "Proposal", id);
  revalidatePath(`/proposals/${id}`);
}

/** Mark as sent (WhatsApp link opened by the agent) or email it via SMTP. */
export async function sendProposal(id: string, form: FormData) {
  const { user, p } = await loadProposal(id);
  if (!p || !["APPROVED", "SENT", "VIEWED"].includes(p.status)) return;
  const lead = await db.lead.findUnique({ where: { id: p.leadId } });
  if (!lead) return;
  const channel = String(form.get("channel"));
  const url = `${appUrl((await headers()).get("host"))}/p/${p.token}`;
  let note = "WhatsApp";
  if (channel === "EMAIL") {
    if (!lead.email) redirect(`/proposals/${id}?err=Lead%20ka%20email%20nahi`);
    const agency = (await db.agency.findUnique({ where: { id: user.agencyId } }))!;
    const r = await sendEmail(agency, {
      to: lead.email, leadId: lead.id, sender: user.name, subject: p.title,
      text: `Dear ${lead.name},\n\nPlease find your proposal here:\n${url}\n\nYou can accept it or ask a question directly on the page.\n\nRegards,\n${user.name}\n${agency.name}`,
    });
    if (!r.ok) redirect(`/proposals/${id}?err=${encodeURIComponent("Email fail: " + (r.error ?? ""))}`);
    note = r.simulated ? "email (demo — SMTP set nahi)" : "email";
  }
  if (p.status === "APPROVED") await db.proposal.update({ where: { id }, data: { status: "SENT", sentAt: new Date() } });
  await db.activity.create({ data: { agencyId: user.agencyId, leadId: lead.id, userId: user.id, type: "SYSTEM", body: `📤 Proposal bheja (${note}): ${p.title}` } });
  if (form.get("followup") === "on") {
    await ensureDefaultSequences(user.agencyId);
    const seq = await db.sequence.findFirst({ where: { agencyId: user.agencyId, name: { contains: "Proposal", mode: "insensitive" }, active: true } });
    if (seq) await enroll(user.agencyId, seq.id, lead.id);
  }
  await emitSafe("proposal.sent", user.agencyId, id, { leadId: lead.id, title: p.title });
  redirect(`/proposals/${id}?sent=1`);
}

// ---------- public (client) side, by secret token ----------
export async function respondToProposal(token: string, form: FormData) {
  const p = await db.proposal.findUnique({ where: { token } });
  if (!p || !["SENT", "VIEWED"].includes(p.status) || p.validUntil < new Date()) redirect(`/p/${token}`);
  const answer = String(form.get("answer"));
  const note = String(form.get("note") || "").trim().slice(0, 500) || null;
  if (answer === "QUESTION") {
    await db.activity.create({ data: { agencyId: p.agencyId, leadId: p.leadId, type: "SYSTEM", body: `❓ Proposal par sawal: ${note ?? "(khali)"}` } });
    const { createTask } = await import("@/lib/tasks");
    await createTask(p.agencyId, { leadId: p.leadId, title: `Client ka sawal (proposal): ${note ?? ""}`, source: "WORKFLOW" });
    redirect(`/p/${token}?asked=1`);
  }
  const status = answer === "ACCEPTED" ? "ACCEPTED" : "DECLINED";
  await db.proposal.update({ where: { id: p.id }, data: { status, respondedAt: new Date(), responseNote: note } });
  await db.activity.create({ data: { agencyId: p.agencyId, leadId: p.leadId, type: "SYSTEM", body: `${status === "ACCEPTED" ? "✅ Proposal ACCEPT" : "❌ Proposal decline"}: ${p.title}${note ? ` — "${note}"` : ""}` } });
  await emitSafe(status === "ACCEPTED" ? "proposal.accepted" : "proposal.declined", p.agencyId, p.id, { leadId: p.leadId, title: p.title, note });
  redirect(`/p/${token}`);
}
