import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { getT } from "@/lib/i18n";
import { releaseExpiredHolds } from "@/lib/matching";
import { PROPERTY_TYPES, label, pkr, sizeLabel } from "@/lib/format";
import { Badge, Empty, PageHeader, Select } from "@/components/ui";

export default async function Inventory({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const t = await getT();
  await releaseExpiredHolds(user.agencyId);

  const where: Prisma.PropertyWhereInput = { agencyId: user.agencyId };
  if (sp.status) where.status = sp.status;
  if (sp.type) where.type = sp.type;
  if (sp.category) where.category = sp.category;
  if (sp.project) where.projectId = sp.project;
  if (sp.q) where.OR = [{ title: { contains: sp.q, mode: "insensitive" } }, { area: { contains: sp.q, mode: "insensitive" } }, { plotNo: { contains: sp.q, mode: "insensitive" } }, { block: { contains: sp.q, mode: "insensitive" } }];

  const [items, counts, projects] = await Promise.all([
    db.property.findMany({ where, orderBy: [{ status: "asc" }, { updatedAt: "desc" }], take: 300, include: { project: { select: { name: true, approvalStatus: true } } } }),
    db.property.groupBy({ by: ["status"], where: { agencyId: user.agencyId }, _count: true }),
    db.project.findMany({ where: { agencyId: user.agencyId }, select: { id: true, name: true } }),
  ]);
  const c = Object.fromEntries(counts.map((x) => [x.status, x._count]));

  return (
    <div>
      <PageHeader title={t("Inventory")} subtitle={`Available ${c.AVAILABLE ?? 0} · Hold ${c.HOLD ?? 0} · Sold ${c.SOLD ?? 0} · Rented ${c.RENTED ?? 0}`}
        actions={<><Link href="/projects" className="btn-ghost">🗺️ Projects / bulk plots</Link><Link href="/inventory/new" className="btn-primary">+ {t("Add property")}</Link></>} />
      <form className="card mb-4 grid grid-cols-2 gap-2 p-3 sm:grid-cols-3 lg:grid-cols-6">
        <input name="q" defaultValue={sp.q} placeholder="Area, plot no, block…" className="input col-span-2" />
        <Select name="status" options={[["", "All status"], ...["AVAILABLE", "HOLD", "SOLD", "RENTED", "OFF_MARKET"].map((s) => [s, label(s)] as [string, string])]} defaultValue={sp.status ?? ""} />
        <Select name="type" options={[["", "All types"], ...PROPERTY_TYPES.map((s) => [s, label(s)] as [string, string])]} defaultValue={sp.type ?? ""} />
        <Select name="project" options={[["", "All projects"], ...projects.map((p) => [p.id, p.name] as [string, string])]} defaultValue={sp.project ?? ""} />
        <button className="btn-primary">Filter</button>
      </form>
      {items.length === 0 ? <Empty title="Koi property nahi">Pehli property add karein ya Projects se bulk plots banayein.</Empty> : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((p) => {
            const photo = p.photos.split("\n").find((x) => x.trim());
            return (
              <Link key={p.id} href={`/inventory/${p.id}`} className="card overflow-hidden transition hover:shadow-md">
                <div className="flex h-28 items-center justify-center bg-gradient-to-br from-slate-100 to-brand-50 text-4xl" style={photo ? { backgroundImage: `url(${photo})`, backgroundSize: "cover", backgroundPosition: "center" } : undefined}>
                  {!photo && { PLOT: "🟩", HOUSE: "🏠", FLAT: "🏢", SHOP: "🏪", OFFICE: "🏬", FILE: "📁", FARMHOUSE: "🌾", LAND: "🌄" }[p.type]}
                </div>
                <div className="p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="line-clamp-2 text-sm font-semibold">{p.title}</div>
                    <Badge value={p.status} />
                  </div>
                  <div className="mt-1 text-xs text-slate-500">{sizeLabel(p.size, p.sizeUnit)} · {p.area}{p.block ? ", " + p.block : ""} · {p.city}</div>
                  <div className="mt-2 flex items-center justify-between">
                    <span className="font-bold text-brand-700">{pkr(p.price)}{p.category === "RENT" ? "/mo" : ""}</span>
                    <span className="flex gap-1">
                      {p.verified && <span className="badge bg-emerald-100 text-emerald-700">✅ Verified</span>}
                      {p.sharedOnMarket && <span className="badge bg-violet-100 text-violet-700">🌐</span>}
                      {p.project?.approvalStatus === "ILLEGAL" && <span className="badge bg-rose-600 text-white">⚠ Illegal scheme</span>}
                    </span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
