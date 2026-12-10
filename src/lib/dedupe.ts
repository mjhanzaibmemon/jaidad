import { db } from "./db";

/**
 * Comparable key for a Pakistani / international phone number: the last 10 digits.
 * "0300-1234567", "+92 300 1234567" and "923001234567" all give "3001234567".
 * Returns null when there are too few digits to compare safely.
 */
export function phoneKey(raw: string | null | undefined): string | null {
  const digits = String(raw ?? "").replace(/\D/g, "");
  if (digits.length < 7) return null; // an empty key would match every lead via `contains`
  return digits.slice(-10);
}

/** Existing lead in this agency with the same phone number, newest first. */
export async function findDuplicateLead(agencyId: string, phone: string) {
  const key = phoneKey(phone);
  if (!key) return null;
  return db.lead.findFirst({ where: { agencyId, phone: { contains: key } }, orderBy: { createdAt: "desc" } });
}
