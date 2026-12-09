// Outbound email through each agency's own SMTP (Gmail/Google Workspace app password, Outlook, Zoho, …).
// Without SMTP settings the message is stored as SIMULATED so flows can be demoed safely.
import nodemailer from "nodemailer";
import type { Agency } from "@prisma/client";
import { db } from "./db";
import { decrypt } from "./crypto";

export const emailConfigured = (a: Pick<Agency, "smtpHost" | "smtpUser" | "smtpPassEnc">) => Boolean(a.smtpHost && a.smtpUser && a.smtpPassEnc);

export async function sendEmail(
  agency: Agency,
  m: { to: string; subject: string; text: string; html?: string; leadId?: string | null; ics?: string; sender?: string },
) {
  let status = "SIMULATED", error: string | null = null;
  if (emailConfigured(agency)) {
    try {
      const transport = nodemailer.createTransport({
        host: agency.smtpHost!, port: agency.smtpPort, secure: agency.smtpPort === 465,
        auth: { user: agency.smtpUser!, pass: decrypt(agency.smtpPassEnc) ?? "" },
      });
      await transport.sendMail({
        from: agency.smtpFrom || `${agency.name} <${agency.smtpUser}>`, to: m.to, subject: m.subject, text: m.text, html: m.html,
        ...(m.ics ? { icalEvent: { method: "REQUEST", content: m.ics } } : {}),
      });
      status = "SENT";
    } catch (e) {
      status = "FAILED";
      error = e instanceof Error ? e.message : String(e);
    }
  }
  await db.message.create({
    data: { agencyId: agency.id, leadId: m.leadId ?? null, channel: "EMAIL", direction: "OUT", sender: m.sender ?? "SYSTEM", category: "SERVICE", to: m.to, body: `${m.subject}\n\n${m.text}`.slice(0, 4000), status, error },
  });
  return { ok: status !== "FAILED", simulated: status === "SIMULATED", error };
}

// ---------------- Calendar invites (works with Google Calendar, Outlook, Apple) ----------------
const icsDate = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");

export function buildIcs(e: { uid: string; start: Date; end: Date; title: string; location?: string; description?: string; organizer?: string; attendee?: string }) {
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Jaidad OS//EN", "METHOD:REQUEST", "BEGIN:VEVENT",
    `UID:${e.uid}@jaidad`, `DTSTAMP:${icsDate(new Date())}`, `DTSTART:${icsDate(e.start)}`, `DTEND:${icsDate(e.end)}`,
    `SUMMARY:${esc(e.title)}`, e.location ? `LOCATION:${esc(e.location)}` : "", e.description ? `DESCRIPTION:${esc(e.description)}` : "",
    e.organizer ? `ORGANIZER:mailto:${e.organizer}` : "", e.attendee ? `ATTENDEE;RSVP=TRUE:mailto:${e.attendee}` : "",
    "BEGIN:VALARM", "TRIGGER:-PT60M", "ACTION:DISPLAY", "DESCRIPTION:Reminder", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR",
  ].filter(Boolean).join("\r\n");
}

export function googleCalendarLink(e: { start: Date; end: Date; title: string; location?: string; details?: string }) {
  const p = new URLSearchParams({ action: "TEMPLATE", text: e.title, dates: `${icsDate(e.start)}/${icsDate(e.end)}`, details: e.details ?? "", location: e.location ?? "" });
  return `https://calendar.google.com/calendar/render?${p.toString()}`;
}
