"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireManager, requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { parseAmount, parseDateInput } from "@/lib/parse";
import { methodKey, post } from "@/lib/ledger";
import { generateRentInvoices } from "@/lib/rentals";

export async function createLease(form: FormData) {
  const user = await requireUser();
  const s = (k: string) => String(form.get(k) || "").trim();
  const start = parseDateInput(form.get("startDate"));
  const end = parseDateInput(form.get("endDate"));
  const rent = parseAmount(s("monthlyRent")) ?? 0;
  if (!s("tenantName") || !start || !end || end <= start || rent <= 0) redirect("/rentals/new?err=Tenant%2C%20dates%20aur%20kiraya%20sahi%20likhein");
  const propertyId = s("propertyId") || null;
  const prop = propertyId ? await db.property.findFirst({ where: { id: propertyId, agencyId: user.agencyId } }) : null;
  const deposit = parseAmount(s("deposit")) ?? 0;
  const commission = parseAmount(s("commission")) ?? 0;
  const manageRent = form.get("manageRent") === "on";
  const lease = await db.lease.create({
    data: {
      agencyId: user.agencyId, propertyId: prop?.id ?? null, title: s("title") || prop?.title || "Rental",
      tenantName: s("tenantName"), tenantPhone: s("tenantPhone") || null, tenantCnic: s("tenantCnic") || null,
      landlordName: s("landlordName") || prop?.ownerName || null, landlordPhone: s("landlordPhone") || prop?.ownerPhone || null,
      startDate: start, endDate: end, monthlyRent: rent, deposit, escalationPct: parseFloat(s("escalationPct") || "10") || 0,
      dueDay: Math.min(28, Math.max(1, parseInt(s("dueDay") || "5") || 5)), commission, manageRent,
      policeRegNo: s("policeRegNo") || null, policeRegDate: parseDateInput(form.get("policeRegDate")), notes: s("notes") || null,
    },
  });
  if (prop) await db.property.update({ where: { id: prop.id }, data: { status: "RENTED" } });
  if (commission > 0) await post(user.agencyId, { date: start, memo: `Rent commission — ${lease.title}`, source: "LEASE_COMMISSION", sourceId: lease.id, createdBy: user.name, lines: [{ sysKey: "AR_COMMISSION", debit: commission }, { sysKey: "COMMISSION_INCOME", credit: commission }] });
  if (deposit > 0 && manageRent) await post(user.agencyId, { date: start, memo: `Security deposit — ${lease.tenantName}`, source: "LEASE_DEPOSIT", sourceId: lease.id, createdBy: user.name, lines: [{ sysKey: methodKey(s("depositMethod") || "CASH"), debit: deposit }, { sysKey: "TENANT_DEPOSITS", credit: deposit }] });
  await generateRentInvoices(user.agencyId);
  await audit(user, "CREATE", "Lease", lease.id, `${lease.title} → ${lease.tenantName}`);
  redirect(`/rentals/${lease.id}`);
}

export async function payRent(invoiceId: string, form: FormData) {
  const user = await requireUser();
  const inv = await db.rentInvoice.findFirst({ where: { id: invoiceId, agencyId: user.agencyId }, include: { lease: true } });
  if (!inv) return;
  const amount = Math.min(inv.amount - inv.paid, parseAmount(String(form.get("amount") || "")) ?? inv.amount - inv.paid);
  if (amount <= 0) return;
  const method = String(form.get("method") || "CASH");
  await db.rentInvoice.update({ where: { id: invoiceId }, data: { paid: inv.paid + amount, paidAt: new Date(), method } });
  await post(user.agencyId, { memo: `Rent received ${inv.period} — ${inv.lease.tenantName}`, source: "RENT_PAY", sourceId: `${inv.id}:${Date.now()}`, createdBy: user.name, lines: [{ sysKey: methodKey(method), debit: amount }, { sysKey: "AR_RENT", credit: amount }] });
  await audit(user, "RENT_PAID", "RentInvoice", invoiceId, `${amount}`);
  revalidatePath(`/rentals/${inv.leaseId}`);
  revalidatePath("/rentals");
}

/** Pay collected rent to the landlord (agency-managed leases), optionally keeping a management fee. */
export async function payLandlord(leaseId: string, form: FormData) {
  const user = await requireManager();
  const lease = await db.lease.findFirst({ where: { id: leaseId, agencyId: user.agencyId } });
  if (!lease || !lease.manageRent) return;
  const amount = parseAmount(String(form.get("amount") || "")) ?? 0;
  const fee = parseAmount(String(form.get("fee") || "")) ?? 0;
  if (amount <= 0) return;
  const method = String(form.get("method") || "IBFT");
  await post(user.agencyId, {
    memo: `Landlord payout — ${lease.landlordName ?? ""} (${lease.title})`, source: "LANDLORD_PAYOUT", sourceId: `${lease.id}:${Date.now()}`, createdBy: user.name,
    lines: [{ sysKey: "LANDLORD_PAYABLE", debit: amount + fee }, { sysKey: methodKey(method), credit: amount }, { sysKey: "RENT_INCOME", credit: fee, note: "management fee" }],
  });
  await audit(user, "LANDLORD_PAYOUT", "Lease", leaseId, `${amount} + fee ${fee}`);
  revalidatePath(`/rentals/${leaseId}`);
}

export async function endLease(leaseId: string) {
  const user = await requireManager();
  const lease = await db.lease.findFirst({ where: { id: leaseId, agencyId: user.agencyId } });
  if (!lease) return;
  await db.lease.update({ where: { id: leaseId }, data: { status: "ENDED", endDate: lease.endDate > new Date() ? new Date() : lease.endDate } });
  if (lease.propertyId) await db.property.update({ where: { id: lease.propertyId }, data: { status: "AVAILABLE" } });
  await audit(user, "END", "Lease", leaseId);
  revalidatePath(`/rentals/${leaseId}`);
}
