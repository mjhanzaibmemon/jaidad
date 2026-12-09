"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireManager } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { parseAmount, parseDateInput } from "@/lib/parse";
import { ensureChart, post } from "@/lib/ledger";

export async function addExpense(form: FormData) {
  const user = await requireManager();
  await ensureChart(user.agencyId);
  const amount = parseAmount(String(form.get("amount") || "")) ?? 0;
  const accountId = String(form.get("accountId") || "");
  const paidFromId = String(form.get("paidFromId") || "");
  const [exp, from] = await Promise.all([
    db.account.findFirst({ where: { id: accountId, agencyId: user.agencyId } }),
    db.account.findFirst({ where: { id: paidFromId, agencyId: user.agencyId, type: { in: ["ASSET", "LIABILITY"] } } }),
  ]);
  if (!exp || !from || amount <= 0) redirect("/accounts/expenses?err=Account%2C%20raqam%20sahi%20chunein");
  const projectId = String(form.get("projectId") || "") || null;
  const budgetLineId = String(form.get("budgetLineId") || "") || null;
  const e = await db.expense.create({
    data: { agencyId: user.agencyId, date: parseDateInput(form.get("date")) ?? new Date(), accountId, paidFromId, amount, vendor: String(form.get("vendor") || "").trim() || null, note: String(form.get("note") || "").trim() || null, projectId, budgetLineId, createdBy: user.name },
  });
  await post(user.agencyId, {
    date: e.date, memo: `Expense: ${exp.name}${e.vendor ? " — " + e.vendor : ""}${e.note ? " (" + e.note + ")" : ""}`, source: "EXPENSE", sourceId: e.id, projectId, createdBy: user.name,
    lines: [{ accountId: exp.type === "EXPENSE" || exp.type === "ASSET" ? exp.id : exp.id, debit: amount }, { accountId: from.id, credit: amount }],
  });
  await audit(user, "CREATE", "Expense", e.id, `${exp.name} ${amount}`);
  revalidatePath("/accounts/expenses");
  revalidatePath("/accounts");
}

export async function deleteExpense(id: string) {
  const user = await requireManager();
  const e = await db.expense.findFirst({ where: { id, agencyId: user.agencyId } });
  if (!e) return;
  await db.journalEntry.deleteMany({ where: { agencyId: user.agencyId, source: "EXPENSE", sourceId: id } });
  await db.expense.delete({ where: { id } });
  await audit(user, "DELETE", "Expense", id, String(e.amount));
  revalidatePath("/accounts/expenses");
}

/** Manual journal: up to 6 lines; must balance. */
export async function addJournal(form: FormData) {
  const user = await requireManager();
  const lines: { accountId: string; debit: number; credit: number }[] = [];
  for (let i = 0; i < 6; i++) {
    const accountId = String(form.get(`acc${i}`) || "");
    const debit = parseAmount(String(form.get(`dr${i}`) || "")) ?? 0;
    const credit = parseAmount(String(form.get(`cr${i}`) || "")) ?? 0;
    if (accountId && (debit > 0 || credit > 0)) lines.push({ accountId, debit, credit });
  }
  const valid = await db.account.count({ where: { agencyId: user.agencyId, id: { in: lines.map((l) => l.accountId) } } });
  const dr = lines.reduce((s, l) => s + l.debit, 0), cr = lines.reduce((s, l) => s + l.credit, 0);
  if (lines.length < 2 || valid !== new Set(lines.map((l) => l.accountId)).size || Math.abs(dr - cr) > 0.5) {
    redirect(`/accounts/journal?err=${encodeURIComponent(`Entry balance nahi: Debit ${dr} vs Credit ${cr}`)}`);
  }
  const memo = String(form.get("memo") || "").trim() || "Manual journal";
  const e = await post(user.agencyId, { date: parseDateInput(form.get("date")) ?? new Date(), memo, source: "MANUAL", createdBy: user.name, lines });
  await audit(user, "CREATE", "Journal", e.id, memo);
  revalidatePath("/accounts/journal");
  redirect("/accounts/journal?ok=1");
}

export async function addAccount(form: FormData) {
  const user = await requireManager();
  await ensureChart(user.agencyId);
  const code = String(form.get("code") || "").trim();
  const name = String(form.get("name") || "").trim();
  const type = String(form.get("type") || "EXPENSE");
  if (!code || !name || !["ASSET", "LIABILITY", "EQUITY", "INCOME", "EXPENSE"].includes(type)) redirect("/accounts/chart?err=Code%20aur%20naam%20likhein");
  if (await db.account.findFirst({ where: { agencyId: user.agencyId, code } })) redirect("/accounts/chart?err=Ye%20code%20pehle%20se%20hai");
  await db.account.create({ data: { agencyId: user.agencyId, code, name, type } });
  await audit(user, "CREATE", "Account", code, name);
  revalidatePath("/accounts/chart");
}
