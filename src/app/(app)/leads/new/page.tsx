import { db } from "@/lib/db";
import { isManager, requireUser } from "@/lib/auth";
import { createLead } from "@/app/actions/leads";
import { Alert, PageHeader } from "@/components/ui";
import { LeadForm } from "../LeadForm";

export default async function NewLead({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const agents = await db.user.findMany({ where: { agencyId: user.agencyId, active: true }, select: { id: true, name: true } });
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="New lead" subtitle="Same phone number dobara aaye to system duplicate pakad lega." />
      {sp.error && <Alert tone="error">{sp.error}</Alert>}
      <LeadForm action={createLead} agents={agents} canAssign={isManager(user)} />
    </div>
  );
}
