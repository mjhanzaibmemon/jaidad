import { db } from "@/lib/db";
import { requireManager } from "@/lib/auth";
import { getT } from "@/lib/i18n";
import { addUser, toggleUser } from "@/app/actions/team";
import { dateLabel } from "@/lib/format";
import { Alert, Field, PageHeader, Select } from "@/components/ui";
import { Submit } from "@/components/client";

export default async function Team({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const user = await requireManager();
  const t = await getT();
  const users = await db.user.findMany({ where: { agencyId: user.agencyId }, orderBy: { createdAt: "asc" }, include: { _count: { select: { leads: true, deals: true } } } });
  return (
    <div className="space-y-5">
      <PageHeader title={t("Team")} subtitle="Agent chhor kar jaye to us ki open leads apne aap manager ko wapas aa jati hain — data agency ka hai." />
      {sp.error && <Alert tone="error">{sp.error}</Alert>}
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[640px]">
          <thead className="bg-slate-50"><tr><th className="th">Name</th><th className="th">Role</th><th className="th">Leads</th><th className="th">Deals</th><th className="th">Joined</th><th className="th"></th></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className={`border-t border-slate-100 ${u.active ? "" : "opacity-50"}`}>
                <td className="td"><div className="font-medium">{u.name}</div><div className="text-xs text-slate-500">{u.email} {u.phone && "· " + u.phone}</div></td>
                <td className="td text-xs">{u.role}</td>
                <td className="td">{u._count.leads}</td>
                <td className="td">{u._count.deals}</td>
                <td className="td text-xs">{dateLabel(u.createdAt)}</td>
                <td className="td">{u.role !== "OWNER" && u.id !== user.id && <form action={toggleUser.bind(null, u.id)}><Submit className="btn-ghost px-2 py-1 text-xs">{u.active ? "Deactivate" : "Activate"}</Submit></form>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <section className="card p-4">
        <h2 className="mb-3 font-semibold">+ Team member add karein</h2>
        <form action={addUser} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Field label="Name"><input name="name" required className="input" /></Field>
          <Field label="Email (login)"><input name="email" type="email" required className="input" /></Field>
          <Field label="Mobile"><input name="phone" className="input" /></Field>
          <Field label="Role"><Select name="role" options={[["AGENT", "Agent"], ["MANAGER", "Manager"]]} /></Field>
          <Field label="Password (8+)"><input name="password" type="text" minLength={8} required className="input" /></Field>
          <Submit className="btn-primary sm:col-span-2 lg:col-span-5">Add member</Submit>
        </form>
      </section>
    </div>
  );
}
