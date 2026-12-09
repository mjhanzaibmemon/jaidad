import { randomBytes } from "crypto";
import { db } from "./db";

/** Apply an amount to a deal's installments: preferred one first, then oldest due. */
export async function allocate(dealId: string, amount: number, preferredId?: string | null) {
  let left = amount;
  const insts = await db.installment.findMany({ where: { dealId }, orderBy: { dueDate: "asc" } });
  const ordered = preferredId ? [...insts.filter((i) => i.id === preferredId), ...insts.filter((i) => i.id !== preferredId)] : insts;
  for (const i of ordered) {
    if (left <= 0) break;
    const due = i.amount - i.paid;
    if (due <= 0) continue;
    const pay = Math.min(due, left);
    left -= pay;
    const paid = i.paid + pay;
    await db.installment.update({ where: { id: i.id }, data: { paid, status: paid >= i.amount - 0.5 ? "PAID" : "PARTIAL" } });
  }
  return left; // unallocated (overpayment)
}

export const newPortalToken = () => randomBytes(24).toString("base64url");

/** Public base URL for links sent to buyers. Set APP_URL in production. */
export function appUrl(fallbackHost?: string | null) {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  return fallbackHost ? `http://${fallbackHost}` : "http://localhost:3000";
}

export const PROOF_METHODS = ["RAAST", "IBFT", "JAZZCASH", "EASYPAISA", "CHEQUE", "CASH_DEPOSIT"] as const;
