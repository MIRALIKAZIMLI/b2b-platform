import { notFound } from 'next/navigation';
import { OrderDetailPage } from '../../../../../../features/orders/order-detail-page';

/** seller: sipariş detayı (F4.6b; toptancı görünümü). */
export default async function SellerOrderRoute({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  return <OrderDetailPage side="seller" id={id} />;
}
