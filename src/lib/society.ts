import { createHash } from "crypto";
import { db } from "./db";
import { post } from "./ledger";
import { registerDailyJob } from "./jobs";

// ---------------- Balloting: auditable, reproducible random allocation ----------------

function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Same seed + same participant/plot lists => same result. Anyone can re-run it to verify. */
export function seededShuffle<T>(items: T[], seedHex: string) {
  const rnd = mulberry32(parseInt(seedHex.slice(0, 8), 16));
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export async function ballotPools(agencyId: string, projectId: string, sizeMarla: number) {
  const near = { gte: sizeMarla * 0.97, lte: sizeMarla * 1.03 };
  const [files, plots] = await Promise.all([
    db.property.findMany({
      where: { agencyId, projectId, type: "FILE", sizeMarla: near, status: { in: ["SOLD", "HOLD"] }, NOT: { fileStatus: "BALLOTED" } },
      include: { deals: { where: { stage: { not: "CANCELLED" } }, orderBy: { createdAt: "desc" }, take: 1 } },
      orderBy: { createdAt: "asc" },
    }),
    db.property.findMany({ where: { agencyId, projectId, type: "PLOT", sizeMarla: near, status: "AVAILABLE" }, orderBy: [{ block: "asc" }, { plotNo: "asc" }] }),
  ]);
  return { files, plots };
}

export async function runBallot(ballotId: string, runBy: string) {
  const b = await db.ballot.findUnique({ where: { id: ballotId } });
  if (!b || b.status === "DONE") throw new Error("Ballot already done");
  const { files, plots } = await ballotPools(b.agencyId, b.projectId, b.sizeMarla);
  if (!files.length || !plots.length) throw new Error("Files ya plots maujood nahi");
  const seed = createHash("sha256").update(`${b.id}|${Date.now()}|${files.map((f) => f.id).join(",")}|${plots.map((p) => p.id).join(",")}`).digest("hex");
  const shuffledFiles = seededShuffle(files, seed);
  const shuffledPlots = seededShuffle(plots, seed.slice(8));
  const n = Math.min(shuffledFiles.length, shuffledPlots.length);
  await db.$transaction(async (tx) => {
    for (let i = 0; i < n; i++) {
      const f = shuffledFiles[i], p = shuffledPlots[i];
      const member = f.deals[0]?.buyerName ?? f.ownerName ?? "Member";
      await tx.ballotResult.create({ data: { ballotId: b.id, fileId: f.id, plotId: p.id, memberName: member, position: i + 1 } });
      await tx.property.update({ where: { id: f.id }, data: { fileStatus: "BALLOTED", plotNo: p.plotNo, block: p.block } });
      await tx.property.update({ where: { id: p.id }, data: { status: "SOLD", ownerName: member, description: `${p.description ?? ""}\nBalloted (${b.name}) against file ${f.title}`.trim() } });
    }
    await tx.ballot.update({ where: { id: b.id }, data: { status: "DONE", seed, runAt: new Date(), runBy } });
  });
  return { allocated: n, waiting: shuffledFiles.length - n };
}

// ---------------- Transfers & NDC ----------------

/** Outstanding dues that block an NDC: unpaid maintenance + overdue installments on this unit. */
export async function duesForProperty(propertyId: string) {
  const today = new Date();
  const [bills, insts] = await Promise.all([
    db.maintenanceBill.findMany({ where: { propertyId } }),
    db.installment.findMany({ where: { deal: { propertyId, stage: { not: "CANCELLED" } }, dueDate: { lt: today } } }),
  ]);
  const maintenance = bills.reduce((s, b) => s + Math.max(0, b.amount - b.paid), 0);
  const installments = insts.reduce((s, i) => s + Math.max(0, i.amount - i.paid), 0);
  return { maintenance, installments, total: maintenance + installments };
}

// ---------------- Maintenance billing ----------------

export const periodOf = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

export async function generateMaintenanceBills(agencyId: string, period = periodOf()) {
  const projects = await db.project.findMany({ where: { agencyId, maintenancePerMarla: { gt: 0 } } });
  const [y, m] = period.split("-").map(Number);
  let created = 0;
  for (const pr of projects) {
    const units = await db.property.findMany({ where: { agencyId, projectId: pr.id, status: { in: ["SOLD", "RENTED"] }, type: { in: ["PLOT", "HOUSE", "FLAT", "SHOP", "OFFICE"] } } });
    for (const u of units) {
      const amount = Math.round(pr.maintenancePerMarla * u.sizeMarla);
      if (amount <= 0) continue;
      const exists = await db.maintenanceBill.findUnique({ where: { propertyId_period: { propertyId: u.id, period } } });
      if (exists) continue;
      const bill = await db.maintenanceBill.create({ data: { agencyId, propertyId: u.id, period, amount, dueDate: new Date(y, m - 1, 10, 12) } });
      await post(agencyId, { date: new Date(y, m - 1, 1, 12), memo: `Maintenance ${period} — ${u.title}`, source: "MAINT_BILL", sourceId: bill.id, projectId: pr.id, lines: [{ sysKey: "AR_MAINT", debit: amount }, { sysKey: "MAINT_INCOME", credit: amount }] });
      created++;
    }
  }
  return created;
}

registerDailyJob("maintenance-bills", async (agencyId) => {
  const n = await generateMaintenanceBills(agencyId);
  return n ? `${n} maintenance bills` : undefined;
});
