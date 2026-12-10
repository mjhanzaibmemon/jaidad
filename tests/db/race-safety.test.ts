import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { tryHold } from "@/lib/inventory";
import { findDuplicateLead } from "@/lib/dedupe";
import { allocate } from "@/lib/payments";
import { dropAgency, hasDb, makeAgency } from "./helpers";

describe.skipIf(!hasDb)("race safety (PostgreSQL)", () => {
  let ctx: Awaited<ReturnType<typeof makeAgency>>;
  beforeAll(async () => { ctx = await makeAgency(); });
  afterAll(async () => { if (ctx) await dropAgency(ctx.agency.id); await db.$disconnect(); });

  const unit = () =>
    db.property.create({ data: { agencyId: ctx.agency.id, title: "10 marla plot", city: "Lahore", area: "DHA Phase 6", size: 10, sizeMarla: 10, price: 29_500_000 } });

  describe("inventory hold", () => {
    it("lets exactly one of two simultaneous holds win", async () => {
      const p = await unit();
      const results = await Promise.all([tryHold(ctx.agency.id, p.id, ctx.a.id, 24), tryHold(ctx.agency.id, p.id, ctx.b.id, 24)]);
      expect(results.filter(Boolean)).toHaveLength(1);
      const after = await db.property.findUniqueOrThrow({ where: { id: p.id } });
      expect(after.status).toBe("HOLD");
      expect([ctx.a.id, ctx.b.id]).toContain(after.holdById);
    });

    it("refuses a unit that is still held by someone else", async () => {
      const p = await unit();
      expect(await tryHold(ctx.agency.id, p.id, ctx.a.id, 24)).toBe(true);
      expect(await tryHold(ctx.agency.id, p.id, ctx.b.id, 24)).toBe(false);
    });

    it("allows taking over a hold that has expired", async () => {
      const p = await unit();
      const past = new Date(Date.now() - 48 * 3600_000);
      expect(await tryHold(ctx.agency.id, p.id, ctx.a.id, 1, past)).toBe(true); // expired an hour after `past`
      expect(await tryHold(ctx.agency.id, p.id, ctx.b.id, 24)).toBe(true);
      expect((await db.property.findUniqueOrThrow({ where: { id: p.id } })).holdById).toBe(ctx.b.id);
    });

    it("never holds a sold unit or another agency's unit", async () => {
      const p = await unit();
      await db.property.update({ where: { id: p.id }, data: { status: "SOLD" } });
      expect(await tryHold(ctx.agency.id, p.id, ctx.a.id, 24)).toBe(false);
      const other = await makeAgency();
      try {
        const q = await unit();
        expect(await tryHold(other.agency.id, q.id, other.a.id, 24)).toBe(false);
      } finally {
        await dropAgency(other.agency.id);
      }
    });
  });

  describe("duplicate leads", () => {
    it("matches the same number written differently, only within the agency", async () => {
      await db.lead.create({ data: { agencyId: ctx.agency.id, name: "Ahmed", phone: "0300-1112233" } });
      expect((await findDuplicateLead(ctx.agency.id, "+92 300 1112233"))?.name).toBe("Ahmed");
      expect(await findDuplicateLead(ctx.agency.id, "0300 9998877")).toBeNull();
      const other = await makeAgency();
      try {
        expect(await findDuplicateLead(other.agency.id, "03001112233")).toBeNull();
      } finally {
        await dropAgency(other.agency.id);
      }
    });

    it("does not treat a junk number as a duplicate of everyone", async () => {
      expect(await findDuplicateLead(ctx.agency.id, "abc")).toBeNull();
    });
  });

  describe("payment allocation", () => {
    async function dealWithInstallments(amounts: number[]) {
      const deal = await db.deal.create({ data: { agencyId: ctx.agency.id, title: "Test deal", buyerName: "Buyer", price: amounts.reduce((s, a) => s + a, 0) } });
      for (const [i, amount] of amounts.entries()) {
        await db.installment.create({ data: { agencyId: ctx.agency.id, dealId: deal.id, label: `#${i + 1}`, dueDate: new Date(2026, i, 1), amount } });
      }
      return deal;
    }

    it("fills the oldest installment first and returns any overpayment", async () => {
      const deal = await dealWithInstallments([100_000, 100_000]);
      expect(await allocate(deal.id, 250_000)).toBe(50_000);
      const ins = await db.installment.findMany({ where: { dealId: deal.id }, orderBy: { dueDate: "asc" } });
      expect(ins.map((i) => [i.paid, i.status])).toEqual([[100_000, "PAID"], [100_000, "PAID"]]);
    });

    it("does not double-apply two payments recorded at the same moment", async () => {
      const deal = await dealWithInstallments([100_000, 100_000]);
      await Promise.all([allocate(deal.id, 100_000), allocate(deal.id, 100_000)]);
      const ins = await db.installment.findMany({ where: { dealId: deal.id }, orderBy: { dueDate: "asc" } });
      // without the row lock both payments read installment #1 as unpaid: #1 = 100k, #2 = 0
      expect(ins.map((i) => i.paid)).toEqual([100_000, 100_000]);
    });
  });
});
