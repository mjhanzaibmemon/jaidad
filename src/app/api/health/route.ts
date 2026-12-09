import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

// Used by Docker healthcheck / uptime monitors. No secrets, no data.
export async function GET() {
  const started = Date.now();
  try {
    await db.$queryRaw`SELECT 1`;
    return Response.json({ ok: true, db: "up", ms: Date.now() - started });
  } catch {
    return Response.json({ ok: false, db: "down" }, { status: 503 });
  }
}
