import Link from "next/link";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";

const FEATURES = [
  ["📥", "Har jagah ki leads ek jagah", "Zameen, Graana, OLX, Facebook, website aur walk-in — webhook ya CSV se. Duplicate number khud pakra jata hai, round-robin se agent ko."],
  ["💬", "WhatsApp-first", "Har lead aur property par tayyar Roman Urdu templates, ek click mein WhatsApp. Har message CRM mein log."],
  ["🔎", "Urdu / Roman Urdu search", "“DHA phase 6 mein 10 marla 3 crore se kam” likhein — system khud filter bana deta hai. AI ke saath aur bhi tez."],
  ["🔒", "Double-selling khatam", "Inventory lock: unit hold karein, waqt khatam par khud release. Token lete hi unit lock."],
  ["📅", "Qistein aur PDC", "Down payment, monthly/quarterly installments, balloting payment, cheque register, overdue aging aur WhatsApp reminders."],
  ["🌐", "Dealer marketplace", "Apni inventory doosre dealers se share karein, commission split tay karein — owner ka number kabhi share nahi hota."],
  ["🧮", "236C / 236K tax engine", "Date ke hisaab se sahi rate, filer/non-filer, stamp duty, PLRA fee, capital gains."],
  ["📄", "Bayana receipt & agreement", "Deal se seedha print-ready token receipt, agreement to sell aur account statement."],
  ["⚠️", "Illegal scheme warning", "Project ka legal status register — illegal list wali society ki har property par warning."],
  ["🛡️", "Data aapka", "Agent chhore to leads agency ke paas. Numbers masked. Kabhi bhi poora export."],
];

export default async function Landing() {
  if (await getUser()) redirect("/dashboard");
  return (
    <div className="bg-white">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4">
        <div className="flex items-center gap-2"><img src="/icon.svg" alt="" className="h-9 w-9" /><span className="text-xl font-extrabold">Jaidad OS</span></div>
        <div className="flex gap-2"><Link href="/login" className="btn-ghost">Login</Link><Link href="/signup" className="btn-primary">Free trial</Link></div>
      </header>
      <section className="mx-auto max-w-6xl px-5 pb-16 pt-10 text-center">
        <div className="mx-auto mb-4 inline-block rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">Pakistan ka pehla WhatsApp + Urdu + AI real estate CRM</div>
        <h1 className="mx-auto max-w-3xl text-4xl font-extrabold leading-tight text-slate-900 sm:text-5xl">Dealer se society tak — poora real estate business ek app mein</h1>
        <p className="mx-auto mt-4 max-w-2xl text-lg text-slate-600">Leads, inventory, plot files, qistein, PDC, dealer network, tax aur documents. Diary, Excel aur WhatsApp groups ki jagah ek system.</p>
        <div className="mt-6 flex justify-center gap-3"><Link href="/signup" className="btn-primary px-6 py-3 text-base">14 din free — card nahi chahiye</Link><Link href="/login" className="btn-ghost px-6 py-3 text-base">Demo dekhein</Link></div>
        {process.env.DEMO_MODE === "1" && <p className="mt-3 text-xs text-slate-500">Demo login: owner@demo.pk / demo1234</p>}
      </section>
      <section className="bg-slate-50 py-14">
        <div className="mx-auto grid max-w-6xl gap-4 px-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(([icon, title, body]) => (
            <div key={title} className="card p-5"><div className="text-2xl">{icon}</div><div className="mt-2 font-semibold">{title}</div><p className="mt-1 text-sm text-slate-600">{body}</p></div>
          ))}
        </div>
      </section>
      <section className="mx-auto max-w-6xl px-5 py-14">
        <h2 className="mb-6 text-center text-2xl font-bold">Saaf qeemat, koi chhupa kharcha nahi</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[["Solo", "1,999", "1 user"], ["Agency 5", "9,999", "5 users"], ["Agency 15", "24,999", "15 users"], ["Unlimited", "44,999", "Unlimited users"]].map(([n, p, u]) => (
            <div key={n} className="card p-5 text-center"><div className="font-semibold">{n}</div><div className="mt-1 text-3xl font-extrabold text-brand-700">Rs {p}</div><div className="text-xs text-slate-500">per month · {u}</div></div>
          ))}
        </div>
        <p className="mt-4 text-center text-sm text-slate-500">Saal bhar ki payment par 2 mahine free · Builders/societies: per file pricing · WhatsApp messages credits mein</p>
      </section>
      <footer className="border-t py-6 text-center text-xs text-slate-400">© {new Date().getFullYear()} Jaidad OS</footer>
    </div>
  );
}
