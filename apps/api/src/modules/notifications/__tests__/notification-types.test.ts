// F2.13a (US-054 "İstek kabul / red"): yanıt olayları toptancı tarafındaki alıcıya bildirim olur;
// F2.15a: iptal bildirimi alıcı başına `connection.cancel_notice`; `connection.cancelled` bildirim değil.
import { randomUUID } from 'node:crypto';
import { VOEN_REJECT_REASONS } from '@b2b/shared';
import { describe, expect, it } from 'vitest';
import { intentsForEvent, NOTIFICATION_EVENT_TYPES } from '../notification-types';
import { NOTIFICATION_TEMPLATES } from '../seed/notifications.seed';

describe('bildirim türleri (F2.13a)', () => {
  it('US-054 kabul ve red olayı satıcı işletmesi adına, konu istek kimliği', () => {
    const payload = {
      requestId: randomUUID(),
      sellerId: randomUUID(),
      buyerId: randomUUID(),
      userId: randomUUID(),
    };
    expect(
      intentsForEvent('connection.accepted', { ...payload, connectionId: randomUUID() }),
    ).toEqual([
      {
        userId: payload.userId,
        businessId: payload.sellerId,
        type: 'connection_accepted',
        subjectId: payload.requestId,
        params: {},
      },
    ]);
    expect(intentsForEvent('connection.rejected', payload)).toEqual([
      {
        userId: payload.userId,
        businessId: payload.sellerId,
        type: 'connection_rejected',
        subjectId: payload.requestId,
        params: {},
      },
    ]);
    expect(NOTIFICATION_EVENT_TYPES).not.toContain('connection.cancelled');
  });

  it('F2.15a-T7 iptal bildirimi karşı tarafın işletmesi adına, konu bağlantı; gerekçe yok', () => {
    const payload = { connectionId: randomUUID(), businessId: randomUUID(), userId: randomUUID() };
    expect(intentsForEvent('connection.cancel_notice', payload)).toEqual([
      {
        userId: payload.userId,
        businessId: payload.businessId,
        type: 'connection_cancelled',
        subjectId: payload.connectionId,
        params: {},
      },
    ]);
    expect(NOTIFICATION_EVENT_TYPES).toContain('connection.cancel_notice');
    // Engel bilgisi şablona da girmez (Mimar notu 3).
    for (const text of Object.values(NOTIFICATION_TEMPLATES.connection_cancelled ?? {})) {
      expect(JSON.stringify(text)).not.toMatch(/blok|блок|engel/i);
    }
  });

  it('US-026-AC1 süre doldu bildirimi toptancı işletmesi adına, konu istek', () => {
    const payload = {
      requestId: randomUUID(),
      sellerId: randomUUID(),
      buyerId: randomUUID(),
      userId: randomUUID(),
    };
    expect(intentsForEvent('connection.request_expired', payload)).toEqual([
      {
        userId: payload.userId,
        businessId: payload.sellerId,
        type: 'connection_request_expired',
        subjectId: payload.requestId,
        params: {},
      },
    ]);
    expect(NOTIFICATION_EVENT_TYPES).toContain('connection.request_expired');
  });

  it('US-054 yeni türlerin az/ru/tr şablonu var', () => {
    for (const type of [
      'connection_accepted',
      'connection_rejected',
      'connection_cancelled',
      'connection_request_expired',
    ]) {
      const template = NOTIFICATION_TEMPLATES[type];
      expect(Object.keys(template ?? {}).sort()).toEqual(['az', 'ru', 'tr']);
    }
  });
});

describe('VÖEN reddi bildirimi (F2.18)', () => {
  it('US-015 AC2 olay perakendeci adminine gerekçe koduyla bildirim olur', () => {
    const payload = { businessId: randomUUID(), userId: randomUUID(), reason: 'name_mismatch' };
    expect(intentsForEvent('buyer.voen_rejected', payload)).toEqual([
      {
        userId: payload.userId,
        businessId: payload.businessId,
        type: 'voen_rejected',
        subjectId: payload.businessId,
        params: { reason: 'name_mismatch' },
      },
    ]);
    expect(NOTIFICATION_EVENT_TYPES).toContain('buyer.voen_rejected');
  });

  it('US-015 AC2 listede olmayan gerekçe (serbest metin) reddedilir', () => {
    expect(() =>
      intentsForEvent('buyer.voen_rejected', {
        businessId: randomUUID(),
        userId: randomUUID(),
        reason: '<b>serbest metin</b>',
      }),
    ).toThrow();
  });

  it('US-015 AC2 her gerekçe kodunun ve genel metnin az/ru/tr şablonu var', () => {
    for (const key of [
      'voen_rejected',
      ...VOEN_REJECT_REASONS.map((reason) => `voen_rejected.${reason}`),
    ]) {
      expect(Object.keys(NOTIFICATION_TEMPLATES[key] ?? {}).sort()).toEqual(['az', 'ru', 'tr']);
    }
  });
});

describe('platform kaynaklı bağlantı kapatma bildirimi (F2.18)', () => {
  it('US-016 AC2 arşivde toptancı adminine ayrı tür, konu bağlantı', () => {
    const payload = { connectionId: randomUUID(), businessId: randomUUID(), userId: randomUUID() };
    expect(intentsForEvent('connection.platform_closed_notice', payload)).toEqual([
      {
        userId: payload.userId,
        businessId: payload.businessId,
        type: 'connection_closed_by_platform',
        subjectId: payload.connectionId,
        params: {},
      },
    ]);
    expect(NOTIFICATION_EVENT_TYPES).toContain('connection.platform_closed_notice');
  });

  it('US-016 AC2 platform kapatma metni az/ru/tr, karşı taraf iptal metninden farklı', () => {
    const platform = NOTIFICATION_TEMPLATES.connection_closed_by_platform;
    const cancelled = NOTIFICATION_TEMPLATES.connection_cancelled;
    expect(Object.keys(platform ?? {}).sort()).toEqual(['az', 'ru', 'tr']);
    for (const lang of ['az', 'ru', 'tr'] as const) {
      expect(platform?.[lang].body).not.toBe(cancelled?.[lang].body);
    }
  });
});

describe('şube onayı bildirimleri (F4.2a)', () => {
  it('F4.2a-NOTIF onaya gönderildi ve geri gönderildi: alıcıya, konu şube; az/ru/tr şablon', () => {
    const payload = {
      cartId: randomUUID(),
      buyerId: randomUUID(),
      branchId: randomUUID(),
      userId: randomUUID(),
    };
    for (const [event, type] of [
      ['cart.approval_requested', 'cart_approval_requested'],
      ['cart.returned', 'cart_returned'],
    ] as const) {
      expect(intentsForEvent(event, payload)).toEqual([
        {
          userId: payload.userId,
          businessId: payload.buyerId,
          type,
          subjectId: payload.branchId,
          params: {},
        },
      ]);
      expect(NOTIFICATION_EVENT_TYPES).toContain(event);
      expect(Object.keys(NOTIFICATION_TEMPLATES[type] ?? {}).sort()).toEqual(['az', 'ru', 'tr']);
    }
  });

  it('F4.2a-NOTIF yükte serbest metin (not) yok', () => {
    expect(() =>
      intentsForEvent('cart.returned', {
        cartId: randomUUID(),
        buyerId: randomUUID(),
        branchId: randomUUID(),
        userId: 'not-uuid',
      }),
    ).toThrow();
  });
});

describe('toptancı kararı bildirimleri (F4.4a)', () => {
  const base = {
    orderId: randomUUID(),
    sellerId: randomUUID(),
    buyerId: randomUUID(),
    userId: randomUUID(),
  };

  it('F4.4a-AC2 tam onay, kısmi onay ve red: perakendeci alıcısına, konu sipariş; az/ru/tr şablon', () => {
    for (const [event, payload, type] of [
      ['order.approved', { ...base, outcome: 'full' }, 'order_approved'],
      ['order.approved', { ...base, outcome: 'partial' }, 'order_approved_with_changes'],
      ['order.rejected', base, 'order_rejected'],
    ] as const) {
      expect(intentsForEvent(event, payload)).toEqual([
        {
          userId: base.userId,
          businessId: base.buyerId,
          type,
          subjectId: base.orderId,
          params: {},
        },
      ]);
      expect(NOTIFICATION_EVENT_TYPES).toContain(event);
      expect(Object.keys(NOTIFICATION_TEMPLATES[type] ?? {}).sort()).toEqual(['az', 'ru', 'tr']);
    }
  });

  it('F4.4a-AC3 onay yükünde bilinmeyen sonuç kodu reddedilir', () => {
    expect(() => intentsForEvent('order.approved', { ...base, outcome: 'x' })).toThrow();
  });
});

describe('sipariş iptali bildirimleri (F4.5, K1 = A)', () => {
  const base = {
    orderId: randomUUID(),
    sellerId: randomUUID(),
    buyerId: randomUUID(),
    userId: randomUUID(),
  };

  it('F4.5-AC1 F4.5-AC2 iptal edenin karşı tarafına, konu sipariş; az/ru/tr şablon', () => {
    for (const [by, businessId, type] of [
      ['buyer', base.sellerId, 'order_cancelled_by_buyer'],
      ['seller', base.buyerId, 'order_cancelled_by_seller'],
    ] as const) {
      expect(intentsForEvent('order.cancelled', { ...base, by })).toEqual([
        { userId: base.userId, businessId, type, subjectId: base.orderId, params: {} },
      ]);
      expect(Object.keys(NOTIFICATION_TEMPLATES[type] ?? {}).sort()).toEqual(['az', 'ru', 'tr']);
    }
    expect(NOTIFICATION_EVENT_TYPES).toContain('order.cancelled');
  });
});

describe('teslimat bildirimleri (F5.1a, V13)', () => {
  const order = {
    orderId: randomUUID(),
    sellerId: randomUUID(),
    buyerId: randomUUID(),
    userId: randomUUID(),
  };

  it('US-046-AC1 atama kargocuya, konu teslimat; adres/telefon yükte yok; az/ru/tr şablon', () => {
    const payload = {
      deliveryId: randomUUID(),
      orderId: order.orderId,
      sellerId: order.sellerId,
      userId: order.userId,
    };
    expect(intentsForEvent('delivery.assigned', payload)).toEqual([
      {
        userId: payload.userId,
        businessId: payload.sellerId,
        type: 'delivery_assigned',
        subjectId: payload.deliveryId,
        params: {},
      },
    ]);
    expect(NOTIFICATION_EVENT_TYPES).toContain('delivery.assigned');
    expect(Object.keys(NOTIFICATION_TEMPLATES.delivery_assigned ?? {}).sort()).toEqual([
      'az',
      'ru',
      'tr',
    ]);
  });

  it('US-046-AC2 yola çıktı perakendeciye (gönderen + şube onaylayıcıları), konu sipariş; az/ru/tr şablon', () => {
    expect(intentsForEvent('order.shipped', order)).toEqual([
      {
        userId: order.userId,
        businessId: order.buyerId,
        type: 'order_shipped',
        subjectId: order.orderId,
        params: {},
      },
    ]);
    expect(NOTIFICATION_EVENT_TYPES).toContain('order.shipped');
    expect(Object.keys(NOTIFICATION_TEMPLATES.order_shipped ?? {}).sort()).toEqual([
      'az',
      'ru',
      'tr',
    ]);
  });
  it('US-048-AC5 onay bekleyen bildirimi 3 dilde otomatik onay süresini ({hours}) söyler; hatırlatma da', () => {
    for (const type of ['order_delivered_pending', 'order_confirm_reminder'] as const) {
      const templates = NOTIFICATION_TEMPLATES[type];
      expect(Object.keys(templates ?? {}).sort(), type).toEqual(['az', 'ru', 'tr']);
      for (const lang of ['az', 'ru', 'tr'] as const) {
        expect(templates?.[lang].body, `${type} ${lang}`).toContain('{hours}');
      }
    }
    expect(intentsForEvent('order.delivered_pending', { ...order, hours: 48 })[0]?.params).toEqual({
      hours: 48,
    });
  });

  it('US-048-AC1 US-048-AC2 teslim kesinleşti ve itiraz toptancıya, konu sipariş; açıklama yükte yok; K1 hatırlatma perakendeciye', () => {
    expect(intentsForEvent('order.delivered', { ...order, by: 'system' })).toEqual([
      {
        userId: order.userId,
        businessId: order.sellerId,
        type: 'order_delivered',
        subjectId: order.orderId,
        params: {},
      },
    ]);
    expect(intentsForEvent('order.disputed', { ...order, disputeType: 'damaged' })).toEqual([
      {
        userId: order.userId,
        businessId: order.sellerId,
        type: 'order_disputed',
        subjectId: order.orderId,
        params: {},
      },
    ]);
    // F5.3a-AC12: serbest metin yükte kabul edilmez (strict olmayan şema fazlalığı atar, kod listesi dışı red).
    expect(() =>
      intentsForEvent('order.disputed', { ...order, disputeType: 'Mal əzilib' }),
    ).toThrow();
    expect(intentsForEvent('order.confirm_reminder', { ...order, hours: 18 })).toEqual([
      {
        userId: order.userId,
        businessId: order.buyerId,
        type: 'order_confirm_reminder',
        subjectId: order.orderId,
        params: { hours: 18 },
      },
    ]);
    for (const event of ['order.delivered', 'order.disputed', 'order.confirm_reminder']) {
      expect(NOTIFICATION_EVENT_TYPES).toContain(event);
    }
    for (const type of ['order_delivered', 'order_disputed', 'order_confirm_reminder'] as const) {
      expect(Object.keys(NOTIFICATION_TEMPLATES[type] ?? {}).sort(), type).toEqual([
        'az',
        'ru',
        'tr',
      ]);
    }
  });
  it('US-048-AC4 itiraz sonucu perakendeciye, konu sipariş; karar kod, not yükte yok; 3 dil', () => {
    const order = {
      orderId: '0190a5b2-7c3e-7d4f-8a1b-2c3d4e5f6a70',
      sellerId: '0190a5b2-7c3e-7d4f-8a1b-2c3d4e5f6a71',
      buyerId: '0190a5b2-7c3e-7d4f-8a1b-2c3d4e5f6a72',
      userId: '0190a5b2-7c3e-7d4f-8a1b-2c3d4e5f6a73',
    };
    expect(intentsForEvent('order.dispute_resolved', { ...order, decision: 'accepted' })).toEqual([
      {
        userId: order.userId,
        businessId: order.buyerId,
        type: 'order_dispute_resolved',
        subjectId: order.orderId,
        params: {},
      },
    ]);
    expect(() =>
      intentsForEvent('order.dispute_resolved', { ...order, decision: 'Bir koli əskik idi' }),
    ).toThrow();
    expect(NOTIFICATION_EVENT_TYPES).toContain('order.dispute_resolved');
    expect(Object.keys(NOTIFICATION_TEMPLATES.order_dispute_resolved ?? {}).sort()).toEqual([
      'az',
      'ru',
      'tr',
    ]);
  });
  it('F5.7a-AC7 tahsilat bildirimleri: posted perakendeciye tutar + para birimi, pending/rejected toptancıya; notsuz; 3 dil', () => {
    const payment = {
      paymentId: '0190a5b2-7c3e-7d4f-8a1b-2c3d4e5f6a80',
      sellerId: '0190a5b2-7c3e-7d4f-8a1b-2c3d4e5f6a81',
      buyerId: '0190a5b2-7c3e-7d4f-8a1b-2c3d4e5f6a82',
      userId: '0190a5b2-7c3e-7d4f-8a1b-2c3d4e5f6a83',
    };
    expect(
      intentsForEvent('payment.posted', { ...payment, amount: '120.50', currency: 'AZN' }),
    ).toEqual([
      {
        userId: payment.userId,
        businessId: payment.buyerId,
        type: 'payment_posted',
        subjectId: payment.paymentId,
        params: { amount: '120.50', currency: 'AZN' },
      },
    ]);
    for (const [event, type] of [
      ['payment.pending_review', 'payment_pending_review'],
      ['payment.rejected', 'payment_rejected'],
    ] as const) {
      expect(intentsForEvent(event, payment)).toEqual([
        {
          userId: payment.userId,
          businessId: payment.sellerId,
          type,
          subjectId: payment.paymentId,
          params: {},
        },
      ]);
      expect(NOTIFICATION_EVENT_TYPES).toContain(event);
    }
    expect(() =>
      intentsForEvent('payment.rejected', { ...payment, userId: 'not-a-uuid' }),
    ).toThrow();
    for (const type of ['payment_posted', 'payment_pending_review', 'payment_rejected'] as const) {
      expect(Object.keys(NOTIFICATION_TEMPLATES[type] ?? {}).sort(), type).toEqual([
        'az',
        'ru',
        'tr',
      ]);
    }
  });
});
