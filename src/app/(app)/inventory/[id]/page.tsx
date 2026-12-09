import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { isManager, requireUser } from "@/lib/auth";
import { deleteProperty, generateDescription, holdProperty, setPropertyStatus } from "@/app/actions/properties";
import { aiEnabled } from "@/lib/ai";
import { dateLabel, label, pkr, sizeLabel, waLink } from "@/lib/format";
import { Alert, Badge, Select } from "@/components/ui";
import { ConfirmButton, CopyButton, Submit, WhatsAppButton } from "@/components/client";

export default async function PropertyDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await requireUser();
  const p = await db.property.findFirst({
    where: { id, agencyId: user.agencyId },
    include: { project: true, deals: { orderBy: { createdAt: "desc" } }, coBrokes: { orderBy: { createdAt: "desc" } } },
  });
  if (!p) notFound();
  const holder = p.holdById ? await db.user.findUnique({ where: { id: p.holdById }, select: { name: true } }) : null;

  // leads whose requirement fits this property
  const leads = await db.lead.findMany({
    where: {
      agencyId: user.agencyId,
      stage: { notIn: ["WON", "LOST"] },
      purpose: p.category === "RENT" ? "RENT" : { in: ["BUY", "INVEST"] },
      AND: [
        { OR: [{ propertyType: null }, { propertyType: p.type }] },
        { OR: [{ budgetMax: null }, { budgetMax: { gte: p.price * 0.85 } }] },
        { OR: [{ sizeMax: null }, { sizeMax: { gte: p.sizeMarla * 0.95 } }] },
        { OR: [{ sizeMin: null }, { sizeMin: { lte: p.sizeMarla * 1.05 } }] },
        { OR: [{ area: null }, { area: { contains: p.area.split(" ")[0], mode: "insensitive" } }] },
      ],
      ...(isManager(user) ? {} : { assignedId: user.id }),
    },
    take: 10,
  });

  const share = p.description?.trim() || `🏡 ${p.title}\n📐 ${sizeLabel(p.size, p.sizeUnit)} · ${p.area}${p.block ? ", " + p.block : ""}, ${p.city}\n💰 Demand: ${pkr(p.price)}${p.category === "RENT" ? " / month" : ""}${p.corner ? "\n⭐ Corner" : ""}${p.parkFacing ? "\n🌳 Park facing" : ""}\n📞 ${user.name} — ${user.agencyName}`;
  const photos = p.photos.split("\n").map((x) => x.trim()).filter(Boolean);

  return (
    <div className="space-y-4">
      {sp.error && <Alert tone="error">{sp.error}</Alert>}
      {p.project?.approvalStatus === "ILLEGAL" && <Alert tone="error">⚠ Ye project &quot;{p.project.name}&quot; illegal / unapproved list mein hai. Client ko bechne se pehle legal status verify karein.{p.project.legalSourceUrl && <> Source: <a href={p.project.legalSourceUrl} className="underline" target="_blank" rel="noreferrer">link</a></>}</Alert>}
      <div className="card flex flex-wrap items-start justify-between gap-4 p-4">
        <div>
          <h1 className="h1">{p.title}</h1>
          <div className="mt-1 text-sm text-slate-600">{label(p.type)} · {p.category === "RENT" ? "For rent" : "For sale"} · {sizeLabel(p.size, p.sizeUnit)} ({p.sizeMarla.toFixed(1)} marla) · {p.area}{p.block ? ", " + p.block : ""}{p.plotNo ? " · #" + p.plotNo : ""} · {p.city}</div>
          <div className="mt-2 text-2xl font-extrabold text-brand-700">{pkr(p.price)}{p.category === "RENT" ? " / month" : ""}</div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Badge value={p.status} />
            {p.fileStatus && <span className="badge bg-slate-100 text-slate-700">File: {label(p.fileStatus)}</span>}
            {p.verified && <span className="badge bg-emerald-100 text-emerald-700">✅ Documents verified</span>}
            {p.corner && <span className="badge bg-amber-100 text-amber-800">Corner</span>}
            {p.parkFacing && <span className="badge bg-emerald-50 text-emerald-700">Park facing</span>}
            {p.sharedOnMarket && <span className="badge bg-violet-100 text-violet-700">🌐 Marketplace · {p.coBrokeSplit}% split</span>}
          </div>
          {p.status === "HOLD" && <div className="mt-2 text-sm text-amber-700">🔒 Hold by {holder?.name ?? "—"}{p.holdUntil ? ` until ${p.holdUntil.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}` : " (deal mein)"}</div>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/inventory/${p.id}/edit`} className="btn-ghost">✏️ Edit</Link>
          <Link href={`/deals/new?propertyId=${p.id}`} className="btn-primary">🤝 Deal / token</Link>
        </div>
      </div>

      {photos.length > 0 && (
        <div className="flex gap-2 overflow-x-auto">{photos.map((src) => <img key={src} src={src} alt="" className="h-40 rounded-lg object-cover" />)}</div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <section className="card p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">📣 Ad / WhatsApp text</h2>
              <div className="flex gap-1.5">
                <form action={generateDescription.bind(null, p.id)}><input type="hidden" name="lang" value="en" /><Submit className="btn-ghost text-xs" pendingText="Likh raha hai…">✨ {aiEnabled() ? "AI" : "Auto"} English</Submit></form>
                <form action={generateDescription.bind(null, p.id)}><input type="hidden" name="lang" value="ur" /><Submit className="btn-ghost text-xs" pendingText="Likh raha hai…">✨ اردو</Submit></form>
              </div>
            </div>
            <p className="whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-sm">{share}</p>
            <div className="mt-2 flex gap-2">
              <WhatsAppButton href={`https://wa.me/?text=${encodeURIComponent(share)}`}>Share on WhatsApp</WhatsAppButton>
              <CopyButton text={share} label="Copy for Zameen / OLX" />
            </div>
          </section>

          <section className="card p-4">
            <h2 className="mb-2 font-semibold">🎯 Matching leads ({leads.length})</h2>
            {leads.length === 0 ? <p className="text-sm text-slate-500">Koi open lead is property se match nahi karti.</p> : (
              <ul className="divide-y divide-slate-100">
                {leads.map((l) => (
                  <li key={l.id} className="flex items-center justify-between gap-2 py-2">
                    <Link href={`/leads/${l.id}`} className="text-sm font-medium hover:text-brand-700">{l.name} <span className="text-xs font-normal text-slate-500">· {l.area ?? "any area"} · {l.budgetMax ? pkr(l.budgetMax) : "—"}</span></Link>
                    <WhatsAppButton href={waLink(l.phone, `${l.name.split(" ")[0]} sahab, aapki requirement ke mutabiq naya option:\n\n${share}`)} className="btn-wa px-2 py-1 text-xs">Bhejein</WhatsAppButton>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {p.deals.length > 0 && (
            <section className="card p-4">
              <h2 className="mb-2 font-semibold">Deals / transfer history</h2>
              {p.deals.map((d) => <Link key={d.id} href={`/deals/${d.id}`} className="flex justify-between py-1 text-sm hover:text-brand-700"><span>{d.buyerName} · {pkr(d.price)}</span><span><Badge value={d.stage} /> {dateLabel(d.createdAt)}</span></Link>)}
            </section>
          )}
        </div>

        <div className="space-y-4">
          <section className="card space-y-3 p-4">
            <h2 className="font-semibold">🔒 Inventory lock</h2>
            {p.status === "AVAILABLE" ? (
              <form action={holdProperty.bind(null, p.id)} className="flex gap-2">
                <select name="hours" className="input"><option value="2">2 ghante</option><option value="24">24 ghante</option><option value="48">48 ghante</option><option value="168">7 din</option></select>
                <Submit className="btn-primary">Hold</Submit>
              </form>
            ) : <p className="text-xs text-slate-500">Status {label(p.status)} hai. Hold sirf available unit par lagta hai; waqt khatam hone par khud release ho jata hai.</p>}
            <form action={setPropertyStatus.bind(null, p.id)} className="flex gap-2">
              <Select name="status" options={["AVAILABLE", "HOLD", "SOLD", "RENTED", "OFF_MARKET"]} defaultValue={p.status} />
              <Submit className="btn-ghost">Set</Submit>
            </form>
          </section>

          <section className="card p-4 text-sm">
            <h2 className="mb-2 font-semibold">Owner</h2>
            <div>{p.ownerName ?? "—"}</div>
            {p.ownerPhone && <div className="text-slate-600">{isManager(user) || !user.maskNumbers ? p.ownerPhone : p.ownerPhone.slice(0, 4) + "*****"}</div>}
            {p.ownerCnic && <div className="text-xs text-slate-500">CNIC {p.ownerCnic}</div>}
          </section>

          {p.project && (
            <section className="card p-4 text-sm">
              <h2 className="mb-2 font-semibold">Project</h2>
              <div>{p.project.name}</div>
              <div className="mt-1 flex gap-1"><Badge value={p.project.approvalStatus} />{p.project.authority && <span className="badge bg-slate-100">{p.project.authority}</span>}</div>
              {p.project.nocNumber && <div className="mt-1 text-xs text-slate-500">NOC: {p.project.nocNumber}</div>}
            </section>
          )}

          {p.coBrokes.length > 0 && (
            <section className="card p-4 text-sm">
              <h2 className="mb-2 font-semibold">Co-broke requests</h2>
              {p.coBrokes.map((r) => <div key={r.id} className="py-1">{r.requesterName} <Badge value={r.status} /></div>)}
              <Link href="/marketplace" className="text-xs text-brand-700">Manage →</Link>
            </section>
          )}

          {isManager(user) && (
            <form action={deleteProperty.bind(null, p.id)}>
              <ConfirmButton message="Property delete ho jayegi. Pakka?" className="btn-ghost w-full text-rose-600">Delete property</ConfirmButton>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
