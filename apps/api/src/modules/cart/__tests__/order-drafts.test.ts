// F4.3a-AC2 sipariş taslağı (US-042 AC2, R46): satır kopyası ve toplamlar sabit beklenen değerlerle.
import type { ResolvedPriceView } from '@b2b/shared';
import { describe, expect, it } from 'vitest';
import { draftLine, orderDraft } from '../order-drafts';

function price(input: {
  base: string;
  final: string;
  vatIncluded: boolean;
  tier?: string;
  branch?: string;
  source?: ResolvedPriceView['source'];
}): ResolvedPriceView {
  return {
    unitPrice: { amount: input.base, currency: 'AZN' },
    source: input.source ?? 'price_list',
    tierDiscountPercent: input.tier ?? null,
    branchDiscountPercent: input.branch ?? null,
    finalUnitPrice: { amount: input.final, currency: 'AZN' },
    vatIncluded: input.vatIncluded,
    vatRate: '18',
  };
}

const LINE = {
  variantId: '0190a8b4-0000-7000-8000-000000000001',
  packagingId: '0190a8b4-0000-7000-8000-000000000002',
  name: { az: 'Şampun', ru: 'Шампунь' },
  unitCode: 'XCT',
  baseQty: '24',
};

describe('F4.3a-AC2 sipariş taslağı', () => {
  it('F4.3a-AC2 KDV dahil liste: satır brüt, KDV ayrıştırılır, indirim yok', () => {
    const draft = orderDraft('seller', 'AZN', [
      { ...LINE, qty: '3', price: price({ base: '10', final: '10', vatIncluded: true }) },
    ]);
    expect(draft).toMatchObject({
      sellerId: 'seller',
      currencyCode: 'AZN',
      vatIncluded: true,
      subtotal: '25.42',
      vatTotal: '4.58',
      total: '30.00',
      discountTotal: '0.00',
    });
    expect(draft.items[0]).toEqual({
      variantId: LINE.variantId,
      packagingId: LINE.packagingId,
      nameSnapshot: { az: 'Şampun', ru: 'Шампунь' },
      unitCode: 'XCT',
      baseQtyPerUnit: '24',
      qtyOrdered: '3',
      unitPrice: '10.0000',
      baseUnitPrice: '10.0000',
      priceSource: 'price_list',
      tierDiscountPct: '0.00',
      branchDiscountPct: '0.00',
      lineTotal: '30.00',
      vatRate: '18.00',
      vatIncluded: true,
    });
  });

  it('F4.3a-AC2 KDV hariç liste, kademe + şube indirimi: tutarlar ve indirim toplamı', () => {
    // 12,5 × %95 × %90 = 10,6875; 4 koli → 42,75 net; KDV 7,695 → 7,70; taban 50,00 → indirim 7,25.
    const draft = orderDraft('seller', 'AZN', [
      {
        ...LINE,
        qty: '4',
        price: price({
          base: '12.5',
          final: '10.6875',
          vatIncluded: false,
          tier: '5',
          branch: '10',
          source: 'branch_price',
        }),
      },
    ]);
    expect(draft).toMatchObject({
      vatIncluded: false,
      subtotal: '42.75',
      vatTotal: '7.70',
      total: '50.45',
      discountTotal: '7.25',
    });
    expect(draft.items[0]).toMatchObject({
      unitPrice: '10.6875',
      baseUnitPrice: '12.5000',
      priceSource: 'branch_price',
      tierDiscountPct: '5.00',
      branchDiscountPct: '10.00',
      lineTotal: '42.75',
    });
  });

  it('F4.3a-AC2 grup toplamı satır toplamlarının toplamıdır (satır başına yuvarlama)', () => {
    // 0,3333 × 3 = 0,9999 → 1,00 (iki satır: 2,00); tek satırda toplanmaz.
    const draft = orderDraft('seller', 'AZN', [
      { ...LINE, qty: '3', price: price({ base: '0.3333', final: '0.3333', vatIncluded: true }) },
      {
        ...LINE,
        packagingId: '0190a8b4-0000-7000-8000-000000000003',
        qty: '3',
        price: price({ base: '0.3333', final: '0.3333', vatIncluded: true }),
      },
    ]);
    expect(draft.total).toBe('2.00');
    expect(draft.items.map((item) => item.lineTotal)).toEqual(['1.00', '1.00']);
  });

  it('F4.3a-AC2 fiyatsız satır ve boş grup taslağa giremez', () => {
    expect(() =>
      draftLine({
        ...LINE,
        qty: '1',
        price: { ...price({ base: '1', final: '1', vatIncluded: true }), finalUnitPrice: null },
      }),
    ).toThrow();
    expect(() => orderDraft('seller', 'AZN', [])).toThrow();
  });
});
