// Audit kayıt adlarının tek kaynağı (F1.9; F6.2'de API'den buraya taşındı: web süzgeci ve çeviri
// anahtarları da kullanır). Yeni işlem türü buraya eklenir; AuditService bu listede olmayan
// `action` / `target_type` değerini reddeder. Biçim: `<hedef>.<fiil>` (data-model §4.1).
import { z } from 'zod';
import type { PlatformRole } from './platform-roles';

export const AUDIT_ACTIONS = [
  'setting.updated',
  'otp.locked',
  'session.refresh_reused',
  'membership.role_changed',
  'membership.removed',
  'membership.scope_changed',
  'role.created',
  'role.updated',
  'seller.created',
  'seller.activation_resent',
  'invitation.accepted',
  'invitation.created',
  'invitation.revoked',
  'seller_application.approved',
  'seller_application.rejected',
  'buyer.registered',
  'business.voen_changed',
  'business.profile_updated',
  'business.privacy_updated',
  'warehouse.created',
  'warehouse.updated',
  'branch.created',
  'branch.updated',
  'seller_profile.updated',
  'service_areas.updated',
  'role_template.created',
  'role_template.updated',
  'job_title.created',
  'job_title.updated',
  'job_title.deleted',
  'connection.accepted',
  'block.created',
  'block.deleted',
  'connection.terms_updated',
  'connection.cancelled',
  // F2.18 (US-015, US-016): platform admininin perakendeci işlemleri; hedef `business`. Gerekçe
  // kodu ve admin notu audit'e girer; kişisel veri (telefon, ad) girmez.
  'business.voen_verified',
  'business.voen_rejected',
  'business.suspended',
  'business.unsuspended',
  'business.archived',
  'business.purged',
  // F2.17 (US-027): bağlantısız hesap; hedef `business`. Pasifleşme ve arşiv aktörü `system`,
  // yeniden açılma aktörü giriş yapan kullanıcı. Kişisel veri girmez (yalnız aşama ve sayılar).
  'business.dormant_deactivated',
  'business.dormant_archived',
  'business.dormant_purged',
  'business.reactivated',
  // F3.1 (US-028): birim kataloğu (G); işletmesiz kayıt.
  'unit.created',
  'unit.updated',
  'unit_conversion.saved',
  'unit_conversion.deleted',
  // F3.2a (US-029): kategori, marka, faaliyet alanı (G). Marka talebi toptancı işletmesine yazılır.
  'category.created',
  'category.updated',
  'brand.created',
  'brand.updated',
  'brand.requested',
  'brand.approved',
  'brand.rejected',
  'activity_type.created',
  'activity_type.updated',
  // F3.3a (US-030 AC6, kart K10): yalnız ürün durum değişiklikleri; oluşturma/düzenleme yazılmaz.
  'product.published',
  'product.archived',
  'product.restored',
  // F3.6a (US-034, kart K8): fiyat listesi; toplu fiyatta yalnız satır sayısı ve gün.
  'price_list.created',
  'price_list.updated',
  'price_list.archived',
  'price_list.restored',
  'price_list.items_set',
  // F3.5c (US-031 AC3, kart K16): içe aktarma uygulandı; yalnız sayılar (ürün başına kayıt yok).
  'import.applied',
  // F3.7a (US-035, kart K8): müşteri fiyatı. Kaldırma satırları sildiği için fiyat değerleri yazılır.
  'customer_price.set',
  'customer_price.removed',
  // F3.8 (US-036): şube fiyatı (`after.branchId`) ve şube indirimi kuralı.
  'branch_price.set',
  'branch_price.removed',
  'branch_discount.created',
  'branch_discount.updated',
  'branch_discount.removed',
  // F3.9 (US-037): kademeli indirim; ambalajın önceki ve yeni kademeleri (boş = kaldırıldı).
  'tier_price.set',
  // F3.10 (US-038 AC2): varyantın var/yok işareti; yalnız değer değişince (before/after isAvailable).
  'variant.availability_set',
  // F5.1a (US-046 AC1, V3): kargocu atandı / değişti; before/after yalnız kargocu üyelik kimliği.
  'delivery.assigned',
  'delivery.reassigned',
  // F5.5 (US-049 AC1): dış kargoya verildi; after yalnız sipariş kimliği ve sağlayıcı (firma/takip no yok).
  'delivery.shipped_manual',
  // F6.2 (US-057 AC1, #127): dış kargo ulaştı (F5.5 carrier-delivered); after yalnız sipariş kimliği.
  'delivery.carrier_delivered',
  // F5.3a (US-048): teslim onayı (kişi ya da otomatik; after sipariş kimliği ve `auto`) ve itiraz
  // (after sipariş, itiraz kimliği, tür, fotoğraf var mı; 🔒 açıklama audit'e girmez).
  'delivery.confirmed',
  'delivery.disputed',
  // F5.4 (US-048 AC4): toptancı itirazı çözdü (karar, değişen satır sayısı, tutar; not girmez).
  'delivery.dispute_resolved',
  // F5.6a (S5 = A, S6 = A): açılış bakiyesi ve elle düzeltme; after tür, taraf, tutar, para birimi,
  // perakendeci (gerekçe serbest metin: audit'e girmez, kayıtta değişmez saklı).
  'ledger.opening_balance_posted',
  'ledger.adjustment_posted',
  // F5.7a (US-051): tahsilat girişi (after çift, durum, yöntem, tutar, para birimi, teslimat), karar
  // (onay/red) ve kargocu nakdinin teslim alınması. Not ve inceleme notu audit'e girmez.
  'payment.created',
  'payment.reviewed',
  'courier_cash.handed_over',
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

// otp_challenge: hedef kimliği challengeId; telefon audit'e yazılmaz (F1.5a).
// session_family: hedef kimliği oturum ailesi (family_id), F1.5b.
// membership: hedef kimliği üyelik (memberships.id); kime = before/after.userId (F1.8a, US-013 AC4).
// business: hedef kimliği işletme (businesses.id; F2.1a toptancı açılışı, aktivasyon yeniden gönderimi;
// F2.3a perakendeci kaydı; F2.4 VÖEN ve profil düzenleme; F2.10 görünürlük ayarları).
// invitation: hedef kimliği davet (invitations.id); token, özeti ve telefon audit'e yazılmaz
// (F2.1a; F2.7a ekip daveti oluşturma / geri çekme).
// seller_application: hedef kimliği başvuru (seller_applications.id; F2.2 onay / ret).
// warehouse: hedef kimliği depo (warehouses.id; F2.6). Satıcı profili ve hizmet bölgeleri
// (F2.6) hedef olarak `business` kullanır.
// role: hedef kimliği işletme rolü (roles.id; F2.8 özel rol oluşturma / düzenleme; before/after ad
// ve izinler).
// role_template / job_title: hedef kimliği platform rol şablonu / unvan (G tabloları; F2.9 admin
// kataloğu, işletmesiz kayıt `business_id = null`; before/after ad, izinler, sürüm, aktiflik).
// unit / unit_conversion: hedef kimliği birim kodu (`KGM`) / `<from>:<to>` (`KGM:GRM`); F3.1 admin
// kataloğu, `business_id = null`; before/after ad, kısaltma, ondalık izni, aktiflik, oran.
// category / brand / activity_type: hedef kimliği kayıt kimliği (G; F3.2a). Admin işlemi
// `business_id = null`; marka talebi (`brand.requested`) talep eden toptancının işletmesiyle.
// product: hedef kimliği ürün (products.id; F3.3a durum değişikliği, işletme = toptancı; before/
// after yalnız durum).
// price_list: hedef kimliği fiyat listesi (price_lists.id; F3.6a, işletme = toptancı). Toplu fiyatta
// after yalnız satır sayısı ve geçerlilik anı; fiyat değerleri audit'e yazılmaz (tablo geçmişi tutar).
// customer_price: hedef kimliği perakendeci (buyer_id; F3.7a, işletme = toptancı). `set`: before
// ambalaj başına önceki geçerli müşteri fiyatı, after gün + yazılan fiyatlar; `removed`: before
// silinen satırlar (fiyat ve geçerlilik anı).
// tier_price: hedef kimliği ambalaj seviyesi (product_packaging.id; F3.9, işletme = toptancı); before
// ve after ambalajın bütün kademeleri (eşik artan; boş liste = kademe yok).
// connection: hedef kimliği bağlantı (connections.id; F2.13a kabul, after: istek kimliği, veri
// paylaşım onayı, vade). block: hedef kimliği engellenen satıcı (sellerId; işletme = alıcı).
export const AUDIT_TARGET_TYPES = [
  'setting',
  'otp_challenge',
  'session_family',
  'membership',
  'business',
  'invitation',
  'seller_application',
  'warehouse',
  'branch',
  'role',
  'role_template',
  'job_title',
  'connection',
  'block',
  'unit',
  'unit_conversion',
  'category',
  'brand',
  'activity_type',
  'product',
  'price_list',
  'import_job',
  'customer_price',
  // F3.8: hedef kimliği branch_discounts.id (şube fiyatı `customer_price` hedefinde, alıcı kimliği).
  'branch_discount',
  'tier_price',
  // F3.10: hedef kimliği product_variants.id.
  'product_variant',
  // F5.1a: hedef kimliği deliveries.id (işletme = toptancı; adres/telefon yazılmaz).
  'delivery',
  // F5.6a: hedef kimliği ledger_entries.id (işletme = toptancı).
  'ledger_entry',
  // F5.7a: hedef kimliği payments.id / courier_cash.id (işletme = toptancı).
  'payment',
  'courier_cash',
] as const;
export type AuditTargetType = (typeof AUDIT_TARGET_TYPES)[number];

// ---------------------------------------------------------------- okuma (F6.2, US-057 AC2)

export const AUDIT_PAGE_DEFAULT = 50;
export const AUDIT_PAGE_MAX = 100;
/** Bir istekte en çok süzülebilecek işlem adı. */
export const AUDIT_ACTION_FILTER_MAX = 20;

const actionListSchema = z
  .string()
  .transform((value) =>
    value
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item !== ''),
  )
  .pipe(z.array(z.enum(AUDIT_ACTIONS)).min(1).max(AUDIT_ACTION_FILTER_MAX));

const auditQueryShape = {
  action: actionListSchema.optional(),
  actorUserId: z.uuid().optional(),
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
  cursor: z.string().min(1).max(200).optional(),
  limit: z.coerce.number().int().min(1).max(AUDIT_PAGE_MAX).default(AUDIT_PAGE_DEFAULT),
};

function fromNotAfterTo(query: { from?: string | undefined; to?: string | undefined }): boolean {
  return (
    query.from === undefined ||
    query.to === undefined ||
    Date.parse(query.from) <= Date.parse(query.to)
  );
}

/** `GET /audit-logs` sorgusu (kiracı). İşletme yalnız `X-Business-Id` bağlamından gelir. */
export const auditLogQuerySchema = z
  .strictObject(auditQueryShape)
  .refine(fromNotAfterTo, { message: 'from_after_to', path: ['to'] });
export type AuditLogQuery = z.infer<typeof auditLogQuerySchema>;

/** `GET /admin/audit-logs` sorgusu (platform; M1): ek olarak isteğe bağlı `businessId`. */
export const adminAuditLogQuerySchema = z
  .strictObject({ ...auditQueryShape, businessId: z.uuid().optional() })
  .refine(fromNotAfterTo, { message: 'from_after_to', path: ['to'] });
export type AdminAuditLogQuery = z.infer<typeof adminAuditLogQuerySchema>;

export type AuditActorType = 'user' | 'system' | 'platform';

/** openapi `AuditLogEntry`. `ip` yanıtta yoktur; 🔒 alanlar `***`. */
export interface AuditLogEntryView {
  readonly id: string;
  readonly occurredAt: string;
  readonly actor: {
    readonly type: AuditActorType;
    readonly userId: string | null;
    /** Kiracı ucunda yalnız işletmenin (herhangi durumdaki) üyesi için dolu (M3). */
    readonly name: string | null;
  };
  readonly impersonated: boolean;
  readonly businessId: string | null;
  /** Yalnız platform ucunda dolu. */
  readonly businessName: string | null;
  readonly action: string;
  readonly targetType: string;
  readonly targetId: string;
  readonly before: unknown;
  readonly after: unknown;
  readonly requestId: string | null;
}

export interface AuditLogPageView {
  readonly items: readonly AuditLogEntryView[];
  readonly nextCursor: string | null;
}

/** Platform audit ekranı ve `GET /admin/audit-logs` rolleri (F6.2 M2; perakendeci yönetimi okumasıyla aynı). */
export const AUDIT_ADMIN_READ_ROLES = [
  'super_admin',
  'operations',
  'support',
] as const satisfies readonly PlatformRole[];

// ---------------------------------------------------------------- ekran (F6.2 web)

export interface AuditFieldChange {
  /** Nokta ile birleşik yol (`terms.paymentTermDays`); dizi öğesi `[0]`. Kök değer için boş. */
  readonly path: string;
  readonly before: unknown;
  readonly after: unknown;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Satır açılınca gösterilen fark: yalnız değişen yaprak alanlar (iç içe nesnelerde yol). `***`
 * (maske) olduğu gibi kalır; iki taraf da `***` ise değişmemiş sayılır. Diziler bütün olarak
 * karşılaştırılır (sıra önemli; kademe ve fiyat listeleri). Eksik taraf `undefined`.
 */
export function auditDiff(before: unknown, after: unknown, prefix = ''): AuditFieldChange[] {
  if (isPlainObject(before) && isPlainObject(after)) {
    const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
    return keys.flatMap((key) =>
      auditDiff(before[key], after[key], prefix === '' ? key : `${prefix}.${key}`),
    );
  }
  // Kökte null/eksik taraf (ör. yalnız `after` yazan işlem): karşı nesnenin alanları tek tek.
  const missing = (value: unknown) => value === undefined || (prefix === '' && value === null);
  if (missing(before) && isPlainObject(after)) return auditDiff({}, after, prefix);
  if (missing(after) && isPlainObject(before)) return auditDiff(before, {}, prefix);
  if (before === null && after === null) return [];
  if (sameJson(before, after)) return [];
  return [{ path: prefix, before, after }];
}

/**
 * Aktör adı (M3): adı olan aktör adıyla; adsız `user` "Kullanıcı", `platform` "Platform ekibi",
 * `system` "Sistem" (çeviri anahtarı `audit.actor.<tür>`).
 */
export function auditActorLabelKey(actor: {
  readonly type: AuditActorType;
  readonly name: string | null;
}): { readonly name: string } | { readonly key: `actor.${AuditActorType}` } {
  if (actor.type !== 'system' && actor.name !== null && actor.name !== '')
    return { name: actor.name };
  return { key: `actor.${actor.type}` };
}

/** Bilinen işlem adı mı? (çeviri anahtarı yoksa ekran ham adı gösterir). */
export function isAuditAction(value: string): value is AuditAction {
  return (AUDIT_ACTIONS as readonly string[]).includes(value);
}
