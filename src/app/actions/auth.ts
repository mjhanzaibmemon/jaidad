"use server";

import bcrypt from "bcryptjs";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { createSession, destroySession, requireUser } from "@/lib/auth";
import { clearLimit, rateLimit } from "@/lib/ratelimit";

export async function changePassword(_: FormState, form: FormData): Promise<FormState> {
  const me = await requireUser();
  const current = String(form.get("current") || "");
  const next = String(form.get("next") || "");
  if (next.length < 8) return { error: "Naya password kam az kam 8 characters ka ho" };
  if (next !== String(form.get("confirm") || "")) return { error: "Dono naye password match nahi karte" };
  const u = await db.user.findUnique({ where: { id: me.id } });
  if (!u || !(await bcrypt.compare(current, u.passwordHash))) return { error: "Purana password ghalat hai" };
  await db.user.update({ where: { id: me.id }, data: { passwordHash: await bcrypt.hash(next, 10) } });
  await db.auditLog.create({ data: { agencyId: me.agencyId, userId: me.id, userName: me.name, action: "PASSWORD_CHANGED", entity: "User", entityId: me.id } });
  return { ok: "Password badal gaya ✅" };
}

export type FormState = { error?: string; ok?: string } | undefined;

const SignupSchema = z.object({
  agencyName: z.string().min(2, "Agency ka naam likhein"),
  type: z.enum(["AGENCY", "DEVELOPER", "SOCIETY", "SOLO"]),
  city: z.string().min(2),
  name: z.string().min(2, "Apna naam likhein"),
  email: z.string().email("Sahi email likhein"),
  phone: z.string().min(10, "Mobile number likhein"),
  password: z.string().min(8, "Password kam az kam 8 characters"),
});

export async function signup(_: FormState, form: FormData): Promise<FormState> {
  const parsed = SignupSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;
  const exists = await db.user.findUnique({ where: { email: d.email.toLowerCase() } });
  if (exists) return { error: "Is email se account pehle se bana hua hai. Login karein." };

  const agency = await db.agency.create({
    data: {
      name: d.agencyName,
      type: d.type,
      city: d.city,
      phone: d.phone,
      plan: "TRIAL",
      trialEndsAt: new Date(Date.now() + 14 * 86_400_000),
      users: {
        create: {
          name: d.name,
          email: d.email.toLowerCase(),
          phone: d.phone,
          role: "OWNER",
          passwordHash: await bcrypt.hash(d.password, 10),
        },
      },
    },
    include: { users: true },
  });
  await createSession(agency.users[0].id);
  redirect("/dashboard?welcome=1");
}

export async function login(_: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") || "").toLowerCase().trim();
  const password = String(form.get("password") || "");
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const byEmail = rateLimit(`login:${email}`, 8, 15 * 60_000);
  const byIp = rateLimit(`login-ip:${ip}`, 30, 15 * 60_000);
  if (!byEmail.ok || !byIp.ok) {
    return { error: `Bohat zyada ghalat koshishen. ${Math.ceil(Math.max(byEmail.retryInSec, byIp.retryInSec) / 60)} minute baad dobara koshish karein.` };
  }
  const user = await db.user.findUnique({ where: { email } });
  if (!user || !user.active || !(await bcrypt.compare(password, user.passwordHash))) {
    return { error: "Email ya password ghalat hai" };
  }
  clearLimit(`login:${email}`);
  await createSession(user.id);
  redirect("/dashboard");
}

export async function logout() {
  await destroySession();
  redirect("/login");
}

export async function setLang(form: FormData) {
  const lang = form.get("lang") === "ur" ? "ur" : "en";
  const jar = await cookies();
  jar.set("lang", lang, { path: "/", maxAge: 60 * 60 * 24 * 365 });
  // stay on the same page: use the referring path (same-origin only)
  const ref = (await headers()).get("referer");
  let back = "/dashboard";
  try {
    if (ref) { const u = new URL(ref); back = u.pathname + u.search; }
  } catch {}
  redirect(back.startsWith("/") && !back.startsWith("//") ? back : "/dashboard");
}
