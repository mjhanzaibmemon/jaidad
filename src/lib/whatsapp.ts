// WhatsApp Cloud API (Meta) client + credit metering.
// If an agency has not connected WhatsApp, messages are stored as SIMULATED so the inbox and
// AI bot can be demoed end-to-end; nothing leaves the server in that mode.
import type { Agency, Conversation } from "@prisma/client";
import { db } from "./db";
import { decrypt } from "./crypto";
import { waNumber } from "./format";

const API_VERSION = process.env.WHATSAPP_API_VERSION || "v23.0";
const FREE_SERVICE_PER_MONTH = 1000; // Meta: free service (customer-initiated) messages per number per month
const WINDOW_MS = 24 * 3600_000;

export type WaAgency = Pick<Agency, "id" | "waPhoneNumberId" | "waTokenEnc" | "waCredits" | "waTemplateLang">;

export const isConnected = (a: Pick<Agency, "waPhoneNumberId" | "waTokenEnc">) => Boolean(a.waPhoneNumberId && a.waTokenEnc);

/** Customer can receive free-form messages only within 24h of their last message. */
export const windowOpen = (c: Pick<Conversation, "lastInboundAt"> | null | undefined) =>
  Boolean(c?.lastInboundAt && Date.now() - c.lastInboundAt.getTime() < WINDOW_MS);

export const windowClosesAt = (c: Pick<Conversation, "lastInboundAt">) =>
  c.lastInboundAt ? new Date(c.lastInboundAt.getTime() + WINDOW_MS) : null;

type SendResult = { ok: true; waMessageId: string | null; simulated: boolean } | { ok: false; error: string };

async function callApi(agency: WaAgency, payload: Record<string, unknown>): Promise<SendResult> {
  if (!isConnected(agency)) return { ok: true, waMessageId: null, simulated: true };
  const token = decrypt(agency.waTokenEnc);
  if (!token) return { ok: false, error: "WhatsApp token could not be decrypted — reconnect in Settings" };
  try {
    const res = await fetch(`https://graph.facebook.com/${API_VERSION}/${agency.waPhoneNumberId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", ...payload }),
    });
    const json = (await res.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { message?: string; code?: number } };
    if (!res.ok) return { ok: false, error: json.error?.message ?? `HTTP ${res.status}` };
    return { ok: true, waMessageId: json.messages?.[0]?.id ?? null, simulated: false };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "network error" };
  }
}

async function chargeIfNeeded(agency: WaAgency, kind: "SERVICE" | "UTILITY" | "MARKETING") {
  // Service replies inside the 24h window are free for the first 1000/month; templates always cost.
  if (kind === "SERVICE") {
    const start = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    const used = await db.message.count({ where: { agencyId: agency.id, direction: "OUT", category: "SERVICE", status: { in: ["SENT", "DELIVERED", "READ"] }, createdAt: { gte: start } } });
    if (used < FREE_SERVICE_PER_MONTH) return { charge: false };
  }
  const fresh = await db.agency.findUnique({ where: { id: agency.id }, select: { waCredits: true } });
  if (!fresh || fresh.waCredits <= 0) return { charge: true, blocked: true };
  return { charge: true };
}

/** Send a free-form text inside the 24h window and store it in the conversation. */
export async function sendText(agency: WaAgency, conv: Conversation, body: string, sender: string) {
  if (!windowOpen(conv)) {
    return { ok: false as const, error: "24-hour window band hai — customer ko pehle approved template bhejna hoga." };
  }
  const meter = isConnected(agency) ? await chargeIfNeeded(agency, "SERVICE") : { charge: false };
  if ("blocked" in meter && meter.blocked) return { ok: false as const, error: "WhatsApp credits khatam — Settings se recharge karein." };
  const r = await callApi(agency, { to: conv.phone, type: "text", text: { preview_url: true, body: body.slice(0, 4096) } });
  return store(agency, conv, body, sender, "SERVICE", r, meter.charge);
}

/** Send an approved template (works outside the 24h window). params fill {{1}}, {{2}}… in the body. */
export async function sendTemplate(agency: WaAgency, conv: Conversation, name: string, params: string[], preview: string, sender: string, kind: "UTILITY" | "MARKETING" = "UTILITY") {
  const meter = isConnected(agency) ? await chargeIfNeeded(agency, kind) : { charge: false };
  if ("blocked" in meter && meter.blocked) return { ok: false as const, error: "WhatsApp credits khatam — Settings se recharge karein." };
  const r = await callApi(agency, {
    to: conv.phone,
    type: "template",
    template: { name, language: { code: agency.waTemplateLang || "en" }, components: params.length ? [{ type: "body", parameters: params.map((text) => ({ type: "text", text: text.slice(0, 1000) })) }] : [] },
  });
  return store(agency, conv, preview, sender, kind, r, meter.charge);
}

async function store(agency: WaAgency, conv: Conversation, body: string, sender: string, category: string, r: SendResult, charge: boolean) {
  const status = !r.ok ? "FAILED" : r.simulated ? "SIMULATED" : "SENT";
  const msg = await db.message.create({
    data: {
      agencyId: agency.id, conversationId: conv.id, leadId: conv.leadId, direction: "OUT", sender, category, to: conv.phone, body,
      waMessageId: r.ok ? r.waMessageId : null, status, error: r.ok ? null : r.error, charged: r.ok && !r.simulated && charge,
    },
  });
  if (r.ok && !r.simulated && charge) await db.agency.update({ where: { id: agency.id }, data: { waCredits: { decrement: 1 } } });
  await db.conversation.update({ where: { id: conv.id }, data: { lastMessageAt: new Date(), lastPreview: body.slice(0, 120) } });
  return r.ok ? { ok: true as const, message: msg, simulated: r.simulated } : { ok: false as const, error: r.error };
}

/** Find or create the conversation for a customer number. */
export async function conversationFor(agencyId: string, phone: string, name?: string | null) {
  const p = waNumber(phone);
  return db.conversation.upsert({
    where: { agencyId_phone: { agencyId, phone: p } },
    create: { agencyId, phone: p, name: name ?? null },
    update: name ? { name } : {},
  });
}

/** Apply delivery/read status callbacks from Meta. */
export async function applyStatus(waMessageId: string, status: string, error?: string) {
  const map: Record<string, string> = { sent: "SENT", delivered: "DELIVERED", read: "READ", failed: "FAILED" };
  const s = map[status];
  if (!s) return;
  await db.message.updateMany({ where: { waMessageId }, data: { status: s, ...(error ? { error } : {}) } });
}
