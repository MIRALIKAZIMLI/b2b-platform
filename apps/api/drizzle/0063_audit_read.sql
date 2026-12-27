CREATE INDEX "audit_logs_occurred_idx" ON "audit_logs" USING btree ("occurred_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
-- ===== Elle eklenen bölüm (F6.2, US-057 AC2) =====
-- Audit okuma yalnız bu iki SECURITY DEFINER fonksiyonla (data-model §4.1, TM-23). audit_logs'ta
-- RLS yoktur (S sınıfı) ve app_user'ın tablo izni INSERT ile sınırlı kalır; SELECT açılmaz.
-- Fonksiyonlar migrator sahiplidir; okudukları users/memberships/businesses satırları mevcut
-- `*_definer_select TO migrator` politikalarıyla görünür. Yeni politika gerekmez.
-- Geri alma: DROP FUNCTION audit_log_page(...); DROP FUNCTION audit_log_platform_page(...);
-- DROP INDEX audit_logs_occurred_idx.
--
-- Kiracı okuması. İşletme YALNIZ bağlamdan (`app.business_id`); parametre olarak alınmaz.
-- Platform bağlamında veya işletmesiz bağlamda 42501. `business_id` boş kayıtlar görünmez (Q2).
-- Aktör (M3): `user` aktörünün adı yalnız bu işletmede (herhangi durumda) üyelik satırı varsa;
-- `platform` aktörünün kullanıcı kimliği ve adı dönmez, before/after da dönmez (Q1: admin gerekçe ve
-- iç notu perakendeciye gösterilmez); `system` adsız. `ip` hiçbir zaman dönmez.
CREATE FUNCTION audit_log_page(
  p_actions text[], p_actor uuid, p_from timestamptz, p_to timestamptz,
  p_cursor_at timestamptz, p_cursor_id bigint, p_limit integer)
  RETURNS TABLE (log_id bigint, log_occurred_at timestamptz, log_actor_type text, log_actor_user_id uuid,
                 log_actor_name text, log_impersonated boolean, log_business_id uuid, log_business_name text,
                 log_action text, log_target_type text, log_target_id text, log_before jsonb,
                 log_after jsonb, log_request_id text)
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_business uuid := nullif(current_setting('app.business_id', true), '')::uuid;
  v_platform boolean := coalesce(nullif(current_setting('app.is_platform', true), ''), 'false') = 'true';
BEGIN
  IF v_business IS NULL OR v_platform THEN
    RAISE EXCEPTION 'audit_log_page: işletme bağlamı gerekli' USING ERRCODE = '42501';
  END IF;
  IF p_from IS NULL OR p_to IS NULL OR p_limit IS NULL OR p_limit < 1 OR p_limit > 101 THEN
    RAISE EXCEPTION 'audit_log_page: geçersiz aralık veya sınır' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
  SELECT a.id, a.occurred_at, a.actor_type,
         CASE WHEN a.actor_type = 'platform' THEN NULL ELSE a.actor_user_id END,
         CASE WHEN a.actor_type = 'user' THEN (
           SELECT u.full_name FROM public.users u
            WHERE u.id = a.actor_user_id
              AND EXISTS (SELECT 1 FROM public.memberships m
                           WHERE m.user_id = a.actor_user_id AND m.business_id = v_business))
         END,
         a.impersonation_session_id IS NOT NULL,
         a.business_id,
         NULL::text,
         a.action, a.target_type, a.target_id,
         CASE WHEN a.actor_type = 'platform' THEN NULL ELSE a.before END,
         CASE WHEN a.actor_type = 'platform' THEN NULL ELSE a.after END,
         a.request_id
    FROM public.audit_logs a
   WHERE a.business_id = v_business
     AND a.occurred_at >= p_from AND a.occurred_at <= p_to
     AND (p_actions IS NULL OR a.action = ANY (p_actions))
     AND (p_actor IS NULL OR a.actor_user_id = p_actor)
     AND (p_cursor_at IS NULL OR (a.occurred_at, a.id) < (p_cursor_at, p_cursor_id))
   ORDER BY a.occurred_at DESC, a.id DESC
   LIMIT p_limit;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION audit_log_page(text[], uuid, timestamptz, timestamptz, timestamptz, bigint, integer) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION audit_log_page(text[], uuid, timestamptz, timestamptz, timestamptz, bigint, integer) TO app_user;
--> statement-breakpoint
-- Platform okuması (M1, M2). Yalnız platform bağlamı (`app.is_platform = 'true'`, `app.user_id`
-- dolu, `app.business_id` boş) ve çağıran aktif `super_admin` / `operations` / `support` ise; aksi
-- 42501 (derinlemesine savunma: uç zaten `@RequirePlatformRole` taşır). Tüm işletmeler, isteğe bağlı
-- `p_business` süzgeci; aktör adı ve işletme ünvanı döner. `ip` dönmez.
CREATE FUNCTION audit_log_platform_page(
  p_business uuid, p_actions text[], p_actor uuid, p_from timestamptz, p_to timestamptz,
  p_cursor_at timestamptz, p_cursor_id bigint, p_limit integer)
  RETURNS TABLE (log_id bigint, log_occurred_at timestamptz, log_actor_type text, log_actor_user_id uuid,
                 log_actor_name text, log_impersonated boolean, log_business_id uuid, log_business_name text,
                 log_action text, log_target_type text, log_target_id text, log_before jsonb,
                 log_after jsonb, log_request_id text)
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_business uuid := nullif(current_setting('app.business_id', true), '')::uuid;
  v_user uuid := nullif(current_setting('app.user_id', true), '')::uuid;
  v_platform boolean := coalesce(nullif(current_setting('app.is_platform', true), ''), 'false') = 'true';
BEGIN
  IF NOT v_platform OR v_user IS NULL OR v_business IS NOT NULL
     OR NOT EXISTS (SELECT 1 FROM public.platform_staff ps
                     WHERE ps.user_id = v_user AND ps.is_active
                       AND ps.role IN ('super_admin', 'operations', 'support')) THEN
    RAISE EXCEPTION 'audit_log_platform_page: platform rolü gerekli' USING ERRCODE = '42501';
  END IF;
  IF p_from IS NULL OR p_to IS NULL OR p_limit IS NULL OR p_limit < 1 OR p_limit > 101 THEN
    RAISE EXCEPTION 'audit_log_platform_page: geçersiz aralık veya sınır' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
  SELECT a.id, a.occurred_at, a.actor_type, a.actor_user_id,
         (SELECT u.full_name FROM public.users u WHERE u.id = a.actor_user_id),
         a.impersonation_session_id IS NOT NULL,
         a.business_id,
         (SELECT b.legal_name FROM public.businesses b WHERE b.id = a.business_id),
         a.action, a.target_type, a.target_id, a.before, a.after, a.request_id
    FROM public.audit_logs a
   WHERE (p_business IS NULL OR a.business_id = p_business)
     AND a.occurred_at >= p_from AND a.occurred_at <= p_to
     AND (p_actions IS NULL OR a.action = ANY (p_actions))
     AND (p_actor IS NULL OR a.actor_user_id = p_actor)
     AND (p_cursor_at IS NULL OR (a.occurred_at, a.id) < (p_cursor_at, p_cursor_id))
   ORDER BY a.occurred_at DESC, a.id DESC
   LIMIT p_limit;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION audit_log_platform_page(uuid, text[], uuid, timestamptz, timestamptz, timestamptz, bigint, integer) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION audit_log_platform_page(uuid, text[], uuid, timestamptz, timestamptz, timestamptz, bigint, integer) TO app_user;
