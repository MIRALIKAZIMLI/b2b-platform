// F3.12b ürün kartı render testi (Müfettiş #97 N5: arayüz render testi). Sunucu tarafı render ile
// metin ve durum öznitelikleri denetlenir; sayfa akışı E2E-05'te.
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { BrowseProduct } from '../api';
import { BrowseProductCard } from '../product-card';

const messages = {
  browse: {
    price: { none: 'Qiymət yoxdur', vat_included: 'ƏDV daxil', vat_excluded: 'ƏDV xaric' },
    min_order: 'Min. {qty} {unit}',
    stock: { in_stock: 'Stokda var', low: 'Son {qty} {unit}', out_of_stock: 'Stokda yoxdur' },
    favorites: { add: 'Favorilərə əlavə et', remove: 'Favorilərdən çıxar' },
  },
};

function item(overrides: Partial<BrowseProduct> = {}): BrowseProduct {
  return {
    productId: '0195f3b2-0000-7000-8000-000000000001',
    variantId: '0195f3b2-0000-7000-8000-000000000002',
    packagingId: '0195f3b2-0000-7000-8000-000000000003',
    sellerId: '0195f3b2-0000-7000-8000-000000000004',
    sellerName: 'Bakı Topdan',
    name: 'Şampun 400 ml',
    sku: 'SMP-400',
    attributes: { volume_ml: 400, color: 'mavi', light: true },
    brand: 'Təmiz',
    imageUrl: null,
    salesUnit: 'PCE',
    baseQtyPerUnit: '1',
    minOrderQty: '1',
    orderMultiple: '1',
    price: {
      unitPrice: { amount: '20.0000', currency: 'AZN' },
      source: 'customer_price',
      tierDiscountPercent: null,
      branchDiscountPercent: '10',
      finalUnitPrice: { amount: '18.0000', currency: 'AZN' },
      vatIncluded: true,
      vatRate: '18',
    },
    stock: { state: 'low', lowQty: '3' },
    isFavorite: false,
    ...overrides,
  };
}

function render(product: BrowseProduct, onToggleFavorite?: (favorite: boolean) => void): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="az" messages={messages} timeZone="Asia/Baku">
      <BrowseProductCard
        item={product}
        unitLabel="ədəd"
        {...(onToggleFavorite === undefined ? {} : { onToggleFavorite })}
      />
    </NextIntlClientProvider>,
  );
}

describe('F3.12b ürün kartı', () => {
  it('F3.12b-AC1 toptancı, ad, marka ve özellikler, indirimli fiyat (eski fiyat üstü çizili), "Son X" stok', () => {
    const html = render(item());
    expect(html).toContain('Bakı Topdan');
    expect(html).toContain('Şampun 400 ml');
    expect(html).toContain('Təmiz · 400 · mavi');
    expect(html).toMatch(/line-through[^>]*>20[.,]00/);
    expect(html).toContain('18');
    expect(html).toContain('/\u00a0ədəd');
    expect(html).toContain('ƏDV daxil');
    expect(html).toContain('data-state="low"');
    expect(html).toContain('Son 3 ədəd');
    expect(html).not.toContain('Min.');
  });

  it('F3.12b-V7 fiyatsız ürün "Qiymət yoxdur"; stok izlenmiyorsa etiket yok; en az sipariş miktarı', () => {
    const html = render(
      item({
        price: {
          unitPrice: null,
          source: 'none',
          tierDiscountPercent: null,
          branchDiscountPercent: null,
          finalUnitPrice: null,
          vatIncluded: null,
          vatRate: null,
        },
        stock: { state: 'untracked', lowQty: null },
        minOrderQty: '6',
      }),
    );
    expect(html).toContain('Qiymət yoxdur');
    expect(html).not.toContain('line-through');
    expect(html).not.toContain('browse-stock');
    expect(html).toContain('Min. 6 ədəd');
  });

  it('F3.12b-AC1 indirim yoksa tek fiyat; stokta yok etiketi', () => {
    const html = render(
      item({
        price: { ...item().price, finalUnitPrice: { amount: '20.0000', currency: 'AZN' } },
        stock: { state: 'out_of_stock', lowQty: null },
      }),
    );
    expect(html).not.toContain('line-through');
    expect(html).toContain('Stokda yoxdur');
  });

  it('F3.14-UI kalp düğmesi: favori değilse "əlavə et", favoriyse dolu ve "çıxar"; işleyici yoksa gösterilmez', () => {
    const noop = () => undefined;
    const off = render(item(), noop);
    expect(off).toContain('data-testid="browse-favorite"');
    expect(off).toContain('aria-pressed="false"');
    expect(off).toContain('aria-label="Favorilərə əlavə et"');
    const on = render(item({ isFavorite: true }), noop);
    expect(on).toContain('aria-pressed="true"');
    expect(on).toContain('aria-label="Favorilərdən çıxar"');
    expect(on).toContain('fill="currentColor"');
    expect(render(item())).not.toContain('browse-favorite');
  });
});
