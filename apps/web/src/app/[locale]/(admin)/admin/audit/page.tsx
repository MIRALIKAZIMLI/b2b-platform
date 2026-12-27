import { AuditAdminOnly } from '../../../../../features/audit/audit-admin-only';
import { AuditLogPage } from '../../../../../features/audit/audit-log-page';

/** Platform audit kaydı (F6.2, US-057; M2): super_admin, operations, support. */
export default function AdminAuditRoute() {
  return (
    <AuditAdminOnly>
      <AuditLogPage scope="admin" />
    </AuditAdminOnly>
  );
}
