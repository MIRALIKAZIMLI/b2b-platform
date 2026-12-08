// Sepet gönderimi ve şube onayı ekran kararları (F4.2b; US-041 AC1–AC4, US-042 AC3–AC4,
// US-006 AC4; F4 faz spesifikasyonu V6). Web ve mobil aynı saf kararları kullanır; tutar ve kural
// hesabı yalnız sunucuda (`approvalRequired`, gruplar, `SubmitResult`).
import type { CartLineStatus, CartStatus } from './cart';
import type { SkippedGroupReason } from './orders';

/**
 * Sepetin alt panelinde ne gösterilir:
 * - `send`: açık sepet, onay gerekmiyor ya da kişi bu şubenin onaylayıcısı (K1 = A) → "Sifarişi göndər".
 * - `request_approval`: açık sepet, onay gerekiyor ve kişi onaylayıcı değil → "Təsdiqə göndər".
 * - `approve`: onay bekleyen sepet, kişi onaylayıcı → "Təsdiqlə və göndər" + "Geri göndər".
 * - `waiting`: onay bekleyen sepet, kişi onaylayıcı değil → yalnız bilgi.
 * - `none`: göndermeye izin yok (`cart.submit` yok).
 */
export type CartSubmitMode = 'send' | 'request_approval' | 'approve' | 'waiting' | 'none';

export interface CartSubmitPermissions {
  /** `cart.submit` (kapsamı sunucu denetler; şube listesi zaten kapsama göre gelir). */
  readonly canSubmit: boolean;
  /** `cart.approve`. */
  readonly canApprove: boolean;
}

export function cartSubmitPermissions(
  permissions: readonly { readonly code: string }[],
): CartSubmitPermissions {
  const codes = new Set(permissions.map((permission) => permission.code));
  return { canSubmit: codes.has('cart.submit'), canApprove: codes.has('cart.approve') };
}

export function cartSubmitMode(
  cart: { readonly status: CartStatus; readonly approvalRequired: boolean },
  access: CartSubmitPermissions,
): CartSubmitMode {
  if (cart.status === 'pending_approval') return access.canApprove ? 'approve' : 'waiting';
  if (!access.canSubmit) return 'none';
  return cart.approvalRequired && !access.canApprove ? 'request_approval' : 'send';
}

/** Onay bekleyen sepette miktar düzenlemesi yalnız onaylayıcıya açık (F4.2a K2). */
export function cartEditable(
  cart: { readonly status: CartStatus },
  access: Pick<CartSubmitPermissions, 'canApprove'>,
): boolean {
  return cart.status === 'open' || access.canApprove;
}

/** Gönderimde sipariş olmayacak gruplar (sepette kalır): bağlantı yok veya en az tutar altı. */
export function cartHeldGroupCount(
  groups: readonly { readonly connectionActive: boolean; readonly belowMinimum: boolean }[],
): number {
  return groups.filter((group) => !group.connectionActive || group.belowMinimum).length;
}

/**
 * Gönderim hatasının çözüm ekranı (US-006 AC4; Müfettiş #109 notu): VÖEN yoksa işletme profili,
 * şube adresi boşsa şubeler. Diğer hatalar yalnız metin.
 */
export type CartSubmitFix = 'business_profile' | 'branches';

export function cartSubmitFix(code: string): CartSubmitFix | null {
  if (code === 'VOEN_REQUIRED') return 'business_profile';
  if (code === 'BRANCH_ADDRESS_REQUIRED') return 'branches';
  return null;
}

/** Geri gönderme notu (openapi `/cart/return`: boşluk dışında en az 1, en çok 500 karakter). */
export const CART_RETURN_NOTE_MAX = 500;

export function cartReturnNoteValid(note: string): boolean {
  const trimmed = note.trim();
  return trimmed.length > 0 && trimmed.length <= CART_RETURN_NOTE_MAX;
}

interface ResultInput {
  readonly orders: readonly {
    readonly id: string;
    readonly number: string;
    readonly sellerId: string;
    readonly total: { readonly amount: string; readonly currency: string };
  }[];
  readonly skippedGroups: readonly { readonly sellerId: string; readonly reason: string }[];
  readonly skippedItems: readonly {
    readonly sellerId: string;
    readonly packagingId: string;
    readonly status: string;
  }[];
  readonly priceChangedPackagingIds: readonly string[];
}

interface ResultCart {
  readonly groups: readonly {
    readonly sellerId: string;
    readonly sellerName: string;
    readonly items: readonly { readonly packagingId: string; readonly name: string }[];
  }[];
}

export interface CartResultView {
  readonly orders: readonly {
    readonly id: string;
    readonly number: string;
    readonly sellerName: string;
    readonly total: { readonly amount: string; readonly currency: string };
  }[];
  readonly skippedGroups: readonly {
    readonly sellerName: string;
    readonly reason: SkippedGroupReason;
  }[];
  readonly skippedItems: readonly {
    readonly name: string;
    readonly sellerName: string;
    readonly status: Exclude<CartLineStatus, 'ok'>;
  }[];
  readonly priceChanged: readonly string[];
}

const SKIP_REASONS: readonly string[] = [
  'CONNECTION_NOT_ACTIVE',
  'BELOW_MIN_ORDER_AMOUNT',
  'PRICE_NOT_AVAILABLE',
] satisfies readonly SkippedGroupReason[];

const SKIP_ITEM_STATUSES: readonly string[] = ['unavailable', 'no_price', 'blocked_by_stock'];

/**
 * `SubmitResult` → ekran (V6). Sonuç kimlik taşır; adlar gönderimden önceki sepetten okunur
 * (gönderilen satırlar sepetten çıktığı için). Bilinmeyen toptancı / satır `—` ile gösterilir.
 */
export function cartResultView(result: ResultInput, before: ResultCart): CartResultView {
  const sellers = new Map(before.groups.map((group) => [group.sellerId, group.sellerName]));
  const lines = new Map(
    before.groups.flatMap((group) => group.items.map((item) => [item.packagingId, item.name])),
  );
  const sellerName = (id: string) => sellers.get(id) ?? '—';
  return {
    orders: result.orders.map((order) => ({
      id: order.id,
      number: order.number,
      sellerName: sellerName(order.sellerId),
      total: order.total,
    })),
    skippedGroups: result.skippedGroups
      .filter((group) => SKIP_REASONS.includes(group.reason))
      .map((group) => ({
        sellerName: sellerName(group.sellerId),
        reason: group.reason as SkippedGroupReason,
      })),
    skippedItems: result.skippedItems
      .filter((item) => SKIP_ITEM_STATUSES.includes(item.status))
      .map((item) => ({
        name: lines.get(item.packagingId) ?? '—',
        sellerName: sellerName(item.sellerId),
        status: item.status as Exclude<CartLineStatus, 'ok'>,
      })),
    priceChanged: result.priceChangedPackagingIds.map((id) => lines.get(id) ?? '—'),
  };
}
