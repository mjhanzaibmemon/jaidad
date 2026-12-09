import Link from "next/link";
import { requireManager } from "@/lib/auth";
import { db } from "@/lib/db";
import { balances } from "@/lib/ledger";
import { parseDateInput } from "@/lib/parse";
import { pkr, rs } from "@/lib/format";
import { PageHeader, Stat } from "@/components/ui";
import { PrintButton } from "@/components/client";
import { AccountsNav } from "./AccountsNav";

type Bal = Awaited<ReturnType<typeof balances>>[number];

function Section({ title, rows, total, href = true }: { title: string; rows: Bal[]; total: number; href?: boolean }) {
  return (
    <div className="mb-3">
      <div className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-500">{title}</div>
      {rows.filter((r) => Math.abs(r.balance) > 0.5).map((r) => (
        <div key={r.id} className="flex justify-between border-b border-slate-50 py-1 text-sm">
          {href ? <Link href={`/accounts/ledger/${r.id}`} className="hover:text-brand-700">{r.code} · {r.name}</Link> : <span>{r.name}</span>}
          <span>{rs(r.balance)}</span>
        </div>
      ))}
      <div className="flex justify-between py-1 text-sm font-bold"><span>Total {title.toLowerCase()}</span><span>{rs(total)}</span></div>
    </div>
  );
}

export default async function AccountsHome({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const user = await requireManager();
  const now = new Date();
  const from = parseDateInput(sp.from) ?? new Date(now.getFullYear(), now.getMonth(), 1);
  const toInput = parseDateInput(sp.to) ?? now;
  const to = new Date(toInput.getFullYear(), toInput.getMonth(), toInput.getDate() + 1);
  const tab = sp.tab ?? "pl";

  const [period, all, recent] = await Promise.all([
    balances(user.agencyId, { from, to }),
    balances(user.agencyId, { to }),
    db.journalEntry.findMany({ where: { agencyId: user.agencyId }, orderBy: { date: "desc" }, take: 8, include: { lines: { include: { account: { select: { name: true } } } } } }),
  ]);
  const income = period.filter((a) => a.type === "INCOME");
  const expense = period.filter((a) => a.type === "EXPENSE");
  const totalIncome = income.reduce((s, a) => s + a.balance, 0);
  const totalExpense = expense.reduce((s, a) => s + a.balance, 0);
  const profit = totalIncome - totalExpense;

  const assets = all.filter((a) => a.type === "ASSET");
  const liabilities = all.filter((a) => a.type === "LIABILITY");
  const equity = all.filter((a) => a.type === "EQUITY");
  const lifetimeProfit = all.filter((a) => a.type === "INCOME").reduce((s, a) => s + a.balance, 0) - all.filter((a) => a.type === "EXPENSE").reduce((s, a) => s + a.balance, 0);
  const tA = assets.reduce((s, a) => s + a.balance, 0), tL = liabilities.reduce((s, a) => s + a.balance, 0), tE = equity.reduce((s, a) => s + a.balance, 0) + lifetimeProfit;
  const cashLike = all.filter((a) => ["CASH", "BANK", "WALLET"].includes(a.sysKey ?? ""));
  const key = (k: string) => all.find((a) => a.sysKey === k)?.balance ?? 0;
  const fmt = (d: Date) => d.toLocaleDateString("en-CA");

  return (
    <div>
      <PageHeader title="Accounts" subtitle="Double-entry ledger — payments, commission, kharche, rent, construction aur payroll khud post hote hain" actions={<PrintButton />} />
      <AccountsNav active="/accounts" />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cashLike.map((a) => <Stat key={a.id} title={a.name} value={pkr(a.balance)} href={`/accounts/ledger/${a.id}`} />)}
        <Stat title="Commission receivable" value={pkr(key("AR_COMMISSION"))} />
        <Stat title={`Is period ki aamdani`} value={pkr(totalIncome)} tone="good" />
        <Stat title="Is period ke kharche" value={pkr(totalExpense)} tone="warn" />
        <Stat title="Net profit (period)" value={pkr(profit)} tone={profit >= 0 ? "good" : "bad"} />
      </div>

      <form className="no-print card my-4 flex flex-wrap items-end gap-2 p-3">
        <input type="hidden" name="tab" value={tab} />
        <label className="block"><span className="label">From</span><input type="date" name="from" defaultValue={fmt(from)} className="input" /></label>
        <label className="block"><span className="label">To</span><input type="date" name="to" defaultValue={fmt(toInput)} className="input" /></label>
        <button className="btn-primary">Apply</button>
        <div className="ms-auto flex gap-1.5">
          {[["pl", "Profit & Loss"], ["bs", "Balance Sheet"], ["tb", "Trial Balance"]].map(([k, l]) => (
            <Link key={k} href={`/accounts?tab=${k}&from=${fmt(from)}&to=${fmt(toInput)}`} className={tab === k ? "btn-primary" : "btn-ghost"}>{l}</Link>
          ))}
        </div>
      </form>

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="card p-4 lg:col-span-2">
          {tab === "pl" && (<>
            <h2 className="mb-3 font-bold">Profit & Loss · {from.toLocaleDateString("en-GB")} – {toInput.toLocaleDateString("en-GB")}</h2>
            <Section title="Income" rows={income} total={totalIncome} />
            <Section title="Expenses" rows={expense} total={totalExpense} />
            <div className={`flex justify-between border-t-2 pt-2 text-lg font-extrabold ${profit >= 0 ? "text-emerald-700" : "text-rose-700"}`}><span>Net {profit >= 0 ? "profit" : "loss"}</span><span>{rs(profit)}</span></div>
          </>)}
          {tab === "bs" && (<>
            <h2 className="mb-3 font-bold">Balance Sheet · as of {toInput.toLocaleDateString("en-GB")}</h2>
            <Section title="Assets" rows={assets} total={tA} />
            <Section title="Liabilities" rows={liabilities} total={tL} />
            <Section title="Equity" rows={equity} total={tE - lifetimeProfit} />
            <div className="flex justify-between py-1 text-sm"><span>Profit to date (retained)</span><span>{rs(lifetimeProfit)}</span></div>
            <div className={`mt-2 flex justify-between border-t-2 pt-2 font-bold ${Math.abs(tA - tL - tE) < 1 ? "text-emerald-700" : "text-rose-700"}`}><span>Assets = Liabilities + Equity</span><span>{rs(tA)} = {rs(tL + tE)}</span></div>
          </>)}
          {tab === "tb" && (<>
            <h2 className="mb-3 font-bold">Trial Balance · as of {toInput.toLocaleDateString("en-GB")}</h2>
            <table className="w-full text-sm">
              <thead><tr className="border-b"><th className="th">Account</th><th className="th text-right">Debit</th><th className="th text-right">Credit</th></tr></thead>
              <tbody>
                {all.filter((a) => a.debit || a.credit).map((a) => {
                  const net = a.debit - a.credit;
                  return <tr key={a.id} className="border-b border-slate-50"><td className="py-1"><Link href={`/accounts/ledger/${a.id}`} className="hover:text-brand-700">{a.code} · {a.name}</Link></td><td className="text-right">{net > 0 ? rs(net) : ""}</td><td className="text-right">{net < 0 ? rs(-net) : ""}</td></tr>;
                })}
                <tr className="font-bold"><td className="py-1">Total</td><td className="text-right">{rs(all.reduce((s, a) => s + Math.max(0, a.debit - a.credit), 0))}</td><td className="text-right">{rs(all.reduce((s, a) => s + Math.max(0, a.credit - a.debit), 0))}</td></tr>
              </tbody>
            </table>
          </>)}
        </section>

        <section className="card p-4">
          <div className="mb-2 flex items-center justify-between"><h2 className="font-semibold">Recent entries</h2><Link href="/accounts/journal" className="text-xs text-brand-700">Sab →</Link></div>
          <ul className="space-y-2 text-xs">
            {recent.map((e) => (
              <li key={e.id} className="border-b border-slate-50 pb-1.5">
                <div className="font-medium text-slate-800">{e.memo}</div>
                <div className="text-slate-500">{e.date.toLocaleDateString("en-GB")} · {e.source} · {rs(e.lines.reduce((s, l) => s + l.debit, 0))}</div>
              </li>
            ))}
            {recent.length === 0 && <li className="text-slate-500">Abhi koi entry nahi. Payment, kharcha ya deal complete karne par entries khud banengi.</li>}
          </ul>
        </section>
      </div>
    </div>
  );
}
