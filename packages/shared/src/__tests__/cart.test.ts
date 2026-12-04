// F4.1a-AC3 (US-040 AC3, V1): sipariş katına yuvarlama tablosu ve sepet isteği şeması.
import { describe, expect, it } from 'vitest';
import { cartItemPutSchema, cartQtyText, roundCartQty } from '../cart';

describe('F4.1a-AC3 roundCartQty', () => {
  it.each([
    // [istenen, en az, kat, beklenen, yuvarlandı mı]
    ['6', '6', '6', '6', false],
    ['8', '6', '6', '6', true],
    ['9', '6', '6', '12', true], // eşitlikte yukarı
    ['10', '6', '6', '12', true],
    ['2', '6', '6', '6', true], // en az miktarın altına inmez
    ['1', '6', '6', '6', true],
    ['18', '6', '6', '18', false],
    ['3', '2', '1', '3', false],
    ['1', '2', '1', '2', true],
    ['2.5', '0.5', '0.5', '2.5', false],
    ['2.7', '0.5', '0.5', '2.5', true],
    ['2.75', '0.5', '0.5', '3', true], // eşitlik yukarı (ondalık)
    ['0.1', '0.5', '0.5', '0.5', true],
    ['12.000', '6', '6', '12', false],
  ] as const)('%s (en az %s, kat %s) → %s', (qty, min, multiple, expected, rounded) => {
    expect(roundCartQty(qty, { minOrderQty: min, orderMultiple: multiple })).toEqual({
      qty: expected,
      rounded,
    });
  });

  it('cartQtyText sondaki sıfırları atar', () => {
    expect(cartQtyText('24.000')).toBe('24');
    expect(cartQtyText('0')).toBe('0');
    expect(cartQtyText('1.250')).toBe('1.25');
  });

  it('istek şeması: negatif, 3 haneden fazla ondalık ve fazla alan reddedilir', () => {
    const base = {
      branchId: '0190f5c4-0000-7000-8000-000000000001',
      packagingId: '0190f5c4-0000-7000-8000-000000000002',
    };
    expect(cartItemPutSchema.safeParse({ ...base, qty: '2' }).success).toBe(true);
    expect(cartItemPutSchema.safeParse({ ...base, qty: '0' }).success).toBe(true);
    expect(cartItemPutSchema.safeParse({ ...base, qty: '-1' }).success).toBe(false);
    expect(cartItemPutSchema.safeParse({ ...base, qty: '1.2345' }).success).toBe(false);
    expect(cartItemPutSchema.safeParse({ ...base, qty: 2 }).success).toBe(false);
    expect(cartItemPutSchema.safeParse({ ...base, qty: '1', price: '5' }).success).toBe(false);
  });
});
