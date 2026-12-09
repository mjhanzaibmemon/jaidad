import Link from "next/link";
import { headers } from "next/headers";
import { appUrl } from "@/lib/payments";
import { ProofReview } from "@/components/ProofReview";
import { sendDueReminders } from "@/app/actions/inbox";
import { Submit } from "@/components/client";
import { Alert } from "@/components/ui";
import { db } from "@/lib/db";
import { isManager, requireUser } from "@/lib/auth";
import { getT } from "@/lib/i18n";
import { markReminded, setChequeStatus } from "@/app/actions/deals";
import { dateLabel, label, pkr, relDays, rs, waLink } from "@/lib/format";
import { Badge, Empty, PageHeader } from "@/components/ui";
import { WhatsAppButton } from "@/components/client";

export default async function Collections({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const t = await getT();
  const today = new Date(new Date().setHours(0, 0, 0, 0));
  const horizon = new Date(today.getTime() + (sp.filter === "overdue" ? 0 : 30) * 86_400_000);
  const dealScope = isManager(user) ? {} : { deal: { agentId: user.id } };

  const host = appUrl((await headers()).get("host"));
  const [insts, cheques, proofs] = await Promise.all([
    db.installment.findMany({
      where: { agencyId: user.agencyId, ...dealScope, dueDate: { lt: sp.filter === "overdue" ? today : horizon }, deal: { stage: { not: "CANCELLED" }, ...(isManager(user) ? {} : { agentId: user.id }) } },
      orderBy: { dueDate: "asc" },
      include: { deal: { select: { id: true, title: true, buyerName: true, buyerPhone: true, portalToken: true } } },
      take: 400,
    }),
    db.payment.findMany({ where: { agencyId: user.agencyId, chequeStatus: { in: ["PENDING", "DEPOSITED", "BOUNCED"] } }, orderBy: { chequeDate: "asc" }, include: { deal: { select: { id: true, title: true, buyerName: true } } } }),
    db.paymentProof.findMany({
      where: { agencyId: user.agencyId, status: "PENDING", ...(isManager(user) ? {} : { deal: { agentId: user.id } }) },
      orderBy: { createdAt: "asc" },
      include: { deal: { select: { id: true, title: true, buyerName: true } } },
    }),
  ]);
  const open = insts.filter((i) => i.paid < i.amount - 0.5);
  const overdueSum = open.filter((i) => i.dueDate < today).reduce((s, i) => s + i.amount - i.paid, 0);
  const upcomingSum = open.filter((i) => i.dueDate >= today).reduce((s, i) => s + i.amount - i.paid, 0);

  // aging buckets
  const buckets = [0, 30, 60, 90].map((d, idx, arr) => {
    const lo = arr[idx + 1] ?? Infinity;
    const sum = open.filter((i) => { const age = (today.getTime() - i.dueDate.getTime()) / 86_400_000; return age > d && age <= lo; }).reduce((s, i) => s + i.amount - i.paid, 0);
    return { label: lo === Infinity ? `${d}+ days` : `${d + 1}–${lo} days`, sum };
  });

  return (
    <div className="space-y-5">
      <PageHeader title={t("Collections")} subtitle={`Overdue ${pkr(overdueSum)} · Agle 30 din ${pkr(upcomingSum)}`} actions={<>
        <Link href="/collections" className={sp.filter ? "btn-ghost" : "btn-primary"}>Overdue + 30 days</Link>
        <Link href="/collections?filter=overdue" className={sp.filter ? "btn-primary" : "btn-ghost"}>Sirf overdue</Link>
        {isManager(user) && <form action={sendDueReminders}><Submit className="btn-wa" pendingText="Bhej rahe hain…">📲 Sab ko reminder (WhatsApp API)</Submit></form>}
      </>} />
      {sp.reminded && <Alert tone="ok">{sp.reminded} reminders WhatsApp API se bheje gaye{Number(sp.failed) ? `, ${sp.failed} fail (Inbox mein wajah dekhein)` : ""}. Agle 3 din se pehle wahi qist dobara remind nahi hogi.</Alert>}
      {sp.err && <Alert tone="error">{sp.err}</Alert>}

      <ProofReview proofs={proofs} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {buckets.map((b) => <div key={b.label} className="card p-3"><div className="text-xs text-slate-500">Overdue {b.label}</div><div className={`text-lg font-bold ${b.sum ? "text-rose-600" : ""}`}>{pkr(b.sum)}</div></div>)}
      </div>

      {open.length === 0 ? <Empty title="Koi due installment nahi 🎉" /> : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[760px]">
            <thead className="bg-slate-50"><tr><th className="th">Buyer / deal</th><th className="th">Installment</th><th className="th">Due</th><th className="th">Balance</th><th className="th">Reminder</th></tr></thead>
            <tbody>
              {open.map((i) => {
                const bal = i.amount - i.paid;
                const late = i.dueDate < today;
                const payLine = i.deal.portalToken
                  ? `\nPayment ka tareeqa aur statement: ${host}/portal/${i.deal.portalToken}`
                  : " Raast/IBFT/JazzCash ki detail ke liye reply karein.";
                const msg = late
                  ? `Assalam o Alaikum ${i.deal.buyerName}, aapki ${i.label} (${i.deal.title}) ki raqam ${rs(bal)} ${dateLabel(i.dueDate)} ko due thi. Barah-e-karam jald ada farmayein.${payLine}\nShukriya — ${user.agencyName}`
                  : `Assalam o Alaikum ${i.deal.buyerName}, yaad-dehani: aapki ${i.label} (${i.deal.title}) ki raqam ${rs(bal)} ${dateLabel(i.dueDate)} ko due hai.${payLine}\nShukriya — ${user.agencyName}`;
                return (
                  <tr key={i.id} className="border-t border-slate-100">
                    <td className="td"><Link href={`/deals/${i.deal.id}`} className="font-medium hover:text-brand-700">{i.deal.buyerName}</Link><div className="text-xs text-slate-500">{i.deal.title}</div></td>
                    <td className="td text-sm">{i.label}</td>
                    <td className={`td text-xs ${late ? "font-semibold text-rose-600" : ""}`}>{dateLabel(i.dueDate)}<div>{relDays(i.dueDate)}</div></td>
                    <td className="td font-semibold">{rs(bal)}</td>
                    <td className="td">
                      {i.deal.buyerPhone ? <WhatsAppButton href={waLink(i.deal.buyerPhone, msg)} onSend={markReminded.bind(null, i.id)} className="btn-wa px-2 py-1 text-xs">{late ? "Overdue reminder" : "Reminder"}</WhatsAppButton> : <span className="text-xs text-slate-400">No phone</span>}
                      {i.remindedAt && <div className="mt-1 text-[11px] text-slate-400">Last: {dateLabel(i.remindedAt)}</div>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <section className="card overflow-x-auto">
        <h2 className="p-4 pb-2 font-semibold">🧾 PDC / cheque register</h2>
        <table className="w-full min-w-[640px]">
          <thead className="bg-slate-50"><tr><th className="th">Cheque date</th><th className="th">Buyer</th><th className="th">Amount</th><th className="th">Ref</th><th className="th">Status</th></tr></thead>
          <tbody>
            {cheques.map((c) => (
              <tr key={c.id} className="border-t border-slate-100">
                <td className="td text-xs">{dateLabel(c.chequeDate)} <div className="text-slate-400">{relDays(c.chequeDate)}</div></td>
                <td className="td"><Link href={`/deals/${c.deal.id}`} className="hover:text-brand-700">{c.deal.buyerName}</Link></td>
                <td className="td font-medium">{rs(c.amount)}</td>
                <td className="td text-xs">{label(c.method)} {c.reference}</td>
                <td className="td">
                  <form action={setChequeStatus.bind(null, c.id)} className="flex items-center gap-1">
                    <Badge value={c.chequeStatus} />
                    <select name="status" defaultValue={c.chequeStatus ?? "PENDING"} className="input py-1 text-xs"><option value="PENDING">Pending</option><option value="DEPOSITED">Deposited</option><option value="CLEARED">Cleared</option><option value="BOUNCED">Bounced</option></select>
                    <button className="btn-ghost px-2 py-1 text-xs">Set</button>
                  </form>
                </td>
              </tr>
            ))}
            {cheques.length === 0 && <tr><td className="td text-slate-500" colSpan={5}>Koi pending cheque nahi.</td></tr>}
          </tbody>
        </table>
      </section>
    </div>
  );
}
