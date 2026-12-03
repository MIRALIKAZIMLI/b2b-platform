import { notFound } from 'next/navigation';
import { BranchPricingPage } from '../../../../../../../features/prices/branch-pricing-page';

/** Bir müşterinin şube fiyatları ve şube indirimleri (US-036, F3.8b). */
export default async function SellerCustomerBranchesRoute({
  params,
}: {
  params: Promise<{ buyerId: string }>;
}) {
  const { buyerId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(buyerId)) notFound();
  return <BranchPricingPage buyerId={buyerId} />;
}
