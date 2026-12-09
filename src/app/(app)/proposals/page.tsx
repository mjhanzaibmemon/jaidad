import Link from "next/link";
import { db } from "@/lib/db";
import { isManager, requireUser } from "@/lib/auth";
import { dateLabel } from "@/lib/format";
import { Empty, PageHeader, Stat } from "@/components/ui";

const STATUS_CLS: Record<string, string> = { DRAFT: "bg-amber-100 text-amber-800", APPROVED: "bg-sky-100 text-sky-700", SENT: "bg-indigo-100 text-indigo-700", VIEWED: "bg-violet-100 text-violet-700", ACCEPTED: "bg-emerald-100 text-emerald-700", DECLINED: "bg-slate-200 text-slate-600" };

export default async function Proposals() {
  const user = await requireUser();
  const leadIds = isManager(user) ? undefined : (await db.lead.findMany({ where: { agencyId: user.agencyId, assignedId: user.id }, select: { id: true } })).map((l) => l.id);
  const list = await db.proposal.findMany({ where: { agencyId: user.agencyId, ...(leadIds ? { leadId: { in: leadIds } } : {}) }, orderBy: { updatedAt: "desc" }, take: 200 });
  const leads = new Map((await db.lead.findMany({ where: { id: { in: list.map((p) => p.leadId) } }, select: { id: true, name: true } })).map((l) => [l.id, l.name]));
  const sent = list.filter((p) => ["SENT", "VIEWED", "ACCEPTED", "DECLINED"].includes(p.status));
  const accepted = list.filter((p) => p.status === "ACCEPTED").length;
  return (
    <div>
      <PageHeader title="Proposals" subtitle="Lead page se naya proposal banayein — AI draft, aap review, client link par accept" />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat title="Drafts" value={list.filter((p) => p.status === "DRAFT").length} tone="warn" />
        <Stat title="Sent" value={sent.length} />
        <Stat title="Viewed by client" value={list.filter((p) => p.viewedAt).length} />
        <Stat title="Win rate" value={sent.length ? `${Math.round((accepted / sent.length) * 100)}%` : "—"} tone="good" hint={`${accepted} accepted`} />
      </div>
      {list.length === 0 ? <Empty title="Abhi koi proposal nahi">Kisi lead ko kholein → &quot;Proposal banayein&quot;.</Empty> : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="bg-slate-50"><tr><th className="th">Proposal</th><th className="th">Client</th><th className="th">Status</th><th className="th">Updated</th></tr></thead>
            <tbody>
              {list.map((p) => (
                <tr key={p.id} className="border-t border-slate-100">
                  <td className="td"><Link href={`/proposals/${p.id}`} className="font-medium hover:text-brand-700">{p.title}</Link></td>
                  <td className="td">{leads.get(p.leadId)}</td>
                  <td className="td"><span className={`badge ${STATUS_CLS[p.status]}`}>{p.status}</span>{p.viewedAt && p.status === "SENT" ? " 👁" : ""}</td>
                  <td className="td text-xs">{dateLabel(p.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
