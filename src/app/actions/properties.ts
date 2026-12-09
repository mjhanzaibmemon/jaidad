"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { isManager, requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { toMarla, sizeLabel, pkr } from "@/lib/format";
import { parseAmount } from "@/lib/parse";
import { aiListingDescription } from "@/lib/ai";

function propertyData(form: FormData) {
  const size = parseFloat(String(form.get("size") || "0")) || 0;
  const sizeUnit = String(form.get("sizeUnit") || "MARLA");
  const int = (k: string) => { const v = parseInt(String(form.get(k) || "")); return isNaN(v) ? null : v; };
  return {
    title: String(form.get("title") || "").trim(),
    category: String(form.get("category") || "SALE"),
    type: String(form.get("type") || "PLOT"),
    city: String(form.get("city") || "Lahore"),
    area: String(form.get("area") || "").trim(),
    block: String(form.get("block") || "").trim() || null,
    plotNo: String(form.get("plotNo") || "").trim() || null,
    projectId: String(form.get("projectId") || "") || null,
    size,
    sizeUnit,
    sizeMarla: toMarla(size, sizeUnit),
    price: parseAmount(String(form.get("price") || "")) ?? 0,
    bedrooms: int("bedrooms"),
    bathrooms: int("bathrooms"),
    corner: form.get("corner") === "on",
    parkFacing: form.get("parkFacing") === "on",
    mainBoulevard: form.get("mainBoulevard") === "on",
    fileStatus: String(form.get("fileStatus") || "") || null,
    description: String(form.get("description") || "").trim() || null,
    photos: String(form.get("photos") || "").trim(),
    ownerName: String(form.get("ownerName") || "").trim() || null,
    ownerPhone: String(form.get("ownerPhone") || "").trim() || null,
    ownerCnic: String(form.get("ownerCnic") || "").trim() || null,
    sharedOnMarket: form.get("sharedOnMarket") === "on",
    coBrokeSplit: parseFloat(String(form.get("coBrokeSplit") || "50")) || 50,
    verified: form.get("verified") === "on",
  };
}

export async function createProperty(form: FormData) {
  const user = await requireUser();
  const data = propertyData(form);
  if (!data.area || !data.size || !data.price) redirect("/inventory/new?error=Area%2C%20size%20aur%20price%20zaroori%20hain");
  if (!data.title) data.title = `${sizeLabel(data.size, data.sizeUnit)} ${data.type.toLowerCase()} in ${data.area}`;
  const p = await db.property.create({ data: { ...data, agencyId: user.agencyId } });
  await audit(user, "CREATE", "Property", p.id, p.title);
  redirect(`/inventory/${p.id}`);
}

export async function updateProperty(id: string, form: FormData) {
  const user = await requireUser();
  const existing = await db.property.findFirst({ where: { id, agencyId: user.agencyId } });
  if (!existing) redirect("/inventory");
  const data = propertyData(form);
  await db.property.update({ where: { id }, data });
  await audit(user, "UPDATE", "Property", id, data.title);
  redirect(`/inventory/${id}`);
}

/** Inventory lock: hold a unit for N hours so nobody else can sell it. */
export async function holdProperty(id: string, form: FormData) {
  const user = await requireUser();
  const hours = Math.min(168, Math.max(1, parseInt(String(form.get("hours") || "24")) || 24));
  const res = await db.property.updateMany({
    where: { id, agencyId: user.agencyId, status: "AVAILABLE" },
    data: { status: "HOLD", holdUntil: new Date(Date.now() + hours * 3600_000), holdById: user.id },
  });
  if (res.count === 0) redirect(`/inventory/${id}?error=Ye%20unit%20available%20nahi%20(kisi%20ne%20hold%20ya%20sell%20kar%20di)`);
  await audit(user, "HOLD", "Property", id, `${hours}h`);
  revalidatePath(`/inventory/${id}`);
}

export async function setPropertyStatus(id: string, form: FormData) {
  const user = await requireUser();
  const status = String(form.get("status"));
  const p = await db.property.findFirst({ where: { id, agencyId: user.agencyId } });
  if (!p) return;
  if (p.status === "HOLD" && p.holdById !== user.id && !isManager(user) && status === "AVAILABLE") return;
  await db.property.update({ where: { id }, data: { status, holdUntil: status === "HOLD" ? p.holdUntil : null, holdById: status === "HOLD" ? p.holdById : null } });
  await audit(user, "STATUS", "Property", id, status);
  revalidatePath(`/inventory/${id}`);
}

export async function generateDescription(id: string, form: FormData) {
  const user = await requireUser();
  const p = await db.property.findFirst({ where: { id, agencyId: user.agencyId } });
  if (!p) return;
  const lang = form.get("lang") === "ur" ? "ur" : "en";
  const facts = {
    title: p.title, purpose: p.category, type: p.type, area: p.area, city: p.city, block: p.block,
    size: sizeLabel(p.size, p.sizeUnit), price: pkr(p.price) + (p.category === "RENT" ? " per month" : ""),
    bedrooms: p.bedrooms, bathrooms: p.bathrooms, corner: p.corner, parkFacing: p.parkFacing, mainBoulevard: p.mainBoulevard,
    fileStatus: p.fileStatus, existingNotes: p.description,
  };
  const ai = await aiListingDescription(facts, lang);
  const text = ai ?? templateDescription(p, lang);
  await db.property.update({ where: { id }, data: { description: text } });
  revalidatePath(`/inventory/${id}`);
}

function templateDescription(p: { title: string; category: string; type: string; area: string; city: string; size: number; sizeUnit: string; price: number; bedrooms: number | null; corner: boolean; parkFacing: boolean; mainBoulevard: boolean }, lang: "en" | "ur") {
  const extras = [p.corner && "Corner", p.parkFacing && "Park facing", p.mainBoulevard && "Main boulevard"].filter(Boolean).join(" • ");
  const price = pkr(p.price) + (p.category === "RENT" ? " / month" : "");
  if (lang === "ur") {
    return `🏡 ${p.area}، ${p.city} میں ${sizeLabel(p.size, p.sizeUnit)} ${p.category === "RENT" ? "کرایے کے لیے" : "برائے فروخت"}\n` +
      `✅ قیمت: ${price}\n` + (p.bedrooms ? `🛏️ ${p.bedrooms} بیڈ روم\n` : "") + (extras ? `⭐ ${extras}\n` : "") +
      `📞 مزید معلومات اور وزٹ کے لیے ابھی رابطہ کریں۔`;
  }
  return `🏡 ${sizeLabel(p.size, p.sizeUnit)} ${p.type.toLowerCase()} ${p.category === "RENT" ? "for rent" : "for sale"} in ${p.area}, ${p.city}\n` +
    `✅ Demand: ${price}\n` + (p.bedrooms ? `🛏️ ${p.bedrooms} bedrooms\n` : "") + (extras ? `⭐ ${extras}\n` : "") +
    `📍 Prime location, documents clear (verify before deal)\n📞 Call/WhatsApp for visit.\nVisit ke liye abhi rabta karein!`;
}

export async function deleteProperty(id: string) {
  const user = await requireUser();
  if (!isManager(user)) return;
  await db.property.deleteMany({ where: { id, agencyId: user.agencyId } });
  await audit(user, "DELETE", "Property", id);
  redirect("/inventory");
}

export async function createProject(form: FormData) {
  const user = await requireUser();
  const name = String(form.get("name") || "").trim();
  if (!name) redirect("/projects?error=Naam%20likhein");
  const p = await db.project.create({
    data: {
      agencyId: user.agencyId,
      name,
      city: String(form.get("city") || "Lahore"),
      developer: String(form.get("developer") || "").trim() || null,
      authority: String(form.get("authority") || "") || null,
      approvalStatus: String(form.get("approvalStatus") || "UNKNOWN"),
      nocNumber: String(form.get("nocNumber") || "").trim() || null,
      legalSourceUrl: String(form.get("legalSourceUrl") || "").trim() || null,
      blocks: String(form.get("blocks") || "").trim(),
    },
  });
  await audit(user, "CREATE", "Project", p.id, name);
  revalidatePath("/projects");
}

/** Bulk-create plots for a block: e.g. plots 1-50, 5 marla, 1.2 crore each */
export async function bulkPlots(projectId: string, form: FormData) {
  const user = await requireUser();
  const project = await db.project.findFirst({ where: { id: projectId, agencyId: user.agencyId } });
  if (!project) return;
  const from = parseInt(String(form.get("from") || "1"));
  const to = Math.min(from + 499, parseInt(String(form.get("to") || "1")));
  const block = String(form.get("block") || "").trim() || null;
  const size = parseFloat(String(form.get("size") || "5"));
  const sizeUnit = String(form.get("sizeUnit") || "MARLA");
  const price = parseAmount(String(form.get("price") || "")) ?? 0;
  const type = String(form.get("type") || "PLOT");
  const data = [];
  for (let n = from; n <= to; n++) {
    data.push({
      agencyId: user.agencyId, projectId, type, category: "SALE", city: project.city, area: project.name, block,
      plotNo: String(n), size, sizeUnit, sizeMarla: toMarla(size, sizeUnit), price,
      title: `Plot ${n}${block ? " " + block : ""}, ${sizeLabel(size, sizeUnit)}, ${project.name}`,
      fileStatus: type === "FILE" ? "OPEN" : null,
    });
  }
  await db.property.createMany({ data });
  await audit(user, "BULK_CREATE", "Property", projectId, `${data.length} units`);
  revalidatePath(`/projects`);
  redirect(`/inventory?project=${projectId}`);
}
