// Built-in workflows. Each one is independent; disable any of them per agency in Settings → Automations.
// To add a new workflow: registerWorkflow({ key, name, description, on: [events], run }) — nothing else changes.
import { db } from "./db";
import { registerWorkflow } from "./workflows";
import { createTask } from "./tasks";
import { enroll, ensureDefaultSequences, stopEnrollments } from "./sequences";

const day = 86_400_000;

registerWorkflow({
  key: "auto-nurture",
  name: "Nayi lead → follow-up sequence",
  description: "Har nayi lead ko 'LEAD_CREATED' wale sequences mein daal deta hai (WhatsApp, call task, email).",
  on: ["lead.created"],
  async run({ agencyId, entityId, payload }) {
    if (payload.source === "WHATSAPP") return { skipped: "WhatsApp lead — AI bot sambhal raha hai" };
    await ensureDefaultSequences(agencyId);
    const seqs = await db.sequence.findMany({ where: { agencyId, active: true, trigger: "LEAD_CREATED" } });
    if (!seqs.length) return { skipped: "koi auto sequence nahi" };
    for (const s of seqs) await enroll(agencyId, s.id, entityId);
    return `${seqs.length} sequence(s) shuru`;
  },
});

registerWorkflow({
  key: "stop-on-reply",
  name: "Customer ne jawab diya → sequence band",
  description: "Customer ka WhatsApp aate hi us ke chalte follow-up sequences rok deta hai, taake bot aur insaan dono ek saath na likhein.",
  on: ["message.received"],
  async run({ agencyId, entityId }) {
    const n = await stopEnrollments(agencyId, entityId, "customer ne reply kiya");
    return n ? `${n} sequence ruke` : { skipped: "koi active sequence nahi" };
  },
});

registerWorkflow({
  key: "doc-missing-checklist",
  name: "Document mein kami → agent ka task",
  description: "AI document mein jo maloomat missing ya mashkook paye, us ka checklist task lead ke agent ko deta hai.",
  on: ["document.processed"],
  async run({ agencyId, payload }) {
    const missing = (payload.missing as string[]) ?? [];
    const flags = (payload.flags as string[]) ?? [];
    if (!payload.leadId || (!missing.length && !flags.length)) return { skipped: "sab maloomat mojood" };
    const parts = [missing.length ? `Missing: ${missing.join(", ")}` : "", flags.length ? `Check: ${flags.join("; ")}` : ""].filter(Boolean).join(" | ");
    await createTask(agencyId, { leadId: payload.leadId as string, title: `${payload.name}: ${parts}`, dueAt: new Date(Date.now() + day), source: "WORKFLOW" });
    return parts;
  },
});

registerWorkflow({
  key: "proposal-viewed",
  name: "Proposal khula → follow-up",
  description: "Client ne proposal khola to agent ko kal ka follow-up task milta hai aur lead 'Hot' ho jati hai.",
  on: ["proposal.viewed"],
  async run({ agencyId, payload }) {
    const leadId = payload.leadId as string;
    await db.lead.update({ where: { id: leadId }, data: { temperature: "HOT", nextFollowUp: new Date(Date.now() + day) } });
    await createTask(agencyId, { leadId, title: `Proposal dekha gaya: "${payload.title}" — follow-up call karein`, dueAt: new Date(Date.now() + 2 * 3600_000), source: "WORKFLOW" });
    return "task bana";
  },
});

registerWorkflow({
  key: "proposal-accepted",
  name: "Proposal accept → token / deal",
  description: "Client ne proposal accept kiya: lead Negotiation stage, sequences band, aur aaj ka 'token / deal banayein' task.",
  on: ["proposal.accepted"],
  async run({ agencyId, payload }) {
    const leadId = payload.leadId as string;
    await db.lead.update({ where: { id: leadId }, data: { stage: "NEGOTIATION", temperature: "HOT", nextFollowUp: new Date() } });
    await stopEnrollments(agencyId, leadId, "proposal accept");
    await createTask(agencyId, { leadId, title: `✅ "${payload.title}" accept hua — token lein aur deal banayein`, source: "WORKFLOW" });
    return "lead negotiation, task bana";
  },
});

registerWorkflow({
  key: "proposal-declined",
  name: "Proposal decline → wajah poochein",
  description: "Decline par agent ko wajah poochne aur behtar option dene ka task.",
  on: ["proposal.declined"],
  async run({ agencyId, payload }) {
    await createTask(agencyId, { leadId: payload.leadId as string, title: `Proposal decline: "${payload.note ?? "wajah nahi batai"}" — call kar ke alternative dein`, source: "WORKFLOW" });
    return "task bana";
  },
});

registerWorkflow({
  key: "deal-completed",
  name: "Deal complete → referral",
  description: "Deal complete hone par sequences band aur 7 din baad review / referral maangne ka task.",
  on: ["deal.completed"],
  async run({ agencyId, payload }) {
    const leadId = payload.leadId as string | null;
    if (!leadId) return { skipped: "deal ki lead nahi" };
    await stopEnrollments(agencyId, leadId, "deal complete");
    await createTask(agencyId, { leadId, title: "Mubarak! Client se review aur referral maangein", dueAt: new Date(Date.now() + 7 * day), source: "WORKFLOW" });
    return "referral task";
  },
});
