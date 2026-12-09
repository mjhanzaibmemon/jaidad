import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { generateRentInvoices } from "@/lib/rentals";
import { dateLabel, rs, relDays } from "@/lib/format";
import { Empty, PageHeader, Stat } from "@/components/ui";

export default async function Rentals() {
  const user = await requireUser();
  await generateRentInvoices(user.agencyId);
  const today = new Date();
  const [leases, open] = await Promise.all([
    db.lease.findMany({ where: { agencyId: user.agencyId }, orderBy: [{ status: "asc" }, { endDate: "asc" }], include: { invoices: true } }),
    db.rentInvoice.findMany({ where: { agencyId: user.agencyId, lease: { status: "ACTIVE" } } }),
  ]);
  const active = leases.filter((l) => l.status === "ACTIVE");
  const overdue = open.filter((i) => i.dueDate < today && i.paid < i.amount - 0.5).reduce((s, i) => s + i.amount - i.paid, 0);
  const expiring = active.filter((l) => l.endDate.getTime() - today.getTime() < 60 * 86_400_000);
  const noPolice = active.filter((l) => !l.policeRegNo);

  return (
    <div>
      <PageHeader title="Rentals" subtitle="Leases, har mahine kiraye ka invoice, deposits, landlord payouts aur tenant police registration" actions={<Link href="/rentals/new" className="btn-primary">+ New lease</Link>} />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat title="Active leases" value={active.length} />
        <Stat title="Monthly rent roll" value={rs(active.reduce((s, l) => s + l.monthlyRent, 0))} tone="good" />
        <Stat title="Overdue rent" value={rs(overdue)} tone={overdue ? "bad" : "default"} />
        <Stat title="60 din mein khatam" value={expiring.length} tone={expiring.length ? "warn" : "default"} hint={noPolice.length ? `${noPolice.length} bina police registration` : undefined} />
      </div>
      {leases.length === 0 ? <Empty title="Abhi koi lease nahi">&quot;New lease&quot; se pehla kirayedar add karein.</Empty> : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[720px]">
            <thead className="bg-slate-50"><tr><th className="th">Property / tenant</th><th className="th">Rent</th><th className="th">Period</th><th className="th">Baqi</th><th className="th">Police reg.</th><th className="th">Status</th></tr></thead>
            <tbody>
              {leases.map((l) => {
                const due = l.invoices.filter((i) => i.dueDate < today).reduce((s, i) => s + Math.max(0, i.amount - i.paid), 0);
                return (
                  <tr key={l.id} className="border-t border-slate-100">
                    <td className="td"><Link href={`/rentals/${l.id}`} className="font-medium hover:text-brand-700">{l.title}</Link><div className="text-xs text-slate-500">{l.tenantName}{l.manageRent ? " · agency collects" : ""}</div></td>
                    <td className="td">{rs(l.monthlyRent)}<div className="text-[11px] text-slate-400">+{l.escalationPct}%/yr</div></td>
                    <td className="td text-xs">{dateLabel(l.startDate)} → {dateLabel(l.endDate)}<div className="text-slate-400">{l.status === "ACTIVE" ? `ends ${relDays(l.endDate)}` : ""}</div></td>
                    <td className={`td font-medium ${due ? "text-rose-600" : ""}`}>{rs(due)}</td>
                    <td className="td text-xs">{l.policeRegNo ?? <span className="text-amber-700">⚠ missing</span>}</td>
                    <td className="td">{l.status === "ACTIVE" ? <span className="badge bg-emerald-100 text-emerald-700">Active</span> : <span className="badge bg-slate-200 text-slate-600">Ended</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
