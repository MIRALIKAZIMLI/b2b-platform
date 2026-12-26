// F5.8 ekstre PDF (US-052 AC1; V15, R70; Mimar E1, E2, E6, C1–C3). Gerçek PostgreSQL (app_user,
// RLS), gerçek pdfkit + Noto Sans, yerel dosya deposu; worker işi API uygulamasının sağlayıcılarıyla
// kurulur, PDF metni `pdfjs-dist` ile çıkarılır (Mimar E4: içerik burada doğrulanır, E2E'de değil).
// Kapsam ve kiracı izolasyonu, guard, DEFINER ve #119 dosya aitliği de burada.
import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { DocumentRefView } from '@b2b/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connectAsAppUser } from '../../../../test/db-clients';
import { createTestApp } from '../../../../test/http-app';
import { extractPdfText } from '../../../../test/pdf-text';
import { createTestRedis, type TestRedis } from '../../../../test/redis';
import { Clock, FixedClock } from '../../../core/clock';
import { withTenantTx } from '../../../core/db';
import { IdGenerator } from '../../../core/id-generator';
import { FileStorage } from '../../../core/ports/file-storage';
import { REDIS_CLIENT } from '../../../infrastructure/redis';
import { FilesService } from '../../files';
import {
  activeConnection,
  addMember,
  type Buyer,
  businessRows,
  idempotencyKey,
  newBuyer,
  newRegion,
  newSeller,
  platformRows,
  runSeeds,
  type Seller,
  sellerUserRows,
  TestHttp,
} from './ledger-fixtures';
import { SettingsService } from '../../settings';
import {
  DocumentContentBuilder,
  DocumentsRepository,
  RenderOrderDocumentJob,
  RenderPdf,
  StatementContentBuilder,
} from '../../documents';

const NOW = new Date('2026-12-25T10:00:00Z');
const BEFORE = new Date('2026-10-01T08:00:00Z');
const silent = { warn: () => undefined };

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

let voenSeq = 0;
function testVoen(): string {
  voenSeq += 1;
  const body = `${String(Date.now() % 1_000_000).padStart(6, '0')}${String(voenSeq % 1000).padStart(3, '0')}`;
  return `${body}1`;
}

describe('F5.8 ekstre PDF (entegrasyon)', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let t: TestHttp;
  let region: string;
  let storage: FileStorage;

  beforeAll(async () => {
    await runSeeds();
    region = await newRegion('F5.8 ekstre');
    redis = createTestRedis();
    app = await createTestApp({
      env: { REDIS_URL: process.env.REDIS_URL ?? '' },
      overrides: [
        { provide: REDIS_CLIENT, useValue: redis.client },
        { provide: Clock, useValue: new FixedClock(NOW) },
      ],
    });
    t = new TestHttp(app);
    storage = app.get(FileStorage);
  });

  afterAll(async () => {
    await redis.cleanup();
    await app.close();
  });

  interface Pair {
    readonly seller: Seller;
    readonly buyer: Buyer;
    readonly connectionId: string;
  }

  async function pair(): Promise<Pair> {
    const seller = await newSeller(region);
    const buyer = await newBuyer(region);
    await platformRows('update businesses set voen = $2 where id = $1', [
      seller.businessId,
      testVoen(),
    ]);
    await platformRows('update businesses set voen = $2 where id = $1', [
      buyer.businessId,
      testVoen(),
    ]);
    return { seller, buyer, connectionId: await activeConnection(seller, buyer, BEFORE) };
  }

  async function backdated(
    p: Pair,
    input: { debit?: string; credit?: string; at: string; currency?: string; note?: string },
  ) {
    await sellerUserRows(
      p.seller.businessId,
      p.seller.admin.userId,
      `insert into ledger_entries (id, seller_id, buyer_id, currency_code, type, debit, credit, note,
                                   posted_at, created_by, created_at)
       values (gen_random_uuid(), $1, $2, $3, 'adjustment', $4, $5, $6, $7, $8, $7)`,
      [
        p.seller.businessId,
        p.buyer.businessId,
        input.currency ?? 'AZN',
        input.debit ?? '0',
        input.credit ?? '0',
        input.note ?? 'geçmiş',
        input.at,
        p.seller.admin.userId,
      ],
    );
  }

  async function statement(
    businessId: string,
    userId: string,
    body: Record<string, unknown>,
    lang = 'az',
  ) {
    return await t
      .http()
      .post('/api/v1/statements')
      .set({ ...(await t.bearer(userId)), 'X-Business-Id': businessId, 'Accept-Language': lang })
      .send(body);
  }

  async function getDocument(businessId: string, userId: string, id: string) {
    return await t
      .http()
      .get(`/api/v1/documents/${id}`)
      .set({ ...(await t.bearer(userId)), 'X-Business-Id': businessId });
  }

  function job() {
    return new RenderOrderDocumentJob(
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
  }

  /** Bekleyen belgenin olayını worker gibi işler (isteyen işletme + kullanıcı bağlamı). */
  async function renderRequested(documentId: string) {
    const [event] = await platformRows<{ payload: { userId: string }; business_ids: string[] }>(
      `select payload, business_ids from outbox_events
        where type = 'document.requested' and aggregate_id = $1 order by id desc limit 1`,
      [documentId],
    );
    if (event === undefined) throw new Error('document.requested olayı yok');
    const [businessId] = event.business_ids;
    if (businessId === undefined) throw new Error('olayda işletme yok');
    return await job().run({ businessId, userId: event.payload.userId, documentId }, silent);
  }

  async function pdfText(documentId: string) {
    const [file] = await platformRows<{ object_key: string; size_bytes: number; purpose: string }>(
      `select f.object_key, f.size_bytes, f.purpose from documents d join files f on f.id = d.file_id
        where d.id = $1`,
      [documentId],
    );
    if (file === undefined) throw new Error('dosya yok');
    expect(file.purpose).toBe('statement');
    return await extractPdfText(await storage.readRange(file.object_key, file.size_bytes));
  }

  async function partyNames(p: Pair) {
    const [row] = await platformRows<{ seller: string; sv: string; buyer: string; bv: string }>(
      `select s.legal_name as seller, s.voen as sv, b.legal_name as buyer, b.voen as bv
         from businesses s, businesses b where s.id = $1 and b.id = $2`,
      [p.seller.businessId, p.buyer.businessId],
    );
    if (row === undefined) throw new Error('taraf yok');
    return row;
  }

  /** Devir 60 AZN (11-10 +100, 11-20 −40), 1 Aralık Bakü günü +10 (UTC 30 Kasım), USD +7, düzeltme. */
  async function history(p: Pair) {
    await backdated(p, { debit: '100.00', at: '2026-11-10T09:00:00Z' });
    await backdated(p, { credit: '40.00', at: '2026-11-20T09:00:00Z' });
    await backdated(p, { debit: '7.00', at: '2026-12-03T10:00:00Z', currency: 'USD' });
    await backdated(p, { debit: '10.00', at: '2026-11-30T20:30:00Z', note: 'Gecə satışı' });
    await backdated(p, { credit: '5.50', at: '2026-12-10T08:00:00Z', note: 'Hasarlı mal' });
  }

  it('US-052-AC1 toptancı az ekstre ister → 202; worker üretir → 200 + bağlantı; devir, hareketler, gerekçe, dönem sonu, para birimi bölümü, VÖEN, bilgi notu', async () => {
    const p = await pair();
    await history(p);
    const body = { counterpartyId: p.buyer.businessId, from: '2026-12-01', to: '2026-12-25' };
    const first = await statement(p.seller.businessId, p.seller.admin.userId, body);
    expect(first.status, JSON.stringify(first.body)).toBe(202);
    const pending = first.body as DocumentRefView;
    expect(pending).toEqual({ id: pending.id, status: 'pending', downloadUrl: null });

    // C2: olay yalnız kimlik taşır (VÖEN, ünvan yok).
    const [event] = await platformRows<{ payload: Record<string, string>; business_ids: string[] }>(
      `select payload, business_ids from outbox_events
        where type = 'document.requested' and aggregate_id = $1`,
      [pending.id],
    );
    expect(event?.payload).toEqual({ documentId: pending.id, userId: p.seller.admin.userId });
    expect(event?.business_ids).toEqual([p.seller.businessId]);
    const [row] = await businessRows<{
      type: string;
      order_id: string | null;
      period_from: string;
      period_to: string;
      language_code: string;
    }>(
      p.seller.businessId,
      `select type, order_id, to_char(period_from, 'YYYY-MM-DD') as period_from,
              to_char(period_to, 'YYYY-MM-DD') as period_to, language_code
         from documents where id = $1`,
      [pending.id],
    );
    expect(row).toEqual({
      type: 'statement',
      order_id: null,
      period_from: '2026-12-01',
      period_to: '2026-12-25',
      language_code: 'az',
    });

    expect(await renderRequested(pending.id)).toBe('ready');
    const got = await getDocument(p.seller.businessId, p.seller.admin.userId, pending.id);
    expect(got.status).toBe(200);
    expect((got.body as DocumentRefView).downloadUrl).toMatch(/^https?:\/\//);

    const names = await partyNames(p);
    const pdf = await pdfText(pending.id);
    for (const expected of [
      'Hesab ekstresi',
      '01.12.2026 – 25.12.2026',
      names.seller,
      names.sv,
      names.buyer,
      names.bv,
      'Valyuta: AZN',
      'Dövrün əvvəlinə qalıq',
      '60.00',
      'Gecə satışı',
      '70.00',
      'Hasarlı mal',
      '64.50',
      'Dövrün sonuna qalıq',
      'Valyuta: USD',
      '7.00',
      'Bu ekstre məlumat xarakterlidir və vergi hesab-fakturası deyil.',
    ]) {
      expect(pdf.text, expected).toContain(expected);
    }
    // Dönem dışı hareket satır olarak girmez (yalnız devirde).
    expect(pdf.text).not.toContain('100.00');
    expect(pdf.title).toBe('Hesab ekstresi 01.12.2026–25.12.2026');

    // Aynı istek yeniden üretmez: 200, aynı belge, bağlantı.
    const again = await statement(p.seller.businessId, p.seller.admin.userId, body);
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({ id: pending.id, status: 'ready' });

    // Yeni hareket içeriği değiştirir → yeni belge.
    await backdated(p, { credit: '4.50', at: '2026-12-20T08:00:00Z' });
    const changed = await statement(p.seller.businessId, p.seller.admin.userId, body);
    expect(changed.status).toBe(202);
    expect((changed.body as DocumentRefView).id).not.toBe(pending.id);
  });

  it('US-052-AC1 perakendeci (Muhasebe) ru ekstre: isteyenin dili; C1 iki taraf aynı devir ve satırlar (satıcının günü)', async () => {
    const p = await pair();
    await history(p);
    const accountant = await addMember(p.buyer.businessId, 'buyer_accountant');
    const res = await statement(
      p.buyer.businessId,
      accountant.userId,
      { counterpartyId: p.seller.businessId, from: '2026-12-01', to: '2026-12-01' },
      'ru',
    );
    expect(res.status, JSON.stringify(res.body)).toBe(202);
    const id = (res.body as DocumentRefView).id;
    expect(await renderRequested(id)).toBe('ready');
    const pdf = await pdfText(id);
    for (const expected of ['Выписка по счёту', 'Остаток на начало периода', 'Gecə satışı']) {
      expect(pdf.text, expected).toContain(expected);
    }
    // USD hareketi 3 Aralık: 1 Aralık ekstresinde yok; devri de yok → bölüm yok.
    expect(pdf.text).not.toContain('USD');

    // C1: aynı dönem iki tarafta aynı içerik (bölümler).
    const builder = app.get(StatementContentBuilder);
    const subject = {
      sellerId: p.seller.businessId,
      buyerId: p.buyer.businessId,
      from: '2026-11-15',
      to: '2026-12-25',
    };
    const asSeller = await withTenantTx(
      { businessId: p.seller.businessId, userId: p.seller.admin.userId },
      (tx) => builder.buildTx(tx, { ...subject, businessId: p.seller.businessId }, 'tr'),
    );
    const asBuyer = await withTenantTx(
      { businessId: p.buyer.businessId, userId: p.buyer.admin.userId },
      (tx) => builder.buildTx(tx, { ...subject, businessId: p.buyer.businessId }, 'tr'),
    );
    expect(asSeller?.model.sections).toEqual(asBuyer?.model.sections);
    expect(asSeller?.hash).toBe(asBuyer?.hash);
    expect(asSeller?.model.sections.map((s) => [s.currency, s.opening, s.closing])).toEqual([
      ['AZN', '100.00', '64.50'],
      ['USD', '0.00', '7.00'],
    ]);
    // Bakü günü: UTC 30 Kasım 20:30 hareketi 01.12.2026 satırında.
    expect(asSeller?.model.sections[0]?.lines.map((l) => [l.date, l.debit, l.credit])).toEqual([
      ['20.11.2026', '', '40.00'],
      ['01.12.2026', '10.00', ''],
      ['10.12.2026', '', '5.50'],
    ]);
  });

  it('US-052-AC1b gövde: from > to, eksik alan ve documents.statement_max_days (366) aşımı 422; 366 gün kabul', async () => {
    const p = await pair();
    const call = (body: Record<string, unknown>) =>
      statement(p.seller.businessId, p.seller.admin.userId, body);
    expect(
      (await call({ counterpartyId: p.buyer.businessId, from: '2026-12-05', to: '2026-12-01' }))
        .status,
    ).toBe(422);
    expect((await call({ counterpartyId: p.buyer.businessId, from: '2026-12-05' })).status).toBe(
      422,
    );
    const long = await call({
      counterpartyId: p.buyer.businessId,
      from: '2025-12-24',
      to: '2026-12-25',
    });
    expect(long.status).toBe(422);
    expect((long.body as { code: string }).code).toBe('VALIDATION_FAILED');
    expect(
      (await call({ counterpartyId: p.buyer.businessId, from: '2025-12-25', to: '2026-12-25' }))
        .status,
    ).toBe(202);
  });

  it('F5.8-ISO kapsam (Mimar E6): üçüncü işletme ve bağlantısız çift 404; temsilci 403; temsilciye documents.generate verilse yalnız atandığı müşteri; ledger.view yoksa 403', async () => {
    const p = await pair();
    const other = await pair();
    const body = { counterpartyId: p.buyer.businessId, from: '2026-12-01', to: '2026-12-25' };
    // Başka toptancı bu perakendeciyle bağlantısız → 404.
    expect((await statement(other.seller.businessId, other.seller.admin.userId, body)).status).toBe(
      404,
    );
    const plainRep = await addMember(p.seller.businessId, 'seller_sales_rep');
    expect((await statement(p.seller.businessId, plainRep.userId, body)).status).toBe(403);
    // İzin önbelleği üyelik başına: izni sonradan alan rolü ikinci (önbelleksiz) temsilci dener.
    const rep = await addMember(p.seller.businessId, 'seller_sales_rep');
    await platformRows(
      `insert into role_permissions (role_id, permission_code, scope)
       select role_id, 'documents.generate', 'assigned' from memberships where id = $1
       on conflict (role_id, permission_code) do update set scope = 'assigned'`,
      [rep.membershipId],
    );
    expect((await statement(p.seller.businessId, rep.userId, body)).status).toBe(404);
    await businessRows(
      p.seller.businessId,
      'update connections set sales_rep_membership_id = $2 where id = $1',
      [p.connectionId, rep.membershipId],
    );
    const assigned = await statement(p.seller.businessId, rep.userId, body);
    expect(assigned.status, JSON.stringify(assigned.body)).toBe(202);
    const id = (assigned.body as DocumentRefView).id;

    // Belge durumu: üçüncü işletme 404; karşı taraf (alıcı admini) görür; kapsamdan çıkan temsilci 404.
    expect((await getDocument(other.seller.businessId, other.seller.admin.userId, id)).status).toBe(
      404,
    );
    expect((await getDocument(p.buyer.businessId, p.buyer.admin.userId, id)).status).toBe(200);
    await businessRows(
      p.seller.businessId,
      'update connections set sales_rep_membership_id = null where id = $1',
      [p.connectionId],
    );
    expect((await getDocument(p.seller.businessId, rep.userId, id)).status).toBe(404);

    // documents.generate var, ledger.view yok → 403.
    const accountant = await addMember(p.buyer.businessId, 'buyer_accountant');
    await platformRows(
      `delete from role_permissions where permission_code = 'ledger.view'
          and role_id = (select role_id from memberships where id = $1)`,
      [accountant.membershipId],
    );
    expect(
      (
        await statement(p.buyer.businessId, accountant.userId, {
          counterpartyId: p.seller.businessId,
          from: '2026-12-01',
          to: '2026-12-25',
        })
      ).status,
    ).toBe(403);
  });

  it('F5.8-ISO veritabanı: ekstre guard (bağlantısız çift, sipariş dolu, başkası adına, üçüncü işletme, platform); DEFINER document_statement_parties', async () => {
    const p = await pair();
    const stranger = await pair();
    const seller = { businessId: p.seller.businessId, userId: p.seller.admin.userId };
    const insert =
      (input: { buyerId?: string; requestedBy?: string; orderId?: string | null }) =>
      (client: Client) =>
        client.query(
          `insert into documents (id, seller_id, buyer_id, type, order_id, period_from, period_to,
                                  language_code, content_hash, status, requested_by_user_id,
                                  created_at, updated_at)
           values ($1, $2, $3, 'statement', $4, '2026-12-01', '2026-12-25', 'az', $5, 'pending', $6,
                   now(), now())`,
          [
            randomUUID(),
            p.seller.businessId,
            input.buyerId ?? p.buyer.businessId,
            input.orderId ?? null,
            'b'.repeat(64),
            input.requestedBy ?? seller.userId,
          ],
        );
    expect(await sqlAs(seller, insert({}))).toBe('ok');
    // Bağlantı kaydı olmayan çift.
    expect(await sqlAs(seller, insert({ buyerId: stranger.buyer.businessId }))).toBe('23514');
    // Başkası adına.
    expect(await sqlAs(seller, insert({ requestedBy: p.buyer.admin.userId }))).toBe('42501');
    // Üçüncü işletme ve platform.
    expect(
      await sqlAs(
        { businessId: stranger.seller.businessId, userId: stranger.seller.admin.userId },
        insert({ requestedBy: stranger.seller.admin.userId }),
      ),
    ).toBe('42501');
    expect(await sqlAs({ platform: true }, insert({}))).toBe('42501');
    // Dönemsiz ekstre CHECK ile reddedilir.
    expect(
      await sqlAs(seller, (client) =>
        client.query(
          `insert into documents (id, seller_id, buyer_id, type, language_code, content_hash, status,
                                  requested_by_user_id, created_at, updated_at)
           values ($1, $2, $3, 'statement', 'az', $4, 'pending', $5, now(), now())`,
          [randomUUID(), p.seller.businessId, p.buyer.businessId, 'c'.repeat(64), seller.userId],
        ),
      ),
    ).toBe('23514');

    // DEFINER: taraf ünvan + VÖEN alır; üçüncü işletme ve bağlantısız çift boş; platform 42501.
    const parties = async (context: { businessId: string }, sellerId: string, buyerId: string) => {
      let rows: unknown[] = [];
      const code = await sqlAs(context, async (client) => {
        rows = (
          await client.query('select * from document_statement_parties($1::uuid, $2::uuid)', [
            sellerId,
            buyerId,
          ])
        ).rows;
      });
      return { code, rows };
    };
    const names = await partyNames(p);
    expect(
      await parties({ businessId: p.buyer.businessId }, p.seller.businessId, p.buyer.businessId),
    ).toEqual({
      code: 'ok',
      rows: [
        {
          seller_legal_name: names.seller,
          seller_voen: names.sv,
          seller_timezone: 'Asia/Baku',
          buyer_legal_name: names.buyer,
          buyer_voen: names.bv,
        },
      ],
    });
    expect(
      await parties(
        { businessId: stranger.seller.businessId },
        p.seller.businessId,
        p.buyer.businessId,
      ),
    ).toEqual({ code: 'ok', rows: [] });
    expect(
      await parties(
        { businessId: p.seller.businessId },
        p.seller.businessId,
        stranger.buyer.businessId,
      ),
    ).toEqual({ code: 'ok', rows: [] });
    expect(
      await sqlAs({ platform: true }, (client) =>
        client.query('select * from document_statement_parties($1::uuid, $2::uuid)', [
          p.seller.businessId,
          p.buyer.businessId,
        ]),
      ),
    ).toBe('42501');
  });

  it('F5.8-AC119 dosya aitliği (R70): ready yalnız belge türündeki, yazan işletmenin dosyasıyla; bir dosya tek belgeye (23505)', async () => {
    const p = await pair();
    const body = { counterpartyId: p.buyer.businessId, from: '2026-12-01', to: '2026-12-25' };
    const res = await statement(p.seller.businessId, p.seller.admin.userId, body);
    const documentId = (res.body as DocumentRefView).id;
    expect(await renderRequested(documentId)).toBe('ready');
    const [ready] = await platformRows<{ file_id: string }>(
      'select file_id from documents where id = $1',
      [documentId],
    );

    // İkinci bekleyen ekstre (başka dönem).
    const second = await statement(p.seller.businessId, p.seller.admin.userId, {
      ...body,
      from: '2026-11-01',
    });
    const secondId = (second.body as DocumentRefView).id;
    const seller = { businessId: p.seller.businessId, userId: p.seller.admin.userId };
    const markReady = (fileId: string) => (client: Client) =>
      client.query(
        "update documents set status = 'ready', file_id = $2, updated_at = now() where id = $1",
        [secondId, fileId],
      );

    // Aynı dosya iki belgeye bağlanamaz.
    expect(await sqlAs(seller, markReady(ready?.file_id ?? ''))).toBe('23505');

    const files = app.get(FilesService);
    const orderPurpose = await files.storeGenerated(seller, {
      purpose: 'order_document',
      contentType: 'application/pdf',
      body: Buffer.from('%PDF-1.4'),
    });
    expect(await sqlAs(seller, markReady(orderPurpose))).toBe('23514');
    const buyerFile = await files.storeGenerated(
      { businessId: p.buyer.businessId, userId: p.buyer.admin.userId },
      { purpose: 'statement', contentType: 'application/pdf', body: Buffer.from('%PDF-1.4') },
    );
    expect(await sqlAs(seller, markReady(buyerFile))).toBe('23514');
    const own = await files.storeGenerated(seller, {
      purpose: 'statement',
      contentType: 'application/pdf',
      body: Buffer.from('%PDF-1.4'),
    });
    expect(await sqlAs(seller, markReady(own))).toBe('ok');
    // Ekstre dosyası yükleme akışında yok.
    const complete = await t
      .http()
      .post(`/api/v1/files/${own}/complete`)
      .set({ ...(await t.bearer(seller.userId)), 'X-Business-Id': seller.businessId })
      .set('Idempotency-Key', idempotencyKey())
      .send({});
    expect(complete.status).toBe(404);
  });
});
