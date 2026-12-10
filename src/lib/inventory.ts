import { db } from "./db";

export const MAX_HOLD_HOURS = 168;

/**
 * Put a unit on hold for one agent. Race-safe: the check and the write are a single
 * conditional UPDATE, so when two agents click "Hold" at the same moment exactly one
 * row is updated and the other gets `false`. An expired hold counts as available.
 */
export async function tryHold(agencyId: string, propertyId: string, userId: string, hours: number, now = new Date()) {
  const h = Math.min(MAX_HOLD_HOURS, Math.max(1, Math.floor(hours) || 1));
  const res = await db.property.updateMany({
    where: {
      id: propertyId,
      agencyId,
      OR: [{ status: "AVAILABLE" }, { status: "HOLD", holdUntil: { lt: now } }],
    },
    data: { status: "HOLD", holdUntil: new Date(now.getTime() + h * 3600_000), holdById: userId },
  });
  return res.count === 1;
}
