// F3.8 şube indirimi şemaları ve durum hesabı (US-036 AC2; S4 = A).
import { describe, expect, it } from 'vitest';
import {
  branchDiscountCreateSchema,
  branchDiscountState,
  branchDiscountUpdateSchema,
} from '../branch-pricing';

const base = {
  buyerId: '00000000-0000-7000-8000-000000000001',
  branchId: '00000000-0000-7000-8000-000000000002',
};
const id = '00000000-0000-7000-8000-000000000003';

describe('F3.8 şube indirimi şemaları', () => {
  it('F3.8-AC2 hedefe göre marka/kategori kimliği zorunlu veya yasak; yüzde 0 < x ≤ 100', () => {
    expect(
      branchDiscountCreateSchema.safeParse({ ...base, target: 'all', percent: '2' }).success,
    ).toBe(true);
    expect(
      branchDiscountCreateSchema.safeParse({
        ...base,
        target: 'brand',
        brandId: id,
        percent: '100',
      }).success,
    ).toBe(true);
    for (const body of [
      { ...base, target: 'brand', percent: '2' },
      { ...base, target: 'all', categoryId: id, percent: '2' },
      { ...base, target: 'category', brandId: id, categoryId: id, percent: '2' },
      { ...base, target: 'all', percent: '0' },
      { ...base, target: 'all', percent: '100.01' },
      { ...base, target: 'all', percent: '2.555' },
      { ...base, target: 'all', percent: '2', extra: true },
    ]) {
      expect(branchDiscountCreateSchema.safeParse(body).success, JSON.stringify(body)).toBe(false);
    }
    expect(branchDiscountUpdateSchema.safeParse({}).success).toBe(false);
    expect(branchDiscountUpdateSchema.safeParse({ validTo: null }).success).toBe(true);
  });

  it('F3.8-S4 durum: başlamadı / geçerli / bitti (bitiş hariç sınır)', () => {
    const from = new Date('2026-11-10T20:00:00Z');
    const to = new Date('2026-11-11T20:00:00Z');
    expect(branchDiscountState(from, to, new Date('2026-11-10T19:59:59Z'))).toBe('scheduled');
    expect(branchDiscountState(from, to, from)).toBe('active');
    expect(branchDiscountState(from, null, new Date('2030-01-01T00:00:00Z'))).toBe('active');
    expect(branchDiscountState(from, to, to)).toBe('expired');
  });
});
