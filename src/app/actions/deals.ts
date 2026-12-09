"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { isManager, requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { parseAmount, parseDateInput } from "@/lib/parse";
import { allocate } from "@/lib/payments";
import { emitSafe } from "@/lib/workflows";
import { postDealCompleted, postPaymentReceived, post, methodKey } from "@/lib/ledger";

/** Accounting must never block the business action; failures are logged. */
async function safePost(fn: () => Promise<unknown>) {
  try { await fn(); } catch (e) { console.error("[ledger] posting failed", e); }
}

/** Agency received its commission from buyer/seller. */
export async function recordCommissionReceived(dealId: string, form: FormData) {
  const user = await requireUser();
  const deal = await db.deal.findFirst({ where: { id: dealId, agencyId: user.agencyId } });
  if (!deal) return;
  const amount = parseAmount(String(form.get("amount") || "")) ?? 0;
  if (amount <= 0) return;
  const method = String(form.get("method") || "CASH");
  await safePost(() => post(user.agencyId, { memo: `Commission received — ${deal.title}`, source: "COMMISSION_RECEIPT", sourceId: `${dealId}:${Date.now()}`, createdBy: user.name,
    lines: [{ sysKey: methodKey(method), debit: amount }, { sysKey: "AR_COMMISSION", credit: amount }] }));
  await audit(user, "COMMISSION_RECEIVED", "Deal", dealId, `${method} ${amount}`);
  revalidatePath(`/deals/${dealId}`);
}

function addMonths(d: Date, n: number) {
  const x = new Date(d);
  x.setMonth(x.getMonth() + n);
  return x;
}

export async function createDeal(form: FormData) {
  const user = await requireUser();
  const propertyId = String(form.get("propertyId") || "") || null;
  const leadId = String(form.get("leadId") || "") || null;
  const price = parseAmount(String(form.get("price") || "")) ?? 0;
  const token = parseAmount(String(form.get("tokenAmount") || "")) ?? 0;
  if (!price) redirect("/deals/new?error=Price%20zaroori%20hai");

  let property = null;
  if (propertyId) {
    property = await db.property.findFirst({ where: { id: propertyId, agencyId: user.agencyId } });
    if (property && (property.status === "SOLD" || property.status === "RENTED")) redirect(`/deals/new?error=Ye%20property%20pehle%20hi%20sold%20hai`);
    if (property && property.status === "HOLD" && property.holdById && property.holdById !== user.id && !isManager(user)) {
      redirect(`/deals/new?error=Ye%20unit%20kisi%20aur%20agent%20ke%20hold%20par%20hai`);
    }
  }
  const lead = leadId ? await db.lead.findFirst({ where: { id: leadId, agencyId: user.agencyId } }) : null;

  const kind = String(form.get("kind") || property?.category || "SALE");
  const deal = await db.deal.create({
    data: {
      agencyId: user.agencyId,
      propertyId: property?.id ?? null,
      leadId: lead?.id ?? null,
      agentId: String(form.get("agentId") || "") || lead?.assignedId || user.id,
      title: String(form.get("title") || "").trim() || (property ? property.title : `Deal with ${lead?.name ?? "buyer"}`),
      kind,
      stage: "TOKEN",
      buyerName: String(form.get("buyerName") || lead?.name || "").trim() || "Buyer",
      buyerPhone: String(form.get("buyerPhone") || lead?.phone || "").trim() || null,
      buyerCnic: String(form.get("buyerCnic") || lead?.cnic || "").trim() || null,
      buyerFiler: form.get("buyerFiler") !== "NON_FILER",
      sellerName: String(form.get("sellerName") || property?.ownerName || "").trim() || null,
      sellerPhone: String(form.get("sellerPhone") || property?.ownerPhone || "").trim() || null,
      sellerCnic: String(form.get("sellerCnic") || property?.ownerCnic || "").trim() || null,
      sellerFiler: form.get("sellerFiler") !== "NON_FILER",
      price,
      tokenAmount: token,
      commissionPct: parseFloat(String(form.get("commissionPct") || "1")) || 0,
      commissionSplitAgent: parseFloat(String(form.get("commissionSplitAgent") || "30")) || 0,
      coBrokerName: String(form.get("coBrokerName") || "").trim() || null,
      coBrokerSplit: parseFloat(String(form.get("coBrokerSplit") || "0")) || 0,
      notes: String(form.get("notes") || "").trim() || null,
    },
  });

  // Payment plan
  const plan = String(form.get("plan") || "LUMPSUM");
  const start = parseDateInput(form.get("startDate")) ?? new Date();
  const rows: { label: string; dueDate: Date; amount: number }[] = [];
  if (token > 0) rows.push({ label: "Token / Bayana", dueDate: new Date(), amount: token });
  const remaining = Math.max(0, price - token);
  if (plan === "INSTALLMENTS" && remaining > 0) {
    const downPct = parseFloat(String(form.get("downPct") || "20")) || 0;
    const possessionPct = parseFloat(String(form.get("possessionPct") || "0")) || 0;
    const count = Math.max(1, parseInt(String(form.get("count") || "24")) || 24);
    const every = String(form.get("frequency")) === "QUARTERLY" ? 3 : 1;
    const down = (price * downPct) / 100 - token;
    const balloon = (price * possessionPct) / 100;
    const each = Math.max(0, (remaining - Math.max(0, down) - balloon) / count);
    if (down > 0) rows.push({ label: "Down payment", dueDate: start, amount: down });
    const rounded = Math.round(each);
    for (let i = 1; i <= count; i++) {
      // last installment absorbs rounding so the schedule adds up to the exact price
      const amount = i === count ? Math.round(remaining - Math.max(0, down) - balloon - rounded * (count - 1)) : rounded;
      rows.push({ label: `Installment ${i}/${count}`, dueDate: addMonths(start, i * every), amount });
    }
    if (balloon > 0) rows.push({ label: "On possession / balloting", dueDate: addMonths(start, (count + 1) * every), amount: balloon });
  } else if (remaining > 0) {
    rows.push({ label: "Balance at transfer", dueDate: addMonths(start, 1), amount: remaining });
  }
  if (rows.length) await db.installment.createMany({ data: rows.map((r) => ({ ...r, agencyId: user.agencyId, dealId: deal.id })) });

  if (property) await db.property.update({ where: { id: property.id }, data: { status: "HOLD", holdUntil: null, holdById: user.id } });
  if (lead) await db.lead.update({ where: { id: lead.id }, data: { stage: "TOKEN" } });
  if (token > 0) {
    const first = await db.installment.findFirst({ where: { dealId: deal.id }, orderBy: { dueDate: "asc" } });
    const method = String(form.get("tokenMethod") || "CASH");
    const tp = await db.payment.create({ data: { agencyId: user.agencyId, dealId: deal.id, installmentId: first?.id, amount: token, method, reference: String(form.get("tokenRef") || "") || null } });
    await safePost(() => postPaymentReceived(tp.id));
    if (first) await db.installment.update({ where: { id: first.id }, data: { paid: token, status: "PAID" } });
  }
  await audit(user, "CREATE", "Deal", deal.id, deal.title);
  redirect(`/deals/${deal.id}`);
}

export async function setDealStage(id: string, form: FormData) {
  const user = await requireUser();
  const deal = await db.deal.findFirst({ where: { id, agencyId: user.agencyId } });
  if (!deal) return;
  const stage = String(form.get("stage"));
  await db.deal.update({ where: { id }, data: { stage, transferDate: stage === "COMPLETE" ? new Date() : deal.transferDate } });
  if (deal.propertyId) {
    if (stage === "COMPLETE") await db.property.update({ where: { id: deal.propertyId }, data: { status: deal.kind === "RENT" ? "RENTED" : "SOLD", holdUntil: null } });
    if (stage === "CANCELLED") await db.property.update({ where: { id: deal.propertyId }, data: { status: "AVAILABLE", holdUntil: null, holdById: null } });
  }
  if (deal.leadId && stage === "COMPLETE") await db.lead.update({ where: { id: deal.leadId }, data: { stage: "WON" } });
  if (stage === "COMPLETE") {
    await safePost(() => postDealCompleted(id, user.name));
    await emitSafe("deal.completed", user.agencyId, id, { leadId: deal.leadId });
  }
  await audit(user, "STAGE", "Deal", id, stage);
  revalidatePath(`/deals/${id}`);
}

export async function recordPayment(dealId: string, form: FormData) {
  const user = await requireUser();
  const deal = await db.deal.findFirst({ where: { id: dealId, agencyId: user.agencyId } });
  if (!deal) return;
  const amount = parseAmount(String(form.get("amount") || "")) ?? 0;
  if (amount <= 0) return;
  const method = String(form.get("method") || "CASH");
  const isCheque = method === "CHEQUE" || method === "PDC";
  const chequeDate = parseDateInput(form.get("chequeDate"));
  const installmentId = String(form.get("installmentId") || "") || null;
  const chequeStatus = isCheque ? (method === "PDC" ? "PENDING" : String(form.get("chequeStatus") || "PENDING")) : null;
  const pay = await db.payment.create({
    data: { agencyId: user.agencyId, dealId, installmentId, amount, method, reference: String(form.get("reference") || "") || null, chequeDate, chequeStatus, note: String(form.get("note") || "") || null },
  });
  // cheques/PDCs count only when cleared
  if (!isCheque || chequeStatus === "CLEARED") { await allocate(dealId, amount, installmentId); await safePost(() => postPaymentReceived(pay.id)); }
  await audit(user, "PAYMENT", "Deal", dealId, `${method} ${amount}`);
  revalidatePath(`/deals/${dealId}`);
  revalidatePath("/collections");
}

export async function setChequeStatus(paymentId: string, form: FormData) {
  const user = await requireUser();
  const p = await db.payment.findFirst({ where: { id: paymentId, agencyId: user.agencyId } });
  if (!p || !p.chequeStatus) return;
  const status = String(form.get("status"));
  if (p.chequeStatus === "CLEARED") return; // already allocated
  await db.payment.update({ where: { id: paymentId }, data: { chequeStatus: status } });
  if (status === "CLEARED") { await allocate(p.dealId, p.amount, p.installmentId); await safePost(() => postPaymentReceived(p.id)); }
  await audit(user, "CHEQUE", "Payment", paymentId, status);
  revalidatePath(`/deals/${p.dealId}`);
  revalidatePath("/collections");
}

export async function markReminded(installmentId: string) {
  const user = await requireUser();
  const inst = await db.installment.findFirst({ where: { id: installmentId, agencyId: user.agencyId }, include: { deal: true } });
  if (!inst) return;
  await db.installment.update({ where: { id: installmentId }, data: { remindedAt: new Date() } });
  await db.message.create({ data: { agencyId: user.agencyId, to: inst.deal.buyerPhone ?? "", body: `Reminder: ${inst.label}`, category: "UTILITY", status: "OPENED_LINK" } });
  revalidatePath("/collections");
}
