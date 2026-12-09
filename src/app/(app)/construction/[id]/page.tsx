import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireManager } from "@/lib/auth";
import { addBudgetLine, billStep, contractorAdvance, createContractorBill, createPO, poStep } from "@/app/actions/construction";
import { todayInput } from "@/lib/parse";
import { dateLabel, pkr, rs } from "@/lib/format";
import { Alert, Field, PageHeader, Select } from "@/components/ui";
import { Submit } from "@/components/client";

const PO_NEXT: Record<string, string[]> = { DRAFT: ["APPROVED", "CANCELLED"], APPROVED: ["RECEIVED", "PAID", "CANCELLED"], RECEIVED: ["PAID"] };
const STATUS_CLS: Record<string, string> = { DRAFT: "bg-amber-100 text-amber-800", SUBMITTED: "bg-amber-100 text-amber-800", APPROVED: "bg-sky-100 text-sky-700", RECEIVED: "bg-indigo-100 text-indigo-700", PAID: "bg-emerald-100 text-emerald-700", CANCELLED: "bg-slate-200 text-slate-600", REJECTED: "bg-slate-200 text-slate-600" };
const St = ({ s }: { s: string }) => <span className={`badge ${STATUS_CLS[s] ?? "bg-slate-100"}`}>{s.charAt(0) + s.slice(1).toLowerCase()}</span>;

export default async function ConstructionProject({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await requireManager();
  const p = await db.project.findFirst({ where: { id, agencyId: user.agencyId } });
  if (!p) notFound();
  const [lines, pos, bills, expenses] = await Promise.all([
    db.budgetLine.findMany({ where: { projectId: id }, orderBy: { code: "asc" } }),
    db.purchaseOrder.findMany({ where: { projectId: id }, orderBy: { createdAt: "desc" } }),
    db.contractorBill.findMany({ where: { projectId: id }, orderBy: { createdAt: "desc" } }),
    db.expense.findMany({ where: { projectId: id } }),
  ]);
  const actual = (lineId: string | null) =>
    pos.filter((o) => o.budgetLineId === lineId && ["APPROVED", "RECEIVED", "PAID"].includes(o.status)).reduce((s, o) => s + o.total, 0) +
    bills.filter((b) => b.budgetLineId === lineId && ["APPROVED", "PAID"].includes(b.status)).reduce((s, b) => s + b.workDone, 0) +
    expenses.filter((e) => e.budgetLineId === lineId).reduce((s, e) => s + e.amount, 0);
  const totalBudget = lines.reduce((s, l) => s + l.budget, 0);
  const totalActual = lines.reduce((s, l) => s + actual(l.id), 0) + actual(null);
  const retention = bills.filter((b) => ["APPROVED", "PAID"].includes(b.status)).reduce((s, b) => s + (b.workDone * b.retentionPct) / 100, 0);
  const lineOpts: [string, string][] = [["", "— budget head —"], ...lines.map((l) => [l.id, `${l.code} · ${l.name}`] as [string, string])];

  return (
    <div className="space-y-4">
      <PageHeader title={`🏗️ ${p.name}`} subtitle={`Budget ${pkr(totalBudget)} · Kharch ${pkr(totalActual)} · Retention rok rakhi ${pkr(retention)}`} actions={<Link href="/construction" className="btn-ghost">← Projects</Link>} />
      {sp.err && <Alert tone="error">{sp.err}</Alert>}

      <section className="card overflow-x-auto">
        <h2 className="p-4 pb-2 font-semibold">Budget vs actual (BOQ heads)</h2>
        <table className="w-full min-w-[560px]">
          <thead className="bg-slate-50"><tr><th className="th">Head</th><th className="th text-right">Budget</th><th className="th text-right">Actual</th><th className="th">Used</th></tr></thead>
          <tbody>
            {lines.map((l) => {
              const a = actual(l.id), pct = l.budget ? (a / l.budget) * 100 : 0;
              return (
                <tr key={l.id} className="border-t border-slate-100 text-sm">
                  <td className="td">{l.code} · {l.name}</td><td className="td text-right">{rs(l.budget)}</td><td className="td text-right">{rs(a)}</td>
                  <td className="td w-48"><div className="h-2 rounded-full bg-slate-100"><div className={`h-2 rounded-full ${pct > 100 ? "bg-rose-500" : pct > 85 ? "bg-amber-500" : "bg-emerald-500"}`} style={{ width: `${Math.min(100, pct)}%` }} /></div><div className={`text-[11px] ${pct > 100 ? "font-bold text-rose-600" : "text-slate-500"}`}>{pct.toFixed(0)}%{pct > 100 ? " — budget se zyada!" : ""}</div></td>
                </tr>
              );
            })}
            {actual(null) > 0 && <tr className="border-t text-sm text-slate-500"><td className="td">Bina head ke</td><td className="td" /><td className="td text-right">{rs(actual(null))}</td><td className="td" /></tr>}
          </tbody>
        </table>
        <form action={addBudgetLine.bind(null, id)} className="flex flex-wrap gap-2 border-t p-3">
          <input name="code" placeholder="Code" className="input w-20" />
          <input name="name" placeholder="e.g. Grey structure, Electrical, Finishing" className="input w-72" />
          <input name="budget" placeholder="Budget (e.g. 4.5 crore)" className="input w-44" />
          <Submit className="btn-primary">+ Head</Submit>
        </form>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card p-4">
          <h2 className="mb-2 font-semibold">🧾 Purchase orders</h2>
          <ul className="mb-3 space-y-2">
            {pos.map((o) => {
              const items = JSON.parse(o.items) as { item: string; qty: number; unit: string; rate: number }[];
              return (
                <li key={o.id} className="rounded-lg border border-slate-200 p-2 text-sm">
                  <div className="flex justify-between"><b>{o.number} · {o.vendor}</b><St s={o.status} /></div>
                  <div className="text-xs text-slate-500">{dateLabel(o.date)} · {items.map((i) => `${i.item} ${i.qty}${i.unit ? " " + i.unit : ""} @ ${i.rate}`).join(", ")}</div>
                  <div className="mt-1 flex items-center justify-between"><b>{rs(o.total)}</b>
                    <span className="flex gap-1">{(PO_NEXT[o.status] ?? []).map((s) => (
                      <form key={s} action={poStep.bind(null, o.id)} className="flex gap-1"><input type="hidden" name="step" value={s} />{s === "PAID" && <select name="method" className="input w-20 py-0.5 text-[11px]"><option>IBFT</option><option>CASH</option><option>CHEQUE</option></select>}<Submit className={`px-2 py-0.5 text-[11px] ${s === "CANCELLED" ? "btn-ghost text-rose-600" : "btn-ghost"}`} pendingText="…">{s === "APPROVED" ? "Approve" : s === "RECEIVED" ? "Received (GRN)" : s === "PAID" ? "Paid" : "Cancel"}</Submit></form>
                    ))}</span>
                  </div>
                </li>
              );
            })}
          </ul>
          <details><summary className="cursor-pointer text-sm font-medium text-brand-700">+ Naya PO</summary>
            <form action={createPO.bind(null, id)} className="mt-2 space-y-2">
              <div className="grid grid-cols-3 gap-2"><input name="vendor" required placeholder="Vendor (e.g. Bestway cement dealer)" className="input col-span-2" /><input type="date" name="date" defaultValue={todayInput()} className="input" /></div>
              <Select name="budgetLineId" options={lineOpts} />
              {Array.from({ length: 4 }, (_, i) => (
                <div key={i} className="grid grid-cols-[1fr_70px_70px_100px] gap-1"><input name={`item${i}`} placeholder={["Cement", "Steel (sarya)", "Bricks", "Sand"][i]} className="input py-1 text-xs" /><input name={`qty${i}`} placeholder="Qty" className="input py-1 text-xs" /><input name={`unit${i}`} placeholder={["bags", "ton", "1000", "cft"][i]} className="input py-1 text-xs" /><input name={`rate${i}`} placeholder="Rate" className="input py-1 text-xs" /></div>
              ))}
              <Submit className="btn-primary w-full">Create PO</Submit>
            </form>
          </details>
        </section>

        <section className="card p-4">
          <h2 className="mb-2 font-semibold">👷 Thekedar ke bills (IPC)</h2>
          <ul className="mb-3 space-y-2">
            {bills.map((b) => (
              <li key={b.id} className="rounded-lg border border-slate-200 p-2 text-sm">
                <div className="flex justify-between"><b>{b.contractor} · {b.billNo}</b><St s={b.status} /></div>
                <div className="text-xs text-slate-500">{dateLabel(b.date)} · Kaam {rs(b.workDone)} − retention {b.retentionPct}% − advance {rs(b.advanceRecovery)}</div>
                <div className="mt-1 flex items-center justify-between"><span>Net <b>{rs(b.netPayable)}</b></span>
                  <span className="flex gap-1">
                    {b.status === "SUBMITTED" && <><form action={billStep.bind(null, b.id)}><input type="hidden" name="step" value="APPROVED" /><Submit className="btn-ghost px-2 py-0.5 text-[11px]">Approve</Submit></form><form action={billStep.bind(null, b.id)}><input type="hidden" name="step" value="REJECTED" /><Submit className="btn-ghost px-2 py-0.5 text-[11px] text-rose-600">Reject</Submit></form></>}
                    {b.status === "APPROVED" && <form action={billStep.bind(null, b.id)} className="flex gap-1"><input type="hidden" name="step" value="PAID" /><select name="method" className="input w-20 py-0.5 text-[11px]"><option>IBFT</option><option>CASH</option><option>CHEQUE</option></select><Submit className="btn-ghost px-2 py-0.5 text-[11px]">Paid</Submit></form>}
                  </span>
                </div>
              </li>
            ))}
          </ul>
          <details><summary className="cursor-pointer text-sm font-medium text-brand-700">+ Running bill</summary>
            <form action={createContractorBill.bind(null, id)} className="mt-2 grid grid-cols-2 gap-2">
              <input name="contractor" required placeholder="Thekedar" className="input" />
              <input name="billNo" placeholder="IPC # (auto)" className="input" />
              <input name="workDone" required placeholder="Is bill mein kaam ki value" className="input" />
              <input type="date" name="date" defaultValue={todayInput()} className="input" />
              <Field label="Retention %"><input name="retentionPct" type="number" defaultValue={5} className="input" /></Field>
              <Field label="Advance recovery"><input name="advanceRecovery" defaultValue={0} className="input" /></Field>
              <div className="col-span-2"><Select name="budgetLineId" options={lineOpts} /></div>
              <Submit className="btn-primary col-span-2">Submit bill</Submit>
            </form>
          </details>
          <details className="mt-2"><summary className="cursor-pointer text-sm font-medium text-brand-700">+ Mobilization advance</summary>
            <form action={contractorAdvance.bind(null, id)} className="mt-2 flex gap-2"><input name="contractor" placeholder="Thekedar" className="input" /><input name="amount" placeholder="Raqam" className="input w-32" /><select name="method" className="input w-24"><option>IBFT</option><option>CASH</option><option>CHEQUE</option></select><Submit className="btn-ghost">Post</Submit></form>
          </details>
        </section>
      </div>
      <p className="text-xs text-slate-500">Site ke chhote kharche (labour, diesel) Accounts → Kharche se is project ke saath daalein; woh &quot;bina head ke&quot; row mein actual mein aate hain.</p>
    </div>
  );
}
