import { timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import { runDailyJobs } from "@/lib/jobs";

// Call once a day:  curl -H "Authorization: Bearer $CRON_SECRET" https://your-app/api/cron/daily
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const got = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const ok = secret && got.length === secret.length && timingSafeEqual(Buffer.from(got), Buffer.from(secret));
  if (!ok) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const started = Date.now();
  const report = await runDailyJobs();
  return NextResponse.json({ ok: true, ms: Date.now() - started, report });
}
