import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { isManager, requireUser } from "@/lib/auth";
import { markRead, sendReply, setConversationMode, simulateInbound } from "@/app/actions/inbox";
import { isConnected, windowClosesAt, windowOpen } from "@/lib/whatsapp";
import { aiEnabled } from "@/lib/ai";
import { label, maskPhone, pkr, relDays } from "@/lib/format";
import { Alert, Badge, PageHeader } from "@/components/ui";
import { Submit } from "@/components/client";
import { AutoRefresh } from "./AutoRefresh";

const time = (d: Date) => d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const STATUS_TICK: Record<string, string> = { SENT: "✓", DELIVERED: "✓✓", READ: "✓✓", SIMULATED: "◌", FAILED: "⚠", RECEIVED: "" };

export default async function Inbox({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const mgr = isManager(user);
  const agency = (await db.agency.findUnique({ where: { id: user.agencyId } }))!;
  const connected = isConnected(agency);

  const where: Prisma.ConversationWhereInput = { agencyId: user.agencyId };
  if (!mgr) where.OR = [{ assignedId: user.id }, { leadId: { in: (await db.lead.findMany({ where: { agencyId: user.agencyId, assignedId: user.id }, select: { id: true } })).map((l) => l.id) } }];
  if (sp.f === "unread") where.unread = { gt: 0 };
  if (sp.f === "human") where.mode = "HUMAN";
  if (sp.f === "ai") where.mode = "AI";
  if (sp.q) where.AND = [{ OR: [{ name: { contains: sp.q, mode: "insensitive" } }, { phone: { contains: sp.q } }, { lastPreview: { contains: sp.q, mode: "insensitive" } }] }];

  const convs = await db.conversation.findMany({ where, orderBy: { lastMessageAt: "desc" }, take: 200 });
  const active = sp.c ? convs.find((c) => c.id === sp.c) ?? (await db.conversation.findFirst({ where: { id: sp.c, agencyId: user.agencyId } })) : null;
  const [messages, lead] = active
    ? await Promise.all([
        db.message.findMany({ where: { conversationId: active.id }, orderBy: { createdAt: "asc" }, take: 300 }),
        active.leadId ? db.lead.findUnique({ where: { id: active.leadId }, include: { assigned: { select: { name: true } } } }) : null,
      ])
    : [[], null];
  const hide = !mgr && user.maskNumbers;
  const open = active ? windowOpen(active) : false;
  const closes = active ? windowClosesAt(active) : null;
  const totalUnread = convs.reduce((s, c) => s + c.unread, 0);

  return (
    <div>
      <PageHeader title="WhatsApp inbox" subtitle={`${connected ? `✅ Connected ${agency.waDisplayNumber ?? ""}` : "⚪ Demo mode (WhatsApp connect nahi) — messages bahar nahi jate"} · 🤖 AI ${agency.aiAutoReply ? (aiEnabled() ? "on (DeepSeek)" : "on (rule-based)") : "off"} · Credits ${agency.waCredits} · ${totalUnread} unread`}
        actions={mgr ? <Link href="/settings#whatsapp" className="btn-ghost">⚙️ WhatsApp settings</Link> : undefined} />
      {sp.err && <Alert tone="error">{sp.err}</Alert>}

      <div className="grid gap-3 lg:grid-cols-[320px_1fr]">
        {/* conversation list */}
        <aside className={`card flex max-h-[75vh] flex-col overflow-hidden ${active ? "hidden lg:flex" : ""}`}>
          <form className="flex gap-1 border-b p-2">
            <input name="q" defaultValue={sp.q} placeholder="Naam / number…" className="input py-1.5" />
            <select name="f" defaultValue={sp.f ?? ""} className="input w-28 py-1.5"><option value="">All</option><option value="unread">Unread</option><option value="human">Agent</option><option value="ai">AI</option></select>
            <button className="btn-ghost px-2">🔎</button>
          </form>
          <ul className="flex-1 divide-y divide-slate-100 overflow-y-auto">
            {convs.map((c) => (
              <li key={c.id}>
                <Link href={`/inbox?c=${c.id}${sp.f ? `&f=${sp.f}` : ""}`} className={`block px-3 py-2.5 hover:bg-slate-50 ${active?.id === c.id ? "bg-brand-50" : ""}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-semibold">{c.name ?? (hide ? maskPhone(c.phone) : "+" + c.phone)}</span>
                    <span className="shrink-0 text-[10px] text-slate-400">{relDays(c.lastMessageAt) === "today" ? time(c.lastMessageAt) : relDays(c.lastMessageAt)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs text-slate-500">{c.lastPreview}</span>
                    <span className="flex shrink-0 items-center gap-1">
                      <span title={c.mode === "AI" ? "AI chala raha hai" : "Agent ke paas"}>{c.mode === "AI" ? "🤖" : "👤"}</span>
                      {c.unread > 0 && <span className="rounded-full bg-[#25D366] px-1.5 text-[10px] font-bold text-white">{c.unread}</span>}
                    </span>
                  </div>
                </Link>
              </li>
            ))}
            {convs.length === 0 && <li className="p-4 text-sm text-slate-500">Abhi koi conversation nahi. {mgr && "Neeche simulator se test message bhejein."}</li>}
          </ul>
        </aside>

        {/* thread */}
        {active ? (
          <section className="card flex max-h-[75vh] flex-col overflow-hidden">
            <AutoRefresh onOpen={active.unread > 0 ? markRead.bind(null, active.id) : undefined} />
            <div className="flex flex-wrap items-center justify-between gap-2 border-b p-3">
              <div className="min-w-0">
                <Link href="/inbox" className="me-2 text-sm text-slate-500 lg:hidden">←</Link>
                <span className="font-semibold">{active.name ?? "Customer"}</span>
                <span className="ms-2 text-xs text-slate-500">{hide ? maskPhone(active.phone) : "+" + active.phone}</span>
                {lead && <Link href={`/leads/${lead.id}`} className="ms-2 text-xs text-brand-700">Lead: {label(lead.stage)} · {lead.assigned?.name ?? "—"} →</Link>}
                <div className="text-[11px] text-slate-500">
                  {open ? `🟢 Free reply window ${closes ? "band hogi " + closes.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) + " par" : ""}` : "🔴 24h window band — sirf approved template ja sakta hai"}
                  {active.handoffReason && active.mode === "HUMAN" && ` · Handoff: ${active.handoffReason}`}
                </div>
              </div>
              <form action={setConversationMode.bind(null, active.id)} className="flex items-center gap-2">
                <span className={`badge ${active.mode === "AI" ? "bg-violet-100 text-violet-700" : "bg-amber-100 text-amber-800"}`}>{active.mode === "AI" ? "🤖 AI chala raha hai" : "👤 Agent mode"}</span>
                <input type="hidden" name="mode" value={active.mode === "AI" ? "HUMAN" : "AI"} />
                <Submit className="btn-ghost px-2 py-1 text-xs" pendingText="…">{active.mode === "AI" ? "Main sambhalta hoon" : "AI ko wapas do"}</Submit>
              </form>
            </div>

            <div className="flex-1 space-y-2 overflow-y-auto bg-[#efeae2] p-3">
              {messages.map((m) => {
                const out = m.direction === "OUT";
                return (
                  <div key={m.id} className={`flex ${out ? "justify-end" : "justify-start"}`}>
                    <div className={`max-w-[80%] rounded-lg px-3 py-1.5 text-sm shadow-sm ${out ? (m.sender === "AI" ? "bg-violet-50" : "bg-[#d9fdd3]") : "bg-white"}`}>
                      {out && <div className="text-[10px] font-semibold text-slate-500">{m.sender === "AI" ? "🤖 AI assistant" : m.sender === "SYSTEM" ? "⚙️ System" : m.sender}</div>}
                      <div className="whitespace-pre-wrap">{m.body}</div>
                      <div className="mt-0.5 text-right text-[10px] text-slate-400">{time(m.createdAt)} {out && <span className={m.status === "READ" ? "text-sky-500" : ""} title={m.error ?? m.status}>{STATUS_TICK[m.status] ?? ""}</span>}{m.status === "FAILED" && <span className="text-rose-600"> {m.error}</span>}</div>
                    </div>
                  </div>
                );
              })}
              <div id="thread-end" />
            </div>

            <form action={sendReply.bind(null, active.id)} className="flex gap-2 border-t p-2">
              {open ? (
                <>
                  <textarea name="text" rows={2} required placeholder={active.mode === "AI" ? "Reply karne se AI ruk jayega aur aap sambhal lenge…" : "Message likhein…"} className="input" />
                  <Submit className="btn-wa self-end" pendingText="…">Send</Submit>
                </>
              ) : (
                <div className="flex w-full items-center justify-between gap-2 text-sm">
                  <span className="text-slate-600">{agency.waTemplateFollowup ? `Follow-up template "${agency.waTemplateFollowup}" bhejein (1 credit)` : "Follow-up template Settings mein set karein"}</span>
                  <Submit className="btn-primary" pendingText="…">Template bhejein</Submit>
                </div>
              )}
            </form>
          </section>
        ) : (
          <section className="card hidden items-center justify-center p-10 text-center text-slate-500 lg:flex">
            <div><div className="text-4xl">💬</div><div className="mt-2 text-sm">Conversation chunein</div></div>
          </section>
        )}
      </div>

      {lead && active && (
        <div className="mt-3 card p-3 text-xs text-slate-600">
          <b>AI ne ab tak samjha:</b> {label(lead.purpose)} {lead.propertyType ? label(lead.propertyType) : ""} · {lead.area ?? "area ?"} · {lead.sizeMax ? `${Math.round(((lead.sizeMin ?? lead.sizeMax) + lead.sizeMax) / 2)} marla` : "size ?"} · {lead.budgetMax ? pkr(lead.budgetMax) : "budget ?"} · <Badge value={lead.temperature} />
        </div>
      )}

      {mgr && (!connected || process.env.NODE_ENV !== "production") && (
        <details className="card mt-4 p-4" open={convs.length === 0}>
          <summary className="cursor-pointer font-semibold">🧪 Simulator — customer ban kar message bhejein (bot test karne ke liye)</summary>
          <form action={simulateInbound} className="mt-3 grid gap-2 sm:grid-cols-4">
            <input name="phone" required defaultValue="03011234567" className="input" placeholder="Customer number" />
            <input name="name" defaultValue="Kamran Ali" className="input" placeholder="Name" />
            <input name="text" required defaultValue="Assalam o alaikum, DHA phase 6 mein 10 marla plot chahiye 3 crore tak" className="input sm:col-span-2" />
            <Submit className="btn-primary sm:col-span-4" pendingText="Bot soch raha hai…">Message bhejein (as customer)</Submit>
          </form>
          <p className="mt-2 text-xs text-slate-500">Ye asal bot pipeline chalata hai: lead banti hai, agent assign hota hai, AI reply aur handoff hota hai. Demo mode mein koi message WhatsApp par nahi jata.</p>
        </details>
      )}
    </div>
  );
}
