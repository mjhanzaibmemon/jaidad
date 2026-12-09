import { dateLabel, label, rs } from "@/lib/format";
import { DocFrame, loadDeal } from "../docs";

export default async function Statement({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { d } = await loadDeal(id);
  const total = d.installments.reduce((s, i) => s + i.amount, 0);
  const paid = d.installments.reduce((s, i) => s + i.paid, 0);
  return (
    <DocFrame agency={d.agency} title="Account Statement">
      <div className="mb-4 text-sm"><b>{d.buyerName}</b>{d.buyerCnic ? ` · CNIC ${d.buyerCnic}` : ""}<br />{d.title}<br />As of {dateLabel(new Date())}</div>
      <table className="w-full border text-sm">
        <thead><tr className="bg-slate-100"><th className="border p-1 text-left">Installment</th><th className="border p-1 text-left">Due</th><th className="border p-1 text-right">Amount</th><th className="border p-1 text-right">Paid</th><th className="border p-1 text-right">Balance</th></tr></thead>
        <tbody>
          {d.installments.map((i) => <tr key={i.id}><td className="border p-1">{i.label}</td><td className="border p-1">{dateLabel(i.dueDate)}</td><td className="border p-1 text-right">{rs(i.amount)}</td><td className="border p-1 text-right">{rs(i.paid)}</td><td className="border p-1 text-right">{rs(i.amount - i.paid)}</td></tr>)}
          <tr className="font-bold"><td className="border p-1" colSpan={2}>Total</td><td className="border p-1 text-right">{rs(total)}</td><td className="border p-1 text-right">{rs(paid)}</td><td className="border p-1 text-right">{rs(total - paid)}</td></tr>
        </tbody>
      </table>
      <h3 className="mt-5 font-bold">Receipts</h3>
      <table className="mt-1 w-full border text-sm">
        <thead><tr className="bg-slate-100"><th className="border p-1 text-left">Date</th><th className="border p-1 text-left">Method</th><th className="border p-1 text-left">Ref</th><th className="border p-1 text-right">Amount</th></tr></thead>
        <tbody>{d.payments.map((p) => <tr key={p.id}><td className="border p-1">{dateLabel(p.receivedAt)}</td><td className="border p-1">{label(p.method)}{p.chequeStatus ? ` (${label(p.chequeStatus)})` : ""}</td><td className="border p-1">{p.reference ?? ""}</td><td className="border p-1 text-right">{rs(p.amount)}</td></tr>)}</tbody>
      </table>
    </DocFrame>
  );
}
