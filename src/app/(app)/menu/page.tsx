import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getT } from "@/lib/i18n";
import { NAV } from "@/components/Shell";
import { logout } from "@/app/actions/auth";

export default async function MenuPage() {
  const user = await requireUser();
  const t = await getT();
  return (
    <div className="mx-auto max-w-md space-y-2">
      {NAV.filter((n) => !n.manager || user.role !== "AGENT").map((n) => (
        <Link key={n.href} href={n.href} className="card flex items-center gap-3 p-4 text-sm font-medium">
          <span className="text-xl">{n.icon}</span>{t(n.label)}
        </Link>
      ))}
      <form action={logout}><button className="card w-full p-4 text-left text-sm font-medium text-rose-600">{t("Log out")}</button></form>
    </div>
  );
}
