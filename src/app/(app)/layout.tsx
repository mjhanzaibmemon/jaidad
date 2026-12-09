import { requireUser, isManager } from "@/lib/auth";
import { getLang } from "@/lib/i18n";
import { db } from "@/lib/db";
import { Shell } from "@/components/Shell";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const lang = await getLang();
  const agg = await db.conversation.aggregate({
    where: { agencyId: user.agencyId, unread: { gt: 0 }, ...(isManager(user) ? {} : { assignedId: user.id }) },
    _sum: { unread: true },
  });
  return <Shell user={user} lang={lang} unread={agg._sum.unread ?? 0}>{children}</Shell>;
}
