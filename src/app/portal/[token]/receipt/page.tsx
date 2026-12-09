import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { ReceiptDoc } from "@/app/(app)/deals/[id]/docs";

export const metadata: Metadata = { title: "Receipt", robots: { index: false, follow: false } };

export default async function PortalReceipt({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const d = await db.deal.findUnique({ where: { portalToken: token }, include: { property: true, agency: true, payments: true } });
  if (!d || d.stage === "CANCELLED") notFound();
  return <div className="bg-slate-50 px-3 py-6"><ReceiptDoc d={d} /></div>;
}
