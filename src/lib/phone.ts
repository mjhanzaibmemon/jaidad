/**
 * Comparable key for a Pakistani / international phone number: the last 10 digits.
 * "0300-1234567", "+92 300 1234567" and "923001234567" all give "3001234567".
 * Returns null when there are too few digits to compare safely.
 */
export function phoneKey(raw: string | null | undefined): string | null {
  const digits = String(raw ?? "").replace(/\D/g, "");
  if (digits.length < 7) return null; // too short to identify anyone
  return digits.slice(-10);
}
