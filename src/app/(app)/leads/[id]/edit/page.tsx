import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { isManager, requireUser } from "@/lib/auth";
import { updateLead } from "@/app/actions/leads";
import { PageHeader } from "@/components/ui";
import { LeadForm } from "../../LeadForm";

export default async function EditLead({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const lead = await db.lead.findFirst({ where: { id, agencyId: user.agencyId } });
  if (!lead) notFound();
  const agents = await db.user.findMany({ where: { agencyId: user.agencyId, active: true }, select: { id: true, name: true } });
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title={`Edit: ${lead.name}`} />
      <LeadForm action={updateLead.bind(null, id)} lead={lead} agents={agents} canAssign={isManager(user)} hidePhone={!isManager(user) && user.maskNumbers} />
    </div>
  );
}
