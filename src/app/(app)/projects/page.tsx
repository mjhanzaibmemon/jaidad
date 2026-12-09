import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { getT } from "@/lib/i18n";
import { bulkPlots, createProject } from "@/app/actions/properties";
import { CITIES } from "@/lib/format";
import { Alert, Badge, Field, PageHeader, Select } from "@/components/ui";
import { Submit } from "@/components/client";

export default async function Projects({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const t = await getT();
  const projects = await db.project.findMany({ where: { agencyId: user.agencyId }, orderBy: { createdAt: "desc" } });
  const stats = await db.property.groupBy({ by: ["projectId", "status"], where: { agencyId: user.agencyId, projectId: { not: null } }, _count: true });
  const s = (pid: string, st: string) => stats.find((x) => x.projectId === pid && x.status === st)?._count ?? 0;

  return (
    <div className="space-y-5">
      <PageHeader title={t("Projects")} subtitle="Society / project → block → plots. Legal status register ke saath (illegal schemes par warning)." />
      {sp.error && <Alert tone="error">{sp.error}</Alert>}

      <div className="grid gap-4 lg:grid-cols-2">
        {projects.map((p) => (
          <div key={p.id} className="card p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <Link href={`/inventory?project=${p.id}`} className="font-semibold hover:text-brand-700">{p.name}</Link>
                <div className="text-xs text-slate-500">{p.city} · {p.developer ?? "—"} · {p.authority ?? "authority —"}{p.nocNumber ? " · NOC " + p.nocNumber : ""}</div>
              </div>
              <Badge value={p.approvalStatus} />
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded-lg bg-emerald-50 p-2"><div className="text-lg font-bold text-emerald-700">{s(p.id, "AVAILABLE")}</div>Available</div>
              <div className="rounded-lg bg-amber-50 p-2"><div className="text-lg font-bold text-amber-700">{s(p.id, "HOLD")}</div>Hold</div>
              <div className="rounded-lg bg-slate-100 p-2"><div className="text-lg font-bold text-slate-700">{s(p.id, "SOLD")}</div>Sold</div>
            </div>
            <details className="mt-3">
              <summary className="cursor-pointer text-sm font-medium text-brand-700">+ Bulk plots / files banayein</summary>
              <form action={bulkPlots.bind(null, p.id)} className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Field label="Block"><input name="block" className="input" placeholder={p.blocks.split(",")[0] || "A"} /></Field>
                <Field label="Plot # from"><input name="from" type="number" defaultValue={1} className="input" /></Field>
                <Field label="to"><input name="to" type="number" defaultValue={20} className="input" /></Field>
                <Field label="Type"><Select name="type" options={["PLOT", "FILE", "FLAT", "SHOP", "HOUSE"]} /></Field>
                <Field label="Size"><input name="size" defaultValue={5} className="input" /></Field>
                <Field label="Unit"><Select name="sizeUnit" options={["MARLA", "KANAL", "SQFT", "SQYD"]} /></Field>
                <Field label="Price each" className="col-span-2"><input name="price" placeholder="1.2 crore" className="input" /></Field>
                <Submit className="btn-primary col-span-2 sm:col-span-4">Create units</Submit>
              </form>
            </details>
          </div>
        ))}
      </div>

      <section className="card p-4">
        <h2 className="mb-3 font-semibold">+ New project / society</h2>
        <form action={createProject} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Name *"><input name="name" required className="input" placeholder="Bahria Town Lahore - Sector E" /></Field>
          <Field label="City"><Select name="city" options={CITIES} /></Field>
          <Field label="Developer"><input name="developer" className="input" /></Field>
          <Field label="Approving authority"><Select name="authority" options={["", "LDA", "CDA", "RDA", "DHA", "FDA", "MDA", "KDA", "SBCA", "Cooperative", "Other"]} /></Field>
          <Field label="Approval status"><Select name="approvalStatus" options={["UNKNOWN", "APPROVED", "PENDING", "ILLEGAL"]} /></Field>
          <Field label="NOC number"><input name="nocNumber" className="input" /></Field>
          <Field label="Legal status source link"><input name="legalSourceUrl" className="input" placeholder="https://… (authority ki list)" /></Field>
          <Field label="Blocks (comma se)"><input name="blocks" className="input" placeholder="A, B, C, Overseas" /></Field>
          <Submit className="btn-primary sm:col-span-2 lg:col-span-4">Save project</Submit>
        </form>
        <p className="mt-3 text-xs text-slate-500">Tip: LDA/CDA/RDA ki illegal societies ki list waqtan fa waqtan check karein aur status &quot;Illegal&quot; rakhein. Is project ki har property par warning nazar aayegi.</p>
      </section>
    </div>
  );
}
