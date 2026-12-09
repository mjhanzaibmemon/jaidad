import { db } from "@/lib/db";
import { getUser } from "@/lib/auth";
import { buildIcs } from "@/lib/email";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const t = await db.task.findFirst({ where: { id, agencyId: user.agencyId } });
  if (!t) return new Response("Not found", { status: 404 });
  const ics = buildIcs({ uid: t.id, start: t.dueAt, end: new Date(t.dueAt.getTime() + 3600_000), title: t.title });
  return new Response(ics, { headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": `attachment; filename="visit-${t.id}.ics"` } });
}
