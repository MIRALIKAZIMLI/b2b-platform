// F4.7-ISO sipariş belgesinin kiracı izolasyonu ve kapsamı (R53, R50; K1 = A; test-strategy §3.2).
// Uç: başka işletmenin siparişi / belgesi 404; `documents.generate` olmayan rol 403; perakendecide
// `branch` kapsamı yalnız kendi şubesi, toptancıda `assigned` yalnız atandığı müşteri. Veritabanı
// (app_user, doğrudan SQL): üçüncü işletme belge ekleyemez ve okuyamaz; başkası adına istek, dosyasız
// `ready`, silme ve platform yazması reddedilir; DEFINER'lar üçüncü işletmeye boş, platforma 42501.
// Belge dosyası yükleme akışında (`/files/{id}/complete`) bulunmaz.
import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { DocumentRefView } from '@b2b/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connectAsAppUser } from '../../../../test/db-clients';
import { createTestApp } from '../../../../test/http-app';
import { createTestRedis, type TestRedis } from '../../../../test/redis';
import { Clock, FixedClock } from '../../../core/clock';
import { IdGenerator } from '../../../core/id-generator';
import { REDIS_CLIENT } from '../../../infrastructure/redis';
import {
  DocumentContentBuilder,
  DocumentsRepository,
  RenderOrderDocumentJob,
  RenderPdf,
  StatementContentBuilder,
} from '../../documents';
import { FilesService } from '../../files';
import { SettingsService } from '../../settings';
import {
  addMember,
  businessRows,
  CartWorld,
  newRegion,
  platformRows,
  runSeeds,
  seedCategories,
  TestHttp,
} from './cart-fixtures';
import { OrderWorld, type PlacedOrder } from './order-fixtures';

const NOW = new Date('2026-12-23T11:00:00Z');

type Client = Awaited<ReturnType<typeof connectAsAppUser>>;

/** app_user bağlantısında tek işlem; sonunda geri alınır. Hata kodu döner (başarıda 'ok'). */
async function sqlAs(
  context: { businessId?: string; userId?: string; platform?: boolean },
  work: (client: Client) => Promise<unknown>,
): Promise<string | undefined> {
  const client = await connectAsAppUser();
  try {
    await client.query('begin');
    if (context.businessId !== undefined) {
      await client.query("select set_config('app.business_id', $1, true)", [context.businessId]);
    }
    if (context.userId !== undefined) {
      await client.query("select set_config('app.user_id', $1, true)", [context.userId]);
    }
    if (context.platform === true) {
      await client.query("select set_config('app.is_platform', 'true', true)");
    }
    await work(client);
    return 'ok';
  } catch (error) {
    return (error as { code?: string }).code;
  } finally {
    await client.query('rollback').catch(() => undefined);
    await client.end();
  }
}

async function rowsAs<Row extends Record<string, unknown>>(
  context: { businessId: string; userId?: string },
  text: string,
  values: unknown[],
): Promise<Row[]> {
  let rows: Row[] = [];
  const result = await sqlAs(context, async (client) => {
    rows = (await client.query<Row>(text, values)).rows;
  });
  expect(result).toBe('ok');
  return rows;
}

describe('F4.7-ISO sipariş belgesi kiracı izolasyonu', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let o: OrderWorld;

  beforeAll(async () => {
    await runSeeds();
    const region = await newRegion('F4.7 izolasyon');
    const cats = await seedCategories();
    redis = createTestRedis();
    app = await createTestApp({
      env: { REDIS_URL: process.env.REDIS_URL ?? '' },
      overrides: [
        { provide: REDIS_CLIENT, useValue: redis.client },
        { provide: Clock, useValue: new FixedClock(NOW) },
      ],
    });
    o = new OrderWorld(new CartWorld(new TestHttp(app), region, cats), NOW);
  });

  afterAll(async () => {
    await redis.cleanup();
    await app.close();
  });

  const code = (body: unknown) => (body as { code: string }).code;
  const post = async (businessId: string, userId: string, orderId: string) =>
    await (await o.w.as(businessId, userId)).post(`/api/v1/orders/${orderId}/document`, {});
  const get = async (businessId: string, userId: string, documentId: string) =>
    await (await o.w.as(businessId, userId)).get(`/api/v1/documents/${documentId}`);

  /** Onaylı sipariş + perakendecinin hazır belgesi. */
  async function readyDocument(): Promise<{ placed: PlacedOrder; documentId: string }> {
    const placed = await o.place();
    await o.approve(placed);
    const res = await post(
      placed.who.buyer.businessId,
      placed.who.buyer.admin.userId,
      placed.orderId,
    );
    expect(res.status, JSON.stringify(res.body)).toBe(202);
    const documentId = (res.body as DocumentRefView).id;
    const job = new RenderOrderDocumentJob(
      app.get(DocumentsRepository),
      app.get(DocumentContentBuilder),
      app.get(FilesService),
      app.get(SettingsService),
      { addRenderRetry: () => Promise.resolve() },
      app.get(IdGenerator),
      app.get(Clock),
      new RenderPdf(),
      app.get(StatementContentBuilder),
    );
    const outcome = await job.run(
      {
        businessId: placed.who.buyer.businessId,
        userId: placed.who.buyer.admin.userId,
        documentId,
      },
      { warn: () => undefined },
    );
    expect(outcome).toBe('ready');
    return { placed, documentId };
  }

  it('F4.7-AC4 başka toptancı ve başka perakendeci sipariş belgesini isteyemez ve okuyamaz (404)', async () => {
    const { placed, documentId } = await readyDocument();
    const stranger = await o.place();
    const asOtherSeller = await post(
      stranger.seller.businessId,
      stranger.seller.admin.userId,
      placed.orderId,
    );
    expect(asOtherSeller.status).toBe(404);
    expect(code(asOtherSeller.body)).toBe('NOT_FOUND');
    const asOtherBuyer = await post(
      stranger.who.buyer.businessId,
      stranger.who.buyer.admin.userId,
      placed.orderId,
    );
    expect(asOtherBuyer.status).toBe(404);
    expect(
      (await get(stranger.seller.businessId, stranger.seller.admin.userId, documentId)).status,
    ).toBe(404);
    expect(
      (await get(stranger.who.buyer.businessId, stranger.who.buyer.admin.userId, documentId))
        .status,
    ).toBe(404);
    // Taraflar okur.
    expect(
      (await get(placed.seller.businessId, placed.seller.admin.userId, documentId)).body,
    ).toMatchObject({ id: documentId, status: 'ready' });
  });

  it('F4.7-AC4 K1 = A: documents.generate olmayan rol 403 (şube çalışanı, satış müdürü)', async () => {
    const { placed, documentId } = await readyDocument();
    const staff = await o.w.branchMember(placed.who, 'buyer_branch_staff');
    const denied = await post(placed.who.buyer.businessId, staff.userId, placed.orderId);
    expect(denied.status).toBe(403);
    expect(code(denied.body)).toBe('PERMISSION_DENIED');
    expect((await get(placed.who.buyer.businessId, staff.userId, documentId)).status).toBe(403);
    const manager = await addMember(placed.seller.businessId, 'seller_sales_manager');
    expect((await post(placed.seller.businessId, manager.userId, placed.orderId)).status).toBe(403);
    // Muhasebe şablonunda izin var.
    const accountant = await addMember(placed.seller.businessId, 'seller_accountant');
    expect((await post(placed.seller.businessId, accountant.userId, placed.orderId)).status).toBe(
      200,
    );
  });

  it('F4.7-AC4 perakendecide branch kapsamı yalnız kendi şubesi; toptancıda assigned yalnız atandığı müşteri', async () => {
    const { placed, documentId } = await readyDocument();
    const otherBranch = await o.w.newBranch(placed.who.buyer);
    const branchAdmin = await o.w.branchMember(placed.who, 'buyer_branch_admin', otherBranch);
    await platformRows(
      `insert into role_permissions (role_id, permission_code, scope)
       select role_id, 'documents.generate', 'branch' from memberships where id = $1
       on conflict (role_id, permission_code) do update set scope = 'branch'`,
      [branchAdmin.membershipId],
    );
    expect(
      (await post(placed.who.buyer.businessId, branchAdmin.userId, placed.orderId)).status,
    ).toBe(404);
    expect((await get(placed.who.buyer.businessId, branchAdmin.userId, documentId)).status).toBe(
      404,
    );
    await platformRows('update memberships set branch_id = $2 where id = $1', [
      branchAdmin.membershipId,
      placed.who.branchId,
    ]);
    expect((await get(placed.who.buyer.businessId, branchAdmin.userId, documentId)).status).toBe(
      200,
    );

    const rep = await addMember(placed.seller.businessId, 'seller_sales_rep');
    await platformRows(
      `insert into role_permissions (role_id, permission_code, scope)
       select role_id, 'documents.generate', 'assigned' from memberships where id = $1
       on conflict (role_id, permission_code) do update set scope = 'assigned'`,
      [rep.membershipId],
    );
    expect((await get(placed.seller.businessId, rep.userId, documentId)).status).toBe(404);
    await businessRows(
      placed.seller.businessId,
      'update connections set sales_rep_membership_id = $2 where id = $1',
      [placed.connectionId, rep.membershipId],
    );
    expect((await get(placed.seller.businessId, rep.userId, documentId)).status).toBe(200);
  });

  it('F4.7-ISO veritabanı: üçüncü işletme okuyamaz/ekleyemez; başkası adına, dosyasız ready, silme, platform yazması reddedilir', async () => {
    const { placed, documentId } = await readyDocument();
    const stranger = await o.place();
    const third = { businessId: stranger.seller.businessId, userId: stranger.seller.admin.userId };
    const buyer = {
      businessId: placed.who.buyer.businessId,
      userId: placed.who.buyer.admin.userId,
    };
    const hash = 'a'.repeat(64);
    const insert = (requestedBy: string) => (client: Client) =>
      client.query(
        `insert into documents (id, seller_id, buyer_id, type, order_id, language_code, content_hash,
                                status, requested_by_user_id, created_at, updated_at)
         values ($1, $2, $3, 'order_document', $4, 'az', $5, 'pending', $6, now(), now())`,
        [
          randomUUID(),
          placed.seller.businessId,
          placed.who.buyer.businessId,
          placed.orderId,
          hash,
          requestedBy,
        ],
      );

    expect(await rowsAs(third, 'select id from documents where id = $1', [documentId])).toEqual([]);
    expect(await sqlAs(third, insert(third.userId))).toBe('42501');
    // Taraf da başka kullanıcı adına istek açamaz.
    expect(await sqlAs(buyer, insert(placed.seller.admin.userId))).toBe('42501');
    expect(await sqlAs(buyer, insert(buyer.userId))).toBe('ok');
    expect(await sqlAs({ platform: true }, insert(buyer.userId))).toBe('42501');

    // Onaylanmamış siparişe belge eklenemez.
    const submitted = await o.place();
    expect(
      await sqlAs(
        { businessId: submitted.who.buyer.businessId, userId: submitted.who.buyer.admin.userId },
        (client) =>
          client.query(
            `insert into documents (id, seller_id, buyer_id, type, order_id, language_code,
                                    content_hash, status, requested_by_user_id, created_at, updated_at)
             values ($1, $2, $3, 'order_document', $4, 'az', $5, 'pending', $6, now(), now())`,
            [
              randomUUID(),
              submitted.seller.businessId,
              submitted.who.buyer.businessId,
              submitted.orderId,
              hash,
              submitted.who.buyer.admin.userId,
            ],
          ),
      ),
    ).toBe('23514');

    // Geçişler ve kolon izinleri.
    expect(
      await sqlAs(buyer, (client) =>
        client.query("update documents set status = 'pending' where id = $1", [documentId]),
      ),
    ).toBe('23514');
    expect(
      await sqlAs(buyer, (client) =>
        client.query("update documents set language_code = 'ru' where id = $1", [documentId]),
      ),
    ).toBe('42501');
    expect(
      await sqlAs(buyer, (client) =>
        client.query('delete from documents where id = $1', [documentId]),
      ),
    ).toBe('42501');
    expect(
      await sqlAs(third, async (client) => {
        const result = await client.query(
          "update documents set status = 'failed', failure_code = 'RENDER_FAILED' where id = $1",
          [documentId],
        );
        if (result.rowCount !== 0) throw Object.assign(new Error('güncellendi'), { code: 'X' });
      }),
    ).toBe('ok');
  });

  it('F4.7-ISO DEFINER: document_file_ref ve document_order_parties üçüncü işletmeye boş, platforma 42501; belge dosyası complete ucunda yok', async () => {
    const { placed, documentId } = await readyDocument();
    const stranger = await o.place();
    const third = { businessId: stranger.seller.businessId };
    expect(await rowsAs(third, 'select * from document_file_ref($1::uuid)', [documentId])).toEqual(
      [],
    );
    expect(
      await rowsAs(third, 'select * from document_order_parties($1::uuid)', [placed.orderId]),
    ).toEqual([]);
    const seller = { businessId: placed.seller.businessId };
    expect(
      await rowsAs(seller, 'select bucket from document_file_ref($1::uuid)', [documentId]),
    ).toEqual([{ bucket: 'private' }]);
    expect(
      await sqlAs({ platform: true }, (client) =>
        client.query('select * from document_file_ref($1::uuid)', [documentId]),
      ),
    ).toBe('42501');
    expect(
      await sqlAs({ platform: true }, (client) =>
        client.query('select * from document_order_parties($1::uuid)', [placed.orderId]),
      ),
    ).toBe('42501');

    const [file] = await platformRows<{ file_id: string }>(
      'select file_id from documents where id = $1',
      [documentId],
    );
    const complete = await (
      await o.w.as(placed.who.buyer.businessId, placed.who.buyer.admin.userId)
    ).post(`/api/v1/files/${file?.file_id ?? ''}/complete`, {});
    expect(complete.status).toBe(404);
  });
});
