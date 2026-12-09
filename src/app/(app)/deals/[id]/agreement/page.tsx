import { dateLabel, label, rs, sizeLabel } from "@/lib/format";
import { DocFrame, Sign, loadDeal } from "../docs";

export default async function Agreement({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { d } = await loadDeal(id);
  const p = d.property;
  return (
    <DocFrame agency={d.agency} title="Agreement to Sell">
      <p className="mb-3 text-sm">This Agreement to Sell is made at {d.agency.city} on <b>{dateLabel(new Date())}</b> between:</p>
      <ol className="mb-4 list-decimal space-y-1 ps-5 text-sm">
        <li><b>{d.sellerName ?? "____________"}</b>, CNIC {d.sellerCnic ?? "____________"} (hereinafter the &quot;Seller&quot;); and</li>
        <li><b>{d.buyerName}</b>, CNIC {d.buyerCnic ?? "____________"} (hereinafter the &quot;Buyer&quot;).</li>
      </ol>
      <h3 className="font-bold">1. Property</h3>
      <p className="mb-3 text-sm">{p ? <>{sizeLabel(p.size, p.sizeUnit)} {label(p.type)}{p.plotNo ? `, No. ${p.plotNo}` : ""}{p.block ? `, ${p.block}` : ""}, {p.area}, {p.city}</> : d.title} together with all rights, easements and appurtenances.</p>
      <h3 className="font-bold">2. Price and payment</h3>
      <p className="text-sm">The total sale consideration is <b>{rs(d.price)}</b>. The Buyer has paid <b>{rs(d.tokenAmount)}</b> as earnest money (bayana). The balance shall be paid as follows:</p>
      <table className="my-2 w-full border text-sm">
        <thead><tr className="bg-slate-100"><th className="border p-1 text-left">#</th><th className="border p-1 text-left">Description</th><th className="border p-1 text-left">Due date</th><th className="border p-1 text-right">Amount</th></tr></thead>
        <tbody>{d.installments.map((i, n) => <tr key={i.id}><td className="border p-1">{n + 1}</td><td className="border p-1">{i.label}</td><td className="border p-1">{dateLabel(i.dueDate)}</td><td className="border p-1 text-right">{rs(i.amount)}</td></tr>)}</tbody>
      </table>
      <h3 className="mt-3 font-bold">3. Title and transfer</h3>
      <p className="mb-3 text-sm">The Seller confirms the property is free from all encumbrances, liens, mortgages and litigation, and shall provide the society NDC / no-dues and all documents required for transfer. Transfer fee, taxes and duties shall be borne as per law — advance tax u/s 236C by the Seller and u/s 236K by the Buyer — unless agreed otherwise.</p>
      <h3 className="font-bold">4. Default</h3>
      <p className="mb-3 text-sm">If the Buyer fails to pay as scheduled, the earnest money may be forfeited. If the Seller fails to transfer, the Seller shall refund double the earnest money. Possession shall be handed over on full payment / transfer.</p>
      <h3 className="font-bold">5. Commission</h3>
      <p className="mb-3 text-sm">{d.agency.name} acted as the dealer and is entitled to commission of {d.commissionPct}{d.kind === "RENT" ? " month(s) rent" : "%"} as agreed.</p>
      <div className="mt-8 grid grid-cols-2 gap-10"><Sign label="Seller (signature & thumb)" /><Sign label="Buyer (signature & thumb)" /></div>
      <div className="mt-6 grid grid-cols-2 gap-10"><Sign label="Witness 1 (name & CNIC)" /><Sign label="Witness 2 (name & CNIC)" /></div>
    </DocFrame>
  );
}
