import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { isManager, requireUser } from "@/lib/auth";
import { getT } from "@/lib/i18n";
import { requestCoBroke, respondCoBroke } from "@/app/actions/team";
import { parseQuery } from "@/lib/nlsearch";
import { propertyWhere } from "@/lib/matching";
import { label, pkr, sizeLabel } from "@/lib/format";
import { Badge, Empty, PageHeader } from "@/components/ui";
import { Submit } from "@/components/client";

export default async function Marketplace({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const t = await getT();
  const f = sp.q ? parseQuery(sp.q) : {};
  const where = propertyWhere(user.agencyId, f, { onlyAvailable: true });
  // marketplace = other agencies' shared stock
  const listings = await db.property.findMany({
    where: { AND: [{ sharedOnMarket: true, agencyId: { not: user.agencyId }, status: "AVAILABLE" }, ...(where.AND as Prisma.PropertyWhereInput[]).slice(1)] },
    include: { agency: { select: { name: true, city: true, phone: true } }, coBrokes: { where: { requesterAgencyId: user.agencyId } } },
    orderBy: { updatedAt: "desc" },
    take: 200,
  });
  const incoming = isManager(user)
    ? await db.coBrokeRequest.findMany({ where: { property: { agencyId: user.agencyId } }, include: { property: { select: { title: true, id: true } } }, orderBy: { createdAt: "desc" }, take: 50 })
    : [];
  const mineShared = await db.property.count({ where: { agencyId: user.agencyId, sharedOnMarket: true } });

  return (
    <div className="space-y-5">
      <PageHeader title={t("Marketplace")} subtitle={`Doosre dealers ki shared inventory par co-broke karein. Aapki ${mineShared} listings shared hain (owner ka number kabhi share nahi hota).`} />
      <form className="card flex gap-2 p-3">
        <input name="q" defaultValue={sp.q} className="input" placeholder="e.g. bahria town 10 marla ghar 4 crore tak" />
        <button className="btn-primary">Search</button>
      </form>

      {incoming.length > 0 && (
        <section className="card p-4">
          <h2 className="mb-2 font-semibold">📥 Aapki listings par co-broke requests</h2>
          <ul className="divide-y divide-slate-100">
            {incoming.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <div><b>{r.requesterName}</b> → <Link href={`/inventory/${r.property.id}`} className="text-brand-700">{r.property.title}</Link>{r.message && <div className="text-xs text-slate-500">&quot;{r.message}&quot;</div>}</div>
                {r.status === "PENDING" ? (
                  <div className="flex gap-1">
                    <form action={respondCoBroke.bind(null, r.id)}><input type="hidden" name="status" value="ACCEPTED" /><Submit className="btn-primary px-2 py-1 text-xs">Accept</Submit></form>
                    <form action={respondCoBroke.bind(null, r.id)}><input type="hidden" name="status" value="REJECTED" /><Submit className="btn-ghost px-2 py-1 text-xs">Reject</Submit></form>
                  </div>
                ) : <Badge value={r.status} />}
              </li>
            ))}
          </ul>
        </section>
      )}

      {listings.length === 0 ? <Empty title="Abhi koi shared listing nahi">Jaise jaise dealers join karenge, unki shared inventory yahan aayegi. Apni listing share karne ke liye property edit karke &quot;Marketplace&quot; tick karein.</Empty> : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {listings.map((p) => {
            const req = p.coBrokes[0];
            return (
              <div key={p.id} id={p.id} className="card p-4">
                <div className="flex items-start justify-between gap-2"><div className="text-sm font-semibold">{p.title}</div>{p.verified && <span className="badge bg-emerald-100 text-emerald-700">✅</span>}</div>
                <div className="mt-1 text-xs text-slate-500">{label(p.type)} · {sizeLabel(p.size, p.sizeUnit)} · {p.area}{p.block ? ", " + p.block : ""} · {p.city}</div>
                <div className="mt-2 flex items-center justify-between"><b className="text-brand-700">{pkr(p.price)}{p.category === "RENT" ? "/mo" : ""}</b><span className="badge bg-violet-100 text-violet-700">{p.coBrokeSplit}% split</span></div>
                <div className="mt-2 text-xs text-slate-600">🏢 {p.agency.name}, {p.agency.city}</div>
                {req ? (
                  <div className="mt-3 text-xs">Request: <Badge value={req.status} />{req.status === "ACCEPTED" && p.agency.phone && <span className="ms-2">📞 {p.agency.phone}</span>}</div>
                ) : (
                  <form action={requestCoBroke.bind(null, p.id)} className="mt-3 flex gap-1">
                    <input name="message" className="input py-1 text-xs" placeholder="Mere paas buyer hai…" />
                    <Submit className="btn-primary px-2 py-1 text-xs">Co-broke</Submit>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
