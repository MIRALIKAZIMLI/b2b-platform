// F4.2a-ISO `cart_approvals` kiracı izolasyonu (R50; test-strategy §3.2): başka perakendeci ve
// toptancı onay geçmişini göremez ve yazamaz; platform yalnız okur; app_user satırı değiştiremez
// ve silemez (yalnız ekleme); toptancı bağlamı onay uçlarında 403.
import { randomInt, randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connectAsAppUser } from '../../../../test/db-clients';
import { createTestApp } from '../../../../test/http-app';
import { createTestRedis, type TestRedis } from '../../../../test/redis';
import { Clock, FixedClock } from '../../../core/clock';
import { REDIS_CLIENT } from '../../../infrastructure/redis';
import {
  businessRows,
  CartWorld,
  newRegion,
  platformRows,
  runSeeds,
  seedCategories,
  TestHttp,
} from './cart-fixtures';

const NOW = new Date('2026-12-08T08:00:00Z');

describe('F4.2a-ISO onay geçmişi kiracı izolasyonu', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let w: CartWorld;

  beforeAll(async () => {
    await runSeeds();
    const region = await newRegion('F4.2a izolasyon');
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

  it('F4.2a-ISO başka perakendeci, toptancı ve platform onay geçmişine yazamaz; yalnız sahibi ve platform okur', async () => {
    const owner = await w.buyerWithBranch();
    await platformRows('update businesses set voen = $2 where id = $1', [
      owner.buyer.businessId,
      `${String(randomInt(100_000_000, 999_999_999))}1`,
    ]);
    await businessRows(
      owner.buyer.businessId,
      `update branches set approval_rule = 'every_order' where id = $1`,
      [owner.branchId],
    );
    const purchaser = await w.branchMember(owner, 'buyer_purchaser');
    const { seller, product } = await w.connectedProduct(owner, { at: NOW });
    expect((await w.putItem(owner, product.caseId, '2', purchaser.userId)).status).toBe(200);
    const sent = await (
      await w.as(owner.buyer.businessId, purchaser.userId)
    ).post('/api/v1/cart/submit', { branchId: owner.branchId });
    expect(sent.status, JSON.stringify(sent.body)).toBe(202);

    const intruder = await w.buyerWithBranch();
    // Başka perakendecinin admini (`all`) bu şubeyi onaylayamaz ve geri gönderemez (404).
    const api = await w.as(intruder.buyer.businessId, intruder.buyer.admin.userId);
    expect((await api.post('/api/v1/cart/approve', { branchId: owner.branchId })).status).toBe(404);
    expect(
      (await api.post('/api/v1/cart/return', { branchId: owner.branchId, note: 'x' })).status,
    ).toBe(404);
    // Toptancı bağlamı onay uçlarında 403 (yetenek `buyer`).
    const sellerApi = await w.seller$(seller);
    expect(
      (await sellerApi.post('/api/v1/cart/approve', { branchId: owner.branchId })).status,
    ).toBe(403);

    const cartId = (
      await businessRows<{ id: string }>(
        owner.buyer.businessId,
        'select id from carts where branch_id = $1',
        [owner.branchId],
      )
    )[0]?.id;
    const client = await connectAsAppUser();
    try {
      for (const businessId of [intruder.buyer.businessId, seller.businessId]) {
        await client.query('begin');
        await client.query("select set_config('app.business_id', $1, true)", [businessId]);
        const seen = await client.query(
          'select count(*)::int as total from cart_approvals where buyer_id = $1',
          [owner.buyer.businessId],
        );
        expect(seen.rows[0]).toEqual({ total: 0 });
        await expect(
          client.query(
            `insert into cart_approvals (id, cart_id, buyer_id, branch_id, action, user_id, created_at)
             values ($1, $2, $3, $4, 'approved', $5, now())`,
            [randomUUID(), cartId, owner.buyer.businessId, owner.branchId, purchaser.userId],
          ),
        ).rejects.toMatchObject({ code: '42501' });
        await client.query('rollback');
      }

      // Sahibi okur ama değiştiremez ve silemez (yalnız ekleme).
      await client.query('begin');
      await client.query("select set_config('app.business_id', $1, true)", [
        owner.buyer.businessId,
      ]);
      const own = await client.query('select count(*)::int as total from cart_approvals');
      expect(own.rows[0]).toEqual({ total: 1 });
      await expect(
        client.query(`update cart_approvals set note = 'x' where buyer_id = $1`, [
          owner.buyer.businessId,
        ]),
      ).rejects.toMatchObject({ code: '42501' });
      await client.query('rollback');
      await client.query('begin');
      await client.query("select set_config('app.business_id', $1, true)", [
        owner.buyer.businessId,
      ]);
      await expect(
        client.query('delete from cart_approvals where buyer_id = $1', [owner.buyer.businessId]),
      ).rejects.toMatchObject({ code: '42501' });
      await client.query('rollback');

      // Platform okur, yazamaz.
      await client.query('begin');
      await client.query("select set_config('app.is_platform', 'true', true)");
      const platform = await client.query(
        'select count(*)::int as total from cart_approvals where buyer_id = $1',
        [owner.buyer.businessId],
      );
      expect(platform.rows[0]).toEqual({ total: 1 });
      await expect(
        client.query(
          `insert into cart_approvals (id, cart_id, buyer_id, branch_id, action, user_id, created_at)
           values ($1, $2, $3, $4, 'approved', $5, now())`,
          [randomUUID(), cartId, owner.buyer.businessId, owner.branchId, purchaser.userId],
        ),
      ).rejects.toMatchObject({ code: '42501' });
      await client.query('rollback');
    } finally {
      await client.end();
    }
  });
});
