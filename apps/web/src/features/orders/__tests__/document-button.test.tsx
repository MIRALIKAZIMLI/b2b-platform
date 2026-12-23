// F4.7 "Sənəd" düğmesi (US-044 AC1; K1 = A): yalnız `documents.generate` ve onaylı/sonraki durum.
// İstek ve yoklama akışı `@b2b/shared` documents.test.ts'te.
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { orderDocumentVisible } from '@b2b/shared';
import { OrderDocumentButton } from '../document-button';

describe('F4.7 sipariş belgesi düğmesi', () => {
  it('F4.7-AC1 K1 = A: düğme yalnız izin + onaylı/sonraki durumda', () => {
    const perms = (...codes: string[]) => codes.map((code) => ({ code, scope: 'all' }));
    expect(orderDocumentVisible('approved', perms('documents.generate'))).toBe(true);
    expect(orderDocumentVisible('delivered', perms('orders.view', 'documents.generate'))).toBe(
      true,
    );
    expect(orderDocumentVisible('approved', perms('orders.view'))).toBe(false);
    expect(orderDocumentVisible('submitted', perms('documents.generate'))).toBe(false);
    expect(orderDocumentVisible('cancelled', perms('documents.generate'))).toBe(false);
  });

  it('F4.7-AC1 düğme çeviri metniyle basılır', () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider
        locale="az"
        messages={{ orders: { document: { button: 'Sənəd (PDF)' } } }}
        onError={() => undefined}
      >
        <OrderDocumentButton businessId="b1" orderId="o1" />
      </NextIntlClientProvider>,
    );
    expect(html).toContain('Sənəd (PDF)');
    expect(html).toContain('data-testid="order-document"');
  });
});
