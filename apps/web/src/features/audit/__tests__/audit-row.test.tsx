// F6.2 audit satırı ve fark tablosu (US-057 AC2; F6.2-AC6). Satır açılınca yalnız değişen alanlar,
// `***` olduğu gibi; adsız aktörler M3 etiketleri; çevirisi olmayan işlem ham adıyla.
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { AuditLogEntry } from '../api';
import { AuditDiffTable, AuditRow } from '../audit-log-page';

const messages = {
  audit: {
    impersonated: 'dəstək sessiyası',
    actor: { user: 'İstifadəçi', platform: 'Platforma komandası', system: 'Sistem' },
    action: { role: { updated: 'Rol yeniləndi' } },
    target: { role: 'Rol' },
    filter: { by_actor: 'Bu istifadəçinin qeydləri', by_business: 'Bu şirkətin qeydləri' },
    diff: { none: 'Təfərrüat yoxdur', field: 'Sahə', before: 'Əvvəl', after: 'Sonra' },
  },
};

function html(node: ReactNode): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider
      locale="az"
      messages={messages}
      timeZone="Asia/Baku"
      onError={() => undefined}
    >
      {node}
    </NextIntlClientProvider>,
  );
}

const ENTRY: AuditLogEntry = {
  id: '42',
  occurredAt: '2026-12-27T08:00:00.000Z',
  actor: { type: 'user', userId: '0195a3c0-0000-7000-8000-000000000001', name: 'Aysel' },
  impersonated: false,
  businessId: '0195a3c0-0000-7000-8000-000000000002',
  businessName: null,
  action: 'role.updated',
  targetType: 'role',
  targetId: '0195a3c0-0000-7000-8000-000000000003',
  before: { name: 'Satış', phone_e164: '***', permissions: ['a'] },
  after: { name: 'Satış', phone_e164: '***', permissions: ['a', 'b'] },
  requestId: null,
};

const noop = () => undefined;

describe('F6.2 audit satırı', () => {
  it('F6.2-AC6 satır: zaman, çevrilmiş işlem ve hedef, aktör adı; kapalıyken fark yok', () => {
    const out = html(
      <AuditRow entry={ENTRY} zone="Asia/Baku" expanded={false} onToggle={noop} onActor={noop} />,
    );
    expect(out).toContain('Rol yeniləndi');
    expect(out).toContain('Aysel');
    expect(out).toContain('12:00');
    expect(out).toContain('aria-expanded="false"');
    expect(out).not.toContain('data-testid="audit-diff"');
  });

  it('F6.2-AC6 satır açılınca yalnız değişen alan; maske olduğu gibi, değişmeyen maske gösterilmez', () => {
    const out = html(
      <AuditRow entry={ENTRY} zone="Asia/Baku" expanded onToggle={noop} onActor={noop} />,
    );
    expect(out).toContain('data-testid="audit-diff"');
    expect(out).toContain('permissions');
    expect(out).not.toContain('phone_e164');
    expect(out).not.toContain('>name<');
    expect(html(<AuditDiffTable before={{ contact: '***' }} after={{ contact: 'x' }} />)).toContain(
      '***',
    );
    expect(html(<AuditDiffTable before={null} after={null} />)).toContain('Təfərrüat yoxdur');
  });

  it('F6.2-AC6 M3: platform aktörü "Platforma komandası", sistem "Sistem", adsız kullanıcı "İstifadəçi"; bilinmeyen işlem ham ad', () => {
    const platform = html(
      <AuditRow
        entry={{
          ...ENTRY,
          actor: { type: 'platform', userId: null, name: null },
          before: null,
          after: null,
        }}
        zone="Asia/Baku"
        expanded={false}
        onToggle={noop}
        onActor={noop}
      />,
    );
    expect(platform).toContain('Platforma komandası');
    expect(
      html(
        <AuditRow
          entry={{ ...ENTRY, actor: { type: 'system', userId: null, name: null } }}
          zone="Asia/Baku"
          expanded={false}
          onToggle={noop}
          onActor={noop}
        />,
      ),
    ).toContain('Sistem');
    expect(
      html(
        <AuditRow
          entry={{ ...ENTRY, actor: { type: 'user', userId: 'u', name: null } }}
          zone="Asia/Baku"
          expanded={false}
          onToggle={noop}
          onActor={noop}
        />,
      ),
    ).toContain('İstifadəçi');
    expect(
      html(
        <AuditRow
          entry={{ ...ENTRY, action: 'delivery.carrier_delivered' }}
          zone="Asia/Baku"
          expanded={false}
          onToggle={noop}
          onActor={noop}
        />,
      ),
    ).toContain('delivery.carrier_delivered');
  });
});
