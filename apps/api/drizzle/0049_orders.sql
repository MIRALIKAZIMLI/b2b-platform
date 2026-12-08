CREATE TABLE "order_items" (
	"id" uuid PRIMARY KEY NOT NULL,
	"order_id" uuid NOT NULL,
	"seller_id" uuid NOT NULL,
	"buyer_id" uuid NOT NULL,
	"variant_id" uuid NOT NULL,
	"packaging_id" uuid NOT NULL,
	"name_snapshot" jsonb NOT NULL,
	"unit_code" text NOT NULL,
	"base_qty_per_unit" numeric(14, 3) NOT NULL,
	"qty_ordered" numeric(14, 3) NOT NULL,
	"qty_approved" numeric(14, 3),
	"unit_price" numeric(14, 4) NOT NULL,
	"base_unit_price" numeric(14, 4) NOT NULL,
	"price_source" text NOT NULL,
	"tier_discount_pct" numeric(5, 2) DEFAULT '0' NOT NULL,
	"branch_discount_pct" numeric(5, 2) DEFAULT '0' NOT NULL,
	"line_total" numeric(14, 2) NOT NULL,
	"vat_rate" numeric(5, 2) NOT NULL,
	"vat_included" boolean NOT NULL,
	"lot_no" text,
	"expiry_date" date,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "order_items_qty_check" CHECK ("order_items"."qty_ordered" > 0),
	CONSTRAINT "order_items_qty_approved_check" CHECK ("order_items"."qty_approved" is null or ("order_items"."qty_approved" >= 0 and "order_items"."qty_approved" <= "order_items"."qty_ordered")),
	CONSTRAINT "order_items_amounts_check" CHECK ("order_items"."unit_price" >= 0 and "order_items"."base_unit_price" >= 0 and "order_items"."line_total" >= 0 and "order_items"."base_qty_per_unit" > 0),
	CONSTRAINT "order_items_pct_check" CHECK ("order_items"."tier_discount_pct" between 0 and 100 and "order_items"."branch_discount_pct" between 0 and 100 and "order_items"."vat_rate" between 0 and 100),
	CONSTRAINT "order_items_price_source_check" CHECK ("order_items"."price_source" in ('branch_price', 'customer_price', 'price_list', 'default_list'))
);
--> statement-breakpoint
CREATE TABLE "order_status_history" (
	"id" uuid PRIMARY KEY NOT NULL,
	"order_id" uuid NOT NULL,
	"seller_id" uuid NOT NULL,
	"buyer_id" uuid NOT NULL,
	"from_status" text,
	"to_status" text NOT NULL,
	"actor_user_id" uuid,
	"actor_type" text NOT NULL,
	"note" text,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "order_status_history_actor_check" CHECK ("order_status_history"."actor_type" in ('user', 'system')),
	CONSTRAINT "order_status_history_actor_user_check" CHECK ("order_status_history"."actor_type" = 'system' or "order_status_history"."actor_user_id" is not null),
	CONSTRAINT "order_status_history_note_check" CHECK ("order_status_history"."note" is null or length("order_status_history"."note") <= 500)
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" uuid PRIMARY KEY NOT NULL,
	"number" text NOT NULL,
	"seller_id" uuid NOT NULL,
	"buyer_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"connection_id" uuid NOT NULL,
	"cart_id" uuid,
	"currency_code" char(3) NOT NULL,
	"language_code" char(2) NOT NULL,
	"status" text NOT NULL,
	"vat_included" boolean NOT NULL,
	"subtotal" numeric(14, 2) NOT NULL,
	"discount_total" numeric(14, 2) NOT NULL,
	"vat_total" numeric(14, 2) NOT NULL,
	"total" numeric(14, 2) NOT NULL,
	"payment_term_days" integer NOT NULL,
	"delivery_snapshot" jsonb NOT NULL,
	"submitted_by_user_id" uuid NOT NULL,
	"branch_approved_by_user_id" uuid,
	"created_by_seller_user_id" uuid,
	"seller_decided_by_user_id" uuid,
	"submitted_at" timestamp with time zone NOT NULL,
	"approved_at" timestamp with time zone,
	"shipped_at" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	"auto_confirmed" boolean DEFAULT false NOT NULL,
	"cancelled_at" timestamp with time zone,
	"reject_reason" text,
	"einvoice_number" text,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "orders_seller_number_uq" UNIQUE("seller_id","number"),
	CONSTRAINT "orders_id_parties_uq" UNIQUE("id","seller_id","buyer_id"),
	CONSTRAINT "orders_status_check" CHECK ("orders"."status" in ('submitted', 'approved', 'rejected', 'cancelled', 'preparing', 'ready_to_ship', 'shipped', 'delivered_pending_confirmation', 'disputed', 'delivered')),
	CONSTRAINT "orders_number_check" CHECK ("orders"."number" ~ '^[0-9]{4}-[0-9]{6,}$'),
	CONSTRAINT "orders_currency_check" CHECK ("orders"."currency_code" ~ '^[A-Z]{3}$'),
	CONSTRAINT "orders_language_check" CHECK ("orders"."language_code" ~ '^[a-z]{2}$'),
	CONSTRAINT "orders_amounts_check" CHECK ("orders"."subtotal" >= 0 and "orders"."discount_total" >= 0 and "orders"."vat_total" >= 0 and "orders"."total" >= 0),
	CONSTRAINT "orders_payment_term_check" CHECK ("orders"."payment_term_days" >= 0),
	CONSTRAINT "orders_reject_reason_check" CHECK ("orders"."reject_reason" is null or length("orders"."reject_reason") <= 500)
);
--> statement-breakpoint
CREATE TABLE "seller_sequences" (
	"seller_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"year" smallint NOT NULL,
	"next_value" integer NOT NULL,
	CONSTRAINT "seller_sequences_pk" PRIMARY KEY("seller_id","kind","year"),
	CONSTRAINT "seller_sequences_kind_check" CHECK ("seller_sequences"."kind" in ('order')),
	CONSTRAINT "seller_sequences_next_value_check" CHECK ("seller_sequences"."next_value" > 0)
);
--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_fk" FOREIGN KEY ("order_id","seller_id","buyer_id") REFERENCES "public"."orders"("id","seller_id","buyer_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_status_history" ADD CONSTRAINT "order_status_history_order_fk" FOREIGN KEY ("order_id","seller_id","buyer_id") REFERENCES "public"."orders"("id","seller_id","buyer_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "order_items_order_idx" ON "order_items" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "order_items_variant_idx" ON "order_items" USING btree ("variant_id");--> statement-breakpoint
CREATE INDEX "order_items_packaging_idx" ON "order_items" USING btree ("packaging_id");--> statement-breakpoint
CREATE INDEX "order_status_history_order_idx" ON "order_status_history" USING btree ("order_id","created_at");--> statement-breakpoint
CREATE INDEX "orders_seller_status_idx" ON "orders" USING btree ("seller_id","status","submitted_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "orders_buyer_status_idx" ON "orders" USING btree ("buyer_id","status","submitted_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "orders_branch_idx" ON "orders" USING btree ("branch_id","submitted_at" DESC NULLS LAST);--> statement-breakpoint
-- ===== Elle eklenen bölüm (F4.3a; kart docs/tasks/F4.3a.md; data-model §4.12 `orders`) =====
-- Sipariş tabloları iki işletmenin ortak P tablolarıdır (R44): satıcı ve alıcı kendi siparişini
-- okur; bu adımda yalnız alıcı ekler (`CartService.submit`, tek işlem, R43). Güncelleme politikası ve
-- kolon izinleri F4.4a'da (onay, red, hazırlık). `order_status_history` yalnız eklemedir (UPDATE ve
-- DELETE izni yok). Platform yalnız okur (check-rls yasak listesi, US-016 AC5). Sipariş numarası
-- satıcının T tablosu `seller_sequences`'tan yalnız DEFINER `order_next_number` ile (V7).
--
-- 1) Modüller arası FK'lar. Sipariş alıcının şubesine bileşik FK ile; satır satıcının ambalajına ve
--    varyantına bileşik FK ile (ON DELETE yok: sipariş geçmişi ambalajın silinmesini engeller).
ALTER TABLE "seller_sequences" ADD CONSTRAINT "seller_sequences_seller_id_businesses_id_fk" FOREIGN KEY ("seller_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_seller_id_businesses_id_fk" FOREIGN KEY ("seller_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_buyer_id_businesses_id_fk" FOREIGN KEY ("buyer_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_branch_fk" FOREIGN KEY ("buyer_id","branch_id") REFERENCES "public"."branches"("business_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_connection_id_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."connections"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_language_code_languages_code_fk" FOREIGN KEY ("language_code") REFERENCES "public"."languages"("code") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_submitted_by_user_id_users_id_fk" FOREIGN KEY ("submitted_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_branch_approved_by_user_id_users_id_fk" FOREIGN KEY ("branch_approved_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_created_by_seller_user_id_users_id_fk" FOREIGN KEY ("created_by_seller_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_seller_decided_by_user_id_users_id_fk" FOREIGN KEY ("seller_decided_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_packaging_fk" FOREIGN KEY ("packaging_id","seller_id") REFERENCES "public"."product_packaging"("id","seller_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_variant_fk" FOREIGN KEY ("variant_id","seller_id") REFERENCES "public"."product_variants"("id","seller_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "order_status_history" ADD CONSTRAINT "order_status_history_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
-- 2) RLS. `seller_sequences` T (satıcı yalnız okur); diğerleri P. FORCE: sahip (migrator) de tabi.
COMMENT ON TABLE "seller_sequences" IS 'rls:T';
--> statement-breakpoint
COMMENT ON TABLE "orders" IS 'rls:P';
--> statement-breakpoint
COMMENT ON TABLE "order_items" IS 'rls:P';
--> statement-breakpoint
COMMENT ON TABLE "order_status_history" IS 'rls:P';
--> statement-breakpoint
ALTER TABLE "seller_sequences" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "seller_sequences" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "orders" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "orders" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "order_items" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "order_items" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "order_status_history" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "order_status_history" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON TABLE "seller_sequences" FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON TABLE "orders" FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON TABLE "order_items" FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON TABLE "order_status_history" FROM PUBLIC;
--> statement-breakpoint
CREATE POLICY "seller_sequences_tenant" ON "seller_sequences" FOR SELECT
  USING ("seller_id" = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "seller_sequences_platform_select" ON "seller_sequences" FOR SELECT
  USING (current_setting('app.is_platform', true) = 'true');
--> statement-breakpoint
-- Numara yalnız `order_next_number` (migrator sahipli DEFINER) içinden yazılır.
CREATE POLICY "seller_sequences_definer_select" ON "seller_sequences" FOR SELECT TO migrator USING (true);
--> statement-breakpoint
CREATE POLICY "seller_sequences_definer_insert" ON "seller_sequences" FOR INSERT TO migrator WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY "seller_sequences_definer_update" ON "seller_sequences" FOR UPDATE TO migrator USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY "orders_party_select" ON "orders" FOR SELECT
  USING ("seller_id" = nullif(current_setting('app.business_id', true), '')::uuid
      OR "buyer_id" = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "orders_buyer_insert" ON "orders" FOR INSERT
  WITH CHECK ("buyer_id" = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "orders_platform_select" ON "orders" FOR SELECT
  USING (current_setting('app.is_platform', true) = 'true');
--> statement-breakpoint
-- Alıcı bildirim alıcılarını (DEFINER) ve arşiv tetikleyicisi iletişim alanlarını çözer.
CREATE POLICY "orders_definer_select" ON "orders" FOR SELECT TO migrator USING (true);
--> statement-breakpoint
CREATE POLICY "orders_definer_archive" ON "orders" FOR UPDATE TO migrator USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY "order_items_party_select" ON "order_items" FOR SELECT
  USING ("seller_id" = nullif(current_setting('app.business_id', true), '')::uuid
      OR "buyer_id" = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "order_items_buyer_insert" ON "order_items" FOR INSERT
  WITH CHECK ("buyer_id" = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "order_items_platform_select" ON "order_items" FOR SELECT
  USING (current_setting('app.is_platform', true) = 'true');
--> statement-breakpoint
CREATE POLICY "order_status_history_party_select" ON "order_status_history" FOR SELECT
  USING ("seller_id" = nullif(current_setting('app.business_id', true), '')::uuid
      OR "buyer_id" = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "order_status_history_party_insert" ON "order_status_history" FOR INSERT
  WITH CHECK ("seller_id" = nullif(current_setting('app.business_id', true), '')::uuid
      OR "buyer_id" = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "order_status_history_platform_select" ON "order_status_history" FOR SELECT
  USING (current_setting('app.is_platform', true) = 'true');
--> statement-breakpoint
-- Guard tetikleyicilerinin sipariş okuması (migrator sahipli, DEFINER değil: çağıranın bağlamıyla
-- çalışır; okuma `orders_party_select` ile).
GRANT SELECT ON TABLE "seller_sequences" TO app_user;
--> statement-breakpoint
GRANT SELECT, INSERT ON TABLE "orders" TO app_user;
--> statement-breakpoint
GRANT SELECT, INSERT ON TABLE "order_items" TO app_user;
--> statement-breakpoint
GRANT SELECT, INSERT ON TABLE "order_status_history" TO app_user;
--> statement-breakpoint
GRANT SELECT ON TABLE "seller_sequences" TO readonly;
--> statement-breakpoint
GRANT SELECT ON TABLE "orders" TO readonly;
--> statement-breakpoint
GRANT SELECT ON TABLE "order_items" TO readonly;
--> statement-breakpoint
GRANT SELECT ON TABLE "order_status_history" TO readonly;
--> statement-breakpoint
-- 3) Guard'lar (R44 ikinci savunma; birincisi `OrderStateMachine` + servis). Eklemede bağlam alıcı,
--    sipariş `submitted`, bağlantı çiftin aktif bağlantısı, şube alıcının aktif şubesi; satıcı kararı,
--    onay, sevk, teslim, iptal alanları boş. Güncellemede bu adımda yalnız arşiv tetikleyicisi
--    (migrator, bağlam yok) `delivery_snapshot`'u değiştirebilir; durum geçişleri F4.4a'da eklenir.
CREATE FUNCTION "orders_guard"() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_ctx uuid := nullif(current_setting('app.business_id', true), '')::uuid;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF v_ctx IS NULL OR v_ctx IS DISTINCT FROM NEW.buyer_id THEN
      RAISE EXCEPTION 'orders: siparişi yalnız alıcı ekler' USING ERRCODE = '42501';
    END IF;
    IF NEW.status <> 'submitted' THEN
      RAISE EXCEPTION 'orders: yeni sipariş submitted olmalı' USING ERRCODE = '23514';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.connections k
                    WHERE k.id = NEW.connection_id
                      AND k.seller_id = NEW.seller_id
                      AND k.buyer_id = NEW.buyer_id
                      AND k.status = 'active') THEN
      RAISE EXCEPTION 'orders: bağlantı çiftin aktif bağlantısı olmalı' USING ERRCODE = '23514';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.branches b
                    WHERE b.id = NEW.branch_id
                      AND b.business_id = NEW.buyer_id
                      AND b.status = 'active') THEN
      RAISE EXCEPTION 'orders: şube alıcının aktif şubesi olmalı' USING ERRCODE = '23514';
    END IF;
    IF NEW.approved_at IS NOT NULL
       OR NEW.shipped_at IS NOT NULL
       OR NEW.delivered_at IS NOT NULL
       OR NEW.cancelled_at IS NOT NULL
       OR NEW.reject_reason IS NOT NULL
       OR NEW.einvoice_number IS NOT NULL
       OR NEW.auto_confirmed
       OR NEW.seller_decided_by_user_id IS NOT NULL
       OR NEW.created_by_seller_user_id IS NOT NULL THEN
      RAISE EXCEPTION 'orders: yeni siparişte satıcı ve teslim alanları boş olmalı' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  -- UPDATE: F4.3a'da yalnız arşiv tetikleyicisi (migrator sahipli DEFINER) iletişim alanlarını
  -- siler; başka kolon değişmez. `app_user`'a UPDATE izni F4.4a'da gelir.
  IF current_user = 'migrator'
     AND (to_jsonb(NEW) - 'delivery_snapshot' - 'updated_at')
         = (to_jsonb(OLD) - 'delivery_snapshot' - 'updated_at') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'orders: sipariş bu adımda güncellenemez' USING ERRCODE = '42501';
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "orders_guard"() FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER "orders_guard"
  BEFORE INSERT OR UPDATE ON "orders"
  FOR EACH ROW EXECUTE FUNCTION "orders_guard"();
--> statement-breakpoint
-- Satır: yalnız alıcı, yalnız kendi `submitted` ve geçmişi yazılmamış siparişine; ambalaj satırın varyantına ait.
CREATE FUNCTION "order_items_guard"() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_ctx uuid := nullif(current_setting('app.business_id', true), '')::uuid;
BEGIN
  IF v_ctx IS NULL OR v_ctx IS DISTINCT FROM NEW.buyer_id THEN
    RAISE EXCEPTION 'order_items: satırı yalnız alıcı ekler' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.orders o
                  WHERE o.id = NEW.order_id AND o.buyer_id = NEW.buyer_id
                    AND o.status = 'submitted') THEN
    RAISE EXCEPTION 'order_items: satır yalnız submitted siparişe eklenir' USING ERRCODE = '23514';
  END IF;
  -- Satırlar ve toplam tek işlemde (R43/R46): durum geçmişi yazıldıktan sonra satır eklenmez.
  IF EXISTS (SELECT 1 FROM public.order_status_history h WHERE h.order_id = NEW.order_id) THEN
    RAISE EXCEPTION 'order_items: geçmişi olan siparişe satır eklenmez' USING ERRCODE = '23514';
  END IF;
  IF NEW.qty_approved IS NOT NULL OR NEW.lot_no IS NOT NULL OR NEW.expiry_date IS NOT NULL THEN
    RAISE EXCEPTION 'order_items: onay alanları eklemede boş olmalı' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "order_items_guard"() FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER "order_items_guard"
  BEFORE INSERT ON "order_items"
  FOR EACH ROW EXECUTE FUNCTION "order_items_guard"();
--> statement-breakpoint
-- Ambalaj aynı varyantın ambalajı olmalı. Ambalaj satıcının tablosu (alıcı okuyamaz): kontrol
-- migrator sahipli DEFINER yardımcıyla, yalnız boolean döner.
CREATE FUNCTION "order_item_packaging_matches"(p_packaging_id uuid, p_variant_id uuid, p_seller_id uuid)
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT EXISTS (SELECT 1 FROM public.product_packaging pk
                  WHERE pk.id = p_packaging_id AND pk.variant_id = p_variant_id
                    AND pk.seller_id = p_seller_id);
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "order_item_packaging_matches"(uuid, uuid, uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "order_item_packaging_matches"(uuid, uuid, uuid) TO app_user;
--> statement-breakpoint
CREATE FUNCTION "order_items_packaging_guard"() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF NOT public.order_item_packaging_matches(NEW.packaging_id, NEW.variant_id, NEW.seller_id) THEN
    RAISE EXCEPTION 'order_items: ambalaj satırın varyantına ait olmalı' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "order_items_packaging_guard"() FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER "order_items_packaging_guard"
  BEFORE INSERT ON "order_items"
  FOR EACH ROW EXECUTE FUNCTION "order_items_packaging_guard"();
--> statement-breakpoint
-- Durum geçmişi: `to_status` siparişin güncel durumu; ilk satır (`from_status` null) yalnız alıcının
-- `submitted` kaydı ve sipariş başına bir kez. `from_status` dolu kayıt reddedilir (F4.4a/F4.5 açar).
CREATE FUNCTION "order_status_history_guard"() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_ctx uuid := nullif(current_setting('app.business_id', true), '')::uuid;
  v_status text;
BEGIN
  SELECT o.status INTO v_status FROM public.orders o
   WHERE o.id = NEW.order_id AND o.seller_id = NEW.seller_id AND o.buyer_id = NEW.buyer_id;
  IF NOT FOUND OR v_status IS DISTINCT FROM NEW.to_status THEN
    RAISE EXCEPTION 'order_status_history: to_status siparişin güncel durumu olmalı' USING ERRCODE = '23514';
  END IF;
  IF NEW.from_status IS NULL THEN
    IF NEW.to_status <> 'submitted' OR v_ctx IS DISTINCT FROM NEW.buyer_id
       OR NEW.actor_type <> 'user' THEN
      RAISE EXCEPTION 'order_status_history: ilk kayıt alıcının submitted kaydıdır' USING ERRCODE = '23514';
    END IF;
    IF EXISTS (SELECT 1 FROM public.order_status_history h WHERE h.order_id = NEW.order_id) THEN
      RAISE EXCEPTION 'order_status_history: ilk kayıt bir kez yazılır' USING ERRCODE = '23514';
    END IF;
  ELSE
    -- Bu adımda geçiş yok; geçişler F4.4a/F4.5'te kendi taraf kuralıyla açılır.
    RAISE EXCEPTION 'order_status_history: geçiş kaydı bu adımda yazılamaz' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "order_status_history_guard"() FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER "order_status_history_guard"
  BEFORE INSERT ON "order_status_history"
  FOR EACH ROW EXECUTE FUNCTION "order_status_history_guard"();
--> statement-breakpoint
-- 4) Sipariş numarası (V7): çağıran onaylı perakendecinin satıcıyla aktif bağlantısı olmalı; yıl
--    satıcının saat diliminde; satır kilidiyle artar (eşzamanlı gönderimde tekil, boşluksuz olması
--    şart değil). Biçim `YYYY-NNNNNN` (altı haneyi aşınca uzar).
CREATE FUNCTION "order_next_number"(p_seller_id uuid, p_now timestamptz)
  RETURNS text
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_buyer uuid;
  v_tz text;
  v_year smallint;
  v_value integer;
BEGIN
  v_buyer := public.connection_assert_buyer_caller('order_next_number');
  IF p_seller_id IS NULL OR p_now IS NULL THEN
    RAISE EXCEPTION 'order_next_number: geçersiz parametre' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.connections k
                  WHERE k.seller_id = p_seller_id AND k.buyer_id = v_buyer AND k.status = 'active') THEN
    RAISE EXCEPTION 'order_next_number: satıcıyla aktif bağlantı yok' USING ERRCODE = '42501';
  END IF;
  SELECT b.timezone INTO v_tz FROM public.businesses b WHERE b.id = p_seller_id;
  v_year := extract(year FROM p_now AT TIME ZONE v_tz)::smallint;

  INSERT INTO public.seller_sequences AS s (seller_id, kind, year, next_value)
  VALUES (p_seller_id, 'order', v_year, 2)
  ON CONFLICT (seller_id, kind, year) DO UPDATE SET next_value = s.next_value + 1
  RETURNING s.next_value - 1 INTO v_value;

  RETURN v_year::text || '-' || CASE WHEN v_value < 1000000 THEN lpad(v_value::text, 6, '0')
                                      ELSE v_value::text END;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "order_next_number"(uuid, timestamptz) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "order_next_number"(uuid, timestamptz) TO app_user;
--> statement-breakpoint
-- 5) "Yeni sipariş" bildiriminin alıcıları (US-054): siparişin satıcısında `orders.approve` izinli
--    rolü olan aktif üyeler. Yalnız siparişin alıcısı, yalnız `submitted` sipariş; yalnız kimlik.
CREATE FUNCTION "order_submitted_recipients"(p_order_id uuid)
  RETURNS TABLE (user_id uuid)
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_buyer uuid;
BEGIN
  v_buyer := public.connection_assert_buyer_caller('order_submitted_recipients');

  RETURN QUERY
  SELECT DISTINCT m.user_id
    FROM public.orders o
    JOIN public.memberships m ON m.business_id = o.seller_id AND m.status = 'active'
    JOIN public.role_permissions rp
      ON rp.role_id = m.role_id AND rp.permission_code = 'orders.approve'
   WHERE o.id = p_order_id
     AND o.buyer_id = v_buyer
     AND o.status = 'submitted'
   ORDER BY m.user_id;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "order_submitted_recipients"(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "order_submitted_recipients"(uuid) TO app_user;
--> statement-breakpoint
-- 6) "Geçmiş" (R52, US-027 AC5): siparişi olan perakendeci kalıcı silinmez, arşivlenir. Gövde 0030
--    ile aynı + `orders`. `dormant_eligible` siparişli hesabı açıkça dışlar (bağlantı koşulu zaten
--    dışlıyor; kural tek yerde okunabilsin).
CREATE OR REPLACE FUNCTION "business_has_history"(p_business_id uuid) RETURNS boolean
  LANGUAGE sql
  STABLE
  SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT EXISTS (SELECT 1 FROM public.connections x WHERE x.buyer_id = p_business_id)
      OR EXISTS (SELECT 1 FROM public.connection_requests x WHERE x.buyer_id = p_business_id)
      OR EXISTS (SELECT 1 FROM public.blocks x WHERE x.buyer_id = p_business_id)
      OR EXISTS (SELECT 1 FROM public.orders x WHERE x.buyer_id = p_business_id);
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
  );
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "dormant_eligible"(uuid) FROM PUBLIC;
--> statement-breakpoint
-- 7) R52, R53 (K2 = A): arşivlenen perakendecinin siparişlerinde iletişim adı ve telefonu silinir;
--    şube adı, adres ve konum kalır (teslim ve belge geçmişi için).
CREATE FUNCTION "businesses_archived_strip_order_contacts"() RETURNS trigger
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  UPDATE public.orders
     SET delivery_snapshot = delivery_snapshot - 'contactName' - 'contactPhone'
   WHERE buyer_id = NEW.id
     AND (delivery_snapshot ? 'contactName' OR delivery_snapshot ? 'contactPhone');
  RETURN NULL;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "businesses_archived_strip_order_contacts"() FROM PUBLIC;
--> statement-breakpoint
-- D6 kuralı (bütün DEFINER fonksiyonları app_user çalıştırır); tetikleyici fonksiyonu doğrudan çağrılamaz.
GRANT EXECUTE ON FUNCTION "businesses_archived_strip_order_contacts"() TO app_user;
--> statement-breakpoint
CREATE TRIGGER "businesses_archived_strip_order_contacts"
  AFTER UPDATE OF "status" ON "businesses"
  FOR EACH ROW
  WHEN (NEW.status = 'archived' AND OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION "businesses_archived_strip_order_contacts"();
