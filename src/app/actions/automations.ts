"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { isManager, requireManager, requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { encrypt } from "@/lib/crypto";
import { buildIcs, sendEmail } from "@/lib/email";
import { enroll, ensureDefaultSequences, runDueSteps, stopEnrollments, type SeqStep } from "@/lib/sequences";
import { createTask } from "@/lib/tasks";

// ---------- sequences ----------
function stepsFrom(form: FormData): SeqStep[] {
  const steps: SeqStep[] = [];
  for (let i = 0; i < 8; i++) {
    const body = String(form.get(`body${i}`) || "").trim();
    if (!body) continue;
    const channel = ["WHATSAPP", "EMAIL", "TASK"].includes(String(form.get(`ch${i}`))) ? (String(form.get(`ch${i}`)) as SeqStep["channel"]) : "TASK";
    steps.push({ day: Math.max(0, Math.min(90, parseInt(String(form.get(`day${i}`) || "0")) || 0)), channel, subject: String(form.get(`sub${i}`) || "").trim() || undefined, body: body.slice(0, 1500) });
  }
  return steps.sort((a, b) => a.day - b.day);
}

export async function saveSequence(form: FormData) {
  const user = await requireManager();
  const id = String(form.get("id") || "");
  const steps = stepsFrom(form);
  const name = String(form.get("name") || "").trim();
  if (!name || !steps.length) redirect("/automations?err=Naam%20aur%20kam%20az%20kam%20ek%20step%20likhein");
  const data = { name, trigger: form.get("trigger") === "LEAD_CREATED" ? "LEAD_CREATED" : "MANUAL", active: form.get("active") === "on", steps: JSON.stringify(steps) };
  if (id) await db.sequence.updateMany({ where: { id, agencyId: user.agencyId }, data });
  else await db.sequence.create({ data: { ...data, agencyId: user.agencyId } });
  await audit(user, id ? "UPDATE" : "CREATE", "Sequence", id || undefined, name);
  redirect("/automations?saved=1");
}

export async function runSequencesNow() {
  const user = await requireManager();
  const n = await runDueSteps(user.agencyId);
  redirect(`/automations?ran=${n}`);
}

export async function toggleWorkflow(key: string) {
  const user = await requireManager();
  const a = await db.agency.findUnique({ where: { id: user.agencyId }, select: { disabledWorkflows: true } });
  const off = new Set((a?.disabledWorkflows ?? "").split(",").filter(Boolean));
  if (off.has(key)) off.delete(key); else off.add(key);
  await db.agency.update({ where: { id: user.agencyId }, data: { disabledWorkflows: [...off].join(",") } });
  await audit(user, off.has(key) ? "WORKFLOW_OFF" : "WORKFLOW_ON", "Workflow", key);
  revalidatePath("/automations");
}

export async function enrollLead(leadId: string, form: FormData) {
  const user = await requireUser();
  const lead = await db.lead.findFirst({ where: { id: leadId, agencyId: user.agencyId, ...(isManager(user) ? {} : { assignedId: user.id }) } });
  if (!lead) return;
  await ensureDefaultSequences(user.agencyId);
  await enroll(user.agencyId, String(form.get("sequenceId")), leadId);
  revalidatePath(`/leads/${leadId}`);
}

export async function stopLeadSequences(leadId: string) {
  const user = await requireUser();
  await stopEnrollments(user.agencyId, leadId, `${user.name} ne roka`);
  revalidatePath(`/leads/${leadId}`);
}

// ---------- tasks ----------
export async function addTask(form: FormData) {
  const user = await requireUser();
  const title = String(form.get("title") || "").trim();
  if (!title) return;
  const leadId = String(form.get("leadId") || "") || null;
  const due = String(form.get("dueAt") || "");
  await createTask(user.agencyId, { title, leadId, assignedId: user.id, dueAt: due ? new Date(due) : new Date() });
  revalidatePath(leadId ? `/leads/${leadId}` : "/dashboard");
}

export async function completeTask(id: string) {
  const user = await requireUser();
  const t = await db.task.findFirst({ where: { id, agencyId: user.agencyId } });
  if (!t) return;
  await db.task.update({ where: { id }, data: { done: !t.done, doneAt: t.done ? null : new Date() } });
  if (t.leadId && !t.done) await db.activity.create({ data: { agencyId: user.agencyId, leadId: t.leadId, userId: user.id, type: "NOTE", body: `✓ Task: ${t.title}` } });
  revalidatePath("/dashboard");
  if (t.leadId) revalidatePath(`/leads/${t.leadId}`);
}

// ---------- calendar: site visit ----------
export async function scheduleVisit(leadId: string, form: FormData) {
  const user = await requireUser();
  const lead = await db.lead.findFirst({ where: { id: leadId, agencyId: user.agencyId, ...(isManager(user) ? {} : { assignedId: user.id }) } });
  if (!lead) return;
  const start = new Date(String(form.get("start") || ""));
  if (isNaN(start.getTime())) redirect(`/leads/${leadId}?visiterr=1#visit`);
  const minutes = Math.min(240, Math.max(15, parseInt(String(form.get("minutes") || "60")) || 60));
  const end = new Date(start.getTime() + minutes * 60_000);
  const location = String(form.get("location") || lead.area || "").trim();
  const agency = (await db.agency.findUnique({ where: { id: user.agencyId } }))!;
  const t = await createTask(user.agencyId, { leadId, assignedId: lead.assignedId ?? user.id, title: `🏠 Site visit: ${lead.name} @ ${location}`, dueAt: start });
  await db.lead.update({ where: { id: leadId }, data: { stage: ["NEW", "CONTACTED"].includes(lead.stage) ? "VISIT" : lead.stage, nextFollowUp: start } });
  let emailNote = "";
  if (lead.email && form.get("invite") === "on") {
    const ics = buildIcs({ uid: t.id, start, end, title: `Property visit — ${agency.name}`, location, description: `Site visit with ${user.name} (${agency.phone ?? ""})`, organizer: agency.smtpUser ?? undefined, attendee: lead.email });
    const r = await sendEmail(agency, { to: lead.email, leadId, sender: user.name, subject: `Site visit: ${start.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}`, text: `Dear ${lead.name},\n\nYour property visit is scheduled for ${start.toLocaleString("en-GB", { dateStyle: "full", timeStyle: "short" })} at ${location}.\n\nRegards,\n${user.name}\n${agency.name}`, ics });
    emailNote = r.simulated ? " · invite (demo)" : r.ok ? " · calendar invite emailed" : ` · invite failed: ${r.error}`;
  }
  await db.activity.create({ data: { agencyId: user.agencyId, leadId, userId: user.id, type: "VISIT", body: `📅 Visit scheduled ${start.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })} @ ${location}${emailNote}` } });
  redirect(`/leads/${leadId}?visit=${t.id}#visit`);
}

// ---------- email settings ----------
export async function saveSmtp(form: FormData) {
  const user = await requireManager();
  const v = (k: string) => String(form.get(k) || "").trim();
  const pass = v("smtpPass");
  await db.agency.update({
    where: { id: user.agencyId },
    data: {
      smtpHost: v("smtpHost") || null, smtpPort: parseInt(v("smtpPort")) || 587, smtpUser: v("smtpUser") || null, smtpFrom: v("smtpFrom") || null,
      ...(pass ? { smtpPassEnc: encrypt(pass) } : {}), ...(form.get("clear") === "on" ? { smtpPassEnc: null, smtpHost: null, smtpUser: null } : {}),
    },
  });
  await audit(user, "UPDATE", "SmtpSettings", user.agencyId, pass ? "password updated" : undefined);
  if (form.get("test") === "on") {
    const agency = (await db.agency.findUnique({ where: { id: user.agencyId } }))!;
    const r = await sendEmail(agency, { to: user.email, subject: "Jaidad OS test email", text: "Email settings kaam kar rahi hain ✅", sender: user.name });
    redirect(`/settings?email=${r.simulated ? "demo" : r.ok ? "ok" : encodeURIComponent(r.error ?? "fail")}#email`);
  }
  redirect("/settings#email");
}
