import { ReceiptDoc, loadDeal } from "../docs";

export default async function Receipt({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { d } = await loadDeal(id);
  return <ReceiptDoc d={d} />;
}
