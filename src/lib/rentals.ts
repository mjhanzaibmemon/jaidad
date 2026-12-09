import type { Lease } from "@prisma/client";
import { db } from "./db";
import { post } from "./ledger";
import { registerDailyJob } from "./jobs";

export const periodKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

/** Rent for a given month, with yearly escalation from the lease start. */
export function rentFor(lease: Pick<Lease, "monthlyRent" | "escalationPct" | "startDate">, monthStart: Date) {
  const months = (monthStart.getFullYear() - lease.startDate.getFullYear()) * 12 + (monthStart.getMonth() - lease.startDate.getMonth());
  const years = Math.max(0, Math.floor(months / 12));
  return Math.round(lease.monthlyRent * Math.pow(1 + lease.escalationPct / 100, years));
}

/** Create invoices for every month from lease start up to `upTo` that does not exist yet. */
export async function generateRentInvoices(agencyId: string, upTo = new Date()) {
  const leases = await db.lease.findMany({ where: { agencyId, status: "ACTIVE", startDate: { lte: upTo } } });
  let created = 0;
  for (const l of leases) {
    const cursor = new Date(l.startDate.getFullYear(), l.startDate.getMonth(), 1, 12);
    const last = l.endDate < upTo ? l.endDate : upTo;
    while (cursor <= last) {
      const period = periodKey(cursor);
      const exists = await db.rentInvoice.findUnique({ where: { leaseId_period: { leaseId: l.id, period } } });
      if (!exists) {
        const amount = rentFor(l, cursor);
        const inv = await db.rentInvoice.create({ data: { agencyId, leaseId: l.id, period, amount, dueDate: new Date(cursor.getFullYear(), cursor.getMonth(), Math.min(28, l.dueDay), 12) } });
        await post(agencyId, {
          date: cursor, memo: `Rent ${period} — ${l.tenantName} (${l.title})`, source: "RENT_INVOICE", sourceId: inv.id,
          lines: [{ sysKey: "AR_RENT", debit: amount }, { sysKey: l.manageRent ? "LANDLORD_PAYABLE" : "RENT_INCOME", credit: amount }],
        });
        created++;
      }
      cursor.setMonth(cursor.getMonth() + 1);
    }
  }
  return created;
}

registerDailyJob("rent-invoices", async (agencyId) => {
  // auto-end expired leases, then bill the current month
  await db.lease.updateMany({ where: { agencyId, status: "ACTIVE", endDate: { lt: new Date(Date.now() - 31 * 86_400_000) } }, data: { status: "ENDED" } });
  const n = await generateRentInvoices(agencyId);
  return n ? `${n} rent invoices` : undefined;
});
