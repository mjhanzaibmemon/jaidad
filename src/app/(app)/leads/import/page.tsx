import { requireUser } from "@/lib/auth";
import { importLeads } from "@/app/actions/leads";
import { Alert, PageHeader } from "@/components/ui";
import { Submit } from "@/components/client";

export default async function ImportLeads({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  await requireUser();
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Import leads (Excel / CSV)" subtitle="Purane register, Excel sheet ya Zameen/Facebook export se leads ek click mein laayein" />
      {sp.error && <Alert tone="error">{sp.error}</Alert>}
      <div className="card space-y-4 p-5">
        <ol className="list-decimal space-y-1 ps-5 text-sm text-slate-600">
          <li>Excel mein file ko <b>CSV</b> format mein save karein.</li>
          <li>Pehli row mein headings hon: <code className="rounded bg-slate-100 px-1">name, phone, source, area, purpose, budget, notes</code> (sirf name aur phone zaroori).</li>
          <li>Duplicate phone numbers apne aap skip ho jayenge; leads agents mein round-robin se baant di jayengi.</li>
        </ol>
        <form action={importLeads} className="flex flex-wrap items-center gap-3">
          <input type="file" name="file" accept=".csv,text/csv" required className="text-sm" />
          <Submit pendingText="Import ho raha hai…">Import</Submit>
        </form>
        <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
          <b>Example:</b><br />
          name,phone,source,area,purpose,budget,notes<br />
          Ahmed Raza,03001234567,Zameen,DHA Phase 6,BUY,3 crore,10 marla chahiye<br />
          Sana Malik,03211234567,Facebook,Bahria Town,RENT,80k,family ke liye ghar
        </div>
      </div>
    </div>
  );
}
