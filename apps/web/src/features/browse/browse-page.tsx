'use client';
// Perakendecinin ürün ekranı (F3.12b; US-032 AC1–AC4; S1 = A, S2 = A; V1, V7). UX kararları:
// - Üstte başlık + şube seçici (yalnız birden çok şube varsa; fiyat ve kapsam şubeye bağlı), altında
//   geniş arama kutusu (300 ms gecikmeli; az/ru/tr, Latin/Kiril aynı sonucu verir, AC3).
// - Geniş ekranda solda süzgeç paneli (toptancı, kategori, marka, fiyat aralığı, stokta olanlar,
//   yeni eklenenler, F3.14 "Favorilərim"); dar ekranda "Süzgəclər (n)" düğmesiyle açılır. "Daha önce
//   aldıklarım" F4.6'da (V1): bu ekranda yok. Kartta kalp düğmesi (iyimser; hata olursa geri döner).
// - Sonraki sayfa yüklenemezse liste kalır, altında yeniden dene kartı çıkar (Müfettiş #98/#99 notu).
// - Sonuçlar kart ızgarası; "Daha çox" yalnız `nextCursor` varsa (kısa sayfa son sayfa değildir;
//   Müfettiş #95 notu). Süzgeç değişirken önceki sonuç soluk kalır (yanıp sönme yok).
// - Boş durumlar ayrı: bağlı toptancı yok, süzgeçle sonuç yok (temizle), aktif şube yok; arama
//   geçici olarak kapalıysa (503) uyarı, liste aramasız çalışmaya devam eder.
// - F4.1b: `cart.edit` izninde kartın altında "Səbətə at" / miktar seçici, başlıkta sepet bağlantısı
//   (satır sayısıyla). Sepet seçili şubeninkidir; hata yalnız ilgili kartta görünür.
import {
  activeBrowseFilterCount,
  type BrowseFilters,
  browsePriceErrors,
  browseQueryParams,
  categoryOptions,
  EMPTY_BROWSE_FILTERS,
  pickLocalizedText,
} from '@b2b/shared';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { type ReactNode, useEffect, useId, useMemo, useState } from 'react';
import { errorCodeOf } from '../../lib/error-code';
import { cartLineCount, cartQtyByPackaging, useCart, useSetCartItem } from '../cart/api';
import { AddToCart } from '../cart/add-to-cart';
import { useBrandOptions, useCategories, useUnits } from '../products/api';
import { LoadFailed } from '../seller-settings/status';
import { useShell } from '../shell/use-shell';
import { Button, Card, Field, PageHeader, SelectInput, TextInput } from '../ui/primitives';
import { type BrowseOptions, useBrowseOptions, useBrowseProducts, useToggleFavorite } from './api';
import { BrowseProductCard } from './product-card';

function useDebounced<T>(value: T, ms: number): T {
  const [current, setCurrent] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => {
      setCurrent(value);
    }, ms);
    return () => {
      clearTimeout(timer);
    };
  }, [value, ms]);
  return current;
}

export function BrowsePage() {
  const t = useTranslations('browse');
  const locale = useLocale();
  const shell = useShell();
  const businessId = shell.activeBusinessId;
  const options = useBrowseOptions(businessId);
  const units = useUnits();
  const [branchId, setBranchId] = useState<string | undefined>();
  const [filters, setFilters] = useState<BrowseFilters>(EMPTY_BROWSE_FILTERS);
  const [brandName, setBrandName] = useState('');
  const [panelOpen, setPanelOpen] = useState(false);
  const debounced = useDebounced(filters, 300);

  const branches = options.data?.branches ?? [];
  const branch =
    branchId !== undefined && branches.some((item) => item.id === branchId)
      ? branchId
      : branches[0]?.id;
  const params = branch === undefined ? undefined : browseQueryParams(branch, debounced);
  const products = useBrowseProducts(businessId, params);
  const favoriteToggle = useToggleFavorite(businessId);
  // F4.1b: "Səbətə at" yalnız `cart.edit` izninde (S7 = A: İşletme Admini her şubede).
  const canEditCart = (shell.me?.activeBusiness?.permissions ?? []).some(
    (permission) => permission.code === 'cart.edit',
  );
  const cart = useCart(canEditCart ? businessId : undefined, branch);
  const setCartItem = useSetCartItem(businessId, branch);
  const [cartError, setCartError] = useState<{ packagingId: string; error: unknown } | null>(null);
  const inCart = cartQtyByPackaging(cart.data);
  const changeCart = (packagingId: string, qty: string) => {
    setCartError(null);
    setCartItem.mutate(
      { packagingId, qty },
      {
        onError: (error) => {
          setCartError({ packagingId, error });
        },
      },
    );
  };

  const unitText = useMemo(() => {
    const map = new Map(
      (units.data ?? []).map((unit) => [
        unit.code,
        pickLocalizedText(unit.abbreviation, locale) ?? unit.code,
      ]),
    );
    return (code: string) => map.get(code) ?? code;
  }, [units.data, locale]);

  const edit = (patch: Partial<BrowseFilters>) => {
    setFilters((current) => ({ ...current, ...patch }));
  };
  const clear = () => {
    setFilters((current) => ({ ...EMPTY_BROWSE_FILTERS, q: current.q }));
    setBrandName('');
  };
  const count = activeBrowseFilterCount(filters);
  const items = products.data?.pages.flatMap((page) => page.items) ?? [];
  const errorCode = errorCodeOf(products.error);
  const searchDown = errorCode === 'SEARCH_UNAVAILABLE';

  const header = (
    <PageHeader
      eyebrow={t('eyebrow')}
      title={t('title')}
      description={t('description')}
      action={
        branches.length > 1 || (canEditCart && branch !== undefined) ? (
          <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-end">
            {branches.length > 1 && (
              <div className="w-full sm:w-64">
                <Field id="browse-branch" label={t('branch')}>
                  <SelectInput
                    id="browse-branch"
                    value={branch ?? ''}
                    onChange={(event) => {
                      setBranchId(event.target.value);
                    }}
                  >
                    {branches.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </SelectInput>
                </Field>
              </div>
            )}
            {canEditCart && branch !== undefined && (
              <CartLink
                href={`/${locale}/buyer/cart?branch=${branch}`}
                count={cartLineCount(cart.data)}
              />
            )}
          </div>
        ) : undefined
      }
    />
  );

  if (options.isError) {
    return (
      <Shell>
        {header}
        <LoadFailed
          onRetry={() => {
            void options.refetch();
          }}
        />
      </Shell>
    );
  }
  if (options.data === undefined) {
    return (
      <Shell>
        {header}
        <SkeletonGrid />
      </Shell>
    );
  }
  if (branch === undefined) {
    return (
      <Shell>
        {header}
        <EmptyState title={t('empty.no_branch')} body={t('empty.no_branch_hint')} />
      </Shell>
    );
  }
  if (options.data.sellers.length === 0) {
    return (
      <Shell>
        {header}
        <EmptyState title={t('empty.no_sellers')} body={t('empty.no_sellers_hint')} />
      </Shell>
    );
  }

  return (
    <Shell>
      {header}
      <div className="space-y-3">
        <label htmlFor="browse-search" className="sr-only">
          {t('search_label')}
        </label>
        <div className="relative">
          <svg
            aria-hidden
            viewBox="0 0 20 20"
            className="pointer-events-none absolute top-1/2 left-4 h-5 w-5 -translate-y-1/2 text-slate-400"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.75}
          >
            <circle cx="9" cy="9" r="6" />
            <path d="m13.5 13.5 3.5 3.5" strokeLinecap="round" />
          </svg>
          <input
            id="browse-search"
            type="search"
            autoComplete="off"
            maxLength={100}
            value={filters.q}
            placeholder={t('search_placeholder')}
            onChange={(event) => {
              edit({ q: event.target.value });
            }}
            className="block w-full rounded-2xl border border-slate-200/80 bg-white py-3.5 pr-4 pl-12 text-base text-slate-900 shadow-sm transition-all duration-200 placeholder:text-slate-400 hover:border-slate-300 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10 focus:outline-none"
          />
        </div>
        {searchDown && (
          <p
            role="alert"
            className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800"
          >
            {t('search_unavailable')}
          </p>
        )}
        <div className="flex items-center justify-between gap-3 lg:hidden">
          <Button
            variant="secondary"
            aria-expanded={panelOpen}
            aria-controls="browse-filters"
            onClick={() => {
              setPanelOpen((open) => !open);
            }}
          >
            {count > 0 ? t('filters_count', { count }) : t('filters')}
          </Button>
          {count > 0 && <ClearButton onClick={clear} />}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[17rem_minmax(0,1fr)] lg:items-start">
        <aside
          id="browse-filters"
          aria-label={t('filters')}
          className={`${panelOpen ? 'block' : 'hidden'} lg:sticky lg:top-6 lg:block`}
        >
          <FilterPanel
            options={options.data}
            filters={filters}
            brandName={brandName}
            count={count}
            onChange={edit}
            onBrand={(id, name) => {
              edit({ brandId: id });
              setBrandName(name);
            }}
            onClear={clear}
          />
        </aside>

        <section aria-label={t('results')} className="min-w-0 space-y-6">
          {products.isError && products.data === undefined ? (
            searchDown ? null : (
              <LoadFailed
                onRetry={() => {
                  void products.refetch();
                }}
              />
            )
          ) : products.data === undefined ? (
            <SkeletonGrid />
          ) : items.length === 0 ? (
            <EmptyState
              title={t(filters.favorites ? 'favorites.empty' : 'empty.no_results')}
              body={t(filters.favorites ? 'favorites.empty_hint' : 'empty.no_results_hint')}
              action={
                count > 0 || filters.q !== '' ? (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setFilters(EMPTY_BROWSE_FILTERS);
                      setBrandName('');
                    }}
                  >
                    {t('clear_all')}
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <ul
              data-testid="browse-results"
              aria-busy={products.isPlaceholderData}
              className={`grid gap-4 transition-opacity duration-200 sm:grid-cols-2 xl:grid-cols-3 ${
                products.isPlaceholderData ? 'opacity-60' : ''
              }`}
            >
              {items.map((item) => (
                <BrowseProductCard
                  key={item.variantId}
                  item={item}
                  unitLabel={unitText(item.salesUnit)}
                  onToggleFavorite={(favorite) => {
                    favoriteToggle.mutate({ productId: item.productId, favorite });
                  }}
                  {...(canEditCart && cart.data !== undefined
                    ? {
                        cartAction: (
                          <AddToCart
                            item={item}
                            unitLabel={unitText(item.salesUnit)}
                            qtyInCart={inCart.get(item.packagingId) ?? null}
                            pending={
                              setCartItem.isPending &&
                              setCartItem.variables.packagingId === item.packagingId
                            }
                            error={
                              cartError?.packagingId === item.packagingId ? cartError.error : null
                            }
                            onChange={(qty) => {
                              changeCart(item.packagingId, qty);
                            }}
                          />
                        ),
                      }
                    : {})}
                />
              ))}
            </ul>
          )}
          {products.isFetchNextPageError && items.length > 0 && (
            <LoadFailed
              onRetry={() => {
                void products.fetchNextPage();
              }}
            />
          )}
          {favoriteToggle.isError && (
            <p role="alert" className="text-center text-sm font-medium text-rose-600">
              {t('favorites.error')}
            </p>
          )}
          {products.hasNextPage && items.length > 0 && !products.isFetchNextPageError && (
            <div className="flex justify-center">
              <Button
                variant="secondary"
                disabled={products.isFetchingNextPage}
                onClick={() => {
                  void products.fetchNextPage();
                }}
              >
                {products.isFetchingNextPage ? t('loading_more') : t('load_more')}
              </Button>
            </div>
          )}
          {products.hasNextPage && items.length === 0 && products.data !== undefined && (
            // Fiyat süzgecinde bir sayfa boş dönüp devamı olabilir (kısa sayfa ≠ son sayfa).
            <div className="flex justify-center">
              <Button
                variant="secondary"
                disabled={products.isFetchingNextPage}
                onClick={() => {
                  void products.fetchNextPage();
                }}
              >
                {t('search_further')}
              </Button>
            </div>
          )}
        </section>
      </div>
    </Shell>
  );
}

/** F4.1b: başlıkta sepete geçiş (satır sayısı rozetli). */
function CartLink({ href, count }: { href: string; count: number }) {
  const t = useTranslations('cart');
  return (
    <Link
      href={href}
      data-testid="browse-cart-link"
      className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200/80 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition-all duration-200 hover:border-slate-300 hover:text-slate-900 hover:shadow-md focus-visible:ring-2 focus-visible:ring-indigo-500/40 focus-visible:outline-none"
    >
      <svg
        viewBox="0 0 20 20"
        aria-hidden
        className="h-4 w-4"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
      >
        <path d="M3 4h2l1.6 8.2a1.5 1.5 0 0 0 1.5 1.3h6.3a1.5 1.5 0 0 0 1.4-1.1L17 7H6" />
        <circle cx="8.5" cy="16.5" r="1" />
        <circle cx="14.5" cy="16.5" r="1" />
      </svg>
      {t('title')}
      {count > 0 && (
        <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-indigo-600 px-1.5 py-0.5 text-[11px] font-semibold text-white tabular-nums">
          {count}
        </span>
      )}
    </Link>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:py-12">{children}</div>;
}

function ClearButton({ onClick }: { onClick: () => void }) {
  const t = useTranslations('browse');
  return (
    <button
      type="button"
      onClick={onClick}
      className="text-sm font-medium text-indigo-600 transition-colors duration-200 hover:text-indigo-800 focus-visible:ring-2 focus-visible:ring-indigo-500/40 focus-visible:outline-none"
    >
      {t('clear')}
    </button>
  );
}

function SkeletonGrid() {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-hidden="true">
      {[0, 1, 2, 3, 4, 5].map((key) => (
        <li key={key} className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white">
          <div className="aspect-[4/3] animate-pulse bg-slate-100" />
          <div className="space-y-2 p-4">
            <div className="h-4 w-3/4 animate-pulse rounded bg-slate-100" />
            <div className="h-3 w-1/2 animate-pulse rounded bg-slate-100" />
            <div className="h-6 w-1/3 animate-pulse rounded bg-slate-100" />
          </div>
        </li>
      ))}
    </ul>
  );
}

function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <Card className="flex flex-col items-center gap-3 px-6 py-14 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-50 to-violet-50 ring-1 ring-indigo-500/10">
        <svg
          aria-hidden
          viewBox="0 0 24 24"
          className="h-6 w-6 text-indigo-500"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.5}
        >
          <path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5v-9Z" />
          <path d="M3 7.5 12 12l9-4.5M12 12v9" />
        </svg>
      </div>
      <p className="text-base font-semibold text-slate-900">{title}</p>
      <p className="max-w-md text-sm text-slate-500">{body}</p>
      {action}
    </Card>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <div
      role="group"
      aria-labelledby={id}
      className="space-y-2.5 border-t border-slate-100 pt-4 first:border-t-0 first:pt-0"
    >
      <h3 id={id} className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
        {title}
      </h3>
      {children}
    </div>
  );
}

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl px-2 py-1.5 text-sm text-slate-700 transition-colors duration-200 hover:bg-slate-50">
      {label}
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(event) => {
          onChange(event.target.checked);
        }}
        className="peer sr-only"
      />
      <span
        aria-hidden
        className="relative h-5 w-9 shrink-0 rounded-full bg-slate-200 transition-colors duration-200 peer-checked:bg-indigo-600 peer-focus-visible:ring-2 peer-focus-visible:ring-indigo-500/40 after:absolute after:top-0.5 after:left-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:shadow-sm after:transition-transform after:duration-200 peer-checked:after:translate-x-4"
      />
    </label>
  );
}

function FilterPanel({
  options,
  filters,
  brandName,
  count,
  onChange,
  onBrand,
  onClear,
}: {
  options: BrowseOptions;
  filters: BrowseFilters;
  brandName: string;
  count: number;
  onChange: (patch: Partial<BrowseFilters>) => void;
  onBrand: (id: string, name: string) => void;
  onClear: () => void;
}) {
  const t = useTranslations('browse');
  const locale = useLocale();
  const categories = useCategories();
  const categoryList = useMemo(
    () => categoryOptions(categories.data ?? [], locale, undefined),
    [categories.data, locale],
  );
  const priceErrors = browsePriceErrors(filters);
  const selectedSellers = new Set(filters.sellerIds);
  const toggleSeller = (id: string) => {
    const next = new Set(selectedSellers);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange({ sellerIds: options.sellers.filter((s) => next.has(s.id)).map((s) => s.id) });
  };

  return (
    <Card className="space-y-4 p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-slate-900">{t('filters')}</h2>
        {count > 0 && <ClearButton onClick={onClear} />}
      </div>

      <Section title={t('filter.sellers')}>
        <ul className="max-h-48 space-y-0.5 overflow-y-auto">
          {options.sellers.map((seller) => (
            <li key={seller.id}>
              <label className="flex cursor-pointer items-center gap-3 rounded-xl px-2 py-1.5 text-sm text-slate-700 transition-colors duration-200 hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={selectedSellers.has(seller.id)}
                  onChange={() => {
                    toggleSeller(seller.id);
                  }}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500/40"
                />
                <span className="truncate">{seller.name}</span>
              </label>
            </li>
          ))}
        </ul>
      </Section>

      <Section title={t('filter.category')}>
        <label htmlFor="browse-category" className="sr-only">
          {t('filter.category')}
        </label>
        <SelectInput
          id="browse-category"
          value={filters.categoryId}
          onChange={(event) => {
            onChange({ categoryId: event.target.value });
          }}
        >
          <option value="">{t('filter.category_all')}</option>
          {categoryList.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </SelectInput>
      </Section>

      <Section title={t('filter.brand')}>
        <BrandFilter
          brandId={filters.brandId}
          brandName={brandName}
          onPick={onBrand}
          onClear={() => {
            onBrand('', '');
          }}
        />
      </Section>

      <Section title={t('filter.price')}>
        <div className="grid grid-cols-2 gap-2">
          <PriceInput
            id="browse-price-min"
            label={t('filter.price_min')}
            value={filters.priceMin}
            invalid={priceErrors.priceMin !== undefined}
            onChange={(value) => {
              onChange({ priceMin: value });
            }}
          />
          <PriceInput
            id="browse-price-max"
            label={t('filter.price_max')}
            value={filters.priceMax}
            invalid={priceErrors.priceMax !== undefined}
            onChange={(value) => {
              onChange({ priceMax: value });
            }}
          />
        </div>
        {(priceErrors.priceMin ?? priceErrors.priceMax) !== undefined && (
          <p role="alert" className="text-xs font-medium text-rose-600">
            {t(`filter.price_error.${priceErrors.priceMax ?? priceErrors.priceMin ?? 'invalid'}`)}
          </p>
        )}
      </Section>

      <Section title={t('filter.more')}>
        <Toggle
          label={t('favorites.filter')}
          checked={filters.favorites}
          onChange={(value) => {
            onChange({ favorites: value });
          }}
        />
        <Toggle
          label={t('filter.in_stock')}
          checked={filters.inStock}
          onChange={(value) => {
            onChange({ inStock: value });
          }}
        />
        <Toggle
          label={t('filter.is_new')}
          checked={filters.isNew}
          onChange={(value) => {
            onChange({ isNew: value });
          }}
        />
      </Section>
    </Card>
  );
}

function PriceInput({
  id,
  label,
  value,
  invalid,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  invalid: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-xs text-slate-500">
        {label}
      </label>
      <TextInput
        id={id}
        inputMode="decimal"
        maxLength={15}
        value={value}
        invalid={invalid}
        aria-invalid={invalid}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
    </div>
  );
}

function BrandFilter({
  brandId,
  brandName,
  onPick,
  onClear,
}: {
  brandId: string;
  brandName: string;
  onPick: (id: string, name: string) => void;
  onClear: () => void;
}) {
  const t = useTranslations('browse');
  const listId = useId();
  const [search, setSearch] = useState('');
  const query = useDebounced(search.trim().slice(0, 80), 250);
  const brands = useBrandOptions(query);
  if (brandId !== '') {
    return (
      <button
        type="button"
        onClick={onClear}
        aria-label={t('filter.brand_remove', { name: brandName })}
        className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700 ring-1 ring-indigo-600/20 transition-colors duration-200 hover:bg-indigo-100"
      >
        {brandName}
        <span aria-hidden>×</span>
      </button>
    );
  }
  return (
    <div className="space-y-2">
      <label htmlFor="browse-brand" className="sr-only">
        {t('filter.brand_search')}
      </label>
      <TextInput
        id="browse-brand"
        type="search"
        autoComplete="off"
        placeholder={t('filter.brand_search')}
        aria-controls={listId}
        value={search}
        onChange={(event) => {
          setSearch(event.target.value);
        }}
      />
      {query !== '' && (
        <ul id={listId} className="max-h-40 space-y-0.5 overflow-y-auto">
          {(brands.data ?? []).slice(0, 8).map((brand) => (
            <li key={brand.id}>
              <button
                type="button"
                onClick={() => {
                  onPick(brand.id, brand.name);
                  setSearch('');
                }}
                className="w-full truncate rounded-xl px-2 py-1.5 text-left text-sm text-slate-700 transition-colors duration-200 hover:bg-slate-50 hover:text-slate-900"
              >
                {brand.name}
              </button>
            </li>
          ))}
          {brands.data?.length === 0 && (
            <li className="px-2 py-1.5 text-xs text-slate-400">{t('filter.brand_none')}</li>
          )}
        </ul>
      )}
    </div>
  );
}
