import { notFound } from 'next/navigation';
import { LedgerEntriesPage } from '../../../../../../features/ledger/entries-page';

/** buyer: bir karşı tarafla cari hareketleri (US-050 AC2; F5.6b). */
export default async function BuyerLedgerEntriesRoute({
  params,
}: {
  params: Promise<{ counterpartyId: string }>;
}) {
  const { counterpartyId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(counterpartyId)) notFound();
  return <LedgerEntriesPage side="buyer" counterpartyId={counterpartyId} />;
}
