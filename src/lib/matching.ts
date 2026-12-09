import type { Prisma } from "@prisma/client";
import { db } from "./db";
import type { SearchFilters } from "./nlsearch";

/** Build a Prisma where clause for properties from search filters. */
export function propertyWhere(agencyId: string, f: SearchFilters, opts: { includeMarket?: boolean; onlyAvailable?: boolean } = {}): Prisma.PropertyWhereInput {
  const and: Prisma.PropertyWhereInput[] = [];
  if (f.category) and.push({ category: f.category });
  if (f.type) and.push({ type: f.type });
  if (f.city) and.push({ city: f.city });
  if (f.area) and.push({ area: { contains: f.area, mode: "insensitive" } });
  if (f.sizeMinMarla != null) and.push({ sizeMarla: { gte: f.sizeMinMarla } });
  if (f.sizeMaxMarla != null) and.push({ sizeMarla: { lte: f.sizeMaxMarla } });
  if (f.priceMin != null) and.push({ price: { gte: f.priceMin } });
  if (f.priceMax != null) and.push({ price: { lte: f.priceMax } });
  if (f.bedrooms) and.push({ bedrooms: { gte: f.bedrooms } });
  if (f.corner) and.push({ corner: true });
  if (f.parkFacing) and.push({ parkFacing: true });
  if (opts.onlyAvailable) and.push({ status: "AVAILABLE" });
  const owner: Prisma.PropertyWhereInput = opts.includeMarket
    ? { OR: [{ agencyId }, { sharedOnMarket: true }] }
    : { agencyId };
  return { AND: [owner, ...and] };
}

/** Properties that fit a lead's requirement (own inventory + marketplace). */
export async function matchesForLead(agencyId: string, lead: {
  purpose: string; propertyType: string | null; city: string | null; area: string | null;
  sizeMin: number | null; sizeMax: number | null; budgetMin: number | null; budgetMax: number | null;
}) {
  if (lead.purpose === "SELL" || lead.purpose === "RENT_OUT") return [];
  const f: SearchFilters = {
    category: lead.purpose === "RENT" ? "RENT" : "SALE",
    type: lead.propertyType ?? undefined,
    city: lead.city ?? undefined,
    area: lead.area ?? undefined,
    sizeMinMarla: lead.sizeMin ?? undefined,
    sizeMaxMarla: lead.sizeMax ?? undefined,
    priceMin: lead.budgetMin ? lead.budgetMin * 0.8 : undefined,
    priceMax: lead.budgetMax ? lead.budgetMax * 1.1 : undefined,
  };
  return db.property.findMany({
    where: propertyWhere(agencyId, f, { includeMarket: true, onlyAvailable: true }),
    include: { agency: { select: { name: true } } },
    orderBy: { updatedAt: "desc" },
    take: 8,
  });
}

/** Release expired holds (inventory lock) - called on reads, no cron needed. */
export async function releaseExpiredHolds(agencyId: string) {
  await db.property.updateMany({
    where: { agencyId, status: "HOLD", holdUntil: { lt: new Date() } },
    data: { status: "AVAILABLE", holdUntil: null, holdById: null },
  });
}

/** Round-robin: next active agent who got a lead longest ago. */
export async function nextAgent(agencyId: string) {
  const agent = await db.user.findFirst({
    where: { agencyId, active: true, role: "AGENT" },
    orderBy: [{ lastLeadAt: { sort: "asc", nulls: "first" } }],
  });
  if (agent) await db.user.update({ where: { id: agent.id }, data: { lastLeadAt: new Date() } });
  return agent;
}
