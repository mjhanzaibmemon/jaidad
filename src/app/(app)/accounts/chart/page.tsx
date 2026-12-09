import Link from "next/link";
import { requireManager } from "@/lib/auth";
import { balances } from "@/lib/ledger";
import { addAccount } from "@/app/actions/accounts";
import { rs } from "@/lib/format";
import { Alert, Field, PageHeader, Select } from "@/components/ui";
import { Submit } from "@/components/client";
import { AccountsNav } from "../AccountsNav";

export default async function Chart({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const user = await requireManager();
  const rows = await balances(user.agencyId);
  const groups = ["ASSET", "LIABILITY", "EQUITY", "INCOME", "EXPENSE"];
  return (
    <div>
      <PageHeader title="Chart of accounts" />
      <AccountsNav active="/accounts/chart" />
      {sp.err && <Alert tone="error">{sp.err}</Alert>}
      <div className="grid gap-4 lg:grid-cols-2">
        {groups.map((g) => (
          <section key={g} className="card p-4">
            <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">{g}</h2>
            {rows.filter((r) => r.type === g).map((r) => (
              <Link key={r.id} href={`/accounts/ledger/${r.id}`} className="flex justify-between border-b border-slate-50 py-1 text-sm hover:text-brand-700">
                <span>{r.code} · {r.name} {r.sysKey && <span className="text-[10px] text-slate-400">auto</span>}</span><span>{rs(r.balance)}</span>
              </Link>
            ))}
          </section>
        ))}
        <section className="card p-4">
          <h2 className="mb-2 font-semibold">+ Naya account</h2>
          <form action={addAccount} className="grid gap-2 sm:grid-cols-3">
            <Field label="Code"><input name="code" required className="input" placeholder="5700" /></Field>
            <Field label="Naam"><input name="name" required className="input" placeholder="Stationery" /></Field>
            <Field label="Type"><Select name="type" options={groups} defaultValue="EXPENSE" /></Field>
            <Submit className="btn-primary sm:col-span-3">Add</Submit>
          </form>
        </section>
      </div>
    </div>
  );
}
