import Link from "next/link";
import type { SessionUser } from "@/lib/auth";
import { logout, setLang } from "@/app/actions/auth";
import type { Lang } from "@/lib/i18n";
import { translator } from "@/lib/i18n";

type NavItem = { href: string; label: string; icon: string; manager?: boolean; section?: string };
const NAV: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: "📊", section: "Sales" },
  { href: "/inbox", label: "Inbox", icon: "💬" },
  { href: "/leads", label: "Leads", icon: "👥" },
  { href: "/leads/pipeline", label: "Pipeline", icon: "🧭" },
  { href: "/inventory", label: "Inventory", icon: "🏘️" },
  { href: "/projects", label: "Projects", icon: "🗺️" },
  { href: "/proposals", label: "Proposals", icon: "📝" },
  { href: "/deals", label: "Deals", icon: "🤝" },
  { href: "/collections", label: "Collections", icon: "💰" },
  { href: "/marketplace", label: "Marketplace", icon: "🌐" },
  { href: "/society", label: "Society", icon: "🏛️", section: "ERP" },
  { href: "/rentals", label: "Rentals", icon: "🔑" },
  { href: "/construction", label: "Construction", icon: "🏗️", manager: true },
  { href: "/accounts", label: "Accounts", icon: "📒", manager: true },
  { href: "/hr", label: "HR & payroll", icon: "🧾", manager: true },
  { href: "/compliance", label: "Compliance", icon: "🛡️" },
  { href: "/tools/tax", label: "Tax calculator", icon: "🧮" },
  { href: "/automations", label: "Automations", icon: "⚡", manager: true, section: "Admin" },
  { href: "/team", label: "Team", icon: "🧑‍💼", manager: true },
  { href: "/settings", label: "Settings", icon: "⚙️", manager: true },
  { href: "/activity", label: "Activity log", icon: "📜", manager: true },
];

const MOBILE = ["/dashboard", "/inbox", "/leads", "/inventory", "/collections"];

export function Shell({ user, lang, unread = 0, children }: { user: SessionUser; lang: Lang; unread?: number; children: React.ReactNode }) {
  const t = translator(lang);
  const nav = NAV.filter((n) => !n.manager || user.role !== "AGENT");
  return (
    <div className="min-h-screen md:flex">
      <aside className="no-print sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-e border-slate-200 bg-white md:flex">
        <Link href="/dashboard" className="flex items-center gap-2 px-5 py-4">
          <img src="/icon.svg" alt="" className="h-8 w-8" />
          <div>
            <div className="text-base font-extrabold text-slate-900">Jaidad OS</div>
            <div className="max-w-36 truncate text-[11px] text-slate-500">{user.agencyName}</div>
          </div>
        </Link>
        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 pb-3">
          {nav.map((n) => (
            <div key={n.href}>
            {n.section && <div className="px-3 pb-1 pt-3 text-[10px] font-bold uppercase tracking-wider text-slate-400">{n.section}</div>}
            <Link href={n.href} className="flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-sm text-slate-700 hover:bg-brand-50 hover:text-brand-700">
              <span className="w-5 text-center">{n.icon}</span>
              {t(n.label)}
              {n.href === "/inbox" && unread > 0 && <span className="ms-auto rounded-full bg-[#25D366] px-1.5 text-[10px] font-bold text-white">{unread}</span>}
            </Link>
            </div>
          ))}
        </nav>
        <div className="border-t border-slate-100 p-3 text-xs text-slate-500">
          <Link href="/account" className="font-medium text-slate-700 hover:text-brand-700">{user.name} ⚙</Link>
          <div>{user.role.toLowerCase()} · {user.email}</div>
          <form action={logout} className="mt-2">
            <button className="text-rose-600 hover:underline">{t("Log out")}</button>
          </form>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-20 flex items-center gap-2 border-b border-slate-200 bg-white/90 px-3 py-2.5 backdrop-blur md:px-6">
          <Link href="/dashboard" className="md:hidden"><img src="/icon.svg" alt="Jaidad" className="h-8 w-8" /></Link>
          <form action="/search" className="flex flex-1 items-center gap-2">
            <input name="q" placeholder={t("Ask in Urdu or English…") + "  e.g. DHA phase 6 10 marla 3 crore se kam"} className="input max-w-2xl" />
            <button className="btn-primary hidden sm:inline-flex">🔎 {t("Search")}</button>
          </form>
          <form action={setLang}>
            <input type="hidden" name="lang" value={lang === "ur" ? "en" : "ur"} />
            <button className="btn-ghost px-2.5" title="Language">{lang === "ur" ? "EN" : "اردو"}</button>
          </form>
          <Link href="/leads/new" className="btn-primary hidden lg:inline-flex">+ {t("New lead")}</Link>
        </header>

        <main className="flex-1 px-3 py-5 pb-24 md:px-6 md:pb-8">{children}</main>

        <nav className="no-print fixed inset-x-0 bottom-0 z-30 grid grid-cols-6 border-t border-slate-200 bg-white md:hidden">
          {nav.filter((n) => MOBILE.includes(n.href)).map((n) => (
            <Link key={n.href} href={n.href} className="flex flex-col items-center py-2 text-[10px] text-slate-600">
              <span className="text-lg">{n.icon}</span>
              {t(n.label)}
            </Link>
          ))}
          <Link href="/menu" className="flex flex-col items-center py-2 text-[10px] text-slate-600"><span className="text-lg">☰</span>More</Link>
        </nav>
      </div>
    </div>
  );
}

export { NAV };
