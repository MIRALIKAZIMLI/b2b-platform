// F5.8 "Ekstre (PDF)" düğmesi (US-052 AC1; Mimar E6): `documents.generate` + `ledger.view` ister;
// aralık yoksa pasif + ipucu. İstek ve yoklama akışı `@b2b/shared` documents.test.ts'te.
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { StatementButton } from '../statement-button';

const messages = {
  ledger: {
    statement: {
      button: 'Ekstre (PDF)',
      needs_range: 'Ekstre üçün tarix aralığı seçin.',
    },
  },
};

function html(codes: string[], range: { from: string; to: string }): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="az" messages={messages} onError={() => undefined}>
      <StatementButton
        businessId="b1"
        counterpartyId="c1"
        permissions={codes.map((code) => ({ code }))}
        range={range}
      />
    </NextIntlClientProvider>,
  );
}

describe('F5.8 ekstre düğmesi', () => {
  const range = { from: '2026-12-01', to: '2026-12-25' };

  it('US-052-AC1 izinle görünür ve etkin; documents.generate ya da ledger.view yoksa basılmaz', () => {
    const ready = html(['ledger.view', 'documents.generate'], range);
    expect(ready).toContain('Ekstre (PDF)');
    expect(ready).toContain('data-testid="ledger-statement"');
    expect(ready).not.toContain('disabled=""');
    expect(html(['ledger.view'], range)).toBe('');
    expect(html(['documents.generate'], range)).toBe('');
  });

  it('US-052-AC1 "Bütün dövr" (aralık yok): pasif + ipucu', () => {
    const output = html(['ledger.view', 'documents.generate'], { from: '', to: '' });
    expect(output).toContain('disabled=""');
    expect(output).toContain('Ekstre üçün tarix aralığı seçin.');
  });
});
