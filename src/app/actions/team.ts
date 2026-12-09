"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireManager, requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";

export async function addUser(form: FormData) {
  const user = await requireManager();
  const email = String(form.get("email") || "").toLowerCase().trim();
  const password = String(form.get("password") || "");
  const name = String(form.get("name") || "").trim();
  if (!email || !name || password.length < 8) redirect("/team?error=Naam%2C%20email%20aur%208%2B%20character%20password%20zaroori%20hai");
  if (await db.user.findUnique({ where: { email } })) redirect("/team?error=Ye%20email%20pehle%20se%20istemal%20mein%20hai");
  const role = String(form.get("role") || "AGENT");
  const u = await db.user.create({
    data: {
      agencyId: user.agencyId, name, email, phone: String(form.get("phone") || "") || null,
      role: user.role === "OWNER" ? role : role === "OWNER" ? "MANAGER" : role,
      passwordHash: await bcrypt.hash(password, 10),
    },
  });
  await audit(user, "CREATE", "User", u.id, `${name} (${u.role})`);
  revalidatePath("/team");
}

export async function toggleUser(id: string) {
  const user = await requireManager();
  if (id === user.id) return;
  const u = await db.user.findFirst({ where: { id, agencyId: user.agencyId } });
  if (!u || u.role === "OWNER") return;
  await db.user.update({ where: { id }, data: { active: !u.active } });
  // agency owns the leads: reassign the leaving agent's open leads to the manager
  if (u.active) {
    await db.lead.updateMany({ where: { agencyId: user.agencyId, assignedId: id, stage: { notIn: ["WON", "LOST"] } }, data: { assignedId: user.id } });
  }
  await audit(user, u.active ? "DEACTIVATE" : "ACTIVATE", "User", id, u.name);
  revalidatePath("/team");
}

export async function updateAgency(form: FormData) {
  const user = await requireManager();
  await db.agency.update({
    where: { id: user.agencyId },
    data: {
      name: String(form.get("name") || "").trim() || undefined,
      city: String(form.get("city") || "") || undefined,
      phone: String(form.get("phone") || "") || null,
      address: String(form.get("address") || "") || null,
      dnfbpNumber: String(form.get("dnfbpNumber") || "") || null,
      maskNumbers: form.get("maskNumbers") === "on",
    },
  });
  await audit(user, "UPDATE", "Agency", user.agencyId);
  revalidatePath("/settings");
}

export async function rotateApiKey() {
  const user = await requireManager();
  const { randomBytes } = await import("crypto");
  await db.agency.update({ where: { id: user.agencyId }, data: { apiKey: "jk_" + randomBytes(18).toString("hex") } });
  await audit(user, "ROTATE_KEY", "Agency", user.agencyId);
  revalidatePath("/settings");
}

export async function requestCoBroke(propertyId: string, form: FormData) {
  const user = await requireUser();
  const p = await db.property.findFirst({ where: { id: propertyId, sharedOnMarket: true } });
  if (!p || p.agencyId === user.agencyId) return;
  await db.coBrokeRequest.create({
    data: { propertyId, requesterAgencyId: user.agencyId, requesterName: `${user.name} (${user.agencyName})`, message: String(form.get("message") || "") || null },
  });
  await audit(user, "COBROKE_REQUEST", "Property", propertyId);
  revalidatePath("/marketplace");
}

export async function respondCoBroke(id: string, form: FormData) {
  const user = await requireManager();
  const r = await db.coBrokeRequest.findFirst({ where: { id }, include: { property: true } });
  if (!r || r.property.agencyId !== user.agencyId) return;
  await db.coBrokeRequest.update({ where: { id }, data: { status: form.get("status") === "ACCEPTED" ? "ACCEPTED" : "REJECTED" } });
  revalidatePath("/marketplace");
}
