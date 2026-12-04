// F3.8 şube indirimi şemaları ve durum hesabı (US-036 AC2; S4 = A).
import { describe, expect, it } from 'vitest';
import {
  branchDiscountCreateBody,
  branchDiscountCreateSchema,
  branchDiscountFailure,
  branchDiscountLastDay,
  branchDiscountState,
  branchDiscountUpdateBody,
  branchDiscountUpdateSchema,
  normalizeDiscountPercent,
  pagedLookup,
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

describe('F3.8b şube indirimi formu', () => {
  const form = {
    target: 'all' as const,
    brandId: '',
    categoryId: '',
    percent: '2,5',
    startDay: '',
    endDay: '',
  };

  it('F3.8b-AC2 hedefe göre yalnız gereken kimlik gider; boş günler gönderilmez (S4 = A)', () => {
    expect(branchDiscountCreateBody(base.buyerId, base.branchId, form)).toEqual({
      ok: true,
      body: { ...base, target: 'all', percent: '2.5' },
    });
    expect(
      branchDiscountCreateBody(base.buyerId, base.branchId, {
        ...form,
        target: 'brand',
        brandId: id,
        categoryId: id,
        startDay: '2026-12-10',
        endDay: '2026-12-31',
      }),
    ).toEqual({
      ok: true,
      body: {
        ...base,
        target: 'brand',
        brandId: id,
        percent: '2.5',
        validFrom: '2026-12-10',
        validTo: '2026-12-31',
      },
    });
    const created = branchDiscountCreateBody(base.buyerId, base.branchId, {
      ...form,
      target: 'category',
      categoryId: id,
    });
    expect(created.ok && branchDiscountCreateSchema.safeParse(created.body).success).toBe(true);
  });

  it('F3.8b-VAL eksik hedef, geçersiz yüzde ve ters gün aralığı alan hatası verir', () => {
    expect(
      branchDiscountCreateBody(base.buyerId, base.branchId, {
        ...form,
        target: 'brand',
        percent: '0',
        startDay: '2026-12-10',
        endDay: '2026-12-09',
      }),
    ).toEqual({ ok: false, invalid: ['brandId', 'percent', 'validTo'] });
    expect(
      branchDiscountCreateBody(base.buyerId, base.branchId, {
        ...form,
        target: 'category',
        percent: '100.001',
        startDay: '10.12.2026',
      }),
    ).toEqual({ ok: false, invalid: ['categoryId', 'percent', 'validFrom'] });
    expect(normalizeDiscountPercent(' 100 ')).toBe('100');
    expect(normalizeDiscountPercent('101')).toBeUndefined();
    expect(normalizeDiscountPercent('')).toBeUndefined();
  });

  it('F3.8b-UPD değiştirme yüzde ve son günü gönderir; boş son gün süresiz', () => {
    expect(branchDiscountUpdateBody({ percent: '7', endDay: '' })).toEqual({
      ok: true,
      body: { percent: '7', validTo: null },
    });
    const body = branchDiscountUpdateBody({ percent: '7,25', endDay: '2027-01-31' });
    expect(body).toEqual({ ok: true, body: { percent: '7.25', validTo: '2027-01-31' } });
    expect(body.ok && branchDiscountUpdateSchema.safeParse(body.body).success).toBe(true);
    expect(branchDiscountUpdateBody({ percent: 'x', endDay: '31.01' })).toEqual({
      ok: false,
      invalid: ['percent', 'validTo'],
    });
  });

  it('F3.8b-ERR API hataları alana veya tek iletiye iner (S3 plan hakkı, tekrar kural)', () => {
    expect(
      branchDiscountFailure({ code: 'ENTITLEMENT_LIMIT_REACHED', details: { key: 'x' } }),
    ).toEqual({ fields: {}, messageKey: 'branchPricing.not_entitled' });
    expect(branchDiscountFailure({ code: 'NOT_FOUND' }).messageKey).toBe(
      'branchPricing.not_connected',
    );
    expect(
      branchDiscountFailure({ code: 'VALIDATION_FAILED', details: { target: ['duplicate'] } })
        .messageKey,
    ).toBe('branchPricing.discount.duplicate');
    expect(
      branchDiscountFailure({ code: 'VALIDATION_FAILED', details: { branchId: ['inactive'] } })
        .messageKey,
    ).toBe('branchPricing.branch_unavailable');
    expect(
      branchDiscountFailure({
        code: 'VALIDATION_FAILED',
        details: { validFrom: ['must_be_future_day'], validTo: ['before_valid_from'] },
      }),
    ).toEqual({
      fields: { validFrom: 'must_be_future_day', validTo: 'before_valid_from' },
      messageKey: undefined,
    });
    expect(branchDiscountFailure(new Error('x')).messageKey).toBe('errors.INTERNAL_ERROR');
  });

  it('F3.8b-S4 hariç bitiş sınırından toptancının saatinde son gün (dahil)', () => {
    // Bakı UTC+4: 2027-01-01 00:00 yerel = 2026-12-31T20:00Z → son gün 31 Aralık.
    expect(branchDiscountLastDay('2026-12-31T20:00:00.000Z', 'Asia/Baku')).toBe('2026-12-31');
    expect(branchDiscountLastDay('2027-01-01T00:00:00.000Z', 'UTC')).toBe('2026-12-31');
  });
});

describe('F3.8b bağlantı arama (Müfettiş #103 M1)', () => {
  const match = (item: { buyerId: string }) => item.buyerId === 'b21';
  const page = Array.from({ length: 20 }, (_, i) => ({ buyerId: `b${String(i + 1)}` }));

  it('F3.8b-M1 ilk 20 müşteride yoksa sonraki sayfa beklenir, bulununca döner', () => {
    expect(pagedLookup(undefined, match, { hasNextPage: false, isError: false })).toEqual({
      state: 'loading',
    });
    expect(pagedLookup(page, match, { hasNextPage: true, isError: false })).toEqual({
      state: 'loading',
    });
    expect(
      pagedLookup([...page, { buyerId: 'b21' }], match, { hasNextPage: false, isError: false }),
    ).toEqual({ state: 'found', item: { buyerId: 'b21' } });
  });

  it('F3.8b-M1 sayfalar bitti veya hata varsa missing', () => {
    expect(pagedLookup(page, match, { hasNextPage: false, isError: false })).toEqual({
      state: 'missing',
    });
    expect(pagedLookup(page, match, { hasNextPage: true, isError: true })).toEqual({
      state: 'missing',
    });
  });
});
