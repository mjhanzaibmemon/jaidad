import { randomBytes } from "crypto";

/** Short unguessable id for stored files and records created outside Prisma defaults. */
export const createId = () => "d" + Date.now().toString(36) + randomBytes(9).toString("hex");
