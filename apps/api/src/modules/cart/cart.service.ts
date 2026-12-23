// Şube sepeti (F4.1a; US-040 AC1–AC4, US-037 AC1, US-038 AC2; ADR-0015; R42, R50).
// - Şube kapsamı: `cart.edit` `branch` kapsamlı üye yalnız kendi şubesi (aksi 404, R50); `all`
//   kapsamlı (İşletme Admini, S7 = A) işletmenin her şubesi. Pasif şubeye yazılamaz (V12, 409).
// - Görünürlük yalnız `buyer_cart_packagings` (DEFINER, `browse_visible_variants`): görünmeyen
//   ambalaj eklenemez (404), sepetteki "artık alınamaz" olur (V5). Fiyat yalnız `BROWSE_PRICE_PORT`
//   (`PriceResolver` çekirdeği) ile, satır miktarıyla (kademe, V3); sepete fiyat yazılmaz, yalnız
//   "fiyat değişti" işareti için son görülen birim fiyat (V5).
// - Miktar en yakın sipariş katına yuvarlanır (V1, US-040 AC3); 0 kalemi siler (AC6).
// - S1 = B fiyatı 0/yok → `PRICE_NOT_AVAILABLE`; stokta yok → `VARIANT_UNAVAILABLE`; S2 = A miktarlı
//   stokta fazlası uyarıyla yazılır.
// - F4.3a gönderim (US-042, US-041 AC4, US-006 AC4–AC5; SF-04; R43, R46): tek işlemde toptancı
//   başına siparişe bölünür; K1 = A sorunlu satır sepette kalır. Kredi limiti uyarısı açık
//   siparişleri ekler (S4 = A).
// - F4.2a şube onayı (US-041 AC1–AC4; state-machines §6; R50, R55): onay gereken sepet
//   `pending_approval` olur (`202`), onaylayıcılara bildirim; şube admini düzeltip onaylar (aynı
//   bölünme) veya notla geri gönderir. Kullanıcı kararı K1 = A: o şubede `cart.approve` yetkisi
//   olan kişinin gönderdiği sepet onaya düşmez. K2: onay bekleyen sepete yalnız onaylayıcı yazar.
// - F4.8 tekrar sipariş (US-045 AC1): siparişin satırları siparişin şubesinin sepetine aynı
//   görünürlük / stok / fiyat kuralıyla; K1 = A istenen miktar, K2 = A sepette büyük olan kalır,
//   K3 = A her durumdaki sipariş.
import { Inject, Injectable } from '@nestjs/common';
import {
  type CartGroupView,
  type CartApprove,
  type CartItemPut,
  type CartLineStatus,
  type CartLineView,
  type CartQuery,
  type CartReturn,
  type CartSubmit,
  type CartView,
  cartQtyText,
  type ReorderAddedLine,
  type ReorderResultView,
  type ReorderSkippedLine,
  pickLocalizedText,
  type ResolvedPriceView,
  roundCartQty,
  type SkippedGroupReason,
  stockDisplay,
  type SubmitPendingView,
  type SubmitResultView,
} from '@b2b/shared';
import Decimal from 'decimal.js';
import { Clock } from '../../core/clock';
import { type Tx, withTenantTx } from '../../core/db';
import { DomainError } from '../../core/errors/domain-error';
import { IdGenerator } from '../../core/id-generator';
import { OutboxWriter } from '../../core/outbox';
import type { PermissionCode } from '@b2b/shared';
import type { TenantContext } from '../../core/tenant-context';
import { requireVoen, requiresBranchApproval } from '../businesses';
import { BROWSE_PRICE_PORT, type BrowsePricePort } from '../catalog';
import { I18nService } from '../i18n';
import { type OrderDraft, OrdersService, OrderViewsService } from '../orders';
import { SettingsService } from '../settings';
import { add, fromDecimalString, type Money, ZERO } from '../../core/money';
import {
  exceedsCreditLimit,
  isBelowMinimum,
  type LineAmounts,
  lineAmounts,
  moneyText,
  sumLines,
} from './cart-totals';
import {
  type CartItemRow,
  type CartPackagingRow,
  type CartReadRow,
  CartRepository,
  type CartRow,
  type CartSellerRow,
  type SubmitBranchRow,
} from './cart.repository';
import { CartStateMachine } from './cart.state-machine';
import { type DraftLineInput, orderDraft } from './order-drafts';

/** `buyer_price_inputs` bir çağrıda en çok 101 ambalaj alır (0047). */
const PRICE_BATCH = 101;

const NO_PRICE: ResolvedPriceView = {
  unitPrice: null,
  source: 'none',
  tierDiscountPercent: null,
  branchDiscountPercent: null,
  finalUnitPrice: null,
  vatIncluded: null,
  vatRate: null,
};

interface RoundedMark {
  readonly packagingId: string;
  readonly requestedQty: string;
  readonly rounded: boolean;
}

/** Siparişin gönderen ve şube onayını veren kullanıcıları (F4.2b K1 = A). */
interface SendPeople {
  readonly submittedByUserId: string;
  readonly branchApprovedByUserId: string | null;
  /**
   * Teslim iletişimi (F4.3a K2): gönderenin adı ve telefonu. F4.4a (plan T5): onaya gönderen
   * onay beklerken işletmeden çıkarıldıysa onaylayanınki (gönderen alanı değişmez).
   */
  readonly contactUserId: string;
}

/** `POST /cart/submit` sonucu: siparişler oluştu (`200`) veya sepet onay bekliyor (`202`). */
export type SubmitOutcome =
  | { readonly kind: 'sent'; readonly result: SubmitResultView }
  | { readonly kind: 'pending'; readonly result: SubmitPendingView };

/** Sepet okumasında onay bilgisi (F4.2a). */
interface ApprovalInfo {
  readonly required: boolean;
  readonly cart: CartReadRow | undefined;
}

interface Loaded {
  readonly status: CartView['status'];
  readonly items: readonly CartItemRow[];
  readonly packagings: ReadonlyMap<string, CartPackagingRow>;
  readonly sellers: ReadonlyMap<string, CartSellerRow>;
  readonly prices: ReadonlyMap<string, ResolvedPriceView>;
  /** S4 = A: satıcı başına açık siparişlerin toplamı (kredi limiti uyarısına eklenir). */
  readonly committed: ReadonlyMap<string, string>;
}

/** Satırın sipariş edilebilirliği (görünüm ve gönderim aynı kuralı kullanır). */
interface LineState {
  readonly status: CartLineStatus;
  readonly pk: CartPackagingRow | undefined;
  readonly price: ResolvedPriceView;
}

/** Gönderilebilir grup (bağlantı aktif, sağlam satır var, en az tutar sağlanmış). */
interface SendableGroup {
  readonly draft: OrderDraft;
  readonly itemIds: readonly string[];
  readonly total: Money;
}

interface SplitResult {
  readonly sendable: readonly SendableGroup[];
  readonly skippedGroups: readonly { sellerId: string; reason: SkippedGroupReason }[];
  readonly skippedItems: readonly SubmitResultView['skippedItems'][number][];
  readonly priceChanged: readonly string[];
}

/** Üye bu izinle bu şubede çalışabilir mi (`all` her şube; `branch` yalnız kendi şubesi, R50). */
function covers(tenant: TenantContext, permission: PermissionCode, branchId: string): boolean {
  const scope = tenant.permissions.get(permission);
  if (scope === 'all') return true;
  return scope === 'branch' && tenant.branchId !== null && tenant.branchId === branchId;
}

/**
 * Şube onay kuralı gönderilecek grupların KDV dahil toplamıyla (US-041 AC4). M3 = A (kullanıcı
 * 2026-12-08): `none` her zaman gönderir, `every_order` onaya düşer; `above_amount`'ta karışık
 * para biriminde toplam eşikle kıyaslanamaz: güvenli taraf, onay. Gönderilecek grup yoksa onay yok.
 */
function approvalNeeded(branch: SubmitBranchRow, sendable: readonly SendableGroup[]): boolean {
  if (sendable.length === 0) return false;
  const currencies = new Set(sendable.map((group) => group.draft.currencyCode));
  if (branch.approvalRule === 'above_amount' && currencies.size > 1) return true;
  const total = sendable.reduce<Money>((sum, group) => add(sum, group.total), ZERO);
  return requiresBranchApproval(
    branch.approvalRule,
    branch.approvalThreshold === null ? null : fromDecimalString(branch.approvalThreshold),
    total,
  );
}

function sameAmount(a: string, b: string): boolean {
  return new Decimal(a).equals(new Decimal(b));
}

/** Miktarlı stokta satılabilir tam satış birimi (`⌊satılabilir / ambalaj⌋`, en az 0). */
function availableUnits(availableBase: string | null, baseQty: string): Decimal {
  if (availableBase === null) return new Decimal(0);
  const units = new Decimal(availableBase).dividedBy(new Decimal(baseQty)).floor();
  return units.isNegative() ? new Decimal(0) : units;
}

function stockBlocked(seller: CartSellerRow | undefined, pk: CartPackagingRow): boolean {
  if (seller === undefined || pk.baseQty === null) return false;
  return (
    stockDisplay({
      stockMode: seller.stockMode,
      isAvailable: pk.isAvailable ?? false,
      availableBase: pk.availableBase,
      baseQtyPerUnit: pk.baseQty,
      lowThreshold: seller.lowStockThreshold,
    }).state === 'out_of_stock'
  );
}

@Injectable()
export class CartService {
  constructor(
    @Inject(CartRepository) private readonly repository: CartRepository,
    @Inject(BROWSE_PRICE_PORT) private readonly prices: BrowsePricePort,
    @Inject(I18nService) private readonly i18n: I18nService,
    @Inject(SettingsService) private readonly settings: SettingsService,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(IdGenerator) private readonly ids: IdGenerator,
    @Inject(OrdersService) private readonly orders: OrdersService,
    @Inject(OutboxWriter) private readonly outbox: OutboxWriter,
    @Inject(OrderViewsService) private readonly orderViews: OrderViewsService,
  ) {}

  async get(
    tenant: TenantContext,
    query: CartQuery,
    acceptLanguage: string | undefined,
  ): Promise<CartView> {
    const now = this.clock.now();
    const read = await withTenantTx(tenant, async (tx) => {
      await this.assertBranchTx(tx, tenant, query.branchId, 'read');
      return await this.readTx(tx, tenant, query.branchId, now);
    });
    const lang = await this.i18n.language(acceptLanguage);
    if (read === undefined) {
      return {
        branchId: query.branchId,
        status: 'open',
        approvalRequired: false,
        submittedBy: null,
        submittedAt: null,
        returnNote: null,
        groups: [],
      };
    }
    return this.view(query.branchId, read.loaded, lang, undefined, read.approval);
  }

  async putItem(
    tenant: TenantContext,
    body: CartItemPut,
    acceptLanguage: string | undefined,
  ): Promise<CartView> {
    const now = this.clock.now();
    const maxItems = await this.settings.get('cart.max_items');
    const { loaded, mark } = await withTenantTx(tenant, async (tx) => {
      await this.assertBranchTx(tx, tenant, body.branchId, 'write');
      const cart = await this.repository.lockOrCreateCartTx(tx, {
        id: this.ids.next(),
        buyerId: tenant.businessId,
        branchId: body.branchId,
        now,
      });
      // K2 (F4.2a): onay bekleyen sepet düzenlemeye kapalı (US-041 AC1); yalnız bu şubenin
      // onaylayıcısı miktar düzeltir (AC2).
      if (cart.status !== 'open' && !covers(tenant, 'cart.approve', body.branchId)) {
        throw new DomainError('CART_NOT_OPEN');
      }

      const requested = cartQtyText(body.qty);
      let written: RoundedMark | undefined;
      if (requested === '0') {
        await this.repository.deleteItemTx(tx, cart.id, body.packagingId);
      } else {
        written = await this.writeItemTx(tx, tenant, {
          cartId: cart.id,
          branchId: body.branchId,
          packagingId: body.packagingId,
          requested,
          maxItems,
          now,
        });
      }
      await this.repository.touchCartTx(tx, cart.id, now);
      const read = await this.readTx(tx, tenant, body.branchId, now);
      if (read === undefined) throw new Error('Sepet okunamadı');
      return { loaded: read, mark: written };
    });
    const lang = await this.i18n.language(acceptLanguage);
    return this.view(body.branchId, loaded.loaded, lang, mark, loaded.approval);
  }

  /**
   * `POST /api/v1/orders/{id}/reorder` (F4.8, US-045 AC1). Tek `withTenantTx`; sepet `FOR UPDATE`.
   * Sipariş `orders.view` kapsamında görünmeli, `cart.edit` siparişin şubesini kapsamalı (aksi
   * `404`, R50). Pasif şube `409 BRANCH_INACTIVE`; onay bekleyen sepet herkese `409 CART_NOT_OPEN`
   * (plan T3). Satır başına `writeItemTx` ile aynı kural (R42): görünmez / bağlantı yok
   * `not_available`, stok engeli `out_of_stock`, fiyat yok `no_price` (S1 = B), yeni satır sınırı
   * aşarsa `cart_limit`. K1 = A miktar `qty_ordered`, bugünkü en az miktar / kata yuvarlanır; K2 = A
   * sepette büyük miktar varsa korunur (`kept`; ikinci çağrı aynı sonuç). Fiyat sepete yazılmaz
   * (yalnız son görülen birim fiyat).
   */
  async reorder(
    tenant: TenantContext,
    orderId: string,
    acceptLanguage: string | undefined,
  ): Promise<ReorderResultView> {
    const now = this.clock.now();
    const maxItems = await this.settings.get('cart.max_items');
    const lang = await this.i18n.language(acceptLanguage);
    return await withTenantTx(tenant, async (tx) => {
      const source = await this.orderViews.reorderSourceTx(tx, tenant, orderId);
      if (source === undefined) throw new DomainError('NOT_FOUND');
      const branchId = source.branchId;
      await this.assertBranchTx(tx, tenant, branchId, 'write');
      const cart = await this.repository.lockOrCreateCartTx(tx, {
        id: this.ids.next(),
        buyerId: tenant.businessId,
        branchId,
        now,
      });
      if (cart.status !== 'open') throw new DomainError('CART_NOT_OPEN');

      // Aynı ambalaj siparişte birden çok satırdaysa miktarlar toplanır (ilk satırın sırası).
      const lines = new Map<string, { qty: Decimal; name: Record<string, string> }>();
      for (const line of source.lines) {
        const seen = lines.get(line.packagingId);
        if (seen === undefined) {
          lines.set(line.packagingId, {
            qty: new Decimal(line.qtyOrdered),
            name: line.nameSnapshot,
          });
        } else {
          seen.qty = seen.qty.plus(line.qtyOrdered);
        }
      }
      const ids = [...lines.keys()];
      const packagings = await this.repository.packagingsTx(tx, ids);
      const sellers = await this.repository.sellersTx(tx, [
        ...new Set([...packagings.values()].map((pk) => pk.sellerId)),
      ]);
      const existing = new Map(
        (await this.repository.itemsTx(tx, cart.id)).map((item) => [item.packagingId, item.qty]),
      );

      const skipped: ReorderSkippedLine[] = [];
      const candidates: {
        packagingId: string;
        seller: CartSellerRow;
        name: string;
        qty: string;
        rounded: boolean;
        kept: boolean;
      }[] = [];
      for (const [packagingId, line] of lines) {
        const pk = packagings.get(packagingId);
        const seller = pk === undefined ? undefined : sellers.get(pk.sellerId);
        const name =
          pickLocalizedText(pk?.isVisible === true ? pk.name : line.name, lang) ??
          pickLocalizedText(line.name, lang) ??
          '';
        if (
          pk === undefined ||
          !pk.isVisible ||
          pk.minOrderQty === null ||
          pk.orderMultiple === null ||
          pk.baseQty === null ||
          seller?.connectionActive !== true
        ) {
          skipped.push({ packagingId, name, reason: 'not_available' });
          continue;
        }
        if (stockBlocked(seller, pk)) {
          skipped.push({ packagingId, name, reason: 'out_of_stock' });
          continue;
        }
        const { qty, rounded } = roundCartQty(cartQtyText(line.qty.toFixed()), {
          minOrderQty: pk.minOrderQty,
          orderMultiple: pk.orderMultiple,
        });
        const current = existing.get(packagingId);
        const kept = current !== undefined && new Decimal(current).greaterThanOrEqualTo(qty);
        candidates.push({
          packagingId,
          seller,
          name,
          qty: kept ? cartQtyText(current) : qty,
          rounded,
          kept,
        });
      }

      const prices = await this.pricesForTx(tx, candidates, branchId, now);
      const added: ReorderAddedLine[] = [];
      let count = existing.size;
      for (const line of candidates) {
        const price = prices.get(line.packagingId) ?? NO_PRICE;
        if (price.finalUnitPrice === null) {
          skipped.push({ packagingId: line.packagingId, name: line.name, reason: 'no_price' });
          continue;
        }
        if (!existing.has(line.packagingId)) {
          if (count >= maxItems) {
            skipped.push({ packagingId: line.packagingId, name: line.name, reason: 'cart_limit' });
            continue;
          }
          count += 1;
        }
        if (!line.kept) {
          await this.repository.upsertItemTx(tx, {
            id: this.ids.next(),
            cartId: cart.id,
            buyerId: tenant.businessId,
            sellerId: line.seller.sellerId,
            packagingId: line.packagingId,
            qty: line.qty,
            lastSeenUnitPrice: price.finalUnitPrice.amount,
            userId: tenant.userId,
            now,
          });
        }
        added.push({
          packagingId: line.packagingId,
          name: line.name,
          qty: line.qty,
          rounded: line.rounded && !line.kept,
          kept: line.kept,
        });
      }
      if (added.some((line) => !line.kept)) await this.repository.touchCartTx(tx, cart.id, now);
      const position = new Map(ids.map((id, index) => [id, index]));
      skipped.sort(
        (a, b) => (position.get(a.packagingId) ?? 0) - (position.get(b.packagingId) ?? 0),
      );
      return { branchId, added, skipped };
    });
  }

  /** Satıcı başına para birimiyle toplu fiyat (satır miktarıyla, kademe V3). */
  private async pricesForTx(
    tx: Tx,
    lines: readonly { packagingId: string; seller: CartSellerRow; qty: string }[],
    branchId: string,
    now: Date,
  ): Promise<Map<string, ResolvedPriceView>> {
    const currency = new Map<string, string>();
    for (const { seller } of lines) {
      if (seller.currencyCode !== null) currency.set(seller.sellerId, seller.currencyCode);
    }
    const requests = lines.map((line) => ({
      packagingId: line.packagingId,
      sellerId: line.seller.sellerId,
      qty: line.qty,
    }));
    const prices = new Map<string, ResolvedPriceView>();
    for (let start = 0; start < requests.length; start += PRICE_BATCH) {
      const batch = await this.prices.buyerPricesTx(
        tx,
        requests.slice(start, start + PRICE_BATCH),
        currency,
        now,
        branchId,
      );
      for (const [id, price] of batch) prices.set(id, price);
    }
    return prices;
  }

  /**
   * `POST /api/v1/cart/submit` (F4.3a, F4.2a). Tek `withTenantTx` (US-042 AC5, R43): hata olursa
   * hiçbir sipariş oluşmaz, sepet değişmez. Sıra: şube kapsamı (`cart.submit`) → VÖEN (US-006 AC4)
   * → şube adresi → sepet `FOR UPDATE` → fiyatlar toplu → gruplar (bağlantı, K1, en az tutar) →
   * şube onay kuralı → onay gerekiyorsa `pending_approval` (F4.2a), yoksa siparişler.
   */
  async submit(
    tenant: TenantContext,
    body: CartSubmit,
    acceptLanguage: string | undefined,
  ): Promise<SubmitOutcome> {
    const now = this.clock.now();
    const language = await this.i18n.language(acceptLanguage);
    return await withTenantTx(tenant, async (tx) => {
      if (!covers(tenant, 'cart.submit', body.branchId)) throw new DomainError('NOT_FOUND');
      const branch = await this.sendableBranchTx(tx, tenant, body.branchId);

      const cart = await this.repository.lockCartTx(tx, body.branchId);
      if (cart === undefined) throw new DomainError('CART_EMPTY');
      if (cart.status !== 'open') throw new DomainError('CART_NOT_OPEN');
      const loaded = await this.loadTx(tx, cart.status, cart.id, body.branchId, now, tenant);
      if (loaded.items.length === 0) throw new DomainError('CART_EMPTY');

      const split = this.split(loaded);
      const needsApproval = approvalNeeded(branch, split.sendable);
      // K1 = A (kullanıcı 2026-12-08): bu şubenin onaylayıcısının gönderimi onaya düşmez.
      const selfApproved = needsApproval && covers(tenant, 'cart.approve', body.branchId);
      if (needsApproval && !selfApproved) {
        await this.requestApprovalTx(tx, tenant, cart, body.branchId, now);
        return { kind: 'pending', result: { status: 'pending_approval' } };
      }

      CartStateMachine.transition(cart.status, 'send');
      const sent = await this.sendTx(tx, tenant, branch, cart, loaded, split, language, now, {
        submittedByUserId: tenant.userId,
        branchApprovedByUserId: selfApproved ? tenant.userId : null,
        contactUserId: tenant.userId,
      });
      await this.repository.clearReturnNoteTx(tx, cart.id, now);
      if (selfApproved) {
        await this.repository.insertApprovalTx(tx, {
          id: this.ids.next(),
          cartId: cart.id,
          buyerId: tenant.businessId,
          branchId: body.branchId,
          action: 'approved',
          userId: tenant.userId,
          note: null,
          orderIds: sent.orders.map((order) => order.id),
          now,
        });
      }
      return { kind: 'sent', result: sent };
    });
  }

  /**
   * `POST /api/v1/cart/approve` (F4.2a, US-041 AC2; SF-04). İzin `cart.approve`; `branch` kapsamlı
   * üye yalnız kendi şubesi (R50). Onay kuralı yeniden sorulmaz; bölünme gönderimle aynı yoldan
   * (fiyat onay anında yeniden hesaplanır). Sepet `open` olur; atlanan gruplar sepette kalır.
   */
  async approve(
    tenant: TenantContext,
    body: CartApprove,
    acceptLanguage: string | undefined,
  ): Promise<SubmitResultView> {
    const now = this.clock.now();
    const language = await this.i18n.language(acceptLanguage);
    return await withTenantTx(tenant, async (tx) => {
      if (!covers(tenant, 'cart.approve', body.branchId)) throw new DomainError('NOT_FOUND');
      const branch = await this.sendableBranchTx(tx, tenant, body.branchId);

      const cart = await this.repository.lockCartTx(tx, body.branchId);
      const to = CartStateMachine.transition(cart?.status ?? 'open', 'approve');
      if (cart === undefined) throw new DomainError('INVALID_STATE_TRANSITION');
      const loaded = await this.loadTx(tx, cart.status, cart.id, body.branchId, now, tenant);
      if (loaded.items.length === 0) throw new DomainError('CART_EMPTY');

      const sent = await this.sendTx(
        tx,
        tenant,
        branch,
        cart,
        loaded,
        this.split(loaded),
        language,
        now,
        // F4.2b K1 = A: sipariş onaya gönderenin adına, onaylayan ayrı alanda.
        await this.approvalPeopleTx(tx, tenant, cart.submittedByUserId ?? tenant.userId),
      );
      await this.repository.setStatusTx(tx, cart.id, {
        status: to,
        submittedByUserId: null,
        submittedAt: null,
        returnNote: null,
        now,
      });
      await this.repository.insertApprovalTx(tx, {
        id: this.ids.next(),
        cartId: cart.id,
        buyerId: tenant.businessId,
        branchId: body.branchId,
        action: 'approved',
        userId: tenant.userId,
        note: null,
        orderIds: sent.orders.map((order) => order.id),
        now,
      });
      return sent;
    });
  }

  /**
   * `POST /api/v1/cart/return` (F4.2a, US-041 AC3). İzin `cart.approve`; sepet `open` olur, not
   * sepette görünür; onaya gönderene (hâlâ aktif üyeyse ve kendisi değilse) `cart.returned`.
   */
  async returnCart(
    tenant: TenantContext,
    body: CartReturn,
    acceptLanguage: string | undefined,
  ): Promise<CartView> {
    const now = this.clock.now();
    const read = await withTenantTx(tenant, async (tx) => {
      if (!covers(tenant, 'cart.approve', body.branchId)) throw new DomainError('NOT_FOUND');
      const status = await this.repository.branchStatusTx(tx, tenant.businessId, body.branchId);
      if (status === undefined) throw new DomainError('NOT_FOUND');

      const cart = await this.repository.lockCartTx(tx, body.branchId);
      const to = CartStateMachine.transition(cart?.status ?? 'open', 'return');
      if (cart === undefined) throw new DomainError('INVALID_STATE_TRANSITION');
      const submitter = (await this.repository.findCartTx(tx, body.branchId))?.submittedByUserId;
      await this.repository.setStatusTx(tx, cart.id, {
        status: to,
        submittedByUserId: null,
        submittedAt: null,
        returnNote: body.note,
        now,
      });
      await this.repository.insertApprovalTx(tx, {
        id: this.ids.next(),
        cartId: cart.id,
        buyerId: tenant.businessId,
        branchId: body.branchId,
        action: 'returned',
        userId: tenant.userId,
        note: body.note,
        orderIds: [],
        now,
      });
      if (
        submitter != null &&
        submitter !== tenant.userId &&
        (await this.repository.isActiveMemberTx(tx, tenant.businessId, submitter))
      ) {
        await this.outbox.write(tx, {
          type: 'cart.returned',
          aggregateType: 'cart',
          aggregateId: cart.id,
          businessIds: [tenant.businessId],
          payload: {
            cartId: cart.id,
            buyerId: tenant.businessId,
            branchId: body.branchId,
            userId: submitter,
          },
        });
      }
      const result = await this.readTx(tx, tenant, body.branchId, now);
      if (result === undefined) throw new Error('Sepet okunamadı');
      return result;
    });
    const lang = await this.i18n.language(acceptLanguage);
    return this.view(body.branchId, read.loaded, lang, undefined, read.approval);
  }

  /** Gönderim ve onayda şube: kendi işletmesi, aktif, VÖEN var, adres dolu. */
  private async sendableBranchTx(
    tx: Tx,
    tenant: TenantContext,
    branchId: string,
  ): Promise<SubmitBranchRow> {
    const branch = await this.repository.submitBranchTx(tx, tenant.businessId, branchId);
    if (branch === undefined) throw new DomainError('NOT_FOUND');
    if (branch.status !== 'active') throw new DomainError('BRANCH_INACTIVE');
    requireVoen({ voen: await this.repository.voenTx(tx, tenant.businessId) });
    if (branch.addressLine === null || branch.addressLine.trim() === '') {
      throw new DomainError('BRANCH_ADDRESS_REQUIRED');
    }
    return branch;
  }

  /** US-041 AC1: `open → pending_approval`, onay geçmişi, onaylayıcılara bildirim. */
  private async requestApprovalTx(
    tx: Tx,
    tenant: TenantContext,
    cart: CartRow,
    branchId: string,
    now: Date,
  ): Promise<void> {
    const to = CartStateMachine.transition(cart.status, 'request_approval');
    await this.repository.setStatusTx(tx, cart.id, {
      status: to,
      submittedByUserId: tenant.userId,
      submittedAt: now,
      returnNote: null,
      now,
    });
    await this.repository.insertApprovalTx(tx, {
      id: this.ids.next(),
      cartId: cart.id,
      buyerId: tenant.businessId,
      branchId,
      action: 'submitted',
      userId: tenant.userId,
      note: null,
      orderIds: [],
      now,
    });
    const approvers = await this.repository.approverIdsTx(
      tx,
      tenant.businessId,
      branchId,
      tenant.userId,
    );
    for (const userId of approvers) {
      await this.outbox.write(tx, {
        type: 'cart.approval_requested',
        aggregateType: 'cart',
        aggregateId: cart.id,
        businessIds: [tenant.businessId],
        payload: { cartId: cart.id, buyerId: tenant.businessId, branchId, userId },
      });
    }
  }

  /**
   * F4.4a (plan T5; eski not "onay beklerken gönderen çıkarılırsa approve 500"): gönderen artık
   * aktif üye değilse kullanıcı kaydı perakendeci bağlamında okunamaz; teslim iletişimi
   * onaylayandan alınır. Sipariş yine gönderenin adına yazılır (F4.2b K1 = A).
   */
  private async approvalPeopleTx(
    tx: Tx,
    tenant: TenantContext,
    submitterId: string,
  ): Promise<SendPeople> {
    const submitterActive =
      submitterId === tenant.userId ||
      (await this.repository.isActiveMemberTx(tx, tenant.businessId, submitterId));
    return {
      submittedByUserId: submitterId,
      branchApprovedByUserId: tenant.userId,
      contactUserId: submitterActive ? submitterId : tenant.userId,
    };
  }

  /**
   * Bölünme (F4.3a): gönderilebilir gruplar siparişe döner, gönderilen kalemler silinir. Doğrudan
   * gönderim ve şube onayı aynı yolu kullanır.
   */
  private async sendTx(
    tx: Tx,
    tenant: TenantContext,
    branch: SubmitBranchRow,
    cart: CartRow,
    loaded: Loaded,
    result: SplitResult,
    language: string,
    now: Date,
    people: SendPeople,
  ): Promise<SubmitResultView> {
    // Teslim iletişimi siparişin gönderen kullanıcısınınki (F4.3a K2; F4.2b K1 = A).
    const contact = await this.repository.contactTx(tx, people.contactUserId);
    const created = await this.orders.createFromCartTx(
      tx,
      {
        buyerId: tenant.businessId,
        branchId: cart.branchId,
        cartId: cart.id,
        userId: tenant.userId,
        submittedByUserId: people.submittedByUserId,
        branchApprovedByUserId: people.branchApprovedByUserId,
        languageCode: language,
        deliverySnapshot: {
          branchName: branch.name,
          addressLine: branch.addressLine ?? '',
          regionId: branch.regionId,
          geoLat: branch.geoLat,
          geoLng: branch.geoLng,
          contactName: contact.name,
          contactPhone: contact.phone,
        },
        now,
      },
      result.sendable.map((group) => group.draft),
    );
    const inactive = new Set(created.inactiveSellerIds);
    const sentItemIds = result.sendable
      .filter((group) => !inactive.has(group.draft.sellerId))
      .flatMap((group) => group.itemIds);
    await this.repository.deleteItemsByIdTx(tx, cart.id, sentItemIds);
    await this.repository.touchCartTx(tx, cart.id, now);

    return {
      orders: created.created.map((order) => ({
        id: order.id,
        number: order.number,
        sellerId: order.sellerId,
        total: { amount: order.total, currency: order.currencyCode },
      })),
      skippedGroups: [
        ...result.skippedGroups,
        ...created.inactiveSellerIds.map((sellerId) => ({
          sellerId,
          reason: 'CONNECTION_NOT_ACTIVE' as const,
        })),
      ],
      skippedItems: result.skippedItems.filter((item) => !inactive.has(item.sellerId)),
      priceChangedPackagingIds: result.priceChanged.filter(
        (id) => !inactive.has(loaded.items.find((item) => item.packagingId === id)?.sellerId ?? ''),
      ),
    };
  }

  /** Okuma: sepet, satırlar ve onay bilgisi (sepet yoksa undefined). */
  private async readTx(
    tx: Tx,
    tenant: TenantContext,
    branchId: string,
    now: Date,
  ): Promise<{ loaded: Loaded; approval: ApprovalInfo } | undefined> {
    const cart = await this.repository.findCartTx(tx, branchId);
    if (cart === undefined) return undefined;
    const loaded = await this.loadTx(tx, cart.status, cart.id, branchId, now, tenant);
    let required = cart.status === 'pending_approval';
    if (!required && loaded.items.length > 0) {
      const branch = await this.repository.submitBranchTx(tx, tenant.businessId, branchId);
      required = branch !== undefined && approvalNeeded(branch, this.split(loaded).sendable);
    }
    return { loaded, approval: { required, cart } };
  }

  /**
   * Sepeti toptancı gruplarına ayırır (US-042 AC3, AC4; K1 = A). Bağlantısı aktif olmayan grup
   * `CONNECTION_NOT_ACTIVE`; sağlam satırı olmayan grup `PRICE_NOT_AVAILABLE`; sağlam satırların KDV
   * dahil toplamı en az tutarın altındaysa `BELOW_MIN_ORDER_AMOUNT` (S5 = A). Gönderilen grubun
   * sorunlu satırları `skippedItems` (sepette kalır).
   */
  private split(loaded: Loaded): SplitResult {
    const bySeller = new Map<string, CartItemRow[]>();
    for (const item of loaded.items) {
      const list = bySeller.get(item.sellerId) ?? [];
      list.push(item);
      bySeller.set(item.sellerId, list);
    }
    const sendable: SendableGroup[] = [];
    const skippedGroups: { sellerId: string; reason: SkippedGroupReason }[] = [];
    const skippedItems: SubmitResultView['skippedItems'][number][] = [];
    const priceChanged: string[] = [];
    for (const [sellerId, items] of [...bySeller].sort(([a], [b]) => a.localeCompare(b))) {
      const seller = loaded.sellers.get(sellerId);
      if (seller?.connectionActive !== true) {
        skippedGroups.push({ sellerId, reason: 'CONNECTION_NOT_ACTIVE' });
        continue;
      }
      const lines: DraftLineInput[] = [];
      const itemIds: string[] = [];
      const problems: SubmitResultView['skippedItems'][number][] = [];
      const changed: string[] = [];
      for (const item of items) {
        const state = this.lineState(item, seller, loaded);
        if (state.status !== 'ok' || state.pk === undefined) {
          if (state.status !== 'ok') {
            problems.push({ sellerId, packagingId: item.packagingId, status: state.status });
          }
          continue;
        }
        const { pk, price } = state;
        if (pk.variantId === null || pk.unitCode === null || pk.baseQty === null) continue;
        lines.push({
          variantId: pk.variantId,
          packagingId: item.packagingId,
          name: pk.name,
          unitCode: pk.unitCode,
          baseQty: pk.baseQty,
          qty: cartQtyText(item.qty),
          price,
        });
        itemIds.push(item.id);
        if (
          price.finalUnitPrice !== null &&
          item.lastSeenUnitPrice !== null &&
          !sameAmount(price.finalUnitPrice.amount, item.lastSeenUnitPrice)
        ) {
          changed.push(item.packagingId);
        }
      }
      if (lines.length === 0 || seller.currencyCode === null) {
        skippedGroups.push({ sellerId, reason: 'PRICE_NOT_AVAILABLE' });
        continue;
      }
      const draft = orderDraft(sellerId, seller.currencyCode, lines);
      const total = fromDecimalString(draft.total);
      if (isBelowMinimum(total, seller.minOrderAmount)) {
        skippedGroups.push({ sellerId, reason: 'BELOW_MIN_ORDER_AMOUNT' });
        continue;
      }
      sendable.push({ draft, itemIds, total });
      skippedItems.push(...problems);
      priceChanged.push(...changed);
    }
    return { sendable, skippedGroups, skippedItems, priceChanged };
  }

  /**
   * Kendi işletmesinin şubesi (aksi 404). `branch` kapsamlı üye yalnız kendi şubesi: başka şube
   * aynı 404 (R50; varlık sızmaz). Yazımda pasif şube `409 BRANCH_INACTIVE` (V12).
   */
  private async assertBranchTx(
    tx: Tx,
    tenant: TenantContext,
    branchId: string,
    mode: 'read' | 'write',
  ): Promise<void> {
    if (!covers(tenant, 'cart.edit', branchId)) throw new DomainError('NOT_FOUND');
    const status = await this.repository.branchStatusTx(tx, tenant.businessId, branchId);
    if (status === undefined) throw new DomainError('NOT_FOUND');
    if (mode === 'write' && status !== 'active') throw new DomainError('BRANCH_INACTIVE');
  }

  private async writeItemTx(
    tx: Tx,
    tenant: TenantContext,
    input: {
      cartId: string;
      branchId: string;
      packagingId: string;
      requested: string;
      maxItems: number;
      now: Date;
    },
  ): Promise<RoundedMark> {
    const pk = (await this.repository.packagingsTx(tx, [input.packagingId])).get(input.packagingId);
    if (
      pk === undefined ||
      !pk.isVisible ||
      pk.minOrderQty === null ||
      pk.orderMultiple === null ||
      pk.baseQty === null
    ) {
      throw new DomainError('NOT_FOUND');
    }
    const seller = (await this.repository.sellersTx(tx, [pk.sellerId])).get(pk.sellerId);
    if (seller?.connectionActive !== true) throw new DomainError('NOT_FOUND');
    if (stockBlocked(seller, pk)) throw new DomainError('VARIANT_UNAVAILABLE');

    const { qty, rounded } = roundCartQty(input.requested, {
      minOrderQty: pk.minOrderQty,
      orderMultiple: pk.orderMultiple,
    });
    const price = await this.priceOne(tx, seller, pk.packagingId, qty, input.now, input.branchId);
    if (price.finalUnitPrice === null) throw new DomainError('PRICE_NOT_AVAILABLE');

    if (!(await this.repository.itemExistsTx(tx, input.cartId, pk.packagingId))) {
      const total = await this.repository.countItemsTx(tx, input.cartId);
      if (total >= input.maxItems) {
        throw new DomainError('CART_ITEM_LIMIT', { max: input.maxItems });
      }
    }
    await this.repository.upsertItemTx(tx, {
      id: this.ids.next(),
      cartId: input.cartId,
      buyerId: tenant.businessId,
      sellerId: pk.sellerId,
      packagingId: pk.packagingId,
      qty,
      lastSeenUnitPrice: price.finalUnitPrice.amount,
      userId: tenant.userId,
      now: input.now,
    });
    return { packagingId: pk.packagingId, requestedQty: input.requested, rounded };
  }

  private async priceOne(
    tx: Tx,
    seller: CartSellerRow,
    packagingId: string,
    qty: string,
    now: Date,
    branchId: string,
  ): Promise<ResolvedPriceView> {
    const currency = new Map<string, string>(
      seller.currencyCode === null ? [] : [[seller.sellerId, seller.currencyCode]],
    );
    const result = await this.prices.buyerPricesTx(
      tx,
      [{ packagingId, sellerId: seller.sellerId, qty }],
      currency,
      now,
      branchId,
    );
    return result.get(packagingId) ?? NO_PRICE;
  }

  private async loadTx(
    tx: Tx,
    status: CartView['status'],
    cartId: string,
    branchId: string,
    now: Date,
    tenant: TenantContext,
  ): Promise<Loaded> {
    const items = await this.repository.itemsTx(tx, cartId);
    const packagings = await this.repository.packagingsTx(
      tx,
      items.map((item) => item.packagingId),
    );
    const sellers = await this.repository.sellersTx(
      tx,
      items.map((item) => item.sellerId),
    );
    const currencyBySeller = new Map<string, string>();
    for (const seller of sellers.values()) {
      if (seller.currencyCode !== null) currencyBySeller.set(seller.sellerId, seller.currencyCode);
    }
    const requests = items
      .filter((item) => packagings.get(item.packagingId)?.isVisible === true)
      .map((item) => ({ packagingId: item.packagingId, sellerId: item.sellerId, qty: item.qty }));
    const prices = new Map<string, ResolvedPriceView>();
    for (let start = 0; start < requests.length; start += PRICE_BATCH) {
      const batch = await this.prices.buyerPricesTx(
        tx,
        requests.slice(start, start + PRICE_BATCH),
        currencyBySeller,
        now,
        branchId,
      );
      for (const [id, price] of batch) prices.set(id, price);
    }
    const committed = await this.orders.openTotalsTx(tx, tenant.businessId, [...sellers.keys()]);
    return { status, items, packagings, sellers, prices, committed };
  }

  private view(
    branchId: string,
    loaded: Loaded,
    lang: string,
    mark: RoundedMark | undefined,
    approval: ApprovalInfo,
  ): CartView {
    const bySeller = new Map<string, { lines: CartLineView[]; amounts: LineAmounts[] }>();
    for (const item of loaded.items) {
      const group = bySeller.get(item.sellerId) ?? { lines: [], amounts: [] };
      const seller = loaded.sellers.get(item.sellerId);
      const { line, amounts } = this.line(item, seller, loaded, lang, mark);
      group.lines.push(line);
      if (amounts !== undefined) group.amounts.push(amounts);
      bySeller.set(item.sellerId, group);
    }
    const groups: CartGroupView[] = [];
    for (const [sellerId, group] of bySeller) {
      const seller = loaded.sellers.get(sellerId);
      groups.push(
        this.group(sellerId, seller, group.lines, group.amounts, loaded.committed.get(sellerId)),
      );
    }
    groups.sort(
      (a, b) => a.sellerName.localeCompare(b.sellerName) || a.sellerId.localeCompare(b.sellerId),
    );
    const cart = approval.cart;
    const pending = cart?.status === 'pending_approval';
    return {
      branchId,
      status: loaded.status,
      approvalRequired: approval.required,
      submittedBy:
        pending && cart.submittedByUserId !== null
          ? { userId: cart.submittedByUserId, name: cart.submittedByName ?? '' }
          : null,
      submittedAt: pending ? (cart.submittedAt?.toISOString() ?? null) : null,
      returnNote: cart?.returnNote ?? null,
      groups,
    };
  }

  private line(
    item: CartItemRow,
    seller: CartSellerRow | undefined,
    loaded: Loaded,
    lang: string,
    mark: RoundedMark | undefined,
  ): { line: CartLineView; amounts: LineAmounts | undefined } {
    const { status, pk, price } = this.lineState(item, seller, loaded);
    const visible = status !== 'unavailable' && pk !== undefined;
    const qty = cartQtyText(item.qty);

    let amounts: LineAmounts | undefined;
    if (status === 'ok' && price.finalUnitPrice !== null) {
      amounts = lineAmounts({
        finalUnitPrice: price.finalUnitPrice.amount,
        qty,
        vatIncluded: price.vatIncluded ?? false,
        vatRate: price.vatRate ?? '0',
      });
    }
    const current = price.finalUnitPrice;
    const priceChanged =
      current !== null &&
      item.lastSeenUnitPrice !== null &&
      !sameAmount(current.amount, item.lastSeenUnitPrice);

    let stockWarning: CartLineView['stockWarning'] = null;
    if (status === 'ok' && seller?.stockMode === 'quantity' && pk?.baseQty != null) {
      const units = availableUnits(pk.availableBase, pk.baseQty);
      if (new Decimal(qty).greaterThan(units)) stockWarning = { availableQty: units.toFixed() };
    }
    const marked = mark?.packagingId === item.packagingId ? mark : undefined;
    const line: CartLineView = {
      packagingId: item.packagingId,
      productId: visible ? pk.productId : null,
      variantId: visible ? pk.variantId : null,
      name: pk === undefined ? '' : (pickLocalizedText(pk.name, lang) ?? ''),
      sku: pk?.variantSku ?? null,
      salesUnit: visible ? pk.unitCode : null,
      minOrderQty: visible && pk.minOrderQty !== null ? cartQtyText(pk.minOrderQty) : null,
      orderMultiple: visible && pk.orderMultiple !== null ? cartQtyText(pk.orderMultiple) : null,
      qty,
      status,
      price,
      lineTotal:
        amounts === undefined || current === null
          ? null
          : { amount: moneyText(amounts.lineTotal), currency: current.currency },
      priceChanged,
      previousUnitPrice: priceChanged
        ? { amount: new Decimal(item.lastSeenUnitPrice).toFixed(4), currency: current.currency }
        : null,
      tierApplied: price.tierDiscountPercent !== null,
      stockWarning,
      qtyRounded: marked?.rounded ?? false,
      requestedQty: marked === undefined ? null : marked.requestedQty,
      addedBy: { userId: item.addedByUserId, name: item.addedByName },
    };
    return { line, amounts };
  }

  private lineState(
    item: CartItemRow,
    seller: CartSellerRow | undefined,
    loaded: Loaded,
  ): LineState {
    const pk = loaded.packagings.get(item.packagingId);
    const visible = pk?.isVisible === true && seller?.connectionActive === true;
    const price = visible ? (loaded.prices.get(item.packagingId) ?? NO_PRICE) : NO_PRICE;
    let status: CartLineStatus = 'ok';
    if (!visible) status = 'unavailable';
    else if (stockBlocked(seller, pk)) status = 'blocked_by_stock';
    else if (price.finalUnitPrice === null) status = 'no_price';
    return { status, pk, price };
  }

  private group(
    sellerId: string,
    seller: CartSellerRow | undefined,
    lines: CartLineView[],
    amounts: readonly LineAmounts[],
    committed: string | undefined,
  ): CartGroupView {
    const currency = seller?.currencyCode ?? null;
    const totals = sumLines(amounts);
    const money = (value: string | null) =>
      currency === null || value === null ? null : { amount: value, currency };
    return {
      sellerId,
      sellerName: seller?.legalName ?? '',
      connectionActive: seller?.connectionActive === true,
      currency,
      subtotal: money(moneyText(totals.subtotal)),
      vatTotal: money(moneyText(totals.vatTotal)),
      total: money(moneyText(totals.total)),
      minOrderAmount: money(seller?.minOrderAmount ?? null),
      belowMinimum:
        currency !== null && isBelowMinimum(totals.total, seller?.minOrderAmount ?? null),
      creditLimit: money(seller?.creditLimit ?? null),
      creditLimitWarning:
        currency !== null &&
        exceedsCreditLimit(
          totals.total,
          seller?.creditLimit ?? null,
          committed === undefined ? ZERO : fromDecimalString(committed),
        ),
      items: lines,
    };
  }
}
