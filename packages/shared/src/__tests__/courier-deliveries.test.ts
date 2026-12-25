import { describe, expect, it } from 'vitest';
import { pushRoute } from '../connections';
import {
  canDepart,
  canMarkDelivery,
  canSubmitDelivered,
  canUseCourierScreen,
  DELIVERY_FAILURE_NOTE_MAX,
  DELIVERY_FAILURE_REASONS,
  type DeliveryFailureReason,
  deliveredRequestBody,
  deliveryDeliveredSchema,
  deliveryFailedSchema,
  failedRequestBody,
  validateFailureForm,
  type CourierDeliveryView,
  courierAmountText,
  courierDeliverySections,
  courierLinks,
  departErrorOutcome,
} from '../deliveries';
import { visibleMenu } from '../menu';

const ID = (n: number) => `0190a3b4-0000-7000-8000-0000000000${String(n).padStart(2, '0')}`;

function delivery(overrides: Partial<CourierDeliveryView> = {}): CourierDeliveryView {
  return {
    id: ID(1),
    status: 'assigned',
    orderId: ID(50),
    orderNumber: 'S-100',
    buyerName: 'Market',
    branchName: 'Mərkəz',
    addressLine: 'Nizami küç. 5',
    regionId: null,
    geoLat: null,
    geoLng: null,
    contactName: 'Əli',
    contactPhone: '+994 50 123 45 67',
    amountToCollect: '1234.50',
    currency: 'AZN',
    assignedAt: '2026-12-24T08:00:00.000Z',
    departedAt: null,
    requireDeliveryPhoto: false,
    ...overrides,
  };
}

const perms = (...codes: string[]) => codes.map((code) => ({ code }));

describe('F5.1c kargocu mobil "Bugün"', () => {
  it('F5.1c-AC1 liste iki bölüme ayrılır; bölüm içinde atama zamanına göre en eski önce', () => {
    const items = [
      delivery({ id: ID(3), assignedAt: '2026-12-24T10:00:00.000Z' }),
      delivery({ id: ID(2), status: 'in_transit', assignedAt: '2026-12-24T07:00:00.000Z' }),
      delivery({ id: ID(1), assignedAt: '2026-12-24T09:00:00.000Z' }),
    ];
    const sections = courierDeliverySections(items);
    expect(sections.toDepart.map((item) => item.id)).toEqual([ID(1), ID(3)]);
    expect(sections.inTransit.map((item) => item.id)).toEqual([ID(2)]);
    expect(courierDeliverySections([])).toEqual({ toDepart: [], inTransit: [] });
  });

  it('F5.1c-AC1 tutar decimal metninden biçimlenir (number kayması yok) ve para birimi doğru', () => {
    expect(courierAmountText(delivery({ amountToCollect: '1234.50' }), 'tr')).toBe('₼1.234,50');
    // 0.1 + 0.2 gibi kayan nokta hatası yaratacak değer metin olarak kalır.
    expect(courierAmountText(delivery({ amountToCollect: '0.30' }), 'az')).toContain('0,30');
    expect(
      courierAmountText(delivery({ currency: 'USD', amountToCollect: '10.00' }), 'tr'),
    ).toContain('USD');
    expect(() => courierAmountText(delivery({ amountToCollect: '12,5' }), 'tr')).toThrow(TypeError);
  });

  it('F5.1c-AC2 menü öğesi ve ekran yalnız delivery.update_own ile', () => {
    expect(canUseCourierScreen(perms('delivery.update_own'))).toBe(true);
    expect(canUseCourierScreen(perms('delivery.view', 'delivery.assign'))).toBe(false);
    const keys = (codes: string[]) => visibleMenu('seller', codes).map((item) => item.key);
    expect(keys(['delivery.update_own'])).toContain('my_deliveries');
    expect(keys(['delivery.view'])).not.toContain('my_deliveries');
    expect(keys([])).not.toContain('my_deliveries');
    expect(
      visibleMenu('seller', ['delivery.update_own']).find((item) => item.key === 'my_deliveries')
        ?.mobileOnly,
    ).toBe(true);
  });

  it('F5.1c-AC3 "Yola çıktım" yalnız assigned + izin + istek sürmüyorken', () => {
    const own = perms('delivery.update_own');
    expect(canDepart(delivery(), own)).toBe(true);
    expect(canDepart(delivery({ status: 'in_transit' }), own)).toBe(false);
    expect(canDepart(delivery(), perms('delivery.view'))).toBe(false);
    // İstek sürerken ikinci dokunuş izinli değil (çift dokunuşta tek istek).
    expect(canDepart(delivery(), own, true)).toBe(false);
  });

  it('F5.1c-AC3 hata eşleme: 409 durum değişti, 404 kart düşer, 403 izin yok', () => {
    expect(departErrorOutcome(409)).toBe('changed');
    expect(departErrorOutcome(404)).toBe('gone');
    expect(departErrorOutcome(403)).toBe('no_access');
    expect(departErrorOutcome(500)).toBe('failed');
    expect(departErrorOutcome(0)).toBe('failed');
  });

  it('F5.1c-AC4 delivery_assigned dokunuşu "Bugün"e, order_* sipariş detayına gider', () => {
    expect(pushRoute({ type: 'delivery_assigned', id: ID(1) }, 'seller')).toEqual({
      area: 'seller',
      path: 'my-deliveries',
    });
    // Kargocu bildirimi perakendeci işletmesi seçiliyken yanlış ekran açmaz.
    expect(pushRoute({ type: 'delivery_assigned', id: ID(1) }, 'buyer')).toBeUndefined();
    expect(pushRoute({ type: 'order_shipped', id: ID(50) }, 'buyer')).toEqual({
      area: 'buyer',
      path: 'orders',
      orderId: ID(50),
    });
    expect(pushRoute({ type: 'order_submitted', id: ID(50) }, 'seller')?.orderId).toBe(ID(50));
    // Kimlik yoksa, UUID değilse ya da alan bilinmiyorsa yönlendirme yok.
    expect(pushRoute({ type: 'order_shipped' }, 'buyer')).toBeUndefined();
    expect(pushRoute({ type: 'order_shipped', id: '../x' }, 'buyer')).toBeUndefined();
    expect(pushRoute({ type: 'order_shipped', id: ID(50) })).toBeUndefined();
  });

  it('F5.1c-AC5 telefon ve harita bağlantısı yalnız veri varsa; konum önce, yoksa adres', () => {
    const withGeo = delivery({ geoLat: '40.4093', geoLng: '49.8671' });
    expect(courierLinks(withGeo, 'android')).toEqual({
      phoneUrl: 'tel:+994501234567',
      mapUrl: 'geo:40.4093,49.8671?q=40.4093,49.8671',
    });
    expect(courierLinks(withGeo, 'ios').mapUrl).toBe(
      'https://maps.apple.com/?ll=40.4093,49.8671&q=40.4093,49.8671',
    );
    const byAddress = courierLinks(delivery(), 'android');
    expect(byAddress.mapUrl).toBe(`geo:0,0?q=${encodeURIComponent('Nizami küç. 5')}`);
    expect(courierLinks(delivery(), 'ios').mapUrl).toBe(
      `https://maps.apple.com/?q=${encodeURIComponent('Nizami küç. 5')}`,
    );
    // Arşivli perakendeci: iletişim boş → telefon düğmesi yok.
    expect(courierLinks(delivery({ contactPhone: null, contactName: null }), 'ios').phoneUrl).toBe(
      null,
    );
    // Bozuk telefon ve geçersiz konum bağlantı üretmez; konum geçersizse adrese düşer.
    expect(courierLinks(delivery({ contactPhone: 'abc' }), 'ios').phoneUrl).toBe(null);
    expect(courierLinks(delivery({ geoLat: '91', geoLng: '10' }), 'android').mapUrl).toContain(
      'geo:0,0',
    );
    // Ne konum ne adres: harita yok.
    expect(courierLinks(delivery({ addressLine: '  ' }), 'ios').mapUrl).toBe(null);
  });
});

describe('F5.2b kargocu teslim formu', () => {
  it('US-047-AC2 fotoğraf zorunluyken fotoğrafsız "Teslim ettim" kapalı; istek sürerken kapalı', () => {
    expect(canSubmitDelivered({ requirePhoto: true, hasPhoto: false, busy: false })).toBe(false);
    expect(canSubmitDelivered({ requirePhoto: true, hasPhoto: true, busy: false })).toBe(true);
    expect(canSubmitDelivered({ requirePhoto: false, hasPhoto: false, busy: false })).toBe(true);
    expect(canSubmitDelivered({ requirePhoto: false, hasPhoto: true, busy: true })).toBe(false);
  });

  it('US-047-AC1 "Teslim ettim" yalnız yoldaki teslimatta ve izinle; gövdede konum çifti birlikte', () => {
    const courier = [{ code: 'delivery.update_own' }];
    expect(canMarkDelivery({ status: 'in_transit' }, courier)).toBe(true);
    expect(canMarkDelivery({ status: 'assigned' }, courier)).toBe(false);
    expect(canMarkDelivery({ status: 'in_transit' }, [{ code: 'orders.view' }])).toBe(false);
    const at = '2026-12-25T09:00:00.000Z';
    expect(deliveredRequestBody({ deliveredAt: at })).toEqual({ deliveredAt: at });
    const body = deliveredRequestBody({
      deliveredAt: at,
      location: { lat: 40.4, lng: 49.8 },
      photoFileId: '0190a3b4-0000-7000-8000-0000000000f1',
    });
    expect(body).toEqual({
      deliveredAt: at,
      lat: 40.4,
      lng: 49.8,
      photoFileId: '0190a3b4-0000-7000-8000-0000000000f1',
    });
    expect(deliveryDeliveredSchema.safeParse(body).success).toBe(true);
  });

  it("US-047-AC4 5 neden; other'da not zorunlu; not ≤500; boş not gönderilmez", () => {
    expect(DELIVERY_FAILURE_REASONS).toEqual([
      'closed',
      'not_reachable',
      'refused',
      'address_wrong',
      'other',
    ]);
    const rows: [DeliveryFailureReason | undefined, string, string | null][] = [
      [undefined, '', 'reason_required'],
      ['closed', '', null],
      ['refused', '  ', null],
      ['other', '', 'note_required'],
      ['other', '   ', 'note_required'],
      ['other', 'Qapı bağlıdır', null],
      ['closed', 'x'.repeat(DELIVERY_FAILURE_NOTE_MAX), null],
      ['other', 'x'.repeat(DELIVERY_FAILURE_NOTE_MAX + 1), 'note_too_long'],
    ];
    for (const [reason, note, expected] of rows) {
      expect(validateFailureForm(reason, note)).toBe(expected);
    }
    expect(failedRequestBody({ reason: 'closed', note: '   ' })).toEqual({ reason: 'closed' });
    const full = failedRequestBody({
      reason: 'other',
      note: ' Qapı bağlıdır ',
      location: { lat: 40.4, lng: 49.8 },
    });
    expect(full).toEqual({ reason: 'other', note: 'Qapı bağlıdır', lat: 40.4, lng: 49.8 });
    expect(deliveryFailedSchema.safeParse(full).success).toBe(true);
  });
});
