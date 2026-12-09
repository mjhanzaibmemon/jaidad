"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireManager, requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { parseAmount } from "@/lib/parse";

// Cash threshold that raises risk. ⚠ Confirm the current FMU/FBR cash-transaction threshold before relying on it.
const CASH_FLAG = Number(process.env.AML_CASH_FLAG_PKR || 2_000_000);

function score(k: { pep: boolean; highRiskCountry: boolean; cashAmount: number; thirdPartyPayer: boolean; sourceOfFunds: string | null; nationality: string }) {
  let s = 0;
  const reasons: string[] = [];
  if (k.pep) { s += 40; reasons.push("PEP"); }
  if (k.highRiskCountry) { s += 30; reasons.push("high-risk country"); }
  if (k.cashAmount >= CASH_FLAG) { s += 20; reasons.push("large cash"); }
  if (k.thirdPartyPayer) { s += 20; reasons.push("third-party payer"); }
  if (!k.sourceOfFunds) { s += 10; reasons.push("source of funds missing"); }
  if (k.nationality.toLowerCase() !== "pakistani") { s += 10; reasons.push("foreign national"); }
  return { s, level: s >= 50 ? "HIGH" : s >= 20 ? "MEDIUM" : "LOW", reasons };
}

export async function createKyc(form: FormData) {
  const user = await requireUser();
  const str = (k: string) => String(form.get(k) || "").trim();
  if (!str("partyName")) redirect("/compliance?err=Naam%20likhein");
  const dealId = str("dealId") || null;
  if (dealId && !(await db.deal.findFirst({ where: { id: dealId, agencyId: user.agencyId } }))) redirect("/compliance?err=Deal%20nahi%20mili");
  const data = {
    partyName: str("partyName"), role: str("role") === "SELLER" ? "SELLER" : "BUYER", cnic: str("cnic") || null, nationality: str("nationality") || "Pakistani",
    occupation: str("occupation") || null, sourceOfFunds: str("sourceOfFunds") || null, pep: form.get("pep") === "on", highRiskCountry: form.get("highRiskCountry") === "on",
    cashAmount: parseAmount(str("cashAmount")) ?? 0, thirdPartyPayer: form.get("thirdPartyPayer") === "on", notes: str("notes") || null,
  };
  const r = score(data);
  const k = await db.kycRecord.create({ data: { ...data, agencyId: user.agencyId, dealId, riskScore: r.s, riskLevel: r.level } });
  if (data.cashAmount >= CASH_FLAG) {
    await db.strLog.create({ data: { agencyId: user.agencyId, kycId: k.id, dealId, kind: "CTR", reason: `Cash ${data.cashAmount} by ${data.partyName}`, amount: data.cashAmount, createdBy: user.name } });
  }
  await audit(user, "CREATE", "KYC", k.id, `${data.partyName} ${r.level} (${r.reasons.join(", ") || "no flags"})`);
  redirect(`/compliance?created=${r.level}`);
}

export async function reviewKyc(id: string, form: FormData) {
  const user = await requireManager();
  const k = await db.kycRecord.findFirst({ where: { id, agencyId: user.agencyId } });
  if (!k) return;
  const status = form.get("status") === "REJECTED" ? "REJECTED" : "VERIFIED";
  await db.kycRecord.update({ where: { id }, data: { status, verifiedBy: user.name } });
  await audit(user, `KYC_${status}`, "KYC", id);
  revalidatePath("/compliance");
}

export async function logStr(form: FormData) {
  const user = await requireManager();
  const reason = String(form.get("reason") || "").trim();
  if (!reason) redirect("/compliance?err=Wajah%20likhein");
  await db.strLog.create({ data: { agencyId: user.agencyId, kycId: String(form.get("kycId") || "") || null, dealId: String(form.get("dealId") || "") || null, kind: "STR", reason, amount: parseAmount(String(form.get("amount") || "")) ?? 0, createdBy: user.name } });
  await audit(user, "STR_LOGGED", "StrLog", undefined, reason.slice(0, 80));
  revalidatePath("/compliance");
}

export async function markReported(id: string, form: FormData) {
  const user = await requireManager();
  await db.strLog.updateMany({ where: { id, agencyId: user.agencyId }, data: { reported: true, reportRef: String(form.get("ref") || "") || null, reportedAt: new Date() } });
  await audit(user, "STR_REPORTED", "StrLog", id);
  revalidatePath("/compliance");
}
