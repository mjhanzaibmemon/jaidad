import { randomBytes } from "crypto";
import { db } from "@/lib/db";

/** A throwaway agency with one user, so tests never touch real data. */
export async function makeAgency() {
  const tag = randomBytes(4).toString("hex");
  const agency = await db.agency.create({
    data: { name: `Test agency ${tag}`, users: { create: [{ name: "Agent A", email: `a-${tag}@test.local`, passwordHash: "x" }, { name: "Agent B", email: `b-${tag}@test.local`, passwordHash: "x" }] } },
    include: { users: true },
  });
  return { agency, a: agency.users[0], b: agency.users[1] };
}

export async function dropAgency(id: string) {
  await db.agency.delete({ where: { id } }); // cascades to users, leads, properties, deals, installments, payments
}

export const hasDb = Boolean(process.env.DATABASE_URL);
