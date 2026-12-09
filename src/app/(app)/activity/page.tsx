import { db } from "@/lib/db";
import { requireManager } from "@/lib/auth";
import { getT } from "@/lib/i18n";
import { PageHeader } from "@/components/ui";

export default async function ActivityLog() {
  const user = await requireManager();
  const t = await getT();
  const logs = await db.auditLog.findMany({ where: { agencyId: user.agencyId }, orderBy: { createdAt: "desc" }, take: 300 });
  return (
    <div>
      <PageHeader title={t("Activity log")} subtitle="Kis ne kya kab kiya — har create, edit, delete, payment aur export ka record" />
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[640px]">
          <thead className="bg-slate-50"><tr><th className="th">Time</th><th className="th">User</th><th className="th">Action</th><th className="th">Entity</th><th className="th">Detail</th></tr></thead>
          <tbody>
            {logs.map((l) => (
              <tr key={l.id} className="border-t border-slate-100 text-sm">
                <td className="td text-xs">{l.createdAt.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}</td>
                <td className="td">{l.userName ?? "System"}</td>
                <td className="td text-xs font-semibold">{l.action}</td>
                <td className="td text-xs">{l.entity}</td>
                <td className="td text-xs text-slate-600">{l.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
