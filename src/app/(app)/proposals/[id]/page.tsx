import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { isManager, requireUser } from "@/lib/auth";
import { approveProposal, regenerateProposal, saveSections, sendProposal } from "@/app/actions/proposals";
import { parseSections } from "@/lib/proposals";
import { appUrl } from "@/lib/payments";
import { emailConfigured } from "@/lib/email";
import { dateLabel, waLink } from "@/lib/format";
import { Alert, PageHeader } from "@/components/ui";
import { CopyButton, PrintButton, Submit, WhatsAppButton } from "@/components/client";
import { ProposalBody } from "@/components/ProposalBody";

const STATUS_CLS: Record<string, string> = { DRAFT: "bg-amber-100 text-amber-800", APPROVED: "bg-sky-100 text-sky-700", SENT: "bg-indigo-100 text-indigo-700", VIEWED: "bg-violet-100 text-violet-700", ACCEPTED: "bg-emerald-100 text-emerald-700", DECLINED: "bg-slate-200 text-slate-600" };

export default async function ProposalPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await requireUser();
  const p = await db.proposal.findFirst({ where: { id, agencyId: user.agencyId } });
  if (!p) notFound();
  const [lead, agency] = await Promise.all([db.lead.findUnique({ where: { id: p.leadId } }), db.agency.findUnique({ where: { id: user.agencyId } })]);
  if (!lead || !agency || (!isManager(user) && lead.assignedId !== user.id)) notFound();
  const sections = parseSections(p.sections);
  const url = `${appUrl((await headers()).get("host"))}/p/${p.token}`;
  const editable = p.status === "DRAFT" || p.status === "APPROVED";
  const waText = `Assalam o Alaikum ${lead.name.split(" ")[0]} sahab, aap ka proposal tayyar hai:\n${url}\n\nIsi page par accept kar sakte hain ya sawal pooch sakte hain. — ${user.name}, ${agency.name}`;

  return (
    <div className="space-y-4">
      <PageHeader title={p.title} subtitle={`${lead.name} · bana ${dateLabel(p.createdAt)} by ${p.createdBy ?? "—"}${p.approvedBy ? ` · approved by ${p.approvedBy}` : ""}`}
        actions={<><span className={`badge self-center px-3 py-1 ${STATUS_CLS[p.status]}`}>{p.status}</span><Link href={`/leads/${lead.id}`} className="btn-ghost">← Lead</Link><PrintButton /></>} />
      {sp.saved && <Alert tone="ok">Save ho gaya. Bhejne se pehle dobara approve karein.</Alert>}
      {sp.regen && <Alert tone="ok">AI hisse dobara likhe gaye (qeematein aur shartein wahi hain).</Alert>}
      {sp.sent && <Alert tone="ok">Proposal bheja gaya. Client jab khole ga ya accept karega to aap ko task milega.</Alert>}
      {sp.err && <Alert tone="error">{sp.err}</Alert>}
      {p.status === "ACCEPTED" && <Alert tone="ok">✅ Client ne {dateLabel(p.respondedAt)} ko accept kiya{p.responseNote ? `: "${p.responseNote}"` : ""}. <Link href={`/deals/new?leadId=${lead.id}`} className="font-semibold underline">Deal / token banayein →</Link></Alert>}
      {p.status === "DECLINED" && <Alert tone="warn">Client ne decline kiya{p.responseNote ? `: "${p.responseNote}"` : ""}.</Alert>}

      <div className="no-print grid gap-4 lg:grid-cols-3">
        <section className="card p-4 lg:col-span-2">
          <h2 className="mb-1 font-semibold">1. Review & edit</h2>
          <p className="mb-3 text-xs text-slate-500">🤖 wale hisse AI ne likhe hain — parh kar theek karein. 🔒 hisse (qeemat, tax, process, shartein) data se bane hain.</p>
          {editable ? (
            <form action={saveSections.bind(null, p.id)} className="space-y-3">
              <label className="block"><span className="label">Title</span><input name="title" defaultValue={p.title} className="input" /></label>
              {sections.map((s) => (
                <label key={s.key} className="block">
                  <span className="label">{s.ai ? "🤖" : "🔒"} {s.title}</span>
                  {s.key === "options"
                    ? <div className="rounded-lg bg-slate-50 p-2 text-xs text-slate-600">{((s.data as { title: string; price: string }[]) ?? []).map((o) => `${o.title} — ${o.price}`).join(" · ") || "Koi property select nahi"}<textarea name={`s_${s.key}`} rows={2} defaultValue={s.body} placeholder="Table ke neeche note (optional)" className="input mt-2" /></div>
                    : <textarea name={`s_${s.key}`} rows={Math.min(12, Math.max(3, s.body.split("\n").length + 1))} defaultValue={s.body} className="input font-[inherit]" />}
                </label>
              ))}
              <div className="flex flex-wrap gap-2"><Submit>Save changes</Submit></div>
            </form>
          ) : <p className="text-sm text-slate-500">Bheja ja chuka hai — ab edit nahi hota. Tabdeeli ke liye naya proposal banayein.</p>}
          {p.status === "DRAFT" && <form action={regenerateProposal.bind(null, p.id)} className="mt-2"><Submit className="btn-ghost text-xs" pendingText="AI likh raha hai…">↻ AI hisse dobara likhein</Submit></form>}
        </section>

        <section className="space-y-4">
          <div className="card p-4">
            <h2 className="mb-2 font-semibold">2. Approve</h2>
            {p.status === "DRAFT" ? <form action={approveProposal.bind(null, p.id)}><Submit className="btn-primary w-full">✓ Maine parh liya — approve</Submit></form>
              : <p className="text-sm text-emerald-700">✓ Approved{p.approvedBy ? ` by ${p.approvedBy}` : ""}</p>}
          </div>
          <div className="card p-4">
            <h2 className="mb-2 font-semibold">3. Bhejein</h2>
            {["APPROVED", "SENT", "VIEWED"].includes(p.status) ? (
              <div className="space-y-2">
                <div className="break-all rounded bg-slate-50 p-2 font-mono text-[11px]">{url}</div>
                <div className="flex flex-wrap gap-1.5"><CopyButton text={url} label="Copy link" /><a href={`/p/${p.token}`} target="_blank" rel="noreferrer" className="btn-ghost">Preview</a></div>
                <form action={sendProposal.bind(null, p.id)} className="space-y-2">
                  <input type="hidden" name="channel" value="WHATSAPP" />
                  <label className="flex items-center gap-2 text-xs"><input type="checkbox" name="followup" defaultChecked /> Follow-up sequence bhi chalayein</label>
                  <WhatsAppButton href={waLink(lead.phone, waText)} className="btn-wa w-full">WhatsApp par bhejein</WhatsAppButton>
                  <Submit className="btn-ghost w-full text-xs">WhatsApp par bhej diya — mark as sent</Submit>
                </form>
                <form action={sendProposal.bind(null, p.id)}>
                  <input type="hidden" name="channel" value="EMAIL" /><input type="hidden" name="followup" value="on" />
                  <Submit className="btn-ghost w-full" pendingText="Bhej rahe hain…">📧 Email {lead.email ? `(${lead.email})` : "(lead ka email nahi)"}{emailConfigured(agency) ? "" : " · demo"}</Submit>
                </form>
              </div>
            ) : <p className="text-sm text-slate-500">{p.status === "DRAFT" ? "Pehle approve karein." : "Client ne jawab de diya."}</p>}
          </div>
          <div className="card p-4 text-xs text-slate-600">
            <div>Sent: {p.sentAt ? dateLabel(p.sentAt) : "—"}</div>
            <div>Client ne khola: {p.viewedAt ? p.viewedAt.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : "—"}</div>
            <div>Jawab: {p.respondedAt ? `${p.status} · ${dateLabel(p.respondedAt)}` : "—"}</div>
          </div>
        </section>
      </div>

      <h2 className="no-print pt-2 font-semibold">Preview (client ko aisa dikhega)</h2>
      <ProposalBody sections={sections} agency={agency} title={p.title} validUntil={p.validUntil} />
    </div>
  );
}
