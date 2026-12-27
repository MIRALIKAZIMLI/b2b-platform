'use client';
// Sayfa düzeyinde görünürlük (F6.2 M2): platform audit ekranını süper admin, operasyon ve destek
// görür; diğer platform rolleri açılış sayfasına döner. Asıl kontrol API'de (ve DEFINER'da).
import { AUDIT_ADMIN_READ_ROLES } from '@b2b/shared';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { type ReactNode, useEffect } from 'react';
import { landingPath } from '../shell/landing';
import { platformRoleAllows } from '../shell/menu';
import { useShell } from '../shell/use-shell';

export function AuditAdminOnly({ children }: { children: ReactNode }) {
  const t = useTranslations('common');
  const locale = useLocale();
  const router = useRouter();
  const me = useShell().me;
  const allowed =
    me !== undefined && platformRoleAllows(AUDIT_ADMIN_READ_ROLES, me.platformRole ?? null);

  useEffect(() => {
    if (me !== undefined && !allowed) router.replace(landingPath(locale, 'admin'));
  }, [me, allowed, locale, router]);

  if (!allowed) return <p role="status">{t('loading')}</p>;
  return <>{children}</>;
}
