// Double-entry general ledger. Business events post balanced journal entries; reports are built from lines.
import { db } from "./db";

export type AccountType = "ASSET" | "LIABILITY" | "EQUITY" | "INCOME" | "EXPENSE";

export const DEFAULT_CHART: { code: string; name: string; type: AccountType; sysKey?: string }[] = [
  { code: "1000", name: "Cash in hand", type: "ASSET", sysKey: "CASH" },
  { code: "1010", name: "Bank account", type: "ASSET", sysKey: "BANK" },
  { code: "1020", name: "JazzCash / Easypaisa wallet", type: "ASSET", sysKey: "WALLET" },
  { code: "1100", name: "Commission receivable", type: "ASSET", sysKey: "AR_COMMISSION" },
  { code: "1105", name: "Customer receivable (property buyers)", type: "ASSET", sysKey: "AR_CUSTOMERS" },
  { code: "1110", name: "Rent receivable", type: "ASSET", sysKey: "AR_RENT" },
  { code: "1120", name: "Maintenance receivable", type: "ASSET", sysKey: "AR_MAINT" },
  { code: "1300", name: "Construction work in progress", type: "ASSET", sysKey: "WIP" },
  { code: "1310", name: "Advances to contractors", type: "ASSET", sysKey: "CONTRACTOR_ADVANCE" },
  { code: "2000", name: "Customer advances (installments received)", type: "LIABILITY", sysKey: "CUSTOMER_ADVANCES" },
  { code: "2100", name: "Commission payable (agents / co-brokers)", type: "LIABILITY", sysKey: "COMMISSION_PAYABLE" },
  { code: "2200", name: "Contractor payable", type: "LIABILITY", sysKey: "CONTRACTOR_PAYABLE" },
  { code: "2210", name: "Retention payable", type: "LIABILITY", sysKey: "RETENTION_PAYABLE" },
  { code: "2220", name: "Suppliers payable", type: "LIABILITY", sysKey: "SUPPLIER_PAYABLE" },
  { code: "2300", name: "Tenant security deposits", type: "LIABILITY", sysKey: "TENANT_DEPOSITS" },
  { code: "2310", name: "Rent payable to landlords", type: "LIABILITY", sysKey: "LANDLORD_PAYABLE" },
  { code: "2400", name: "Salaries payable", type: "LIABILITY", sysKey: "SALARIES_PAYABLE" },
  { code: "2500", name: "Withholding tax payable", type: "LIABILITY", sysKey: "WHT_PAYABLE" },
  { code: "3000", name: "Owner's capital", type: "EQUITY", sysKey: "CAPITAL" },
  { code: "3100", name: "Retained earnings", type: "EQUITY", sysKey: "RETAINED" },
  { code: "4000", name: "Commission income", type: "INCOME", sysKey: "COMMISSION_INCOME" },
  { code: "4100", name: "Property sales", type: "INCOME", sysKey: "SALES" },
  { code: "4200", name: "Rental income / management fee", type: "INCOME", sysKey: "RENT_INCOME" },
  { code: "4300", name: "Maintenance charges", type: "INCOME", sysKey: "MAINT_INCOME" },
  { code: "4400", name: "Transfer fee income", type: "INCOME", sysKey: "TRANSFER_FEE_INCOME" },
  { code: "4900", name: "Other income", type: "INCOME", sysKey: "OTHER_INCOME" },
  { code: "5000", name: "Agent commission expense", type: "EXPENSE", sysKey: "COMMISSION_EXPENSE" },
  { code: "5100", name: "Salaries & wages", type: "EXPENSE", sysKey: "SALARIES" },
  { code: "5200", name: "Office rent", type: "EXPENSE" },
  { code: "5210", name: "Utilities (bijli, gas, internet)", type: "EXPENSE" },
  { code: "5300", name: "Marketing (Zameen, Facebook ads)", type: "EXPENSE", sysKey: "MARKETING" },
  { code: "5310", name: "WhatsApp & software", type: "EXPENSE" },
  { code: "5400", name: "Fuel & travel", type: "EXPENSE" },
  { code: "5500", name: "Entertainment / tea", type: "EXPENSE" },
  { code: "5600", name: "Society maintenance & repairs", type: "EXPENSE" },
  { code: "5900", name: "Miscellaneous", type: "EXPENSE", sysKey: "MISC" },
];

export async function ensureChart(agencyId: string) {
  const count = await db.account.count({ where: { agencyId } });
  if (count > 0) return;
  await db.account.createMany({ data: DEFAULT_CHART.map((a) => ({ ...a, agencyId })) });
}

const cache = new Map<string, string>();
export async function acct(agencyId: string, sysKey: string) {
  const k = `${agencyId}:${sysKey}`;
  const hit = cache.get(k);
  if (hit) return hit;
  await ensureChart(agencyId);
  let a = await db.account.findFirst({ where: { agencyId, sysKey } });
  if (!a) {
    const def = DEFAULT_CHART.find((d) => d.sysKey === sysKey);
    if (!def) throw new Error(`Unknown system account ${sysKey}`);
    a = await db.account.create({ data: { ...def, agencyId, code: def.code + "-" + Math.floor(Math.random() * 90 + 10) } });
  }
  cache.set(k, a.id);
  return a.id;
}

/** Payment method -> cash / bank / wallet account */
export const methodKey = (method: string) => (method === "CASH" ? "CASH" : method === "JAZZCASH" || method === "EASYPAISA" ? "WALLET" : "BANK");

type Line = { sysKey?: string; accountId?: string; debit?: number; credit?: number; note?: string };

/**
 * Post a balanced journal entry. Idempotent per (source, sourceId): re-posting the same event is ignored.
 */
export async function post(agencyId: string, e: { date?: Date; memo: string; source: string; sourceId?: string | null; projectId?: string | null; createdBy?: string | null; lines: Line[] }) {
  const lines = await Promise.all(
    e.lines
      .filter((l) => (l.debit ?? 0) > 0.004 || (l.credit ?? 0) > 0.004)
      .map(async (l) => ({ accountId: l.accountId ?? (await acct(agencyId, l.sysKey!)), debit: round(l.debit ?? 0), credit: round(l.credit ?? 0), note: l.note ?? null })),
  );
  const dr = lines.reduce((s, l) => s + l.debit, 0);
  const cr = lines.reduce((s, l) => s + l.credit, 0);
  if (lines.length < 2 || Math.abs(dr - cr) > 0.5) throw new Error(`Unbalanced entry (${dr} vs ${cr}): ${e.memo}`);
  if (e.sourceId) {
    const exists = await db.journalEntry.findUnique({ where: { agencyId_source_sourceId: { agencyId, source: e.source, sourceId: e.sourceId } } });
    if (exists) return exists;
  }
  return db.journalEntry.create({
    data: { agencyId, date: e.date ?? new Date(), memo: e.memo, source: e.source, sourceId: e.sourceId ?? null, projectId: e.projectId ?? null, createdBy: e.createdBy ?? null, lines: { create: lines } },
  });
}

/** Remove an automatic entry (e.g. a payment was reversed). */
export async function unpost(agencyId: string, source: string, sourceId: string) {
  await db.journalEntry.deleteMany({ where: { agencyId, source, sourceId } });
}

const round = (n: number) => Math.round(n * 100) / 100;

/** Net balance per account for a period. Natural sign: assets/expenses = Dr - Cr; others = Cr - Dr. */
export async function balances(agencyId: string, opts: { from?: Date; to?: Date; projectId?: string } = {}) {
  await ensureChart(agencyId);
  const accounts = await db.account.findMany({ where: { agencyId }, orderBy: { code: "asc" } });
  const sums = await db.journalLine.groupBy({
    by: ["accountId"],
    where: { entry: { agencyId, ...(opts.from || opts.to ? { date: { ...(opts.from ? { gte: opts.from } : {}), ...(opts.to ? { lt: opts.to } : {}) } } : {}), ...(opts.projectId ? { projectId: opts.projectId } : {}) } },
    _sum: { debit: true, credit: true },
  });
  const by = new Map(sums.map((s) => [s.accountId, s._sum]));
  return accounts.map((a) => {
    const s = by.get(a.id);
    const dr = s?.debit ?? 0, cr = s?.credit ?? 0;
    const natural = a.type === "ASSET" || a.type === "EXPENSE" ? dr - cr : cr - dr;
    return { ...a, debit: dr, credit: cr, balance: round(natural) };
  });
}

// ---------------- event postings used by other modules ----------------

/** Developer / society: installment money received is a customer advance until transfer. Agencies skip (client money). */
export async function postPaymentReceived(paymentId: string) {
  const p = await db.payment.findUnique({ where: { id: paymentId }, include: { deal: { include: { agency: true } } } });
  if (!p) return;
  const t = p.deal.agency.type;
  if (t !== "DEVELOPER" && t !== "SOCIETY") return;
  if (p.chequeStatus && p.chequeStatus !== "CLEARED") return;
  await post(p.agencyId, {
    date: p.receivedAt, memo: `Installment received — ${p.deal.buyerName} (${p.deal.title})`, source: "PAYMENT", sourceId: p.id,
    lines: [{ sysKey: methodKey(p.method), debit: p.amount }, { sysKey: "CUSTOMER_ADVANCES", credit: p.amount }],
  });
}

/** Deal completed: agencies earn commission; developers recognise the sale. */
export async function postDealCompleted(dealId: string, createdBy?: string) {
  const d = await db.deal.findUnique({ where: { id: dealId }, include: { agency: true, payments: true } });
  if (!d) return;
  const commission = d.kind === "RENT" ? d.price * d.commissionPct : (d.price * d.commissionPct) / 100;
  const coBroker = (commission * d.coBrokerSplit) / 100;
  const agentShare = ((commission - coBroker) * d.commissionSplitAgent) / 100;
  if (d.agency.type === "DEVELOPER" || d.agency.type === "SOCIETY") {
    const received = d.payments.filter((p) => !p.chequeStatus || p.chequeStatus === "CLEARED").reduce((s, p) => s + p.amount, 0);
    await post(d.agencyId, {
      memo: `Sale recognised on transfer — ${d.title}`, source: "SALE", sourceId: d.id, createdBy,
      lines: [{ sysKey: "CUSTOMER_ADVANCES", debit: received }, { sysKey: "AR_CUSTOMERS", debit: Math.max(0, d.price - received), note: "balance receivable" }, { sysKey: "SALES", credit: d.price }],
    }).catch(() => undefined);
    if (agentShare + coBroker > 0) {
      await post(d.agencyId, { memo: `Dealer/agent commission — ${d.title}`, source: "COMMISSION", sourceId: d.id, createdBy, lines: [{ sysKey: "COMMISSION_EXPENSE", debit: agentShare + coBroker }, { sysKey: "COMMISSION_PAYABLE", credit: agentShare + coBroker }] });
    }
    return;
  }
  if (commission <= 0) return;
  await post(d.agencyId, {
    memo: `Commission earned — ${d.title}`, source: "COMMISSION", sourceId: d.id, createdBy,
    lines: [
      { sysKey: "AR_COMMISSION", debit: commission },
      { sysKey: "COMMISSION_INCOME", credit: commission },
      { sysKey: "COMMISSION_EXPENSE", debit: agentShare + coBroker, note: "agent + co-broker share" },
      { sysKey: "COMMISSION_PAYABLE", credit: agentShare + coBroker },
    ],
  });
}
