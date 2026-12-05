// F4.1b-AC3: sepet "+" / "−" düğmesi ve elle yazılan miktar (US-040 AC3; sunucu yine yuvarlar).
import { describe, expect, it } from 'vitest';
import { parseCartQtyInput, stepCartQty } from '../cart';

describe('F4.1b-AC3 stepCartQty', () => {
  it.each([
    // [miktar, en az, kat, yön, beklenen]
    ['0', '1', '1', 1, '1'],
    ['0', '6', '6', 1, '6'],
    ['0', '5', '2', 1, '5'], // en az miktara çıkar
    ['6', '6', '6', 1, '12'],
    ['12', '6', '6', -1, '6'],
    ['6', '6', '6', -1, '0'], // en az miktarın altı → sil
    ['1', '1', '1', -1, '0'],
    ['2.5', '0.5', '0.5', 1, '3'],
    ['0.5', '0.5', '0.5', -1, '0'],
    ['3', '1', '0', 1, '4'], // kat yoksa adım 1
  ] as const)('%s (en az %s, kat %s) %s → %s', (qty, min, multiple, direction, expected) => {
    expect(stepCartQty(qty, { minOrderQty: min, orderMultiple: multiple }, direction)).toBe(
      expected,
    );
  });
});

describe('F4.1b-AC3 parseCartQtyInput', () => {
  it.each([
    ['12', '12'],
    ['2,5', '2.5'],
    [' 1 000 ', '1000'],
    ['12.000', '12'],
    ['', null],
    ['-1', null],
    ['1.2345', null],
    ['abc', null],
  ] as const)('%j → %j', (text, expected) => {
    expect(parseCartQtyInput(text)).toBe(expected);
  });
});
