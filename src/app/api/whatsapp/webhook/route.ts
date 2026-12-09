import { createHmac, timingSafeEqual } from "crypto";
import { after, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleInbound } from "@/lib/bot";
import { applyStatus } from "@/lib/whatsapp";

// One Meta app webhook for all agencies; messages are routed by phone_number_id.
// Env: WHATSAPP_VERIFY_TOKEN (any secret string you also type in Meta), WHATSAPP_APP_SECRET (Meta app secret).

export async function GET(req: Request) {
  const u = new URL(req.url);
  const ok = u.searchParams.get("hub.mode") === "subscribe" && process.env.WHATSAPP_VERIFY_TOKEN && u.searchParams.get("hub.verify_token") === process.env.WHATSAPP_VERIFY_TOKEN;
  return ok ? new Response(u.searchParams.get("hub.challenge") ?? "", { status: 200 }) : new Response("Forbidden", { status: 403 });
}

function validSignature(raw: string, header: string | null) {
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret) return process.env.NODE_ENV !== "production"; // dev convenience only
  if (!header?.startsWith("sha256=")) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(raw).digest("hex"));
  const got = Buffer.from(header.slice(7));
  return expected.length === got.length && timingSafeEqual(expected, got);
}

type WaValue = {
  metadata?: { phone_number_id?: string };
  contacts?: { wa_id?: string; profile?: { name?: string } }[];
  messages?: { from: string; id: string; type: string; text?: { body?: string }; button?: { text?: string }; interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } } }[];
  statuses?: { id: string; status: string; errors?: { title?: string }[] }[];
};

export async function POST(req: Request) {
  const raw = await req.text();
  if (!validSignature(raw, req.headers.get("x-hub-signature-256"))) return new Response("Bad signature", { status: 401 });
  let body: { entry?: { changes?: { value?: WaValue }[] }[] };
  try { body = JSON.parse(raw); } catch { return new Response("Bad JSON", { status: 400 }); }

  // Acknowledge immediately; Meta retries slow webhooks. Do the work after responding.
  after(async () => {
    for (const entry of body.entry ?? []) {
      for (const change of entry.changes ?? []) {
        const v = change.value;
        if (!v?.metadata?.phone_number_id) continue;
        for (const s of v.statuses ?? []) await applyStatus(s.id, s.status, s.errors?.[0]?.title);
        if (!v.messages?.length) continue;
        const agency = await db.agency.findUnique({ where: { waPhoneNumberId: v.metadata.phone_number_id } });
        if (!agency) continue;
        for (const m of v.messages) {
          const name = v.contacts?.find((c) => c.wa_id === m.from)?.profile?.name ?? null;
          const text = m.text?.body ?? m.button?.text ?? m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? `[${m.type} message]`;
          try { await handleInbound(agency, m.from, name, text, m.id); } catch (e) { console.error("[whatsapp] inbound failed", e); }
        }
      }
    }
  });
  return NextResponse.json({ ok: true });
}
