// Hata kodları (coding-guidelines §6). Liste docs/03-architecture/api/openapi.yaml
// `components.schemas.ErrorCode` ile birebir aynıdır, sıra dahil (test: errors.test.ts).
// Yeni kod önce openapi.yaml'a, sonra buraya eklenir.

export const ERROR_CODES = [
  'VALIDATION_FAILED',
  'UNAUTHENTICATED',
  'PERMISSION_DENIED',
  'CAPABILITY_REQUIRED',
  'NOT_FOUND',
  'INVALID_STATE_TRANSITION',
  'IDEMPOTENCY_CONFLICT',
  'RATE_LIMITED',
  'CONFIRMATION_REQUIRED',
  'OTP_RATE_LIMITED',
  'OTP_INVALID',
  'OTP_EXPIRED',
  'OTP_LOCKED',
  'SMS_UNAVAILABLE',
  'SEARCH_UNAVAILABLE',
  'TOTP_REQUIRED',
  'TOTP_INVALID',
  'REFRESH_TOKEN_REUSED',
  'USER_DISABLED',
  'BUSINESS_SUSPENDED',
  'SUBSCRIPTION_READ_ONLY',
  'ENTITLEMENT_LIMIT_REACHED',
  'VOEN_INVALID',
  'VOEN_ALREADY_REGISTERED',
  'VOEN_REQUIRED',
  'SELLER_APPLICATION_ALREADY_PENDING',
  'PHONE_ALREADY_REGISTERED',
  'LAST_ADMIN_PROTECTED',
  'MEMBER_ALREADY_EXISTS',
  'CONNECTION_ALREADY_ACTIVE',
  'CONNECTION_REQUEST_ALREADY_PENDING',
  'CONNECTION_REQUEST_EXPIRED',
  'CONNECTION_BLOCKED',
  'CONNECTION_COOLDOWN_ACTIVE',
  'CONNECTION_DAILY_QUOTA_EXCEEDED',
  'CONNECTION_NOT_ACTIVE',
  'PRICE_NOT_AVAILABLE',
  'QTY_NOT_MULTIPLE',
  'BELOW_MIN_ORDER_QTY',
  'BELOW_MIN_ORDER_AMOUNT',
  'VARIANT_UNAVAILABLE',
  'CURRENCY_MISMATCH',
  'STOCK_INSUFFICIENT',
  'ORDER_QTY_INCREASE_NOT_ALLOWED',
  'ORDER_EMPTY_USE_REJECT',
  'DELIVERY_PHOTO_REQUIRED',
  'DELIVERY_TIMESTAMP_TOO_OLD',
  'FILE_INVALID',
  'IMPORT_TOO_MANY_ROWS',
  'SETTING_OUT_OF_RANGE',
  'SETTING_SCOPE_NOT_ALLOWED',
  'JOB_TITLE_IN_USE',
  'PRICE_LIST_IN_USE',
  'PRICE_LIST_DEFAULT_PROTECTED',
  'STOCK_MODE_MISMATCH',
  // F3.11a (S2 = A): miktarlı stok açılırken sayılmamış varyant var; onayla tekrar gönderilir.
  'STOCK_UNCOUNTED_VARIANTS',
  // F4.1a: sepet onay beklerken düzenlenemez; satır sınırı (`cart.max_items`); pasif şube (V12).
  'CART_NOT_OPEN',
  'CART_ITEM_LIMIT',
  'BRANCH_INACTIVE',
  // F4.3a: boş sepet gönderilemez. (F4.3a'nın geçici `CART_APPROVAL_REQUIRED` kodu F4.2a'da
  // kalktı: onay gereken sepet `202` ile onaya gider.)
  'CART_EMPTY',
  // F4.3a (data-model `branches.address_line`): adresi olmayan şubeden sipariş gönderilemez.
  'BRANCH_ADDRESS_REQUIRED',
  // F4.7 (US-044 AC1): belge yalnız `approved` ve sonraki teslim durumlarında üretilir.
  'ORDER_DOCUMENT_NOT_AVAILABLE',
  // F5.1a (V2, S7 = A): atanan üye toptancının aktif kargocusu değil; dış kargo F5.5'e kadar kapalı.
  'COURIER_NOT_ELIGIBLE',
  'DELIVERY_PROVIDER_NOT_AVAILABLE',
  // F5.2a: teslim ettim / iptal yolları.
  'DELIVERY_TIMESTAMP_IN_FUTURE',
  'DELIVERY_PHOTO_INVALID',
  'CASH_COLLECTION_NOT_AVAILABLE',
  'ORDER_CANCEL_NOT_ALLOWED',
  // F5.6a (S5 = A, ADR-0020): çift + para birimi başına tek açılış; çifte ait bağlantı kaydı yok;
  // kayıt en çok bir kez ters çevrilir.
  'LEDGER_OPENING_EXISTS',
  'LEDGER_PAIR_NOT_FOUND',
  'LEDGER_ALREADY_REVERSED',
  'INTERNAL_ERROR',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

const ERROR_CODE_SET: ReadonlySet<string> = new Set(ERROR_CODES);

export function isErrorCode(value: unknown): value is ErrorCode {
  return typeof value === 'string' && ERROR_CODE_SET.has(value);
}
