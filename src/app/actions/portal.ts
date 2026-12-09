"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireManager, requireUser, isManager } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { parseAmount, parseDateInput } from "@/lib/parse";
import { allocate, newPortalToken, PROOF_METHODS } from "@/lib/payments";
import { postPaymentReceived } from "@/lib/ledger";

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const MAX_PENDING_PER_DEAL = 10;

// ---------- Public: buyer submits "I have paid" from the portal (no login, secret link) ----------
export async function submitProof(token: string, form: FormData) {
  const deal = await db.deal.findUnique({ where: { portalToken: token } });
  if (!deal || deal.stage === "CANCELLED") redirect("/portal/invalid");
  const back = `/portal/${token}`;

  const amount = parseAmount(String(form.get("amount") || ""));
  const method = String(form.get("method") || "");
  const reference = String(form.get("reference") || "").trim().slice(0, 80);
  if (!amount || amount <= 0 || amount > deal.price * 1.5) redirect(`${back}?err=amount#pay`);
  if (!(PROOF_METHODS as readonly string[]).includes(method)) redirect(`${back}?err=method#pay`);
  if (reference.length < 4) redirect(`${back}?err=ref#pay`);

  const pending = await db.paymentProof.count({ where: { dealId: deal.id, status: "PENDING" } });
  if (pending >= MAX_PENDING_PER_DEAL) redirect(`${back}?err=toomany#pay`);
  if (await db.paymentProof.findFirst({ where: { dealId: deal.id, reference, status: { not: "REJECTED" } } })) redirect(`${back}?err=dupe#pay`);

  let imageData: string | null = null;
  const file = form.get("screenshot");
  if (file && typeof file === "object" && "size" in file && file.size > 0) {
    if (file.size > MAX_IMAGE_BYTES || !/^image\/(png|jpe?g|webp)$/.test(file.type)) redirect(`${back}?err=image#pay`);
    imageData = `data:${file.type};base64,${Buffer.from(await file.arrayBuffer()).toString("base64")}`;
  }

  const installmentId = String(form.get("installmentId") || "") || null;
  const validInst = installmentId ? await db.installment.findFirst({ where: { id: installmentId, dealId: deal.id } }) : null;
  const paidAt = parseDateInput(form.get("paidAt")) ?? new Date();

  await db.paymentProof.create({
    data: {
      agencyId: deal.agencyId, dealId: deal.id, installmentId: validInst?.id ?? null, amount, method, reference,
      paidAt: isNaN(paidAt.getTime()) ? new Date() : paidAt,
      payerName: String(form.get("payerName") || "").trim().slice(0, 80) || deal.buyerName,
      note: String(form.get("note") || "").trim().slice(0, 300) || null,
      imageData,
    },
  });
  await db.auditLog.create({ data: { agencyId: deal.agencyId, userName: `Buyer: ${deal.buyerName}`, action: "PROOF_SUBMITTED", entity: "Deal", entityId: deal.id, detail: `${method} ${amount} ref ${reference}` } });
  redirect(`${back}?sent=1#pay`);
}

// ---------- Agency side ----------
export async function enablePortal(dealId: string) {
  const user = await requireUser();
  const deal = await db.deal.findFirst({ where: { id: dealId, agencyId: user.agencyId } });
  if (!deal) return;
  await db.deal.update({ where: { id: dealId }, data: { portalToken: newPortalToken() } });
  await audit(user, deal.portalToken ? "PORTAL_LINK_RESET" : "PORTAL_ENABLED", "Deal", dealId);
  revalidatePath(`/deals/${dealId}`);
}

export async function disablePortal(dealId: string) {
  const user = await requireUser();
  await db.deal.updateMany({ where: { id: dealId, agencyId: user.agencyId }, data: { portalToken: null } });
  await audit(user, "PORTAL_DISABLED", "Deal", dealId);
  revalidatePath(`/deals/${dealId}`);
}

export async function approveProof(proofId: string, form: FormData) {
  const user = await requireUser();
  const proof = await db.paymentProof.findFirst({ where: { id: proofId, agencyId: user.agencyId, status: "PENDING" }, include: { deal: true } });
  if (!proof) return;
  if (!isManager(user) && proof.deal.agentId !== user.id) return;
  const amount = parseAmount(String(form.get("amount") || "")) ?? proof.amount; // verifier can correct the amount
  const isCheque = proof.method === "CHEQUE";
  const methodMap: Record<string, string> = { CASH_DEPOSIT: "IBFT" };
  const payment = await db.payment.create({
    data: {
      agencyId: user.agencyId, dealId: proof.dealId, installmentId: proof.installmentId, amount,
      method: methodMap[proof.method] ?? proof.method, reference: proof.reference, receivedAt: proof.paidAt,
      chequeStatus: isCheque ? "PENDING" : null, note: `Buyer portal proof${proof.note ? ": " + proof.note : ""}`,
    },
  });
  if (!isCheque) {
    await allocate(proof.dealId, amount, proof.installmentId);
    try { await postPaymentReceived(payment.id); } catch (e) { console.error("[ledger] posting failed", e); }
  }
  await db.paymentProof.update({ where: { id: proofId }, data: { status: "APPROVED", reviewedBy: user.name, reviewedAt: new Date(), paymentId: payment.id, amount } });
  await audit(user, "PROOF_APPROVED", "Deal", proof.dealId, `${proof.method} ${amount}`);
  revalidatePath(`/deals/${proof.dealId}`);
  revalidatePath("/collections");
}

export async function rejectProof(proofId: string, form: FormData) {
  const user = await requireUser();
  const proof = await db.paymentProof.findFirst({ where: { id: proofId, agencyId: user.agencyId, status: "PENDING" }, include: { deal: true } });
  if (!proof) return;
  if (!isManager(user) && proof.deal.agentId !== user.id) return;
  await db.paymentProof.update({ where: { id: proofId }, data: { status: "REJECTED", reviewedBy: user.name, reviewedAt: new Date(), rejectReason: String(form.get("reason") || "").slice(0, 200) || "Payment bank mein nahi mili" } });
  await audit(user, "PROOF_REJECTED", "Deal", proof.dealId);
  revalidatePath(`/deals/${proof.dealId}`);
  revalidatePath("/collections");
}

export async function updatePaymentSettings(form: FormData) {
  const user = await requireManager();
  const v = (k: string) => String(form.get(k) || "").trim().slice(0, 120) || null;
  await db.agency.update({
    where: { id: user.agencyId },
    data: { bankName: v("bankName"), bankTitle: v("bankTitle"), iban: v("iban")?.replace(/\s/g, "").toUpperCase() ?? null, raastId: v("raastId"), jazzcashNumber: v("jazzcashNumber"), easypaisaNumber: v("easypaisaNumber"), paymentNote: String(form.get("paymentNote") || "").trim().slice(0, 500) || null },
  });
  await audit(user, "UPDATE", "PaymentSettings", user.agencyId);
  revalidatePath("/settings");
}
