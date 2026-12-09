import { db } from "@/lib/db";
import { getUser, isManager } from "@/lib/auth";
import { audit } from "@/lib/audit";

function csv(rows: Record<string, unknown>[]) {
  if (!rows.length) return "";
  const cols = Object.keys(rows[0]);
  const esc = (v: unknown) => {
    const s = v == null ? "" : v instanceof Date ? v.toISOString() : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n");
}

export async function GET(req: Request) {
  const user = await getUser();
  if (!user || !isManager(user)) return new Response("Forbidden", { status: 403 });
  const type = new URL(req.url).searchParams.get("type");
  let rows: Record<string, unknown>[] = [];
  if (type === "leads") rows = await db.lead.findMany({ where: { agencyId: user.agencyId }, orderBy: { createdAt: "asc" } });
  else if (type === "properties") rows = await db.property.findMany({ where: { agencyId: user.agencyId }, orderBy: { createdAt: "asc" } });
  else if (type === "payments") rows = await db.payment.findMany({ where: { agencyId: user.agencyId }, orderBy: { receivedAt: "asc" } });
  else if (type === "kyc") rows = await db.kycRecord.findMany({ where: { agencyId: user.agencyId }, orderBy: { createdAt: "asc" } });
  else if (type === "str") rows = await db.strLog.findMany({ where: { agencyId: user.agencyId }, orderBy: { createdAt: "asc" } });
  else if (type === "journal") {
    const lines = await db.journalLine.findMany({ where: { entry: { agencyId: user.agencyId } }, include: { entry: true, account: true }, orderBy: { entry: { date: "asc" } } });
    rows = lines.map((l) => ({ date: l.entry.date, memo: l.entry.memo, source: l.entry.source, account_code: l.account.code, account: l.account.name, debit: l.debit, credit: l.credit }));
  } else return new Response("Unknown type", { status: 400 });
  await audit(user, "EXPORT", type, undefined, `${rows.length} rows`);
  return new Response("﻿" + csv(rows), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="jaidad-${type}-${new Date().toISOString().slice(0, 10)}.csv"` },
  });
}
