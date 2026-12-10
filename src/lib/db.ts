import { PrismaClient } from "@prisma/client";
import { phoneKey } from "./phone";

function withKey<T extends { phone?: unknown; phoneKey?: unknown }>(data: T): T {
  if (typeof data.phone === "string") return { ...data, phoneKey: phoneKey(data.phone) };
  return data;
}

// Every write that sets Lead.phone also sets Lead.phoneKey (last 10 digits), so duplicate
// detection can compare keys exactly no matter how the number was typed.
function createClient() {
  return new PrismaClient().$extends({
    query: {
      lead: {
        create: ({ args, query }) => query({ ...args, data: withKey(args.data) }),
        update: ({ args, query }) => query({ ...args, data: withKey(args.data) }),
        upsert: ({ args, query }) => query({ ...args, create: withKey(args.create), update: withKey(args.update) }),
        createMany: ({ args, query }) =>
          query({ ...args, data: Array.isArray(args.data) ? args.data.map(withKey) : withKey(args.data) }),
      },
    },
  });
}

type Db = ReturnType<typeof createClient>;
const globalForPrisma = globalThis as unknown as { prisma?: Db };

export const db: Db = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
