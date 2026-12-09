"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireManager } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { parseAmount, parseDateInput } from "@/lib/parse";
import { methodKey, post } from "@/lib/ledger";

const path = (projectId: string, q = "") => `/construction/${projectId}${q}`;

async function project(agencyId: string, id: string) {
  return db.project.findFirst({ where: { id, agencyId } });
}

export async function addBudgetLine(projectId: string, form: FormData) {
  const user = await requireManager();
  if (!(await project(user.agencyId, projectId))) return;
  const name = String(form.get("name") || "").trim();
  const budget = parseAmount(String(form.get("budget") || "")) ?? 0;
  if (!name || budget <= 0) redirect(path(projectId, "?err=Naam%20aur%20budget%20likhein"));
  const count = await db.budgetLine.count({ where: { projectId } });
  await db.budgetLine.create({ data: { agencyId: user.agencyId, projectId, name, budget, code: String(form.get("code") || "").trim() || `B${String(count + 1).padStart(2, "0")}` } });
  await db.project.update({ where: { id: projectId }, data: { isConstruction: true } });
  await audit(user, "CREATE", "BudgetLine", projectId, `${name} ${budget}`);
  revalidatePath(path(projectId));
}

export async function createPO(projectId: string, form: FormData) {
  const user = await requireManager();
  if (!(await project(user.agencyId, projectId))) return;
  const items: { item: string; qty: number; unit: string; rate: number }[] = [];
  for (let i = 0; i < 6; i++) {
    const item = String(form.get(`item${i}`) || "").trim();
    const qty = parseFloat(String(form.get(`qty${i}`) || "0")) || 0;
    const rate = parseAmount(String(form.get(`rate${i}`) || "")) ?? 0;
    if (item && qty > 0 && rate > 0) items.push({ item, qty, unit: String(form.get(`unit${i}`) || "").trim(), rate });
  }
  const vendor = String(form.get("vendor") || "").trim();
  if (!vendor || !items.length) redirect(path(projectId, "?err=Vendor%20aur%20kam%20az%20kam%20ek%20item%20likhein"));
  const count = await db.purchaseOrder.count({ where: { agencyId: user.agencyId } });
  const po = await db.purchaseOrder.create({
    data: {
      agencyId: user.agencyId, projectId, budgetLineId: String(form.get("budgetLineId") || "") || null, vendor,
      number: `PO-${new Date().getFullYear()}-${String(count + 1).padStart(4, "0")}`, date: parseDateInput(form.get("date")) ?? new Date(),
      items: JSON.stringify(items), total: Math.round(items.reduce((s, i) => s + i.qty * i.rate, 0)), createdBy: user.name,
    },
  });
  await audit(user, "CREATE", "PurchaseOrder", po.id, `${po.number} ${po.total}`);
  revalidatePath(path(projectId));
}

export async function poStep(poId: string, form: FormData) {
  const user = await requireManager();
  const po = await db.purchaseOrder.findFirst({ where: { id: poId, agencyId: user.agencyId } });
  if (!po) return;
  const step = String(form.get("step"));
  const receive = () => post(user.agencyId, { date: new Date(), memo: `Material received ${po.number} — ${po.vendor}`, source: "PO_RECEIVE", sourceId: po.id, projectId: po.projectId, createdBy: user.name, lines: [{ sysKey: "WIP", debit: po.total }, { sysKey: "SUPPLIER_PAYABLE", credit: po.total }] });
  if (step === "APPROVED" && po.status === "DRAFT") await db.purchaseOrder.update({ where: { id: poId }, data: { status: "APPROVED" } });
  else if (step === "RECEIVED" && ["APPROVED", "DRAFT"].includes(po.status)) { await receive(); await db.purchaseOrder.update({ where: { id: poId }, data: { status: "RECEIVED" } }); }
  else if (step === "PAID" && po.status !== "PAID" && po.status !== "CANCELLED") {
    await receive(); // idempotent
    await post(user.agencyId, { memo: `Supplier paid ${po.number} — ${po.vendor}`, source: "PO_PAY", sourceId: po.id, projectId: po.projectId, createdBy: user.name, lines: [{ sysKey: "SUPPLIER_PAYABLE", debit: po.total }, { sysKey: methodKey(String(form.get("method") || "IBFT")), credit: po.total }] });
    await db.purchaseOrder.update({ where: { id: poId }, data: { status: "PAID" } });
  } else if (step === "CANCELLED" && ["DRAFT", "APPROVED"].includes(po.status)) await db.purchaseOrder.update({ where: { id: poId }, data: { status: "CANCELLED" } });
  await audit(user, `PO_${step}`, "PurchaseOrder", poId);
  revalidatePath(path(po.projectId));
}

export async function createContractorBill(projectId: string, form: FormData) {
  const user = await requireManager();
  if (!(await project(user.agencyId, projectId))) return;
  const workDone = parseAmount(String(form.get("workDone") || "")) ?? 0;
  const retentionPct = parseFloat(String(form.get("retentionPct") || "5")) || 0;
  const advanceRecovery = parseAmount(String(form.get("advanceRecovery") || "")) ?? 0;
  const contractor = String(form.get("contractor") || "").trim();
  if (!contractor || workDone <= 0) redirect(path(projectId, "?err=Thekedar%20aur%20kaam%20ki%20value%20likhein"));
  const net = Math.round(workDone - (workDone * retentionPct) / 100 - advanceRecovery);
  const count = await db.contractorBill.count({ where: { projectId, contractor } });
  const bill = await db.contractorBill.create({
    data: { agencyId: user.agencyId, projectId, budgetLineId: String(form.get("budgetLineId") || "") || null, contractor, billNo: String(form.get("billNo") || "").trim() || `IPC-${count + 1}`, date: parseDateInput(form.get("date")) ?? new Date(), workDone, retentionPct, advanceRecovery, netPayable: net, note: String(form.get("note") || "") || null },
  });
  await audit(user, "CREATE", "ContractorBill", bill.id, `${contractor} ${workDone}`);
  revalidatePath(path(projectId));
}

export async function billStep(billId: string, form: FormData) {
  const user = await requireManager();
  const b = await db.contractorBill.findFirst({ where: { id: billId, agencyId: user.agencyId } });
  if (!b) return;
  const step = String(form.get("step"));
  if (step === "APPROVED" && b.status === "SUBMITTED") {
    const retention = (b.workDone * b.retentionPct) / 100;
    await post(user.agencyId, {
      date: b.date, memo: `Contractor bill ${b.billNo} — ${b.contractor}`, source: "CONTRACTOR_BILL", sourceId: b.id, projectId: b.projectId, createdBy: user.name,
      lines: [{ sysKey: "WIP", debit: b.workDone }, { sysKey: "RETENTION_PAYABLE", credit: retention }, { sysKey: "CONTRACTOR_ADVANCE", credit: b.advanceRecovery }, { sysKey: "CONTRACTOR_PAYABLE", credit: b.netPayable }],
    });
    await db.contractorBill.update({ where: { id: billId }, data: { status: "APPROVED" } });
  } else if (step === "PAID" && b.status === "APPROVED") {
    await post(user.agencyId, { memo: `Contractor paid ${b.billNo} — ${b.contractor}`, source: "CONTRACTOR_PAY", sourceId: b.id, projectId: b.projectId, createdBy: user.name, lines: [{ sysKey: "CONTRACTOR_PAYABLE", debit: b.netPayable }, { sysKey: methodKey(String(form.get("method") || "IBFT")), credit: b.netPayable }] });
    await db.contractorBill.update({ where: { id: billId }, data: { status: "PAID" } });
  } else if (step === "REJECTED" && b.status === "SUBMITTED") await db.contractorBill.update({ where: { id: billId }, data: { status: "REJECTED" } });
  await audit(user, `BILL_${step}`, "ContractorBill", billId);
  revalidatePath(path(b.projectId));
}

export async function contractorAdvance(projectId: string, form: FormData) {
  const user = await requireManager();
  if (!(await project(user.agencyId, projectId))) return;
  const amount = parseAmount(String(form.get("amount") || "")) ?? 0;
  const contractor = String(form.get("contractor") || "").trim();
  if (amount <= 0 || !contractor) return;
  await post(user.agencyId, { memo: `Mobilization advance — ${contractor}`, source: "CONTRACTOR_ADVANCE", sourceId: `${projectId}:${Date.now()}`, projectId, createdBy: user.name, lines: [{ sysKey: "CONTRACTOR_ADVANCE", debit: amount }, { sysKey: methodKey(String(form.get("method") || "IBFT")), credit: amount }] });
  await audit(user, "CONTRACTOR_ADVANCE", "Project", projectId, `${contractor} ${amount}`);
  revalidatePath(path(projectId));
}
