import Link from "next/link";
import { db } from "@/lib/db";
import { isManager, requireUser } from "@/lib/auth";
import { getT } from "@/lib/i18n";
import { LEAD_STAGES, label, pkr, relDays } from "@/lib/format";
import { stageFromForm } from "@/app/actions/leads";
import { Badge, PageHeader } from "@/components/ui";

export default async function Pipeline() {
  const user = await requireUser();
  const t = await getT();
  const leads = await db.lead.findMany({
    where: { agencyId: user.agencyId, ...(isManager(user) ? {} : { assignedId: user.id }), OR: [{ stage: { notIn: ["WON", "LOST"] } }, { updatedAt: { gte: new Date(Date.now() - 30 * 86_400_000) } }] },
    orderBy: { updatedAt: "desc" },
    include: { assigned: { select: { name: true } } },
    take: 500,
  });
  return (
    <div>
      <PageHeader title={t("Pipeline")} subtitle="Har card par stage badal kar lead aage barhayein" actions={<Link href="/leads" className="btn-ghost">List view</Link>} />
      <div className="flex gap-3 overflow-x-auto pb-4">
        {LEAD_STAGES.map((stage) => {
          const col = leads.filter((l) => l.stage === stage);
          const value = col.reduce((s, l) => s + (l.budgetMax ?? 0), 0);
          return (
            <div key={stage} className="w-72 shrink-0">
              <div className="mb-2 flex items-center justify-between px-1">
                <div className="flex items-center gap-2"><Badge value={stage} /><span className="text-xs text-slate-500">{col.length}</span></div>
                <span className="text-[11px] text-slate-400">{value ? pkr(value) : ""}</span>
              </div>
              <div className="space-y-2 rounded-xl bg-slate-100/70 p-2">
                {col.map((l) => (
                  <div key={l.id} className="card p-3">
                    <Link href={`/leads/${l.id}`} className="block text-sm font-medium hover:text-brand-700">{l.name} {l.temperature === "HOT" && "🔥"}</Link>
                    <div className="mt-0.5 text-xs text-slate-500">{label(l.purpose)} · {l.area ?? l.city ?? "—"} {l.budgetMax ? "· " + pkr(l.budgetMax) : ""}</div>
                    <div className="mt-0.5 text-[11px] text-slate-400">{l.assigned?.name} {l.nextFollowUp ? "· " + relDays(l.nextFollowUp) : ""}</div>
                    <form action={stageFromForm.bind(null, l.id)} className="mt-2 flex gap-1">
                      <select name="stage" defaultValue={l.stage} className="input py-1 text-xs">{LEAD_STAGES.map((s) => <option key={s} value={s}>{label(s)}</option>)}</select>
                      <button className="btn-ghost px-2 py-1 text-xs">→</button>
                    </form>
                  </div>
                ))}
                {col.length === 0 && <div className="py-6 text-center text-xs text-slate-400">—</div>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
