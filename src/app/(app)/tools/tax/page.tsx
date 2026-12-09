import { requireUser } from "@/lib/auth";
import { getT } from "@/lib/i18n";
import { PageHeader } from "@/components/ui";
import { TaxCalculator } from "./TaxCalculator";

export default async function TaxPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  await requireUser();
  const t = await getT();
  return (
    <div>
      <PageHeader title={t("Tax calculator")} subtitle="236C / 236K advance tax, stamp duty, PLRA fee aur capital gains — date ke hisaab se sahi rate" />
      <TaxCalculator initialValue={sp.value} />
    </div>
  );
}
