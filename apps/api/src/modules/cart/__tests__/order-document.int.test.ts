// F4.7 sipariş belgesi PDF (US-044 AC1–AC3; plan T1–T9, V16). Gerçek PostgreSQL (app_user, RLS),
// gerçek pdfkit + Noto Sans, yerel dosya deposu; worker işi API uygulamasının sağlayıcılarıyla
// kurulur. PDF metni `pdfjs-dist` ile çıkarılır (K2 = A). Kapsam / kiracı izolasyonu
// documents.isolation dosyasında.
import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { DocumentRefView } from '@b2b/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/http-app';
import { extractPdfText } from '../../../../test/pdf-text';
import { createTestRedis, type TestRedis } from '../../../../test/redis';
import { Clock, FixedClock } from '../../../core/clock';
import { IdGenerator } from '../../../core/id-generator';
import { FileStorage } from '../../../core/ports/file-storage';
import { REDIS_CLIENT } from '../../../infrastructure/redis';
import {
  DocumentContentBuilder,
  type DocumentJobs,
  DocumentRenderError,
  DocumentsRepository,
  RenderOrderDocumentJob,
  RenderPdf,
  StatementContentBuilder,
  type RenderRetryJob,
} from '../../documents';
import { FilesService } from '../../files';
import { SettingsService } from '../../settings';
import {
  businessRows,
  CartWorld,
  newRegion,
  platformRows,
  runSeeds,
  seedCategories,
  TestHttp,
} from './cart-fixtures';
import { OrderWorld, type PlacedOrder } from './order-fixtures';

const NOW = new Date('2026-12-23T09:00:00Z');
const silent = { warn: () => undefined };

class RecordingJobs implements Pick<DocumentJobs, 'addRenderRetry'> {
  readonly added: { data: RenderRetryJob; delayMs: number }[] = [];
  addRenderRetry(data: RenderRetryJob, delayMs: number): Promise<void> {
    this.added.push({ data, delayMs });
    return Promise.resolve();
  }
}

describe('F4.7 sipariş belgesi PDF (entegrasyon)', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let o: OrderWorld;
  let storage: FileStorage;

  beforeAll(async () => {
    await runSeeds();
    const region = await newRegion('F4.7 belge');
    const cats = await seedCategories();
    redis = createTestRedis();
    app = await createTestApp({
      env: { REDIS_URL: process.env.REDIS_URL ?? '' },
      overrides: [
        { provide: REDIS_CLIENT, useValue: redis.client },
        { provide: Clock, useValue: new FixedClock(NOW) },
      ],
    });
    storage = app.get(FileStorage);
    o = new OrderWorld(new CartWorld(new TestHttp(app), region, cats), NOW);
  });

  afterAll(async () => {
    await redis.cleanup();
    await app.close();
  });

  function job(options: { jobs?: RecordingJobs; files?: unknown; pdf?: unknown } = {}) {
    return new RenderOrderDocumentJob(
      app.get(DocumentsRepository),
      app.get(DocumentContentBuilder),
      (options.files ?? app.get(FilesService)) as FilesService,
      app.get(SettingsService),
      options.jobs ?? new RecordingJobs(),
      app.get(IdGenerator),
      app.get(Clock),
      (options.pdf ?? new RenderPdf()) as RenderPdf,
      app.get(StatementContentBuilder),
    );
  }

  const buyerApi = (placed: PlacedOrder, lang?: string) =>
    o.w.as(placed.who.buyer.businessId, placed.who.buyer.admin.userId, lang);
  const sellerApi = (placed: PlacedOrder, lang?: string) =>
    o.w.as(placed.seller.businessId, placed.seller.admin.userId, lang);

  async function requestAs(api: Awaited<ReturnType<typeof buyerApi>>, placed: PlacedOrder) {
    return await api.post(`/api/v1/orders/${placed.orderId}/document`, {});
  }

  /** Bekleyen belgenin olayını worker gibi işler (isteyen işletme + kullanıcı bağlamı). */
  async function renderRequested(documentId: string, runner = job()) {
    const [event] = await platformRows<{ payload: { userId: string }; business_ids: string[] }>(
      `select payload, business_ids from outbox_events
        where type = 'document.requested' and aggregate_id = $1 order by id desc limit 1`,
      [documentId],
    );
    if (event === undefined) throw new Error('document.requested olayı yok');
    const [businessId] = event.business_ids;
    if (businessId === undefined) throw new Error('olayda işletme yok');
    return await runner.run({ businessId, userId: event.payload.userId, documentId }, silent);
  }

  async function documentRow(documentId: string, placed: PlacedOrder) {
    const [row] = await businessRows<{
      status: string;
      language_code: string;
      failure_code: string | null;
      file_id: string | null;
      requested_by_user_id: string;
    }>(
      placed.seller.businessId,
      `select status, language_code, failure_code, file_id, requested_by_user_id
         from documents where id = $1`,
      [documentId],
    );
    return row;
  }

  async function pdfText(documentId: string) {
    const [file] = await platformRows<{ object_key: string; size_bytes: number; purpose: string }>(
      `select f.object_key, f.size_bytes, f.purpose from documents d join files f on f.id = d.file_id
        where d.id = $1`,
      [documentId],
    );
    if (file === undefined) throw new Error('dosya yok');
    expect(file.purpose).toBe('order_document');
    return await extractPdfText(await storage.readRange(file.object_key, file.size_bytes));
  }

  it('US-044-AC1 + AC3: perakendeci ru belge ister → 202; worker üretir → 200 + bağlantı; metin, VÖEN, adres, ibare; iletişim yok', async () => {
    const placed = await o.place();
    await o.approve(placed);
    const first = await requestAs(await buyerApi(placed, 'ru'), placed);
    expect(first.status, JSON.stringify(first.body)).toBe(202);
    const pending = first.body as DocumentRefView;
    expect(pending).toEqual({ id: pending.id, status: 'pending', downloadUrl: null });

    const [event] = await platformRows<{ payload: Record<string, string>; business_ids: string[] }>(
      `select payload, business_ids from outbox_events
        where type = 'document.requested' and aggregate_id = $1`,
      [pending.id],
    );
    expect(event?.payload).toEqual({
      documentId: pending.id,
      userId: placed.who.buyer.admin.userId,
    });
    expect(event?.business_ids).toEqual([placed.who.buyer.businessId]);

    expect(await renderRequested(pending.id)).toBe('ready');
    const row = await documentRow(pending.id, placed);
    expect(row).toMatchObject({ status: 'ready', language_code: 'ru', failure_code: null });

    const got = await (await buyerApi(placed)).get(`/api/v1/documents/${pending.id}`);
    expect(got.status).toBe(200);
    const ready = got.body as DocumentRefView;
    expect(ready.status).toBe('ready');
    expect(ready.downloadUrl).toMatch(/^https?:\/\//);

    const [order] = await businessRows<{ number: string; total: string }>(
      placed.seller.businessId,
      'select number, total::text from orders where id = $1',
      [placed.orderId],
    );
    const [parties] = await platformRows<{ seller: string; buyer: string; voen: string }>(
      `select s.legal_name as seller, b.legal_name as buyer, b.voen as voen
         from businesses s, businesses b where s.id = $1 and b.id = $2`,
      [placed.seller.businessId, placed.who.buyer.businessId],
    );
    const pdf = await pdfText(pending.id);
    for (const expected of [
      'Документ заказа',
      order?.number ?? '-',
      '23.12.2026',
      parties?.seller ?? '-',
      parties?.buyer ?? '-',
      parties?.voen ?? '-',
      'Ünvan',
      order?.total ?? '-',
      'Данный документ не является налоговым счётом-фактурой.',
    ]) {
      expect(pdf.text, expected).toContain(expected);
    }
    const [contact] = await businessRows<{ phone: string | null }>(
      placed.seller.businessId,
      `select delivery_snapshot->>'contactPhone' as phone from orders where id = $1`,
      [placed.orderId],
    );
    expect(contact?.phone).toBeTruthy();
    expect(pdf.text).not.toContain(contact?.phone ?? '');

    // Aynı istek yeniden üretmez: 200, aynı belge, bağlantı.
    const again = await requestAs(await buyerApi(placed, 'ru'), placed);
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({ id: pending.id, status: 'ready' });
    // Toptancı aynı dilde aynı belgeyi alır (dosyası karşı tarafın; DEFINER ile).
    const seller = await requestAs(await sellerApi(placed, 'ru'), placed);
    expect(seller.status).toBe(200);
    expect((seller.body as DocumentRefView).downloadUrl).toMatch(/^https?:\/\//);
    expect((seller.body as DocumentRefView).id).toBe(pending.id);
  });

  it('US-044-AC1b: submitted, rejected, cancelled siparişte 409 ORDER_DOCUMENT_NOT_AVAILABLE', async () => {
    const submitted = await o.place();
    const res = await requestAs(await buyerApi(submitted), submitted);
    expect(res.status).toBe(409);
    expect((res.body as { code: string }).code).toBe('ORDER_DOCUMENT_NOT_AVAILABLE');

    const rejected = await o.place();
    const reject = await (
      await sellerApi(rejected)
    ).post(`/api/v1/orders/${rejected.orderId}/reject`, { reason: 'Stok yoxdur' });
    expect(reject.status, JSON.stringify(reject.body)).toBe(200);
    expect((await requestAs(await sellerApi(rejected), rejected)).status).toBe(409);

    const cancelled = await o.place();
    await o.cancelAs(
      cancelled.who.buyer.businessId,
      cancelled.who.buyer.admin.userId,
      cancelled.orderId,
    );
    expect((await requestAs(await buyerApi(cancelled), cancelled)).status).toBe(409);
  });

  it('F5.8-AC119 (Mimar E3/C4): onaylanıp iptal edilen siparişin belgesi "iptal edildi" bandıyla yeni belge; hiç onaylanmamış iptal 409 kalır', async () => {
    const placed = await o.place();
    await o.approve(placed);
    const before = await requestAs(await sellerApi(placed, 'az'), placed);
    expect(before.status).toBe(202);
    const beforeId = (before.body as DocumentRefView).id;
    expect(await renderRequested(beforeId)).toBe('ready');
    expect((await pdfText(beforeId)).text).not.toContain('LƏĞV EDİLİB');

    const cancel = await o.cancelAs(
      placed.seller.businessId,
      placed.seller.admin.userId,
      placed.orderId,
    );
    expect(cancel.status, JSON.stringify(cancel.body)).toBe(200);
    expect(await o.status(placed)).toBe('cancelled');

    const after = await requestAs(await sellerApi(placed, 'az'), placed);
    expect(after.status, JSON.stringify(after.body)).toBe(202);
    const afterId = (after.body as DocumentRefView).id;
    expect(afterId).not.toBe(beforeId);
    expect(await renderRequested(afterId)).toBe('ready');
    expect((await pdfText(afterId)).text).toContain('LƏĞV EDİLİB');
    // Eski belge okunmaya devam eder.
    const old = await (await sellerApi(placed)).get(`/api/v1/documents/${beforeId}`);
    expect(old.status).toBe(200);
  });

  it('US-044-AC2: onayda girilen lot ve son kullanma satırda görünür (tr); hazırlanıyor durumu yeni belge açmaz', async () => {
    const placed = await o.place();
    const [item] = await businessRows<{ id: string; qty: string }>(
      placed.seller.businessId,
      'select id, qty_ordered::text as qty from order_items where order_id = $1',
      [placed.orderId],
    );
    const approve = await (
      await sellerApi(placed)
    )
      .post(`/api/v1/orders/${placed.orderId}/approve`, {
        lines: [
          { itemId: item?.id, qtyApproved: '2', lotNo: 'LOT-2027-ÇŞ', expiryDate: '2027-05-31' },
        ],
      })
      .set('Idempotency-Key', randomUUID());
    expect(approve.status, JSON.stringify(approve.body)).toBe(200);
    const res = await requestAs(await sellerApi(placed, 'tr'), placed);
    expect(res.status).toBe(202);
    const id = (res.body as DocumentRefView).id;
    expect(await renderRequested(id)).toBe('ready');
    const pdf = await pdfText(id);
    expect(pdf.text).toContain('Lot: LOT-2027-ÇŞ');
    expect(pdf.text).toContain('Son kullanma: 31.05.2027');
    expect(pdf.text).toContain('Bu belge vergi faturası değildir.');

    await o.prepare(placed);
    const after = await requestAs(await sellerApi(placed, 'tr'), placed);
    expect(after.status).toBe(200);
    expect((after.body as DocumentRefView).id).toBe(id);
  });

  it('F4.7-AC5: içerik değişince (ünvan) yeni belge; eşzamanlı iki istek tek satır', async () => {
    const placed = await o.place();
    await o.approve(placed);
    const api = await buyerApi(placed, 'az');
    const [a, b] = await Promise.all([requestAs(api, placed), requestAs(api, placed)]);
    expect([a.status, b.status]).toEqual([202, 202]);
    expect((a.body as DocumentRefView).id).toBe((b.body as DocumentRefView).id);
    const [count] = await businessRows<{ n: number }>(
      placed.seller.businessId,
      'select count(*)::int as n from documents where order_id = $1',
      [placed.orderId],
    );
    expect(count?.n).toBe(1);

    await platformRows(`update businesses set legal_name = legal_name || ' MMC' where id = $1`, [
      placed.who.buyer.businessId,
    ]);
    const changed = await requestAs(api, placed);
    expect(changed.status).toBe(202);
    expect((changed.body as DocumentRefView).id).not.toBe((a.body as DocumentRefView).id);
  });

  it('F4.7-AC6: geçici depo hatası yeniden denenir, liste bitince failed; yeni istek failed belgeyi yeniden kuyruğa alır', async () => {
    const placed = await o.place();
    await o.approve(placed);
    const res = await requestAs(await buyerApi(placed), placed);
    const id = (res.body as DocumentRefView).id;
    const broken = {
      storeGenerated: () => Promise.reject(new Error('depo yok')),
    };
    const jobs = new RecordingJobs();
    expect(await renderRequested(id, job({ jobs, files: broken }))).toBe('retry');
    expect(jobs.added).toEqual([
      {
        data: {
          businessId: placed.who.buyer.businessId,
          userId: placed.who.buyer.admin.userId,
          documentId: id,
          attempt: 1,
        },
        delayMs: 5000,
      },
    ]);
    expect((await documentRow(id, placed))?.status).toBe('pending');

    // Son deneme (4 bekleme kullanıldı) → failed STORAGE_FAILED.
    const last = await job({ jobs, files: broken }).run(
      {
        businessId: placed.who.buyer.businessId,
        userId: placed.who.buyer.admin.userId,
        documentId: id,
        attempt: 4,
      },
      silent,
    );
    expect(last).toBe('failed');
    expect(await documentRow(id, placed)).toMatchObject({
      status: 'failed',
      failure_code: 'STORAGE_FAILED',
      file_id: null,
    });
    const view = await (await buyerApi(placed)).get(`/api/v1/documents/${id}`);
    expect(view.body).toEqual({ id, status: 'failed', downloadUrl: null });

    const retry = await requestAs(await buyerApi(placed), placed);
    expect(retry.status).toBe(202);
    expect(retry.body).toEqual({ id, status: 'pending', downloadUrl: null });
    expect(await renderRequested(id)).toBe('ready');
  });

  it('F4.7-AC6: yerleşim hatası kalıcıdır (RENDER_FAILED, yeniden deneme yok)', async () => {
    const placed = await o.place();
    await o.approve(placed);
    const res = await requestAs(await sellerApi(placed), placed);
    const id = (res.body as DocumentRefView).id;
    const jobs = new RecordingJobs();
    const pdf = { render: () => Promise.reject(new DocumentRenderError('render_failed')) };
    expect(await renderRequested(id, job({ jobs, pdf }))).toBe('failed');
    expect(jobs.added).toEqual([]);
    expect(await documentRow(id, placed)).toMatchObject({
      status: 'failed',
      failure_code: 'RENDER_FAILED',
    });
  });

  it('F4.7-AC7 (V16): onay olayı belgeyi sipariş dilinde onaylayan adına önceden üretir; ikinci olay yeni satır açmaz', async () => {
    const placed = await o.place();
    await o.approve(placed);
    const [event] = await platformRows<{ payload: Record<string, string>; business_ids: string[] }>(
      `select payload, business_ids from outbox_events
        where type = 'order.document_prerender' and aggregate_id = $1`,
      [placed.orderId],
    );
    expect(event?.payload).toEqual({
      orderId: placed.orderId,
      userId: placed.seller.admin.userId,
    });
    expect(event?.business_ids).toEqual([placed.seller.businessId]);

    const input = {
      businessId: placed.seller.businessId,
      userId: placed.seller.admin.userId,
      orderId: placed.orderId,
    };
    expect(await job().prerender(input, silent)).toBe('ready');
    expect(await job().prerender(input, silent)).toBe('skipped');
    const rows = await businessRows<{ language_code: string; requested_by_user_id: string }>(
      placed.seller.businessId,
      `select d.language_code, d.requested_by_user_id from documents d
        join orders o on o.id = d.order_id
       where d.order_id = $1 and d.language_code = o.language_code`,
      [placed.orderId],
    );
    expect(rows.map((row) => row.requested_by_user_id)).toEqual([placed.seller.admin.userId]);
  });
});
