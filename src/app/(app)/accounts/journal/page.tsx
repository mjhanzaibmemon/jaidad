import { db } from "@/lib/db";
import { requireManager } from "@/lib/auth";
import { ensureChart } from "@/lib/ledger";
import { addJournal } from "@/app/actions/accounts";
import { todayInput } from "@/lib/parse";
import { dateLabel, rs } from "@/lib/format";
import { Alert, Field, PageHeader } from "@/components/ui";
import { Submit } from "@/components/client";
import { AccountsNav } from "../AccountsNav";

export default async function Journal({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const user = await requireManager();
  await ensureChart(user.agencyId);
  const [accounts, entries] = await Promise.all([
    db.account.findMany({ where: { agencyId: user.agencyId, active: true }, orderBy: { code: "asc" } }),
    db.journalEntry.findMany({ where: { agencyId: user.agencyId, ...(sp.source ? { source: sp.source } : {}) }, orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 150, include: { lines: { include: { account: { select: { code: true, name: true } } } } } }),
  ]);
  return (
    <div>
      <PageHeader title="Journal" subtitle="Har entry ke debit = credit. Khud bani entries ka source likha hota hai." />
      <AccountsNav active="/accounts/journal" />
      {sp.err && <Alert tone="error">{sp.err}</Alert>}
      {sp.ok && <Alert tone="ok">Entry save ho gayi.</Alert>}

      <details className="card mb-4 p-4">
        <summary className="cursor-pointer font-semibold">+ Manual journal entry (e.g. owner ne capital daala, opening balance)</summary>
        <form action={addJournal} className="mt-3 space-y-2">
          <div className="grid gap-2 sm:grid-cols-3">
            <Field label="Date"><input type="date" name="date" defaultValue={todayInput()} className="input" /></Field>
            <Field label="Memo" className="sm:col-span-2"><input name="memo" required className="input" placeholder="Opening balance / owner capital" /></Field>
          </div>
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="grid grid-cols-[1fr_120px_120px] gap-2">
              <select name={`acc${i}`} className="input" defaultValue=""><option value="">— account —</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}</select>
              <input name={`dr${i}`} placeholder="Debit" className="input" />
              <input name={`cr${i}`} placeholder="Credit" className="input" />
            </div>
          ))}
          <Submit>Post entry</Submit>
        </form>
      </details>

      <div className="space-y-2">
        {entries.map((e) => (
          <div key={e.id} className="card p-3">
            <div className="flex flex-wrap justify-between gap-2 text-sm"><b>{e.memo}</b><span className="text-xs text-slate-500">{dateLabel(e.date)} · {e.source}{e.createdBy ? ` · ${e.createdBy}` : ""}</span></div>
            <table className="mt-1 w-full text-xs">
              <tbody>
                {e.lines.map((l) => <tr key={l.id}><td className={l.credit ? "ps-6" : ""}>{l.account.code} · {l.account.name}{l.note ? <span className="text-slate-400"> ({l.note})</span> : null}</td><td className="w-28 text-right">{l.debit ? rs(l.debit) : ""}</td><td className="w-28 text-right">{l.credit ? rs(l.credit) : ""}</td></tr>)}
              </tbody>
            </table>
          </div>
        ))}
        {entries.length === 0 && <div className="card p-6 text-sm text-slate-500">Abhi koi entry nahi.</div>}
      </div>
    </div>
  );
}
