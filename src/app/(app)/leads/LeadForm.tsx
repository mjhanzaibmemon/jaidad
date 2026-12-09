import type { Lead } from "@prisma/client";
import { Field, Select } from "@/components/ui";
import { Submit } from "@/components/client";
import { CITIES, PROPERTY_TYPES, SOURCES } from "@/lib/format";

function dtLocal(d: Date | null | undefined) {
  if (!d) return "";
  const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off * 60_000).toISOString().slice(0, 16);
}

export function LeadForm({ action, lead, agents, canAssign, hidePhone }: {
  action: (form: FormData) => Promise<void>;
  lead?: Lead | null;
  agents: { id: string; name: string }[];
  canAssign: boolean;
  hidePhone?: boolean;
}) {
  return (
    <form action={action} className="space-y-5">
      <section className="card grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3">
        <h2 className="font-semibold sm:col-span-2 lg:col-span-3">Client</h2>
        <Field label="Naam *"><input name="name" required defaultValue={lead?.name} className="input" /></Field>
        <Field label="Mobile *">
          {hidePhone ? <input disabled value="(hidden by agency policy)" className="input bg-slate-50" /> : <input name="phone" required defaultValue={lead?.phone} className="input" placeholder="03xx-xxxxxxx" />}
        </Field>
        <Field label="Email"><input name="email" type="email" defaultValue={lead?.email ?? ""} className="input" /></Field>
        <Field label="CNIC / NICOP"><input name="cnic" defaultValue={lead?.cnic ?? ""} className="input" placeholder="35202-xxxxxxx-x" /></Field>
        <Field label="Source"><Select name="source" options={SOURCES} defaultValue={lead?.source ?? "WALK_IN"} /></Field>
        <Field label="Temperature"><Select name="temperature" options={["HOT", "WARM", "COLD"]} defaultValue={lead?.temperature ?? "WARM"} /></Field>
      </section>

      <section className="card grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <h2 className="font-semibold sm:col-span-2 lg:col-span-4">Requirement</h2>
        <Field label="Purpose"><Select name="purpose" options={["BUY", "SELL", "RENT", "RENT_OUT", "INVEST"]} defaultValue={lead?.purpose ?? "BUY"} /></Field>
        <Field label="Property type"><Select name="propertyType" options={["", ...PROPERTY_TYPES]} defaultValue={lead?.propertyType ?? ""} /></Field>
        <Field label="City"><Select name="city" options={["", ...CITIES]} defaultValue={lead?.city ?? ""} /></Field>
        <Field label="Society / area"><input name="area" defaultValue={lead?.area ?? ""} className="input" placeholder="DHA Phase 6, Bahria Town…" /></Field>
        <Field label="Size from (marla)"><input name="sizeMin" defaultValue={lead?.sizeMin ?? ""} className="input" /></Field>
        <Field label="Size to (marla)"><input name="sizeMax" defaultValue={lead?.sizeMax ?? ""} className="input" /><input type="hidden" name="sizeUnit" value="MARLA" /></Field>
        <Field label="Budget from (e.g. 80 lakh)"><input name="budgetMin" defaultValue={lead?.budgetMin ?? ""} className="input" /></Field>
        <Field label="Budget to (e.g. 1.5 crore)"><input name="budgetMax" defaultValue={lead?.budgetMax ?? ""} className="input" /></Field>
        <Field label="Notes" className="sm:col-span-2 lg:col-span-4"><textarea name="notes" rows={2} defaultValue={lead?.notes ?? ""} className="input" /></Field>
      </section>

      <section className="card grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <h2 className="font-semibold sm:col-span-2 lg:col-span-4">Follow-up, assignment & overseas</h2>
        <Field label="Next follow-up"><input type="datetime-local" name="nextFollowUp" defaultValue={dtLocal(lead?.nextFollowUp)} className="input" /></Field>
        {canAssign && (
          <Field label="Assign to (khali = auto round-robin)">
            <Select name="assignedId" options={[["", "Auto (round-robin)"], ...agents.map((a) => [a.id, a.name] as [string, string])]} defaultValue={lead?.assignedId ?? ""} />
          </Field>
        )}
        <label className="flex items-center gap-2 pt-6 text-sm"><input type="checkbox" name="overseas" defaultChecked={lead?.overseas} /> Overseas Pakistani</label>
        <Field label="Country"><input name="country" defaultValue={lead?.country ?? ""} className="input" placeholder="UAE, UK, KSA…" /></Field>
        <Field label="Time zone"><input name="timezone" defaultValue={lead?.timezone ?? ""} className="input" placeholder="Asia/Dubai" /></Field>
      </section>

      <div className="flex gap-2"><Submit>Save lead</Submit></div>
    </form>
  );
}
