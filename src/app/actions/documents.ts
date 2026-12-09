"use server";

import { createId } from "@/lib/id";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { isManager, requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { ALLOWED_MIME, DOC_KINDS, MAX_DOC_BYTES, processDocument, storeFile } from "@/lib/documents";

export async function uploadDocument(leadId: string, form: FormData) {
  const user = await requireUser();
  const lead = await db.lead.findFirst({ where: { id: leadId, agencyId: user.agencyId, ...(isManager(user) ? {} : { assignedId: user.id }) } });
  if (!lead) return;
  const back = `/leads/${leadId}`;
  const files = form.getAll("files").filter((f): f is File => typeof f === "object" && "size" in f && f.size > 0).slice(0, 5);
  if (!files.length) redirect(`${back}?docerr=File%20chunein#docs`);
  const kind = DOC_KINDS[String(form.get("kind"))] ? String(form.get("kind")) : "AUTO";
  for (const f of files) {
    const ext = ALLOWED_MIME[f.type];
    if (!ext) redirect(`${back}?docerr=${encodeURIComponent(`${f.name}: sirf PDF, Word (.docx), TXT ya photo`)}#docs`);
    if (f.size > MAX_DOC_BYTES) redirect(`${back}?docerr=${encodeURIComponent(`${f.name}: 10 MB se bari file`)}#docs`);
    const id = createId();
    const key = await storeFile(id, Buffer.from(await f.arrayBuffer()), ext);
    const doc = await db.document.create({ data: { id, agencyId: user.agencyId, leadId, name: f.name.slice(0, 200), mime: f.type, size: f.size, path: key, kind, uploadedBy: user.name } });
    await audit(user, "UPLOAD", "Document", doc.id, doc.name);
    await processDocument(doc.id);
  }
  revalidatePath(back);
  redirect(`${back}#docs`);
}

export async function reprocessDocument(docId: string) {
  const user = await requireUser();
  const doc = await db.document.findFirst({ where: { id: docId, agencyId: user.agencyId } });
  if (!doc) return;
  await processDocument(doc.id);
  if (doc.leadId) revalidatePath(`/leads/${doc.leadId}`);
}

export async function deleteDocument(docId: string) {
  const user = await requireUser();
  const doc = await db.document.findFirst({ where: { id: docId, agencyId: user.agencyId } });
  if (!doc) return;
  await db.document.delete({ where: { id: docId } });
  await audit(user, "DELETE", "Document", docId, doc.name);
  if (doc.leadId) revalidatePath(`/leads/${doc.leadId}`);
}
