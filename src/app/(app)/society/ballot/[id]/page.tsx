import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { isManager, requireUser } from "@/lib/auth";
import { executeBallot } from "@/app/actions/society";
import { ballotPools } from "@/lib/society";
import { Alert, PageHeader } from "@/components/ui";
import { ConfirmButton, PrintButton } from "@/components/client";

export default async function BallotPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await requireUser();
  const b = await db.ballot.findFirst({ where: { id, agencyId: user.agencyId }, include: { results: { orderBy: { position: "asc" } } } });
  if (!b) notFound();
  const project = await db.project.findUnique({ where: { id: b.projectId } });
  const pools = b.status === "DRAFT" ? await ballotPools(user.agencyId, b.projectId, b.sizeMarla) : null;
  const ids = b.results.flatMap((r) => [r.fileId, r.plotId]);
  const props = new Map((await db.property.findMany({ where: { id: { in: ids } }, select: { id: true, title: true, plotNo: true, block: true } })).map((p) => [p.id, p]));

  return (
    <div>
      <PageHeader title={b.name} subtitle={`${project?.name} · ${b.sizeMarla} marla · ${b.status === "DONE" ? `Ballot ${b.runAt?.toLocaleString("en-GB")} ko ${b.runBy} ne chalaya` : "Draft — abhi nahi chala"}`} actions={<><Link href="/society?tab=ballot" className="btn-ghost no-print">← Ballots</Link><PrintButton /></>} />
      {sp.err && <Alert tone="error">{sp.err}</Alert>}
      {pools && (
        <div className="card mb-4 p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div><div className="text-xs text-slate-500">Files (members) shamil</div><div className="text-2xl font-bold">{pools.files.length}</div></div>
            <div><div className="text-xs text-slate-500">Available plots</div><div className="text-2xl font-bold">{pools.plots.length}</div></div>
          </div>
          {pools.files.length > pools.plots.length && <p className="mt-2 text-sm text-amber-700">Plots kam hain: {pools.files.length - pools.plots.length} members agle ballot mein jayenge.</p>}
          <details className="mt-2 text-sm"><summary className="cursor-pointer text-brand-700">Members ki list</summary><ul className="mt-1 list-decimal ps-6 text-xs">{pools.files.map((f) => <li key={f.id}>{f.deals[0]?.buyerName ?? f.ownerName ?? "—"} · {f.title}</li>)}</ul></details>
          {isManager(user) && pools.files.length > 0 && pools.plots.length > 0 && (
            <form action={executeBallot.bind(null, b.id)} className="mt-3">
              <ConfirmButton message="Ballot sirf ek dafa chalta hai aur natija final hoga. Chalayein?" className="btn-primary">🎲 Ballot chalayein</ConfirmButton>
            </form>
          )}
        </div>
      )}
      {b.status === "DONE" && (
        <>
          <div className="card overflow-x-auto">
            <table className="w-full">
              <thead className="bg-slate-50"><tr><th className="th">#</th><th className="th">Member</th><th className="th">File</th><th className="th">Plot allotted</th></tr></thead>
              <tbody>
                {b.results.map((r) => {
                  const plot = props.get(r.plotId);
                  return <tr key={r.id} className="border-t border-slate-100 text-sm"><td className="td">{r.position}</td><td className="td font-medium">{r.memberName}</td><td className="td text-xs">{props.get(r.fileId)?.title}</td><td className="td font-semibold text-brand-700">Plot {plot?.plotNo ?? "?"}{plot?.block ? `, ${plot.block}` : ""}</td></tr>;
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-3 break-all text-[11px] text-slate-500">Audit seed: <code>{b.seed}</code> — isi seed aur isi members/plots ki list se same natija dobara nikalta hai.</p>
        </>
      )}
    </div>
  );
}
