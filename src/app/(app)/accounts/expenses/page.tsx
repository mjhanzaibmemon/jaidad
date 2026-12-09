import { db } from "@/lib/db";
import { requireManager } from "@/lib/auth";
import { ensureChart } from "@/lib/ledger";
import { addExpense, deleteExpense } from "@/app/actions/accounts";
import { todayInput } from "@/lib/parse";
import { dateLabel, rs } from "@/lib/format";
import { Alert, Field, PageHeader, Select } from "@/components/ui";
import { ConfirmButton, Submit } from "@/components/client";
import { AccountsNav } from "../AccountsNav";

export default async function Expenses({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const user = await requireManager();
  await ensureChart(user.agencyId);
  const [accounts, projects, expenses] = await Promise.all([
    db.account.findMany({ where: { agencyId: user.agencyId, active: true }, orderBy: { code: "asc" } }),
    db.project.findMany({ where: { agencyId: user.agencyId }, select: { id: true, name: true } }),
    db.expense.findMany({ where: { agencyId: user.agencyId }, orderBy: { date: "desc" }, take: 200 }),
  ]);
  const name = new Map(accounts.map((a) => [a.id, a.name]));
  const expenseAccts = accounts.filter((a) => a.type === "EXPENSE" || a.sysKey === "WIP");
  const payFrom = accounts.filter((a) => ["CASH", "BANK", "WALLET"].includes(a.sysKey ?? "") || (a.type === "ASSET" && !a.sysKey) || (a.type === "LIABILITY" && a.sysKey === "SUPPLIER_PAYABLE"));
  const month = expenses.filter((e) => e.date >= new Date(new Date().getFullYear(), new Date().getMonth(), 1)).reduce((s, e) => s + e.amount, 0);

  return (
    <div>
      <PageHeader title="Kharche (expenses)" subtitle={`Is mahine: ${rs(month)}`} />
      <AccountsNav active="/accounts/expenses" />
      {sp.err && <Alert tone="error">{sp.err}</Alert>}
      <form action={addExpense} className="card mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Date"><input type="date" name="date" defaultValue={todayInput()} className="input" /></Field>
        <Field label="Kharcha kis cheez ka"><Select name="accountId" options={expenseAccts.map((a) => [a.id, `${a.code} · ${a.name}`] as [string, string])} /></Field>
        <Field label="Raqam"><input name="amount" required className="input" placeholder="25000 / 2.5 lakh" /></Field>
        <Field label="Kahan se diya"><Select name="paidFromId" options={payFrom.map((a) => [a.id, a.name] as [string, string])} /></Field>
        <Field label="Vendor / kis ko"><input name="vendor" className="input" placeholder="Zameen.com, K-Electric…" /></Field>
        <Field label="Project (optional)"><Select name="projectId" options={[["", "—"], ...projects.map((p) => [p.id, p.name] as [string, string])]} /></Field>
        <Field label="Note" className="sm:col-span-2"><input name="note" className="input" /></Field>
        <Submit className="btn-primary sm:col-span-2 lg:col-span-4">+ Kharcha save karein</Submit>
      </form>
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[640px]">
          <thead className="bg-slate-50"><tr><th className="th">Date</th><th className="th">Category</th><th className="th">Vendor / note</th><th className="th">Paid from</th><th className="th text-right">Amount</th><th className="th"></th></tr></thead>
          <tbody>
            {expenses.map((e) => (
              <tr key={e.id} className="border-t border-slate-100">
                <td className="td text-xs">{dateLabel(e.date)}</td>
                <td className="td text-sm">{name.get(e.accountId)}</td>
                <td className="td text-xs text-slate-600">{e.vendor}{e.note ? ` · ${e.note}` : ""}</td>
                <td className="td text-xs">{name.get(e.paidFromId)}</td>
                <td className="td text-right font-medium">{rs(e.amount)}</td>
                <td className="td"><form action={deleteExpense.bind(null, e.id)}><ConfirmButton message="Ye kharcha aur us ki accounting entry delete ho jayegi. Pakka?" className="text-xs text-rose-600">✕</ConfirmButton></form></td>
              </tr>
            ))}
            {expenses.length === 0 && <tr><td className="td text-slate-500" colSpan={6}>Abhi koi kharcha nahi.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
