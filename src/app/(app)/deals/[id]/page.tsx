import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { disablePortal, enablePortal } from "@/app/actions/portal";
import { appUrl } from "@/lib/payments";
import { ProofReview } from "@/components/ProofReview";
import { CopyButton } from "@/components/client";
import { db } from "@/lib/db";
import { isManager, requireUser } from "@/lib/auth";
import { recordCommissionReceived, recordPayment, setChequeStatus, setDealStage } from "@/app/actions/deals";
import { calculateTaxes } from "@/lib/tax";
import { DEAL_STAGES, PAYMENT_METHODS, dateLabel, label, pkr, rs, waLink } from "@/lib/format";
import { Badge, Field, Select } from "@/components/ui";
import { Submit, WhatsAppButton } from "@/components/client";

export default async function DealDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const d = await db.deal.findFirst({
    where: { id, agencyId: user.agencyId, ...(isManager(user) ? {} : { agentId: user.id }) },
    include: { property: true, lead: true, agent: true, installments: { orderBy: { dueDate: "asc" } }, payments: { orderBy: { receivedAt: "desc" } }, proofs: { where: { status: "PENDING" }, orderBy: { createdAt: "asc" } } },
  });
  if (!d) notFound();
  const portalUrl = d.portalToken ? `${appUrl((await headers()).get("host"))}/portal/${d.portalToken}` : null;
  const today = new Date(new Date().setHours(0, 0, 0, 0));
  const total = d.installments.reduce((s, i) => s + i.amount, 0);
  const paid = d.installments.reduce((s, i) => s + i.paid, 0);
  const overdue = d.installments.filter((i) => i.dueDate < today && i.paid < i.amount).reduce((s, i) => s + (i.amount - i.paid), 0);
  const commission = d.kind === "RENT" ? d.price * d.commissionPct : (d.price * d.commissionPct) / 100;
  const coBroker = (commission * d.coBrokerSplit) / 100;
  const agentShare = ((commission - coBroker) * d.commissionSplitAgent) / 100;
  const tax = d.kind === "SALE" ? calculateTaxes({ value: d.price, date: new Date(), buyer: d.buyerFiler ? "FILER" : "NON_FILER", seller: d.sellerFiler ? "FILER" : "NON_FILER", province: "PUNJAB" }) : null;
  const pending = d.payments.filter((p) => p.chequeStatus === "PENDING" || p.chequeStatus === "DEPOSITED");

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-start justify-between gap-4 p-4">
        <div>
          <h1 className="h1">{d.title}</h1>
          <div className="mt-1 text-sm text-slate-600">Buyer: <b>{d.buyerName}</b> {d.buyerPhone && `· ${d.buyerPhone}`} · Seller: {d.sellerName ?? "—"} · Agent: {d.agent?.name ?? "—"}</div>
          <div className="mt-2 flex items-center gap-2"><Badge value={d.stage} /><span className="text-2xl font-extrabold text-brand-700">{pkr(d.price)}</span></div>
          {d.property && <Link href={`/inventory/${d.property.id}`} className="mt-1 block text-xs text-brand-700">Property: {d.property.title} →</Link>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/deals/${d.id}/receipt`} className="btn-ghost">🧾 Bayana receipt</Link>
          <Link href={`/deals/${d.id}/agreement`} className="btn-ghost">📄 Agreement to sell</Link>
          <Link href={`/deals/${d.id}/statement`} className="btn-ghost">📑 Statement</Link>
          {d.buyerPhone && <WhatsAppButton href={waLink(d.buyerPhone, `Assalam o Alaikum ${d.buyerName}, ${d.title} ki payment summary: total ${rs(total)}, received ${rs(paid)}, balance ${rs(total - paid)}. Shukriya — ${user.agencyName}`)}>Statement bhejein</WhatsAppButton>}
        </div>
      </div>

      <ProofReview proofs={d.proofs.map((p) => ({ ...p, deal: null }))} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="card p-3"><div className="text-xs text-slate-500">Received</div><div className="text-lg font-bold text-emerald-600">{pkr(paid)}</div><div className="mt-1 h-1.5 rounded-full bg-slate-100"><div className="h-1.5 rounded-full bg-emerald-500" style={{ width: `${total ? (paid / total) * 100 : 0}%` }} /></div></div>
        <div className="card p-3"><div className="text-xs text-slate-500">Balance</div><div className="text-lg font-bold">{pkr(total - paid)}</div></div>
        <div className="card p-3"><div className="text-xs text-slate-500">Overdue</div><div className={`text-lg font-bold ${overdue ? "text-rose-600" : ""}`}>{pkr(overdue)}</div></div>
        <div className="card p-3"><div className="text-xs text-slate-500">Pending cheques / PDC</div><div className="text-lg font-bold text-amber-600">{pkr(pending.reduce((s, p) => s + p.amount, 0))}</div></div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <section className="card overflow-x-auto">
            <h2 className="p-4 pb-2 font-semibold">📅 Payment schedule</h2>
            <table className="w-full min-w-[560px]">
              <thead className="bg-slate-50"><tr><th className="th">Installment</th><th className="th">Due</th><th className="th">Amount</th><th className="th">Paid</th><th className="th">Status</th></tr></thead>
              <tbody>
                {d.installments.map((i) => {
                  const st = i.paid >= i.amount - 0.5 ? "PAID" : i.dueDate < today ? "OVERDUE" : i.paid > 0 ? "PARTIAL" : "DUE";
                  return (
                    <tr key={i.id} className="border-t border-slate-100">
                      <td className="td">{i.label}</td><td className="td text-xs">{dateLabel(i.dueDate)}</td><td className="td">{rs(i.amount)}</td><td className="td text-xs">{rs(i.paid)}</td><td className="td"><Badge value={st} /></td>
                    </tr>
                  );
                })}
                {d.installments.length === 0 && <tr><td className="td text-slate-500" colSpan={5}>Koi schedule nahi.</td></tr>}
              </tbody>
            </table>
          </section>

          <section className="card p-4">
            <h2 className="mb-3 font-semibold">💳 Payment record karein</h2>
            <form action={recordPayment.bind(null, d.id)} className="grid gap-3 sm:grid-cols-3">
              <Field label="Amount *"><input name="amount" required className="input" placeholder="2.5 lakh" /></Field>
              <Field label="Method"><Select name="method" options={PAYMENT_METHODS} /></Field>
              <Field label="Against installment"><Select name="installmentId" options={[["", "Oldest due first"], ...d.installments.filter((i) => i.paid < i.amount).map((i) => [i.id, `${i.label} · ${dateLabel(i.dueDate)}`] as [string, string])]} /></Field>
              <Field label="Reference / cheque # / TID"><input name="reference" className="input" /></Field>
              <Field label="Cheque date (PDC)"><input type="date" name="chequeDate" className="input" /></Field>
              <Field label="Cheque status"><Select name="chequeStatus" options={[["PENDING", "Pending"], ["CLEARED", "Cleared"]]} /></Field>
              <Field label="Note" className="sm:col-span-2"><input name="note" className="input" /></Field>
              <div className="flex items-end"><Submit className="btn-primary w-full">Save payment</Submit></div>
            </form>
            <p className="mt-2 text-xs text-slate-500">Cheque/PDC tab tak balance mein count nahi hota jab tak &quot;Cleared&quot; mark na ho.</p>
          </section>

          <section className="card overflow-x-auto">
            <h2 className="p-4 pb-2 font-semibold">Receipts</h2>
            <table className="w-full min-w-[560px]">
              <thead className="bg-slate-50"><tr><th className="th">Date</th><th className="th">Amount</th><th className="th">Method</th><th className="th">Ref</th><th className="th">Cheque</th></tr></thead>
              <tbody>
                {d.payments.map((p) => (
                  <tr key={p.id} className="border-t border-slate-100">
                    <td className="td text-xs">{dateLabel(p.receivedAt)}</td>
                    <td className="td font-medium">{rs(p.amount)}</td>
                    <td className="td text-xs">{label(p.method)}</td>
                    <td className="td text-xs">{p.reference ?? "—"}{p.chequeDate ? ` · ${dateLabel(p.chequeDate)}` : ""}</td>
                    <td className="td">
                      {p.chequeStatus ? (
                        <form action={setChequeStatus.bind(null, p.id)} className="flex items-center gap-1">
                          <Badge value={p.chequeStatus} />
                          {p.chequeStatus !== "CLEARED" && <>
                            <select name="status" defaultValue={p.chequeStatus} className="input py-1 text-xs"><option value="PENDING">Pending</option><option value="DEPOSITED">Deposited</option><option value="CLEARED">Cleared</option><option value="BOUNCED">Bounced</option></select>
                            <button className="btn-ghost px-2 py-1 text-xs">Set</button>
                          </>}
                        </form>
                      ) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>

        <div className="space-y-4">
          <section className="card p-4">
            <h2 className="mb-1 font-semibold">🔗 Buyer portal</h2>
            <p className="mb-2 text-xs text-slate-500">Buyer apna statement, qistein aur receipts dekhe, aur Raast/IBFT/JazzCash/Easypaisa se payment karke proof bheje — bina login ke, secret link se.</p>
            {portalUrl ? (
              <div className="space-y-2">
                <div className="break-all rounded bg-slate-50 p-2 font-mono text-[11px]">{portalUrl}</div>
                <div className="flex flex-wrap gap-1.5">
                  <CopyButton text={portalUrl} label="Copy link" />
                  <a href={portalUrl} target="_blank" rel="noreferrer" className="btn-ghost">Open</a>
                  {d.buyerPhone && <WhatsAppButton href={waLink(d.buyerPhone, `Assalam o Alaikum ${d.buyerName}, aap apni qistein, receipts aur payment ka tareeqa is link par dekh sakte hain:\n${portalUrl}\n\nPayment ke baad transaction ID isi page par submit kar dein. — ${user.agencyName}`)} className="btn-wa px-2.5 py-1.5 text-xs">Buyer ko bhejein</WhatsAppButton>}
                </div>
                <div className="text-[11px] text-slate-400">{d.portalViewedAt ? `Buyer ne last dekha: ${d.portalViewedAt.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}` : "Buyer ne abhi nahi khola"}</div>
                <div className="flex gap-2 text-xs">
                  <form action={enablePortal.bind(null, d.id)}><button className="text-slate-500 underline">Naya link (purana band)</button></form>
                  <form action={disablePortal.bind(null, d.id)}><button className="text-rose-600 underline">Portal band karein</button></form>
                </div>
              </div>
            ) : (
              <form action={enablePortal.bind(null, d.id)}><Submit className="btn-primary w-full">Portal link banayein</Submit></form>
            )}
          </section>

          <section className="card p-4">
            <h2 className="mb-2 font-semibold">Deal stage</h2>
            <form action={setDealStage.bind(null, d.id)} className="flex gap-2">
              <Select name="stage" options={DEAL_STAGES} defaultValue={d.stage} />
              <Submit className="btn-primary">Set</Submit>
            </form>
            <p className="mt-2 text-xs text-slate-500">Token → Bayana → Docs → NDC (society no-dues) → Transfer → Complete. Complete par property khud Sold ho jati hai; Cancelled par wapas Available.</p>
          </section>

          <section className="card p-4 text-sm">
            <h2 className="mb-2 font-semibold">💼 Commission</h2>
            <div className="flex justify-between"><span>Total ({d.commissionPct}{d.kind === "RENT" ? " month" : "%"})</span><b>{rs(commission)}</b></div>
            {d.coBrokerSplit > 0 && <div className="flex justify-between text-slate-600"><span>Co-broker {d.coBrokerName ?? ""} ({d.coBrokerSplit}%)</span><span>{rs(coBroker)}</span></div>}
            <div className="flex justify-between text-slate-600"><span>Agent {d.agent?.name ?? ""} ({d.commissionSplitAgent}%)</span><span>{rs(agentShare)}</span></div>
            <div className="mt-1 flex justify-between border-t border-slate-100 pt-1"><span>Agency net</span><b>{rs(commission - coBroker - agentShare)}</b></div>
            {isManager(user) && (
              <form action={recordCommissionReceived.bind(null, d.id)} className="mt-3 flex gap-1">
                <input name="amount" placeholder="Commission mili" defaultValue={Math.round(commission)} className="input py-1 text-xs" />
                <select name="method" className="input w-24 py-1 text-xs"><option>CASH</option><option>IBFT</option><option>RAAST</option><option>JAZZCASH</option><option>CHEQUE</option></select>
                <Submit className="btn-ghost px-2 py-1 text-xs" pendingText="…">Receive</Submit>
              </form>
            )}
            <p className="mt-1 text-[11px] text-slate-400">Deal &quot;Complete&quot; hone par commission khud accounts mein receivable ban jati hai.</p>
          </section>

          {tax && (
            <section className="card p-4 text-sm">
              <h2 className="mb-2 font-semibold">🧮 Tax estimate (Punjab)</h2>
              {tax.lines.map((l) => <div key={l.label} className="flex justify-between gap-2 py-0.5"><span className="text-slate-600">{l.label} {l.rate && `(${l.rate})`}</span><span>{rs(l.amount)}</span></div>)}
              <div className="mt-1 flex justify-between border-t pt-1"><span>Buyer total</span><b>{rs(tax.buyerTotal)}</b></div>
              <div className="flex justify-between"><span>Seller total</span><b>{rs(tax.sellerTotal)}</b></div>
              <p className="mt-2 text-[11px] text-amber-700">⚠ Rates secondary sources se hain — FBR/PLRA se verify karein. Value = declared price (FBR valuation zyada ho to woh lagegi).</p>
              <Link href={`/tools/tax?value=${d.price}`} className="text-xs text-brand-700">Detail calculator →</Link>
            </section>
          )}
          {d.notes && <section className="card p-4 text-sm"><h2 className="mb-1 font-semibold">Notes</h2><p className="whitespace-pre-wrap text-slate-600">{d.notes}</p></section>}
        </div>
      </div>
    </div>
  );
}
