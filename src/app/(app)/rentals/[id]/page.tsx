import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { isManager, requireUser } from "@/lib/auth";
import { endLease, payLandlord, payRent } from "@/app/actions/rentals";
import { dateLabel, rs, waLink } from "@/lib/format";
import { Badge, PageHeader } from "@/components/ui";
import { ConfirmButton, Submit, WhatsAppButton } from "@/components/client";

export default async function LeasePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const l = await db.lease.findFirst({ where: { id, agencyId: user.agencyId }, include: { invoices: { orderBy: { period: "asc" } } } });
  if (!l) notFound();
  const today = new Date();
  const billed = l.invoices.reduce((s, i) => s + i.amount, 0);
  const collected = l.invoices.reduce((s, i) => s + i.paid, 0);
  const overdue = l.invoices.filter((i) => i.dueDate < today).reduce((s, i) => s + Math.max(0, i.amount - i.paid), 0);

  return (
    <div className="space-y-4">
      <PageHeader title={l.title} subtitle={`${l.tenantName}${l.tenantCnic ? ` · CNIC ${l.tenantCnic}` : ""} · landlord ${l.landlordName ?? "—"} · ${dateLabel(l.startDate)} → ${dateLabel(l.endDate)}`}
        actions={<>
          {l.tenantPhone && overdue > 0 && <WhatsAppButton href={waLink(l.tenantPhone, `Assalam o Alaikum ${l.tenantName}, ${l.title} ka kiraya ${rs(overdue)} baqi hai. Barah-e-karam jald ada farmayein. — ${user.agencyName}`)}>Kiraya reminder</WhatsAppButton>}
          {isManager(user) && l.status === "ACTIVE" && <form action={endLease.bind(null, l.id)}><ConfirmButton message="Lease khatam karein? Property dobara available ho jayegi." className="btn-ghost text-rose-600">End lease</ConfirmButton></form>}
        </>} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="card p-3"><div className="text-xs text-slate-500">Rent</div><div className="text-lg font-bold">{rs(l.monthlyRent)}</div><div className="text-[11px] text-slate-400">+{l.escalationPct}% har saal · due {l.dueDay} tareekh</div></div>
        <div className="card p-3"><div className="text-xs text-slate-500">Collected / billed</div><div className="text-lg font-bold text-emerald-600">{rs(collected)}</div><div className="text-[11px] text-slate-400">of {rs(billed)}</div></div>
        <div className="card p-3"><div className="text-xs text-slate-500">Overdue</div><div className={`text-lg font-bold ${overdue ? "text-rose-600" : ""}`}>{rs(overdue)}</div></div>
        <div className="card p-3"><div className="text-xs text-slate-500">Deposit · Police reg.</div><div className="text-lg font-bold">{rs(l.deposit)}</div><div className={`text-[11px] ${l.policeRegNo ? "text-slate-500" : "text-amber-700"}`}>{l.policeRegNo ? `${l.policeRegNo} · ${dateLabel(l.policeRegDate)}` : "⚠ police registration nahi"}</div></div>
      </div>

      <section className="card overflow-x-auto">
        <h2 className="p-4 pb-2 font-semibold">Rent invoices</h2>
        <table className="w-full min-w-[600px]">
          <thead className="bg-slate-50"><tr><th className="th">Month</th><th className="th">Amount</th><th className="th">Paid</th><th className="th">Due</th><th className="th"></th></tr></thead>
          <tbody>
            {[...l.invoices].reverse().map((i) => {
              const bal = i.amount - i.paid;
              return (
                <tr key={i.id} className="border-t border-slate-100">
                  <td className="td">{i.period}</td><td className="td">{rs(i.amount)}</td><td className="td text-xs">{rs(i.paid)}</td>
                  <td className={`td text-xs ${bal > 0.5 && i.dueDate < today ? "font-semibold text-rose-600" : ""}`}>{dateLabel(i.dueDate)}</td>
                  <td className="td">{bal > 0.5 ? (
                    <form action={payRent.bind(null, i.id)} className="flex gap-1"><input name="amount" defaultValue={Math.round(bal)} className="input w-24 py-1 text-xs" /><select name="method" className="input w-20 py-1 text-xs"><option>CASH</option><option>IBFT</option><option>RAAST</option><option>JAZZCASH</option><option>EASYPAISA</option><option>CHEQUE</option></select><Submit className="btn-ghost px-2 py-1 text-xs">Received</Submit></form>
                  ) : <Badge value="PAID" />}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      {l.manageRent && isManager(user) && (
        <section className="card p-4">
          <h2 className="mb-2 font-semibold">Landlord ko payout</h2>
          <form action={payLandlord.bind(null, l.id)} className="flex flex-wrap gap-2">
            <input name="amount" placeholder="Landlord ko diya" className="input w-40" />
            <input name="fee" placeholder="Management fee (agency)" className="input w-48" />
            <select name="method" className="input w-28"><option>IBFT</option><option>RAAST</option><option>CASH</option><option>CHEQUE</option></select>
            <Submit className="btn-primary">Post payout</Submit>
          </form>
          <p className="mt-1 text-xs text-slate-500">Withholding tax (s.155) zaroori ho to manual journal se WHT payable mein daalein.</p>
        </section>
      )}
      {l.notes && <p className="text-sm text-slate-600">{l.notes}</p>}
    </div>
  );
}
