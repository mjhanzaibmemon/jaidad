import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { submitProof } from "@/app/actions/portal";
import { PROOF_METHODS } from "@/lib/payments";
import { todayInput } from "@/lib/parse";
import { dateLabel, label, pkr, relDays, rs, sizeLabel, waLink } from "@/lib/format";
import { Badge } from "@/components/ui";
import { CopyButton, PrintButton, Submit, WhatsAppButton } from "@/components/client";

export const metadata: Metadata = { title: "Payment portal", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  amount: "Raqam sahi likhein / Please enter a valid amount.",
  method: "Payment ka tareeqa chunein / Choose a payment method.",
  ref: "Transaction ID / cheque number likhein (kam az kam 4 characters).",
  toomany: "Pehle se bohat si proofs verification ke liye pending hain. Agency se rabta karein.",
  dupe: "Ye transaction ID pehle hi submit ho chuki hai.",
  image: "Screenshot PNG/JPG/WebP ho aur 2 MB se kam ho.",
};

function Row({ k, v, copy }: { k: string; v: string | null; copy?: boolean }) {
  if (!v) return null;
  return (
    <div className="flex items-center justify-between gap-2 py-1 text-sm">
      <span className="text-slate-500">{k}</span>
      <span className="flex items-center gap-2 font-mono font-semibold">{v}{copy && <CopyButton text={v} label="Copy" />}</span>
    </div>
  );
}

export default async function BuyerPortal({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<Record<string, string>> }) {
  const { token } = await params;
  const sp = await searchParams;
  const d = await db.deal.findUnique({
    where: { portalToken: token },
    include: {
      agency: true, property: true, agent: { select: { name: true, phone: true } },
      installments: { orderBy: { dueDate: "asc" } },
      payments: { orderBy: { receivedAt: "desc" } },
      proofs: { orderBy: { createdAt: "desc" }, take: 20, select: { id: true, amount: true, method: true, reference: true, status: true, rejectReason: true, createdAt: true } },
    },
  });
  if (!d || d.stage === "CANCELLED") notFound();
  await db.deal.update({ where: { id: d.id }, data: { portalViewedAt: new Date() } });

  const a = d.agency;
  const today = new Date(new Date().setHours(0, 0, 0, 0));
  const total = d.installments.reduce((s, i) => s + i.amount, 0);
  const paid = d.installments.reduce((s, i) => s + i.paid, 0);
  const open = d.installments.filter((i) => i.paid < i.amount - 0.5);
  const overdue = open.filter((i) => i.dueDate < today).reduce((s, i) => s + i.amount - i.paid, 0);
  const next = open[0];
  const suggested = overdue > 0 ? overdue : next ? next.amount - next.paid : 0;
  const pendingProofs = d.proofs.filter((p) => p.status === "PENDING").reduce((s, p) => s + p.amount, 0);
  const contact = d.agent?.phone ?? a.phone;
  const hasPayInfo = a.iban || a.raastId || a.jazzcashNumber || a.easypaisaNumber;
  const pct = total ? Math.round((paid / total) * 100) : 0;
  const p = d.property;

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="no-print border-b bg-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3">
          <div>
            <div className="font-extrabold text-slate-900">{a.name}</div>
            <div className="text-xs text-slate-500">{a.address ?? a.city}{a.phone ? " · " + a.phone : ""}</div>
          </div>
          {contact && <WhatsAppButton href={waLink(contact, `Assalam o Alaikum, main ${d.buyerName} hoon — ${d.title} ke baare mein baat karni hai.`)} className="btn-wa px-3 py-1.5 text-xs">Agent se baat</WhatsAppButton>}
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-4 px-4 py-5">
        {sp.sent && <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">✅ Shukriya! Aapki payment detail mil gayi. Agency bank se tasdeeq ke baad isay aapke account mein shamil kar degi. / Thank you — your payment will be added after verification.</div>}
        {sp.err && <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{ERRORS[sp.err] ?? "Kuch ghalat ho gaya, dobara koshish karein."}</div>}

        <section className="card p-4">
          <div className="text-sm text-slate-500">Assalam o Alaikum,</div>
          <h1 className="text-xl font-bold">{d.buyerName}</h1>
          <div className="mt-1 text-sm text-slate-700">{d.title}</div>
          {p && <div className="text-xs text-slate-500">{sizeLabel(p.size, p.sizeUnit)} {label(p.type)}{p.plotNo ? ` · No. ${p.plotNo}` : ""}{p.block ? ` · ${p.block}` : ""} · {p.area}, {p.city}</div>}
          <div className="mt-2 flex items-center gap-2"><Badge value={d.stage} /><span className="text-xs text-slate-500">Deal status</span></div>
        </section>

        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="card p-3"><div className="text-xs text-slate-500">Total / کل رقم</div><div className="text-lg font-bold">{pkr(total)}</div></div>
          <div className="card p-3"><div className="text-xs text-slate-500">Paid / ادا شدہ</div><div className="text-lg font-bold text-emerald-600">{pkr(paid)}</div></div>
          <div className="card p-3"><div className="text-xs text-slate-500">Balance / بقایا</div><div className="text-lg font-bold">{pkr(total - paid)}</div></div>
          <div className="card p-3"><div className="text-xs text-slate-500">Overdue / تاخیر</div><div className={`text-lg font-bold ${overdue ? "text-rose-600" : ""}`}>{pkr(overdue)}</div></div>
        </section>
        <div className="card p-3">
          <div className="mb-1 flex justify-between text-xs text-slate-500"><span>{pct}% paid</span>{pendingProofs > 0 && <span className="text-amber-700">{pkr(pendingProofs)} verification mein</span>}</div>
          <div className="h-2.5 rounded-full bg-slate-100"><div className="h-2.5 rounded-full bg-emerald-500" style={{ width: `${pct}%` }} /></div>
          {next && <div className="mt-2 text-sm">Agli qist: <b>{next.label}</b> — <b>{rs(next.amount - next.paid)}</b> · {dateLabel(next.dueDate)} <span className={next.dueDate < today ? "text-rose-600" : "text-slate-500"}>({relDays(next.dueDate)})</span></div>}
        </div>

        <section id="pay" className="card no-print p-4">
          <h2 className="mb-1 text-lg font-bold">💳 Payment karein / ادائیگی</h2>
          <p className="mb-3 text-sm text-slate-600">Neeche diye gaye kisi bhi account mein raqam bhejein, phir transaction ID aur screenshot yahan submit karein. Reference mein apna naam aur &quot;{d.id.slice(-6).toUpperCase()}&quot; likhein.</p>
          {hasPayInfo ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {(a.iban || a.bankName) && (
                <div className="rounded-lg border border-slate-200 p-3">
                  <div className="mb-1 font-semibold">🏦 Bank transfer (IBFT)</div>
                  <Row k="Bank" v={a.bankName} />
                  <Row k="Title" v={a.bankTitle} />
                  <Row k="IBAN" v={a.iban} copy />
                </div>
              )}
              {a.raastId && (
                <div className="rounded-lg border border-slate-200 p-3">
                  <div className="mb-1 font-semibold">⚡ Raast (free, instant)</div>
                  <Row k="Raast ID" v={a.raastId} copy />
                  <Row k="Title" v={a.bankTitle} />
                  <p className="mt-1 text-xs text-slate-500">Apni bank app mein &quot;Raast&quot; → ye ID daalein.</p>
                </div>
              )}
              {a.jazzcashNumber && <div className="rounded-lg border border-slate-200 p-3"><div className="mb-1 font-semibold">📱 JazzCash</div><Row k="Account" v={a.jazzcashNumber} copy /><Row k="Title" v={a.bankTitle} /></div>}
              {a.easypaisaNumber && <div className="rounded-lg border border-slate-200 p-3"><div className="mb-1 font-semibold">📱 Easypaisa</div><Row k="Account" v={a.easypaisaNumber} copy /><Row k="Title" v={a.bankTitle} /></div>}
            </div>
          ) : <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Agency ne abhi payment accounts add nahi kiye. Account details ke liye agent se rabta karein.</p>}
          {a.paymentNote && <p className="mt-3 whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-sm text-slate-700">{a.paymentNote}</p>}
          <p className="mt-3 rounded-lg bg-sky-50 p-3 text-xs text-sky-800">🔒 Hifazat: sirf upar diye gaye accounts mein payment karein. Agar koi aur shakhs kisi doosre account ka kahe to pehle agency ke landline par tasdeeq karein. Ye link kisi se share na karein.</p>

          <form action={submitProof.bind(null, token)} className="mt-4 grid gap-3 sm:grid-cols-2">
            <h3 className="font-semibold sm:col-span-2">Maine payment kar di hai / I have paid</h3>
            <label className="block"><span className="label">Amount *</span><input name="amount" required defaultValue={suggested ? Math.round(suggested) : ""} className="input" inputMode="decimal" /></label>
            <label className="block"><span className="label">Method *</span>
              <select name="method" className="input" required defaultValue={a.raastId ? "RAAST" : "IBFT"}>{PROOF_METHODS.map((m) => <option key={m} value={m}>{label(m)}</option>)}</select>
            </label>
            <label className="block"><span className="label">Transaction ID / cheque no. *</span><input name="reference" required minLength={4} className="input" placeholder="e.g. 0123456789" /></label>
            <label className="block"><span className="label">Payment date</span><input name="paidAt" type="date" defaultValue={todayInput()} className="input" /></label>
            <label className="block"><span className="label">Kis qist ke liye</span>
              <select name="installmentId" className="input" defaultValue={next?.id ?? ""}><option value="">Sab se purani baqi qist</option>{open.map((i) => <option key={i.id} value={i.id}>{i.label} · {rs(i.amount - i.paid)}</option>)}</select>
            </label>
            <label className="block"><span className="label">Screenshot (optional, 2 MB tak)</span><input name="screenshot" type="file" accept="image/png,image/jpeg,image/webp" className="text-sm" /></label>
            <label className="block sm:col-span-2"><span className="label">Note</span><input name="note" className="input" placeholder="Kis account se bheja, waghera" /></label>
            <input type="hidden" name="payerName" value={d.buyerName} />
            <Submit className="btn-primary sm:col-span-2" pendingText="Bhej rahe hain…">Submit for verification</Submit>
          </form>

          {d.proofs.length > 0 && (
            <div className="mt-4">
              <h3 className="mb-1 text-sm font-semibold">Aapki bheji hui payments</h3>
              <ul className="divide-y divide-slate-100 text-sm">
                {d.proofs.map((pr) => (
                  <li key={pr.id} className="flex items-center justify-between gap-2 py-1.5">
                    <span>{dateLabel(pr.createdAt)} · {label(pr.method)} · {rs(pr.amount)} <span className="text-xs text-slate-400">#{pr.reference}</span>{pr.rejectReason && <span className="block text-xs text-rose-600">{pr.rejectReason}</span>}</span>
                    <Badge value={pr.status === "APPROVED" ? "PAID" : pr.status} />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <section className="card overflow-x-auto">
          <div className="flex items-center justify-between p-4 pb-2"><h2 className="font-semibold">📅 Payment schedule / قسطوں کا شیڈول</h2><span className="no-print"><PrintButton /></span></div>
          <table className="w-full min-w-[520px]">
            <thead className="bg-slate-50"><tr><th className="th">Installment</th><th className="th">Due</th><th className="th">Amount</th><th className="th">Paid</th><th className="th">Status</th></tr></thead>
            <tbody>
              {d.installments.map((i) => {
                const st = i.paid >= i.amount - 0.5 ? "PAID" : i.dueDate < today ? "OVERDUE" : i.paid > 0 ? "PARTIAL" : "DUE";
                return <tr key={i.id} className="border-t border-slate-100"><td className="td">{i.label}</td><td className="td text-xs">{dateLabel(i.dueDate)}</td><td className="td">{rs(i.amount)}</td><td className="td text-xs">{rs(i.paid)}</td><td className="td"><Badge value={st} /></td></tr>;
              })}
            </tbody>
          </table>
        </section>

        <section className="card overflow-x-auto">
          <h2 className="p-4 pb-2 font-semibold">🧾 Receipts / رسیدیں</h2>
          <table className="w-full min-w-[440px]">
            <thead className="bg-slate-50"><tr><th className="th">Date</th><th className="th">Method</th><th className="th">Ref</th><th className="th">Amount</th></tr></thead>
            <tbody>
              {d.payments.map((pm) => <tr key={pm.id} className="border-t border-slate-100"><td className="td text-xs">{dateLabel(pm.receivedAt)}</td><td className="td text-xs">{label(pm.method)}{pm.chequeStatus && pm.chequeStatus !== "CLEARED" ? ` (${label(pm.chequeStatus)})` : ""}</td><td className="td text-xs">{pm.reference ?? "—"}</td><td className="td">{rs(pm.amount)}</td></tr>)}
              {d.payments.length === 0 && <tr><td className="td text-slate-500" colSpan={4}>Abhi koi receipt nahi.</td></tr>}
            </tbody>
          </table>
          <div className="no-print p-4 pt-2"><Link href={`/portal/${token}/receipt`} className="text-sm text-brand-700">🧾 Token / bayana receipt dekhein →</Link></div>
        </section>

        <p className="pb-6 text-center text-[11px] text-slate-400">Powered by Jaidad OS · Ye page sirf aap ke liye hai — link share na karein.</p>
      </main>
    </div>
  );
}
