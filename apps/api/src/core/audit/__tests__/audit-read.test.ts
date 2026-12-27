// F6.2 audit okuma yardımcıları (birim): opak imleç ve aralık kuralı (audit.max_range_days).
import { describe, expect, it } from 'vitest';
import { DomainError } from '../../errors/domain-error';
import { decodeAuditCursor, encodeAuditCursor, resolveAuditRange } from '../audit-read';

const NOW = new Date('2026-12-27T10:00:00.000Z');
const DAY = 24 * 60 * 60_000;

describe('audit okuma yardımcıları', () => {
  it('F6.2-AC3 imleç gidiş-dönüş; bozuk imleç VALIDATION_FAILED', () => {
    const cursor = { occurredAt: NOW, id: 9_007_199_254_740_993n };
    expect(decodeAuditCursor(encodeAuditCursor(cursor))).toEqual(cursor);
    for (const bad of ['', 'bozuk', Buffer.from('2026-12-27|x').toString('base64url')]) {
      expect(() => decodeAuditCursor(bad)).toThrow(DomainError);
    }
  });

  it('F6.2-AC3 aralık: to yoksa şimdi, from yoksa to − gün; sınır dahil, aşan 422', () => {
    expect(resolveAuditRange({}, NOW, 366)).toEqual({
      from: new Date(NOW.getTime() - 366 * DAY),
      to: NOW,
    });
    const to = '2026-06-01T00:00:00.000Z';
    expect(resolveAuditRange({ to }, NOW, 10).from).toEqual(new Date(Date.parse(to) - 10 * DAY));
    const exact = {
      from: new Date(NOW.getTime() - 366 * DAY).toISOString(),
      to: NOW.toISOString(),
    };
    expect(() => resolveAuditRange(exact, NOW, 366)).not.toThrow();
    const tooLong = { from: new Date(NOW.getTime() - 366 * DAY - 1).toISOString() };
    expect(() => resolveAuditRange(tooLong, NOW, 366)).toThrow(DomainError);
  });
});
