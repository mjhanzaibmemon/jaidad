import Link from "next/link";
import { db } from "@/lib/db";
import { requireManager } from "@/lib/auth";
import { pkr } from "@/lib/format";
import { PageHeader } from "@/components/ui";

export default async function Construction() {
  const user = await requireManager();
  const projects = await db.project.findMany({ where: { agencyId: user.agencyId }, orderBy: [{ isConstruction: "desc" }, { name: "asc" }] });
  const lines = await db.budgetLine.groupBy({ by: ["projectId"], where: { agencyId: user.agencyId }, _sum: { budget: true } });
  const budget = new Map(lines.map((l) => [l.projectId, l._sum.budget ?? 0]));
  return (
    <div>
      <PageHeader title="Construction" subtitle="Har project ka budget (BOQ heads), purchase orders, thekedar ke running bills (IPC), retention aur budget vs actual" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {projects.map((p) => (
          <Link key={p.id} href={`/construction/${p.id}`} className="card p-4 hover:shadow-md">
            <div className="font-semibold">{p.name}</div>
            <div className="text-xs text-slate-500">{p.city} · {p.isConstruction ? `Budget ${pkr(budget.get(p.id) ?? 0)}` : "Construction setup nahi — kholein"}</div>
          </Link>
        ))}
        {projects.length === 0 && <p className="text-sm text-slate-500">Pehle Projects page par project banayein.</p>}
      </div>
    </div>
  );
}
