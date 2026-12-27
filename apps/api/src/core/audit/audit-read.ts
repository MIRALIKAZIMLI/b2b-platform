// Audit okuma yardımcıları (F6.2, US-057 AC2). Okuma yalnız 0063 SECURITY DEFINER fonksiyonlarıyla:
// `audit_log_page` (kiracı; işletme bağlamdan) ve `audit_log_platform_page` (platform). Burada tablo
// okunmaz; app_user'ın `audit_logs` üzerinde SELECT izni yoktur. Kiracı servisi bu dosyayı, platform
// servisi (`platform-admin`) aynı yardımcıları kendi `withPlatformTx` işlemiyle kullanır.
import type { AuditActorType, AuditLogEntryView, AuditLogPageView } from '@b2b/shared';
import { sql } from 'drizzle-orm';
import type { Tx } from '../db';
import { DomainError } from '../errors/domain-error';
import { maskAuditValue } from './audit-mask';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface AuditCursor {
  readonly occurredAt: Date;
  readonly id: bigint;
}

/** Opak imleç: base64url(`<occurred_at ISO>|<id>`). */
export function encodeAuditCursor(cursor: AuditCursor): string {
  return Buffer.from(`${cursor.occurredAt.toISOString()}|${cursor.id.toString()}`).toString(
    'base64url',
  );
}

export function decodeAuditCursor(value: string): AuditCursor {
  const invalid = new DomainError('VALIDATION_FAILED', { cursor: ['invalid'] });
  const decoded = Buffer.from(value, 'base64url').toString('utf8');
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z)\|(\d{1,19})$/.exec(decoded);
  if (match === null) throw invalid;
  const occurredAt = new Date(match[1] ?? '');
  if (Number.isNaN(occurredAt.getTime())) throw invalid;
  return { occurredAt, id: BigInt(match[2] ?? '0') };
}

export interface AuditRange {
  readonly from: Date;
  readonly to: Date;
}

/**
 * Aralık: `to` yoksa şimdi, `from` yoksa `to − maxDays` gün. `to − from` > `maxDays` gün → 422
 * (`audit.max_range_days`; ayar kural 6). `from > to` Zod şemasında reddedilir.
 */
export function resolveAuditRange(
  input: { readonly from?: string | undefined; readonly to?: string | undefined },
  now: Date,
  maxDays: number,
): AuditRange {
  const to = input.to === undefined ? now : new Date(input.to);
  const from =
    input.from === undefined ? new Date(to.getTime() - maxDays * DAY_MS) : new Date(input.from);
  if (to.getTime() - from.getTime() > maxDays * DAY_MS) {
    throw new DomainError('VALIDATION_FAILED', { reason: 'AUDIT_RANGE_TOO_LONG', maxDays });
  }
  return { from, to };
}

export interface AuditPageFilter {
  readonly actions?: readonly string[] | undefined;
  readonly actorUserId?: string | undefined;
  readonly range: AuditRange;
  readonly cursor?: AuditCursor | undefined;
  readonly limit: number;
}

interface AuditPageRow extends Record<string, unknown> {
  log_id: string;
  log_occurred_at: Date | string;
  log_actor_type: AuditActorType;
  log_actor_user_id: string | null;
  log_actor_name: string | null;
  log_impersonated: boolean;
  log_business_id: string | null;
  log_business_name: string | null;
  log_action: string;
  log_target_type: string;
  log_target_id: string;
  log_before: unknown;
  log_after: unknown;
  log_request_id: string | null;
}

function textArray(values: readonly string[] | undefined) {
  if (values === undefined || values.length === 0) return sql`null::text[]`;
  return sql`array[${sql.join(
    values.map((value) => sql`${value}`),
    sql`, `,
  )}]::text[]`;
}

function commonArgs(filter: AuditPageFilter) {
  return sql`${textArray(filter.actions)}, ${filter.actorUserId ?? null}::uuid,
    ${filter.range.from.toISOString()}::timestamptz, ${filter.range.to.toISOString()}::timestamptz,
    ${filter.cursor?.occurredAt.toISOString() ?? null}::timestamptz,
    ${filter.cursor?.id.toString() ?? null}::bigint, ${filter.limit + 1}::integer`;
}

/** Kiracı sayfası (`withTenantTx` içinde çağrılır; işletme bağlamdan). */
export async function auditTenantPageTx(
  tx: Tx,
  filter: AuditPageFilter,
): Promise<AuditLogPageView> {
  const result = await tx.execute<AuditPageRow>(
    sql`select * from audit_log_page(${commonArgs(filter)})`,
  );
  return toPage(result.rows, filter.limit);
}

/** Platform sayfası (`withPlatformTx` içinde çağrılır; yalnız `platform-admin`). */
export async function auditPlatformPageTx(
  tx: Tx,
  businessId: string | undefined,
  filter: AuditPageFilter,
): Promise<AuditLogPageView> {
  const result = await tx.execute<AuditPageRow>(
    sql`select * from audit_log_platform_page(${businessId ?? null}::uuid, ${commonArgs(filter)})`,
  );
  return toPage(result.rows, filter.limit);
}

function toPage(rows: readonly AuditPageRow[], limit: number): AuditLogPageView {
  const page = rows.slice(0, limit).map(toView);
  const last = rows.length > limit ? rows[limit - 1] : undefined;
  return {
    items: page,
    nextCursor:
      last === undefined
        ? null
        : encodeAuditCursor({
            occurredAt: new Date(last.log_occurred_at),
            id: BigInt(last.log_id),
          }),
  };
}

function toView(row: AuditPageRow): AuditLogEntryView {
  return {
    id: row.log_id,
    occurredAt: new Date(row.log_occurred_at).toISOString(),
    actor: { type: row.log_actor_type, userId: row.log_actor_user_id, name: row.log_actor_name },
    impersonated: row.log_impersonated,
    businessId: row.log_business_id,
    businessName: row.log_business_name,
    action: row.log_action,
    targetType: row.log_target_type,
    targetId: row.log_target_id,
    // İkinci savunma: kayıt yazılırken maskelendi; okurken yeniden maskelenir (F6.2-AC4).
    before: row.log_before === null ? null : maskAuditValue(row.log_before),
    after: row.log_after === null ? null : maskAuditValue(row.log_after),
    requestId: row.log_request_id,
  };
}
