import { db } from "./db";
import { phoneKey } from "./phone";

export { phoneKey };

/**
 * Existing lead in this agency with the same phone number, newest first.
 * Compares the normalised key exactly (indexed), so "0300-1112233" and "+92 300 1112233" match.
 */
export async function findDuplicateLead(agencyId: string, phone: string) {
  const key = phoneKey(phone);
  if (!key) return null;
  return db.lead.findFirst({ where: { agencyId, phoneKey: key }, orderBy: { createdAt: "desc" } });
}
