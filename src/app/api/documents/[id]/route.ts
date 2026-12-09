import { db } from "@/lib/db";
import { getUser, isManager } from "@/lib/auth";
import { readStored } from "@/lib/documents";

// Authenticated download; files are never served from a public folder.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const doc = await db.document.findFirst({ where: { id, agencyId: user.agencyId } });
  if (!doc) return new Response("Not found", { status: 404 });
  if (!isManager(user) && doc.leadId) {
    const lead = await db.lead.findUnique({ where: { id: doc.leadId }, select: { assignedId: true } });
    if (lead?.assignedId !== user.id) return new Response("Forbidden", { status: 403 });
  }
  const buf = await readStored(doc.path);
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": doc.mime,
      "Content-Disposition": `${doc.mime.startsWith("image/") || doc.mime === "application/pdf" ? "inline" : "attachment"}; filename="${encodeURIComponent(doc.name)}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
