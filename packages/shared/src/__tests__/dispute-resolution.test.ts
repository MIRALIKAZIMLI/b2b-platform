// F5.4 itiraz çözümü formu (web + mobil ortak; sunucu yine denetler ve toplamı kendisi hesaplar).
import { describe, expect, it } from 'vitest';
import {
  buildResolveDisputeBody,
  canResolveDispute,
  checkResolutionForm,
  initialResolutionForm,
  previewResolutionTotal,
  type ResolutionForm,
} from '../order-view';
import { orderResolveDisputeSchema } from '../orders';

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';

const ITEMS = [
  { id: A, qtyApproved: '10.000', unitPrice: '10.0000', vatRate: '18.00' },
  { id: B, qtyApproved: '2.500', unitPrice: '4.0000', vatRate: '0.00' },
];

function form(overrides: Partial<ResolutionForm>): ResolutionForm {
  return { ...initialResolutionForm(ITEMS), ...overrides };
}

describe('F5.4 itiraz çözümü formu', () => {
  it('F5.4-AC8 düğme yalnız izinli toptancıda, açık itirazlı disputed siparişte', () => {
    const perms = [{ code: 'orders.resolve_dispute' }];
    const open = { status: 'disputed' as const, dispute: { status: 'open' } };
    expect(canResolveDispute('seller', open, perms)).toBe(true);
    expect(canResolveDispute('buyer', open, perms)).toBe(false);
    expect(canResolveDispute('seller', open, [{ code: 'orders.view' }])).toBe(false);
    expect(
      canResolveDispute('seller', { status: 'delivered', dispute: { status: 'accepted' } }, perms),
    ).toBe(false);
    expect(canResolveDispute('seller', { status: 'disputed', dispute: null }, perms)).toBe(false);
  });

  it('F5.4-AC8 varsayılan form onaylanan miktarla dolu; karar ve not zorunlu (K1 = A)', () => {
    const initial = initialResolutionForm(ITEMS);
    expect([...initial.delivered.values()]).toEqual(['10', '2.5']);
    expect(checkResolutionForm(ITEMS, initial).error).toBe('decision_required');
    expect(checkResolutionForm(ITEMS, form({ decision: 'reject' })).error).toBe('note_required');
    expect(checkResolutionForm(ITEMS, form({ decision: 'reject', note: '   ' })).error).toBe(
      'note_required',
    );
    expect(
      checkResolutionForm(ITEMS, form({ decision: 'reject', note: 'x'.repeat(1001) })).error,
    ).toBe('note_too_long');
  });

  it('F5.4-AC8 ret yalnız not gönderir (satır alanları yok sayılır)', () => {
    const f = form({
      decision: 'reject',
      note: '  Zədə yoxdur  ',
      delivered: new Map([[A, '3']]),
    });
    expect(checkResolutionForm(ITEMS, f).error).toBeNull();
    const body = buildResolveDisputeBody(ITEMS, f);
    expect(body).toEqual({ decision: 'reject', note: 'Zədə yoxdur' });
    expect(orderResolveDisputeSchema.safeParse(body).success).toBe(true);
  });

  it('F5.4-AC8 kabulde azalma zorunlu, artış ve geçersiz miktar satırda hata', () => {
    expect(checkResolutionForm(ITEMS, form({ decision: 'accept', note: 'n' })).error).toBe(
      'no_reduction',
    );
    const bad = checkResolutionForm(
      ITEMS,
      form({
        decision: 'accept',
        note: 'n',
        delivered: new Map([
          [A, '11'],
          [B, '-1'],
        ]),
      }),
    );
    expect(bad.error).toBe('lines_invalid');
    expect(bad.lines.get(A)).toBe('exceeds');
    expect(bad.lines.get(B)).toBe('invalid');
  });

  it('F5.4-AC8 kabul yalnız azalan satırları gönderir; boş alan onaylanan sayılır', () => {
    const f = form({
      decision: 'accept',
      note: '2 qutu əzilib',
      delivered: new Map([
        [A, '8'],
        [B, ''],
      ]),
    });
    const body = buildResolveDisputeBody(ITEMS, f);
    expect(body).toEqual({
      decision: 'accept',
      note: '2 qutu əzilib',
      lines: [{ itemId: A, qtyDelivered: '8' }],
    });
    expect(orderResolveDisputeSchema.safeParse(body).success).toBe(true);
    expect(() => buildResolveDisputeBody(ITEMS, form({ decision: 'accept', note: 'n' }))).toThrow();
  });

  it('F5.4-AC8 kabul penceresinde yeni toplam önizlemesi (KDV hariç / dahil)', () => {
    // KDV hariç: a 8×10 = 80 + %18 = 94.40; b 2.5×4 = 10 → 104.40
    const reduced = form({
      decision: 'accept',
      delivered: new Map([
        [A, '8'],
        [B, '2.5'],
      ]),
    });
    expect(previewResolutionTotal(ITEMS, reduced, false)).toBe('104.40');
    // Varsayılan (azalma yok) = orijinal toplam: 100×1.18 + 10 = 128.00
    expect(previewResolutionTotal(ITEMS, form({}), false)).toBe('128.00');
    // KDV dahil: 80 + 10 = 90.00
    expect(previewResolutionTotal(ITEMS, reduced, true)).toBe('90.00');
    // Geçersiz miktar → önizleme yok
    expect(previewResolutionTotal(ITEMS, form({ delivered: new Map([[A, '11']]) }), false)).toBe(
      null,
    );
  });
});
