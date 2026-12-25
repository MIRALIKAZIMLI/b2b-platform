// F4.6c mobil sipariş ekranları (US-043 AC1–AC5, US-048 liste/detay; web F4.6b ile aynı kurallar).
// RN bileşenleri Node'da çalışmaz: istekler, ekran durumu, süzgeç, satır hatası ve düğme kararları
// saf modüllerde sınanır; ekran telefonda (Expo Go) elle denenir.
import { createApiClient } from '@b2b/api-client';
import {
  buildApproveLines,
  checkApproveForm,
  initialApproveEdits,
  orderActions,
} from '@b2b/shared';
import { describe, expect, it, vi } from 'vitest';
import { mobileHref, mobileMenu } from '../../shell/shell-state';
import { DeliveryError } from '../../deliveries/api';
import {
  approveOrder,
  confirmOrderDelivery,
  disputeOrder,
  fetchCustomerOptions,
  fetchDocument,
  fetchOrder,
  fetchOrders,
  OrderError,
  type OrderSummary,
  prepareOrder,
  rejectOrder,
  requestOrderDocument,
} from '../api';
import {
  canLoadFilterOptions,
  canSubmitApprove,
  defaultOrderTab,
  deliveryDecisionState,
  hasActiveFilter,
  isOfflineFailure,
  lineFieldError,
  lineQtyError,
  opensEditorOnError,
  orderActionError,
  orderDetailState,
  orderErrorCode,
  orderFilters,
  ordersListState,
  visibleOrders,
} from '../order-state';

const BASE = 'http://mobile.test';
const SELLER = '0190a3b4-0000-7000-8000-0000000000a1';
const BUYER = '0190a3b4-0000-7000-8000-0000000000a2';
const OTHER = '0190a3b4-0000-7000-8000-0000000000a3';
const ORDER = '0190a3b4-0000-7000-8000-0000000000c1';
const BRANCH = '0190a3b4-0000-7000-8000-0000000000b1';
const ITEM_1 = '0190a3b4-0000-7000-8000-0000000000d1';
const ITEM_2 = '0190a3b4-0000-7000-8000-0000000000d2';

const perms = (...codes: string[]) => codes.map((code) => ({ code, scope: 'all' as const }));

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function clientWith(respond: () => Response) {
  const seen: Request[] = [];
  const fetch = vi.fn(async (request: Request) => {
    seen.push(request.clone());
    return Promise.resolve(respond());
  });
  return { client: createApiClient({ baseUrl: BASE, fetch }), seen };
}

const summary = (id: string, sellerId: string, buyerId: string): OrderSummary =>
  ({ id, sellerId, buyerId }) as OrderSummary;

const ITEMS = [
  { id: ITEM_1, qtyOrdered: '10.000' },
  { id: ITEM_2, qtyOrdered: '4.000' },
];
const DECISION = { id: ORDER, status: 'approved' };

describe('F4.6c mobil sipariş ekranları', () => {
  it('F4.6c-AC1 menüde "Sifarişlər" iki alanda /orders ekranına gider; Depo Sorumlusu da görür', () => {
    const seller = {
      activeBusiness: { capability: 'seller' as const, permissions: perms('orders.view') },
    };
    const keeper = {
      activeBusiness: { capability: 'seller' as const, permissions: perms('orders.prepare') },
    };
    const buyer = {
      activeBusiness: { capability: 'buyer' as const, permissions: perms('orders.view') },
    };
    const href = (me: typeof seller | typeof buyer, area: 'seller' | 'buyer') => {
      const item = mobileMenu(me, area).find((entry) => entry.key === 'orders');
      return item === undefined ? undefined : mobileHref(area, item);
    };
    expect(href(seller, 'seller')).toBe('/orders');
    expect(href(keeper, 'seller')).toBe('/orders');
    expect(href(buyer, 'buyer')).toBe('/orders');
    const none = {
      activeBusiness: { capability: 'buyer' as const, permissions: perms('cart.edit') },
    };
    expect(mobileMenu(none, 'buyer').some((entry) => entry.key === 'orders')).toBe(false);
  });

  it('F4.6c-AC1 liste isteği: sekme durumları, süzgeçler, imleç; "yalnız mənim" ve şube yalnız perakendecide', async () => {
    const api = clientWith(() => json(200, { items: [], nextCursor: null }));
    const input = {
      tab: 'in_progress' as const,
      counterpartyId: OTHER,
      branchId: BRANCH,
      mine: true,
    };
    await fetchOrders(api.client, SELLER, orderFilters('seller', input), undefined);
    await fetchOrders(api.client, BUYER, orderFilters('buyer', input), 'cursor-1');
    const [seller, buyer] = api.seen.map((request) => new URL(request.url));
    expect(seller?.pathname).toBe('/api/v1/orders');
    expect(api.seen[0]?.headers.get('X-Business-Id')).toBe(SELLER);
    expect(seller?.searchParams.getAll('status')).toEqual([
      'approved',
      'preparing',
      'ready_to_ship',
      'shipped',
      'delivered_pending_confirmation',
      'disputed',
    ]);
    expect(seller?.searchParams.get('counterpartyId')).toBe(OTHER);
    expect(seller?.searchParams.has('branchId')).toBe(false);
    expect(seller?.searchParams.has('mine')).toBe(false);
    expect(seller?.searchParams.has('cursor')).toBe(false);
    expect(buyer?.searchParams.get('branchId')).toBe(BRANCH);
    expect(buyer?.searchParams.get('mine')).toBe('true');
    expect(buyer?.searchParams.get('cursor')).toBe('cursor-1');
    // "Hamısı" sekmesi süzgeçsiz.
    expect(orderFilters('buyer', { ...input, tab: 'all', mine: false }).status).toEqual([]);
    expect(defaultOrderTab('seller')).toBe('new');
    expect(defaultOrderTab('buyer')).toBe('all');
    expect(
      hasActiveFilter({ ...input, counterpartyId: undefined, branchId: undefined, mine: false }),
    ).toBe(false);
    expect(hasActiveFilter({ ...input, branchId: undefined, mine: false })).toBe(true);
  });

  it('F4.6c-AC1 alanla uyuşmayan satır gizli (#114); liste durumları; süzgeç seçenekleri izinle', async () => {
    const pages = [
      { items: [summary('o1', SELLER, OTHER), summary('o2', OTHER, SELLER)] },
      { items: [summary('o3', SELLER, OTHER)] },
    ];
    expect(visibleOrders(pages, SELLER, 'seller').map((order) => order.id)).toEqual(['o1', 'o3']);
    expect(visibleOrders(pages, SELLER, 'buyer').map((order) => order.id)).toEqual(['o2']);
    expect(visibleOrders(undefined, SELLER, 'seller')).toEqual([]);
    expect(ordersListState({ loaded: false, error: null, rows: 0 })).toBe('loading');
    expect(ordersListState({ loaded: true, error: null, rows: 0 })).toBe('empty');
    expect(ordersListState({ loaded: true, error: null, rows: 2 })).toBe('list');
    expect(ordersListState({ loaded: true, error: new OrderError({}, 500), rows: 2 })).toBe(
      'error',
    );
    expect(canLoadFilterOptions('seller', perms('orders.view', 'connections.view'))).toBe(true);
    expect(canLoadFilterOptions('seller', perms('orders.view'))).toBe(false);
    expect(canLoadFilterOptions('buyer', perms('catalog.browse'))).toBe(true);

    const api = clientWith(() =>
      json(200, {
        items: [
          { buyerId: OTHER, counterpartyName: 'Market' },
          { buyerId: BUYER, counterpartyName: null },
        ],
        nextCursor: null,
      }),
    );
    expect(await fetchCustomerOptions(api.client, SELLER)).toEqual([{ id: OTHER, name: 'Market' }]);
    const url = new URL(api.seen[0]?.url ?? '');
    expect(url.pathname).toBe('/api/v1/connections');
    expect(url.searchParams.get('status')).toBe('active');
  });

  it('F4.6c-AC2 tam onay gövdesiz, kısmi onay yalnız değişen satırla; her dokunuşta yeni anahtar; artırma kapalı', async () => {
    const api = clientWith(() => json(200, DECISION));
    await approveOrder(api.client, SELLER, ORDER, undefined, 'order-key-1');
    const edits = initialApproveEdits(ITEMS);
    edits.set(ITEM_1, {
      qty: '6',
      reason: '  Stok azdır ',
      lotNo: 'L-7',
      expiryDate: '2027-03-01',
    });
    const lines = buildApproveLines(ITEMS, edits);
    await approveOrder(api.client, SELLER, ORDER, lines, 'order-key-2');
    const [full, partial] = api.seen;
    expect(new URL(full?.url ?? '').pathname).toBe(`/api/v1/orders/${ORDER}/approve`);
    expect(full?.headers.get('Idempotency-Key')).toBe('order-key-1');
    expect(await full?.json()).toEqual({});
    expect(partial?.headers.get('Idempotency-Key')).toBe('order-key-2');
    // Fiyat veya tutar gönderilmez; miktar metin.
    expect(await partial?.json()).toEqual({
      lines: [
        {
          itemId: ITEM_1,
          qtyApproved: '6',
          reason: 'Stok azdır',
          lotNo: 'L-7',
          expiryDate: '2027-03-01',
        },
      ],
    });

    edits.set(ITEM_2, { qty: '5', reason: '', lotNo: '', expiryDate: '' });
    const check = checkApproveForm(ITEMS, edits);
    expect(
      lineQtyError({ itemId: ITEM_2, unit: 'əd', check, error: null, touched: new Set() }),
    ).toEqual({
      key: 'orders.approve.error.qty_increase',
    });
    expect(canSubmitApprove(check, false)).toBe(false);

    const removed = initialApproveEdits(ITEMS);
    removed.set(ITEM_1, { qty: '0', reason: '', lotNo: '', expiryDate: '' });
    removed.set(ITEM_2, { qty: '0', reason: '', lotNo: '', expiryDate: '' });
    const allRemoved = checkApproveForm(ITEMS, removed);
    expect(allRemoved.allRemoved).toBe(true);
    expect(canSubmitApprove(allRemoved, false)).toBe(false);
    const ok = checkApproveForm(ITEMS, initialApproveEdits(ITEMS));
    expect(canSubmitApprove(ok, false)).toBe(true);
    expect(canSubmitApprove(ok, true)).toBe(false);

    const badDate = initialApproveEdits(ITEMS);
    badDate.set(ITEM_1, { qty: '10', reason: '', lotNo: '', expiryDate: '2027-02-30' });
    expect(lineFieldError(checkApproveForm(ITEMS, badDate), ITEM_1, 'expiryDate')).toEqual({
      key: 'orders.approve.error.invalid_date',
    });
  });

  it('F4.6c-AC3 red gerekçesi kırpılıp gider; hata kodu ekrana', async () => {
    const api = clientWith(() => json(200, DECISION));
    await rejectOrder(api.client, SELLER, ORDER, '  Anbarda yoxdur  ');
    expect(new URL(api.seen[0]?.url ?? '').pathname).toBe(`/api/v1/orders/${ORDER}/reject`);
    expect(await api.seen[0]?.json()).toEqual({ reason: 'Anbarda yoxdur' });

    const failing = clientWith(() => json(409, { code: 'INVALID_STATE_TRANSITION' }));
    const error = await rejectOrder(failing.client, SELLER, ORDER, 'x').catch(
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(OrderError);
    expect(orderErrorCode(error)).toBe('INVALID_STATE_TRANSITION');
    expect(orderActionError(error)).toEqual({ key: 'errors.INVALID_STATE_TRANSITION' });
  });

  it('F4.6c-AC4 düğmeler: onay/red yalnız toptancı + submitted + orders.approve; "Hazırlanır" yalnız approved + orders.prepare', async () => {
    const approver = perms('orders.view', 'orders.approve');
    expect(orderActions('seller', 'submitted', approver)).toEqual({
      approve: true,
      reject: true,
      prepare: false,
    });
    expect(orderActions('buyer', 'submitted', approver).approve).toBe(false);
    expect(orderActions('seller', 'approved', approver).prepare).toBe(false);
    expect(orderActions('seller', 'approved', perms('orders.prepare')).prepare).toBe(true);
    expect(orderActions('seller', 'preparing', perms('orders.prepare')).prepare).toBe(false);

    const api = clientWith(() => json(200, { ...DECISION, status: 'preparing' }));
    await prepareOrder(api.client, SELLER, ORDER);
    expect(api.seen[0]?.method).toBe('POST');
    expect(new URL(api.seen[0]?.url ?? '').pathname).toBe(`/api/v1/orders/${ORDER}/prepare`);
    expect(api.seen[0]?.headers.get('X-Business-Id')).toBe(SELLER);
  });

  it('F4.6c-AC5 detay: 404 ve alanla uyuşmayan sipariş "tapılmadı", diğer hata yeniden dene', async () => {
    const order = { sellerId: SELLER, buyerId: BUYER };
    const base = { order: undefined, error: null, businessId: SELLER, side: 'seller' as const };
    expect(orderDetailState(base)).toBe('loading');
    expect(orderDetailState({ ...base, order })).toBe('ready');
    expect(orderDetailState({ ...base, order, side: 'buyer' })).toBe('not_found');
    expect(orderDetailState({ ...base, order, businessId: BUYER, side: 'buyer' })).toBe('ready');

    const missing = clientWith(() => json(404, { code: 'NOT_FOUND' }));
    const notFound = await fetchOrder(missing.client, SELLER, ORDER).catch(
      (caught: unknown) => caught,
    );
    expect(new URL(missing.seen[0]?.url ?? '').pathname).toBe(`/api/v1/orders/${ORDER}`);
    expect(orderDetailState({ ...base, error: notFound })).toBe('not_found');
    expect(
      orderDetailState({ ...base, error: new OrderError({ code: 'INTERNAL_ERROR' }, 500) }),
    ).toBe('error');
  });

  it('F4.6c-AC6 onay hatası satıra iner: stok satılabilir miktarla, kat; değiştirilen satırda bayat hata gizli; tam onay düzenlemeyi açar', async () => {
    const stock = new OrderError(
      {
        code: 'STOCK_INSUFFICIENT',
        details: { lines: [{ itemId: ITEM_1, availableQty: '3.000' }] },
      },
      409,
    );
    const multiple = new OrderError(
      { code: 'QTY_NOT_MULTIPLE', details: { itemId: ITEM_2, orderMultiple: '2.000' } },
      422,
    );
    const check = checkApproveForm(ITEMS, initialApproveEdits(ITEMS));
    const none = new Set<string>();
    expect(
      lineQtyError({ itemId: ITEM_1, unit: 'qut', check, error: stock, touched: none }),
    ).toEqual({
      key: 'orders.approve.error.stock',
      params: { qty: '3', unit: 'qut' },
    });
    expect(
      lineQtyError({ itemId: ITEM_2, unit: 'qut', check, error: stock, touched: none }),
    ).toBeNull();
    expect(
      lineQtyError({ itemId: ITEM_2, unit: 'əd', check, error: multiple, touched: none }),
    ).toEqual({
      key: 'orders.approve.error.multiple',
      params: { multiple: '2', unit: 'əd' },
    });
    // Müfettiş #115 N1: miktarı yeniden değiştirilen satırın eski sunucu hatası gizlenir.
    expect(
      lineQtyError({
        itemId: ITEM_1,
        unit: 'qut',
        check,
        error: stock,
        touched: new Set([ITEM_1]),
      }),
    ).toBeNull();
    // Müfettiş #115 M1: tam onay satır hatasıyla düşerse düzenleme açılır; genel satır "satırlara bakın".
    expect(opensEditorOnError(stock)).toBe(true);
    expect(opensEditorOnError(new OrderError({ code: 'INVALID_STATE_TRANSITION' }, 409))).toBe(
      false,
    );
    expect(orderActionError(stock)).toEqual({ key: 'orders.approve.error.lines' });
    expect(orderActionError(null)).toBeNull();

    const failing = clientWith(() =>
      json(409, {
        code: 'STOCK_INSUFFICIENT',
        details: { lines: [{ itemId: ITEM_1, availableQty: '3' }] },
      }),
    );
    const error = await approveOrder(failing.client, SELLER, ORDER, undefined, 'k').catch(
      (caught: unknown) => caught,
    );
    expect(opensEditorOnError(error)).toBe(true);
  });
});

describe('F4.7 sipariş belgesi (mobil API)', () => {
  it('F4.7-AC1 istek gövdesiz POST, yoklama GET; X-Business-Id ve hata kodu', async () => {
    const ref = { id: ORDER, status: 'pending', downloadUrl: null };
    const { client, seen } = clientWith(() => json(202, ref));
    expect(await requestOrderDocument(client, BUYER, ORDER)).toEqual(ref);
    expect(await fetchDocument(client, BUYER, ORDER)).toEqual(ref);
    expect(seen.map((request) => `${request.method} ${new URL(request.url).pathname}`)).toEqual([
      `POST /api/v1/orders/${ORDER}/document`,
      `GET /api/v1/documents/${ORDER}`,
    ]);
    expect(seen[0]?.headers.get('X-Business-Id')).toBe(BUYER);
    const denied = clientWith(() => json(409, { code: 'ORDER_DOCUMENT_NOT_AVAILABLE' }));
    await expect(requestOrderDocument(denied.client, BUYER, ORDER)).rejects.toMatchObject({
      code: 'ORDER_DOCUMENT_NOT_AVAILABLE',
      status: 409,
    });
  });
});

describe('F5.3b teslim onayı ve itiraz (mobil)', () => {
  const order = { id: 'o1' };
  const client = (status: number, body: unknown) => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify(body), {
          status,
          headers: { 'content-type': 'application/json' },
        }),
      ),
    );
    return {
      fetchMock,
      api: createApiClient({
        baseUrl: 'http://api.test',
        fetch: fetchMock,
      }),
    };
  };

  it('US-048-AC1 onay Idempotency-Key ile gider; gövde yok', async () => {
    const { api, fetchMock } = client(200, order);
    await confirmOrderDelivery(api, 'b1', 'o1', 'order-key-1');
    const request = (fetchMock.mock.calls[0] as unknown as [Request])[0];
    expect(request.url).toBe('http://api.test/api/v1/orders/o1/confirm-delivery');
    expect(request.method).toBe('POST');
    expect(request.headers.get('Idempotency-Key')).toBe('order-key-1');
    expect(request.headers.get('X-Business-Id')).toBe('b1');
  });

  it('US-048-AC2 itiraz gövdesi tür + açıklama (+ fileId); 409 hata kodu taşır', async () => {
    const { api, fetchMock } = client(201, order);
    await disputeOrder(api, 'b1', 'o1', 'order-key-2', {
      type: 'damaged',
      description: 'sınıq',
      fileId: 'f1',
    });
    const request = (fetchMock.mock.calls[0] as unknown as [Request])[0];
    expect(request.url).toBe('http://api.test/api/v1/orders/o1/dispute');
    expect(await request.json()).toEqual({ type: 'damaged', description: 'sınıq', fileId: 'f1' });
    const conflict = client(409, { code: 'INVALID_STATE_TRANSITION' });
    await expect(confirmOrderDelivery(conflict.api, 'b1', 'o1', 'k')).rejects.toMatchObject({
      code: 'INVALID_STATE_TRANSITION',
      status: 409,
    });
  });

  it('F5.3b-AC2 409 bilgi + yenile; ağ hatası çevrimdışı; diğeri genel hata', () => {
    expect(deliveryDecisionState(null, null)).toEqual({
      offline: false,
      conflict: false,
      message: null,
    });
    expect(
      deliveryDecisionState(new OrderError({ code: 'INVALID_STATE_TRANSITION' }, 409), null),
    ).toEqual({ offline: false, conflict: true, message: null });
    expect(deliveryDecisionState(new TypeError('Network request failed'), null)).toEqual({
      offline: true,
      conflict: false,
      message: null,
    });
    // Sipariş yenilemesi ağ hatasıyla düştüyse düğmeler kapalı.
    expect(deliveryDecisionState(null, new TypeError('Network request failed')).offline).toBe(true);
    expect(deliveryDecisionState(new OrderError({ code: 'FORBIDDEN' }, 403), null)).toEqual({
      offline: false,
      conflict: false,
      message: { key: 'errors.FORBIDDEN' },
    });
  });

  it('F5.3b-AC2 çevrimdışı sınıflaması: yalnız ağ ve depo yükleme hatası', () => {
    expect(isOfflineFailure(new TypeError('x'))).toBe(true);
    expect(isOfflineFailure(new DeliveryError({ code: 'UPLOAD_FAILED' }, 503))).toBe(true);
    expect(isOfflineFailure(new DeliveryError({ code: 'FILE_INVALID' }, 422))).toBe(false);
    expect(isOfflineFailure(new OrderError({ code: 'FILE_INVALID' }, 422))).toBe(false);
    expect(isOfflineFailure(null)).toBe(false);
  });
});
