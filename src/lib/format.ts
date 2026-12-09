// Pakistani number / size formatting helpers (shared by server and client)

export const SQFT_PER_MARLA = 225; // standard used by LDA/DHA Lahore; older revenue marla = 272.25
export const MARLA_PER_KANAL = 20;

export function toMarla(size: number, unit: string): number {
  switch (unit) {
    case "KANAL":
      return size * MARLA_PER_KANAL;
    case "SQFT":
      return size / SQFT_PER_MARLA;
    case "SQYD":
      return (size * 9) / SQFT_PER_MARLA;
    default:
      return size;
  }
}

export function sizeLabel(size: number, unit: string) {
  const u: Record<string, string> = { MARLA: "Marla", KANAL: "Kanal", SQFT: "Sq ft", SQYD: "Sq yd" };
  return `${trim(size)} ${u[unit] ?? unit}`;
}

function trim(n: number) {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, "");
}

/** 30000000 -> "3 Crore", 4500000 -> "45 Lakh", 85000 -> "85,000" */
export function pkr(amount: number | null | undefined, opts: { short?: boolean } = {}) {
  if (amount == null || isNaN(amount)) return "-";
  const a = Math.abs(amount);
  const sign = amount < 0 ? "-" : "";
  if (a >= 10_000_000) return `${sign}${trim(+(a / 10_000_000).toFixed(2))} Crore`;
  if (a >= 100_000) return `${sign}${trim(+(a / 100_000).toFixed(2))} Lakh`;
  return `${sign}${opts.short ? "" : "Rs "}${Math.round(a).toLocaleString("en-PK")}`;
}

export function rs(amount: number | null | undefined) {
  if (amount == null || isNaN(amount)) return "-";
  return "Rs " + Math.round(amount).toLocaleString("en-PK");
}

export function maskPhone(phone: string) {
  const d = phone.replace(/\s/g, "");
  if (d.length < 7) return "****";
  return d.slice(0, 4) + "*****" + d.slice(-2);
}

/** Normalise Pakistani mobile to international digits for wa.me: 03001234567 -> 923001234567 */
export function waNumber(phone: string) {
  let d = phone.replace(/[^\d]/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("0")) d = "92" + d.slice(1);
  if (d.length === 10 && d.startsWith("3")) d = "92" + d;
  return d;
}

export function waLink(phone: string, text: string) {
  return `https://wa.me/${waNumber(phone)}?text=${encodeURIComponent(text)}`;
}

export function dateLabel(d: Date | string | null | undefined) {
  if (!d) return "-";
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

export function relDays(d: Date | string | null | undefined) {
  if (!d) return "";
  const date = typeof d === "string" ? new Date(d) : d;
  const days = Math.round((date.getTime() - Date.now()) / 86_400_000);
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  if (days === -1) return "yesterday";
  return days > 0 ? `in ${days} days` : `${-days} days ago`;
}

export const SOURCES = ["ZAMEEN", "GRAANA", "OLX", "FACEBOOK", "INSTAGRAM", "WEBSITE", "WHATSAPP", "WALK_IN", "REFERRAL", "OTHER"] as const;
export const LEAD_STAGES = ["NEW", "CONTACTED", "VISIT", "NEGOTIATION", "TOKEN", "WON", "LOST"] as const;
export const DEAL_STAGES = ["TOKEN", "BAYANA", "DOCS", "NDC", "TRANSFER", "COMPLETE", "CANCELLED"] as const;
export const PROPERTY_TYPES = ["PLOT", "HOUSE", "FLAT", "SHOP", "OFFICE", "FILE", "FARMHOUSE", "LAND"] as const;
export const PAYMENT_METHODS = ["CASH", "CHEQUE", "PDC", "IBFT", "RAAST", "JAZZCASH", "EASYPAISA", "PAY_ORDER"] as const;
export const CITIES = ["Lahore", "Karachi", "Islamabad", "Rawalpindi", "Faisalabad", "Multan", "Peshawar", "Gujranwala", "Sialkot", "Quetta", "Hyderabad", "Bahawalpur"] as const;

export const label = (s: string) => s.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
