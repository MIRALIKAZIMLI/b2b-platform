// F4.1a-ISO kiracı izolasyonu (R42, R50; test-strategy §3.2): bağlantısız/görünmeyen toptancının
// ambalajı 404; başka şubenin sepeti (şube kapsamlı üye) 404; başka perakendecinin sepeti okunmaz ve
// yazılmaz; toptancı bağlamı 403; platform sepete yazamaz; DEFINER fonksiyonları yalnız çağıranın
// bağlantılı satıcılarını ve görünür ambalajlarını döndürür.
import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { CartView } from '@b2b/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connectAsAppUser } from '../../../../test/db-clients';
import { createTestApp } from '../../../../test/http-app';
import { createTestRedis, type TestRedis } from '../../../../test/redis';
import { Clock, FixedClock } from '../../../core/clock';
import { REDIS_CLIENT } from '../../../infrastructure/redis';
import {
  CartWorld,
  newRegion,
  newSeller,
  runSeeds,
  seedCategories,
  TestHttp,
} from './cart-fixtures';

const NOW = new Date('2026-12-04T08:00:00Z');

describe('F4.1a-ISO şube sepeti kiracı izolasyonu', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let w: CartWorld;

  beforeAll(async () => {
    await runSeeds();
    const region = await newRegion('F4.1a izolasyon');
    const cats = await seedCategories();
    redis = createTestRedis();
    app = await createTestApp({
      env: { REDIS_URL: process.env.REDIS_URL ?? '' },
      overrides: [
        { provide: REDIS_CLIENT, useValue: redis.client },
        { provide: Clock, useValue: new FixedClock(NOW) },
      ],
    });
    w = new CartWorld(new TestHttp(app), region, cats);
  });

  afterAll(async () => {
    await redis.cleanup();
    await app.close();
  });

  it('F4.1a-ISO bağlantısız toptancının ambalajı ve olmayan ambalaj aynı 404', async () => {
    const who = await w.buyerWithBranch();
    const stranger = await newSeller(w.region);
    const listId = await w.newList(stranger);
    const product = await w.publish(stranger);
    await w.setPrice(stranger, listId, product.caseId, '10');
    const foreign = await w.putItem(who, product.caseId, '2');
    const missing = await w.putItem(who, randomUUID(), '2');
    expect(foreign.status).toBe(404);
    expect(missing.status).toBe(404);
    expect(foreign.body).toMatchObject({ code: 'NOT_FOUND' });
  });

  it('F4.1a-ISO başka perakendecinin sepeti okunmaz ve yazılmaz; RLS başka kiracının satırını göstermez', async () => {
    const owner = await w.buyerWithBranch();
    const { product } = await w.connectedProduct(owner, { at: NOW });
    expect((await w.putItem(owner, product.caseId, '2')).status).toBe(200);

    const intruder = await w.buyerWithBranch();
    await w.connectedProduct(intruder, { at: NOW });
    const read = await w.getCart(intruder, intruder.buyer.admin.userId, owner.branchId);
    expect(read.status).toBe(404);
    const write = await w.putItem(
      intruder,
      product.caseId,
      '2',
      intruder.buyer.admin.userId,
      owner.branchId,
    );
    expect(write.status).toBe(404);

    const client = await connectAsAppUser();
    try {
      await client.query('begin');
      await client.query("select set_config('app.business_id', $1, true)", [
        intruder.buyer.businessId,
      ]);
      const visible = await client.query(
        `select (select count(*) from carts where buyer_id = $1)::text as carts,
                (select count(*) from cart_items where buyer_id = $1)::text as items`,
        [owner.buyer.businessId],
      );
      expect(visible.rows[0]).toEqual({ carts: '0', items: '0' });
      const changed = await client.query('update cart_items set qty = 9 where buyer_id = $1', [
        owner.buyer.businessId,
      ]);
      expect(changed.rowCount).toBe(0);
      await client.query('rollback');
    } finally {
      await client.end();
    }
    // Sahibin sepeti değişmedi.
    const own = (await w.getCart(owner)).body as CartView;
    expect(own.groups[0]?.items[0]?.qty).toBe('2');
  });

  it('F4.1a-ISO şube kapsamlı üye başka şubenin sepetini göremez ve yazamaz (404)', async () => {
    const who = await w.buyerWithBranch();
    const other = await w.newBranch(who.buyer);
    const { product } = await w.connectedProduct(who, { at: NOW });
    expect((await w.putItem(who, product.caseId, '2', who.buyer.admin.userId, other)).status).toBe(
      200,
    );
    const purchaser = await w.branchMember(who, 'buyer_purchaser');
    expect((await w.getCart(who, purchaser.userId, other)).status).toBe(404);
    expect((await w.putItem(who, product.caseId, '3', purchaser.userId, other)).status).toBe(404);
    // Kendi şubesi açık.
    expect((await w.putItem(who, product.caseId, '2', purchaser.userId)).status).toBe(200);
  });

  it('F4.1a-ISO toptancı bağlamı sepet uçlarında 403', async () => {
    const who = await w.buyerWithBranch();
    const { seller } = await w.connectedProduct(who, { at: NOW });
    const api = await w.seller$(seller);
    expect((await api.get(`/api/v1/cart?branchId=${who.branchId}`)).status).toBe(403);
    expect(
      (
        await api.put('/api/v1/cart/items', {
          branchId: who.branchId,
          packagingId: randomUUID(),
          qty: '1',
        })
      ).status,
    ).toBe(403);
  });

  it('F4.1a-ISO platform sepete yazamaz; toptancı sepet satırını göremez', async () => {
    const who = await w.buyerWithBranch();
    const { seller, product } = await w.connectedProduct(who, { at: NOW });
    expect((await w.putItem(who, product.caseId, '2')).status).toBe(200);

    const client = await connectAsAppUser();
    try {
      await client.query('begin');
      await client.query("select set_config('app.is_platform', 'true', true)");
      await expect(
        client.query(
          `insert into carts (id, buyer_id, branch_id, status, created_at, updated_at)
           values ($1, $2, $3, 'open', now(), now())`,
          [randomUUID(), who.buyer.businessId, randomUUID()],
        ),
      ).rejects.toMatchObject({ code: '42501' });
      await client.query('rollback');
      await client.query('begin');
      await client.query("select set_config('app.is_platform', 'true', true)");
      const updated = await client.query('update cart_items set qty = 9 where buyer_id = $1', [
        who.buyer.businessId,
      ]);
      expect(updated.rowCount).toBe(0);
      await client.query('rollback');

      await client.query('begin');
      await client.query("select set_config('app.business_id', $1, true)", [seller.businessId]);
      const seen = await client.query(
        'select count(*)::int as total from cart_items where seller_id = $1',
        [seller.businessId],
      );
      expect(seen.rows[0]).toEqual({ total: 0 });
      await expect(
        client.query('select * from buyer_cart_packagings($1::uuid[])', [[product.caseId]]),
      ).rejects.toMatchObject({ code: '42501' });
      await client.query('rollback');
    } finally {
      await client.end();
    }
  });

  it('F4.1a-ISO DEFINER: bağlantısı olmayan satıcı ve başkasının sepetindeki görünmez ambalaj dönmez', async () => {
    const owner = await w.buyerWithBranch();
    const { seller, product } = await w.connectedProduct(owner, { at: NOW });
    expect((await w.putItem(owner, product.caseId, '2')).status).toBe(200);
    const archived = await (
      await w.seller$(seller)
    ).patch(`/api/v1/products/${product.productId}`, { status: 'archived' });
    expect(archived.status).toBe(200);

    const other = await w.buyerWithBranch();
    const client = await connectAsAppUser();
    try {
      await client.query('begin');
      await client.query("select set_config('app.business_id', $1, true)", [
        other.buyer.businessId,
      ]);
      const packagings = await client.query('select * from buyer_cart_packagings($1::uuid[])', [
        [product.caseId],
      ]);
      expect(packagings.rowCount).toBe(0);
      const sellers = await client.query('select * from buyer_cart_sellers($1::uuid[])', [
        [seller.businessId],
      ]);
      expect(sellers.rowCount).toBe(0);
      await client.query('rollback');

      // Sahip için ambalaj "görünmez" satır olarak döner (ad var, birim kuralı ve stok yok).
      await client.query('begin');
      await client.query("select set_config('app.business_id', $1, true)", [
        owner.buyer.businessId,
      ]);
      const own = await client.query<{ is_visible: boolean; min_order_qty: string | null }>(
        'select is_visible, min_order_qty from buyer_cart_packagings($1::uuid[])',
        [[product.caseId]],
      );
      expect(own.rows).toEqual([{ is_visible: false, min_order_qty: null }]);
      await client.query('rollback');
    } finally {
      await client.end();
    }
  });
});
