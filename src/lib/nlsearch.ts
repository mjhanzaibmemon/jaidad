// Rule-based natural-language property query parser for English + Roman Urdu.
// e.g. "DHA phase 6 mein 10 marla plot 3 crore se kam", "bahria town 5 marla ghar kiraye pe 80 hazar tak"
// Works offline; AI (lib/ai.ts) is used on top when an API key is configured.

export type SearchFilters = {
  category?: "SALE" | "RENT";
  type?: string;
  city?: string;
  area?: string;
  sizeMinMarla?: number;
  sizeMaxMarla?: number;
  priceMin?: number;
  priceMax?: number;
  bedrooms?: number;
  corner?: boolean;
  parkFacing?: boolean;
  keywords?: string[];
};

const CITY_WORDS: Record<string, string> = {
  lahore: "Lahore", lhr: "Lahore", karachi: "Karachi", khi: "Karachi", islamabad: "Islamabad", isb: "Islamabad",
  rawalpindi: "Rawalpindi", pindi: "Rawalpindi", faisalabad: "Faisalabad", multan: "Multan", peshawar: "Peshawar",
  gujranwala: "Gujranwala", sialkot: "Sialkot", quetta: "Quetta", hyderabad: "Hyderabad", bahawalpur: "Bahawalpur",
};

const TYPE_WORDS: [RegExp, string][] = [
  [/\b(plot|plots|zameen|zamin)\b/, "PLOT"],
  [/\b(house|houses|ghar|makan|makaan|home|villa|kothi)\b/, "HOUSE"],
  [/\b(flat|flats|apartment|apartments|apartmnt)\b/, "FLAT"],
  [/\b(shop|shops|dukan|dukaan)\b/, "SHOP"],
  [/\b(office|offices|daftar)\b/, "OFFICE"],
  [/\b(file|files)\b/, "FILE"],
  [/\b(farm ?house|farmhouse)\b/, "FARMHOUSE"],
  [/\b(land|agri|agricultural|acre|acres|kanal land)\b/, "LAND"],
];

const MULT: Record<string, number> = {
  crore: 1e7, crores: 1e7, cr: 1e7, karor: 1e7, karod: 1e7, caror: 1e7,
  lakh: 1e5, lakhs: 1e5, lac: 1e5, lacs: 1e5, lak: 1e5, l: 1e5,
  hazar: 1e3, hazaar: 1e3, thousand: 1e3, k: 1e3,
  million: 1e6, m: 1e6, mn: 1e6, arab: 1e9,
};

const MAX_WORDS = /(se kam|say kam|tak|under|below|less than|max|maximum|upto|up to|within|andar|<)/;
const MIN_WORDS = /(se zyada|say zyada|se ziada|above|over|more than|min|minimum|at least|plus|\+|>)/;

function amountsIn(text: string) {
  const out: { value: number; index: number; end: number }[] = [];
  // bare "m" is NOT money here: in Pakistan "5m" means 5 marla
  const re = /(\d+(?:\.\d+)?)\s*(crores?|cr|karor|karod|caror|lakhs?|lacs?|lac|lak|hazaa?r|thousand|million|mn|arab|k)\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const unit = m[2];
    out.push({ value: parseFloat(m[1]) * (MULT[unit] ?? 1), index: m.index, end: m.index + m[0].length });
  }
  return out;
}

export function parseQuery(raw: string, knownAreas: string[] = []): SearchFilters {
  const text = " " + raw.toLowerCase().replace(/[,]/g, " ").replace(/\s+/g, " ") + " ";
  const f: SearchFilters = {};

  if (/\b(rent|rental|kiraya|kiraye|kiraa?ye|kraya|for rent|on rent|lease)\b/.test(text)) f.category = "RENT";
  else if (/\b(sale|buy|khareed|khareedna|bechna|for sale)\b/.test(text)) f.category = "SALE";

  for (const [re, t] of TYPE_WORDS) if (re.test(text)) { f.type = t; break; }

  for (const [w, c] of Object.entries(CITY_WORDS)) if (new RegExp(`\\b${w}\\b`).test(text)) { f.city = c; break; }

  // Known areas from the agency's inventory win (longest match first)
  const sorted = [...knownAreas].sort((a, b) => b.length - a.length);
  for (const a of sorted) {
    const norm = a.toLowerCase().replace(/\s+/g, " ");
    if (norm && text.includes(" " + norm.replace(/[()]/g, "")) ) { f.area = a; break; }
  }
  if (!f.area) {
    const phase = text.match(/\b(dha|bahria(?: town)?|bahria enclave|gulberg|johar town|model town|wapda town|lake city|valencia|eden|askari \d+|dha city|park view|smart city|gulshan|clifton|pechs|e-?\d{1,2}|f-?\d{1,2}|g-?\d{1,2}|i-?\d{1,2})(?:\s*(?:phase|ph|sector|block)\s*([0-9a-z]+))?/);
    if (phase) {
      const base = phase[1].replace(/\b\w/g, (c) => c.toUpperCase()).replace(/^Dha\b/, "DHA");
      f.area = phase[2] ? `${base} Phase ${phase[2].toUpperCase()}` : base;
      if (/^(Bahria|Bahria Town)$/.test(base)) f.area = "Bahria Town";
    }
  }

  // Size: "10 marla", "1 kanal", "5m", "2 kanal", "1000 sq ft", "120 yards"
  const sizeRe = /(\d+(?:\.\d+)?)\s*(marla|marlay|marle|kanal|kanals|sq ?ft|sqft|square feet|sq ?yd|yards?|gaz)\b|(\d+(?:\.\d+)?)m\b(?!\s*(?:illion))/g;
  const sizes: { marla: number; index: number }[] = [];
  let sm: RegExpExecArray | null;
  while ((sm = sizeRe.exec(text))) {
    const n = parseFloat(sm[1] ?? sm[3]);
    const unit = sm[2] ?? "marla";
    let marla = n;
    if (unit.startsWith("kanal")) marla = n * 20;
    else if (unit.startsWith("sq") && unit.includes("f") || unit === "square feet") marla = n / 225;
    else if (unit.startsWith("sq") || unit.startsWith("yard") || unit === "gaz") marla = (n * 9) / 225;
    sizes.push({ marla, index: sm.index });
  }
  if (sizes.length === 1) {
    const s = sizes[0].marla;
    f.sizeMinMarla = s * 0.95;
    f.sizeMaxMarla = s * 1.05;
    const after = text.slice(sizes[0].index, sizes[0].index + 40);
    if (/(se zyada|above|plus|\+|or more)/.test(after)) { f.sizeMaxMarla = undefined; }
  } else if (sizes.length >= 2) {
    f.sizeMinMarla = Math.min(sizes[0].marla, sizes[1].marla);
    f.sizeMaxMarla = Math.max(sizes[0].marla, sizes[1].marla);
  }

  // Price
  const amounts = amountsIn(text);
  if (amounts.length >= 2 && /(\bse\b|\bsay\b|to|-|between|darmiyan)/.test(text.slice(amounts[0].end, amounts[1].index + 1))) {
    f.priceMin = Math.min(amounts[0].value, amounts[1].value);
    f.priceMax = Math.max(amounts[0].value, amounts[1].value);
  } else if (amounts.length >= 1) {
    const a = amounts[0];
    const before = text.slice(Math.max(0, a.index - 14), a.index);
    const after = text.slice(a.end, a.end + 14);
    if (MIN_WORDS.test(after) || MIN_WORDS.test(before)) f.priceMin = a.value;
    else if (MAX_WORDS.test(after) || MAX_WORDS.test(before)) f.priceMax = a.value;
    else { f.priceMin = a.value * 0.85; f.priceMax = a.value * 1.15; }
  }

  const bed = text.match(/(\d)\s*(bed|beds|bedroom|bedrooms|kamre|kamray|room)/);
  if (bed) f.bedrooms = parseInt(bed[1]);
  if (/\bcorner\b/.test(text)) f.corner = true;
  if (/\bpark ?(facing|face)\b/.test(text)) f.parkFacing = true;

  return f;
}

export function describeFilters(f: SearchFilters) {
  const parts: string[] = [];
  if (f.category) parts.push(f.category === "RENT" ? "For rent" : "For sale");
  if (f.type) parts.push(f.type.toLowerCase());
  if (f.area) parts.push(f.area);
  if (f.city) parts.push(f.city);
  if (f.sizeMinMarla || f.sizeMaxMarla) parts.push(`${f.sizeMinMarla ? Math.round(f.sizeMinMarla * 10) / 10 : 0}–${f.sizeMaxMarla ? Math.round(f.sizeMaxMarla * 10) / 10 : "∞"} marla`);
  if (f.priceMin || f.priceMax) parts.push(`PKR ${f.priceMin ? (f.priceMin / 1e5).toFixed(0) + "L" : "0"}–${f.priceMax ? (f.priceMax / 1e5).toFixed(0) + "L" : "∞"}`);
  if (f.bedrooms) parts.push(`${f.bedrooms} bed`);
  if (f.corner) parts.push("corner");
  if (f.parkFacing) parts.push("park facing");
  return parts.join(" · ");
}
