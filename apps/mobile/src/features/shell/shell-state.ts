// Mobil kabuk kararları (F1.14b). Saf fonksiyonlar; ekranlar yalnızca sonucu çizer.
// Web (F1.13b `landing.ts`) ile aynı kural: alan = seçili işletmenin yeteneği. Mobilde platform
// paneli yok (productreport "Toptancı — Mobil", "Perakendeci — Mobil"); yalnız platform rolü olan
// kullanıcıya "web'den girin" bilgisi gösterilir.
import type { components } from '@b2b/api-client';
import { initialBusinessId, type MenuItem, pushRoute, visibleMenu } from '@b2b/shared';
import type { UpdateDecision } from '../../lib/app-config';

type Me = components['schemas']['Me'];
type Membership = components['schemas']['MembershipSummary'];

export type MobileArea = 'seller' | 'buyer';

/**
 * Varsayılan işletme (US-003 AC1): son kullanılan (`/me.lastBusinessId`, S8) üyelikler arasındaysa
 * o; değilse ilk aktif üyelik, yoksa ilk üyelik. Kural web ile ortak (`@b2b/shared`).
 */
export function defaultBusinessId(
  memberships: readonly Membership[],
  lastBusinessId: string | null = null,
): string | undefined {
  return initialBusinessId(memberships, lastBusinessId);
}

export type AreaResult =
  | { readonly kind: 'area'; readonly area: MobileArea }
  | { readonly kind: 'platform_only' }
  | { readonly kind: 'none' };

export function mobileAreaOf(me: Pick<Me, 'activeBusiness' | 'platformRole'>): AreaResult {
  const capability = me.activeBusiness?.capability;
  if (capability === 'seller' || capability === 'buyer') return { kind: 'area', area: capability };
  const platformRole = me.platformRole ?? null;
  return platformRole === null ? { kind: 'none' } : { kind: 'platform_only' };
}

/** F1.14-AC5: menü seçili işletmedeki izinlerden (`/me` → `activeBusiness.permissions`). */
export function mobileMenu(me: Pick<Me, 'activeBusiness'>, area: MobileArea): MenuItem[] {
  const codes = (me.activeBusiness?.permissions ?? []).map((item) => item.code);
  return visibleMenu(area, codes);
}

/**
 * Hazır menü öğesinin mobil adresi (expo-router; grup adı adreste yoktur). Yalnız mobilde ekranı
 * olan öğeler; diğerleri bağlantısız kalır. F2.4: perakendeci profili. F2.11b: dizin. F2.12b: istekler.
 * F3.11d: depo stoğu (Müfettiş #91: menüdeki "Stok" mobilde rotasızdı). F3.12c: ürünler. F4.1c: sepet.
 * F4.6c: siparişler (iki alanda aynı adres; taraf seçili işletmeden). F5.1c: kargocu "Bugün".
 * F5.6c: perakendeci "Borcum" (toptancı carisi mobilde yok; `seller:ledger` bağlantısız kalır).
 * F5.7b: kargocu "Üzerimdeki nakit", temsilci "Tahsilat gir".
 */
type MobileRoute =
  | '/business-profile'
  | '/directory'
  | '/requests'
  | '/incoming-requests'
  | '/suppliers'
  | '/branches'
  | '/stock'
  | '/products'
  | '/cart'
  | '/orders'
  | '/deliveries'
  | '/ledger'
  | '/my-cash'
  | '/collect-payment';

const MOBILE_ROUTES: Readonly<Record<string, MobileRoute>> = {
  'buyer:profile': '/business-profile',
  // F2.11b: satış temsilcisi perakendeci dizini (US-019, US-020).
  'seller:directory': '/directory',
  // F2.12b: gönderilen bağlantı istekleri (US-021).
  'seller:requests': '/requests',
  // F2.13b: gelen bağlantı istekleri + bloklananlar (US-023).
  'buyer:incoming_requests': '/incoming-requests',
  // F2.15b: bağlı toptancılar ve iptal (US-025).
  'buyer:suppliers': '/suppliers',
  // F2.5b: şubeler ve onay kuralı (US-010).
  'buyer:branches': '/branches',
  // F3.11d: depo stoğu, mal girişi, sayım (US-039).
  'seller:stock': '/stock',
  // F3.12c: perakendecinin ürün ekranı (US-032).
  'buyer:products': '/products',
  // F4.1c: şube sepeti (US-040).
  'buyer:cart': '/cart',
  // F4.6c: sipariş listesi ve detay (US-043, US-048); toptancı onayı detayda.
  'seller:orders': '/orders',
  'buyer:orders': '/orders',
  // F5.1c: kargocunun teslimat listesi (US-046 AC3).
  'seller:my_deliveries': '/deliveries',
  // F5.6c: perakendeci "Borcum" (US-050 AC3); detay `/ledger/[counterpartyId]`.
  'buyer:my_debt': '/ledger',
  // F5.7b: kargocu "Üzerimdeki nakit" ve temsilci "Tahsilat gir" (US-051 AC2, AC4).
  'seller:my_cash': '/my-cash',
  'seller:collect_payment': '/collect-payment',
};

/** Menü `path`'i → mobil adres (push dokunuşu için; `MOBILE_ROUTES` ile aynı ekranlar). */
const PATH_ROUTES: Readonly<Record<string, MobileRoute>> = {
  'seller:requests': '/requests',
  'buyer:incoming-requests': '/incoming-requests',
  'buyer:suppliers': '/suppliers',
  // F5.1c: `delivery_assigned` dokunuşu.
  'seller:my-deliveries': '/deliveries',
};

/** Push dokunuşunun adresi: sabit ekran ya da sipariş detayı (F5.1c). */
export type PushHref =
  MobileRoute | { readonly pathname: '/orders/[id]'; readonly params: { readonly id: string } };

/**
 * Push dokunuşunun açacağı ekran (F2.13b-AC7). Bildirim seçili işletmenin alanına aitse adres
 * döner; değilse (ör. toptancı bildirimi perakendeci işletmesi seçiliyken) `undefined` — uygulama
 * yalnız açılır, yanlış alanda boş ekran gösterilmez.
 */
export function pushHref(data: unknown, area: MobileArea | undefined): PushHref | undefined {
  if (area === undefined) return undefined;
  const target = pushRoute(data, area);
  if (target === undefined) return undefined;
  if (target.orderId !== undefined) {
    return { pathname: '/orders/[id]', params: { id: target.orderId } };
  }
  return PATH_ROUTES[`${target.area}:${target.path}`];
}

export function mobileHref(area: MobileArea, item: MenuItem): MobileRoute | undefined {
  return item.ready ? MOBILE_ROUTES[`${area}:${item.key}`] : undefined;
}

export type SessionState = 'pending' | 'error' | 'signed_in' | 'signed_out';

export type StartupScreen =
  | { readonly kind: 'loading' }
  | { readonly kind: 'update_required'; readonly storeUrl?: string }
  | { readonly kind: 'offline' }
  | { readonly kind: 'login' }
  | { readonly kind: 'home' };

/**
 * Açılış ekranı. Zorunlu güncelleme her şeyden önce (US-060 AC1). Oturum geri alınırken ağ
 * hatası (`error`: 5xx / bağlantı yok) giriş ekranına değil "Yeniden dene"ye gider; anahtar
 * cihazda kalır (Müfettiş #33 L1).
 */
export function startupScreen(
  update: UpdateDecision | 'pending',
  session: SessionState,
): StartupScreen {
  if (update === 'pending') return { kind: 'loading' };
  if (update.kind === 'required') {
    return update.storeUrl === undefined
      ? { kind: 'update_required' }
      : { kind: 'update_required', storeUrl: update.storeUrl };
  }
  switch (session) {
    case 'pending':
      return { kind: 'loading' };
    case 'error':
      return { kind: 'offline' };
    case 'signed_out':
      return { kind: 'login' };
    case 'signed_in':
      return { kind: 'home' };
  }
}
