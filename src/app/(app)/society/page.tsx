import Link from "next/link";
import { db } from "@/lib/db";
import { isManager, requireUser } from "@/lib/auth";
import { createBallot, createTransfer, generateBillsNow, payMaintenance, saveProjectSociety, transferStep } from "@/app/actions/society";
import { duesForProperty, periodOf } from "@/lib/society";
import { dateLabel, label, rs, waLink } from "@/lib/format";
import { Alert, Badge, Field, PageHeader, Select } from "@/components/ui";
import { Submit, WhatsAppButton } from "@/components/client";

const TABS = [["transfers", "Transfers & NDC"], ["ballot", "Balloting"], ["maintenance", "Maintenance bills"], ["setup", "Setup"]] as const;
const STEPS = ["APPLIED", "NDC_ISSUED", "BIOMETRIC", "TRANSFERRED"];

export default async function Society({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const mgr = isManager(user);
  const tab = sp.tab ?? "transfers";
  const A = user.agencyId;
  const projects = await db.project.findMany({ where: { agencyId: A }, orderBy: { name: "asc" } });

  return (
    <div>
      <PageHeader title="Society management" subtitle="Transfer → NDC → biometric → transfer letter; balloting; maintenance billing" />
      <div className="mb-4 flex flex-wrap gap-1.5">
        {TABS.map(([k, l]) => <Link key={k} href={`/society?tab=${k}`} className={`badge px-3 py-1.5 text-xs ${tab === k ? "bg-slate-800 text-white" : "bg-white text-slate-700 ring-1 ring-slate-200"}`}>{l}</Link>)}
      </div>
      {sp.err && <Alert tone="error">{sp.err}</Alert>}
      {sp.made && <Alert tone="ok">{sp.made} naye maintenance bills bane (pehle se bane bills dobara nahi bante).</Alert>}
      {tab === "transfers" && <Transfers agencyId={A} mgr={mgr} />}
      {tab === "ballot" && <Ballots agencyId={A} projects={projects} />}
      {tab === "maintenance" && <Maintenance agencyId={A} period={sp.period ?? periodOf()} agencyName={user.agencyName} />}
      {tab === "setup" && (
        <div className="grid gap-3 lg:grid-cols-2">
          {projects.map((p) => (
            <form key={p.id} action={saveProjectSociety.bind(null, p.id)} className="card grid grid-cols-2 gap-2 p-4">
              <div className="col-span-2 font-semibold">{p.name}</div>
              <Field label="Maintenance / marla / month (Rs)"><input name="rate" defaultValue={p.maintenancePerMarla || ""} className="input" placeholder="e.g. 150" /></Field>
              <Field label="Transfer fee (Rs)"><input name="fee" defaultValue={p.transferFee || ""} className="input" placeholder="e.g. 50000" /></Field>
              <Submit className="btn-primary col-span-2">Save</Submit>
            </form>
          ))}
          {projects.length === 0 && <p className="text-sm text-slate-500">Pehle Projects mein society/project banayein.</p>}
        </div>
      )}
    </div>
  );
}

async function Transfers({ agencyId, mgr }: { agencyId: string; mgr: boolean }) {
  const [list, props] = await Promise.all([
    db.transferRequest.findMany({ where: { agencyId }, orderBy: { updatedAt: "desc" }, take: 100 }),
    db.property.findMany({ where: { agencyId, status: { in: ["SOLD", "HOLD", "RENTED", "AVAILABLE"] } }, select: { id: true, title: true, ownerName: true }, orderBy: { title: "asc" }, take: 500 }),
  ]);
  const titles = new Map(props.map((p) => [p.id, p.title]));
  const dues = new Map(await Promise.all(list.filter((t) => t.status === "APPLIED").map(async (t) => [t.id, await duesForProperty(t.propertyId)] as const)));
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        {list.map((t) => {
          const d = dues.get(t.id);
          const at = STEPS.indexOf(t.status);
          return (
            <div key={t.id} className="card p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="font-semibold">{titles.get(t.propertyId) ?? "Property"}</div>
                  <div className="text-sm text-slate-600">{t.fromName} → <b>{t.toName}</b>{t.toCnic ? ` (CNIC ${t.toCnic})` : ""}</div>
                  <div className="text-xs text-slate-500">Fee {rs(t.fee)} {t.feePaid ? "✅ paid" : "· unpaid"}{t.ndcNumber ? ` · ${t.ndcNumber}` : ""}{t.psid ? ` · PSID ${t.psid}` : ""} · {dateLabel(t.createdAt)}</div>
                  {d && d.total > 0 && <div className="mt-1 text-xs font-semibold text-rose-600">⚠ Dues: {rs(d.total)} — NDC se pehle clear karein</div>}
                </div>
                <Badge value={t.status === "TRANSFERRED" ? "COMPLETE" : t.status === "REJECTED" ? "CANCELLED" : "PENDING"} />
              </div>
              <div className="mt-2 flex flex-wrap gap-1 text-[11px]">{STEPS.map((s, i) => <span key={s} className={`badge ${i <= at ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{i + 1}. {label(s)}</span>)}</div>
              {mgr && !["TRANSFERRED", "REJECTED"].includes(t.status) && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {!t.feePaid && t.fee > 0 && <form action={transferStep.bind(null, t.id)} className="flex gap-1"><input type="hidden" name="step" value="FEE_PAID" /><select name="method" className="input w-24 py-1 text-xs"><option>CASH</option><option>IBFT</option><option>RAAST</option></select><Submit className="btn-ghost px-2 py-1 text-xs">Fee received</Submit></form>}
                  {t.status === "APPLIED" && <form action={transferStep.bind(null, t.id)}><input type="hidden" name="step" value="NDC" /><Submit className="btn-primary px-2 py-1 text-xs">NDC issue karein</Submit></form>}
                  {t.status === "NDC_ISSUED" && <form action={transferStep.bind(null, t.id)} className="flex gap-1"><input type="hidden" name="step" value="BIOMETRIC" /><input name="psid" placeholder="PSID / PLRA ref" className="input w-36 py-1 text-xs" /><Submit className="btn-primary px-2 py-1 text-xs">Biometric done</Submit></form>}
                  {(t.status === "BIOMETRIC" || t.status === "NDC_ISSUED") && <form action={transferStep.bind(null, t.id)}><input type="hidden" name="step" value="COMPLETE" /><Submit className="btn-primary px-2 py-1 text-xs">✓ Transfer complete</Submit></form>}
                  <form action={transferStep.bind(null, t.id)}><input type="hidden" name="step" value="REJECT" /><Submit className="btn-ghost px-2 py-1 text-xs text-rose-600">Reject</Submit></form>
                  {t.toPhone && <WhatsAppButton href={waLink(t.toPhone, `Assalam o Alaikum ${t.toName}, aapki transfer application ka status: ${label(t.status)}.`)} className="btn-wa px-2 py-1 text-xs">Update</WhatsAppButton>}
                </div>
              )}
            </div>
          );
        })}
        {list.length === 0 && <div className="card p-6 text-sm text-slate-500">Abhi koi transfer application nahi.</div>}
      </div>
      <form action={createTransfer} className="card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <h2 className="font-semibold sm:col-span-2 lg:col-span-4">+ Nayi transfer application</h2>
        <Field label="Property / file" className="sm:col-span-2"><Select name="propertyId" options={props.map((p) => [p.id, `${p.title}${p.ownerName ? " · " + p.ownerName : ""}`] as [string, string])} /></Field>
        <Field label="Purana malik (khali = record wala)"><input name="fromName" className="input" /></Field>
        <Field label="Purane malik ka CNIC"><input name="fromCnic" className="input" /></Field>
        <Field label="Naya malik *"><input name="toName" required className="input" /></Field>
        <Field label="Naye malik ka CNIC"><input name="toCnic" className="input" /></Field>
        <Field label="Naye malik ka mobile"><input name="toPhone" className="input" /></Field>
        <Field label="Transfer fee (khali = project ki fee)"><input name="fee" className="input" /></Field>
        <Submit className="btn-primary sm:col-span-2 lg:col-span-4">Application banayein</Submit>
      </form>
    </div>
  );
}

async function Ballots({ agencyId, projects }: { agencyId: string; projects: { id: string; name: string }[] }) {
  const ballots = await db.ballot.findMany({ where: { agencyId }, orderBy: { createdAt: "desc" }, include: { _count: { select: { results: true } } } });
  const pname = new Map(projects.map((p) => [p.id, p.name]));
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {ballots.map((b) => (
          <Link key={b.id} href={`/society/ballot/${b.id}`} className="card p-4 hover:shadow-md">
            <div className="flex justify-between"><b>{b.name}</b><Badge value={b.status === "DONE" ? "COMPLETE" : "PENDING"} /></div>
            <div className="text-xs text-slate-500">{pname.get(b.projectId)} · {b.sizeMarla} marla · {b._count.results} allocations{b.runAt ? ` · ${dateLabel(b.runAt)}` : ""}</div>
          </Link>
        ))}
      </div>
      <form action={createBallot} className="card grid gap-3 p-4 sm:grid-cols-4">
        <h2 className="font-semibold sm:col-span-4">+ Naya ballot</h2>
        <Field label="Project"><Select name="projectId" options={projects.map((p) => [p.id, p.name] as [string, string])} /></Field>
        <Field label="Size (marla)"><input name="sizeMarla" type="number" step="0.5" defaultValue={10} className="input" /></Field>
        <Field label="Naam" className="sm:col-span-2"><input name="name" className="input" placeholder="10 Marla Block C balloting — Dec 2026" /></Field>
        <Submit className="btn-primary sm:col-span-4">Ballot banayein (pehle preview)</Submit>
      </form>
      <p className="text-xs text-slate-500">Balloting mein woh FILES shamil hoti hain jo bik chuki hain (status sold/hold) aur jin ka size match karta hai, aur woh PLOTS jo available hain. Natija ek seed se nikalta hai jo record hota hai, taake koi bhi dobara chala kar tasdeeq kar sake.</p>
    </div>
  );
}

async function Maintenance({ agencyId, period, agencyName }: { agencyId: string; period: string; agencyName: string }) {
  const bills = await db.maintenanceBill.findMany({ where: { agencyId, period }, orderBy: { createdAt: "asc" } });
  const props = await db.property.findMany({ where: { id: { in: bills.map((b) => b.propertyId) } }, select: { id: true, title: true, ownerName: true, ownerPhone: true } });
  const pm = new Map(props.map((p) => [p.id, p]));
  const total = bills.reduce((s, b) => s + b.amount, 0), paid = bills.reduce((s, b) => s + b.paid, 0);
  return (
    <div className="space-y-3">
      <form action={generateBillsNow} className="card flex flex-wrap items-end gap-2 p-3">
        <Field label="Period"><input name="period" type="month" defaultValue={period} className="input" /></Field>
        <Submit className="btn-primary">Bills banayein</Submit>
        <Link href={`/society?tab=maintenance&period=${period}`} className="btn-ghost">Refresh</Link>
        <span className="ms-auto text-sm">Total {rs(total)} · Received <b className="text-emerald-700">{rs(paid)}</b> · Baqi <b className="text-rose-600">{rs(total - paid)}</b></span>
      </form>
      <p className="text-xs text-slate-500">Rate Setup tab mein har project ke liye set karein (Rs per marla per month). Har mahine ki 1 tareekh ko daily job ye bills khud bana deta hai.</p>
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[640px]">
          <thead className="bg-slate-50"><tr><th className="th">Unit / owner</th><th className="th">Amount</th><th className="th">Paid</th><th className="th">Due</th><th className="th"></th></tr></thead>
          <tbody>
            {bills.map((b) => {
              const p = pm.get(b.propertyId);
              const bal = b.amount - b.paid;
              return (
                <tr key={b.id} className="border-t border-slate-100">
                  <td className="td"><div className="text-sm font-medium">{p?.title}</div><div className="text-xs text-slate-500">{p?.ownerName ?? "—"}</div></td>
                  <td className="td">{rs(b.amount)}</td>
                  <td className="td text-xs">{rs(b.paid)}</td>
                  <td className="td text-xs">{dateLabel(b.dueDate)}</td>
                  <td className="td">
                    {bal > 0.5 ? (
                      <div className="flex flex-wrap gap-1">
                        <form action={payMaintenance.bind(null, b.id)} className="flex gap-1"><input name="amount" defaultValue={Math.round(bal)} className="input w-24 py-1 text-xs" /><select name="method" className="input w-20 py-1 text-xs"><option>CASH</option><option>IBFT</option><option>RAAST</option><option>JAZZCASH</option></select><Submit className="btn-ghost px-2 py-1 text-xs">Paid</Submit></form>
                        {p?.ownerPhone && <WhatsAppButton href={waLink(p.ownerPhone, `Assalam o Alaikum ${p.ownerName ?? ""}, ${b.period} ka maintenance bill ${rs(bal)} ${dateLabel(b.dueDate)} tak ada farmayein. — ${agencyName}`)} className="btn-wa px-2 py-1 text-xs">Remind</WhatsAppButton>}
                      </div>
                    ) : <Badge value="PAID" />}
                  </td>
                </tr>
              );
            })}
            {bills.length === 0 && <tr><td className="td text-slate-500" colSpan={5}>Is period ke bills abhi nahi bane.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
