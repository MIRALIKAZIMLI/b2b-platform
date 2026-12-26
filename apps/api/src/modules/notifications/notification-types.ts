// Bildirim türleri ve outbox olayı → bildirim eşlemesi (US-054, F1.11).
// US-054 tablosundaki olaylar ilgili modüller yazıldıkça eklenir (her olay: tür, alıcılar, konu
// kimliği). Alıcılar olayı yazan modülde çözülür; olay alıcı başınadır (F2.9: yeni şablon sürümü).
import { VOEN_REJECT_REASONS } from '@b2b/shared';
import { z } from 'zod';

/** Tercih anahtarları ve şablon türleri. */
export const NOTIFICATION_TYPES = [
  'test',
  'role_template_version',
  'connection_request',
  'connection_accepted',
  'connection_rejected',
  'connection_cancelled',
  'connection_request_expired',
  'voen_rejected',
  'connection_closed_by_platform',
  'dormant_profile_reminder',
  'new_buyer_in_region',
  'dormant_warning',
  'brand_request_approved',
  'brand_request_rejected',
  'order_submitted',
  'cart_approval_requested',
  'cart_returned',
  'order_approved',
  'order_approved_with_changes',
  'order_rejected',
  'order_cancelled_by_buyer',
  'order_cancelled_by_seller',
  'delivery_assigned',
  'order_shipped',
  'order_delivered_pending',
  'delivery_failed',
  'delivery_unassigned',
  'delivery_cancelled',
  'ledger_entry_posted',
  'order_delivered',
  'order_disputed',
  'order_confirm_reminder',
  'order_dispute_resolved',
  'payment_posted',
  'payment_pending_review',
  'payment_rejected',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

const TYPE_SET: ReadonlySet<string> = new Set(NOTIFICATION_TYPES);

export function isNotificationType(value: string): value is NotificationType {
  return TYPE_SET.has(value);
}

/** Bir alıcıya gidecek bildirim (yalnızca kimlik, kod, sayı; kişisel veri yok). */
export interface NotificationIntent {
  readonly userId: string;
  readonly businessId: string | null;
  readonly type: NotificationType;
  /** Uygulamanın ayrıntıyı API'den çekeceği kayıt kimliği (`data.id`). */
  readonly subjectId: string;
  /** Şablon yer tutucuları (`{ad}`); yalnızca kod veya sayı. */
  readonly params: Readonly<Record<string, string | number>>;
}

const testPayload = z.object({ userId: z.uuid(), ref: z.uuid() });
const templateVersionPayload = z.object({
  templateId: z.uuid(),
  version: z.number().int(),
  businessId: z.uuid(),
  userId: z.uuid(),
});
const connectionRequestPayload = z.object({
  requestId: z.uuid(),
  sellerId: z.uuid(),
  buyerId: z.uuid(),
  userId: z.uuid(),
});

const connectionResponsePayload = z.object({
  requestId: z.uuid(),
  sellerId: z.uuid(),
  buyerId: z.uuid(),
  userId: z.uuid(),
});

/** F2.18 (US-015 AC2): VÖEN reddi; `reason` sabit kod listesinden (şablon değişkeni). */
const voenRejectedPayload = z.object({
  businessId: z.uuid(),
  userId: z.uuid(),
  reason: z.enum(VOEN_REJECT_REASONS),
});

/** İptal bildirimi; `businessId` alıcının (karşı tarafın) işletmesi. */
const connectionCancelNoticePayload = z.object({
  connectionId: z.uuid(),
  businessId: z.uuid(),
  userId: z.uuid(),
});

/**
 * Kabul / red / süre doldu bildirimi toptancı tarafına; konu istek kimliği (US-054 "İstek kabul /
 * red / süre doldu").
 */
function connectionResponseIntents(
  type: 'connection_accepted' | 'connection_rejected' | 'connection_request_expired',
): (payload: unknown) => NotificationIntent[] {
  return (payload: unknown) => {
    const event = connectionResponsePayload.parse(payload);
    return [
      {
        userId: event.userId,
        businessId: event.sellerId,
        type,
        subjectId: event.requestId,
        params: {},
      },
    ];
  };
}

/** F2.17 (US-027): bağlantısız hesap olayları. */
const dormantReminderPayload = z.object({
  businessId: z.uuid(),
  userId: z.uuid(),
  stage: z.enum(['reminded_7', 'reminded_30']),
});
const dormantNewBuyerPayload = z.object({
  buyerId: z.uuid(),
  businessId: z.uuid(),
  userId: z.uuid(),
});
const dormantWarningPayload = z.object({
  businessId: z.uuid(),
  userId: z.uuid(),
  days: z.number().int(),
});

/** F3.2a: marka talebi kararı. */
const brandDecidedPayload = z.object({
  brandId: z.uuid(),
  businessId: z.uuid(),
  userId: z.uuid(),
  decision: z.enum(['approved', 'rejected']),
});

/** F4.3a: yeni sipariş (satıcıdaki `orders.approve` izinli üye). */
const cartApprovalPayload = z.object({
  cartId: z.uuid(),
  buyerId: z.uuid(),
  branchId: z.uuid(),
  userId: z.uuid(),
});

const orderApprovedPayload = z.object({
  orderId: z.uuid(),
  sellerId: z.uuid(),
  buyerId: z.uuid(),
  userId: z.uuid(),
  outcome: z.enum(['full', 'partial']),
});
const orderCancelledPayload = z.object({
  orderId: z.uuid(),
  sellerId: z.uuid(),
  buyerId: z.uuid(),
  userId: z.uuid(),
  by: z.enum(['buyer', 'seller']),
});
const orderSubmittedPayload = z.object({
  orderId: z.uuid(),
  sellerId: z.uuid(),
  buyerId: z.uuid(),
  userId: z.uuid(),
});
const deliveryAssignedPayload = z.object({
  deliveryId: z.uuid(),
  orderId: z.uuid(),
  sellerId: z.uuid(),
  userId: z.uuid(),
});
const ledgerEntryPostedPayload = z.object({
  entryId: z.uuid(),
  sellerId: z.uuid(),
  buyerId: z.uuid(),
  userId: z.uuid(),
  kind: z.enum(['opening_balance', 'adjustment']),
  side: z.enum(['debit', 'credit']),
  amount: z.string(),
  currency: z.string(),
});
// F5.7a: tahsilat olayları (yükte kimlik; `payment.posted`'da tutar + para birimi kodu).
const paymentPayload = z.object({
  paymentId: z.uuid(),
  sellerId: z.uuid(),
  buyerId: z.uuid(),
  userId: z.uuid(),
});
const paymentPostedPayload = paymentPayload.extend({
  amount: z.string(),
  currency: z.string(),
});
const orderDeliveredPendingPayload = orderSubmittedPayload.extend({
  hours: z.number().int().positive(),
});
const orderDeliveredPayload = orderSubmittedPayload.extend({
  by: z.enum(['buyer', 'system']),
});
const orderDisputedPayload = orderSubmittedPayload.extend({
  disputeType: z.enum(['missing', 'damaged', 'not_received']),
});
const orderDisputeResolvedPayload = orderSubmittedPayload.extend({
  decision: z.enum(['accepted', 'rejected']),
});

/** F5.2a: toptancı tarafındaki teslimat bildirimleri (konu teslimat; yükte yalnız kimlik). */
function deliveryIntent(
  type: 'delivery_failed' | 'delivery_unassigned' | 'delivery_cancelled',
): (payload: unknown) => NotificationIntent[] {
  return (payload) => {
    const event = deliveryAssignedPayload.parse(payload);
    return [
      {
        userId: event.userId,
        businessId: event.sellerId,
        type,
        subjectId: event.deliveryId,
        params: {},
      },
    ];
  };
}

/** Outbox olay türü → bildirimler. Yük outbox'ta zaten doğrulanmıştır; burada yeniden okunur. */
const EVENTS: ReadonlyMap<string, (payload: unknown) => NotificationIntent[]> = new Map([
  [
    'notification.test',
    (payload: unknown): NotificationIntent[] => {
      const event = testPayload.parse(payload);
      return [
        { userId: event.userId, businessId: null, type: 'test', subjectId: event.ref, params: {} },
      ];
    },
  ],
  [
    // F2.9 (US-012 AC2): işletme adminine "yeni şablon sürümü"; konu şablon kimliği.
    'role_template.version_published',
    (payload: unknown): NotificationIntent[] => {
      const event = templateVersionPayload.parse(payload);
      return [
        {
          userId: event.userId,
          businessId: event.businessId,
          type: 'role_template_version',
          subjectId: event.templateId,
          params: { version: event.version },
        },
      ];
    },
  ],
  [
    // F2.12a (US-021 AC1, US-054 "Yeni bağlantı isteği"): perakendeci adminine; konu istek
    // kimliği. Toptancının adı bildirime girmez (yalnız kod/sayı); uygulama isteği API'den açar.
    'connection.request_created',
    (payload: unknown): NotificationIntent[] => {
      const event = connectionRequestPayload.parse(payload);
      return [
        {
          userId: event.userId,
          businessId: event.buyerId,
          type: 'connection_request',
          subjectId: event.requestId,
          params: {},
        },
      ];
    },
  ],
  // F2.13a: perakendeci yanıtı; perakendecinin adı bildirime girmez (yalnız kod/sayı).
  ['connection.accepted', connectionResponseIntents('connection_accepted')],
  ['connection.rejected', connectionResponseIntents('connection_rejected')],
  // F2.16 (US-026 AC1): süre dolumu; perakendecinin adı bildirime girmez.
  ['connection.request_expired', connectionResponseIntents('connection_request_expired')],
  [
    // F2.15a (US-054 "Bağlantı iptal edildi"): karşı tarafın adminine; konu bağlantı kimliği.
    // İptal eden işletmenin adı ve gerekçesi (engel dahil) bildirime girmez (Mimar notu 3).
    'connection.cancel_notice',
    (payload: unknown): NotificationIntent[] => {
      const event = connectionCancelNoticePayload.parse(payload);
      return [
        {
          userId: event.userId,
          businessId: event.businessId,
          type: 'connection_cancelled',
          subjectId: event.connectionId,
          params: {},
        },
      ];
    },
  ],
  [
    // F2.18 (US-016 AC2, D2 = A): arşivlenen perakendecinin bağlantısı platformca kapandı; toptancının
    // her aktif adminine ayrı tür ("karşı taraf iptal etti" değil). Perakendecinin adı girmez.
    'connection.platform_closed_notice',
    (payload: unknown): NotificationIntent[] => {
      const event = connectionCancelNoticePayload.parse(payload);
      return [
        {
          userId: event.userId,
          businessId: event.businessId,
          type: 'connection_closed_by_platform',
          subjectId: event.connectionId,
          params: {},
        },
      ];
    },
  ],
  [
    // F2.18 (US-015 AC2): perakendecinin her aktif adminine; konu işletme kimliği. Gerekçe kodu
    // `voen_rejected.<reason>` şablonunu seçer; admin notu bildirime girmez (yalnız audit).
    'buyer.voen_rejected',
    (payload: unknown): NotificationIntent[] => {
      const event = voenRejectedPayload.parse(payload);
      return [
        {
          userId: event.userId,
          businessId: event.businessId,
          type: 'voen_rejected',
          subjectId: event.businessId,
          params: { reason: event.reason },
        },
      ];
    },
  ],
  [
    // F2.17 (US-027 AC1): perakendeci adminine profil hatırlatması; konu işletme kimliği.
    'buyer.dormant_reminder',
    (payload: unknown): NotificationIntent[] => {
      const event = dormantReminderPayload.parse(payload);
      return [
        {
          userId: event.userId,
          businessId: event.businessId,
          type: 'dormant_profile_reminder',
          subjectId: event.businessId,
          params: {},
        },
      ];
    },
  ],
  [
    // F2.17 (US-027 AC1): toptancı adminine "bölgede yeni perakendeci"; konu perakendecinin
    // kimliği (dizinde açılır). Perakendecinin adı bildirime girmez (yalnız kod/sayı).
    'buyer.dormant_new_buyer',
    (payload: unknown): NotificationIntent[] => {
      const event = dormantNewBuyerPayload.parse(payload);
      return [
        {
          userId: event.userId,
          businessId: event.businessId,
          type: 'new_buyer_in_region',
          subjectId: event.buyerId,
          params: {},
        },
      ];
    },
  ],
  [
    // F2.17 (US-027 AC2): perakendeci adminine "N gün sonra pasifleşecek"; konu işletme kimliği.
    'buyer.dormant_warning',
    (payload: unknown): NotificationIntent[] => {
      const event = dormantWarningPayload.parse(payload);
      return [
        {
          userId: event.userId,
          businessId: event.businessId,
          type: 'dormant_warning',
          subjectId: event.businessId,
          params: { days: event.days },
        },
      ];
    },
  ],
  [
    // F3.2a (US-029 AC2, K5): marka talebi kararı toptancıya; konu marka kimliği. Marka adı
    // serbest metin olduğu için bildirime girmez; uygulama talep listesini API'den açar.
    'brand.request_decided',
    (payload: unknown): NotificationIntent[] => {
      const event = brandDecidedPayload.parse(payload);
      return [
        {
          userId: event.userId,
          businessId: event.businessId,
          type: event.decision === 'approved' ? 'brand_request_approved' : 'brand_request_rejected',
          subjectId: event.brandId,
          params: {},
        },
      ];
    },
  ],
  [
    // F4.3a (US-054 "Yeni sipariş"): toptancının sipariş onay izni olan üyesine; konu sipariş
    // kimliği. Perakendecinin adı ve tutar bildirime girmez; uygulama siparişi API'den açar.
    'order.submitted',
    (payload: unknown): NotificationIntent[] => {
      const event = orderSubmittedPayload.parse(payload);
      return [
        {
          userId: event.userId,
          businessId: event.sellerId,
          type: 'order_submitted',
          subjectId: event.orderId,
          params: {},
        },
      ];
    },
  ],
  [
    // F4.4a (US-043 AC1–AC2, US-054): siparişi gönderene ve şube onaylayıcılarına; konu sipariş.
    // Kısmi onay ayrı tür (değişiklik özeti uygulamada, siparişin satırlarında).
    'order.approved',
    (payload: unknown): NotificationIntent[] => {
      const event = orderApprovedPayload.parse(payload);
      return [
        {
          userId: event.userId,
          businessId: event.buyerId,
          type: event.outcome === 'full' ? 'order_approved' : 'order_approved_with_changes',
          subjectId: event.orderId,
          params: {},
        },
      ];
    },
  ],
  [
    // F4.4a (US-043 AC3, US-054): alıcılar onayla aynı; gerekçe bildirime girmez.
    'order.rejected',
    (payload: unknown): NotificationIntent[] => {
      const event = orderSubmittedPayload.parse(payload);
      return [
        {
          userId: event.userId,
          businessId: event.buyerId,
          type: 'order_rejected',
          subjectId: event.orderId,
          params: {},
        },
      ];
    },
  ],
  [
    // F4.5 (K1 = A): perakendeci iptal ettiyse toptancının onay yetkilisine, toptancı iptal ettiyse
    // gönderen + şube onaylayıcısına; konu sipariş. Gerekçe bildirime girmez (siparişte görünür).
    'order.cancelled',
    (payload: unknown): NotificationIntent[] => {
      const event = orderCancelledPayload.parse(payload);
      const byBuyer = event.by === 'buyer';
      return [
        {
          userId: event.userId,
          businessId: byBuyer ? event.sellerId : event.buyerId,
          type: byBuyer ? 'order_cancelled_by_buyer' : 'order_cancelled_by_seller',
          subjectId: event.orderId,
          params: {},
        },
      ];
    },
  ],
  [
    // F5.1a (US-046 AC1, V13): kargocuya; konu teslimat kimliği. Adres, telefon ve tutar bildirime
    // girmez (R57); uygulama "Bugün" listesini API'den açar.
    'delivery.assigned',
    (payload: unknown): NotificationIntent[] => {
      const event = deliveryAssignedPayload.parse(payload);
      return [
        {
          userId: event.userId,
          businessId: event.sellerId,
          type: 'delivery_assigned',
          subjectId: event.deliveryId,
          params: {},
        },
      ];
    },
  ],
  [
    // F5.1a (US-046 AC2, US-054 "Sipariş yola çıktı"): gönderen + şube onaylayıcılarına; konu sipariş.
    'order.shipped',
    (payload: unknown): NotificationIntent[] => {
      const event = orderSubmittedPayload.parse(payload);
      return [
        {
          userId: event.userId,
          businessId: event.buyerId,
          type: 'order_shipped',
          subjectId: event.orderId,
          params: {},
        },
      ];
    },
  ],
  [
    // F5.2a (US-047 AC1, US-048 AC5; E6): şubenin onaylayıcılarına; konu sipariş. Süre (saat) ayardan.
    'order.delivered_pending',
    (payload: unknown): NotificationIntent[] => {
      const event = orderDeliveredPendingPayload.parse(payload);
      return [
        {
          userId: event.userId,
          businessId: event.buyerId,
          type: 'order_delivered_pending',
          subjectId: event.orderId,
          params: { hours: event.hours },
        },
      ];
    },
  ],
  [
    // F5.3a (US-048 AC1, AC3; V13): toptancıya; konu sipariş. Kim kesinleştirdi (perakendeci / sistem).
    'order.delivered',
    (payload: unknown): NotificationIntent[] => {
      const event = orderDeliveredPayload.parse(payload);
      return [
        {
          userId: event.userId,
          businessId: event.sellerId,
          type: 'order_delivered',
          subjectId: event.orderId,
          // `by` yükte (raporlama, KPI-05); metin kod çevirmediği için şablona girmez.
          params: {},
        },
      ];
    },
  ],
  [
    // F5.3a (US-048 AC2; V13): toptancıya; tür kod, açıklama bildirime girmez (sipariş detayında).
    'order.disputed',
    (payload: unknown): NotificationIntent[] => {
      const event = orderDisputedPayload.parse(payload);
      return [
        {
          userId: event.userId,
          businessId: event.sellerId,
          type: 'order_disputed',
          subjectId: event.orderId,
          // Tür sipariş detayında çevrilmiş görünür; şablon kod çevirmez.
          params: {},
        },
      ];
    },
  ],
  [
    // F5.4 (US-048 AC4): perakendeciye (itirazı açan + şube onaylayıcıları); konu sipariş. Karar kod;
    // toptancının notu bildirime girmez (sipariş detayında).
    'order.dispute_resolved',
    (payload: unknown): NotificationIntent[] => {
      const event = orderDisputeResolvedPayload.parse(payload);
      return [
        {
          userId: event.userId,
          businessId: event.buyerId,
          type: 'order_dispute_resolved',
          subjectId: event.orderId,
          params: {},
        },
      ];
    },
  ],
  [
    // F5.3a (K1 = A): şube onaylayıcılarına bir kez; kalan süre (saat).
    'order.confirm_reminder',
    (payload: unknown): NotificationIntent[] => {
      const event = orderDeliveredPendingPayload.parse(payload);
      return [
        {
          userId: event.userId,
          businessId: event.buyerId,
          type: 'order_confirm_reminder',
          subjectId: event.orderId,
          params: { hours: event.hours },
        },
      ];
    },
  ],
  // F5.2a (US-047 AC4, V13): toptancının `orders.approve` yetkilileri + atayana. Konum bildirime girmez.
  ['delivery.failed', deliveryIntent('delivery_failed')],
  // F5.2a (Müfettiş #122 N2): yeniden atamada eski kargocuya.
  ['delivery.unassigned', deliveryIntent('delivery_unassigned')],
  // F5.2a (S2 = B): sipariş iptal edilince kargocuya (gerekçe bildirime girmez).
  ['delivery.cancelled', deliveryIntent('delivery_cancelled')],
  [
    // F5.6a (K2 = A): perakendecinin adminlerine; konu cari kaydı. Tutar ve para birimi kod/sayı;
    // gerekçe bildirime girmez (cari ekranında görünür).
    'ledger.entry_posted',
    (payload: unknown): NotificationIntent[] => {
      const event = ledgerEntryPostedPayload.parse(payload);
      return [
        {
          userId: event.userId,
          businessId: event.buyerId,
          type: 'ledger_entry_posted',
          subjectId: event.entryId,
          params: { amount: event.amount, currency: event.currency },
        },
      ];
    },
  ],
  [
    // F5.7a (K1 = A): perakendecinin adminlerine; konu ödeme. Tutar ve para birimi kod/sayı.
    'payment.posted',
    (payload: unknown): NotificationIntent[] => {
      const event = paymentPostedPayload.parse(payload);
      return [
        {
          userId: event.userId,
          businessId: event.buyerId,
          type: 'payment_posted',
          subjectId: event.paymentId,
          params: { amount: event.amount, currency: event.currency },
        },
      ];
    },
  ],
  [
    // F5.7a (US-051 AC4): toptancının `ledger.payment.review` yetkililerine (giren hariç).
    'payment.pending_review',
    (payload: unknown): NotificationIntent[] => {
      const event = paymentPayload.parse(payload);
      return [
        {
          userId: event.userId,
          businessId: event.sellerId,
          type: 'payment_pending_review',
          subjectId: event.paymentId,
          params: {},
        },
      ];
    },
  ],
  [
    // F5.7a (V14): giren temsilciye; red notu bildirime girmez.
    'payment.rejected',
    (payload: unknown): NotificationIntent[] => {
      const event = paymentPayload.parse(payload);
      return [
        {
          userId: event.userId,
          businessId: event.sellerId,
          type: 'payment_rejected',
          subjectId: event.paymentId,
          params: {},
        },
      ];
    },
  ],
  [
    // F4.2a (US-041 AC1, US-054): şube onaylayıcısına; konu şube kimliği (uygulama o şubenin
    // sepetini açar). Tutar ve gönderen adı bildirime girmez.
    'cart.approval_requested',
    (payload: unknown): NotificationIntent[] => {
      const event = cartApprovalPayload.parse(payload);
      return [
        {
          userId: event.userId,
          businessId: event.buyerId,
          type: 'cart_approval_requested',
          subjectId: event.branchId,
          params: {},
        },
      ];
    },
  ],
  [
    // F4.2a (US-041 AC3, US-054): onaya gönderene; konu şube kimliği. Not metni bildirime girmez,
    // uygulama sepeti açınca görünür.
    'cart.returned',
    (payload: unknown): NotificationIntent[] => {
      const event = cartApprovalPayload.parse(payload);
      return [
        {
          userId: event.userId,
          businessId: event.buyerId,
          type: 'cart_returned',
          subjectId: event.branchId,
          params: {},
        },
      ];
    },
  ],
]);

/** Bildirime dönüşen outbox olay türleri (`notifications` kuyruğu). */
export const NOTIFICATION_EVENT_TYPES: readonly string[] = [...EVENTS.keys()];

/** Olay yükünden bildirimleri üretir; bilinmeyen olayda boş liste. */
export function intentsForEvent(type: string, payload: unknown): NotificationIntent[] {
  return EVENTS.get(type)?.(payload) ?? [];
}
