// Inbound WhatsApp pipeline: store message -> link/create lead -> AI (or rule-based) reply -> handoff.
import type { Agency, Conversation, Lead } from "@prisma/client";
import { db } from "./db";
import { aiBotTurn, aiEnabled } from "./ai";
import { parseQuery } from "./nlsearch";
import { matchesForLead, nextAgent } from "./matching";
import { conversationFor, sendText } from "./whatsapp";
import { label, pkr, sizeLabel } from "./format";
import { emitSafe } from "./workflows";

const HUMAN_WORDS = /\b(call|phone karo|baat karni|agent|insaan|human|manager|visit|dekhne|token|bayana|discount|kam karo|final price|complain)\b/i;

export async function handleInbound(agency: Agency, from: string, name: string | null, text: string, waMessageId: string | null) {
  if (waMessageId && (await db.message.findUnique({ where: { waMessageId } }))) return; // Meta retries -> dedupe

  let conv = await conversationFor(agency.id, from, name);
  const lead = await ensureLead(agency, conv, name, text);
  if (conv.leadId !== lead.id) conv = await db.conversation.update({ where: { id: conv.id }, data: { leadId: lead.id } });

  await db.message.create({
    data: { agencyId: agency.id, conversationId: conv.id, leadId: lead.id, direction: "IN", sender: "CUSTOMER", category: "SERVICE", to: agency.waDisplayNumber ?? "", body: text, waMessageId, status: "RECEIVED" },
  });
  conv = await db.conversation.update({
    where: { id: conv.id },
    data: { lastInboundAt: new Date(), lastMessageAt: new Date(), lastPreview: text.slice(0, 120), unread: { increment: 1 } },
  });
  await db.activity.create({ data: { agencyId: agency.id, leadId: lead.id, type: "WHATSAPP", body: `📩 ${text.slice(0, 500)}` } });
  await db.lead.update({ where: { id: lead.id }, data: { lastContactAt: new Date(), nextFollowUp: lead.nextFollowUp && lead.nextFollowUp < new Date() ? lead.nextFollowUp : new Date() } });
  await emitSafe("message.received", agency.id, lead.id, { conversationId: conv.id });

  if (!agency.aiAutoReply || conv.mode !== "AI") return;
  if (conv.aiReplies >= agency.aiMaxReplies) return handoff(agency, conv, lead, "AI reply limit poori — insaan sambhale");
  await botReply(agency, conv, lead);
}

async function ensureLead(agency: Agency, conv: Conversation, name: string | null, text: string): Promise<Lead> {
  if (conv.leadId) {
    const l = await db.lead.findUnique({ where: { id: conv.leadId } });
    if (l) return l;
  }
  const digits = conv.phone.slice(-10);
  const existing = await db.lead.findFirst({ where: { agencyId: agency.id, phone: { contains: digits } }, orderBy: { createdAt: "desc" } });
  if (existing) return existing;
  const f = parseQuery(text);
  const agent = await nextAgent(agency.id);
  const local = conv.phone.startsWith("92") ? "0" + conv.phone.slice(2) : "+" + conv.phone;
  const lead = await db.lead.create({
    data: {
      agencyId: agency.id, assignedId: agent?.id ?? null, name: name || "WhatsApp lead", phone: local, source: "WHATSAPP",
      purpose: f.category === "RENT" ? "RENT" : "BUY", propertyType: f.type ?? null, city: f.city ?? null, area: f.area ?? null,
      sizeMin: f.sizeMinMarla ?? null, sizeMax: f.sizeMaxMarla ?? null, budgetMax: f.priceMax ?? null, notes: text.slice(0, 500),
      overseas: !conv.phone.startsWith("92"), nextFollowUp: new Date(),
    },
  });
  await db.activity.create({ data: { agencyId: agency.id, leadId: lead.id, type: "SYSTEM", body: `Lead created from WhatsApp${agent ? `, assigned to ${agent.name}` : ""}` } });
  await emitSafe("lead.created", agency.id, lead.id, { source: "WHATSAPP" });
  return lead;
}

async function botReply(agency: Agency, conv: Conversation, lead: Lead) {
  const history = (await db.message.findMany({ where: { conversationId: conv.id }, orderBy: { createdAt: "desc" }, take: 16 }))
    .reverse()
    .map((m) => ({ from: (m.direction === "IN" ? "customer" : "agency") as "customer" | "agency", text: m.body }));
  // merge what the latest customer message says into the requirement before matching
  const lastCustomer = history.filter((h) => h.from === "customer").at(-1)?.text ?? "";
  const f = parseQuery(lastCustomer);
  const req = {
    ...lead,
    purpose: f.category === "RENT" ? "RENT" : lead.purpose,
    propertyType: f.type ?? lead.propertyType,
    city: f.city ?? lead.city,
    area: f.area ?? lead.area,
    sizeMin: f.sizeMinMarla ?? lead.sizeMin,
    sizeMax: f.sizeMaxMarla ?? lead.sizeMax,
    budgetMin: f.priceMin ?? lead.budgetMin,
    budgetMax: f.priceMax ?? lead.budgetMax,
  };
  const hasReq = Boolean(req.area || req.budgetMax || req.propertyType || req.sizeMax);
  const matches = hasReq ? await matchesForLead(agency.id, req) : [];
  const inventory = matches.slice(0, 6).map((m) => ({
    title: m.title, type: m.type, purpose: m.category, size: sizeLabel(m.size, m.sizeUnit), area: m.area, block: m.block, city: m.city,
    price: pkr(m.price) + (m.category === "RENT" ? "/month" : ""), corner: m.corner, verifiedDocs: m.verified,
  }));

  const ai = aiEnabled()
    ? await aiBotTurn({
        agencyName: agency.name, city: agency.city, tone: agency.aiTone, history, inventory,
        knownLead: { name: lead.name, purpose: req.purpose, type: req.propertyType, area: req.area, city: req.city, sizeMarla: req.sizeMin && req.sizeMax ? Math.round(((req.sizeMin + req.sizeMax) / 2) * 10) / 10 : req.sizeMax, budget: req.budgetMax },
      })
    : null;

  const turn = ai ?? ruleTurn(agency, req, lastCustomer, matches.slice(0, 3), conv.aiReplies === 0);

  // update lead with what we learned
  const L = turn.lead;
  await db.lead.update({
    where: { id: lead.id },
    data: {
      name: lead.name === "WhatsApp lead" && L.name ? L.name : undefined,
      purpose: L.purpose ?? undefined, propertyType: L.propertyType ?? undefined, city: L.city ?? undefined, area: L.area ?? undefined,
      sizeMin: L.sizeMarla ? L.sizeMarla * 0.95 : undefined, sizeMax: L.sizeMarla ? L.sizeMarla * 1.05 : undefined,
      budgetMax: L.budgetMax ?? undefined, temperature: L.temperature ?? undefined,
      stage: lead.stage === "NEW" ? "CONTACTED" : undefined,
    },
  });

  const r = await sendText(agency, conv, turn.reply, "AI");
  if (r.ok) await db.conversation.update({ where: { id: conv.id }, data: { aiReplies: { increment: 1 } } });
  if (turn.handoff || L.visitRequested) await handoff(agency, conv, lead, turn.handoff_reason ?? (L.visitRequested ? "Customer visit chahta hai" : "AI ne handoff kiya"));
}

/** Offline fallback when no AI key: parse requirement, share matches, hand off on human-intent words. */
function ruleTurn(agency: Agency, lead: Lead, text: string, matches: Awaited<ReturnType<typeof matchesForLead>>, first: boolean) {
  const f = parseQuery(text);
  const wantsHuman = HUMAN_WORDS.test(text);
  const greet = first ? `Assalam o Alaikum${lead.name && lead.name !== "WhatsApp lead" ? " " + lead.name.split(" ")[0] + " sahab" : ""}! ${agency.name} mein khush aamdeed. ` : "";
  let reply: string;
  if (wantsHuman) reply = `${greet}Ji zaroor, hamari team ka member thori dair mein aap se rabta karega. 🙏`;
  else if (matches.length) {
    reply = `${greet}Aapki requirement ke mutabiq ye options hain:\n` +
      matches.map((m, i) => `${i + 1}) ${sizeLabel(m.size, m.sizeUnit)} ${label(m.type)}, ${m.area}${m.block ? " " + m.block : ""} — ${pkr(m.price)}${m.category === "RENT" ? "/mo" : ""}`).join("\n") +
      `\nKya aap in mein se kisi ka visit karna chahenge?`;
  } else if (!lead.area && !f.area) reply = `${greet}Aap kis area / society mein property dhoond rahe hain, aur size (marla/kanal) kitna chahiye?`;
  else if (!lead.budgetMax && !f.priceMax) reply = `${greet}Shukriya! Aapka budget taqreeban kitna hai (lakh/crore mein)?`;
  else reply = `${greet}Shukriya! Is waqt exact match available nahi, hamari team naye options ke saath jald rabta karegi.`;
  return {
    reply,
    handoff: wantsHuman || (!matches.length && Boolean(lead.area || f.area) && Boolean(lead.budgetMax || f.priceMax)),
    handoff_reason: wantsHuman ? "Customer ne insaan / visit / price ki baat ki" : "Match nahi mila — agent naye options dhoonde",
    lead: {
      name: null, purpose: f.category === "RENT" ? ("RENT" as const) : null, propertyType: (f.type as "PLOT") ?? null, city: f.city ?? null, area: f.area ?? null,
      sizeMarla: f.sizeMaxMarla ? f.sizeMaxMarla / 1.05 : null, budgetMax: f.priceMax ?? null, temperature: wantsHuman ? ("HOT" as const) : null, visitRequested: /visit|dekhne/i.test(text) ? true : null,
    },
  };
}

export async function handoff(agency: Agency, conv: Conversation, lead: Lead, reason: string) {
  if (conv.mode === "HUMAN") return;
  await db.conversation.update({ where: { id: conv.id }, data: { mode: "HUMAN", handoffReason: reason, assignedId: lead.assignedId } });
  await db.lead.update({ where: { id: lead.id }, data: { temperature: "HOT", nextFollowUp: new Date() } });
  await db.activity.create({ data: { agencyId: agency.id, leadId: lead.id, type: "SYSTEM", body: `🤖→👤 AI ne conversation agent ko di: ${reason}` } });
}
