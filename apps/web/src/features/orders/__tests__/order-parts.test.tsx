// F4.6b sipariş detayı render testleri (US-043 AC2–AC4, Müfettiş #114 `qtyApproved` boş / 0 farkı).
// Sayfa akışı E2E-07 (kısmi onay kısmı). Çeviri anahtarı metnin yerine basılır (yalnız `orders`
// ve `errors` ad alanının birkaç metni verilir).
import { checkApproveForm, initialApproveEdits } from '@b2b/shared';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Order, OrderItem } from '../api';
import {
  ChangedBanner,
  OrderCourierCard,
  OrderHistoryCard,
  OrderItemsCard,
  OrderTotalsCard,
  RejectedBanner,
} from '../order-parts';

const messages = {
  orders: {
    line: { removed: 'Çıxarılıb', reason: 'Səbəb: {reason}' },
    approve: { error: { stock: 'Stokda {qty} {unit}', qty_increase: 'Artırmaq olmaz' } },
    status: { submitted: 'Təsdiq gözləyir', approved: 'Təsdiqlənib' },
    history: { actor: { buyer: 'Pərakəndəçi', seller: 'Topdançı', system: 'Sistem' } },
    rejected: { title: 'Rədd edilib' },
    totals: { total: 'Cəmi' },
  },
  errors: { STOCK_INSUFFICIENT: 'Stok çatmır' },
};

function wrap(node: ReactNode): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider
      locale="az"
      messages={messages}
      timeZone="Asia/Baku"
      onError={() => undefined}
      getMessageFallback={({ namespace, key }) => `${namespace ?? ''}.${key}`}
    >
      {node}
    </NextIntlClientProvider>,
  );
}

function item(id: string, qtyOrdered: string, qtyApproved: string | null): OrderItem {
  return {
    id,
    variantId: `v-${id}`,
    packagingId: `p-${id}`,
    name: { az: `Məhsul ${id}`, ru: `Товар ${id}` },
    unitCode: 'pcs',
    qtyOrdered,
    qtyApproved,
    qtyDelivered: null,
    unitPrice: '10.0000',
    priceSource: 'price_list',
    tierDiscountPercent: '0.0000',
    branchDiscountPercent: '0.0000',
    vatRate: '18.00',
    lineTotal: '100.00',
    changeReason: qtyApproved !== null && qtyApproved !== qtyOrdered ? 'Stok azdır' : null,
    lotNo: null,
    expiryDate: null,
  };
}

function order(items: OrderItem[], overrides: Partial<Order> = {}): Order {
  return {
    id: 'o1',
    number: '2026-000001',
    status: 'submitted',
    sellerId: 's',
    sellerName: 'Topdan',
    buyerId: 'b',
    buyerName: 'Market',
    branchId: 'br',
    branchName: 'Mərkəz',
    currency: 'AZN',
    vatIncluded: true,
    subtotal: '200.00',
    discountTotal: '0.00',
    vatTotal: '30.51',
    total: '200.00',
    paymentTermDays: 0,
    submittedAt: '2026-12-09T08:00:00Z',
    approvedAt: null,
    deliveredAt: null,
    autoConfirmed: false,
    rejectReason: null,
    dispute: null,
    delivery: null,
    deliverySnapshot: {
      branchName: 'Mərkəz',
      addressLine: 'Bakı',
      regionId: null,
      geoLat: null,
      geoLng: null,
      contactName: null,
      contactPhone: null,
    },
    items,
    history: [
      { from: null, to: 'submitted', at: '2026-12-09T08:00:00Z', actor: 'buyer', note: null },
      {
        from: 'submitted',
        to: 'approved',
        at: '2026-12-09T09:00:00Z',
        actor: 'seller',
        note: null,
      },
    ],
    ...overrides,
  };
}

const unitText = (code: string) => (code === 'pcs' ? 'əd' : code);

describe('order-parts', () => {
  it('F4.6b-AC5 qtyApproved boş, eşit, az ve 0 satırları ayrı gösterilir', () => {
    const html = wrap(
      <OrderItemsCard
        order={order([
          item('a', '10.000', null),
          item('b', '10.000', '10.000'),
          item('c', '10.000', '4.000'),
          item('d', '5.000', '0.000'),
        ])}
        unitText={unitText}
      />,
    );
    expect(html).toContain('data-state="pending"');
    expect(html).toContain('data-state="approved"');
    expect(html).toContain('data-state="reduced"');
    expect(html).toContain('data-state="removed"');
    // Az onaylanan: istenen üstü çizili, yeni miktar ve gerekçe.
    expect(html).toMatch(/line-through">10 əd<\/span> <span[^>]*>4 əd</);
    expect(html).toContain('Səbəb: Stok azdır');
    expect(html).toContain('Çıxarılıb');
    expect(html).toContain('Məhsul a');
    // Satır tutarı sipariş anındakidir: değişen satırda üstü çizili (2 satır), diğerlerinde değil.
    expect(html.match(/line-through" data-testid="order-item-total"/g)).toHaveLength(2);
  });

  it('F4.6b-AC2 F4.6b-AC6 düzenleme: artırma hatası ve stok hatası satırda', () => {
    const items = [item('a', '10.000', null), item('b', '6.000', null)];
    const edits = initialApproveEdits(items);
    edits.set('a', { qty: '12', reason: '', lotNo: '', expiryDate: '' });
    const html = wrap(
      <OrderItemsCard
        order={order(items)}
        unitText={unitText}
        editing={{
          edits,
          check: checkApproveForm(items, edits),
          serverErrors: [{ itemId: 'b', availableQty: '3.000' }],
          serverCode: 'STOCK_INSUFFICIENT',
          disabled: false,
          onChange: () => undefined,
        }}
      />,
    );
    expect(html).toContain('Artırmaq olmaz');
    expect(html).toContain('Stokda 3 əd');
    expect(html.match(/data-testid="order-item-editor"/g)).toHaveLength(2);
    expect(html).toContain('role="alert"');
  });

  it('F4.6b-AC3 F4.6b-AC5 red gerekçesi, değişiklik kartı, geçmiş ve toplam', () => {
    expect(wrap(<RejectedBanner reason="Stok yoxdur" />)).toContain('Stok yoxdur');
    expect(wrap(<ChangedBanner count={2} />)).toContain('data-testid="order-changed"');
    const history = wrap(
      <OrderHistoryCard order={order([item('a', '1', null)])} formatAt={(iso) => iso} />,
    );
    expect(history).toContain('Pərakəndəçi');
    expect(history).toContain('Topdançı');
    expect(history).toContain('Təsdiqlənib');
    const totals = wrap(<OrderTotalsCard order={order([item('a', '1', null)])} />);
    expect(totals).toContain('data-testid="order-total"');
    expect(totals).toMatch(/200[.,]00/);
  });

  it('F5.5-AC6 K1 = A: dış kargoda firma ve takip no görünür, kargocu adı yok; kendi kargocuda kargocu adı', () => {
    const base = {
      id: 'd1',
      status: 'in_transit' as const,
      courierName: null,
      assignedAt: '2026-12-25T08:00:00Z',
      departedAt: '2026-12-25T08:00:00Z',
      deliveredAt: null,
      autoConfirmAt: null,
      attemptCount: 0,
    };
    const manual = wrap(
      <OrderCourierCard
        order={order([item('a', '1', null)], {
          status: 'shipped',
          delivery: {
            ...base,
            provider: 'manual_carrier',
            carrierName: 'AzərPoçt',
            trackingNo: 'AZ123',
          },
        })}
        formatAt={(iso) => iso}
      />,
    );
    expect(manual).toContain('data-testid="order-carrier-name">AzərPoçt<');
    expect(manual).toContain('data-testid="order-tracking-no">AZ123<');
    expect(manual).not.toContain('order-courier-name');
    const own = wrap(
      <OrderCourierCard
        order={order([item('a', '1', null)], {
          status: 'shipped',
          delivery: {
            ...base,
            provider: 'own_courier',
            courierName: 'Əli',
            carrierName: null,
            trackingNo: null,
          },
        })}
        formatAt={(iso) => iso}
      />,
    );
    expect(own).toContain('data-testid="order-courier-name">Əli<');
    expect(own).not.toContain('order-carrier');
  });
});
