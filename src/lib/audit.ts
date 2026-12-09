import { db } from "./db";
import type { SessionUser } from "./auth";

export async function audit(user: SessionUser, action: string, entity: string, entityId?: string, detail?: string) {
  try {
    await db.auditLog.create({
      data: { agencyId: user.agencyId, userId: user.id, userName: user.name, action, entity, entityId, detail },
    });
  } catch (e) {
    console.warn("[audit] failed", e);
  }
}
