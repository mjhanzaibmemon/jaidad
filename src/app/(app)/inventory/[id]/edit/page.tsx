import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { updateProperty } from "@/app/actions/properties";
import { PageHeader } from "@/components/ui";
import { PropertyForm } from "../../PropertyForm";

export default async function EditProperty({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const p = await db.property.findFirst({ where: { id, agencyId: user.agencyId } });
  if (!p) notFound();
  const projects = await db.project.findMany({ where: { agencyId: user.agencyId }, select: { id: true, name: true } });
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title={`Edit: ${p.title}`} />
      <PropertyForm action={updateProperty.bind(null, id)} p={p} projects={projects} />
    </div>
  );
}
