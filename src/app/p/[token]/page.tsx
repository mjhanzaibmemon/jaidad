import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { respondToProposal } from "@/app/actions/proposals";
import { parseSections } from "@/lib/proposals";
import { emitSafe } from "@/lib/workflows";
import { waLink } from "@/lib/format";
import { PrintButton, WhatsAppButton } from "@/components/client";
import { ProposalBody } from "@/components/ProposalBody";

export const metadata: Metadata = { title: "Proposal", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function PublicProposal({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<Record<string, string>> }) {
  const { token } = await params;
  const sp = await searchParams;
  const p = await db.proposal.findUnique({ where: { token } });
  if (!p || p.status === "DRAFT" || p.status === "APPROVED") notFound(); // never expose unsent drafts
  const agency = await db.agency.findUnique({ where: { id: p.agencyId } });
  if (!agency) notFound();
  if (p.status === "SENT") {
    await db.proposal.update({ where: { id: p.id }, data: { status: "VIEWED", viewedAt: new Date() } });
    await db.activity.create({ data: { agencyId: p.agencyId, leadId: p.leadId, type: "SYSTEM", body: `👁 Client ne proposal khola: ${p.title}` } });
    await emitSafe("proposal.viewed", p.agencyId, p.id, { leadId: p.leadId, title: p.title });
  }
  const expired = p.validUntil < new Date();
  const open = ["SENT", "VIEWED"].includes(p.status) && !expired;

  return (
    <div className="min-h-screen bg-slate-50 px-3 py-6">
      <div className="mx-auto max-w-3xl space-y-4">
        <ProposalBody sections={parseSections(p.sections)} agency={agency} title={p.title} validUntil={p.validUntil} />
        <div className="no-print card p-5">
          {sp.asked && <p className="mb-3 rounded-lg bg-sky-50 p-3 text-sm text-sky-800">Shukriya! Aap ka sawal team tak pohanch gaya — jald rabta hoga.</p>}
          {p.status === "ACCEPTED" && <p className="text-center font-semibold text-emerald-700">✅ Aap ne ye proposal accept kar liya hai. Team jald rabta karegi.</p>}
          {p.status === "DECLINED" && <p className="text-center text-slate-600">Aap ne ye proposal decline kiya. Koi aur option chahiye to rabta karein.</p>}
          {expired && !["ACCEPTED", "DECLINED"].includes(p.status) && <p className="text-center text-amber-700">Is proposal ki muddat khatam ho chuki hai. Naye rates ke liye rabta karein.</p>}
          {open && (
            <>
              <h2 className="mb-3 text-center font-semibold">Aap ka jawab</h2>
              <form action={respondToProposal.bind(null, token)} className="space-y-3">
                <textarea name="note" rows={2} maxLength={500} placeholder="Koi note ya sawal (optional)" className="input" />
                <div className="grid gap-2 sm:grid-cols-3">
                  <button name="answer" value="ACCEPTED" className="btn-primary">✓ Accept</button>
                  <button name="answer" value="QUESTION" className="btn-ghost">? Sawal poochein</button>
                  <button name="answer" value="DECLINED" className="btn-ghost text-rose-600">Decline</button>
                </div>
              </form>
            </>
          )}
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {agency.phone && <WhatsAppButton href={waLink(agency.phone, `Assalam o Alaikum, proposal "${p.title}" ke baare mein baat karni hai.`)} className="btn-wa text-sm">WhatsApp karein</WhatsAppButton>}
            <PrintButton />
          </div>
        </div>
        <p className="text-center text-[11px] text-slate-400">Powered by Jaidad OS · ye link sirf aap ke liye hai</p>
      </div>
    </div>
  );
}
