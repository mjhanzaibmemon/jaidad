import { headers } from "next/headers";
import { db } from "@/lib/db";
import { requireManager } from "@/lib/auth";
import { getT } from "@/lib/i18n";
import { rotateApiKey, updateAgency } from "@/app/actions/team";
import { updatePaymentSettings } from "@/app/actions/portal";
import { saveWhatsAppSettings } from "@/app/actions/inbox";
import { saveSmtp } from "@/app/actions/automations";
import { emailConfigured } from "@/lib/email";
import { isConnected } from "@/lib/whatsapp";
import { aiEnabled, aiProviderLabel } from "@/lib/ai";
import { CITIES, dateLabel } from "@/lib/format";
import { Field, PageHeader, Select } from "@/components/ui";
import { CopyButton, Submit } from "@/components/client";

const PLANS = [
  { code: "SOLO", name: "Solo", price: "Rs 1,999", users: "1 user", features: "Leads, inventory, deals, WhatsApp templates, tax calculator" },
  { code: "AGENCY5", name: "Agency 5", price: "Rs 9,999", users: "5 users", features: "+ Round-robin, marketplace, collections, CSV import, webhooks" },
  { code: "AGENCY15", name: "Agency 15", price: "Rs 24,999", users: "15 users", features: "+ AI search/listings/replies, projects & bulk plots, reports" },
  { code: "UNLIMITED", name: "Unlimited", price: "Rs 44,999", users: "Unlimited", features: "+ Priority support, multi-branch (coming), API" },
];

export default async function Settings({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const user = await requireManager();
  const t = await getT();
  const agency = (await db.agency.findUnique({ where: { id: user.agencyId } }))!;
  const h = await headers();
  const base = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  const hook = `${base}/api/webhooks/leads`;
  const sent = await db.message.count({ where: { agencyId: user.agencyId, direction: "OUT", createdAt:{ gte: new Date(new Date().getFullYear(), new Date().getMonth(), 1) } } });
  const curl = `curl -X POST ${hook} -H "x-api-key: ${agency.apiKey}" -H "Content-Type: application/json" -d '{"name":"Ali Khan","phone":"03001234567","source":"ZAMEEN","message":"10 marla DHA Phase 6 plot chahiye, 3 crore budget"}'`;

  return (
    <div className="space-y-5">
      <PageHeader title={t("Settings")} />
      {sp.err && <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800">{sp.err}</div>}
      <section className="card p-4">
        <h2 className="mb-3 font-semibold">🏢 Agency profile</h2>
        <form action={updateAgency} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Name"><input name="name" defaultValue={agency.name} className="input" /></Field>
          <Field label="City"><Select name="city" options={CITIES} defaultValue={agency.city} /></Field>
          <Field label="Phone"><input name="phone" defaultValue={agency.phone ?? ""} className="input" /></Field>
          <Field label="Address" className="sm:col-span-2"><input name="address" defaultValue={agency.address ?? ""} className="input" /></Field>
          <Field label="FBR DNFBP registration #"><input name="dnfbpNumber" defaultValue={agency.dnfbpNumber ?? ""} className="input" /></Field>
          <label className="flex items-center gap-2 text-sm sm:col-span-3"><input type="checkbox" name="maskNumbers" defaultChecked={agency.maskNumbers} /> Agents se client aur owner ke numbers chhupayein (lead list aur export mein masked)</label>
          <Submit className="btn-primary sm:col-span-3">Save</Submit>
        </form>
      </section>

      <section className="card p-4">
        <h2 className="mb-1 font-semibold">💳 Buyer payments (buyer portal par dikhte hain)</h2>
        <p className="mb-3 text-sm text-slate-600">Buyer inhi accounts mein qist bhejega aur portal par transaction ID / screenshot submit karega; aap Collections mein approve karenge. Raast free aur instant hai — zaroor add karein.</p>
        <form action={updatePaymentSettings} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Bank name"><input name="bankName" defaultValue={agency.bankName ?? ""} className="input" placeholder="Meezan Bank" /></Field>
          <Field label="Account title"><input name="bankTitle" defaultValue={agency.bankTitle ?? ""} className="input" placeholder={agency.name} /></Field>
          <Field label="IBAN"><input name="iban" defaultValue={agency.iban ?? ""} className="input" placeholder="PK36MEZN0000000000000000" /></Field>
          <Field label="Raast ID (mobile number / alias)"><input name="raastId" defaultValue={agency.raastId ?? ""} className="input" placeholder="03xx-xxxxxxx" /></Field>
          <Field label="JazzCash account"><input name="jazzcashNumber" defaultValue={agency.jazzcashNumber ?? ""} className="input" /></Field>
          <Field label="Easypaisa account"><input name="easypaisaNumber" defaultValue={agency.easypaisaNumber ?? ""} className="input" /></Field>
          <Field label="Buyers ke liye note (optional)" className="sm:col-span-2 lg:col-span-3"><textarea name="paymentNote" rows={2} defaultValue={agency.paymentNote ?? ""} className="input" placeholder="e.g. Cheque 'Al-Noor Estate' ke naam. Cash sirf office mein receipt ke saath." /></Field>
          <Submit className="btn-primary sm:col-span-2 lg:col-span-3">Save payment details</Submit>
        </form>
        <p className="mt-2 text-xs text-slate-500">Card / JazzCash online checkout (PayFast, Safepay) ke liye merchant account chahiye — woh agla qadam hai. Tab tak ye manual-verify flow bina kisi fee ke chalta hai.</p>
      </section>

      <section className="card p-4">
        <h2 className="mb-1 font-semibold">🔌 Lead webhook (Zameen, Graana, OLX, Facebook Lead Ads, website)</h2>
        <p className="mb-3 text-sm text-slate-600">Koi bhi form, Zapier/Make, ya Facebook Lead Ads is URL par JSON bhej de — lead seconds mein CRM mein, round-robin se agent ko assign, aur requirement apne aap message se nikal li jati hai.</p>
        <div className="grid gap-2 text-sm">
          <div className="flex flex-wrap items-center gap-2"><span className="w-20 text-slate-500">URL</span><code className="rounded bg-slate-100 px-2 py-1">{hook}</code><CopyButton text={hook} /></div>
          <div className="flex flex-wrap items-center gap-2"><span className="w-20 text-slate-500">API key</span><code className="rounded bg-slate-100 px-2 py-1">{agency.apiKey}</code><CopyButton text={agency.apiKey} /><form action={rotateApiKey}><Submit className="btn-ghost text-xs">Rotate</Submit></form></div>
          <details><summary className="cursor-pointer text-brand-700">Test command</summary><pre className="mt-2 overflow-x-auto rounded bg-slate-900 p-3 text-xs text-slate-100">{curl}</pre></details>
        </div>
      </section>

      <section id="email" className="card p-4 text-sm">
        <h2 className="mb-1 font-semibold">📧 Email (proposals, follow-ups, calendar invites)</h2>
        <p className="mb-3 text-slate-600">Status: {emailConfigured(agency) ? <b className="text-emerald-700">✅ {agency.smtpUser}</b> : <b>⚪ Demo — emails record hoti hain, bheji nahi jatin</b>}. Gmail / Google Workspace: smtp.gmail.com, port 587, aur Google account ka &quot;App password&quot;. Outlook: smtp.office365.com, 587.</p>
        {sp.email && <div className={`mb-2 rounded-lg px-3 py-2 ${sp.email === "ok" ? "bg-emerald-50 text-emerald-800" : sp.email === "demo" ? "bg-amber-50 text-amber-800" : "bg-rose-50 text-rose-800"}`}>{sp.email === "ok" ? "Test email bhej di gayi ✅" : sp.email === "demo" ? "SMTP set nahi — test email sirf record hui." : `Test fail: ${sp.email}`}</div>}
        <form action={saveSmtp} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Field label="SMTP host"><input name="smtpHost" defaultValue={agency.smtpHost ?? ""} className="input" placeholder="smtp.gmail.com" /></Field>
          <Field label="Port"><input name="smtpPort" type="number" defaultValue={agency.smtpPort} className="input" /></Field>
          <Field label="Username"><input name="smtpUser" defaultValue={agency.smtpUser ?? ""} className="input" placeholder="sales@agency.pk" /></Field>
          <Field label={`Password ${agency.smtpPassEnc ? "(saved)" : ""}`}><input name="smtpPass" type="password" autoComplete="off" placeholder={agency.smtpPassEnc ? "••••••" : "app password"} className="input" /></Field>
          <Field label="From name"><input name="smtpFrom" defaultValue={agency.smtpFrom ?? ""} className="input" placeholder={`${agency.name} <sales@agency.pk>`} /></Field>
          <label className="flex items-center gap-2"><input type="checkbox" name="test" /> Save ke baad mujhe test email bhejein</label>
          {emailConfigured(agency) && <label className="flex items-center gap-2 text-rose-600"><input type="checkbox" name="clear" /> Remove</label>}
          <Submit className="btn-primary sm:col-span-2 lg:col-span-5">Save email settings</Submit>
        </form>
      </section>

      <section id="whatsapp" className="card p-4 text-sm">
        <h2 className="mb-1 font-semibold">💬 WhatsApp Business API & 🤖 AI assistant</h2>
        <p className="mb-3 text-slate-600">
          Status: {isConnected(agency) ? <b className="text-emerald-700">✅ Connected {agency.waDisplayNumber ?? ""}</b> : <b>⚪ Demo mode</b>} · Credits <b>{agency.waCredits}</b> · Is mahine {sent} messages ·
          AI: {aiEnabled() ? <b className="text-emerald-700">{aiProviderLabel()} on</b> : <span>rule-based (DEEPSEEK_API_KEY nahi)</span>}
        </p>
        <form action={saveWhatsAppSettings} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Phone number ID (Meta → WhatsApp → API setup)"><input name="waPhoneNumberId" defaultValue={agency.waPhoneNumberId ?? ""} className="input" /></Field>
          <Field label={`Permanent access token ${agency.waTokenEnc ? "(saved — naya likhein to badlega)" : ""}`}><input name="waToken" type="password" autoComplete="off" placeholder={agency.waTokenEnc ? "••••••••" : "EAAG…"} className="input" /></Field>
          <Field label="Display number"><input name="waDisplayNumber" defaultValue={agency.waDisplayNumber ?? ""} className="input" placeholder="+92 300 1234567" /></Field>
          <Field label="Reminder template name ({{1}} naam, {{2}} qist, {{3}} raqam, {{4}} date, {{5}} link)"><input name="waTemplateReminder" defaultValue={agency.waTemplateReminder ?? ""} className="input" placeholder="installment_reminder" /></Field>
          <Field label="Follow-up template name ({{1}} naam)"><input name="waTemplateFollowup" defaultValue={agency.waTemplateFollowup ?? ""} className="input" placeholder="lead_followup" /></Field>
          <Field label="Template language code"><input name="waTemplateLang" defaultValue={agency.waTemplateLang} className="input" placeholder="en / ur" /></Field>
          <label className="flex items-center gap-2 sm:col-span-1"><input type="checkbox" name="aiAutoReply" defaultChecked={agency.aiAutoReply} /> 🤖 AI naye WhatsApp messages ka khud jawab de</label>
          <Field label="AI kitne replies tak (phir agent)"><input name="aiMaxReplies" type="number" min={1} max={30} defaultValue={agency.aiMaxReplies} className="input" /></Field>
          <Field label="AI ke liye hidayat (optional)"><input name="aiTone" defaultValue={agency.aiTone ?? ""} className="input" placeholder="e.g. Hamesha 'Sahab' kahein; Sunday office band" /></Field>
          {isConnected(agency) && <label className="flex items-center gap-2 text-rose-600"><input type="checkbox" name="disconnect" /> Disconnect WhatsApp</label>}
          <Submit className="btn-primary sm:col-span-2 lg:col-span-3">Save WhatsApp & AI</Submit>
        </form>
        <details className="mt-3 text-slate-600">
          <summary className="cursor-pointer text-brand-700">Meta se connect kaise karein</summary>
          <ol className="mt-2 list-decimal space-y-1 ps-5 text-xs">
            <li>business.facebook.com par Meta Business account aur WhatsApp Business Account banayein; number verify karein.</li>
            <li>Platform admin server ke .env mein WHATSAPP_VERIFY_TOKEN aur WHATSAPP_APP_SECRET set kare.</li>
            <li>Meta app → WhatsApp → Configuration mein webhook URL: <code className="rounded bg-slate-100 px-1">{base}/api/whatsapp/webhook</code> aur wahi verify token; &quot;messages&quot; field subscribe karein.</li>
            <li>System user ka permanent token aur Phone number ID upar save karein (token encrypted store hota hai).</li>
            <li>Reminder/follow-up templates Meta mein &quot;Utility&quot; category mein approve karwa kar unke naam upar likhein.</li>
          </ol>
          <p className="mt-2 text-xs">Kharcha: Meta Pakistan mein template message ~$0.015 (utility) / ~$0.047 (marketing) leta hai; customer ke message ke 24 ghante ke andar jawab pehle 1000/mahina free. Is liye har charge hone wala message 1 credit kaat-ta hai.</p>
        </details>
      </section>

      <section className="card p-4">
        <h2 className="mb-1 font-semibold">💳 Plan</h2>
        <p className="mb-3 text-sm text-slate-600">Current: <b>{agency.plan}</b>{agency.trialEndsAt && agency.plan === "TRIAL" ? ` · trial ends ${dateLabel(agency.trialEndsAt)}` : ""}. Saal bhar ki payment par 2 mahine free. Payment: Raast, JazzCash, Easypaisa, bank transfer.</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {PLANS.map((p) => (
            <div key={p.code} className={`rounded-xl border p-3 ${agency.plan === p.code ? "border-brand-500 bg-brand-50" : "border-slate-200"}`}>
              <div className="font-semibold">{p.name}</div>
              <div className="text-xl font-extrabold text-brand-700">{p.price}<span className="text-xs font-normal text-slate-500">/mo</span></div>
              <div className="text-xs text-slate-500">{p.users}</div>
              <div className="mt-1 text-xs text-slate-600">{p.features}</div>
            </div>
          ))}
        </div>
      </section>

      <section className="card p-4 text-sm">
        <h2 className="mb-1 font-semibold">📦 Data ownership</h2>
        <p className="text-slate-600">Aapka data aapka hai. Kabhi bhi poora export karein: <a href="/api/export?type=leads" className="text-brand-700 underline">Leads CSV</a> · <a href="/api/export?type=properties" className="text-brand-700 underline">Inventory CSV</a> · <a href="/api/export?type=payments" className="text-brand-700 underline">Payments CSV</a></p>
      </section>
    </div>
  );
}
