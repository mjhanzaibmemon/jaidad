import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { createLease } from "@/app/actions/rentals";
import { todayInput } from "@/lib/parse";
import { Alert, Field, PageHeader, Select } from "@/components/ui";
import { Submit } from "@/components/client";

export default async function NewLease({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const props = await db.property.findMany({ where: { agencyId: user.agencyId, status: { in: ["AVAILABLE", "HOLD"] } }, select: { id: true, title: true }, orderBy: { title: "asc" } });
  const yearLater = new Date(); yearLater.setFullYear(yearLater.getFullYear() + 1);
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="New lease" subtitle="Kiraye ka agreement: har mahine ka invoice khud banega" />
      {sp.err && <Alert tone="error">{sp.err}</Alert>}
      <form action={createLease} className="space-y-4">
        <section className="card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <h2 className="font-semibold sm:col-span-2 lg:col-span-4">Property & tenant</h2>
          <Field label="Property (optional)" className="sm:col-span-2"><Select name="propertyId" options={[["", "— bina inventory ke"], ...props.map((p) => [p.id, p.title] as [string, string])]} /></Field>
          <Field label="Title (khali = property ka naam)" className="sm:col-span-2"><input name="title" className="input" /></Field>
          <Field label="Tenant naam *"><input name="tenantName" required className="input" /></Field>
          <Field label="Tenant mobile"><input name="tenantPhone" className="input" /></Field>
          <Field label="Tenant CNIC"><input name="tenantCnic" className="input" /></Field>
          <Field label="Landlord (khali = owner)"><input name="landlordName" className="input" /></Field>
          <Field label="Landlord mobile"><input name="landlordPhone" className="input" /></Field>
        </section>
        <section className="card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <h2 className="font-semibold sm:col-span-2 lg:col-span-4">Terms</h2>
          <Field label="Start *"><input type="date" name="startDate" required defaultValue={todayInput()} className="input" /></Field>
          <Field label="End *"><input type="date" name="endDate" required defaultValue={yearLater.toLocaleDateString("en-CA")} className="input" /></Field>
          <Field label="Monthly rent *"><input name="monthlyRent" required className="input" placeholder="85k" /></Field>
          <Field label="Yearly increase %"><input name="escalationPct" type="number" defaultValue={10} className="input" /></Field>
          <Field label="Due day of month"><input name="dueDay" type="number" min={1} max={28} defaultValue={5} className="input" /></Field>
          <Field label="Security deposit"><input name="deposit" className="input" /></Field>
          <Field label="Deposit received via"><Select name="depositMethod" options={["CASH", "IBFT", "RAAST", "CHEQUE"]} /></Field>
          <Field label="Agency commission (Rs)"><input name="commission" className="input" placeholder="1 mahine ka kiraya" /></Field>
          <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="manageRent" /> Agency kiraya collect kar ke landlord ko degi (rent management)</label>
        </section>
        <section className="card grid gap-3 p-4 sm:grid-cols-3">
          <h2 className="font-semibold sm:col-span-3">Tenant police registration (Punjab Tenancy Act / ICT)</h2>
          <Field label="Registration # (Khidmat Markaz / police station)"><input name="policeRegNo" className="input" /></Field>
          <Field label="Registration date"><input type="date" name="policeRegDate" className="input" /></Field>
          <Field label="Notes"><input name="notes" className="input" /></Field>
        </section>
        <Submit>Save lease</Submit>
      </form>
    </div>
  );
}
