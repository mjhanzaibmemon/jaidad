import type { Property } from "@prisma/client";
import { Field, Select } from "@/components/ui";
import { Submit } from "@/components/client";
import { CITIES, PROPERTY_TYPES } from "@/lib/format";

export function PropertyForm({ action, p, projects }: { action: (f: FormData) => Promise<void>; p?: Property | null; projects: { id: string; name: string }[] }) {
  return (
    <form action={action} className="space-y-5">
      <section className="card grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <h2 className="font-semibold sm:col-span-2 lg:col-span-4">Property</h2>
        <Field label="Purpose"><Select name="category" options={[["SALE", "For sale"], ["RENT", "For rent"]]} defaultValue={p?.category ?? "SALE"} /></Field>
        <Field label="Type"><Select name="type" options={PROPERTY_TYPES} defaultValue={p?.type ?? "PLOT"} /></Field>
        <Field label="City"><Select name="city" options={CITIES} defaultValue={p?.city ?? "Lahore"} /></Field>
        <Field label="Project / society (optional)"><Select name="projectId" options={[["", "—"], ...projects.map((x) => [x.id, x.name] as [string, string])]} defaultValue={p?.projectId ?? ""} /></Field>
        <Field label="Society / area *"><input name="area" required defaultValue={p?.area} className="input" placeholder="DHA Phase 6" /></Field>
        <Field label="Block / sector"><input name="block" defaultValue={p?.block ?? ""} className="input" placeholder="Block C" /></Field>
        <Field label="Plot / house / file no."><input name="plotNo" defaultValue={p?.plotNo ?? ""} className="input" /></Field>
        <Field label="Title (khali chhorein to auto)"><input name="title" defaultValue={p?.title} className="input" /></Field>
        <Field label="Size *"><input name="size" required inputMode="decimal" defaultValue={p?.size} className="input" /></Field>
        <Field label="Unit"><Select name="sizeUnit" options={["MARLA", "KANAL", "SQFT", "SQYD"]} defaultValue={p?.sizeUnit ?? "MARLA"} /></Field>
        <Field label="Demand * (e.g. 3.2 crore / 85k rent)"><input name="price" required defaultValue={p?.price} className="input" /></Field>
        <Field label="File status (sirf file ke liye)"><Select name="fileStatus" options={["", "OPEN", "ALLOCATED", "BALLOTED", "POSSESSION"]} defaultValue={p?.fileStatus ?? ""} /></Field>
        <Field label="Bedrooms"><input name="bedrooms" type="number" min={0} defaultValue={p?.bedrooms ?? ""} className="input" /></Field>
        <Field label="Bathrooms"><input name="bathrooms" type="number" min={0} defaultValue={p?.bathrooms ?? ""} className="input" /></Field>
        <div className="flex flex-wrap items-center gap-4 pt-5 text-sm sm:col-span-2">
          <label className="flex items-center gap-1.5"><input type="checkbox" name="corner" defaultChecked={p?.corner} /> Corner</label>
          <label className="flex items-center gap-1.5"><input type="checkbox" name="parkFacing" defaultChecked={p?.parkFacing} /> Park facing</label>
          <label className="flex items-center gap-1.5"><input type="checkbox" name="mainBoulevard" defaultChecked={p?.mainBoulevard} /> Main boulevard</label>
          <label className="flex items-center gap-1.5"><input type="checkbox" name="verified" defaultChecked={p?.verified} /> Documents verified ✅</label>
        </div>
        <Field label="Description" className="sm:col-span-2 lg:col-span-4"><textarea name="description" rows={3} defaultValue={p?.description ?? ""} className="input" /></Field>
        <Field label="Photo links (ek line mein ek URL)" className="sm:col-span-2 lg:col-span-4"><textarea name="photos" rows={2} defaultValue={p?.photos ?? ""} className="input" placeholder="https://…" /></Field>
      </section>

      <section className="card grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <h2 className="font-semibold sm:col-span-2 lg:col-span-4">Owner (private — marketplace par nazar nahi aata)</h2>
        <Field label="Owner name"><input name="ownerName" defaultValue={p?.ownerName ?? ""} className="input" /></Field>
        <Field label="Owner mobile"><input name="ownerPhone" defaultValue={p?.ownerPhone ?? ""} className="input" /></Field>
        <Field label="Owner CNIC"><input name="ownerCnic" defaultValue={p?.ownerCnic ?? ""} className="input" /></Field>
      </section>

      <section className="card grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <h2 className="font-semibold sm:col-span-2 lg:col-span-4">🌐 Dealer marketplace</h2>
        <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="sharedOnMarket" defaultChecked={p?.sharedOnMarket} /> Doosre dealers ko dikhayein (co-broke)</label>
        <Field label="Co-broker ko commission ka %"><input name="coBrokeSplit" type="number" min={0} max={100} defaultValue={p?.coBrokeSplit ?? 50} className="input" /></Field>
      </section>
      <Submit>Save property</Submit>
    </form>
  );
}
