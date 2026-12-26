// Tahsilat ekran kararları — mobil (F5.7b). Saf fonksiyonlar (Node'da sınanır); RN bileşenleri yalnız
// sonucu çizer. Form doğrulaması ve görünürlük `@b2b/shared` `payment-view.ts`'ten (tek kaynak).
import type { components } from '@b2b/api-client';
import {
  canCollectPayment,
  canViewMyCash,
  groupLedgerBalances,
  type LedgerBalanceView,
} from '@b2b/shared';

type Me = components['schemas']['Me'];

/** "Üzerimdeki nakit": toptancı alanı + `delivery.update_own`. */
export function myCashAllowed(me: Pick<Me, 'activeBusiness'> | undefined): boolean {
  const business = me?.activeBusiness;
  return business?.capability === 'seller' && canViewMyCash(business.permissions ?? []);
}

/** Temsilci "Tahsilat gir": toptancı alanı + `ledger.payment.create` + `ledger.view`. */
export function collectAllowed(me: Pick<Me, 'activeBusiness'> | undefined): boolean {
  const business = me?.activeBusiness;
  return business?.capability === 'seller' && canCollectPayment(business.permissions ?? []);
}

/** Kapsam `all` ise kayıt hemen cariye; temsilcide (`assigned`) "onay bekliyor". */
export function collectScope(me: Pick<Me, 'activeBusiness'> | undefined): 'all' | 'assigned' {
  const permission = me?.activeBusiness?.permissions?.find(
    (item) => item.code === 'ledger.payment.create',
  );
  return permission?.scope === 'all' ? 'all' : 'assigned';
}

export interface CustomerOption {
  readonly id: string;
  readonly name: string;
  readonly currencies: readonly string[];
}

/**
 * Müşteri seçimi (Mimar E1): `/ledger/balances` temsilciye yalnız kendi müşterilerini döndürür;
 * bağlantılı her çift listede. Para birimleri bakiyesi olanlar; yoksa AZN.
 */
export function customerOptions(rows: readonly LedgerBalanceView[]): CustomerOption[] {
  return groupLedgerBalances(rows).map((group) => ({
    id: group.counterpartyId,
    name: group.counterpartyName,
    currencies: group.lines.length === 0 ? ['AZN'] : group.lines.map((line) => line.currency),
  }));
}

export type ScreenState = 'no_access' | 'error' | 'loading' | 'empty' | 'ready';

export function screenState(input: {
  readonly meLoaded: boolean;
  readonly allowed: boolean;
  readonly loaded: boolean;
  readonly error: unknown;
  readonly rows: number;
}): ScreenState {
  if (!input.meLoaded) return 'loading';
  if (!input.allowed) return 'no_access';
  if (input.error !== null && input.error !== undefined) return 'error';
  if (!input.loaded) return 'loading';
  return input.rows === 0 ? 'empty' : 'ready';
}
