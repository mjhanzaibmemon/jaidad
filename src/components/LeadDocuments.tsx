import { db } from "@/lib/db";
import { DOC_KINDS } from "@/lib/documents";
import { deleteDocument, reprocessDocument, uploadDocument } from "@/app/actions/documents";
import { dateLabel } from "@/lib/format";
import { ConfirmButton, Submit } from "@/components/client";

type Field = { key: string; label: string; value: string | null; confidence: number; source: string | null };
const j = <T,>(s: string | null, d: T): T => { try { return s ? (JSON.parse(s) as T) : d; } catch { return d; } };
const STATUS: Record<string, string> = { DONE: "bg-emerald-100 text-emerald-700", PROCESSING: "bg-sky-100 text-sky-700", NEEDS_OCR: "bg-amber-100 text-amber-800", FAILED: "bg-rose-100 text-rose-700", UPLOADED: "bg-slate-100 text-slate-600" };

export async function LeadDocuments({ leadId, error }: { leadId: string; error?: string }) {
  const docs = await db.document.findMany({ where: { leadId }, orderBy: { createdAt: "desc" } });
  return (
    <section id="docs" className="card p-4">
      <h2 className="mb-1 font-semibold">📄 Documents & AI extraction</h2>
      <p className="mb-3 text-xs text-slate-500">CNIC, fard, allotment letter, agreement ya client ki requirement (PDF / Word / TXT). AI key details nikalta hai, summary banata hai, missing maloomat batata hai, aur lead ke khali fields bhar deta hai. Har value ke saath document ka hawala hota hai — bharose se pehle check karein.</p>
      {error && <div className="mb-2 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</div>}
      <form action={uploadDocument.bind(null, leadId)} className="mb-4 flex flex-wrap items-center gap-2">
        <input type="file" name="files" multiple required accept=".pdf,.docx,.txt,image/png,image/jpeg,image/webp" className="text-sm" />
        <select name="kind" className="input w-48 py-1.5 text-sm" defaultValue="AUTO">
          <option value="AUTO">Type: khud pehchanein</option>
          {Object.entries(DOC_KINDS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <Submit className="btn-primary" pendingText="AI parh raha hai…">Upload & process</Submit>
      </form>
      <div className="space-y-3">
        {docs.map((d) => {
          const fields = j<Field[]>(d.fields, []);
          const missing = j<string[]>(d.missing, []);
          const flags = j<string[]>(d.flags, []);
          return (
            <div key={d.id} className="rounded-lg border border-slate-200 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <a href={`/api/documents/${d.id}`} target="_blank" rel="noreferrer" className="font-medium text-brand-700 hover:underline">{d.name}</a>
                <span className="flex items-center gap-1.5 text-xs">
                  <span className="badge bg-slate-100 text-slate-700">{DOC_KINDS[d.kind]?.label ?? d.kind}</span>
                  <span className={`badge ${STATUS[d.status]}`}>{d.status === "NEEDS_OCR" ? "Scan — OCR chahiye" : d.status.toLowerCase()}</span>
                  <span className="text-slate-400">{dateLabel(d.createdAt)} · {d.uploadedBy}</span>
                </span>
              </div>
              {d.summary && <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{d.summary}</p>}
              {fields.length > 0 && (
                <table className="mt-2 w-full text-xs">
                  <tbody>
                    {fields.map((f) => (
                      <tr key={f.key} className="border-t border-slate-50 align-top">
                        <td className="w-40 py-1 text-slate-500">{f.label}</td>
                        <td className="py-1 font-medium">{f.value ?? <span className="text-slate-400">—</span>}</td>
                        <td className="w-16 py-1 text-right"><span className={f.confidence >= 0.85 ? "text-emerald-600" : f.confidence >= 0.6 ? "text-amber-600" : "text-rose-600"}>{Math.round(f.confidence * 100)}%</span></td>
                        <td className="hidden py-1 ps-2 italic text-slate-400 sm:table-cell">{f.source ? `“${f.source}”` : ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {missing.length > 0 && <div className="mt-2 text-xs text-amber-800">⚠ Missing: {missing.join(", ")}</div>}
              {flags.length > 0 && <div className="mt-1 text-xs font-medium text-rose-700">🚩 {flags.join(" · ")}</div>}
              {d.error && <div className="mt-1 text-xs text-rose-600">{d.error}</div>}
              <div className="mt-2 flex gap-3 text-xs">
                <form action={reprocessDocument.bind(null, d.id)}><button className="text-brand-700 hover:underline">↻ Dobara process</button></form>
                <form action={deleteDocument.bind(null, d.id)}><ConfirmButton message="Document delete karein?" className="text-rose-600 hover:underline">Delete</ConfirmButton></form>
              </div>
            </div>
          );
        })}
        {docs.length === 0 && <p className="text-sm text-slate-500">Abhi koi document nahi.</p>}
      </div>
    </section>
  );
}
