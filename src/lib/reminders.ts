import type { Agency } from "@prisma/client";
import { db } from "./db";
import { conversationFor, sendTemplate } from "./whatsapp";
import { dateLabel, rs } from "./format";

/**
 * Installment reminders through the approved WhatsApp template.
 * Template body params: {{1}} buyer name, {{2}} installment, {{3}} amount, {{4}} due date, {{5}} portal link.
 * Each installment is reminded at most once every 3 days.
 */
export async function sendInstallmentReminders(agency: Agency, baseUrl: string) {
  if (!agency.waTemplateReminder) return { sent: 0, failed: 0, skipped: "no-template" as const };
  const soon = new Date(Date.now() + 3 * 86_400_000);
  const recent = new Date(Date.now() - 3 * 86_400_000);
  const due = await db.installment.findMany({
    where: { agencyId: agency.id, dueDate: { lte: soon }, OR: [{ remindedAt: null }, { remindedAt: { lt: recent } }], deal: { stage: { not: "CANCELLED" }, buyerPhone: { not: null } } },
    include: { deal: true },
    take: 300,
  });
  let sent = 0, failed = 0;
  for (const i of due) {
    if (i.paid >= i.amount - 0.5) continue;
    const conv = await conversationFor(agency.id, i.deal.buyerPhone!, i.deal.buyerName);
    if (!conv.leadId && i.deal.leadId) await db.conversation.update({ where: { id: conv.id }, data: { leadId: i.deal.leadId } });
    const link = i.deal.portalToken ? `${baseUrl}/portal/${i.deal.portalToken}` : baseUrl;
    const params = [i.deal.buyerName, i.label, rs(i.amount - i.paid), dateLabel(i.dueDate), link];
    const preview = `[Reminder] ${i.deal.buyerName}: ${i.label} ${rs(i.amount - i.paid)} due ${dateLabel(i.dueDate)} — ${link}`;
    const r = await sendTemplate(agency, conv, agency.waTemplateReminder, params, preview, "SYSTEM", "UTILITY");
    if (r.ok) { sent++; await db.installment.update({ where: { id: i.id }, data: { remindedAt: new Date() } }); }
    else { failed++; if (r.error.includes("credits")) break; }
  }
  return { sent, failed };
}
