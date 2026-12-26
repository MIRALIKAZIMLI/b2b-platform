import { LedgerDetailScreen } from '../../src/features/ledger/ledger-detail-screen';

/**
 * Bir toptancıyla cari hareketleri (US-050 AC2; F5.6c). Adres grup dışında (`/ledger/[id]`;
 * F4.6c `/orders/[id]` kalıbı); ekran yalnız perakendeci alanında açılır, diğerinde izin yok kartı.
 */
export default function LedgerDetailRoute() {
  return <LedgerDetailScreen />;
}
