import { AuditLogPage } from '../../../../../features/audit/audit-log-page';

/** seller: işletmenin audit kaydı (US-057 AC2; F6.2). */
export default function SellerAuditRoute() {
  return <AuditLogPage scope="seller" />;
}
