"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireManager } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { parseAmount, parseDateInput } from "@/lib/parse";
import { methodKey, post } from "@/lib/ledger";

export async function addEmployee(form: FormData) {
  const user = await requireManager();
  const s = (k: string) => String(form.get(k) || "").trim();
  const basic = parseAmount(s("basicSalary")) ?? 0;
  if (!s("name") || basic <= 0) redirect("/hr?err=Naam%20aur%20tankhwah%20likhein");
  const e = await db.employee.create({
    data: {
      agencyId: user.agencyId, name: s("name"), cnic: s("cnic") || null, phone: s("phone") || null, designation: s("designation") || null,
      basicSalary: basic, allowances: parseAmount(s("allowances")) ?? 0, joinDate: parseDateInput(form.get("joinDate")) ?? new Date(),
      bankAccount: s("bankAccount") || null, userId: s("userId") || null,
    },
  });
  await audit(user, "CREATE", "Employee", e.id, e.name);
  revalidatePath("/hr");
}

export async function toggleEmployee(id: string) {
  const user = await requireManager();
  const e = await db.employee.findFirst({ where: { id, agencyId: user.agencyId } });
  if (!e) return;
  await db.employee.update({ where: { id }, data: { active: !e.active } });
  revalidatePath("/hr");
}

/** Save the attendance sheet for one day: fields att_<employeeId> = P | A | L | H */
export async function saveAttendance(form: FormData) {
  const user = await requireManager();
  const date = String(form.get("date") || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
  const emps = await db.employee.findMany({ where: { agencyId: user.agencyId, active: true }, select: { id: true } });
  for (const e of emps) {
    const status = String(form.get(`att_${e.id}`) || "");
    if (!["P", "A", "L", "H"].includes(status)) continue;
    await db.attendance.upsert({ where: { employeeId_date: { employeeId: e.id, date } }, create: { employeeId: e.id, date, status }, update: { status } });
  }
  await audit(user, "ATTENDANCE", "Attendance", date);
  redirect(`/hr?tab=attendance&date=${date}&saved=1`);
}

/**
 * Build (or rebuild) a draft payroll for YYYY-MM:
 * basic + allowances − absent-day deduction (A = 1 day, H = 0.5 day, per 30-day month) + agent commission
 * from deals completed in that month (agent share). Tax is entered per payslip.
 */
export async function buildPayroll(form: FormData) {
  const user = await requireManager();
  const period = String(form.get("period") || "");
  if (!/^\d{4}-\d{2}$/.test(period)) return;
  const existing = await db.payrollRun.findUnique({ where: { agencyId_period: { agencyId: user.agencyId, period } } });
  if (existing?.status === "POSTED") redirect(`/hr?tab=payroll&period=${period}&err=Ye%20payroll%20post%20ho%20chuka%20hai`);
  const [y, m] = period.split("-").map(Number);
  const from = new Date(y, m - 1, 1), to = new Date(y, m, 1);
  const emps = await db.employee.findMany({ where: { agencyId: user.agencyId, active: true }, include: { attendance: { where: { date: { startsWith: period } } } } });
  const deals = await db.deal.findMany({ where: { agencyId: user.agencyId, stage: "COMPLETE", transferDate: { gte: from, lt: to } } });
  const run = existing ?? (await db.payrollRun.create({ data: { agencyId: user.agencyId, period } }));
  await db.payslip.deleteMany({ where: { runId: run.id } });
  let total = 0;
  for (const e of emps) {
    const absent = e.attendance.reduce((s, a) => s + (a.status === "A" ? 1 : a.status === "H" ? 0.5 : 0), 0);
    const deductions = Math.round(((e.basicSalary + e.allowances) / 30) * absent);
    const commission = Math.round(
      deals.filter((d) => e.userId && d.agentId === e.userId).reduce((s, d) => {
        const c = d.kind === "RENT" ? d.price * d.commissionPct : (d.price * d.commissionPct) / 100;
        return s + ((c - (c * d.coBrokerSplit) / 100) * d.commissionSplitAgent) / 100;
      }, 0),
    );
    const net = e.basicSalary + e.allowances + commission - deductions;
    total += net;
    await db.payslip.create({ data: { runId: run.id, employeeId: e.id, basic: e.basicSalary, allowances: e.allowances, commission, absentDays: absent, deductions, net } });
  }
  await db.payrollRun.update({ where: { id: run.id }, data: { total } });
  await audit(user, "PAYROLL_BUILD", "PayrollRun", run.id, `${period} ${total}`);
  redirect(`/hr?tab=payroll&period=${period}`);
}

export async function setPayslipTax(slipId: string, form: FormData) {
  const user = await requireManager();
  const slip = await db.payslip.findFirst({ where: { id: slipId, run: { agencyId: user.agencyId, status: "DRAFT" } } });
  if (!slip) return;
  const tax = parseAmount(String(form.get("tax") || "0")) ?? 0;
  const net = slip.basic + slip.allowances + slip.commission - slip.deductions - tax;
  await db.payslip.update({ where: { id: slipId }, data: { tax, net } });
  const sum = await db.payslip.aggregate({ where: { runId: slip.runId }, _sum: { net: true } });
  await db.payrollRun.update({ where: { id: slip.runId }, data: { total: sum._sum.net ?? 0 } });
  revalidatePath("/hr");
}

/** Post payroll: salaries + commission expense, tax withheld, paid from bank/cash. */
export async function postPayroll(runId: string, form: FormData) {
  const user = await requireManager();
  const run = await db.payrollRun.findFirst({ where: { id: runId, agencyId: user.agencyId, status: "DRAFT" }, include: { payslips: true } });
  if (!run || !run.payslips.length) return;
  const salaries = run.payslips.reduce((s, p) => s + p.basic + p.allowances - p.deductions, 0);
  const commission = run.payslips.reduce((s, p) => s + p.commission, 0);
  const tax = run.payslips.reduce((s, p) => s + p.tax, 0);
  const net = run.payslips.reduce((s, p) => s + p.net, 0);
  const [y, m] = run.period.split("-").map(Number);
  await post(user.agencyId, {
    date: new Date(y, m, 0, 12), memo: `Payroll ${run.period}`, source: "PAYROLL", sourceId: run.id, createdBy: user.name,
    lines: [
      { sysKey: "SALARIES", debit: salaries },
      // agent commission was already expensed on deal completion -> settle the payable
      { sysKey: "COMMISSION_PAYABLE", debit: commission, note: "agent commission paid" },
      { sysKey: "WHT_PAYABLE", credit: tax },
      { sysKey: methodKey(String(form.get("method") || "IBFT")), credit: net },
    ],
  });
  await db.payrollRun.update({ where: { id: runId }, data: { status: "POSTED", postedAt: new Date() } });
  await audit(user, "PAYROLL_POST", "PayrollRun", runId, `${run.period} ${net}`);
  revalidatePath("/hr");
}
