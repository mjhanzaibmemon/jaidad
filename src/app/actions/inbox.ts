"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { isManager, requireManager, requireUser, type SessionUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { encrypt } from "@/lib/crypto";
import { handleInbound } from "@/lib/bot";
import { conversationFor, isConnected, sendTemplate, sendText, windowOpen } from "@/lib/whatsapp";
import { appUrl } from "@/lib/payments";
import { sendInstallmentReminders } from "@/lib/reminders";

async function loadConv(user: SessionUser, id: string) {
  const conv = await db.conversation.findFirst({ where: { id, agencyId: user.agencyId } });
  if (!conv) return null;
  if (!isManager(user) && conv.assignedId && conv.assignedId !== user.id) {
    // agents only touch their own leads' threads
    const lead = conv.leadId ? await db.lead.findUnique({ where: { id: conv.leadId } }) : null;
    if (lead?.assignedId !== user.id) return null;
  }
  return conv;
}

export async function sendReply(convId: string, form: FormData) {
  const user = await requireUser();
  const conv = await loadConv(user, convId);
  if (!conv) return;
  const agency = (await db.agency.findUnique({ where: { id: user.agencyId } }))!;
  const text = String(form.get("text") || "").trim();
  let err: string | null = null;

  if (windowOpen(conv)) {
    if (!text) return;
    const r = await sendText(agency, conv, text, user.name);
    if (!r.ok) err = r.error;
  } else if (agency.waTemplateFollowup) {
    const preview = `[Template ${agency.waTemplateFollowup}] Assalam o Alaikum ${conv.name ?? ""}, ${agency.name} se rabta — kya hum baat kar sakte hain?`;
    const r = await sendTemplate(agency, conv, agency.waTemplateFollowup, [conv.name ?? "Sir/Madam"], preview, user.name, "MARKETING");
    if (!r.ok) err = r.error;
  } else {
    err = "24 ghante ki window band hai aur follow-up template set nahi. Settings mein approved template ka naam daalein.";
  }
  // a human replied -> the bot steps back
  await db.conversation.update({ where: { id: conv.id }, data: { mode: "HUMAN", unread: 0, assignedId: conv.assignedId ?? user.id, handoffReason: conv.mode === "AI" ? `${user.name} ne khud reply kiya` : conv.handoffReason } });
  if (conv.leadId && !err) await db.activity.create({ data: { agencyId: user.agencyId, leadId: conv.leadId, userId: user.id, type: "WHATSAPP", body: text.slice(0, 500) || "Follow-up template" } });
  revalidatePath("/inbox");
  redirect(`/inbox?c=${conv.id}${err ? `&err=${encodeURIComponent(err)}` : ""}`);
}

export async function setConversationMode(convId: string, form: FormData) {
  const user = await requireUser();
  const conv = await loadConv(user, convId);
  if (!conv) return;
  const mode = form.get("mode") === "AI" ? "AI" : "HUMAN";
  await db.conversation.update({ where: { id: conv.id }, data: { mode, aiReplies: mode === "AI" ? 0 : conv.aiReplies, handoffReason: mode === "AI" ? null : `${user.name} ne sambhala` } });
  await audit(user, mode === "AI" ? "BOT_ON" : "BOT_OFF", "Conversation", conv.id);
  revalidatePath("/inbox");
}

export async function markRead(convId: string) {
  const user = await requireUser();
  await db.conversation.updateMany({ where: { id: convId, agencyId: user.agencyId }, data: { unread: 0 } });
}

export async function openConversationForLead(leadId: string) {
  const user = await requireUser();
  const lead = await db.lead.findFirst({ where: { id: leadId, agencyId: user.agencyId } });
  if (!lead) return;
  const conv = await conversationFor(user.agencyId, lead.phone, lead.name);
  if (!conv.leadId) await db.conversation.update({ where: { id: conv.id }, data: { leadId: lead.id, assignedId: lead.assignedId } });
  redirect(`/inbox?c=${conv.id}`);
}

/** Demo / testing: pretend a customer sent a WhatsApp message (runs the real bot pipeline). */
export async function simulateInbound(form: FormData) {
  const user = await requireManager();
  const agency = (await db.agency.findUnique({ where: { id: user.agencyId } }))!;
  if (isConnected(agency) && process.env.NODE_ENV === "production") return;
  const phone = String(form.get("phone") || "").trim();
  const text = String(form.get("text") || "").trim();
  if (!phone || !text) return;
  await handleInbound(agency, phone, String(form.get("name") || "").trim() || null, text, null);
  const conv = await conversationFor(agency.id, phone);
  redirect(`/inbox?c=${conv.id}`);
}

export async function saveWhatsAppSettings(form: FormData) {
  const user = await requireManager();
  const v = (k: string) => String(form.get(k) || "").trim();
  const token = v("waToken");
  const phoneNumberId = v("waPhoneNumberId") || null;
  if (phoneNumberId) {
    const taken = await db.agency.findFirst({ where: { waPhoneNumberId: phoneNumberId, id: { not: user.agencyId } } });
    if (taken) redirect("/settings?err=Ye%20phone%20number%20ID%20kisi%20aur%20account%20se%20juda%20hai#whatsapp");
  }
  await db.agency.update({
    where: { id: user.agencyId },
    data: {
      waPhoneNumberId: phoneNumberId,
      ...(token ? { waTokenEnc: encrypt(token) } : {}),
      ...(form.get("disconnect") === "on" ? { waTokenEnc: null, waPhoneNumberId: null } : {}),
      waDisplayNumber: v("waDisplayNumber") || null,
      waTemplateReminder: v("waTemplateReminder") || null,
      waTemplateFollowup: v("waTemplateFollowup") || null,
      waTemplateLang: v("waTemplateLang") || "en",
      aiAutoReply: form.get("aiAutoReply") === "on",
      aiMaxReplies: Math.min(30, Math.max(1, parseInt(v("aiMaxReplies")) || 8)),
      aiTone: v("aiTone").slice(0, 500) || null,
    },
  });
  await audit(user, "UPDATE", "WhatsAppSettings", user.agencyId, token ? "token updated" : undefined);
  revalidatePath("/settings");
}

/**
 * Send installment reminders through the WhatsApp API using the approved reminder template.
 * Template body params: {{1}} buyer name, {{2}} installment, {{3}} amount, {{4}} due date, {{5}} portal link.
 */
export async function sendDueReminders() {
  const user = await requireManager();
  const agency = (await db.agency.findUnique({ where: { id: user.agencyId } }))!;
  if (!agency.waTemplateReminder) redirect("/collections?err=Settings%20mein%20reminder%20template%20ka%20naam%20daalein");
  const host = appUrl((await headers()).get("host"));
  const { sent, failed } = await sendInstallmentReminders(agency, host);
  await audit(user, "BULK_REMINDERS", "Installment", undefined, `${sent} sent, ${failed} failed`);
  redirect(`/collections?reminded=${sent}&failed=${failed}`);
}
