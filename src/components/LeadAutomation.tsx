import Link from "next/link";
import { db } from "@/lib/db";
import { addTask, completeTask, enrollLead, scheduleVisit, stopLeadSequences } from "@/app/actions/automations";
import { createProposal } from "@/app/actions/proposals";
import { ensureDefaultSequences, parseSteps } from "@/lib/sequences";
import { TEMPLATES } from "@/lib/proposals";
import { googleCalendarLink } from "@/lib/email";
import { dateLabel, pkr, relDays } from "@/lib/format";
import { Submit } from "@/components/client";

const PSTATUS: Record<string, string> = { DRAFT: "bg-amber-100 text-amber-800", APPROVED: "bg-sky-100 text-sky-700", SENT: "bg-indigo-100 text-indigo-700", VIEWED: "bg-violet-100 text-violet-700", ACCEPTED: "bg-emerald-100 text-emerald-700", DECLINED: "bg-slate-200 text-slate-600" };

/** Proposals block for the main column of the lead page. */
export async function LeadProposals({ leadId, purpose, matches }: { leadId: string; purpose: string; matches: { id: string; title: string; price: number }[] }) {
  const list = await db.proposal.findMany({ where: { leadId }, orderBy: { createdAt: "desc" } });
  const tpl = purpose === "RENT" ? "RENT" : purpose === "INVEST" ? "INVEST" : "SALE";
  return (
    <section id="proposals" className="card p-4">
      <h2 className="mb-2 font-semibold">📝 Proposals</h2>
      {list.length > 0 && (
        <ul className="mb-3 divide-y divide-slate-100 text-sm">
          {list.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2 py-2">
              <Link href={`/proposals/${p.id}`} className="font-medium hover:text-brand-700">{p.title}</Link>
              <span className="flex items-center gap-2 text-xs"><span className={`badge ${PSTATUS[p.status]}`}>{p.status}</span>{p.viewedAt && "👁"} {dateLabel(p.createdAt)}</span>
            </li>
          ))}
        </ul>
      )}
      <details open={list.length === 0}>
        <summary className="cursor-pointer text-sm font-medium text-brand-700">+ Naya proposal banayein (AI draft)</summary>
        <form action={createProposal.bind(null, leadId)} className="mt-3 space-y-3">
          <div className="grid gap-2 sm:grid-cols-3">
            <label className="block"><span className="label">Template</span><select name="template" defaultValue={tpl} className="input">{Object.entries(TEMPLATES).map(([k, v]) => <option key={k} value={k}>{v.name}</option>)}</select></label>
            <label className="block"><span className="label">Valid (din)</span><input name="validDays" type="number" defaultValue={7} className="input" /></label>
            <label className="block"><span className="label">Installment plan (sirf plan template)</span><span className="flex gap-1"><input name="downPct" defaultValue={25} title="Down payment %" className="input w-16" /><input name="count" defaultValue={12} title="Qistein" className="input w-16" /><label className="flex items-center gap-1 text-xs"><input type="checkbox" name="quarterly" /> quarterly</label></span></label>
          </div>
          <div>
            <span className="label">Properties (max 5) — matching options pehle se tick hain</span>
            <div className="max-h-48 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2 text-sm">
              {matches.map((m, i) => <label key={m.id} className="flex items-center gap-2"><input type="checkbox" name="propertyIds" value={m.id} defaultChecked={i < 3} /> {m.title} <span className="text-xs text-slate-500">{pkr(m.price)}</span></label>)}
              {matches.length === 0 && <p className="text-xs text-slate-500">Koi matching property nahi — proposal requirement aur process ke saath banega.</p>}
            </div>
          </div>
          <Submit pendingText="AI proposal likh raha hai…">Draft banayein</Submit>
          <p className="text-[11px] text-slate-500">AI sirf intro, requirement, &quot;kyun ye options&quot; aur next step likhta hai, aur woh bhi diye gaye facts se. Qeemat, tax, payment plan aur shartein data se bharte hain. Bhejne se pehle aap review aur approve karte hain.</p>
        </form>
      </details>
    </section>
  );
}

/** Sidebar: tasks, follow-up sequence, site visit scheduling. */
export async function LeadSidebarAutomation({ leadId, agencyId, area, visitTaskId }: { leadId: string; agencyId: string; area: string | null; visitTaskId?: string }) {
  await ensureDefaultSequences(agencyId);
  const [tasks, enrollments, seqs, visit] = await Promise.all([
    db.task.findMany({ where: { leadId, done: false }, orderBy: { dueAt: "asc" }, take: 10 }),
    db.sequenceEnrollment.findMany({ where: { leadId }, include: { sequence: true }, orderBy: { createdAt: "desc" } }),
    db.sequence.findMany({ where: { agencyId, active: true } }),
    visitTaskId ? db.task.findFirst({ where: { id: visitTaskId, leadId } }) : null,
  ]);
  const active = enrollments.filter((e) => e.status === "ACTIVE");
  const now = new Date();
  const dt = new Date(now.getTime() + 86_400_000); dt.setHours(11, 0, 0, 0);
  const local = new Date(dt.getTime() - dt.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

  return (
    <>
      <section className="card p-4">
        <h2 className="mb-2 font-semibold">✅ Tasks</h2>
        <ul className="mb-2 space-y-1.5 text-sm">
          {tasks.map((t) => (
            <li key={t.id} className="flex items-start gap-2">
              <form action={completeTask.bind(null, t.id)}><button className="mt-0.5 h-4 w-4 rounded border border-slate-400 hover:bg-emerald-100" title="Done" /></form>
              <span className="min-w-0"><span className="break-words">{t.title}</span><span className={`ms-1 text-[11px] ${t.dueAt < now ? "text-rose-600" : "text-slate-400"}`}>{relDays(t.dueAt)}{t.source !== "MANUAL" ? ` · ${t.source.toLowerCase()}` : ""}</span></span>
            </li>
          ))}
          {tasks.length === 0 && <li className="text-xs text-slate-500">Koi open task nahi.</li>}
        </ul>
        <form action={addTask} className="flex gap-1"><input type="hidden" name="leadId" value={leadId} /><input name="title" placeholder="Naya task…" className="input py-1 text-xs" /><Submit className="btn-ghost px-2 py-1 text-xs">+</Submit></form>
      </section>

      <section className="card p-4">
        <h2 className="mb-2 font-semibold">🔁 Follow-up sequence</h2>
        {active.map((e) => {
          const steps = parseSteps(e.sequence.steps);
          return <p key={e.id} className="mb-1 text-xs"><b>{e.sequence.name}</b> — step {e.step + 1}/{steps.length}, agla {relDays(e.nextAt)}</p>;
        })}
        {enrollments.filter((e) => e.status !== "ACTIVE").slice(0, 2).map((e) => <p key={e.id} className="text-[11px] text-slate-400">{e.sequence.name}: {e.status.toLowerCase()}{e.stopReason ? ` (${e.stopReason})` : ""}</p>)}
        {active.length > 0
          ? <form action={stopLeadSequences.bind(null, leadId)} className="mt-2"><Submit className="btn-ghost w-full text-xs text-rose-600">Sequence rokein</Submit></form>
          : <form action={enrollLead.bind(null, leadId)} className="mt-2 flex gap-1"><select name="sequenceId" className="input py-1 text-xs">{seqs.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select><Submit className="btn-ghost px-2 py-1 text-xs">Start</Submit></form>}
      </section>

      <section id="visit" className="card p-4">
        <h2 className="mb-2 font-semibold">📅 Site visit</h2>
        {visit && (
          <div className="mb-2 rounded-lg bg-emerald-50 p-2 text-xs text-emerald-800">
            ✓ Visit task bana: {visit.dueAt.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}
            <div className="mt-1 flex gap-2">
              <a href={googleCalendarLink({ start: visit.dueAt, end: new Date(visit.dueAt.getTime() + 3600_000), title: visit.title, location: area ?? "" })} target="_blank" rel="noreferrer" className="underline">Google Calendar</a>
              <a href={`/api/ics/${visit.id}`} className="underline">Outlook / Apple (.ics)</a>
            </div>
          </div>
        )}
        <form action={scheduleVisit.bind(null, leadId)} className="space-y-2">
          <input type="datetime-local" name="start" defaultValue={local} required className="input py-1.5 text-xs" />
          <div className="flex gap-1"><input name="location" defaultValue={area ?? ""} placeholder="Location" className="input py-1.5 text-xs" /><select name="minutes" className="input w-20 py-1.5 text-xs"><option value="30">30m</option><option value="60">1h</option><option value="120">2h</option></select></div>
          <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" name="invite" defaultChecked /> Client ko email calendar invite</label>
          <Submit className="btn-primary w-full text-xs">Visit schedule karein</Submit>
        </form>
      </section>
    </>
  );
}
