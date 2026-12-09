import Link from "next/link";

const TABS = [
  ["/accounts", "Overview & reports"],
  ["/accounts/expenses", "Kharche (expenses)"],
  ["/accounts/journal", "Journal"],
  ["/accounts/chart", "Chart of accounts"],
] as const;

export function AccountsNav({ active }: { active: string }) {
  return (
    <div className="mb-4 flex flex-wrap gap-1.5">
      {TABS.map(([href, label]) => (
        <Link key={href} href={href} className={`badge px-3 py-1.5 text-xs ${active === href ? "bg-slate-800 text-white" : "bg-white text-slate-700 ring-1 ring-slate-200"}`}>{label}</Link>
      ))}
    </div>
  );
}
