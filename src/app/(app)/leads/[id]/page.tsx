import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { isManager, requireUser } from "@/lib/auth";
import { addActivity, deleteLead, logWhatsApp, stageFromForm } from "@/app/actions/leads";
import { matchesForLead } from "@/lib/matching";
import { openConversationForLead } from "@/app/actions/inbox";
import { LeadDocuments } from "@/components/LeadDocuments";
import { LeadProposals, LeadSidebarAutomation } from "@/components/LeadAutomation";
import { aiEnabled, aiLeadReply } from "@/lib/ai";
import { LEAD_STAGES, dateLabel, label, maskPhone, pkr, sizeLabel, waLink } from "@/lib/format";
import { Alert, Badge, Field, Select } from "@/components/ui";
import { ConfirmButton, CopyButton, Submit, WhatsAppButton } from "@/components/client";

export default async function LeadDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await requireUser();
  const lead = await db.lead.findFirst({
    where: { id, agencyId: user.agencyId, ...(isManager(user) ? {} : { assignedId: user.id }) },
    include: { assigned: true, activities: { orderBy: { createdAt: "desc" }, include: { user: { select: { name: true } } } }, deals: true },
  });
  if (!lead) notFound();
  const mgr = isManager(user);
  const hide = !mgr && user.maskNumbers;
  const matches = await matchesForLead(user.agencyId, lead);
  const first = lead.name.split(" ")[0];

  const req = [label(lead.purpose), lead.propertyType && label(lead.propertyType), lead.area, lead.city,
    lead.sizeMin && `${Math.round(lead.sizeMin)}${lead.sizeMax && lead.sizeMax !== lead.sizeMin ? "–" + Math.round(lead.sizeMax) : ""} marla`,
    (lead.budgetMin || lead.budgetMax) && `${lead.budgetMin ? pkr(lead.budgetMin) : ""}${lead.budgetMin && lead.budgetMax ? " – " : ""}${lead.budgetMax ? pkr(lead.budgetMax) : ""}`,
  ].filter(Boolean).join(" · ");

  const templates = [
    { name: "Intro", text: `Assalam o Alaikum ${first} sahab! Main ${user.name}, ${user.agencyName} se. Aap ne ${lead.area ?? "property"} ke liye rabta kiya tha. Aapka budget aur pasand ka size bata dein to main behtareen options bhej deta hoon.` },
    { name: "Options", text: `${first} sahab, aapki requirement (${req}) ke mutabiq ye options hain:\n` + matches.slice(0, 3).map((m, i) => `${i + 1}) ${sizeLabel(m.size, m.sizeUnit)} ${label(m.type)}, ${m.area}${m.block ? " " + m.block : ""} — ${pkr(m.price)}`).join("\n") + `\nVisit kab rakh lein?` },
    { name: "Visit confirm", text: `${first} sahab, kal site visit confirm hai. Location share kar raha hoon. Koi tabdeeli ho to bata dein. — ${user.name}` },
    { name: "Follow-up", text: `${first} sahab, kya aap ne options dekh liye? Market mein demand tez hai, behtar hai jaldi faisla kar lein. Koi sawal ho to hazir hoon.` },
  ];

  let aiDraft: string | null = null;
  if (sp.ai) {
    aiDraft = await aiLeadReply(
      { name: lead.name, requirement: req, notes: lead.notes, lastMessages: lead.activities.slice(0, 5).map((a) => a.body) },
      matches.slice(0, 3).map((m) => ({ title: m.title, size: sizeLabel(m.size, m.sizeUnit), area: m.area, price: pkr(m.price) })),
      user.agencyName,
    );
  }

  return (
    <div className="space-y-4">
      {sp.dup && <Alert tone="warn">Ye number pehle se mojood tha — duplicate lead nahi bani, purani lead khul gayi hai.</Alert>}
      <div className="card flex flex-wrap items-start justify-between gap-4 p-4">
        <div>
          <h1 className="h1">{lead.name} {lead.overseas && <span title={lead.country ?? ""}>🌍</span>}</h1>
          <div className="mt-1 text-sm text-slate-600">{hide ? maskPhone(lead.phone) : lead.phone}{lead.email ? " · " + lead.email : ""}{lead.cnic ? " · CNIC " + lead.cnic : ""}</div>
          <div className="mt-2 flex flex-wrap gap-1.5"><Badge value={lead.stage} /><Badge value={lead.temperature} /><span className="badge bg-slate-100 text-slate-600">{label(lead.source)}</span>{lead.overseas && <span className="badge bg-sky-100 text-sky-700">{lead.country ?? "Overseas"} {lead.timezone ? "· " + lead.timezone : ""}</span>}</div>
          <div className="mt-2 text-sm"><b>Requirement:</b> {req || "—"}</div>
          {lead.notes && <div className="mt-1 text-sm text-slate-600">{lead.notes}</div>}
          <div className="mt-1 text-xs text-slate-500">Agent: {lead.assigned?.name ?? "—"} · Created {dateLabel(lead.createdAt)} · Next follow-up {dateLabel(lead.nextFollowUp)}</div>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={`tel:${lead.phone}`} className="btn-ghost">📞 Call</a>
          <WhatsAppButton href={waLink(lead.phone, templates[0].text)} onSend={logWhatsApp.bind(null, lead.id, templates[0].text)} />
          <form action={openConversationForLead.bind(null, lead.id)}><button className="btn-ghost">💬 Inbox</button></form>
          <Link href={`/leads/${lead.id}/edit`} className="btn-ghost">✏️ Edit</Link>
          <Link href={`/deals/new?leadId=${lead.id}`} className="btn-primary">🤝 Deal banayein</Link>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <section className="card p-4">
            <h2 className="mb-3 font-semibold">🏘️ Matching properties ({matches.length})</h2>
            {matches.length === 0 ? <p className="text-sm text-slate-500">Is requirement ke mutabiq abhi koi available property nahi. Budget/size range barhayein ya inventory add karein.</p> : (
              <ul className="divide-y divide-slate-100">
                {matches.map((m) => {
                  const msg = `${first} sahab, ye option dekhein:\n${m.title}\n${sizeLabel(m.size, m.sizeUnit)} · ${m.area}${m.block ? " " + m.block : ""}, ${m.city}\nDemand: ${pkr(m.price)}${m.corner ? "\n⭐ Corner" : ""}${m.parkFacing ? "\n🌳 Park facing" : ""}\n— ${user.name}, ${user.agencyName}`;
                  return (
                    <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                      <div className="min-w-0">
                        <Link href={m.agencyId === user.agencyId ? `/inventory/${m.id}` : `/marketplace#${m.id}`} className="font-medium hover:text-brand-700">{m.title}</Link>
                        <div className="text-xs text-slate-500">{sizeLabel(m.size, m.sizeUnit)} · {m.area} · <b>{pkr(m.price)}</b> {m.agencyId !== user.agencyId && <span className="badge ms-1 bg-violet-100 text-violet-700">Co-broke: {m.agency.name}</span>}</div>
                      </div>
                      <WhatsAppButton href={waLink(lead.phone, msg)} onSend={logWhatsApp.bind(null, lead.id, msg)} className="btn-wa px-2.5 py-1.5 text-xs">Bhejein</WhatsAppButton>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <LeadDocuments leadId={lead.id} error={sp.docerr} />
          <LeadProposals leadId={lead.id} purpose={lead.purpose} matches={matches.map((m) => ({ id: m.id, title: m.title, price: m.price }))} />

          <section className="card p-4">
            <h2 className="mb-3 font-semibold">📝 Activity</h2>
            <form action={addActivity.bind(null, lead.id)} className="mb-4 grid gap-2 sm:grid-cols-6">
              <select name="type" className="input sm:col-span-1">{["NOTE", "CALL", "WHATSAPP", "VISIT", "MEETING"].map((x) => <option key={x} value={x}>{label(x)}</option>)}</select>
              <input name="body" placeholder="Kya baat hui? (e.g. client ne Sunday visit ka kaha)" className="input sm:col-span-3" />
              <input name="nextFollowUp" type="datetime-local" className="input sm:col-span-1" title="Next follow-up" />
              <Submit className="btn-primary sm:col-span-1">Add</Submit>
            </form>
            <ol className="space-y-3 border-s-2 border-slate-100 ps-4">
              {lead.activities.map((a) => (
                <li key={a.id} className="text-sm">
                  <div className="text-xs text-slate-400">{a.createdAt.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })} · {label(a.type)} · {a.user?.name ?? "System"}</div>
                  <div className="whitespace-pre-wrap">{a.body}</div>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <div className="space-y-4">
          <LeadSidebarAutomation leadId={lead.id} agencyId={user.agencyId} area={lead.area} visitTaskId={sp.visit} />
          <section className="card p-4">
            <h2 className="mb-2 font-semibold">Stage</h2>
            <form action={stageFromForm.bind(null, lead.id)} className="space-y-2">
              <Select name="stage" options={LEAD_STAGES} defaultValue={lead.stage} />
              <input name="lostReason" placeholder="Lost reason (agar lost)" defaultValue={lead.lostReason ?? ""} className="input" />
              <Submit className="btn-primary w-full">Update stage</Submit>
            </form>
          </section>

          <section className="card p-4">
            <h2 className="mb-2 font-semibold">💬 WhatsApp templates</h2>
            <div className="space-y-2">
              {templates.map((tpl) => (
                <div key={tpl.name} className="rounded-lg border border-slate-100 p-2">
                  <div className="mb-1 text-xs font-semibold text-slate-600">{tpl.name}</div>
                  <p className="line-clamp-3 whitespace-pre-wrap text-xs text-slate-600">{tpl.text}</p>
                  <div className="mt-1.5 flex gap-1.5"><WhatsAppButton href={waLink(lead.phone, tpl.text)} onSend={logWhatsApp.bind(null, lead.id, tpl.text)} className="btn-wa px-2 py-1 text-xs">Send</WhatsAppButton><CopyButton text={tpl.text} /></div>
                </div>
              ))}
            </div>
          </section>

          <section className="card p-4">
            <h2 className="mb-2 font-semibold">✨ AI reply draft</h2>
            {!aiEnabled() && <p className="text-xs text-slate-500">AI ke liye .env mein DEEPSEEK_API_KEY daalein. Tab tak upar ke templates istemal karein.</p>}
            {aiEnabled() && !sp.ai && <Link href={`/leads/${lead.id}?ai=1`} className="btn-ghost w-full">Roman Urdu reply banayein</Link>}
            {sp.ai && (aiDraft ? (
              <div className="space-y-2">
                <p className="whitespace-pre-wrap rounded-lg bg-brand-50 p-2 text-sm">{aiDraft}</p>
                <div className="flex gap-1.5"><WhatsAppButton href={waLink(lead.phone, aiDraft)} onSend={logWhatsApp.bind(null, lead.id, aiDraft)} className="btn-wa px-2 py-1 text-xs">Send</WhatsAppButton><CopyButton text={aiDraft} /></div>
              </div>
            ) : <p className="text-xs text-rose-600">AI draft nahi ban saka. Dobara koshish karein.</p>)}
          </section>

          {lead.deals.length > 0 && (
            <section className="card p-4">
              <h2 className="mb-2 font-semibold">Deals</h2>
              {lead.deals.map((d) => <Link key={d.id} href={`/deals/${d.id}`} className="block text-sm hover:text-brand-700">{d.title} <Badge value={d.stage} /></Link>)}
            </section>
          )}

          {mgr && (
            <form action={deleteLead.bind(null, lead.id)}>
              <ConfirmButton message="Ye lead hamesha ke liye delete ho jayegi. Pakka?" className="btn-ghost w-full text-rose-600">Delete lead</ConfirmButton>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
