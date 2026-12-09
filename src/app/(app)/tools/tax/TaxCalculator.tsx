"use client";

import { useMemo, useState } from "react";
import { calculateTaxes, PROVINCIAL, type FilerStatus, type Province } from "@/lib/tax";
import { parseAmount } from "@/lib/parse";
import { pkr, rs } from "@/lib/format";

export function TaxCalculator({ initialValue }: { initialValue?: string }) {
  const [value, setValue] = useState(initialValue ?? "2 crore");
  const [fbrValue, setFbrValue] = useState("");
  const [date, setDate] = useState(new Date().toLocaleDateString("en-CA"));
  const [buyer, setBuyer] = useState<FilerStatus>("FILER");
  const [seller, setSeller] = useState<FilerStatus>("FILER");
  const [province, setProvince] = useState<Province>("PUNJAB");
  const [purchase, setPurchase] = useState("");
  const [purchaseDate, setPurchaseDate] = useState("");

  const declared = parseAmount(value) ?? 0;
  const fbr = parseAmount(fbrValue) ?? 0;
  const base = Math.max(declared, fbr);
  const res = useMemo(() => calculateTaxes({
    value: base, date: new Date(date), buyer, seller, province,
    purchasePrice: parseAmount(purchase) ?? undefined, purchaseDate: purchaseDate ? new Date(purchaseDate) : undefined,
  }), [base, date, buyer, seller, province, purchase, purchaseDate]);

  const statusOpts: [FilerStatus, string][] = [["FILER", "Filer (ATL)"], ["LATE_FILER", "Late filer"], ["NON_FILER", "Non-filer"]];
  return (
    <div className="grid gap-4 lg:grid-cols-5">
      <div className="card space-y-3 p-4 lg:col-span-2">
        <label className="block"><span className="label">Declared / sale price</span><input className="input" value={value} onChange={(e) => setValue(e.target.value)} /><span className="text-xs text-slate-500">{pkr(declared)}</span></label>
        <label className="block"><span className="label">FBR valuation (agar zyada ho)</span><input className="input" value={fbrValue} onChange={(e) => setFbrValue(e.target.value)} placeholder="optional" /></label>
        <label className="block"><span className="label">Transaction date</span><input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <div className="grid grid-cols-2 gap-2">
          <label className="block"><span className="label">Buyer</span><select className="input" value={buyer} onChange={(e) => setBuyer(e.target.value as FilerStatus)}>{statusOpts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          <label className="block"><span className="label">Seller</span><select className="input" value={seller} onChange={(e) => setSeller(e.target.value as FilerStatus)}>{statusOpts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        </div>
        <label className="block"><span className="label">Province</span><select className="input" value={province} onChange={(e) => setProvince(e.target.value as Province)}>{Object.keys(PROVINCIAL).map((p) => <option key={p}>{p}</option>)}</select></label>
        <details className="text-sm">
          <summary className="cursor-pointer text-brand-700">Capital gains (seller)</summary>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <label className="block"><span className="label">Purchase price</span><input className="input" value={purchase} onChange={(e) => setPurchase(e.target.value)} /></label>
            <label className="block"><span className="label">Purchase date</span><input type="date" className="input" value={purchaseDate} onChange={(e) => setPurchaseDate(e.target.value)} /></label>
          </div>
        </details>
      </div>
      <div className="card p-4 lg:col-span-3">
        <div className="mb-2 text-sm text-slate-500">Tax base: <b>{rs(base)}</b> ({pkr(base)})</div>
        <table className="w-full text-sm">
          <thead><tr className="border-b"><th className="py-1 text-left">Item</th><th className="text-left">Payer</th><th className="text-left">Rate</th><th className="text-right">Amount</th></tr></thead>
          <tbody>
            {res.lines.map((l) => (
              <tr key={l.label} className="border-b border-slate-100">
                <td className="py-1.5">{l.label} {l.verify && <span title={l.source ?? "Verify with FBR/BOR"} className="text-amber-600">⚠</span>}</td>
                <td className="text-xs">{l.payer === "BUYER" ? "Buyer" : "Seller"}</td>
                <td className="text-xs">{l.rate ?? "fixed"}</td>
                <td className="text-right">{rs(l.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <div className="rounded-lg bg-sky-50 p-3"><div className="text-xs text-sky-700">Buyer total</div><div className="text-xl font-bold text-sky-900">{rs(res.buyerTotal)}</div></div>
          <div className="rounded-lg bg-amber-50 p-3"><div className="text-xs text-amber-700">Seller total</div><div className="text-xl font-bold text-amber-900">{rs(res.sellerTotal)}</div></div>
        </div>
        <p className="mt-3 text-xs text-slate-500">{res.provinceNote}</p>
        <p className="mt-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-800">⚠ Ye rates Nov 2026 tak ke secondary sources (tax calculator sites, news) se hain. Deal se pehle FBR ki rate card / Finance Act aur provincial Board of Revenue se verify karein. Non-filer ke liye 236K slab: 10.5% (≤5 crore), 14.5% (5–10 crore), 18.5% (&gt;10 crore).</p>
      </div>
    </div>
  );
}
