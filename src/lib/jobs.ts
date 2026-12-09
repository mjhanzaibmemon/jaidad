// Daily background jobs for every agency. Called by /api/cron/daily (Vercel Cron, Windows Task Scheduler,
// cron + curl, etc.). Each step is independent; a failure in one agency does not stop the others.
import { db } from "./db";
import { appUrl } from "./payments";
import { sendInstallmentReminders } from "./reminders";

type Step = (agencyId: string) => Promise<string | void>;
const steps: { name: string; run: Step }[] = [];

/** Modules register their daily work here (rent invoices, maintenance bills, payroll reminders…). */
export function registerDailyJob(name: string, run: Step) {
  if (!steps.some((s) => s.name === name)) steps.push({ name, run });
}

registerDailyJob("release-expired-holds", async (agencyId) => {
  const r = await db.property.updateMany({ where: { agencyId, status: "HOLD", holdUntil: { lt: new Date() } }, data: { status: "AVAILABLE", holdUntil: null, holdById: null } });
  return r.count ? `${r.count} holds released` : undefined;
});

registerDailyJob("installment-reminders", async (agencyId) => {
  const agency = await db.agency.findUnique({ where: { id: agencyId } });
  if (!agency?.waTemplateReminder) return;
  const r = await sendInstallmentReminders(agency, appUrl());
  return `${r.sent} reminders, ${r.failed} failed`;
});

export async function runDailyJobs() {
  // modules that register jobs must be imported before running
  await import("./jobs-modules");
  const agencies = await db.agency.findMany({ select: { id: true, name: true } });
  const report: Record<string, string[]> = {};
  for (const a of agencies) {
    for (const s of steps) {
      try {
        const out = await s.run(a.id);
        if (out) (report[a.name] ??= []).push(`${s.name}: ${out}`);
      } catch (e) {
        (report[a.name] ??= []).push(`${s.name}: ERROR ${e instanceof Error ? e.message : e}`);
      }
    }
  }
  return report;
}
