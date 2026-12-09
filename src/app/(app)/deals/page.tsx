import Link from "next/link";
import { db } from "@/lib/db";
import { isManager, requireUser } from "@/lib/auth";
import { getT } from "@/lib/i18n";
import { DEAL_STAGES, dateLabel, label, pkr } from "@/lib/format";
import { Badge, Empty, PageHeader } from "@/components/ui";

export default async function Deals({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const t = await getT();
  const deals = await db.deal.findMany({
    where: { agencyId: user.agencyId, ...(isManager(user) ? {} : { agentId: user.id }), ...(sp.stage ? { stage: sp.stage } : {}) },
    orderBy: { updatedAt: "desc" },
    include: { agent: { select: { name: true } }, installments: { select: { amount: true, paid: true } } },
  });
  const pipelineValue = deals.filter((d) => !["COMPLETE", "CANCELLED"].includes(d.stage)).reduce((s, d) => s + d.price, 0);
  const commission = deals.filter((d) => d.stage !== "CANCELLED").reduce((s, d) => s + (d.kind === "RENT" ? d.price * d.commissionPct : (d.price * d.commissionPct) / 100), 0);

  return (
    <div>
      <PageHeader title={t("Deals")} subtitle={`Open pipeline ${pkr(pipelineValue)} · Expected commission ${pkr(commission)}`} actions={<Link href="/deals/new" className="btn-primary">+ {t("New deal")}</Link>} />
      <div className="mb-3 flex flex-wrap gap-1.5">
        <Link href="/deals" className={`badge ${!sp.stage ? "bg-slate-800 text-white" : "bg-slate-100"}`}>All</Link>
        {DEAL_STAGES.map((s) => <Link key={s} href={`/deals?stage=${s}`} className={`badge ${sp.stage === s ? "bg-slate-800 text-white" : "bg-slate-100"}`}>{label(s)}</Link>)}
      </div>
      {deals.length === 0 ? <Empty title="Abhi koi deal nahi">Lead ya property se &quot;Deal banayein&quot; dabayein.</Empty> : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[720px]">
            <thead className="bg-slate-50"><tr><th className="th">Deal</th><th className="th">Buyer</th><th className="th">Price</th><th className="th">Received</th><th className="th">Stage</th><th className="th">Agent</th><th className="th">Date</th></tr></thead>
            <tbody>
              {deals.map((d) => {
                const paid = d.installments.reduce((s, i) => s + i.paid, 0);
                return (
                  <tr key={d.id} className="border-t border-slate-100 hover:bg-slate-50">
                    <td className="td"><Link href={`/deals/${d.id}`} className="font-medium hover:text-brand-700">{d.title}</Link><div className="text-xs text-slate-500">{label(d.kind)}</div></td>
                    <td className="td text-sm">{d.buyerName}</td>
                    <td className="td font-semibold">{pkr(d.price)}</td>
                    <td className="td text-xs">{pkr(paid)} <span className="text-slate-400">({d.price ? Math.round((paid / d.price) * 100) : 0}%)</span></td>
                    <td className="td"><Badge value={d.stage} /></td>
                    <td className="td text-xs">{d.agent?.name ?? "—"}</td>
                    <td className="td text-xs">{dateLabel(d.createdAt)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
