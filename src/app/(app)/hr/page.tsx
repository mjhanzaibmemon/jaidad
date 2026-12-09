import Link from "next/link";
import { db } from "@/lib/db";
import { requireManager } from "@/lib/auth";
import { addEmployee, buildPayroll, postPayroll, saveAttendance, setPayslipTax, toggleEmployee } from "@/app/actions/hr";
import { todayInput } from "@/lib/parse";
import { dateLabel, rs } from "@/lib/format";
import { Alert, Field, PageHeader, Select } from "@/components/ui";
import { ConfirmButton, PrintButton, Submit } from "@/components/client";

const TABS = [["staff", "Staff"], ["attendance", "Attendance"], ["payroll", "Payroll"]] as const;

export default async function HR({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const user = await requireManager();
  const tab = sp.tab ?? "staff";
  const date = sp.date ?? todayInput();
  const period = sp.period ?? todayInput().slice(0, 7);
  const [emps, users] = await Promise.all([
    db.employee.findMany({ where: { agencyId: user.agencyId }, orderBy: [{ active: "desc" }, { name: "asc" }], include: { attendance: { where: { date } } } }),
    db.user.findMany({ where: { agencyId: user.agencyId }, select: { id: true, name: true } }),
  ]);
  const run = tab === "payroll" ? await db.payrollRun.findUnique({ where: { agencyId_period: { agencyId: user.agencyId, period } }, include: { payslips: { include: { employee: true } } } }) : null;

  return (
    <div>
      <PageHeader title="HR & payroll" subtitle="Staff, rozana haazri, aur tankhwah + agent commission ka payroll (accounts mein khud post)" />
      <div className="mb-4 flex gap-1.5">{TABS.map(([k, l]) => <Link key={k} href={`/hr?tab=${k}`} className={`badge px-3 py-1.5 text-xs ${tab === k ? "bg-slate-800 text-white" : "bg-white text-slate-700 ring-1 ring-slate-200"}`}>{l}</Link>)}</div>
      {sp.err && <Alert tone="error">{sp.err}</Alert>}
      {sp.saved && <Alert tone="ok">Haazri save ho gayi.</Alert>}

      {tab === "staff" && (
        <div className="space-y-4">
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[640px]">
              <thead className="bg-slate-50"><tr><th className="th">Naam</th><th className="th">Designation</th><th className="th text-right">Basic</th><th className="th text-right">Allowances</th><th className="th">Joined</th><th className="th"></th></tr></thead>
              <tbody>
                {emps.map((e) => (
                  <tr key={e.id} className={`border-t border-slate-100 text-sm ${e.active ? "" : "opacity-50"}`}>
                    <td className="td"><b>{e.name}</b><div className="text-xs text-slate-500">{e.phone}{e.cnic ? ` · ${e.cnic}` : ""}{e.userId ? " · CRM user (commission jurti hai)" : ""}</div></td>
                    <td className="td text-xs">{e.designation}</td><td className="td text-right">{rs(e.basicSalary)}</td><td className="td text-right">{rs(e.allowances)}</td><td className="td text-xs">{dateLabel(e.joinDate)}</td>
                    <td className="td"><form action={toggleEmployee.bind(null, e.id)}><Submit className="btn-ghost px-2 py-1 text-xs">{e.active ? "Deactivate" : "Activate"}</Submit></form></td>
                  </tr>
                ))}
                {emps.length === 0 && <tr><td className="td text-slate-500" colSpan={6}>Abhi koi staff nahi.</td></tr>}
              </tbody>
            </table>
          </div>
          <form action={addEmployee} className="card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
            <h2 className="font-semibold sm:col-span-2 lg:col-span-4">+ Staff member</h2>
            <Field label="Naam *"><input name="name" required className="input" /></Field>
            <Field label="Designation"><input name="designation" className="input" placeholder="Sales agent, office boy…" /></Field>
            <Field label="Mobile"><input name="phone" className="input" /></Field>
            <Field label="CNIC"><input name="cnic" className="input" /></Field>
            <Field label="Basic salary *"><input name="basicSalary" required className="input" placeholder="45000" /></Field>
            <Field label="Allowances"><input name="allowances" className="input" placeholder="fuel, mobile" /></Field>
            <Field label="Joining date"><input type="date" name="joinDate" defaultValue={todayInput()} className="input" /></Field>
            <Field label="CRM user (agent commission ke liye)"><Select name="userId" options={[["", "—"], ...users.map((u) => [u.id, u.name] as [string, string])]} /></Field>
            <Field label="Bank / wallet account" className="sm:col-span-2"><input name="bankAccount" className="input" /></Field>
            <Submit className="btn-primary sm:col-span-2">Add</Submit>
          </form>
        </div>
      )}

      {tab === "attendance" && (
        <form action={saveAttendance} className="card p-4">
          <div className="mb-3 flex items-end gap-2">
            <Field label="Date"><input type="date" name="date" defaultValue={date} className="input" /></Field>
            <Link href={`/hr?tab=attendance&date=${date}`} className="btn-ghost">Load</Link>
          </div>
          <table className="w-full text-sm">
            <tbody>
              {emps.filter((e) => e.active).map((e) => (
                <tr key={e.id} className="border-t border-slate-100">
                  <td className="py-2">{e.name}</td>
                  <td className="py-2">
                    <div className="flex gap-3">{[["P", "Present"], ["A", "Absent"], ["L", "Leave"], ["H", "Half day"]].map(([v, l]) => (
                      <label key={v} className="flex items-center gap-1 text-xs"><input type="radio" name={`att_${e.id}`} value={v} defaultChecked={(e.attendance[0]?.status ?? "P") === v} /> {l}</label>
                    ))}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Submit className="btn-primary mt-3">Save attendance</Submit>
        </form>
      )}

      {tab === "payroll" && (
        <div className="space-y-3">
          <form action={buildPayroll} className="card flex flex-wrap items-end gap-2 p-3">
            <Field label="Month"><input type="month" name="period" defaultValue={period} className="input" /></Field>
            <Submit className="btn-primary">{run ? "Dobara calculate" : "Payroll banayein"}</Submit>
            <Link href={`/hr?tab=payroll&period=${period}`} className="btn-ghost">Load</Link>
            <span className="no-print ms-auto"><PrintButton /></span>
          </form>
          {run ? (
            <div className="card overflow-x-auto">
              <div className="flex items-center justify-between p-4 pb-2"><h2 className="font-semibold">Payroll {run.period} · {run.status === "POSTED" ? `✅ Posted ${dateLabel(run.postedAt)}` : "Draft"}</h2><b>{rs(run.total)}</b></div>
              <table className="w-full min-w-[760px] text-sm">
                <thead className="bg-slate-50"><tr><th className="th">Employee</th><th className="th text-right">Basic+allow.</th><th className="th text-right">Commission</th><th className="th text-right">Absent</th><th className="th text-right">Deduction</th><th className="th text-right">Tax</th><th className="th text-right">Net</th></tr></thead>
                <tbody>
                  {run.payslips.map((p) => (
                    <tr key={p.id} className="border-t border-slate-100">
                      <td className="td">{p.employee.name}</td><td className="td text-right">{rs(p.basic + p.allowances)}</td><td className="td text-right">{rs(p.commission)}</td><td className="td text-right">{p.absentDays}</td><td className="td text-right">{rs(p.deductions)}</td>
                      <td className="td text-right">{run.status === "DRAFT" ? <form action={setPayslipTax.bind(null, p.id)} className="flex justify-end gap-1"><input name="tax" defaultValue={p.tax || ""} className="input w-24 py-1 text-xs" /><button className="btn-ghost px-1.5 py-1 text-xs">✓</button></form> : rs(p.tax)}</td>
                      <td className="td text-right font-bold">{rs(p.net)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {run.status === "DRAFT" && (
                <form action={postPayroll.bind(null, run.id)} className="flex items-center gap-2 border-t p-3">
                  <select name="method" className="input w-32"><option>IBFT</option><option>CASH</option><option>CHEQUE</option></select>
                  <ConfirmButton message="Payroll post hone ke baad badla nahi ja sakta. Post karein?" className="btn-primary">Post & pay</ConfirmButton>
                  <span className="text-xs text-slate-500">Accounts mein: Salaries expense, commission payable settle, withholding tax payable.</span>
                </form>
              )}
            </div>
          ) : <p className="text-sm text-slate-500">Is mahine ka payroll abhi nahi bana.</p>}
        </div>
      )}
    </div>
  );
}
