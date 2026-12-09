import { db } from "@/lib/db";
import { requireManager } from "@/lib/auth";
import { listWorkflows } from "@/lib/workflows";
import { ensureDefaultSequences, parseSteps } from "@/lib/sequences";
import { runSequencesNow, saveSequence, toggleWorkflow } from "@/app/actions/automations";
import { Alert, PageHeader } from "@/components/ui";
import { Submit } from "@/components/client";

const CH = { WHATSAPP: "💬 WhatsApp", EMAIL: "📧 Email", TASK: "✅ Task" } as const;

function SequenceForm({ s }: { s?: { id: string; name: string; trigger: string; active: boolean; steps: string } }) {
  const steps = s ? parseSteps(s.steps) : [];
  const rows = Array.from({ length: Math.max(steps.length + 1, 3) }, (_, i) => steps[i]);
  return (
    <form action={saveSequence} className="space-y-2">
      {s && <input type="hidden" name="id" value={s.id} />}
      <div className="grid gap-2 sm:grid-cols-[1fr_200px_auto]">
        <input name="name" required defaultValue={s?.name} placeholder="Sequence ka naam" className="input" />
        <select name="trigger" defaultValue={s?.trigger ?? "MANUAL"} className="input"><option value="MANUAL">Manual (lead par chalayein)</option><option value="LEAD_CREATED">Har nayi lead par khud</option></select>
        <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" name="active" defaultChecked={s?.active ?? true} /> Active</label>
      </div>
      {rows.map((st, i) => (
        <div key={i} className="grid gap-1.5 sm:grid-cols-[70px_130px_1fr]">
          <input name={`day${i}`} type="number" min={0} defaultValue={st?.day ?? ""} placeholder="Din" className="input py-1.5 text-xs" title="Lead ke enroll hone ke kitne din baad" />
          <select name={`ch${i}`} defaultValue={st?.channel ?? "WHATSAPP"} className="input py-1.5 text-xs">{Object.entries(CH).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <div className="space-y-1">
            <input name={`sub${i}`} defaultValue={st?.subject ?? ""} placeholder="Email subject (sirf email ke liye)" className="input py-1 text-xs" />
            <textarea name={`body${i}`} rows={2} defaultValue={st?.body ?? ""} placeholder="Message — {{first}}, {{name}}, {{area}}, {{budget}}, {{agent}}, {{agency}}" className="input text-xs" />
          </div>
        </div>
      ))}
      <Submit className="btn-primary">Save sequence</Submit>
    </form>
  );
}

export default async function Automations({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const user = await requireManager();
  await ensureDefaultSequences(user.agencyId);
  const [agency, seqs, workflows, runs, counts] = await Promise.all([
    db.agency.findUnique({ where: { id: user.agencyId }, select: { disabledWorkflows: true } }),
    db.sequence.findMany({ where: { agencyId: user.agencyId }, orderBy: { createdAt: "asc" } }),
    listWorkflows(),
    db.workflowRun.findMany({ where: { agencyId: user.agencyId }, orderBy: { createdAt: "desc" }, take: 40 }),
    db.sequenceEnrollment.groupBy({ by: ["sequenceId", "status"], where: { agencyId: user.agencyId }, _count: true }),
  ]);
  const off = new Set((agency?.disabledWorkflows ?? "").split(",").filter(Boolean));
  const c = (id: string, st: string) => counts.find((x) => x.sequenceId === id && x.status === st)?._count ?? 0;

  return (
    <div className="space-y-5">
      <PageHeader title="Automations" subtitle="Workflows (event par chalne wale) aur follow-up sequences (din ke hisaab se steps)" actions={<form action={runSequencesNow}><Submit className="btn-ghost">▶ Due steps abhi chalayein</Submit></form>} />
      {sp.err && <Alert tone="error">{sp.err}</Alert>}
      {sp.saved && <Alert tone="ok">Sequence save ho gaya.</Alert>}
      {sp.ran && <Alert tone="ok">{sp.ran} steps chale. Daily cron bhi roz ye kaam karta hai.</Alert>}

      <section className="card p-4">
        <h2 className="mb-1 font-semibold">⚡ Workflows</h2>
        <p className="mb-3 text-xs text-slate-500">Har workflow ek event sunta hai (lead bani, document process hua, proposal khula/accept hua, deal complete). Naya workflow jorne ke liye sirf ek module likhna hota hai — CRM ka baqi hissa nahi badalta.</p>
        <div className="grid gap-2 lg:grid-cols-2">
          {workflows.map((w) => (
            <div key={w.key} className={`flex items-start justify-between gap-3 rounded-lg border p-3 ${off.has(w.key) ? "border-slate-200 opacity-60" : "border-emerald-200 bg-emerald-50/40"}`}>
              <div>
                <div className="text-sm font-semibold">{w.name}</div>
                <div className="text-xs text-slate-600">{w.description}</div>
                <div className="mt-1 text-[10px] text-slate-400">on: {w.on.join(", ")}</div>
              </div>
              <form action={toggleWorkflow.bind(null, w.key)}><Submit className="btn-ghost px-2 py-1 text-xs">{off.has(w.key) ? "Off → On" : "On → Off"}</Submit></form>
            </div>
          ))}
        </div>
      </section>

      <section className="card p-4">
        <h2 className="mb-3 font-semibold">🔁 Follow-up sequences</h2>
        <div className="space-y-4">
          {seqs.map((s) => (
            <details key={s.id} className="rounded-lg border border-slate-200 p-3">
              <summary className="cursor-pointer text-sm">
                <b>{s.name}</b> <span className={`badge ms-1 ${s.active ? "bg-emerald-100 text-emerald-700" : "bg-slate-200"}`}>{s.active ? "active" : "off"}</span>{" "}
                <span className="text-xs text-slate-500">{s.trigger === "LEAD_CREATED" ? "har nayi lead" : "manual"} · {parseSteps(s.steps).length} steps · {c(s.id, "ACTIVE")} chal rahe · {c(s.id, "DONE")} mukammal · {c(s.id, "STOPPED")} ruke</span>
              </summary>
              <div className="mt-3"><SequenceForm s={s} /></div>
            </details>
          ))}
          <details className="rounded-lg border border-dashed border-slate-300 p-3"><summary className="cursor-pointer text-sm font-medium text-brand-700">+ Naya sequence</summary><div className="mt-3"><SequenceForm /></div></details>
        </div>
        <p className="mt-3 text-xs text-slate-500">WhatsApp step: customer ki 24 ghante wali window khuli ho aur WhatsApp API connected ho to khud jata hai; warna agent ko one-tap task milta hai. Email: Settings mein SMTP set ho to jata hai. Customer reply kare ya lead won/lost ho to sequence khud ruk jata hai.</p>
      </section>

      <section className="card overflow-x-auto">
        <h2 className="p-4 pb-2 font-semibold">📜 Workflow runs (aakhri 40)</h2>
        <table className="w-full min-w-[640px] text-xs">
          <thead className="bg-slate-50"><tr><th className="th">Time</th><th className="th">Workflow</th><th className="th">Event</th><th className="th">Result</th></tr></thead>
          <tbody>
            {runs.map((r) => (
              <tr key={r.id} className="border-t border-slate-100">
                <td className="td">{r.createdAt.toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" })}</td>
                <td className="td">{workflows.find((w) => w.key === r.workflow)?.name ?? r.workflow}</td>
                <td className="td">{r.event}</td>
                <td className="td"><span className={`badge me-1 ${r.status === "OK" ? "bg-emerald-100 text-emerald-700" : r.status === "ERROR" ? "bg-rose-100 text-rose-700" : "bg-slate-100 text-slate-600"}`}>{r.status}</span>{r.detail} <span className="text-slate-400">{r.ms}ms</span></td>
              </tr>
            ))}
            {runs.length === 0 && <tr><td className="td text-slate-500" colSpan={4}>Abhi koi run nahi.</td></tr>}
          </tbody>
        </table>
      </section>
    </div>
  );
}
