// F3.8a saf kurallar: şube indirimi seçimi (S1 = A) ve şube fiyatı/indirimi çekirdeğe bağlanışı
// (ADR-0019; P4, P5, P8 ile aynı sıra). Veritabanı yok.
import { describe, expect, it } from 'vitest';
import { resolvePackagingPrice } from '../buyer-price.loader';
import { DEFAULT_LIST, NOW } from '../price-resolver.cases';
import { pickBranchDiscount } from '../price-resolver';
import { localMidnight, nextDay } from '../valid-from';

const PAST = new Date('2026-10-01T00:00:00Z');

function inputs(overrides: Partial<Parameters<typeof resolvePackagingPrice>[0]> = {}) {
  return {
    now: NOW,
    currency: 'AZN',
    qty: '1',
    branchPricingEnabled: false,
    branchPrice: undefined,
    branchDiscountPercents: [],
    customerPrice: undefined,
    assignedList: null,
    defaultList: DEFAULT_LIST,
    tiers: [],
    ...overrides,
  };
}

describe('F3.8a şube indirimi ve şube fiyatı (birim)', () => {
  it('F3.8a-S1 birden çok kural uyarsa en büyük yüzde; toplanmaz; kural yoksa null', () => {
    expect(pickBranchDiscount([])).toBeNull();
    expect(pickBranchDiscount(['2.00', '5.00', '3.00'])).toBe('5.00');
    // Metin değil sayı karşılaştırması: "10" > "9.5".
    expect(pickBranchDiscount(['9.50', '10.00'])).toBe('10.00');
    expect(
      resolvePackagingPrice(inputs({ branchDiscountPercents: ['2', '5', '3'] })),
    ).toMatchObject({ branchDiscountPercent: '5.00', finalUnitPrice: '9.5000' });
  });

  it('F3.8a-P4/P5 şube fiyatı yalnız anahtar açıkken; şube indirimi anahtardan bağımsız (D3)', () => {
    const branchPrice = { unitPrice: '7.0000', validFrom: PAST };
    const customerPrice = { unitPrice: '8.0000', validFrom: PAST };
    expect(resolvePackagingPrice(inputs({ branchPrice, customerPrice }))).toMatchObject({
      source: 'customer_price',
      unitPrice: '8.0000',
    });
    expect(
      resolvePackagingPrice(inputs({ branchPricingEnabled: true, branchPrice, customerPrice })),
    ).toMatchObject({ source: 'branch_price', unitPrice: '7.0000' });
    expect(resolvePackagingPrice(inputs({ branchDiscountPercents: ['10'] }))).toMatchObject({
      source: 'default_list',
      branchDiscountPercent: '10.00',
      finalUnitPrice: '9.0000',
    });
  });

  it('F3.8a-S4 bitiş günü dahil: ertesi gün 00:00 (Asia/Baku), ay ve yıl sınırı', () => {
    expect(nextDay('2026-11-30')).toBe('2026-12-01');
    expect(nextDay('2026-12-31')).toBe('2027-01-01');
    expect(localMidnight(nextDay('2026-11-10'), 'Asia/Baku').toISOString()).toBe(
      '2026-11-10T20:00:00.000Z',
    );
  });
});
