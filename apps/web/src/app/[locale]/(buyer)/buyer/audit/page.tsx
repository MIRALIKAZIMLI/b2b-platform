import { AuditLogPage } from '../../../../../features/audit/audit-log-page';

/** buyer: işletmenin audit kaydı (US-057 AC2; F6.2). */
export default function BuyerAuditRoute() {
  return <AuditLogPage scope="buyer" />;
}
