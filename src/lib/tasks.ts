import { db } from "./db";

export async function createTask(agencyId: string, t: { title: string; leadId?: string | null; assignedId?: string | null; dueAt?: Date; source?: "MANUAL" | "SEQUENCE" | "WORKFLOW" }) {
  let assignedId = t.assignedId ?? null;
  if (!assignedId && t.leadId) assignedId = (await db.lead.findUnique({ where: { id: t.leadId }, select: { assignedId: true } }))?.assignedId ?? null;
  return db.task.create({ data: { agencyId, title: t.title.slice(0, 300), leadId: t.leadId ?? null, assignedId, dueAt: t.dueAt ?? new Date(), source: t.source ?? "MANUAL" } });
}
