import { notFound } from 'next/navigation';
import { OrderDetailPage } from '../../../../../../features/orders/order-detail-page';

/** buyer: sipariş detayı (F4.6b; perakendeci görünümü). */
export default async function BuyerOrderRoute({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  return <OrderDetailPage side="buyer" id={id} />;
}
