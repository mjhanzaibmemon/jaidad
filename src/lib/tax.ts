// Date-effective Pakistan property tax & fee engine.
// IMPORTANT: rates come from secondary sources (tax calculator sites / news) gathered in Nov 2026.
// Every rule carries `verify: true` until checked against the FBR Finance Act / Board of Revenue notification.
// Keep rates here (data), never hard-code them inside UI logic.

export type FilerStatus = "FILER" | "LATE_FILER" | "NON_FILER";

type Slab = { upTo: number | null; rate: number };
type Rule = {
  code: string;
  name: string;
  payer: "BUYER" | "SELLER";
  from: string; // ISO date inclusive
  to: string | null; // ISO date inclusive, null = open
  rates: Record<FilerStatus, Slab[]>;
  source: string;
  verify: boolean;
};

const flat = (rate: number): Slab[] => [{ upTo: null, rate }];
const nonFilerBuyerSlabs: Slab[] = [
  { upTo: 50_000_000, rate: 10.5 },
  { upTo: 100_000_000, rate: 14.5 },
  { upTo: null, rate: 18.5 },
];

export const TAX_RULES: Rule[] = [
  {
    code: "236K",
    name: "Advance tax on purchase (236K)",
    payer: "BUYER",
    from: "2025-07-01",
    to: "2026-06-30",
    rates: { FILER: flat(1.5), LATE_FILER: flat(4.5), NON_FILER: nonFilerBuyerSlabs },
    source: "Finance Act 2025 as reported by filing.pk / Profit (FY2025-26)",
    verify: true,
  },
  {
    code: "236K",
    name: "Advance tax on purchase (236K)",
    payer: "BUYER",
    from: "2026-07-01",
    to: null,
    // Late-filer category reported abolished in 2026 -> treated as non-filer
    rates: { FILER: flat(1.25), LATE_FILER: nonFilerBuyerSlabs, NON_FILER: nonFilerBuyerSlabs },
    source: "Finance Act 2026 as reported by filing.pk withholding rate card 2026-27",
    verify: true,
  },
  {
    code: "236C",
    name: "Advance tax on sale/transfer (236C)",
    payer: "SELLER",
    from: "2025-07-01",
    to: "2026-06-30",
    rates: { FILER: flat(4.5), LATE_FILER: flat(7.5), NON_FILER: flat(11.5) },
    source: "Finance Act 2025 as reported by filing.pk / Profit (FY2025-26)",
    verify: true,
  },
  {
    code: "236C",
    name: "Advance tax on sale/transfer (236C)",
    payer: "SELLER",
    from: "2026-07-01",
    to: null,
    rates: { FILER: flat(2.75), LATE_FILER: flat(11.5), NON_FILER: flat(11.5) },
    source: "Finance Act 2026 as reported by filing.pk withholding rate card 2026-27",
    verify: true,
  },
];

export type Province = "PUNJAB" | "SINDH" | "KP" | "ISLAMABAD" | "BALOCHISTAN";

// Provincial / registration charges (buyer side). Only Punjab has researched values.
export const PROVINCIAL: Record<Province, { stampDutyPct: number | null; eRegPct: number | null; eRegMin: number; societyTransferFee: number | null; note: string }> = {
  PUNJAB: { stampDutyPct: 1, eRegPct: 0.1, eRegMin: 3600, societyTransferFee: 3000, note: "Stamp duty 1% (sources conflict: some say 2% after 12 months). PLRA e-registration 0.1% (min Rs 3,600), society transfer system Rs 3,000 per transaction - FY2026-27." },
  SINDH: { stampDutyPct: null, eRegPct: null, eRegMin: 0, societyTransferFee: null, note: "Sindh rates not researched yet - enter manually." },
  KP: { stampDutyPct: null, eRegPct: null, eRegMin: 0, societyTransferFee: null, note: "KP rates not researched yet - enter manually." },
  ISLAMABAD: { stampDutyPct: null, eRegPct: null, eRegMin: 0, societyTransferFee: null, note: "ICT rates not researched yet - enter manually." },
  BALOCHISTAN: { stampDutyPct: null, eRegPct: null, eRegMin: 0, societyTransferFee: null, note: "Balochistan rates not researched yet - enter manually." },
};

export const CGT_FILER_RATE = 15; // flat 15% for property acquired on/after 1 Jul 2024 (filer) - verify

function ruleFor(code: string, date: Date) {
  const iso = date.toISOString().slice(0, 10);
  return TAX_RULES.find((r) => r.code === code && r.from <= iso && (r.to === null || iso <= r.to));
}

function rateFor(slabs: Slab[], value: number) {
  for (const s of slabs) if (s.upTo === null || value <= s.upTo) return s.rate;
  return slabs[slabs.length - 1].rate;
}

export type TaxInput = {
  value: number; // FBR value or declared price, whichever is higher
  date: Date;
  buyer: FilerStatus;
  seller: FilerStatus;
  province: Province;
  purchasePrice?: number; // for CGT
  purchaseDate?: Date;
};

export type TaxLine = { label: string; payer: "BUYER" | "SELLER"; amount: number; rate?: string; verify: boolean; source?: string };

export function calculateTaxes(input: TaxInput) {
  const lines: TaxLine[] = [];
  const k = ruleFor("236K", input.date);
  if (k) {
    const r = rateFor(k.rates[input.buyer], input.value);
    lines.push({ label: k.name, payer: "BUYER", amount: (input.value * r) / 100, rate: `${r}%`, verify: k.verify, source: k.source });
  }
  const c = ruleFor("236C", input.date);
  if (c) {
    const r = rateFor(c.rates[input.seller], input.value);
    lines.push({ label: c.name, payer: "SELLER", amount: (input.value * r) / 100, rate: `${r}%`, verify: c.verify, source: c.source });
  }
  const p = PROVINCIAL[input.province];
  if (p.stampDutyPct != null) lines.push({ label: "Stamp duty", payer: "BUYER", amount: (input.value * p.stampDutyPct) / 100, rate: `${p.stampDutyPct}%`, verify: true });
  if (p.eRegPct != null) lines.push({ label: "PLRA e-registration fee", payer: "BUYER", amount: Math.max((input.value * p.eRegPct) / 100, p.eRegMin), rate: `${p.eRegPct}% (min Rs ${p.eRegMin})`, verify: true });
  if (p.societyTransferFee != null) lines.push({ label: "Housing society transfer system fee", payer: "BUYER", amount: p.societyTransferFee, verify: true });

  if (input.purchasePrice && input.purchaseDate && input.purchaseDate >= new Date("2024-07-01")) {
    const gain = Math.max(0, input.value - input.purchasePrice);
    lines.push({ label: "Capital gains tax (filer, acquired after 1 Jul 2024)", payer: "SELLER", amount: (gain * CGT_FILER_RATE) / 100, rate: `${CGT_FILER_RATE}% of gain`, verify: true });
  }

  const buyerTotal = lines.filter((l) => l.payer === "BUYER").reduce((s, l) => s + l.amount, 0);
  const sellerTotal = lines.filter((l) => l.payer === "SELLER").reduce((s, l) => s + l.amount, 0);
  return { lines, buyerTotal, sellerTotal, provinceNote: p.note };
}
