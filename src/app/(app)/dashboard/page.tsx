import Link from "next/link";
import { db } from "@/lib/db";
import { isManager, requireUser } from "@/lib/auth";
import { getT } from "@/lib/i18n";
import { pkr, label, relDays } from "@/lib/format";
import { Alert, Badge, PageHeader, Stat } from "@/components/ui";
import { releaseExpiredHolds } from "@/lib/matching";
import { completeTask } from "@/app/actions/automations";

export default async function Dashboard({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const t = await getT();
  await releaseExpiredHolds(user.agencyId);

  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const endToday = new Date(startToday.getTime() + 86_400_000);
  const startMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const endMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const mine = isManager(user) ? {} : { assignedId: user.id };
  const open = { stage: { notIn: ["WON", "LOST"] } };
  const A = user.agencyId;

  const [todayCount, overdueCount, hotCount, newCount, available, onHold, soldMonth, monthInst, overdueInst, paymentsMonth, bySource, followUps, agents, agency, recent] = await Promise.all([
    db.lead.count({ where: { agencyId: A, ...mine, ...open, nextFollowUp: { gte: startToday, lt: endToday } } }),
    db.lead.count({ where: { agencyId: A, ...mine, ...open, nextFollowUp: { lt: startToday } } }),
    db.lead.count({ where: { agencyId: A, ...mine, ...open, temperature: "HOT" } }),
    db.lead.count({ where: { agencyId: A, ...mine, createdAt: { gte: new Date(Date.now() - 7 * 86_400_000) } } }),
    db.property.count({ where: { agencyId: A, status: "AVAILABLE" } }),
    db.property.count({ where: { agencyId: A, status: "HOLD" } }),
    db.deal.count({ where: { agencyId: A, stage: "COMPLETE", transferDate: { gte: startMonth } } }),
    db.installment.findMany({ where: { agencyId: A, dueDate: { gte: startMonth, lt: endMonth } }, select: { amount: true, paid: true } }),
    db.installment.findMany({ where: { agencyId: A, dueDate: { lt: startToday } }, select: { amount: true, paid: true } }),
    db.payment.findMany({ where: { agencyId: A, receivedAt: { gte: startMonth }, OR: [{ chequeStatus: null }, { chequeStatus: "CLEARED" }] }, select: { amount: true } }),
    db.lead.groupBy({ by: ["source"], where: { agencyId: A, ...mine }, _count: true }),
    db.lead.findMany({ where: { agencyId: A, ...mine, ...open, nextFollowUp: { lt: endToday } }, orderBy: { nextFollowUp: "asc" }, take: 8, include: { assigned: { select: { name: true } } } }),
    isManager(user)
      ? db.user.findMany({ where: { agencyId: A, active: true }, select: { id: true, name: true, _count: { select: { leads: true, deals: true } } } })
      : Promise.resolve([]),
    db.agency.findUnique({ where: { id: A } }),
    db.activity.findMany({ where: { agencyId: A, ...(isManager(user) ? {} : { userId: user.id }) }, orderBy: { createdAt: "desc" }, take: 8, include: { lead: { select: { name: true } }, user: { select: { name: true } } } }),
  ]);

  const tasks = await db.task.findMany({ where: { agencyId: A, done: false, dueAt: { lt: endToday }, ...(isManager(user) ? {} : { assignedId: user.id }) }, orderBy: { dueAt: "asc" }, take: 12 });
  const taskLeads = new Map((await db.lead.findMany({ where: { id: { in: tasks.map((t) => t.leadId).filter((x): x is string => Boolean(x)) } }, select: { id: true, name: true } })).map((l) => [l.id, l.name]));
  const pendingProofs = await db.paymentProof.count({ where: { agencyId: A, status: "PENDING", ...(isManager(user) ? {} : { deal: { agentId: user.id } }) } });
  const dueMonth =monthInst.reduce((s, i) => s + Math.max(0, i.amount - i.paid), 0);
  const overdue = overdueInst.reduce((s, i) => s + Math.max(0, i.amount - i.paid), 0);
  const collected = paymentsMonth.reduce((s, p) => s + p.amount, 0);
  const totalLeads = bySource.reduce((s, b) => s + b._count, 0) || 1;
  const trialDays = agency?.trialEndsAt ? Math.ceil((agency.trialEndsAt.getTime() - Date.now()) / 86_400_000) : null;

  return (
    <div className="space-y-6">
      {sp.welcome && <Alert tone="ok">Khush aamdeed! Shuru karne ke liye pehli lead ya property add karein, ya Leads → Import se Excel/CSV upload karein.</Alert>}
      {pendingProofs > 0 && <Alert tone="warn">🔔 {pendingProofs} buyer payment(s) portal se aayi hain — <Link href="/collections" className="font-semibold underline">tasdeeq karein</Link>.</Alert>}
      {sp.denied &&<Alert tone="error">Ye page sirf manager/owner ke liye hai.</Alert>}
      {agency?.plan === "TRIAL" && trialDays !== null && trialDays >= 0 && (
        <Alert tone="info">Free trial: {trialDays} din baqi. Plans Rs 1,999/mahina se shuru — Settings mein dekhein.</Alert>
      )}
      <PageHeader title={`${t("Dashboard")} — ${user.name.split(" ")[0]}`} subtitle={now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}
        actions={<><Link href="/leads/new" className="btn-primary">+ {t("New lead")}</Link><Link href="/inventory/new" className="btn-ghost">+ {t("Add property")}</Link><Link href="/deals/new" className="btn-ghost">+ {t("New deal")}</Link></>} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat title={t("Follow-ups today")} value={todayCount} href="/leads?due=today" />
        <Stat title={t("Overdue follow-ups")} value={overdueCount} tone={overdueCount ? "bad" : "default"} href="/leads?due=overdue" />
        <Stat title={t("Hot leads")} value={hotCount} tone="warn" href="/leads?temp=HOT" />
        <Stat title={t("New leads (7 days)")} value={newCount} href="/leads" />
        <Stat title={t("Available inventory")} value={available} tone="good" href="/inventory?status=AVAILABLE" />
        <Stat title={t("On hold")} value={onHold} href="/inventory?status=HOLD" />
        <Stat title={t("Due this month")} value={pkr(dueMonth)} href="/collections" />
        <Stat title={t("Overdue")} value={pkr(overdue)} tone={overdue ? "bad" : "default"} hint={`${t("Collected this month")}: ${pkr(collected)} · ${t("Sold this month")}: ${soldMonth}`} href="/collections?filter=overdue" />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="card p-4 lg:col-span-2">
          <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">📞 Aaj kis ko call karna hai</h2><Link href="/leads?due=overdue" className="text-xs text-brand-700">Sab dekhein →</Link></div>
          {followUps.length === 0 ? <p className="text-sm text-slate-500">Aaj koi follow-up baqi nahi. 🎉</p> : (
            <ul className="divide-y divide-slate-100">
              {followUps.map((l) => (
                <li key={l.id}>
                  <Link href={`/leads/${l.id}`} className="flex items-center justify-between gap-3 py-2.5 hover:bg-slate-50">
                    <div className="min-w-0">
                      <div className="truncate font-medium">{l.name} <Badge value={l.temperature} /></div>
                      <div className="truncate text-xs text-slate-500">{label(l.purpose)} · {l.area ?? l.city ?? "—"} {l.budgetMax ? "· " + pkr(l.budgetMax) : ""} · {l.assigned?.name}</div>
                    </div>
                    <div className={`shrink-0 text-xs ${l.nextFollowUp && l.nextFollowUp < startToday ? "text-rose-600" : "text-slate-500"}`}>{relDays(l.nextFollowUp)}</div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card p-4">
          <h2 className="mb-3 font-semibold">{t("Leads by source")}</h2>
          <div className="space-y-2">
            {bySource.sort((a, b) => b._count - a._count).map((s) => (
              <div key={s.source}>
                <div className="flex justify-between text-xs"><span>{label(s.source)}</span><span className="text-slate-500">{s._count}</span></div>
                <div className="mt-1 h-2 rounded-full bg-slate-100"><div className="h-2 rounded-full bg-brand-500" style={{ width: `${(s._count / totalLeads) * 100}%` }} /></div>
              </div>
            ))}
            {bySource.length === 0 && <p className="text-sm text-slate-500">Abhi koi lead nahi.</p>}
          </div>
        </section>
      </div>

      <section className="card p-4">
        <div className="mb-2 flex items-center justify-between"><h2 className="font-semibold">✅ Aaj ke tasks ({tasks.length})</h2><Link href="/automations" className="text-xs text-brand-700">Automations →</Link></div>
        {tasks.length === 0 ? <p className="text-sm text-slate-500">Aaj koi task baqi nahi.</p> : (
          <ul className="grid gap-x-6 gap-y-1.5 text-sm md:grid-cols-2">
            {tasks.map((t) => (
              <li key={t.id} className="flex items-start gap-2">
                <form action={completeTask.bind(null, t.id)}><button className="mt-0.5 h-4 w-4 shrink-0 rounded border border-slate-400 hover:bg-emerald-100" title="Done" /></form>
                <span className="min-w-0">{t.leadId ? <Link href={`/leads/${t.leadId}`} className="font-medium hover:text-brand-700">{taskLeads.get(t.leadId)}: </Link> : null}<span className="break-words">{t.title}</span> <span className={`text-[11px] ${t.dueAt < startToday ? "text-rose-600" : "text-slate-400"}`}>{relDays(t.dueAt)}</span></span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        {isManager(user) && (
          <section className="card overflow-x-auto">
            <h2 className="p-4 pb-2 font-semibold">{t("Agent performance")}</h2>
            <table className="w-full">
              <thead className="bg-slate-50"><tr><th className="th">{t("Agent")}</th><th className="th">Leads</th><th className="th">Deals</th></tr></thead>
              <tbody>
                {agents.map((a) => (
                  <tr key={a.id} className="border-t border-slate-100"><td className="td">{a.name}</td><td className="td">{a._count.leads}</td><td className="td">{a._count.deals}</td></tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
        <section className="card p-4">
          <h2 className="mb-3 font-semibold">{t("Recent activity")}</h2>
          <ul className="space-y-2 text-sm">
            {recent.map((a) => (
              <li key={a.id} className="flex gap-2">
                <span className="text-slate-400">{a.createdAt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</span>
                <span className="min-w-0 truncate"><b>{a.user?.name ?? "System"}</b> · {a.lead?.name}: {a.body}</span>
              </li>
            ))}
            {recent.length === 0 && <li className="text-slate-500">Abhi koi activity nahi.</li>}
          </ul>
        </section>
      </div>
    </div>
  );
}
