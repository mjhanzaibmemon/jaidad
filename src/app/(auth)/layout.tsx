import Link from "next/link";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-brand-50 via-white to-slate-100 px-4 py-10">
      <div className="w-full max-w-md">
        <Link href="/" className="mb-6 flex items-center justify-center gap-2">
          <img src="/icon.svg" alt="" className="h-10 w-10" />
          <span className="text-2xl font-extrabold text-slate-900">Jaidad OS</span>
        </Link>
        <div className="card p-6">{children}</div>
      </div>
    </div>
  );
}
