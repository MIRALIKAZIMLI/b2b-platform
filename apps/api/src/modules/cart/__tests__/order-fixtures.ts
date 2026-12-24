// F4.5 sipariş iptali testlerinin ortak kurulumu: VÖEN'li perakendeci, bir toptancıdan sipariş
// (isteğe bağlı miktarlı stokla), onay, hazırlık ve iptal çağrıları. Ürün kolisi = 24 adet.
// F5.1a: kargocu, atama ve "Yola çıktım" çağrıları.
import { randomInt, randomUUID } from 'node:crypto';
import type { SubmitResultView } from '@b2b/shared';
import { expect } from 'vitest';
import {
  activeConnection,
  addMember,
  businessRows,
  CartWorld,
  platformRows,
  type Published,
  type Seller,
  type Who,
} from './cart-fixtures';

export interface PlacedOrder {
  readonly who: Who;
  readonly seller: Seller;
  readonly connectionId: string;
  readonly product: Published;
  /** Miktarlı modda varsayılan depo; değilse boş. */
  readonly warehouseId: string;
  readonly orderId: string;
}

export class OrderWorld {
  constructor(
    readonly w: CartWorld,
    readonly now: Date,
  ) {}

  async readyBuyer(): Promise<Who> {
    const who = await this.w.buyerWithBranch();
    await platformRows('update businesses set voen = $2 where id = $1', [
      who.buyer.businessId,
      `${String(randomInt(100_000_000, 999_999_999))}1`,
    ]);
    return who;
  }

  /** Yeni toptancı + bağlantı + bir ürün; `stock` verilirse varsayılan depoya o kadar adet ve miktarlı mod. */
  async sellerFor(who: Who, stock?: string) {
    const base = await this.w.connectedProduct(who, { at: this.now, price: '10' });
    let warehouseId = '';
    if (stock !== undefined) {
      const api = await this.w.seller$(base.seller);
      const created = await api.post('/api/v1/warehouses', { name: 'Əsas anbar' });
      expect(created.status, JSON.stringify(created.body)).toBe(201);
      warehouseId = (created.body as { id: string }).id;
      const received = await api.post('/api/v1/stock/movements', {
        warehouseId,
        variantId: base.product.variantId,
        type: 'receipt',
        qty: stock,
      });
      expect(received.status, JSON.stringify(received.body)).toBe(201);
      const mode = await api.post('/api/v1/stock-mode/quantity', { confirmUncounted: true });
      expect(mode.status, JSON.stringify(mode.body)).toBe(200);
    }
    return { ...base, warehouseId };
  }

  /** Sepete `qty` koli yazar ve gönderir (onay gerekmeyen şube); oluşan siparişin kimliği. */
  async submit(who: Who, packagingId: string, qty = '2', userId = who.buyer.admin.userId) {
    const put = await this.w.putItem(who, packagingId, qty, userId);
    expect(put.status, JSON.stringify(put.body)).toBe(200);
    const sent = await (
      await this.w.as(who.buyer.businessId, userId)
    ).post('/api/v1/cart/submit', { branchId: who.branchId });
    expect(sent.status, JSON.stringify(sent.body)).toBe(200);
    const id = (sent.body as SubmitResultView).orders[0]?.id;
    if (id === undefined) throw new Error('sipariş oluşmadı');
    return id;
  }

  async place(options: { stock?: string; who?: Who; qty?: string } = {}): Promise<PlacedOrder> {
    const who = options.who ?? (await this.readyBuyer());
    const base = await this.sellerFor(who, options.stock);
    const orderId = await this.submit(who, base.product.caseId, options.qty ?? '2');
    return {
      who,
      seller: base.seller,
      connectionId: base.connectionId,
      product: base.product,
      warehouseId: base.warehouseId,
      orderId,
    };
  }

  async approve(placed: PlacedOrder, userId = placed.seller.admin.userId) {
    const res = await (
      await this.w.as(placed.seller.businessId, userId)
    )
      .post(`/api/v1/orders/${placed.orderId}/approve`, {})
      .set('Idempotency-Key', randomUUID());
    expect(res.status, JSON.stringify(res.body)).toBe(200);
  }

  async prepare(placed: PlacedOrder) {
    const res = await (
      await this.w.seller$(placed.seller)
    ).post(`/api/v1/orders/${placed.orderId}/prepare`, {});
    expect(res.status, JSON.stringify(res.body)).toBe(200);
  }

  async cancelAs(
    businessId: string,
    userId: string,
    orderId: string,
    body: object = { reason: 'Artıq lazım deyil' },
  ) {
    return await (
      await this.w.as(businessId, userId)
    ).post(`/api/v1/orders/${orderId}/cancel`, body);
  }

  async status(placed: PlacedOrder, orderId = placed.orderId): Promise<string | undefined> {
    const [row] = await businessRows<{ status: string }>(
      placed.seller.businessId,
      'select status from orders where id = $1',
      [orderId],
    );
    return row?.status;
  }

  async stock(placed: PlacedOrder) {
    const [row] = await businessRows<{ on_hand: string; reserved: string }>(
      placed.seller.businessId,
      'select on_hand::text, reserved::text from stock where warehouse_id = $1 and variant_id = $2',
      [placed.warehouseId, placed.product.variantId],
    );
    return row;
  }

  async history(placed: PlacedOrder, orderId = placed.orderId) {
    return await businessRows<{
      from_status: string | null;
      to_status: string;
      actor_user_id: string | null;
      actor_type: string;
      note: string | null;
    }>(
      placed.seller.businessId,
      `select from_status, to_status, actor_user_id, actor_type, note from order_status_history
        where order_id = $1 order by created_at, id`,
      [orderId],
    );
  }

  /** F5.1a: onaylanmış ve hazırlanan sipariş. */
  async preparing(options: { stock?: string; who?: Who; qty?: string } = {}) {
    const placed = await this.place(options);
    await this.approve(placed);
    await this.prepare(placed);
    return placed;
  }

  /** F5.1a: toptancıya Kargocu rolüyle yeni üye. */
  async courier(seller: Seller) {
    return await addMember(seller.businessId, 'seller_courier');
  }

  async assignAs(
    placed: PlacedOrder,
    courierMembershipId: string,
    userId = placed.seller.admin.userId,
  ) {
    return await (
      await this.w.as(placed.seller.businessId, userId)
    ).post(`/api/v1/orders/${placed.orderId}/delivery`, {
      provider: 'own_courier',
      courierMembershipId,
    });
  }

  /** Atar ve teslimat kimliğini döner (201 beklenir). */
  async assign(placed: PlacedOrder, courierMembershipId: string): Promise<string> {
    const res = await this.assignAs(placed, courierMembershipId);
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return (res.body as { id: string }).id;
  }

  async departAs(placed: PlacedOrder, deliveryId: string, userId: string) {
    return await (
      await this.w.as(placed.seller.businessId, userId)
    ).post(`/api/v1/deliveries/${deliveryId}/depart`, {});
  }

  async connect(seller: Seller, who: Who): Promise<string> {
    return await activeConnection(seller, who.buyer, this.now);
  }
}
