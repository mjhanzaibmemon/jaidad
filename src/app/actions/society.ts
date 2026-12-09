"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireManager, requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { parseAmount } from "@/lib/parse";
import { methodKey, post } from "@/lib/ledger";
import { duesForProperty, generateMaintenanceBills, periodOf, runBallot } from "@/lib/society";

const back = (tab: string, q = "") => `/society?tab=${tab}${q}`;

export async function saveProjectSociety(projectId: string, form: FormData) {
  const user = await requireManager();
  await db.project.updateMany({
    where: { id: projectId, agencyId: user.agencyId },
    data: { maintenancePerMarla: parseAmount(String(form.get("rate") || "0")) ?? 0, transferFee: parseAmount(String(form.get("fee") || "0")) ?? 0 },
  });
  await audit(user, "UPDATE", "ProjectSociety", projectId);
  revalidatePath("/society");
}

// ---- balloting ----
export async function createBallot(form: FormData) {
  const user = await requireManager();
  const projectId = String(form.get("projectId") || "");
  const sizeMarla = parseFloat(String(form.get("sizeMarla") || "0"));
  if (!(await db.project.findFirst({ where: { id: projectId, agencyId: user.agencyId } })) || !sizeMarla) redirect(back("ballot", "&err=Project%20aur%20size%20chunein"));
  const b = await db.ballot.create({ data: { agencyId: user.agencyId, projectId, sizeMarla, name: String(form.get("name") || "").trim() || `${sizeMarla} marla ballot` } });
  await audit(user, "CREATE", "Ballot", b.id, b.name);
  redirect(`/society/ballot/${b.id}`);
}

export async function executeBallot(ballotId: string) {
  const user = await requireManager();
  const b = await db.ballot.findFirst({ where: { id: ballotId, agencyId: user.agencyId } });
  if (!b) return;
  try {
    const r = await runBallot(b.id, user.name);
    await audit(user, "BALLOT_RUN", "Ballot", b.id, `${r.allocated} allocated, ${r.waiting} waiting`);
  } catch (e) {
    redirect(`/society/ballot/${b.id}?err=${encodeURIComponent(e instanceof Error ? e.message : "Ballot fail")}`);
  }
  redirect(`/society/ballot/${b.id}`);
}

// ---- transfers ----
export async function createTransfer(form: FormData) {
  const user = await requireUser();
  const propertyId = String(form.get("propertyId") || "");
  const p = await db.property.findFirst({ where: { id: propertyId, agencyId: user.agencyId }, include: { project: true } });
  const toName = String(form.get("toName") || "").trim();
  if (!p || !toName) redirect(back("transfers", "&err=Property%20aur%20naye%20malik%20ka%20naam%20zaroori"));
  const t = await db.transferRequest.create({
    data: {
      agencyId: user.agencyId, propertyId, fromName: String(form.get("fromName") || p.ownerName || "").trim() || "—", fromCnic: String(form.get("fromCnic") || p.ownerCnic || "") || null,
      toName, toCnic: String(form.get("toCnic") || "") || null, toPhone: String(form.get("toPhone") || "") || null,
      fee: parseAmount(String(form.get("fee") || "")) ?? p.project?.transferFee ?? 0, psid: String(form.get("psid") || "") || null, notes: String(form.get("notes") || "") || null,
    },
  });
  await audit(user, "CREATE", "Transfer", t.id, `${p.title} → ${toName}`);
  redirect(back("transfers"));
}

export async function transferStep(id: string, form: FormData) {
  const user = await requireManager();
  const t = await db.transferRequest.findFirst({ where: { id, agencyId: user.agencyId } });
  if (!t) return;
  const step = String(form.get("step"));
  if (step === "FEE_PAID" && !t.feePaid) {
    const method = String(form.get("method") || "CASH");
    await db.transferRequest.update({ where: { id }, data: { feePaid: true } });
    if (t.fee > 0) await post(user.agencyId, { memo: `Transfer fee — ${t.fromName} → ${t.toName}`, source: "TRANSFER_FEE", sourceId: t.id, createdBy: user.name, lines: [{ sysKey: methodKey(method), debit: t.fee }, { sysKey: "TRANSFER_FEE_INCOME", credit: t.fee }] });
  } else if (step === "NDC") {
    const dues = await duesForProperty(t.propertyId);
    if (dues.total > 0.5) redirect(back("transfers", `&err=${encodeURIComponent(`NDC nahi ho sakta: Rs ${Math.round(dues.total).toLocaleString()} baqi (maintenance ${Math.round(dues.maintenance)}, qistein ${Math.round(dues.installments)})`)}`));
    if (!t.feePaid && t.fee > 0) redirect(back("transfers", "&err=Pehle%20transfer%20fee%20receive%20karein"));
    await db.transferRequest.update({ where: { id }, data: { status: "NDC_ISSUED", ndcNumber: `NDC-${new Date().getFullYear()}-${t.id.slice(-6).toUpperCase()}` } });
  } else if (step === "BIOMETRIC" && t.status === "NDC_ISSUED") {
    await db.transferRequest.update({ where: { id }, data: { status: "BIOMETRIC", psid: String(form.get("psid") || "") || t.psid } });
  } else if (step === "COMPLETE" && (t.status === "BIOMETRIC" || t.status === "NDC_ISSUED")) {
    await db.$transaction([
      db.transferRequest.update({ where: { id }, data: { status: "TRANSFERRED" } }),
      db.property.update({ where: { id: t.propertyId }, data: { ownerName: t.toName, ownerCnic: t.toCnic, ownerPhone: t.toPhone, status: "SOLD" } }),
    ]);
  } else if (step === "REJECT") {
    await db.transferRequest.update({ where: { id }, data: { status: "REJECTED" } });
  }
  await audit(user, `TRANSFER_${step}`, "Transfer", id);
  revalidatePath("/society");
}

// ---- maintenance ----
export async function generateBillsNow(form: FormData) {
  const user = await requireManager();
  const period = String(form.get("period") || periodOf());
  const n = await generateMaintenanceBills(user.agencyId, /^\d{4}-\d{2}$/.test(period) ? period : periodOf());
  await audit(user, "MAINT_GENERATE", "MaintenanceBill", undefined, `${period}: ${n}`);
  redirect(back("maintenance", `&period=${period}&made=${n}`));
}

export async function payMaintenance(billId: string, form: FormData) {
  const user = await requireUser();
  const b = await db.maintenanceBill.findFirst({ where: { id: billId, agencyId: user.agencyId } });
  if (!b) return;
  const amount = Math.min(b.amount - b.paid, parseAmount(String(form.get("amount") || "")) ?? b.amount - b.paid);
  if (amount <= 0) return;
  const method = String(form.get("method") || "CASH");
  await db.maintenanceBill.update({ where: { id: billId }, data: { paid: b.paid + amount, paidAt: new Date(), method } });
  await post(user.agencyId, { memo: `Maintenance received ${b.period}`, source: "MAINT_PAY", sourceId: `${b.id}:${Date.now()}`, createdBy: user.name, lines: [{ sysKey: methodKey(method), debit: amount }, { sysKey: "AR_MAINT", credit: amount }] });
  await audit(user, "MAINT_PAID", "MaintenanceBill", billId, String(amount));
  revalidatePath("/society");
}
