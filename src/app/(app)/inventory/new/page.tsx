import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { createProperty } from "@/app/actions/properties";
import { Alert, PageHeader } from "@/components/ui";
import { PropertyForm } from "../PropertyForm";

export default async function NewProperty({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const projects = await db.project.findMany({ where: { agencyId: user.agencyId }, select: { id: true, name: true } });
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Add property" />
      {sp.error && <Alert tone="error">{sp.error}</Alert>}
      <PropertyForm action={createProperty} projects={projects} />
    </div>
  );
}
