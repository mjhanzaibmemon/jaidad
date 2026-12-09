import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { isManager, requireUser } from "@/lib/auth";
import { getT } from "@/lib/i18n";
import { LEAD_STAGES, SOURCES, label, maskPhone, pkr, relDays } from "@/lib/format";
import { Alert, Badge, Empty, PageHeader, Select } from "@/components/ui";

export default async function LeadsPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const t = await getT();
  const mgr = isManager(user);

  const startToday = new Date(new Date().setHours(0, 0, 0, 0));
  const endToday = new Date(startToday.getTime() + 86_400_000);
  const where: Prisma.LeadWhereInput = { agencyId: user.agencyId };
  if (!mgr) where.assignedId = user.id;
  else if (sp.agent) where.assignedId = sp.agent;
  if (sp.stage) where.stage = sp.stage;
  else if (!sp.all) where.stage = { notIn: ["WON", "LOST"] };
  if (sp.source) where.source = sp.source;
  if (sp.temp) where.temperature = sp.temp;
  if (sp.due === "today") where.nextFollowUp = { gte: startToday, lt: endToday };
  if (sp.due === "overdue") where.nextFollowUp = { lt: startToday };
  if (sp.overseas) where.overseas = true;
  if (sp.q) where.OR = [{ name: { contains: sp.q, mode: "insensitive" } }, { phone: { contains: sp.q } }, { area: { contains: sp.q, mode: "insensitive" } }, { notes: { contains: sp.q, mode: "insensitive" } }];

  const [leads, agents] = await Promise.all([
    db.lead.findMany({ where, orderBy: [{ nextFollowUp: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }], take: 300, include: { assigned: { select: { name: true } } } }),
    db.user.findMany({ where: { agencyId: user.agencyId }, select: { id: true, name: true } }),
  ]);
  const hide = !mgr && user.maskNumbers;

  return (
    <div>
      <PageHeader title={t("Leads")} subtitle={`${leads.length} leads`} actions={<>
        <Link href="/leads/pipeline" className="btn-ghost">🧭 {t("Pipeline")}</Link>
        <Link href="/leads/import" className="btn-ghost">⬆️ Import CSV</Link>
        <Link href="/leads/new" className="btn-primary">+ {t("New lead")}</Link>
      </>} />
      {sp.imported && <Alert tone="ok">{sp.imported} leads import ho gayi, {sp.skipped} skip (duplicate ya ghalat row).</Alert>}

      <form className="card mb-4 grid grid-cols-2 gap-2 p-3 sm:grid-cols-3 lg:grid-cols-7">
        <input name="q" defaultValue={sp.q} placeholder="Naam, phone, area…" className="input col-span-2" />
        <Select name="stage" options={[["", "Open stages"], ...LEAD_STAGES.map((s) => [s, label(s)] as [string, string])]} defaultValue={sp.stage ?? ""} />
        <Select name="source" options={[["", "All sources"], ...SOURCES.map((s) => [s, label(s)] as [string, string])]} defaultValue={sp.source ?? ""} />
        <Select name="due" options={[["", "Any follow-up"], ["today", "Due today"], ["overdue", "Overdue"]]} defaultValue={sp.due ?? ""} />
        {mgr ? <Select name="agent" options={[["", "All agents"], ...agents.map((a) => [a.id, a.name] as [string, string])]} defaultValue={sp.agent ?? ""} /> : <span />}
        <button className="btn-primary">Filter</button>
      </form>

      {leads.length === 0 ? <Empty title="Koi lead nahi mili">Filter badlein ya nayi lead add karein.</Empty> : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[760px]">
            <thead className="bg-slate-50"><tr>
              <th className="th">{t("Name")}</th><th className="th">{t("Requirement")}</th><th className="th">{t("Source")}</th><th className="th">{t("Stage")}</th><th className="th">{t("Next follow-up")}</th><th className="th">{t("Agent")}</th>
            </tr></thead>
            <tbody>
              {leads.map((l) => (
                <tr key={l.id} className="border-t border-slate-100 hover:bg-slate-50">
                  <td className="td">
                    <Link href={`/leads/${l.id}`} className="font-medium text-slate-900 hover:text-brand-700">{l.name}</Link>
                    {l.overseas && <span className="ms-1" title={l.country ?? "Overseas"}>🌍</span>}
                    <div className="text-xs text-slate-500">{hide ? maskPhone(l.phone) : l.phone}</div>
                  </td>
                  <td className="td text-xs text-slate-600">
                    {label(l.purpose)} {l.propertyType ? label(l.propertyType) : ""} · {l.area ?? l.city ?? "—"}
                    <div>{l.sizeMin ? `${Math.round(l.sizeMin)}${l.sizeMax && l.sizeMax !== l.sizeMin ? "–" + Math.round(l.sizeMax) : ""} marla · ` : ""}{l.budgetMax ? pkr(l.budgetMax) : ""}</div>
                  </td>
                  <td className="td text-xs">{label(l.source)}</td>
                  <td className="td"><Badge value={l.stage} /> <Badge value={l.temperature} /></td>
                  <td className={`td text-xs ${l.nextFollowUp && l.nextFollowUp < startToday ? "font-semibold text-rose-600" : ""}`}>{relDays(l.nextFollowUp) || "—"}</td>
                  <td className="td text-xs">{l.assigned?.name ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
