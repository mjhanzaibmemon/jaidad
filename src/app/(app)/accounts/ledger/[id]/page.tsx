import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireManager } from "@/lib/auth";
import { dateLabel, rs } from "@/lib/format";
import { PageHeader } from "@/components/ui";
import { PrintButton } from "@/components/client";
import { AccountsNav } from "../../AccountsNav";

export default async function Ledger({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireManager();
  const account = await db.account.findFirst({ where: { id, agencyId: user.agencyId } });
  if (!account) notFound();
  const lines = await db.journalLine.findMany({ where: { accountId: id }, include: { entry: true }, orderBy: [{ entry: { date: "asc" } }, { entry: { createdAt: "asc" } }], take: 2000 });
  const natural = account.type === "ASSET" || account.type === "EXPENSE" ? 1 : -1;
  let run = 0;
  return (
    <div>
      <PageHeader title={`${account.code} · ${account.name}`} subtitle={`${account.type} ledger`} actions={<PrintButton />} />
      <AccountsNav active="" />
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[640px]">
          <thead className="bg-slate-50"><tr><th className="th">Date</th><th className="th">Detail</th><th className="th text-right">Debit</th><th className="th text-right">Credit</th><th className="th text-right">Balance</th></tr></thead>
          <tbody>
            {lines.map((l) => {
              run += natural * (l.debit - l.credit);
              return (
                <tr key={l.id} className="border-t border-slate-100 text-sm">
                  <td className="td text-xs">{dateLabel(l.entry.date)}</td>
                  <td className="td">{l.entry.memo}{l.note ? <span className="text-xs text-slate-400"> ({l.note})</span> : null}<div className="text-[10px] text-slate-400">{l.entry.source}</div></td>
                  <td className="td text-right">{l.debit ? rs(l.debit) : ""}</td>
                  <td className="td text-right">{l.credit ? rs(l.credit) : ""}</td>
                  <td className="td text-right font-medium">{rs(run)}</td>
                </tr>
              );
            })}
            {lines.length === 0 && <tr><td className="td text-slate-500" colSpan={5}>Is account mein abhi koi entry nahi.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
