import { requireUser } from "@/lib/auth";
import { PageHeader } from "@/components/ui";
import { PasswordForm } from "./PasswordForm";

export default async function Account() {
  const user = await requireUser();
  return (
    <div className="mx-auto max-w-md">
      <PageHeader title="Mera account" subtitle={`${user.name} · ${user.email} · ${user.role.toLowerCase()}`} />
      <PasswordForm />
    </div>
  );
}
