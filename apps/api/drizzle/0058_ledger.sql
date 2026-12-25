CREATE TABLE "ledger_entries" (
	"id" uuid PRIMARY KEY NOT NULL,
	"seller_id" uuid NOT NULL,
	"buyer_id" uuid NOT NULL,
	"currency_code" char(3) NOT NULL,
	"type" text NOT NULL,
	"debit" numeric(14, 2) DEFAULT '0' NOT NULL,
	"credit" numeric(14, 2) DEFAULT '0' NOT NULL,
	"order_id" uuid,
	"payment_id" uuid,
	"reverses_entry_id" uuid,
	"due_date" date,
	"note" text,
	"posted_at" timestamp with time zone NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "ledger_entries_type_check" CHECK ("ledger_entries"."type" in ('order_delivered', 'payment', 'adjustment', 'reversal', 'opening_balance')),
	CONSTRAINT "ledger_entries_currency_check" CHECK ("ledger_entries"."currency_code" ~ '^[A-Z]{3}$'),
	CONSTRAINT "ledger_entries_pair_check" CHECK ("ledger_entries"."seller_id" <> "ledger_entries"."buyer_id"),
	CONSTRAINT "ledger_entries_amount_check" CHECK ("ledger_entries"."debit" >= 0 and "ledger_entries"."credit" >= 0 and (("ledger_entries"."debit" > 0) <> ("ledger_entries"."credit" > 0))),
	CONSTRAINT "ledger_entries_note_check" CHECK ("ledger_entries"."note" is null or (char_length("ledger_entries"."note") between 1 and 500 and "ledger_entries"."note" = btrim("ledger_entries"."note"))),
	CONSTRAINT "ledger_entries_reversal_check" CHECK (("ledger_entries"."type" = 'reversal') = ("ledger_entries"."reverses_entry_id" is not null))
);
--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_seller_id_businesses_id_fk" FOREIGN KEY ("seller_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_buyer_id_businesses_id_fk" FOREIGN KEY ("buyer_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_reverses_entry_id_ledger_entries_id_fk" FOREIGN KEY ("reverses_entry_id") REFERENCES "public"."ledger_entries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ledger_entries_pair_posted_idx" ON "ledger_entries" USING btree ("seller_id","buyer_id","currency_code","posted_at");--> statement-breakpoint
CREATE INDEX "ledger_entries_buyer_idx" ON "ledger_entries" USING btree ("buyer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ledger_entries_order_delivered_uq" ON "ledger_entries" USING btree ("order_id") WHERE "ledger_entries"."type" = 'order_delivered';--> statement-breakpoint
CREATE UNIQUE INDEX "ledger_entries_opening_uq" ON "ledger_entries" USING btree ("seller_id","buyer_id","currency_code") WHERE "ledger_entries"."type" = 'opening_balance';--> statement-breakpoint
CREATE UNIQUE INDEX "ledger_entries_reverses_uq" ON "ledger_entries" USING btree ("reverses_entry_id");--> statement-breakpoint
-- F5.6a cari çekirdeği (kart docs/tasks/F5.6a.md; data-model §4.14; ADR-0020; US-050; R63–R65, R68;
-- kullanıcı kararları S5 = A, S6 = A, K1 = A, K2 = A). Elle eklenen bölüm: RLS (P), yalnız
-- SELECT + INSERT yetkisi, `ledger_entries_guard` (ekleme bekçisi), `ledger_entries_immutable`
-- (güncelleme/silme her zaman red), geçmiş fonksiyonları (R40, R64), DEFINER'lar ve `ledger.adjust`
-- izni. Birinci savunma `LedgerService`; tetikleyiciler ikinci savunmadır. Cari silinmez (NFR-68).
COMMENT ON TABLE "ledger_entries" IS 'rls:P';
--> statement-breakpoint
ALTER TABLE "ledger_entries" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "ledger_entries" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "ledger_entries_party_select" ON "ledger_entries" FOR SELECT
  USING ("seller_id" = nullif(current_setting('app.business_id', true), '')::uuid
      OR "buyer_id" = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "ledger_entries_seller_insert" ON "ledger_entries" FOR INSERT
  WITH CHECK ("seller_id" = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "ledger_entries_platform_select" ON "ledger_entries" FOR SELECT
  USING (current_setting('app.is_platform', true) = 'true');
--> statement-breakpoint
-- `ledger_counterparties` / `ledger_buyer_admins` (DEFINER, migrator) ve geçmiş fonksiyonları okur.
CREATE POLICY "ledger_entries_definer_select" ON "ledger_entries" FOR SELECT TO migrator USING (true);
--> statement-breakpoint
-- ADR-0020, US-050 AC4: yalnız ekleme. UPDATE/DELETE yetkisi verilmez.
GRANT SELECT, INSERT ON TABLE "ledger_entries" TO app_user;
--> statement-breakpoint
GRANT SELECT ON TABLE "ledger_entries" TO readonly;
--> statement-breakpoint
-- Ekleme bekçisi (çağıranın bağlamıyla; DEFINER değil: bağlantı ve hedef kayıt kendi RLS'iyle okunur).
CREATE FUNCTION "ledger_entries_guard"() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_ctx uuid := nullif(current_setting('app.business_id', true), '')::uuid;
  v_user uuid := nullif(current_setting('app.user_id', true), '')::uuid;
  v_platform boolean := coalesce(nullif(current_setting('app.is_platform', true), ''), 'false') = 'true';
  v_target public.ledger_entries%ROWTYPE;
BEGIN
  IF v_platform OR v_ctx IS NULL OR v_ctx IS DISTINCT FROM NEW.seller_id THEN
    RAISE EXCEPTION 'ledger_entries: yalnız çiftin satıcısı yazar' USING ERRCODE = '42501';
  END IF;
  IF v_user IS NULL OR v_user IS DISTINCT FROM NEW.created_by THEN
    RAISE EXCEPTION 'ledger_entries: kaydı giren çağıran kullanıcı olmalı' USING ERRCODE = '42501';
  END IF;
  -- F5.3a (teslimde borç) ve F5.7a (tahsilat) kendi yollarını açar.
  IF NEW.type IN ('order_delivered', 'payment') THEN
    RAISE EXCEPTION 'ledger_entries: bu tür henüz yazılamaz' USING ERRCODE = '23514';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.connections c
                  WHERE c.seller_id = NEW.seller_id AND c.buyer_id = NEW.buyer_id) THEN
    RAISE EXCEPTION 'ledger_entries: çiftin bağlantı kaydı yok' USING ERRCODE = '23514';
  END IF;
  IF NEW.note IS NULL THEN
    RAISE EXCEPTION 'ledger_entries: gerekçe zorunlu' USING ERRCODE = '23514';
  END IF;
  IF NEW.type <> 'opening_balance' AND NEW.due_date IS NOT NULL THEN
    RAISE EXCEPTION 'ledger_entries: vade yalnız açılış bakiyesinde' USING ERRCODE = '23514';
  END IF;
  IF NEW.order_id IS NOT NULL OR NEW.payment_id IS NOT NULL THEN
    RAISE EXCEPTION 'ledger_entries: bu türde sipariş/ödeme bağı yok' USING ERRCODE = '23514';
  END IF;
  IF NEW.type = 'reversal' THEN
    SELECT * INTO v_target FROM public.ledger_entries e WHERE e.id = NEW.reverses_entry_id;
    IF NOT FOUND
       OR v_target.type = 'reversal'
       OR v_target.seller_id <> NEW.seller_id
       OR v_target.buyer_id <> NEW.buyer_id
       OR v_target.currency_code <> NEW.currency_code
       OR v_target.debit <> NEW.credit
       OR v_target.credit <> NEW.debit THEN
      RAISE EXCEPTION 'ledger_entries: ters kayıt hedefle eşleşmiyor' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "ledger_entries_guard"() FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER "ledger_entries_guard" BEFORE INSERT ON "ledger_entries"
  FOR EACH ROW EXECUTE FUNCTION "ledger_entries_guard"();
--> statement-breakpoint
-- US-050 AC4 (ikinci savunma): yetkisi olan rol için de değiştirme ve silme yok.
CREATE FUNCTION "ledger_entries_immutable"() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'ledger_entries: cari kaydı değiştirilemez ve silinemez' USING ERRCODE = '42501';
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "ledger_entries_immutable"() FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER "ledger_entries_immutable" BEFORE UPDATE OR DELETE ON "ledger_entries"
  FOR EACH ROW EXECUTE FUNCTION "ledger_entries_immutable"();
--> statement-breakpoint
CREATE TRIGGER "ledger_entries_no_truncate" BEFORE TRUNCATE ON "ledger_entries"
  FOR EACH STATEMENT EXECUTE FUNCTION "ledger_entries_immutable"();
--> statement-breakpoint
-- R40, R64: cari kaydı "geçmiş"tir; geçmişi olan perakendeci kalıcı silinmez (arşivlenir), bu yüzden
-- `business_purge_rows` cari satırına hiç ulaşmaz ve değişmez.
CREATE OR REPLACE FUNCTION "business_has_history"(p_business_id uuid) RETURNS boolean
  LANGUAGE sql
  STABLE
  SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT EXISTS (SELECT 1 FROM public.connections x WHERE x.buyer_id = p_business_id)
      OR EXISTS (SELECT 1 FROM public.connection_requests x WHERE x.buyer_id = p_business_id)
      OR EXISTS (SELECT 1 FROM public.blocks x WHERE x.buyer_id = p_business_id)
      OR EXISTS (SELECT 1 FROM public.orders x WHERE x.buyer_id = p_business_id)
      OR EXISTS (SELECT 1 FROM public.ledger_entries x WHERE x.buyer_id = p_business_id);
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "business_has_history"(uuid) FROM PUBLIC;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "dormant_eligible"(p_business_id uuid) RETURNS boolean
  LANGUAGE sql
  STABLE
  SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.businesses b
      JOIN public.business_capabilities c
        ON c.business_id = b.id AND c.capability = 'buyer' AND c.status = 'approved'
     WHERE b.id = p_business_id
       AND b.status IN ('active', 'dormant')
       AND NOT EXISTS (SELECT 1 FROM public.connections x WHERE x.buyer_id = b.id)
       AND NOT EXISTS (SELECT 1 FROM public.orders x WHERE x.buyer_id = b.id)
       AND NOT EXISTS (SELECT 1 FROM public.ledger_entries x WHERE x.buyer_id = b.id)
  );
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "dormant_eligible"(uuid) FROM PUBLIC;
--> statement-breakpoint
-- Cari karşı tarafları (yalnız işletme bağlamı; platform ve bağlamsız 42501). Çağıranla en az bir
-- bağlantı kaydı olan karşı tarafların ünvanı, satıcının saat dilimi ve çiftin son bağlantısının
-- (en yeni `started_at`) durumu, vadesi ve temsilcisi. Alıcı satıcının `businesses` satırını RLS ile
-- göremez (0052 `order_party_names` kalıbı). `p_ids` NULL ise bağlantı kaydı olan tüm karşı taraflar.
CREATE FUNCTION "ledger_counterparties"(p_ids uuid[])
  RETURNS TABLE (counterparty_id uuid, legal_name text, seller_timezone text,
                 connection_status text, payment_term_days integer, sales_rep_membership_id uuid)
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
    RAISE EXCEPTION 'ledger_counterparties: işletme bağlamı gerekli' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT cp.id, b.legal_name, s.timezone, last.status, last.payment_term_days,
         last.sales_rep_membership_id
    FROM (SELECT DISTINCT CASE WHEN c.seller_id = v_business THEN c.buyer_id ELSE c.seller_id END AS id
            FROM public.connections c
           WHERE (c.seller_id = v_business OR c.buyer_id = v_business)
             AND (p_ids IS NULL
                  OR (CASE WHEN c.seller_id = v_business THEN c.buyer_id ELSE c.seller_id END) = ANY (p_ids))) cp
    JOIN public.businesses b ON b.id = cp.id
    JOIN LATERAL (
      SELECT c.status, c.payment_term_days, c.sales_rep_membership_id, c.seller_id
        FROM public.connections c
       WHERE (c.seller_id = v_business AND c.buyer_id = cp.id)
          OR (c.buyer_id = v_business AND c.seller_id = cp.id)
       ORDER BY c.started_at DESC, c.id DESC
       LIMIT 1
    ) last ON true
    JOIN public.businesses s ON s.id = last.seller_id
   ORDER BY cp.id;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "ledger_counterparties"(uuid[]) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "ledger_counterparties"(uuid[]) TO app_user;
--> statement-breakpoint
-- K2 = A: açılış/düzeltme bildiriminin alıcıları. Çağıran, perakendeciyle bağlantı kaydı olan
-- satıcı (onaylı satıcı yeteneği); perakendecinin aktif işletme adminlerinin yalnız kullanıcı kimliği.
CREATE FUNCTION "ledger_buyer_admins"(p_buyer_id uuid)
  RETURNS TABLE (user_id uuid)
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
    RAISE EXCEPTION 'ledger_buyer_admins: işletme bağlamı gerekli' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.connections c
                  WHERE c.seller_id = v_business AND c.buyer_id = p_buyer_id) THEN
    RETURN;
  END IF;
  RETURN QUERY
  SELECT DISTINCT m.user_id
    FROM public.memberships m
    JOIN public.roles ro ON ro.id = m.role_id
    JOIN public.businesses b ON b.id = m.business_id
   WHERE m.business_id = p_buyer_id
     AND m.status = 'active'
     AND b.status = 'active'
     AND ro.is_business_admin
   ORDER BY m.user_id;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "ledger_buyer_admins"(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "ledger_buyer_admins"(uuid) TO app_user;
--> statement-breakpoint
-- S6 = A (c4 §5): yeni izin `ledger.adjust` (seller, `all`); İşletme Admini ve Muhasebe şablonları
-- ile şablondan gelen (özel olmayan) roller alır, rol izin sürümü artar (önbellek yenilenir). 0052
-- kalıbı. Boş veritabanında izin ve şablonlar seed'den (kod) gelir.
SELECT set_config('app.is_platform', 'true', true);
--> statement-breakpoint
INSERT INTO "permissions" ("code", "capability", "module")
SELECT 'ledger.adjust', 'seller', 'ledger'
 WHERE EXISTS (SELECT 1 FROM "role_templates" t WHERE t.code IN ('seller_business_admin', 'seller_accountant'))
ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO "role_template_permissions" ("template_id", "permission_code", "default_scope")
SELECT t.id, 'ledger.adjust', 'all'
  FROM "role_templates" t
 WHERE t.code IN ('seller_business_admin', 'seller_accountant')
   AND EXISTS (SELECT 1 FROM "permissions" p WHERE p.code = 'ledger.adjust')
ON CONFLICT DO NOTHING;
--> statement-breakpoint
WITH added AS (
  INSERT INTO "role_permissions" ("role_id", "permission_code", "scope")
  SELECT r.id, 'ledger.adjust', 'all'
    FROM "roles" r
    JOIN "role_templates" t ON t.id = r.source_template_id
   WHERE t.code IN ('seller_business_admin', 'seller_accountant')
     AND NOT r.is_custom
     AND EXISTS (SELECT 1 FROM "permissions" p WHERE p.code = 'ledger.adjust')
  ON CONFLICT DO NOTHING
  RETURNING "role_id"
)
UPDATE "roles" SET "permissions_version" = "permissions_version" + 1
 WHERE "id" IN (SELECT DISTINCT "role_id" FROM added);
--> statement-breakpoint
SELECT set_config('app.is_platform', '', true);
