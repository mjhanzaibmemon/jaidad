import { db } from "@/lib/db";
import { isManager, requireUser } from "@/lib/auth";
import { createKyc, logStr, markReported, reviewKyc } from "@/app/actions/compliance";
import { dateLabel, rs } from "@/lib/format";
import { Alert, Field, PageHeader, Select, Stat } from "@/components/ui";
import { Submit } from "@/components/client";

const RISK: Record<string, string> = { LOW: "bg-emerald-100 text-emerald-700", MEDIUM: "bg-amber-100 text-amber-800", HIGH: "bg-rose-600 text-white" };

export default async function Compliance({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const mgr = isManager(user);
  const [kyc, logs, deals, agency] = await Promise.all([
    db.kycRecord.findMany({ where: { agencyId: user.agencyId }, orderBy: { createdAt: "desc" }, take: 200 }),
    db.strLog.findMany({ where: { agencyId: user.agencyId }, orderBy: { createdAt: "desc" }, take: 100 }),
    db.deal.findMany({ where: { agencyId: user.agencyId, stage: { not: "CANCELLED" } }, select: { id: true, title: true, buyerName: true }, orderBy: { createdAt: "desc" }, take: 300 }),
    db.agency.findUnique({ where: { id: user.agencyId }, select: { dnfbpNumber: true } }),
  ]);
  const dealsWithoutKyc = deals.filter((d) => !kyc.some((k) => k.dealId === d.id)).length;

  return (
    <div className="space-y-4">
      <PageHeader title="Compliance (FBR DNFBP / AML)" subtitle={`Har buyer/seller ka CDD record, risk rating, STR/CTR log. DNFBP #: ${agency?.dnfbpNumber ?? "⚠ Settings mein daalein"}`}
        actions={mgr ? <><a href="/api/export?type=kyc" className="btn-ghost">⬇ KYC CSV</a><a href="/api/export?type=str" className="btn-ghost">⬇ STR/CTR CSV</a></> : undefined} />
      {sp.err && <Alert tone="error">{sp.err}</Alert>}
      {sp.created && <Alert tone={sp.created === "HIGH" ? "error" : "ok"}>KYC save ho gaya — risk: <b>{sp.created}</b>{sp.created === "HIGH" ? ". Enhanced due diligence karein aur zaroorat ho to STR log karein." : ""}</Alert>}
      <Alert tone="warn">Ye tool record rakhne mein madad karta hai; asal STR/CTR FMU ke goAML portal par file hoti hai. Cash threshold aur rules FBR/FMU ki latest guidelines se confirm karein.</Alert>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat title="KYC records" value={kyc.length} />
        <Stat title="High risk" value={kyc.filter((k) => k.riskLevel === "HIGH").length} tone="bad" />
        <Stat title="Pending review" value={kyc.filter((k) => k.status === "PENDING").length} tone="warn" />
        <Stat title="Deals bina KYC" value={dealsWithoutKyc} tone={dealsWithoutKyc ? "warn" : "good"} />
      </div>

      <form action={createKyc} className="card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <h2 className="font-semibold sm:col-span-2 lg:col-span-4">+ Customer due diligence (CDD)</h2>
        <Field label="Deal"><Select name="dealId" options={[["", "—"], ...deals.map((d) => [d.id, `${d.buyerName} · ${d.title}`] as [string, string])]} /></Field>
        <Field label="Party naam *"><input name="partyName" required className="input" /></Field>
        <Field label="Role"><Select name="role" options={[["BUYER", "Buyer"], ["SELLER", "Seller"]]} /></Field>
        <Field label="CNIC / NICOP / passport"><input name="cnic" className="input" /></Field>
        <Field label="Nationality"><input name="nationality" defaultValue="Pakistani" className="input" /></Field>
        <Field label="Occupation / business"><input name="occupation" className="input" /></Field>
        <Field label="Source of funds"><input name="sourceOfFunds" className="input" placeholder="Salary, business, sale of property, remittance (RDA)…" /></Field>
        <Field label="Cash amount in this deal"><input name="cashAmount" className="input" placeholder="0" /></Field>
        <div className="flex flex-wrap gap-4 text-sm sm:col-span-2 lg:col-span-4">
          <label className="flex items-center gap-1.5"><input type="checkbox" name="pep" /> Politically exposed person (PEP)</label>
          <label className="flex items-center gap-1.5"><input type="checkbox" name="highRiskCountry" /> High-risk country se taaluq</label>
          <label className="flex items-center gap-1.5"><input type="checkbox" name="thirdPartyPayer" /> Payment kisi aur ke account se</label>
        </div>
        <Field label="Notes" className="sm:col-span-2 lg:col-span-4"><input name="notes" className="input" /></Field>
        <Submit className="btn-primary sm:col-span-2 lg:col-span-4">Save & risk rate</Submit>
      </form>

      <section className="card overflow-x-auto">
        <h2 className="p-4 pb-2 font-semibold">KYC records</h2>
        <table className="w-full min-w-[720px] text-sm">
          <thead className="bg-slate-50"><tr><th className="th">Party</th><th className="th">Source of funds</th><th className="th">Risk</th><th className="th">Status</th><th className="th">Date</th></tr></thead>
          <tbody>
            {kyc.map((k) => (
              <tr key={k.id} className="border-t border-slate-100">
                <td className="td"><b>{k.partyName}</b> <span className="text-xs text-slate-500">({k.role.toLowerCase()})</span><div className="text-xs text-slate-500">{k.cnic ?? "—"} · {k.nationality}{k.cashAmount ? ` · cash ${rs(k.cashAmount)}` : ""}</div></td>
                <td className="td text-xs">{k.sourceOfFunds ?? <span className="text-amber-700">missing</span>}</td>
                <td className="td"><span className={`badge ${RISK[k.riskLevel]}`}>{k.riskLevel} · {k.riskScore}</span></td>
                <td className="td text-xs">{k.status === "PENDING" && mgr ? (
                  <span className="flex gap-1">
                    <form action={reviewKyc.bind(null, k.id)}><input type="hidden" name="status" value="VERIFIED" /><Submit className="btn-ghost px-2 py-1 text-xs">Verify</Submit></form>
                    <form action={reviewKyc.bind(null, k.id)}><input type="hidden" name="status" value="REJECTED" /><Submit className="btn-ghost px-2 py-1 text-xs text-rose-600">Reject</Submit></form>
                  </span>
                ) : <>{k.status}{k.verifiedBy ? ` · ${k.verifiedBy}` : ""}</>}</td>
                <td className="td text-xs">{dateLabel(k.createdAt)}</td>
              </tr>
            ))}
            {kyc.length === 0 && <tr><td className="td text-slate-500" colSpan={5}>Abhi koi KYC record nahi.</td></tr>}
          </tbody>
        </table>
      </section>

      <section className="card p-4">
        <h2 className="mb-2 font-semibold">STR / CTR log</h2>
        <ul className="mb-3 divide-y divide-slate-100 text-sm">
          {logs.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span><span className={`badge me-1 ${l.kind === "STR" ? "bg-rose-100 text-rose-700" : "bg-sky-100 text-sky-700"}`}>{l.kind}</span>{l.reason} {l.amount ? `· ${rs(l.amount)}` : ""} <span className="text-xs text-slate-400">· {dateLabel(l.createdAt)}</span></span>
              {l.reported ? <span className="text-xs text-emerald-700">✅ Reported {l.reportRef ? `(${l.reportRef})` : ""} {dateLabel(l.reportedAt)}</span> : mgr && (
                <form action={markReported.bind(null, l.id)} className="flex gap-1"><input name="ref" placeholder="goAML ref #" className="input w-32 py-1 text-xs" /><Submit className="btn-ghost px-2 py-1 text-xs">Mark reported</Submit></form>
              )}
            </li>
          ))}
          {logs.length === 0 && <li className="py-2 text-slate-500">Koi entry nahi.</li>}
        </ul>
        {mgr && (
          <form action={logStr} className="flex flex-wrap gap-2">
            <input name="reason" placeholder="Mashkook transaction ki wajah" className="input min-w-64 flex-1" />
            <input name="amount" placeholder="Amount" className="input w-32" />
            <Submit className="btn-danger">Log STR</Submit>
          </form>
        )}
      </section>
    </div>
  );
}
