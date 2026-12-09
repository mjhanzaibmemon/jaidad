/** <input type="date"> value -> Date at local noon (avoids the UTC-midnight off-by-one-day shift). */
export function parseDateInput(v: FormDataEntryValue | null | undefined): Date | null {
  const s = v == null ? "" : String(v).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T12:00:00`);
  return isNaN(d.getTime()) ? null : d;
}

/** Today's date as YYYY-MM-DD in the server's local time zone (for date input defaults). */
export function todayInput() {
  return new Date().toLocaleDateString("en-CA");
}

/** Parse "3 crore", "45 lakh", "4.5cr", "80k", "1,20,00,000" into PKR number. Returns null for blank. */
export function parseAmount(raw: string | null | undefined): number | null {
  if (raw == null) return null;
  const s = String(raw).toLowerCase().replace(/,/g, "").trim();
  if (!s) return null;
  const m = s.match(/^(\d+(?:\.\d+)?)\s*(crores?|cr|karor|lakhs?|lacs?|lac|l|k|hazar|thousand|m|million)?$/);
  if (!m) {
    const n = Number(s);
    return isNaN(n) ? null : n;
  }
  const n = parseFloat(m[1]);
  const u = m[2] ?? "";
  if (/^(crore|crores|cr|karor)$/.test(u)) return n * 1e7;
  if (/^(lakh|lakhs|lac|lacs|l)$/.test(u)) return n * 1e5;
  if (/^(k|hazar|thousand)$/.test(u)) return n * 1e3;
  if (/^(m|million)$/.test(u)) return n * 1e6;
  return n;
}
