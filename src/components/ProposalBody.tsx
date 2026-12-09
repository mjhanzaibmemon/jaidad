import type { OptionRow, Section } from "@/lib/proposals";

/** Read-only rendering of a proposal (used for the client page and print). */
export function ProposalBody({ sections, agency, title, validUntil }: { sections: Section[]; agency: { name: string; phone: string | null; address: string | null; city: string }; title: string; validUntil: Date }) {
  return (
    <article className="card bg-white p-6 text-[15px] leading-relaxed sm:p-10 print:border-0 print:shadow-none">
      <header className="mb-6 flex flex-wrap items-start justify-between gap-3 border-b-2 border-brand-600 pb-4">
        <div>
          <div className="text-2xl font-extrabold text-slate-900">{agency.name}</div>
          <div className="text-xs text-slate-500">{agency.address ?? agency.city}{agency.phone ? ` · ${agency.phone}` : ""}</div>
        </div>
        <div className="text-right">
          <div className="text-sm font-bold uppercase tracking-wide text-brand-700">{title}</div>
          <div className="text-xs text-slate-500">Valid until {validUntil.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</div>
        </div>
      </header>
      {sections.map((s) => (
        <section key={s.key} className="mb-6 break-inside-avoid">
          {s.key !== "intro" && <h2 className="mb-2 text-base font-bold text-slate-900">{s.title}</h2>}
          {s.key === "options" ? (
            <div className="overflow-x-auto">
              <table className="w-full border text-sm">
                <thead><tr className="bg-slate-50 text-left"><th className="border p-2">Property</th><th className="border p-2">Size</th><th className="border p-2">Location</th><th className="border p-2">Price</th></tr></thead>
                <tbody>
                  {((s.data as OptionRow[]) ?? []).map((o, i) => (
                    <tr key={i}><td className="border p-2"><b>{o.title}</b>{o.features && <div className="text-xs text-slate-500">{o.features}</div>}</td><td className="border p-2">{o.size}</td><td className="border p-2">{o.location}</td><td className="border p-2 font-semibold text-brand-700">{o.price}</td></tr>
                  ))}
                </tbody>
              </table>
              {s.body && <p className="mt-2 whitespace-pre-wrap text-sm">{s.body}</p>}
            </div>
          ) : (
            <p className="whitespace-pre-wrap">{s.body}</p>
          )}
        </section>
      ))}
    </article>
  );
}
