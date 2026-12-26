// Sipariş belgesi PDF (F4.7, US-044). Sunucu, web ve mobil aynı kuralları kullanır: hangi durumda
// belge istenebilir, yanıt biçimi, yoklama kararı ve hata → çeviri anahtarı. Belge içeriği ve tutar
// yalnız sunucuda kurulur; istemci yalnız durum ve süreli bağlantıyı görür.
import { z } from 'zod';
import type { OrderStatus } from './orders';

export const DOCUMENT_STATUSES = ['pending', 'ready', 'failed'] as const;
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];

/** Worker'ın son başarısızlık kodu (data-model §4.15). */
export const DOCUMENT_FAILURE_CODES = ['RENDER_FAILED', 'STORAGE_FAILED'] as const;
export type DocumentFailureCode = (typeof DOCUMENT_FAILURE_CODES)[number];

/** Belge dilleri (US-044 AC1). */
export const DOCUMENT_LANGUAGES = ['az', 'ru', 'tr'] as const;
export type DocumentLanguage = (typeof DOCUMENT_LANGUAGES)[number];

/** openapi `DocumentRef`. */
export interface DocumentRefView {
  readonly id: string;
  readonly status: DocumentStatus;
  readonly downloadUrl: string | null;
}

/**
 * US-044 AC1: belge `approved` ve sonraki teslim durumlarında üretilir (`documents_guard` ile aynı
 * liste). `submitted`, `rejected` ve hiç onaylanmamış `cancelled` → `409 ORDER_DOCUMENT_NOT_AVAILABLE`.
 * F5.8 (#119, Mimar E3/C4): önce onaylanıp sonra iptal edilen siparişin belgesi istenebilir; PDF'te
 * "iptal edildi" bandı çıkar.
 */
export const ORDER_DOCUMENT_STATUSES: readonly OrderStatus[] = [
  'approved',
  'preparing',
  'ready_to_ship',
  'shipped',
  'delivered_pending_confirmation',
  'disputed',
  'delivered',
];

export function orderDocumentAllowed(
  status: OrderStatus,
  approvedAt: string | Date | null = null,
): boolean {
  return (
    ORDER_DOCUMENT_STATUSES.includes(status) || (status === 'cancelled' && approvedAt !== null)
  );
}

/** K1 = A: düğme yalnız `documents.generate` izni olana (kapsam ve yetki sunucuda). */
export function orderDocumentVisible(
  status: OrderStatus,
  permissions: readonly { readonly code: string }[],
  approvedAt: string | Date | null = null,
): boolean {
  return (
    orderDocumentAllowed(status, approvedAt) &&
    permissions.some((permission) => permission.code === 'documents.generate')
  );
}

// ---------------------------------------------------------------- ekstre (F5.8, US-052)

/**
 * openapi `POST /statements`. `from` / `to` satıcının günü, dahil (`GET /ledger/entries` ile aynı,
 * Mimar C1). En uzun aralık `documents.statement_max_days` ayarı (sunucu denetler).
 */
export const statementRequestSchema = z
  .strictObject({
    counterpartyId: z.uuid(),
    from: z.iso.date(),
    to: z.iso.date(),
  })
  .refine((body) => body.from <= body.to, { message: 'from_after_to', path: ['to'] });
export type StatementRequest = z.infer<typeof statementRequestSchema>;

/** İki gün arasındaki takvim günü sayısı (dahil): `2026-01-01`..`2026-01-01` → 1. */
export function statementRangeDays(from: string, to: string): number {
  const day = 86_400_000;
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / day) + 1;
}

/**
 * Cari detayındaki "Ekstre" düğmesi (Mimar E6): `documents.generate` + `ledger.view` izni olana
 * görünür; aralığın iki ucu seçili değilse (ör. "Tümü") pasif ve ipucu gösterilir.
 */
export function statementButtonState(
  permissions: readonly { readonly code: string }[],
  range: { readonly from: string; readonly to: string },
): 'hidden' | 'needs_range' | 'ready' {
  const codes = new Set(permissions.map((permission) => permission.code));
  if (!codes.has('documents.generate') || !codes.has('ledger.view')) return 'hidden';
  if (range.from === '' || range.to === '' || range.from > range.to) return 'needs_range';
  return 'ready';
}

/** İstemcinin yoklama aralığı ve en uzun bekleme (ms). NFR-16: 100 satır p95 < 3 sn. */
export const DOCUMENT_POLL_INTERVAL_MS = 1000;
export const DOCUMENT_POLL_TIMEOUT_MS = 30_000;

/** Yoklamada süre doldu mu (sunucu hâlâ `pending` dönüyorsa istemci hata gösterir). */
export function documentPollExpired(startedAt: number, now: number): boolean {
  return now - startedAt >= DOCUMENT_POLL_TIMEOUT_MS;
}

/** API hatası → ekranda gösterilecek tek mesajın çeviri anahtarı. */
export function documentErrorKey(code: string | undefined): string {
  if (code === 'ORDER_DOCUMENT_NOT_AVAILABLE') return 'orders.document.error.not_available';
  if (code === 'PERMISSION_DENIED' || code === 'FORBIDDEN')
    return 'orders.document.error.no_access';
  if (code === 'NOT_FOUND') return 'orders.document.error.not_found';
  return 'orders.document.error.failed';
}

/** F5.8 ekstre isteği hatası → çeviri anahtarı (`422` aralık, `403` yetki, `404` karşı taraf). */
export function statementErrorKey(code: string | undefined): string {
  if (code === 'VALIDATION_FAILED') return 'ledger.statement.error.range';
  if (code === 'PERMISSION_DENIED' || code === 'FORBIDDEN')
    return 'ledger.statement.error.no_access';
  if (code === 'NOT_FOUND') return 'ledger.statement.error.not_found';
  return 'ledger.statement.error.failed';
}

/** `runDocumentRequest` sonucu: hazır bağlantı ya da gösterilecek hata anahtarı. */
export type DocumentRequestOutcome =
  | { readonly kind: 'ready'; readonly url: string }
  | { readonly kind: 'error'; readonly messageKey: string }
  | { readonly kind: 'aborted' };

export interface DocumentRequestDeps {
  /** `POST /orders/{id}/document`; hata kodu `code` alanında fırlatılır. */
  readonly request: () => Promise<DocumentRefView>;
  /** `GET /documents/{id}`. */
  readonly poll: (documentId: string) => Promise<DocumentRefView>;
  readonly sleep: (ms: number) => Promise<void>;
  readonly now: () => number;
  /** Ekran kapandıysa yoklama durur. */
  readonly aborted?: () => boolean;
  /** Hata kodu → çeviri anahtarı (varsayılan sipariş belgesi; F5.8 ekstre `statementErrorKey`). */
  readonly errorKey?: (code: string | undefined) => string;
}

function errorCode(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = error.code;
    return typeof code === 'string' ? code : undefined;
  }
  return undefined;
}

/**
 * Web ve mobil "Sənəd" düğmesinin akışı (US-044 AC1, AC6): iste → `ready` ise bağlantı; `pending`
 * ise `DOCUMENT_POLL_INTERVAL_MS` aralıkla `DOCUMENT_POLL_TIMEOUT_MS`'ye kadar yokla; `failed`
 * veya süre dolarsa tek hata mesajı.
 */
export async function runDocumentRequest(
  deps: DocumentRequestDeps,
): Promise<DocumentRequestOutcome> {
  const errorKey = deps.errorKey ?? documentErrorKey;
  const failed = { kind: 'error', messageKey: errorKey(undefined) } as const;
  try {
    const startedAt = deps.now();
    let ref = await deps.request();
    for (;;) {
      if (deps.aborted?.() === true) return { kind: 'aborted' };
      if (ref.status === 'ready' && ref.downloadUrl !== null) {
        return { kind: 'ready', url: ref.downloadUrl };
      }
      if (ref.status === 'failed' || documentPollExpired(startedAt, deps.now())) return failed;
      await deps.sleep(DOCUMENT_POLL_INTERVAL_MS);
      if (deps.aborted?.() === true) return { kind: 'aborted' };
      ref = await deps.poll(ref.id);
    }
  } catch (error) {
    return { kind: 'error', messageKey: errorKey(errorCode(error)) };
  }
}
