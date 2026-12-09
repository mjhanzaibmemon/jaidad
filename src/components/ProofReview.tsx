import Link from "next/link";
import { approveProof, rejectProof } from "@/app/actions/portal";
import { dateLabel, label, rs } from "@/lib/format";
import { Submit } from "@/components/client";

type Proof = {
  id: string; amount: number; method: string; reference: string; paidAt: Date; payerName: string | null; note: string | null;
  imageData: string | null; createdAt: Date; deal?: { id: string; title: string; buyerName: string } | null;
};

/** Pending buyer payment proofs with approve / reject controls (used on deal page and collections). */
export function ProofReview({ proofs }: { proofs: Proof[] }) {
  if (proofs.length === 0) return null;
  return (
    <section className="card border-amber-300 p-4">
      <h2 className="mb-1 font-semibold">🔔 Buyer ne payment bheji — tasdeeq karein ({proofs.length})</h2>
      <p className="mb-3 text-xs text-slate-500">Bank / JazzCash / Easypaisa statement mein transaction ID check karein. Approve karte hi raqam qist mein lag jati hai (cheque ho to pehle pending rehta hai).</p>
      <ul className="space-y-3">
        {proofs.map((p) => (
          <li key={p.id} className="rounded-lg border border-slate-200 p-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="text-sm">
                {p.deal && <Link href={`/deals/${p.deal.id}`} className="font-medium text-brand-700">{p.deal.buyerName} · {p.deal.title}</Link>}
                <div><b>{rs(p.amount)}</b> via <b>{label(p.method)}</b> · Txn <span className="font-mono">{p.reference}</span></div>
                <div className="text-xs text-slate-500">Paid {dateLabel(p.paidAt)} · submitted {dateLabel(p.createdAt)}{p.payerName ? ` · by ${p.payerName}` : ""}</div>
                {p.note && <div className="text-xs text-slate-600">&quot;{p.note}&quot;</div>}
              </div>
              {p.imageData && (
                <a href={p.imageData} target="_blank" rel="noreferrer" title="Screenshot">
                  <img src={p.imageData} alt="Payment screenshot" className="h-24 w-24 rounded border object-cover" />
                </a>
              )}
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <form action={approveProof.bind(null, p.id)} className="flex gap-1">
                <input name="amount" defaultValue={Math.round(p.amount)} className="input w-32 py-1 text-xs" title="Bank mein jitni raqam mili" />
                <Submit className="btn-primary px-3 py-1 text-xs" pendingText="…">✓ Approve</Submit>
              </form>
              <form action={rejectProof.bind(null, p.id)} className="flex gap-1">
                <input name="reason" placeholder="Reject reason" className="input w-44 py-1 text-xs" />
                <Submit className="btn-ghost px-3 py-1 text-xs text-rose-600" pendingText="…">Reject</Submit>
              </form>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
