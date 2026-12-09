import { db } from "@/lib/db";
import { isManager, requireUser } from "@/lib/auth";
import { createDeal } from "@/app/actions/deals";
import { PAYMENT_METHODS, pkr } from "@/lib/format";
import { Alert, Field, PageHeader, Select } from "@/components/ui";
import { Submit } from "@/components/client";

export default async function NewDeal({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const [properties, leads, agents] = await Promise.all([
    db.property.findMany({ where: { agencyId: user.agencyId, status: { in: ["AVAILABLE", "HOLD"] } }, orderBy: { updatedAt: "desc" }, take: 500, select: { id: true, title: true, price: true, status: true } }),
    db.lead.findMany({ where: { agencyId: user.agencyId, stage: { notIn: ["WON", "LOST"] }, ...(isManager(user) ? {} : { assignedId: user.id }) }, orderBy: { updatedAt: "desc" }, take: 500, select: { id: true, name: true, phone: true } }),
    db.user.findMany({ where: { agencyId: user.agencyId, active: true }, select: { id: true, name: true } }),
  ]);
  const prop = sp.propertyId ? properties.find((p) => p.id === sp.propertyId) : null;

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="New deal / token" subtitle="Token lete hi unit hold ho jati hai — koi aur agent double-sell nahi kar sakta." />
      {sp.error && <Alert tone="error">{sp.error}</Alert>}
      <form action={createDeal} className="space-y-5">
        <section className="card grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3">
          <h2 className="font-semibold sm:col-span-2 lg:col-span-3">Kya bik raha hai, kis ko</h2>
          <Field label="Property"><Select name="propertyId" options={[["", "— (bina inventory ke)"], ...properties.map((p) => [p.id, `${p.title} · ${pkr(p.price)}${p.status === "HOLD" ? " · HOLD" : ""}`] as [string, string])]} defaultValue={sp.propertyId ?? ""} /></Field>
          <Field label="Buyer lead"><Select name="leadId" options={[["", "— (naya buyer neeche likhein)"], ...leads.map((l) => [l.id, `${l.name} · ${l.phone}`] as [string, string])]} defaultValue={sp.leadId ?? ""} /></Field>
          <Field label="Agent"><Select name="agentId" options={[["", "Lead ka agent / main"], ...agents.map((a) => [a.id, a.name] as [string, string])]} /></Field>
          <Field label="Deal type"><Select name="kind" options={[["SALE", "Sale"], ["RENT", "Rent"]]} /></Field>
          <Field label="Final price * (e.g. 3.1 crore)"><input name="price" required defaultValue={prop?.price} className="input" /></Field>
          <Field label="Deal title (optional)"><input name="title" className="input" /></Field>
        </section>

        <section className="card grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <h2 className="font-semibold sm:col-span-2 lg:col-span-4">Buyer & seller (agar lead/property se nahi aaye)</h2>
          <Field label="Buyer name"><input name="buyerName" className="input" /></Field>
          <Field label="Buyer mobile"><input name="buyerPhone" className="input" /></Field>
          <Field label="Buyer CNIC"><input name="buyerCnic" className="input" /></Field>
          <Field label="Buyer tax status"><Select name="buyerFiler" options={[["FILER", "Filer (ATL)"], ["NON_FILER", "Non-filer"]]} /></Field>
          <Field label="Seller name"><input name="sellerName" className="input" /></Field>
          <Field label="Seller mobile"><input name="sellerPhone" className="input" /></Field>
          <Field label="Seller CNIC"><input name="sellerCnic" className="input" /></Field>
          <Field label="Seller tax status"><Select name="sellerFiler" options={[["FILER", "Filer (ATL)"], ["NON_FILER", "Non-filer"]]} /></Field>
        </section>

        <section className="card grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <h2 className="font-semibold sm:col-span-2 lg:col-span-4">Token / bayana aur payment plan</h2>
          <Field label="Token / bayana amount"><input name="tokenAmount" className="input" placeholder="5 lakh" /></Field>
          <Field label="Token method"><Select name="tokenMethod" options={PAYMENT_METHODS} /></Field>
          <Field label="Reference / cheque #"><input name="tokenRef" className="input" /></Field>
          <Field label="Plan"><Select name="plan" options={[["LUMPSUM", "Balance at transfer (lump sum)"], ["INSTALLMENTS", "Installment plan"]]} /></Field>
          <Field label="Start date"><input type="date" name="startDate" className="input" /></Field>
          <Field label="Down payment % (token included)"><input name="downPct" type="number" defaultValue={20} className="input" /></Field>
          <Field label="No. of installments"><input name="count" type="number" defaultValue={24} className="input" /></Field>
          <Field label="Frequency"><Select name="frequency" options={[["MONTHLY", "Monthly"], ["QUARTERLY", "Quarterly"]]} /></Field>
          <Field label="On possession / balloting %"><input name="possessionPct" type="number" defaultValue={0} className="input" /></Field>
        </section>

        <section className="card grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <h2 className="font-semibold sm:col-span-2 lg:col-span-4">Commission</h2>
          <Field label="Commission % (sale) / months (rent)"><input name="commissionPct" defaultValue={1} className="input" /></Field>
          <Field label="Agent ka hissa % of commission"><input name="commissionSplitAgent" defaultValue={30} className="input" /></Field>
          <Field label="Co-broker (agency) name"><input name="coBrokerName" className="input" /></Field>
          <Field label="Co-broker hissa %"><input name="coBrokerSplit" defaultValue={0} className="input" /></Field>
          <Field label="Notes" className="sm:col-span-2 lg:col-span-4"><textarea name="notes" rows={2} className="input" /></Field>
        </section>
        <Submit>Create deal</Submit>
      </form>
    </div>
  );
}
