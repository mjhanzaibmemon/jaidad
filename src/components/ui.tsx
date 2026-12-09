import Link from "next/link";
import { label } from "@/lib/format";

const COLORS: Record<string, string> = {
  NEW: "bg-sky-100 text-sky-700",
  CONTACTED: "bg-indigo-100 text-indigo-700",
  VISIT: "bg-violet-100 text-violet-700",
  NEGOTIATION: "bg-amber-100 text-amber-800",
  TOKEN: "bg-orange-100 text-orange-700",
  WON: "bg-emerald-100 text-emerald-700",
  LOST: "bg-slate-200 text-slate-600",
  HOT: "bg-rose-100 text-rose-700",
  WARM: "bg-amber-100 text-amber-700",
  COLD: "bg-sky-100 text-sky-700",
  AVAILABLE: "bg-emerald-100 text-emerald-700",
  HOLD: "bg-amber-100 text-amber-800",
  SOLD: "bg-slate-200 text-slate-700",
  RENTED: "bg-slate-200 text-slate-700",
  OFF_MARKET: "bg-slate-100 text-slate-500",
  BAYANA: "bg-orange-100 text-orange-700",
  DOCS: "bg-indigo-100 text-indigo-700",
  NDC: "bg-violet-100 text-violet-700",
  TRANSFER: "bg-sky-100 text-sky-700",
  COMPLETE: "bg-emerald-100 text-emerald-700",
  CANCELLED: "bg-slate-200 text-slate-600",
  DUE: "bg-sky-100 text-sky-700",
  PARTIAL: "bg-amber-100 text-amber-800",
  PAID: "bg-emerald-100 text-emerald-700",
  OVERDUE: "bg-rose-100 text-rose-700",
  PENDING: "bg-amber-100 text-amber-800",
  CLEARED: "bg-emerald-100 text-emerald-700",
  BOUNCED: "bg-rose-100 text-rose-700",
  DEPOSITED: "bg-sky-100 text-sky-700",
  APPROVED: "bg-emerald-100 text-emerald-700",
  ILLEGAL: "bg-rose-600 text-white",
  UNKNOWN: "bg-slate-100 text-slate-600",
  ACCEPTED: "bg-emerald-100 text-emerald-700",
  REJECTED: "bg-slate-200 text-slate-600",
};

export function Badge({ value, className = "" }: { value: string | null | undefined; className?: string }) {
  if (!value) return null;
  return <span className={`badge ${COLORS[value] ?? "bg-slate-100 text-slate-600"} ${className}`}>{label(value)}</span>;
}

export function Stat({ title, value, hint, href, tone = "default" }: { title: string; value: React.ReactNode; hint?: string; href?: string; tone?: "default" | "warn" | "good" | "bad" }) {
  const toneCls = { default: "text-slate-900", warn: "text-amber-600", good: "text-emerald-600", bad: "text-rose-600" }[tone];
  const body = (
    <div className="card p-4 transition hover:shadow-md">
      <div className="text-xs font-medium text-slate-500">{title}</div>
      <div className={`mt-1 text-2xl font-bold ${toneCls}`}>{value}</div>
      {hint && <div className="mt-0.5 text-xs text-slate-400">{hint}</div>}
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="h1">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="card flex flex-col items-center gap-2 p-10 text-center">
      <div className="text-3xl">🗂️</div>
      <div className="font-semibold text-slate-700">{title}</div>
      {children && <div className="text-sm text-slate-500">{children}</div>}
    </div>
  );
}

export function Alert({ tone = "info", children }: { tone?: "info" | "error" | "ok" | "warn"; children: React.ReactNode }) {
  const cls = {
    info: "border-sky-200 bg-sky-50 text-sky-800",
    error: "border-rose-200 bg-rose-50 text-rose-800",
    ok: "border-emerald-200 bg-emerald-50 text-emerald-800",
    warn: "border-amber-200 bg-amber-50 text-amber-900",
  }[tone];
  return <div className={`mb-4 rounded-lg border px-4 py-2.5 text-sm ${cls}`}>{children}</div>;
}

export function Field({ label: l, children, className = "" }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="label">{l}</span>
      {children}
    </label>
  );
}

export function Select({ name, options, defaultValue, className = "input", required }: { name: string; options: readonly (string | [string, string])[]; defaultValue?: string | null; className?: string; required?: boolean }) {
  return (
    <select name={name} defaultValue={defaultValue ?? undefined} className={className} required={required}>
      {options.map((o) => {
        const [v, t] = Array.isArray(o) ? o : [o, o === "" ? "—" : label(o)];
        return <option key={v} value={v}>{t}</option>;
      })}
    </select>
  );
}
