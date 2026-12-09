import Link from "next/link";
import { db } from "@/lib/db";
import { isManager, requireUser } from "@/lib/auth";
import { describeFilters, parseQuery } from "@/lib/nlsearch";
import { aiEnabled, aiParseQuery } from "@/lib/ai";
import { propertyWhere } from "@/lib/matching";
import { label, pkr, sizeLabel } from "@/lib/format";
import { Badge, Empty, PageHeader } from "@/components/ui";

export default async function SearchPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const user = await requireUser();
  if (!q) return <Empty title="Kuch likh kar search karein">e.g. &quot;DHA phase 6 mein 10 marla plot 3 crore se kam&quot; ya &quot;bahria town ghar kiraye pe 80 hazar tak&quot;</Empty>;

  const areas = (await db.property.findMany({ where: { OR: [{ agencyId: user.agencyId }, { sharedOnMarket: true }] }, distinct: ["area"], select: { area: true }, take: 300 })).map((a) => a.area);
  const ruleFilters = parseQuery(q, areas);
  const ai = aiEnabled() ? await aiParseQuery(q, areas) : null;
  const f = ai ?? ruleFilters;

  const [props, leads] = await Promise.all([
    db.property.findMany({ where: propertyWhere(user.agencyId, f, { includeMarket: true }), include: { agency: { select: { name: true } } }, orderBy: [{ status: "asc" }, { price: "asc" }], take: 60 }),
    db.lead.findMany({
      where: {
        agencyId: user.agencyId,
        ...(isManager(user) ? {} : { assignedId: user.id }),
        OR: [{ name: { contains: q, mode: "insensitive" } }, { phone: { contains: q.replace(/\D/g, "") || "__none__" } }, ...(f.area ? [{ area: { contains: f.area, mode: "insensitive" as const } }] : [])],
      },
      take: 20,
    }),
  ]);

  return (
    <div className="space-y-5">
      <PageHeader title={`"${q}"`} subtitle={`Samjha: ${describeFilters(f) || "koi filter nahi"} ${ai ? "· ✨ AI" : "· rule-based"}`} />
      <section>
        <h2 className="mb-2 font-semibold">🏘️ Properties ({props.length})</h2>
        {props.length === 0 ? <Empty title="Koi property match nahi hui">Range thori barha kar likhein, e.g. &quot;2.5 se 3.5 crore&quot;.</Empty> : (
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[640px]">
              <thead className="bg-slate-50"><tr><th className="th">Property</th><th className="th">Size</th><th className="th">Price</th><th className="th">Status</th><th className="th">Owner</th></tr></thead>
              <tbody>
                {props.map((p) => (
                  <tr key={p.id} className="border-t border-slate-100">
                    <td className="td"><Link href={p.agencyId === user.agencyId ? `/inventory/${p.id}` : `/marketplace#${p.id}`} className="font-medium hover:text-brand-700">{p.title}</Link><div className="text-xs text-slate-500">{label(p.type)} · {p.area}{p.block ? ", " + p.block : ""} · {p.city}</div></td>
                    <td className="td text-sm">{sizeLabel(p.size, p.sizeUnit)}</td>
                    <td className="td font-semibold">{pkr(p.price)}{p.category === "RENT" ? "/mo" : ""}</td>
                    <td className="td"><Badge value={p.status} /></td>
                    <td className="td text-xs">{p.agencyId === user.agencyId ? "Mine" : <span className="badge bg-violet-100 text-violet-700">{p.agency.name}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {leads.length > 0 && (
        <section>
          <h2 className="mb-2 font-semibold">👥 Leads ({leads.length})</h2>
          <div className="card divide-y divide-slate-100">
            {leads.map((l) => <Link key={l.id} href={`/leads/${l.id}`} className="flex justify-between p-3 text-sm hover:bg-slate-50"><span>{l.name} · {l.area ?? "—"}</span><Badge value={l.stage} /></Link>)}
          </div>
        </section>
      )}
    </div>
  );
}
