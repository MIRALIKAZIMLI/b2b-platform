'use client';
// Perakendecinin şube sepeti (F4.1b; US-040 AC1–AC4; S1 = B, S2 = A, S4 = A, S5 = A, S7 = A).
// UX kararları:
// - Üstte başlık + şube seçici (yalnız birden çok şube varsa; adres `?branch=`, ürün ekranındaki
//   bağlantı aynı şubeyi açar) ve "Məhsullara qayıt".
// - Geniş ekranda solda toptancı grupları (her toptancı ayrı sipariş olur, ADR-0015), sağda yapışkan
//   özet: toptancı başına ödenecek toplam ve uyarı sayısı. Toplamlar sunucudan (istemci hesaplamaz).
// - Satır miktarı "−/+" veya elle; istek sürerken yalnız o satır kilitli; hata o satırın altında.
// - Onay bekleyen sepet (F4.2) salt okunur: bilgi şeridi, düğmeler yok. Gönderim düğmesi F4.2b'de.
// - Boş sepet: ürünlere giden düğmeli boş durum.
import { pickLocalizedText } from '@b2b/shared';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { type ReactNode, useMemo, useState } from 'react';
import { useBrowseOptions } from '../browse/api';
import { useUnits } from '../products/api';
import { LoadFailed } from '../seller-settings/status';
import { useShell } from '../shell/use-shell';
import { Card, Field, PageHeader, SelectInput } from '../ui/primitives';
import { cartLineCount, useCart, useSetCartItem } from './api';
import { CartGroupCard, type CartLineActions } from './cart-group';
import { CartSummary } from './cart-summary';

export function CartPage() {
  const t = useTranslations('cart');
  const locale = useLocale();
  const shell = useShell();
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const businessId = shell.activeBusinessId;
  const options = useBrowseOptions(businessId);
  const units = useUnits();

  const branches = options.data?.branches ?? [];
  const requested = search.get('branch');
  const branch =
    requested !== null && branches.some((item) => item.id === requested)
      ? requested
      : branches[0]?.id;
  const cart = useCart(businessId, branch);
  const setItem = useSetCartItem(businessId, branch);
  const [lineError, setLineError] = useState<CartLineActions['lineError']>(null);

  const unitText = useMemo(() => {
    const map = new Map(
      (units.data ?? []).map((unit) => [
        unit.code,
        pickLocalizedText(unit.abbreviation, locale) ?? unit.code,
      ]),
    );
    return (code: string) => map.get(code) ?? code;
  }, [units.data, locale]);

  const productsHref = `/${locale}/buyer/products`;
  const header = (
    <PageHeader
      eyebrow={t('eyebrow')}
      title={t('title')}
      description={t('description')}
      action={
        <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-end">
          {branches.length > 1 && (
            <div className="w-full sm:w-64">
              <Field id="cart-branch" label={t('branch')}>
                <SelectInput
                  id="cart-branch"
                  value={branch ?? ''}
                  onChange={(event) => {
                    setLineError(null);
                    router.replace(`${pathname}?branch=${event.target.value}`);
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
          <Link
            href={productsHref}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200/80 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition-all duration-200 hover:border-slate-300 hover:text-slate-900 hover:shadow-md focus-visible:ring-2 focus-visible:ring-indigo-500/40 focus-visible:outline-none"
          >
            {t('back_to_products')}
          </Link>
        </div>
      }
    />
  );

  const failed = options.isError || cart.isError;
  if (failed) {
    return (
      <Shell>
        {header}
        <LoadFailed
          onRetry={() => {
            void options.refetch();
            void cart.refetch();
          }}
        />
      </Shell>
    );
  }
  if (options.data !== undefined && branch === undefined) {
    return (
      <Shell>
        {header}
        <EmptyState title={t('empty.no_branch')} body={t('empty.no_branch_hint')} />
      </Shell>
    );
  }
  if (cart.data === undefined) {
    return (
      <Shell>
        {header}
        <Skeleton />
      </Shell>
    );
  }
  if (cart.data.groups.length === 0) {
    return (
      <Shell>
        {header}
        <EmptyState
          title={t('empty.title')}
          body={t('empty.body')}
          action={
            <Link
              href={productsHref}
              className="inline-flex items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-indigo-500/20 transition-all duration-200 hover:shadow-lg hover:shadow-indigo-500/30"
            >
              {t('empty.action')}
            </Link>
          }
        />
      </Shell>
    );
  }

  const editable = cart.data.status === 'open';
  const actions: CartLineActions = {
    editable,
    pendingPackagingId: setItem.isPending ? setItem.variables.packagingId : null,
    lineError,
    onChange: (packagingId, qty) => {
      setLineError(null);
      setItem.mutate(
        { packagingId, qty },
        {
          onError: (error) => {
            setLineError({ packagingId, error });
          },
        },
      );
    },
  };

  return (
    <Shell>
      {header}
      {!editable && (
        <p
          role="status"
          data-testid="cart-pending-approval"
          className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-800"
        >
          {t('pending_approval')}
        </p>
      )}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="min-w-0 space-y-5">
          {cart.data.groups.map((group) => (
            <CartGroupCard
              key={group.sellerId}
              group={group}
              unitText={unitText}
              actions={actions}
            />
          ))}
        </div>
        <aside className="lg:sticky lg:top-6">
          <CartSummary cart={cart.data} lineCount={cartLineCount(cart.data)} />
        </aside>
      </div>
    </Shell>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:py-12">{children}</div>;
}

function Skeleton() {
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]" aria-hidden="true">
      <div className="space-y-5">
        {[0, 1].map((key) => (
          <div
            key={key}
            className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white"
          >
            <div className="h-12 animate-pulse bg-slate-50" />
            {[0, 1, 2].map((row) => (
              <div
                key={row}
                className="flex items-center gap-4 border-t border-slate-100 px-5 py-4"
              >
                <div className="h-4 flex-1 animate-pulse rounded bg-slate-100" />
                <div className="h-9 w-32 animate-pulse rounded-xl bg-slate-100" />
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className="h-48 animate-pulse rounded-2xl border border-slate-200/80 bg-white" />
    </div>
  );
}

function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <Card className="flex flex-col items-center gap-3 px-6 py-14 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-50 to-violet-50 ring-1 ring-indigo-500/10">
        <svg
          aria-hidden
          viewBox="0 0 20 20"
          className="h-6 w-6 text-indigo-500"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.5}
        >
          <path d="M3 4h2l1.6 8.2a1.5 1.5 0 0 0 1.5 1.3h6.3a1.5 1.5 0 0 0 1.4-1.1L17 7H6" />
          <circle cx="8.5" cy="16.5" r="1" />
          <circle cx="14.5" cy="16.5" r="1" />
        </svg>
      </div>
      <p className="text-base font-semibold text-slate-900">{title}</p>
      <p className="max-w-md text-sm text-slate-500">{body}</p>
      {action}
    </Card>
  );
}
