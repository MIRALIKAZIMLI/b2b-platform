'use client';
// Audit log ekranı (F6.2; US-057 AC2). Toptancı `/seller/audit`, perakendeci `/buyer/audit`
// (yalnız kendi işletmesi, `audit.view`) ve platform `/admin/audit` (tüm işletmeler). UX kararları:
// - Liste zaman sırasıyla (yeniden eskiye); satırda zaman, aktör, işlem, hedef. Satıra tıklayınca
//   yalnız değişen alanların önce → sonra farkı açılır (`***` maske olduğu gibi).
// - Süzgeç: işlem (çoklu seçim, aranabilir liste) ve gün aralığı (işletmenin saat dilimi; admin'de
//   kullanıcınınki). Kullanıcı süzgeci satırdaki aktöre tıklanarak (Q4); admin'de işletme adına
//   tıklanarak işletme süzgeci. Etkin süzgeçler çip olarak görünür, tek tıkla kaldırılır.
// - Aktör adı yoksa "İstifadəçi" / "Platforma komandası" / "Sistem" (M3). Yalnız okuma: düzenleme yok.
import {
  AUDIT_ACTIONS,
  type AuditActorType,
  auditActorLabelKey,
  auditDiff,
  formatDateTime,
  orderDayRange,
  resolveTimeZone,
} from '@b2b/shared';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { errorCodeOf } from '../../lib/error-code';
import { DEFAULT_TIMEZONE } from '../admin-sellers/form';
import { useShell } from '../shell/use-shell';
import { Button, Card, Field, PageHeader, TextInput } from '../ui/primitives';
import { type AuditFilter, type AuditLogEntry, useAdminAuditLogs, useTenantAuditLogs } from './api';

export type AuditScope = 'seller' | 'buyer' | 'admin';

interface Chip {
  readonly id: string;
  readonly label: string;
}

export function AuditLogPage({ scope }: { scope: AuditScope }) {
  const t = useTranslations('audit');
  const shell = useShell();
  const permissions = shell.me?.activeBusiness?.permissions ?? [];
  const allowed = scope === 'admin' || permissions.some((item) => item.code === 'audit.view');
  const zone =
    scope === 'admin'
      ? resolveTimeZone({
          user: shell.me?.timezone ?? null,
          business: null,
          country: DEFAULT_TIMEZONE,
        })
      : resolveTimeZone({
          user: shell.me?.timezone ?? null,
          business: shell.me?.activeBusiness?.timezone ?? null,
          country: DEFAULT_TIMEZONE,
        });
  const [actions, setActions] = useState<readonly string[]>([]);
  const [actor, setActor] = useState<Chip | undefined>();
  const [business, setBusiness] = useState<Chip | undefined>();
  const [fromDay, setFromDay] = useState('');
  const [toDay, setToDay] = useState('');
  const range = orderDayRange(fromDay, toDay, zone);
  const filter: AuditFilter = {
    actions,
    actorUserId: actor?.id,
    businessId: scope === 'admin' ? business?.id : undefined,
    from: range.from,
    to: range.to,
  };

  if (!allowed) {
    return (
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 lg:py-12">
        <PageHeader title={t('title')} />
        <Card className="max-w-xl p-8">
          <p role="alert" data-testid="audit-no-access" className="text-sm text-slate-600">
            {t('no_access')}
          </p>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-8 sm:px-6 lg:py-12">
      <PageHeader
        eyebrow={t('eyebrow')}
        title={t('title')}
        description={t(scope === 'admin' ? 'description_admin' : 'description')}
      />
      <Card className="space-y-4 p-5">
        <div className="grid gap-4 sm:grid-cols-[1fr_auto_auto]">
          <ActionPicker selected={actions} onChange={setActions} />
          <Field id="audit-from" label={t('filter.from')}>
            <TextInput
              id="audit-from"
              type="date"
              value={fromDay}
              onChange={(event) => {
                setFromDay(event.target.value);
              }}
            />
          </Field>
          <Field id="audit-to" label={t('filter.to')}>
            <TextInput
              id="audit-to"
              type="date"
              value={toDay}
              onChange={(event) => {
                setToDay(event.target.value);
              }}
            />
          </Field>
        </div>
        <ActiveChips
          actions={actions}
          actor={actor}
          business={business}
          onRemoveAction={(name) => {
            setActions(actions.filter((item) => item !== name));
          }}
          onClearActor={() => {
            setActor(undefined);
          }}
          onClearBusiness={() => {
            setBusiness(undefined);
          }}
        />
      </Card>
      {scope === 'admin' ? (
        <AdminList filter={filter} zone={zone} onActor={setActor} onBusiness={setBusiness} />
      ) : (
        <TenantList
          businessId={shell.activeBusinessId}
          filter={filter}
          zone={zone}
          onActor={setActor}
        />
      )}
    </div>
  );
}

function TenantList(props: {
  businessId: string | undefined;
  filter: AuditFilter;
  zone: string;
  onActor: (chip: Chip) => void;
}) {
  const list = useTenantAuditLogs(props.businessId, props.filter);
  return <AuditList list={list} zone={props.zone} onActor={props.onActor} />;
}

function AdminList(props: {
  filter: AuditFilter;
  zone: string;
  onActor: (chip: Chip) => void;
  onBusiness: (chip: Chip) => void;
}) {
  const list = useAdminAuditLogs(props.filter);
  return (
    <AuditList
      list={list}
      zone={props.zone}
      onActor={props.onActor}
      onBusiness={props.onBusiness}
    />
  );
}

type AuditQuery = ReturnType<typeof useTenantAuditLogs>;

function AuditList({
  list,
  zone,
  onActor,
  onBusiness,
}: {
  list: AuditQuery;
  zone: string;
  onActor: (chip: Chip) => void;
  onBusiness?: (chip: Chip) => void;
}) {
  const t = useTranslations('audit');
  const tErrors = useTranslations('errors');
  const items = useMemo(() => list.data?.pages.flatMap((page) => page.items) ?? [], [list.data]);
  const [open, setOpen] = useState<string | undefined>();

  if (list.isError) {
    return (
      <div
        role="alert"
        className="flex flex-col gap-3 rounded-2xl border border-rose-200 bg-rose-50/70 p-5 text-sm text-rose-700 sm:flex-row sm:items-center sm:justify-between"
      >
        <span>{tErrors(errorCodeOf(list.error))}</span>
        <Button variant="secondary" onClick={() => void list.refetch()}>
          {t('retry')}
        </Button>
      </div>
    );
  }
  if (list.data === undefined) return <SkeletonRows />;
  if (items.length === 0) {
    return (
      <Card className="space-y-2 bg-gradient-to-br from-white to-indigo-50/40 p-8">
        <h2 className="text-base font-semibold text-slate-900">{t('empty_title')}</h2>
        <p className="max-w-xl text-sm text-slate-500">{t('empty')}</p>
      </Card>
    );
  }
  return (
    <div className="space-y-6">
      <Card className="overflow-hidden">
        <ul className="divide-y divide-slate-100" data-testid="audit-list">
          {items.map((entry) => (
            <AuditRow
              key={entry.id}
              entry={entry}
              zone={zone}
              expanded={open === entry.id}
              onToggle={() => {
                setOpen(open === entry.id ? undefined : entry.id);
              }}
              onActor={onActor}
              {...(onBusiness === undefined ? {} : { onBusiness })}
            />
          ))}
        </ul>
      </Card>
      {list.hasNextPage && (
        <div className="flex justify-center">
          <Button
            variant="secondary"
            disabled={list.isFetchingNextPage}
            onClick={() => void list.fetchNextPage()}
          >
            {list.isFetchingNextPage ? t('loading') : t('more')}
          </Button>
        </div>
      )}
    </div>
  );
}

export function useAuditLabels() {
  const t = useTranslations('audit');
  return {
    action: (name: string) => (t.has(`action.${name}`) ? t(`action.${name}`) : name),
    target: (type: string) => (t.has(`target.${type}`) ? t(`target.${type}`) : type),
    actor: (actor: { type: AuditActorType; name: string | null }) => {
      const label = auditActorLabelKey(actor);
      return 'name' in label ? label.name : t(label.key);
    },
  };
}

export function AuditRow({
  entry,
  zone,
  expanded,
  onToggle,
  onActor,
  onBusiness,
}: {
  entry: AuditLogEntry;
  zone: string;
  expanded: boolean;
  onToggle: () => void;
  onActor: (chip: Chip) => void;
  onBusiness?: (chip: Chip) => void;
}) {
  const t = useTranslations('audit');
  const locale = useLocale();
  const labels = useAuditLabels();
  const actorLabel = labels.actor(entry.actor);
  const actorId = entry.actor.userId ?? null;
  const when = formatDateTime(entry.occurredAt, locale, {
    user: zone,
    business: null,
    country: DEFAULT_TIMEZONE,
  });
  const panelId = `audit-diff-${entry.id}`;
  return (
    <li data-testid="audit-row" data-id={entry.id} className="transition-colors duration-200">
      <div className="flex flex-col gap-3 px-6 py-4 hover:bg-slate-50/70 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={panelId}
          onClick={onToggle}
          className="min-w-0 flex-1 space-y-1 rounded-xl text-left focus-visible:ring-2 focus-visible:ring-indigo-500/40 focus-visible:outline-none"
        >
          <p className="text-sm font-semibold text-slate-900">{labels.action(entry.action)}</p>
          <p className="truncate text-xs text-slate-500 tabular-nums">
            {when} · {labels.target(entry.targetType)} · {shortId(entry.targetId)}
            {entry.impersonated && ` · ${t('impersonated')}`}
          </p>
        </button>
        <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
          {onBusiness !== undefined && entry.businessId !== null && (
            <ChipButton
              label={entry.businessName ?? shortId(entry.businessId)}
              title={t('filter.by_business')}
              onClick={() => {
                onBusiness({
                  id: entry.businessId ?? '',
                  label: entry.businessName ?? shortId(entry.businessId ?? ''),
                });
              }}
            />
          )}
          {actorId === null ? (
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
              {actorLabel}
            </span>
          ) : (
            <ChipButton
              label={actorLabel}
              title={t('filter.by_actor')}
              onClick={() => {
                onActor({ id: actorId, label: actorLabel });
              }}
            />
          )}
        </div>
      </div>
      {expanded && (
        <div id={panelId} className="border-t border-slate-100 bg-slate-50/60 px-6 py-4">
          <AuditDiffTable before={entry.before} after={entry.after} />
        </div>
      )}
    </li>
  );
}

export function AuditDiffTable({ before, after }: { before: unknown; after: unknown }) {
  const t = useTranslations('audit');
  const changes = auditDiff(before, after);
  if (changes.length === 0) {
    return <p className="text-sm text-slate-500">{t('diff.none')}</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[28rem] text-left text-sm" data-testid="audit-diff">
        <thead>
          <tr className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
            <th className="py-2 pr-4">{t('diff.field')}</th>
            <th className="py-2 pr-4">{t('diff.before')}</th>
            <th className="py-2">{t('diff.after')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200/70">
          {changes.map((change) => (
            <tr key={change.path}>
              <td className="py-2 pr-4 font-mono text-xs text-slate-600">
                {change.path === '' ? '—' : change.path}
              </td>
              <td className="py-2 pr-4 font-mono text-xs break-all text-rose-700">
                {showValue(change.before)}
              </td>
              <td className="py-2 font-mono text-xs break-all text-emerald-700">
                {showValue(change.after)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function showValue(value: unknown): string {
  if (value === undefined || value === null) return '—';
  if (typeof value === 'string') return value;
  return JSON.stringify(value);
}

function shortId(value: string): string {
  return value.length > 12 ? `${value.slice(0, 8)}…` : value;
}

function ChipButton({
  label,
  title,
  onClick,
}: {
  label: string;
  title: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className="rounded-full border border-slate-200/80 bg-white px-3 py-1 text-xs font-medium text-slate-700 shadow-sm transition-all duration-200 hover:border-indigo-300 hover:text-indigo-700 focus-visible:ring-2 focus-visible:ring-indigo-500/40 focus-visible:outline-none"
    >
      {label}
    </button>
  );
}

function ActiveChips({
  actions,
  actor,
  business,
  onRemoveAction,
  onClearActor,
  onClearBusiness,
}: {
  actions: readonly string[];
  actor: Chip | undefined;
  business: Chip | undefined;
  onRemoveAction: (name: string) => void;
  onClearActor: () => void;
  onClearBusiness: () => void;
}) {
  const t = useTranslations('audit');
  const labels = useAuditLabels();
  if (actions.length === 0 && actor === undefined && business === undefined) {
    return <p className="text-xs text-slate-500">{t('filter.hint')}</p>;
  }
  const chips = [
    ...actions.map((name) => ({
      key: `a:${name}`,
      label: labels.action(name),
      remove: () => {
        onRemoveAction(name);
      },
    })),
    ...(actor === undefined
      ? []
      : [
          {
            key: 'actor',
            label: t('filter.actor_chip', { name: actor.label }),
            remove: onClearActor,
          },
        ]),
    ...(business === undefined
      ? []
      : [
          {
            key: 'business',
            label: t('filter.business_chip', { name: business.label }),
            remove: onClearBusiness,
          },
        ]),
  ];
  return (
    <ul className="flex flex-wrap gap-2" aria-label={t('filter.active')}>
      {chips.map((chip) => (
        <li key={chip.key}>
          <button
            type="button"
            onClick={chip.remove}
            aria-label={t('filter.remove', { name: chip.label })}
            className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700 ring-1 ring-indigo-200 transition-colors duration-200 hover:bg-indigo-100"
          >
            {chip.label}
            <span aria-hidden="true">×</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function ActionPicker({
  selected,
  onChange,
}: {
  selected: readonly string[];
  onChange: (next: readonly string[]) => void;
}) {
  const t = useTranslations('audit');
  const labels = useAuditLabels();
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const options = useMemo(
    () =>
      AUDIT_ACTIONS.map((name) => ({ name, label: labels.action(name) }))
        .filter((item) => {
          const needle = search.trim().toLocaleLowerCase();
          return (
            needle === '' ||
            item.label.toLocaleLowerCase().includes(needle) ||
            item.name.includes(needle)
          );
        })
        .sort((a, b) => a.label.localeCompare(b.label)),
    [labels, search],
  );
  return (
    <div className="relative space-y-1.5">
      <span className="block text-sm font-medium text-slate-900">{t('filter.actions')}</span>
      <button
        type="button"
        aria-expanded={open}
        aria-controls="audit-action-options"
        onClick={() => {
          setOpen(!open);
        }}
        className="flex w-full items-center justify-between rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5 text-left text-sm text-slate-700 shadow-sm transition-all duration-200 hover:border-slate-300 focus-visible:ring-4 focus-visible:ring-indigo-500/10 focus-visible:outline-none"
      >
        <span>
          {selected.length === 0
            ? t('filter.all_actions')
            : t('filter.selected', { count: selected.length })}
        </span>
        <span aria-hidden="true" className="text-slate-400">
          ▾
        </span>
      </button>
      {open && (
        <div
          id="audit-action-options"
          className="absolute z-20 mt-1 w-full rounded-2xl border border-slate-200/80 bg-white p-3 shadow-lg"
        >
          <TextInput
            aria-label={t('filter.search')}
            placeholder={t('filter.search')}
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
            }}
          />
          <ul className="mt-2 max-h-64 space-y-0.5 overflow-y-auto">
            {options.map((option) => {
              const checked = selected.includes(option.name);
              return (
                <li key={option.name}>
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={!checked && selected.length >= 20}
                      onChange={() => {
                        onChange(
                          checked
                            ? selected.filter((item) => item !== option.name)
                            : [...selected, option.name],
                        );
                      }}
                      className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    {option.label}
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

function SkeletonRows() {
  return (
    <div aria-hidden="true">
      <Card className="divide-y divide-slate-100 overflow-hidden">
        {[0, 1, 2].map((key) => (
          <div key={key} className="space-y-2 px-6 py-4">
            <div className="h-4 w-48 animate-pulse rounded bg-slate-100" />
            <div className="h-3 w-72 animate-pulse rounded bg-slate-100" />
          </div>
        ))}
      </Card>
    </div>
  );
}
