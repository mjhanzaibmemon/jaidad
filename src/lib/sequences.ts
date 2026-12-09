// Follow-up sequences: timed steps (WhatsApp / email / task) per lead.
// Stops automatically when the customer replies, the lead is won/lost, or a person stops it.
import type { Lead } from "@prisma/client";
import { db } from "./db";
import { createTask } from "./tasks";
import { sendEmail } from "./email";
import { conversationFor, isConnected, sendText, windowOpen } from "./whatsapp";
import { pkr, waLink } from "./format";
import { registerDailyJob } from "./jobs";

export type SeqStep = { day: number; channel: "WHATSAPP" | "EMAIL" | "TASK"; subject?: string; body: string };

export const parseSteps = (json: string): SeqStep[] => {
  try { const a = JSON.parse(json); return Array.isArray(a) ? a : []; } catch { return []; }
};

export const DEFAULT_SEQUENCES: { name: string; trigger: string; steps: SeqStep[] }[] = [
  {
    name: "New lead nurture (7 din)",
    trigger: "LEAD_CREATED",
    steps: [
      { day: 0, channel: "WHATSAPP", body: "Assalam o Alaikum {{first}} sahab! {{agency}} se {{agent}}. Aap ki {{area}} wali requirement mil gayi. Budget aur size confirm kar dein to best options bhej deta hoon." },
      { day: 1, channel: "TASK", body: "{{name}} ko call karein — requirement confirm karein ({{area}}, {{budget}})" },
      { day: 3, channel: "WHATSAPP", body: "{{first}} sahab, {{area}} mein kuch naye options aaye hain. Is hafte visit rakh lein?" },
      { day: 3, channel: "EMAIL", subject: "{{area}} — aap ke liye property options", body: "Assalam o Alaikum {{name}},\n\nAap ki requirement ({{area}}, budget {{budget}}) ke mutabiq hamare paas options hain. Visit ka waqt bata dein, hum arrange kar dete hain.\n\nShukriya,\n{{agent}}\n{{agency}}" },
      { day: 7, channel: "WHATSAPP", body: "{{first}} sahab, kya abhi bhi property dhoond rahe hain? Market mein rates badal rahe hain — 5 minute baat kar lein?" },
    ],
  },
  {
    name: "Proposal follow-up",
    trigger: "MANUAL",
    steps: [
      { day: 1, channel: "WHATSAPP", body: "{{first}} sahab, proposal dekh liya? Koi sawal ho to hazir hoon." },
      { day: 3, channel: "TASK", body: "{{name}} ko proposal par call karein" },
      { day: 6, channel: "WHATSAPP", body: "{{first}} sahab, proposal ki validity khatam hone wali hai. Token ke liye slot hold kar doon?" },
    ],
  },
];

export async function ensureDefaultSequences(agencyId: string) {
  if (await db.sequence.count({ where: { agencyId } })) return;
  for (const s of DEFAULT_SEQUENCES) await db.sequence.create({ data: { agencyId, name: s.name, trigger: s.trigger, steps: JSON.stringify(s.steps) } });
}

async function vars(lead: Lead) {
  const [agency, agent] = await Promise.all([
    db.agency.findUnique({ where: { id: lead.agencyId }, select: { name: true } }),
    lead.assignedId ? db.user.findUnique({ where: { id: lead.assignedId }, select: { name: true } }) : null,
  ]);
  return {
    name: lead.name, first: lead.name.split(" ")[0], area: lead.area ?? "property", city: lead.city ?? "",
    budget: lead.budgetMax ? pkr(lead.budgetMax) : "aap ka budget", agent: agent?.name ?? "team", agency: agency?.name ?? "",
  } as Record<string, string>;
}

export const render = (t: string, v: Record<string, string>) => t.replace(/\{\{(\w+)\}\}/g, (_, k) => v[k] ?? "");

export async function enroll(agencyId: string, sequenceId: string, leadId: string) {
  const seq = await db.sequence.findFirst({ where: { id: sequenceId, agencyId, active: true } });
  if (!seq) return null;
  const steps = parseSteps(seq.steps);
  if (!steps.length) return null;
  const e = await db.sequenceEnrollment.upsert({
    where: { sequenceId_leadId: { sequenceId, leadId } },
    create: { agencyId, sequenceId, leadId, step: 0, nextAt: new Date(Date.now() + steps[0].day * 86_400_000) },
    update: { status: "ACTIVE", step: 0, stopReason: null, nextAt: new Date(Date.now() + steps[0].day * 86_400_000), createdAt: new Date() },
  });
  await db.activity.create({ data: { agencyId, leadId, type: "SYSTEM", body: `Follow-up sequence shuru: ${seq.name}` } });
  await runDueSteps(agencyId, e.id);
  return e;
}

export async function stopEnrollments(agencyId: string, leadId: string, reason: string) {
  const r = await db.sequenceEnrollment.updateMany({ where: { agencyId, leadId, status: "ACTIVE" }, data: { status: "STOPPED", stopReason: reason } });
  if (r.count) await db.activity.create({ data: { agencyId, leadId, type: "SYSTEM", body: `Follow-up sequence ruk gaya: ${reason}` } });
  return r.count;
}

/** Execute every step that is due (optionally only for one enrollment). */
export async function runDueSteps(agencyId: string, onlyEnrollmentId?: string) {
  const due = await db.sequenceEnrollment.findMany({
    where: { agencyId, status: "ACTIVE", nextAt: { lte: new Date() }, ...(onlyEnrollmentId ? { id: onlyEnrollmentId } : {}) },
    include: { sequence: true },
    take: 500,
  });
  let done = 0;
  for (const e of due) {
    const lead = await db.lead.findUnique({ where: { id: e.leadId } });
    if (!lead || ["WON", "LOST"].includes(lead.stage)) { await db.sequenceEnrollment.update({ where: { id: e.id }, data: { status: "STOPPED", stopReason: `Lead ${lead?.stage ?? "deleted"}` } }); continue; }
    const steps = parseSteps(e.sequence.steps);
    // a step may be skipped ahead if several became due at once
    let idx = e.step;
    while (idx < steps.length && e.createdAt.getTime() + steps[idx].day * 86_400_000 <= Date.now()) {
      await runStep(agencyId, lead, steps[idx], e.sequence.name);
      idx++; done++;
    }
    if (idx >= steps.length) await db.sequenceEnrollment.update({ where: { id: e.id }, data: { step: idx, status: "DONE" } });
    else await db.sequenceEnrollment.update({ where: { id: e.id }, data: { step: idx, nextAt: new Date(e.createdAt.getTime() + steps[idx].day * 86_400_000) } });
  }
  return done;
}

async function runStep(agencyId: string, lead: Lead, step: SeqStep, seqName: string) {
  const v = await vars(lead);
  const body = render(step.body, v);
  const agency = (await db.agency.findUnique({ where: { id: agencyId } }))!;
  if (step.channel === "EMAIL") {
    if (!lead.email) return createTask(agencyId, { leadId: lead.id, title: `Email nahi hai — ${lead.name} se email lein ya call karein (${seqName})`, source: "SEQUENCE" });
    const r = await sendEmail(agency, { to: lead.email, subject: render(step.subject ?? "Follow-up", v), text: body, leadId: lead.id, sender: "SEQUENCE" });
    await db.activity.create({ data: { agencyId, leadId: lead.id, type: "SYSTEM", body: `📧 ${r.simulated ? "(demo) " : ""}Email: ${render(step.subject ?? "", v)}${r.error ? " — FAILED: " + r.error : ""}` } });
    return;
  }
  if (step.channel === "WHATSAPP") {
    const conv = await conversationFor(agencyId, lead.phone, lead.name);
    if (isConnected(agency) && windowOpen(conv)) {
      const r = await sendText(agency, conv, body, "SEQUENCE");
      if (r.ok) { await db.activity.create({ data: { agencyId, leadId: lead.id, type: "WHATSAPP", body: `🤖 ${body}` } }); return; }
    }
    // outside the 24h window (or not connected): the agent sends it from their phone with one tap
    return createTask(agencyId, { leadId: lead.id, title: `WhatsApp bhejein: ${body.slice(0, 180)}`, source: "SEQUENCE" }).then(async (t) => {
      await db.activity.create({ data: { agencyId, leadId: lead.id, type: "SYSTEM", body: `📲 WhatsApp follow-up tayyar (task): ${waLink(lead.phone, body)}`.slice(0, 900) } });
      return t;
    });
  }
  return createTask(agencyId, { leadId: lead.id, title: body, source: "SEQUENCE" });
}

registerDailyJob("follow-up-sequences", async (agencyId) => {
  const n = await runDueSteps(agencyId);
  return n ? `${n} follow-up steps` : undefined;
});
