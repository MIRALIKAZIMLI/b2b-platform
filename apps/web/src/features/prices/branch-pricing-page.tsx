'use client';
// Bir müşterinin şube fiyatları ve şube indirimleri (F3.8b; US-036 AC1–AC2, D3; kararlar S1–S5 = A).
// UX kararları:
// - Müşteriler listesinde satırdaki "Filiallar" bağlantısından açılır (`pricing.view`). Başlıkta
//   müşteri adı; sağda geri ve "Xüsusi qiymətlər" bağlantıları.
// - Planda `feature.branch_pricing` yoksa üstte amber şerit: var olanlar çalışır, yenisi yazılmaz
//   (S3, S5 = A). Ekleme ve değiştirme düğmeleri gizlenir; "Sil" açık kalır.
// - "Filial qiyməti" anahtarı tek kartta (rol="switch"; `connections.terms.manage`). Kapatınca şube
//   fiyatları silinmez, uygulanmaz (P4). Şube indirimi anahtardan bağımsız (D3, V2) ve bunu söyler.
// - Şubeler üstte hap seçici (R31: yalnız ad ve durum); pasif şube gri rozetli, yazım kapalı.
// - Seçili şube için iki kart: "Filial endirimləri" (hedef, −yüzde, gün aralığı, durum rozeti;
//   yerinde ekle / değiştir / satır içi onaylı sil) ve "Filial qiymətləri" (müşteri fiyatı satırının
//   aynısı; yeni şube fiyatı ürün kartındaki "Müştəri üçün yoxla" bölümünden şube seçilerek yazılır).
// - İndirim formu: Hamısı / Brend / Kateqoriya; yüzde; başlangıç Dərhal / Tarixdən (en erken yarın);
//   son gün isteğe bağlı (boş = müddətsiz). Gün kararını sunucu toptancının saatinde verir (422 alana).
// - Bağlantı yoksa (404) tek kart: bu müşteriyle aktif əlaqə yoxdur.
import {
  addDays,
  type BranchDiscountFieldErrors,
  type BranchDiscountFormField,
  type BranchDiscountTarget,
  BRANCH_DISCOUNT_TARGETS,
  branchDiscountCreateBody,
  branchDiscountFailure,
  branchDiscountLastDay,
  branchDiscountUpdateBody,
  categoryOptions,
  formatDate,
  formatTierDecimal,
  pagedLookup,
  pickLocalizedText,
  priceListFailureKey,
  pricingAccess,
} from '@b2b/shared';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';
import { ApiError } from '../admin-sellers/api';
import { DEFAULT_TIMEZONE } from '../admin-sellers/form';
import { useConnections } from '../customers/api';
import { useBrandOptions, useCategories } from '../products/api';
import { useShell } from '../shell/use-shell';
import { Badge, Button, Card, PageHeader, SelectInput, TextInput } from '../ui/primitives';
import {
  type BranchDiscount,
  type BuyerBranch,
  useBranchDiscountMutations,
  useBranchDiscounts,
  useBranchPricing,
  useBranchPricingSwitch,
  useCustomerPrices,
  usePriceLists,
} from './api';
import { PriceRow } from './customer-prices-page';
import { sellerToday } from './product-prices-card';

const linkClass =
  'inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-all duration-200 focus-visible:ring-2 focus-visible:ring-indigo-500/40 focus-visible:outline-none';
const secondaryLink = `${linkClass} border border-slate-200/80 bg-white text-slate-700 shadow-sm hover:border-slate-300 hover:shadow-md`;
const segmentClass = (active: boolean) =>
  `rounded-lg px-3.5 py-1.5 text-sm font-medium transition-all duration-200 focus-visible:ring-2 focus-visible:ring-indigo-500/40 focus-visible:outline-none ${
    active
      ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200'
      : 'text-slate-500 hover:text-slate-900'
  }`;

function useSellerDays() {
  const locale = useLocale();
  const shell = useShell();
  const zone = shell.me?.activeBusiness?.timezone ?? DEFAULT_TIMEZONE;
  const chain = { user: null, business: zone, country: DEFAULT_TIMEZONE };
  return {
    zone,
    minDay: addDays(sellerToday(zone), 1),
    formatIso: (iso: string) => formatDate(iso, locale, chain),
    /** `YYYY-MM-DD` (toptancının günü) → ekranda tarih; gün ortası UTC ile kayma olmaz. */
    formatDay: (day: string) => formatDate(`${day}T12:00:00.000Z`, locale, chain),
  };
}

export function BranchPricingPage({ buyerId }: { buyerId: string }) {
  const t = useTranslations('branchPricing');
  const tAll = useTranslations();
  const locale = useLocale();
  const shell = useShell();
  const businessId = shell.activeBusinessId;
  const codes = (shell.me?.activeBusiness?.permissions ?? []).map((p) => p.code);
  const access = pricingAccess(codes);
  const summary = useBranchPricing(access.view ? businessId : undefined, buyerId);
  const canViewConnections = codes.includes('connections.view');
  const connections = useConnections(canViewConnections ? businessId : undefined, 'active');
  // Müfettiş #103 M1: bağlantı ilk sayfada (20) değilse bulunana kadar sonraki sayfalar çekilir.
  const lookup = pagedLookup(
    connections.data?.pages.flatMap((page) => page.items),
    (item) => item.buyerId === buyerId,
    { hasNextPage: connections.hasNextPage, isError: connections.isError },
  );
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = connections;
  useEffect(() => {
    if (lookup.state === 'loading' && hasNextPage && !isFetchingNextPage) {
      void fetchNextPage();
    }
  }, [lookup.state, hasNextPage, isFetchingNextPage, fetchNextPage]);
  const connection = lookup.state === 'found' ? lookup.item : undefined;
  // N1: `connections.view` yoksa bağlantı aranamaz; anahtar nedenini söyler.
  const connectionState = canViewConnections ? lookup.state : 'no_permission';
  const lists = usePriceLists(businessId, access.view);
  const currency =
    (lists.data ?? []).find((list) => list.isDefault && list.status === 'active')?.currency ?? '';
  const branches = summary.data?.branches ?? [];
  const [chosen, setChosen] = useState<string>();
  const branch =
    branches.find((item) => item.id === chosen) ??
    branches.find((item) => item.status === 'active') ??
    branches[0];

  const header = (
    <div className="flex flex-wrap gap-3">
      <Link href={`/${locale}/seller/customers`} className={secondaryLink}>
        {t('back')}
      </Link>
      <Link
        href={`/${locale}/seller/customers/${buyerId}/prices`}
        className={secondaryLink}
        data-testid="branch-pricing-customer-prices"
      >
        {t('customer_prices')}
      </Link>
    </div>
  );

  if (shell.me !== undefined && !access.view) {
    return (
      <div className="space-y-8 px-4 py-8 sm:px-6 lg:py-10">
        <PageHeader title={t('title')} action={header} />
        <Card className="max-w-xl p-8">
          <p role="alert" className="text-sm text-slate-600" data-testid="branch-pricing-no-access">
            {t('no_access')}
          </p>
        </Card>
      </div>
    );
  }

  const name = connection?.counterpartyName;
  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-8 sm:px-6 lg:py-10">
      <PageHeader
        {...(name === null || name === undefined ? {} : { eyebrow: name })}
        title={t('title')}
        description={t('description')}
        action={header}
      />
      {summary.isError ? (
        summary.error instanceof ApiError && summary.error.code === 'NOT_FOUND' ? (
          <Card className="max-w-xl p-8">
            <p role="alert" className="text-sm text-slate-600" data-testid="branch-pricing-404">
              {t('not_connected')}
            </p>
          </Card>
        ) : (
          <div
            role="alert"
            className="flex flex-col gap-3 rounded-2xl border border-rose-200 bg-rose-50/70 p-5 text-sm text-rose-700 sm:flex-row sm:items-center sm:justify-between"
          >
            <span>{tAll(priceListFailureKey(summary.error))}</span>
            <Button variant="secondary" onClick={() => void summary.refetch()}>
              {t('retry')}
            </Button>
          </div>
        )
      ) : summary.data === undefined ? (
        <Card className="h-48 animate-pulse bg-slate-100/60">
          <span className="sr-only">{t('loading')}</span>
        </Card>
      ) : (
        <>
          {!summary.data.entitled && (
            <p
              role="status"
              data-testid="branch-pricing-not-entitled"
              className="rounded-2xl border border-amber-200 bg-amber-50/80 px-5 py-4 text-sm text-amber-800"
            >
              {t('not_entitled_banner')}
            </p>
          )}
          <SwitchCard
            enabled={summary.data.branchPricingEnabled}
            entitled={summary.data.entitled}
            connectionId={connection?.id}
            connectionState={connectionState}
            canSwitch={codes.includes('connections.terms.manage')}
          />
          {branches.length === 0 || branch === undefined ? (
            <Card className="flex flex-col items-start gap-2 bg-gradient-to-br from-white to-indigo-50/40 p-8">
              <h2 className="text-base font-semibold text-slate-900">{t('no_branches_title')}</h2>
              <p className="max-w-xl text-sm text-slate-500">{t('no_branches_body')}</p>
            </Card>
          ) : (
            <div className="space-y-6">
              <BranchPicker branches={branches} value={branch.id} onChange={setChosen} />
              {branch.status !== 'active' && (
                <p className="text-sm text-slate-500" data-testid="branch-inactive-note">
                  {t('branch_inactive_note')}
                </p>
              )}
              <DiscountsCard
                key={`d-${branch.id}`}
                buyerId={buyerId}
                branch={branch}
                canWrite={access.manage && summary.data.entitled && branch.status === 'active'}
                canRemove={access.manage}
              />
              <BranchPricesCard
                key={`p-${branch.id}`}
                buyerId={buyerId}
                branchId={branch.id}
                enabled={summary.data.branchPricingEnabled}
                canManage={access.manage}
                currency={currency}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}

function SwitchCard({
  enabled,
  entitled,
  connectionId,
  connectionState,
  canSwitch,
}: {
  enabled: boolean;
  entitled: boolean;
  connectionId: string | undefined;
  connectionState: 'found' | 'loading' | 'missing' | 'no_permission';
  canSwitch: boolean;
}) {
  const t = useTranslations('branchPricing');
  const tAll = useTranslations();
  const shell = useShell();
  const toggle = useBranchPricingSwitch(shell.activeBusinessId);
  const [error, setError] = useState<string>();
  // Hak yoksa yalnız kapatmaya izin (S5 = A); bağlantı kimliği gelmeden düğme kapalı.
  const disabled =
    !canSwitch || connectionId === undefined || toggle.isPending || (!enabled && !entitled);

  function flip() {
    if (connectionId === undefined) return;
    setError(undefined);
    toggle.mutate(
      { connectionId, enabled: !enabled },
      {
        onError: (e) => {
          setError(
            tAll(
              e instanceof ApiError && e.code === 'ENTITLEMENT_LIMIT_REACHED'
                ? 'branchPricing.not_entitled'
                : e instanceof ApiError && e.code === 'NOT_FOUND'
                  ? 'branchPricing.not_connected'
                  : priceListFailureKey(e),
            ),
          );
        },
      },
    );
  }

  return (
    <Card className="p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1.5">
          <h2 id="branch-pricing-switch-label" className="text-base font-semibold text-slate-900">
            {t('switch.title')}
          </h2>
          <p className="max-w-xl text-sm text-slate-500">
            {enabled ? t('switch.on_hint') : t('switch.off_hint')}
          </p>
          <p className="max-w-xl text-xs text-slate-400">{t('switch.discount_independent')}</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-labelledby="branch-pricing-switch-label"
          data-testid="branch-pricing-switch"
          disabled={disabled}
          onClick={flip}
          className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-all duration-200 focus-visible:ring-2 focus-visible:ring-indigo-500/40 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 ${
            enabled
              ? 'bg-gradient-to-br from-indigo-500 to-violet-600 shadow-md shadow-indigo-500/20'
              : 'bg-slate-200 hover:bg-slate-300'
          }`}
        >
          <span
            className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200 ${
              enabled ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </button>
      </div>
      {!canSwitch ? (
        <p className="mt-3 text-xs text-slate-400">{t('switch.no_permission')}</p>
      ) : connectionState === 'loading' ? (
        <p className="mt-3 text-xs text-slate-400" data-testid="branch-pricing-switch-loading">
          {t('loading')}
        </p>
      ) : connectionState !== 'found' ? (
        <p className="mt-3 text-xs text-slate-500" data-testid="branch-pricing-switch-unavailable">
          {connectionState === 'no_permission'
            ? t('switch.no_connections_view')
            : t('switch.connection_unavailable')}
        </p>
      ) : null}
      {error !== undefined && (
        <p role="alert" className="mt-3 text-sm text-rose-700">
          {error}
        </p>
      )}
    </Card>
  );
}

function BranchPicker({
  branches,
  value,
  onChange,
}: {
  branches: readonly BuyerBranch[];
  value: string;
  onChange: (id: string) => void;
}) {
  const t = useTranslations('branchPricing');
  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
        {t('branches')}
      </p>
      <div className="flex flex-wrap gap-2" role="group" aria-label={t('branches')}>
        {branches.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={item.id === value}
            data-testid="branch-pill"
            onClick={() => {
              onChange(item.id);
            }}
            className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-medium transition-all duration-200 focus-visible:ring-2 focus-visible:ring-indigo-500/40 focus-visible:outline-none ${
              item.id === value
                ? 'border-indigo-200 bg-indigo-50 text-indigo-700 shadow-sm'
                : 'border-slate-200/80 bg-white text-slate-600 hover:border-slate-300 hover:shadow-sm'
            }`}
          >
            <span className="max-w-48 truncate">{item.name}</span>
            {item.status !== 'active' && <Badge tone="slate">{t('branch_inactive')}</Badge>}
          </button>
        ))}
      </div>
    </div>
  );
}

function DiscountsCard({
  buyerId,
  branch,
  canWrite,
  canRemove,
}: {
  buyerId: string;
  branch: BuyerBranch;
  canWrite: boolean;
  canRemove: boolean;
}) {
  const t = useTranslations('branchPricing');
  const tAll = useTranslations();
  const shell = useShell();
  const discounts = useBranchDiscounts(shell.activeBusinessId, buyerId, branch.id);
  const [adding, setAdding] = useState(false);
  const items = discounts.data ?? [];

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-slate-100 px-6 py-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-slate-900">{t('discount.title')}</h2>
          <p className="max-w-xl text-sm text-slate-500">{t('discount.hint')}</p>
        </div>
        {canWrite && !adding && (
          <Button
            onClick={() => {
              setAdding(true);
            }}
            data-testid="branch-discount-add"
          >
            {t('discount.add')}
          </Button>
        )}
      </div>
      {adding && (
        <DiscountForm
          buyerId={buyerId}
          branchId={branch.id}
          onDone={() => {
            setAdding(false);
          }}
        />
      )}
      {discounts.isError ? (
        <div role="alert" className="flex items-center justify-between gap-3 px-6 py-5 text-sm">
          <span className="text-rose-700">{tAll(priceListFailureKey(discounts.error))}</span>
          <Button variant="secondary" onClick={() => void discounts.refetch()}>
            {t('retry')}
          </Button>
        </div>
      ) : discounts.data === undefined ? (
        <div className="h-24 animate-pulse bg-slate-50">
          <span className="sr-only">{t('loading')}</span>
        </div>
      ) : items.length === 0 ? (
        <p className="px-6 py-6 text-sm text-slate-500" data-testid="branch-discounts-empty">
          {t('discount.empty')}
        </p>
      ) : (
        <ul className="divide-y divide-slate-100" data-testid="branch-discounts">
          {items.map((item) => (
            <DiscountRow key={item.id} item={item} canWrite={canWrite} canRemove={canRemove} />
          ))}
        </ul>
      )}
    </Card>
  );
}

function StateBadge({ state }: { state: BranchDiscount['state'] }) {
  const t = useTranslations('branchPricing');
  if (state === 'active') return <Badge tone="emerald">{t('discount.state.active')}</Badge>;
  if (state === 'expired') return <Badge tone="slate">{t('discount.state.expired')}</Badge>;
  return (
    <span className="inline-flex items-center rounded-full bg-violet-50 px-2.5 py-0.5 text-xs font-medium text-violet-700 ring-1 ring-violet-600/20 ring-inset">
      {t('discount.state.scheduled')}
    </span>
  );
}

function DiscountRow({
  item,
  canWrite,
  canRemove,
}: {
  item: BranchDiscount;
  canWrite: boolean;
  canRemove: boolean;
}) {
  const t = useTranslations('branchPricing');
  const tAll = useTranslations();
  const locale = useLocale();
  const shell = useShell();
  const days = useSellerDays();
  const { update, remove } = useBranchDiscountMutations(shell.activeBusinessId);
  const lastDay = item.validTo === null ? '' : branchDiscountLastDay(item.validTo, days.zone);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [percent, setPercent] = useState('');
  const [endDay, setEndDay] = useState('');
  const [fields, setFields] = useState<BranchDiscountFieldErrors>({});
  const [error, setError] = useState<string>();
  const inputId = `branch-discount-${item.id}`;

  const target =
    item.target === 'all'
      ? t('discount.target_all')
      : item.target === 'brand'
        ? t('discount.target_brand_named', { name: item.brandName ?? '' })
        : t('discount.target_category_named', {
            name: pickLocalizedText(item.categoryName ?? {}, locale) ?? '',
          });
  const from = days.formatIso(item.validFrom);
  const period =
    item.validTo === null
      ? t('discount.period_open', { from })
      : t('discount.period', { from, to: days.formatDay(lastDay) });

  function startEdit() {
    setPercent(formatTierDecimal(item.percent));
    setEndDay(lastDay);
    setFields({});
    setError(undefined);
    setEditing(true);
  }

  function save() {
    setError(undefined);
    const result = branchDiscountUpdateBody({ percent, endDay });
    if (!result.ok) {
      setFields(Object.fromEntries(result.invalid.map((field) => [field, 'invalid'])));
      return;
    }
    update.mutate(
      { id: item.id, body: result.body },
      {
        onSuccess: () => {
          setEditing(false);
        },
        onError: (e) => {
          const failure = branchDiscountFailure(e instanceof ApiError ? e : undefined);
          setFields(failure.fields);
          if (failure.messageKey !== undefined) setError(tAll(failure.messageKey));
        },
      },
    );
  }

  function confirmRemove() {
    setError(undefined);
    remove.mutate(item.id, {
      onError: (e) => {
        setConfirming(false);
        const failure = branchDiscountFailure(e instanceof ApiError ? e : undefined);
        setError(tAll(failure.messageKey ?? 'errors.VALIDATION_FAILED'));
      },
    });
  }

  return (
    <li
      data-testid="branch-discount-row"
      data-target={item.target}
      className="space-y-4 px-6 py-5 transition-colors duration-200 hover:bg-slate-50/70"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-4">
          <span
            data-testid="branch-discount-percent"
            className="shrink-0 rounded-xl bg-emerald-50 px-3 py-1.5 text-base font-semibold text-emerald-700 tabular-nums ring-1 ring-emerald-600/15"
          >
            −{formatTierDecimal(item.percent)}%
          </span>
          <div className="min-w-0 space-y-1">
            <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-slate-900">
              <span className="truncate">{target}</span>
              <StateBadge state={item.state} />
            </p>
            <p className="text-xs text-slate-500 tabular-nums">{period}</p>
          </div>
        </div>
        {!editing && (canWrite || canRemove) && (
          <div className="flex shrink-0 flex-wrap gap-2">
            {confirming ? (
              <>
                <span className="self-center text-sm text-slate-600">
                  {t('discount.remove_confirm')}
                </span>
                <Button
                  variant="danger"
                  disabled={remove.isPending}
                  onClick={confirmRemove}
                  data-testid="branch-discount-remove-confirm"
                >
                  {remove.isPending ? t('removing') : t('remove_yes')}
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setConfirming(false);
                  }}
                >
                  {t('cancel')}
                </Button>
              </>
            ) : (
              <>
                {canWrite && item.state !== 'expired' && (
                  <Button variant="secondary" onClick={startEdit}>
                    {t('edit')}
                  </Button>
                )}
                {canRemove && (
                  <Button
                    variant="quiet-danger"
                    onClick={() => {
                      setConfirming(true);
                      setError(undefined);
                    }}
                  >
                    {t('remove')}
                  </Button>
                )}
              </>
            )}
          </div>
        )}
      </div>
      {editing && (
        <div className="flex flex-col gap-4 rounded-2xl bg-slate-50/80 p-4 sm:flex-row sm:items-end">
          <PercentInput
            id={`${inputId}-percent`}
            value={percent}
            error={fields.percent}
            onChange={(value) => {
              setPercent(value);
              setFields((prev) => ({ ...prev, percent: undefined }));
            }}
          />
          <EndDayInput
            id={`${inputId}-end`}
            value={endDay}
            min={days.minDay}
            error={fields.validTo}
            onChange={(value) => {
              setEndDay(value);
              setFields((prev) => ({ ...prev, validTo: undefined }));
            }}
          />
          <div className="flex gap-2 sm:ml-auto">
            <Button
              variant="secondary"
              onClick={() => {
                setEditing(false);
              }}
            >
              {t('cancel')}
            </Button>
            <Button disabled={update.isPending} onClick={save} data-testid="branch-discount-save">
              {update.isPending ? t('saving') : t('save')}
            </Button>
          </div>
        </div>
      )}
      {error !== undefined && (
        <p role="alert" className="text-sm text-rose-700">
          {error}
        </p>
      )}
    </li>
  );
}

const FIELD_KEYS: Record<BranchDiscountFormField, string> = {
  brandId: 'brand',
  categoryId: 'category',
  percent: 'percent',
  validFrom: 'valid_from',
  validTo: 'valid_to',
};

/** Alan hatası → `branchPricing.field.*` anahtarı (sunucu nedeni veya istemci `invalid`). */
function fieldMessageKey(field: BranchDiscountFormField, reason: string): string {
  if (field === 'validFrom' && reason === 'must_be_future_day') return 'field.valid_from_future';
  if (field === 'validTo' && reason === 'before_valid_from') return 'field.valid_to_before';
  if (reason === 'not_found') return `field.${FIELD_KEYS[field]}_not_found`;
  return `field.${FIELD_KEYS[field]}_invalid`;
}

function PercentInput({
  id,
  value,
  error,
  onChange,
}: {
  id: string;
  value: string;
  error: string | undefined;
  onChange: (value: string) => void;
}) {
  const t = useTranslations('branchPricing');
  return (
    <div className="space-y-1 sm:w-32">
      <label htmlFor={id} className="text-xs font-medium text-slate-600">
        {t('discount.percent')}
      </label>
      <div className="relative">
        <TextInput
          id={id}
          inputMode="decimal"
          autoComplete="off"
          value={value}
          invalid={error !== undefined}
          aria-invalid={error !== undefined}
          onChange={(event) => {
            onChange(event.target.value);
          }}
        />
        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-slate-400">
          %
        </span>
      </div>
      {error !== undefined && (
        <p role="alert" className="text-xs font-medium text-rose-600">
          {t(fieldMessageKey('percent', error))}
        </p>
      )}
    </div>
  );
}

function EndDayInput({
  id,
  value,
  min,
  error,
  onChange,
}: {
  id: string;
  value: string;
  min: string;
  error: string | undefined;
  onChange: (value: string) => void;
}) {
  const t = useTranslations('branchPricing');
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="text-xs font-medium text-slate-600">
        {t('discount.end_day')}
      </label>
      <TextInput
        id={id}
        type="date"
        min={min}
        value={value}
        invalid={error !== undefined}
        aria-invalid={error !== undefined}
        aria-describedby={`${id}-hint`}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
      <p
        id={`${id}-hint`}
        role={error === undefined ? undefined : 'alert'}
        className={
          error === undefined ? 'text-xs text-slate-400' : 'text-xs font-medium text-rose-600'
        }
      >
        {error === undefined ? t('discount.end_day_hint') : t(fieldMessageKey('validTo', error))}
      </p>
    </div>
  );
}

function DiscountForm({
  buyerId,
  branchId,
  onDone,
}: {
  buyerId: string;
  branchId: string;
  onDone: () => void;
}) {
  const t = useTranslations('branchPricing');
  const tAll = useTranslations();
  const locale = useLocale();
  const shell = useShell();
  const days = useSellerDays();
  const { create } = useBranchDiscountMutations(shell.activeBusinessId);
  const categories = useCategories();
  const categoryChoices = useMemo(
    () => categoryOptions(categories.data ?? [], locale, undefined),
    [categories.data, locale],
  );
  const [target, setTarget] = useState<BranchDiscountTarget>('all');
  const [brandSearch, setBrandSearch] = useState('');
  const [brandQuery, setBrandQuery] = useState('');
  const brands = useBrandOptions(brandQuery);
  const [brandId, setBrandId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [percent, setPercent] = useState('');
  const [scheduled, setScheduled] = useState(false);
  const [startDay, setStartDay] = useState('');
  const [endDay, setEndDay] = useState('');
  const [fields, setFields] = useState<BranchDiscountFieldErrors>({});
  const [error, setError] = useState<string>();

  useEffect(() => {
    const timer = setTimeout(() => {
      setBrandQuery(brandSearch.trim());
    }, 250);
    return () => {
      clearTimeout(timer);
    };
  }, [brandSearch]);

  const clear = (field: BranchDiscountFormField) => {
    setFields((prev) => ({ ...prev, [field]: undefined }));
  };

  function submit() {
    if (create.isPending) return;
    setError(undefined);
    const result = branchDiscountCreateBody(buyerId, branchId, {
      target,
      brandId,
      categoryId,
      percent,
      startDay: scheduled ? startDay : '',
      endDay,
    });
    if (!result.ok) {
      setFields(Object.fromEntries(result.invalid.map((field) => [field, 'invalid'])));
      return;
    }
    create.mutate(result.body, {
      onSuccess: onDone,
      onError: (e) => {
        const failure = branchDiscountFailure(e instanceof ApiError ? e : undefined);
        setFields(failure.fields);
        if (failure.messageKey !== undefined) setError(tAll(failure.messageKey));
      },
    });
  }

  const brandOptions = brands.data ?? [];
  return (
    <div
      className="space-y-5 border-b border-slate-100 bg-gradient-to-br from-slate-50/80 to-indigo-50/30 px-6 py-5"
      data-testid="branch-discount-form"
    >
      <fieldset className="space-y-2">
        <legend className="text-xs font-medium text-slate-600">{t('discount.target')}</legend>
        <div className="inline-flex flex-wrap rounded-xl bg-white p-1 shadow-sm ring-1 ring-slate-200/80">
          {BRANCH_DISCOUNT_TARGETS.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={target === value}
              onClick={() => {
                setTarget(value);
                clear('brandId');
                clear('categoryId');
              }}
              className={segmentClass(target === value)}
            >
              {t(`discount.target_${value}`)}
            </button>
          ))}
        </div>
      </fieldset>

      {target === 'brand' && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <label
              htmlFor="branch-discount-brand-search"
              className="text-xs font-medium text-slate-600"
            >
              {t('discount.brand_search')}
            </label>
            <TextInput
              id="branch-discount-brand-search"
              autoComplete="off"
              value={brandSearch}
              placeholder={t('discount.brand_search_placeholder')}
              onChange={(event) => {
                setBrandSearch(event.target.value);
              }}
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="branch-discount-brand" className="text-xs font-medium text-slate-600">
              {t('discount.brand')}
            </label>
            <SelectInput
              id="branch-discount-brand"
              value={brandId}
              invalid={fields.brandId !== undefined}
              aria-invalid={fields.brandId !== undefined}
              onChange={(event) => {
                setBrandId(event.target.value);
                clear('brandId');
              }}
            >
              <option value="">{t('discount.brand_choose')}</option>
              {brandOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </SelectInput>
            {fields.brandId !== undefined && (
              <p role="alert" className="text-xs font-medium text-rose-600">
                {t(fieldMessageKey('brandId', fields.brandId))}
              </p>
            )}
          </div>
        </div>
      )}

      {target === 'category' && (
        <div className="space-y-1 sm:max-w-md">
          <label htmlFor="branch-discount-category" className="text-xs font-medium text-slate-600">
            {t('discount.category')}
          </label>
          <SelectInput
            id="branch-discount-category"
            value={categoryId}
            invalid={fields.categoryId !== undefined}
            aria-invalid={fields.categoryId !== undefined}
            onChange={(event) => {
              setCategoryId(event.target.value);
              clear('categoryId');
            }}
          >
            <option value="">{t('discount.category_choose')}</option>
            {categoryChoices.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </SelectInput>
          <p
            role={fields.categoryId === undefined ? undefined : 'alert'}
            className={
              fields.categoryId === undefined
                ? 'text-xs text-slate-400'
                : 'text-xs font-medium text-rose-600'
            }
          >
            {fields.categoryId === undefined
              ? t('discount.category_hint')
              : t(fieldMessageKey('categoryId', fields.categoryId))}
          </p>
        </div>
      )}

      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <PercentInput
          id="branch-discount-percent"
          value={percent}
          error={fields.percent}
          onChange={(value) => {
            setPercent(value);
            clear('percent');
          }}
        />
        <fieldset className="space-y-1">
          <legend className="text-xs font-medium text-slate-600">{t('discount.starts')}</legend>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="inline-flex rounded-xl bg-white p-1 shadow-sm ring-1 ring-slate-200/80">
              {([false, true] as const).map((value) => (
                <button
                  key={String(value)}
                  type="button"
                  aria-pressed={scheduled === value}
                  onClick={() => {
                    setScheduled(value);
                    clear('validFrom');
                    if (value && startDay === '') setStartDay(days.minDay);
                  }}
                  className={segmentClass(scheduled === value)}
                >
                  {value ? t('discount.mode_scheduled') : t('discount.mode_now')}
                </button>
              ))}
            </div>
            {scheduled && (
              <div>
                <label htmlFor="branch-discount-start" className="sr-only">
                  {t('discount.start_day')}
                </label>
                <TextInput
                  id="branch-discount-start"
                  type="date"
                  min={days.minDay}
                  value={startDay}
                  invalid={fields.validFrom !== undefined}
                  onChange={(event) => {
                    setStartDay(event.target.value);
                    clear('validFrom');
                  }}
                />
              </div>
            )}
          </div>
          {fields.validFrom !== undefined && (
            <p role="alert" className="text-xs font-medium text-rose-600">
              {t(fieldMessageKey('validFrom', fields.validFrom))}
            </p>
          )}
        </fieldset>
        <EndDayInput
          id="branch-discount-end"
          value={endDay}
          min={scheduled && startDay !== '' ? startDay : sellerToday(days.zone)}
          error={fields.validTo}
          onChange={(value) => {
            setEndDay(value);
            clear('validTo');
          }}
        />
      </div>

      {error !== undefined && (
        <p
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
        >
          {error}
        </p>
      )}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onDone}>
          {t('cancel')}
        </Button>
        <Button disabled={create.isPending} onClick={submit} data-testid="branch-discount-create">
          {create.isPending ? t('saving') : t('discount.create')}
        </Button>
      </div>
    </div>
  );
}

function BranchPricesCard({
  buyerId,
  branchId,
  enabled,
  canManage,
  currency,
}: {
  buyerId: string;
  branchId: string;
  enabled: boolean;
  canManage: boolean;
  currency: string;
}) {
  const t = useTranslations('branchPricing');
  const tAll = useTranslations();
  const locale = useLocale();
  const shell = useShell();
  const businessId = shell.activeBusinessId;
  const prices = useCustomerPrices(businessId, buyerId, branchId);
  const items = prices.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <Card className="overflow-hidden">
      <div className="space-y-1 border-b border-slate-100 px-6 py-5">
        <h2 className="text-base font-semibold text-slate-900">{t('prices.title')}</h2>
        <p className="max-w-xl text-sm text-slate-500">{t('prices.hint')}</p>
      </div>
      {!enabled && (
        <p
          role="status"
          data-testid="branch-prices-disabled"
          className="border-b border-amber-100 bg-amber-50/70 px-6 py-3 text-sm text-amber-800"
        >
          {t('prices.disabled_note')}
        </p>
      )}
      {prices.isError ? (
        <div role="alert" className="flex items-center justify-between gap-3 px-6 py-5 text-sm">
          <span className="text-rose-700">{tAll(priceListFailureKey(prices.error))}</span>
          <Button variant="secondary" onClick={() => void prices.refetch()}>
            {t('retry')}
          </Button>
        </div>
      ) : prices.data === undefined ? (
        <div className="h-24 animate-pulse bg-slate-50">
          <span className="sr-only">{t('loading')}</span>
        </div>
      ) : items.length === 0 ? (
        <div className="space-y-3 px-6 py-6" data-testid="branch-prices-empty">
          <p className="text-sm text-slate-500">{t('prices.empty')}</p>
          <Link href={`/${locale}/seller/products`} className={secondaryLink}>
            {t('prices.go_products')}
          </Link>
        </div>
      ) : (
        <>
          <ul className="divide-y divide-slate-100" data-testid="branch-prices">
            {items.map((item) => (
              <PriceRow
                key={item.packagingId}
                item={item}
                buyerId={buyerId}
                businessId={businessId}
                currency={currency}
                canManage={canManage}
                branchId={branchId}
              />
            ))}
          </ul>
          {prices.hasNextPage && (
            <div className="flex justify-center px-6 py-4">
              <Button
                variant="secondary"
                disabled={prices.isFetchingNextPage}
                onClick={() => void prices.fetchNextPage()}
              >
                {prices.isFetchingNextPage ? t('loading') : t('more')}
              </Button>
            </div>
          )}
        </>
      )}
    </Card>
  );
}
