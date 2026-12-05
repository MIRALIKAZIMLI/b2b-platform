CREATE TABLE "cart_items" (
	"id" uuid PRIMARY KEY NOT NULL,
	"cart_id" uuid NOT NULL,
	"buyer_id" uuid NOT NULL,
	"seller_id" uuid NOT NULL,
	"packaging_id" uuid NOT NULL,
	"qty" numeric(14, 3) NOT NULL,
	"last_seen_unit_price" numeric(14, 4),
	"added_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "cart_items_cart_packaging_uq" UNIQUE("cart_id","packaging_id"),
	CONSTRAINT "cart_items_qty_check" CHECK ("cart_items"."qty" > 0),
	CONSTRAINT "cart_items_last_seen_price_check" CHECK ("cart_items"."last_seen_unit_price" is null or "cart_items"."last_seen_unit_price" >= 0)
);
--> statement-breakpoint
CREATE TABLE "carts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"buyer_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"submitted_by_user_id" uuid,
	"submitted_at" timestamp with time zone,
	"return_note" text,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "carts_branch_uq" UNIQUE("branch_id"),
	CONSTRAINT "carts_id_buyer_uq" UNIQUE("id","buyer_id"),
	CONSTRAINT "carts_status_check" CHECK ("carts"."status" in ('open', 'pending_approval')),
	CONSTRAINT "carts_return_note_check" CHECK ("carts"."return_note" is null or length("carts"."return_note") <= 500)
);
--> statement-breakpoint
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_cart_fk" FOREIGN KEY ("cart_id","buyer_id") REFERENCES "public"."carts"("id","buyer_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cart_items_packaging_idx" ON "cart_items" USING btree ("packaging_id");--> statement-breakpoint
CREATE INDEX "cart_items_buyer_idx" ON "cart_items" USING btree ("buyer_id");--> statement-breakpoint
-- ===== Elle eklenen bölüm (F4.1a; kart docs/tasks/F4.1a.md; data-model §4.11 `cart`) =====
-- Perakendecinin T tabloları (`buyer_id`). Şube başına tek sepet; şubenin `cart.edit` yetkili bütün
-- üyeleri aynı satırları görür (US-040 AC1). Kalem satıcının ambalajına kimlikle başvurur ama yalnız
-- `buyer_cart_packagings` (DEFINER, görünürlüğün tek tanımı `browse_visible_variants`) doğrularsa
-- yazılır (R42). Sepete fiyat yazılmaz (F4 §6 madde 1); `last_seen_unit_price` yalnız "fiyat
-- değişti" işaretidir (V5). Toptancıya politika yok; platform yalnız okur (check-rls yasak listesi).
--
-- 1) Modüller arası FK'lar. Sepet aynı perakendecinin şubesine bağlı (bileşik FK); kalem satıcının
--    ambalajına bileşik FK ile (satıcı kimliği ambalajınki olmalı). Ambalaj silinirse kalem de silinir.
ALTER TABLE "carts" ADD CONSTRAINT "carts_buyer_id_businesses_id_fk" FOREIGN KEY ("buyer_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "carts" ADD CONSTRAINT "carts_branch_fk" FOREIGN KEY ("buyer_id","branch_id") REFERENCES "public"."branches"("business_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "carts" ADD CONSTRAINT "carts_submitted_by_user_id_users_id_fk" FOREIGN KEY ("submitted_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_seller_id_businesses_id_fk" FOREIGN KEY ("seller_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_packaging_fk" FOREIGN KEY ("packaging_id","seller_id") REFERENCES "public"."product_packaging"("id","seller_id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_added_by_user_id_users_id_fk" FOREIGN KEY ("added_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
-- 2) RLS (T): yalnız kendi işletmesi. FORCE: sahip (migrator) de politikaya tabi.
COMMENT ON TABLE "carts" IS 'rls:T';
--> statement-breakpoint
COMMENT ON TABLE "cart_items" IS 'rls:T';
--> statement-breakpoint
ALTER TABLE "carts" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "carts" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "cart_items" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "cart_items" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON TABLE "carts" FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON TABLE "cart_items" FROM PUBLIC;
--> statement-breakpoint
CREATE POLICY "carts_tenant" ON "carts" FOR ALL
  USING ("buyer_id" = nullif(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK ("buyer_id" = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "carts_platform_select" ON "carts" FOR SELECT
  USING (current_setting('app.is_platform', true) = 'true');
--> statement-breakpoint
CREATE POLICY "cart_items_tenant" ON "cart_items" FOR ALL
  USING ("buyer_id" = nullif(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK ("buyer_id" = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "cart_items_platform_select" ON "cart_items" FOR SELECT
  USING (current_setting('app.is_platform', true) = 'true');
--> statement-breakpoint
-- Arşiv tetikleyicisi ve kalıcı silme (migrator sahipli) için yalnız migrator'a açık politikalar.
CREATE POLICY "carts_definer_select" ON "carts" FOR SELECT TO migrator USING (true);
--> statement-breakpoint
CREATE POLICY "carts_definer_archive" ON "carts" FOR DELETE TO migrator USING (true);
--> statement-breakpoint
CREATE POLICY "cart_items_definer_select" ON "cart_items" FOR SELECT TO migrator USING (true);
--> statement-breakpoint
CREATE POLICY "cart_items_definer_archive" ON "cart_items" FOR DELETE TO migrator USING (true);
--> statement-breakpoint
-- Sepet satırı açılır, durum F4.2a'da değişir; sepet silinmez (kalemler silinir). Kalemde yalnız
-- miktar, son görülen fiyat, ekleyen ve zaman güncellenir (ambalaj/satıcı değişmez).
GRANT SELECT, INSERT ON TABLE "carts" TO app_user;
--> statement-breakpoint
GRANT UPDATE ("status", "submitted_by_user_id", "submitted_at", "return_note", "updated_at") ON TABLE "carts" TO app_user;
--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON TABLE "cart_items" TO app_user;
--> statement-breakpoint
GRANT UPDATE ("qty", "last_seen_unit_price", "added_by_user_id", "updated_at") ON TABLE "cart_items" TO app_user;
--> statement-breakpoint
GRANT SELECT ON TABLE "carts" TO readonly;
--> statement-breakpoint
GRANT SELECT ON TABLE "cart_items" TO readonly;
--> statement-breakpoint
-- 3) Sepet ambalajları (R42): verilen ambalajlardan çağıran perakendeciye **görünür varyantın satış
--    birimi** olanlar `is_visible = true` (V2: aynı varyantın koli/blok satış birimi de seçilebilir).
--    Görünmeyen ambalaj yalnız çağıranın kendi sepetinde zaten varsa döner (`is_visible = false`; ad
--    ve SKU "artık alınamaz" satırı için, birim kuralı ve stok boş). Sepette olmayan görünmez, satışa
--    kapalı veya olmayan ambalaj satır döndürmez (eklemede 404). Kolon listesi sabit; fiyat yok
--    (fiyat yalnız `buyer_price_inputs`).
CREATE FUNCTION "buyer_cart_packagings"(p_packaging_ids uuid[])
  RETURNS TABLE (
    packaging_id uuid, seller_id uuid, is_visible boolean, product_id uuid, variant_id uuid,
    name jsonb, variant_sku text, attributes jsonb, unit_code text, allows_decimal boolean,
    base_qty numeric, min_order_qty numeric, order_multiple numeric, is_available boolean,
    available_base numeric
  )
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_buyer uuid;
BEGIN
  v_buyer := public.connection_assert_buyer_caller('buyer_cart_packagings');
  IF coalesce(cardinality(p_packaging_ids), 0) > 500 THEN
    RAISE EXCEPTION 'buyer_cart_packagings: en fazla 500 ambalaj' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  WITH vis AS (
    SELECT DISTINCT x.seller_id, x.variant_id FROM public.browse_visible_variants(v_buyer) x
  ),
  rows AS (
    SELECT pk.id AS pid, pk.seller_id AS sid, pk.variant_id AS vid, pk.unit_code AS unit,
           pk.base_qty AS bq, pk.min_order_qty AS moq, pk.order_multiple AS om,
           (vis.variant_id IS NOT NULL AND pk.is_sales_unit) AS visible
      FROM public.product_packaging pk
      LEFT JOIN vis ON vis.variant_id = pk.variant_id AND vis.seller_id = pk.seller_id
     WHERE pk.id = ANY (p_packaging_ids)
  )
  SELECT r.pid,
         r.sid,
         r.visible,
         CASE WHEN r.visible THEN p.id END,
         CASE WHEN r.visible THEN v.id END,
         p.name,
         v.sku,
         CASE WHEN r.visible THEN v.attributes END,
         CASE WHEN r.visible THEN r.unit END,
         CASE WHEN r.visible THEN u.allows_decimal END,
         CASE WHEN r.visible THEN r.bq END,
         CASE WHEN r.visible THEN r.moq END,
         CASE WHEN r.visible THEN r.om END,
         CASE WHEN r.visible THEN v.is_available END,
         CASE WHEN r.visible THEN st.available END
    FROM rows r
    JOIN public.product_variants v ON v.id = r.vid AND v.seller_id = r.sid
    JOIN public.products p ON p.id = v.product_id AND p.seller_id = r.sid
    JOIN public.units u ON u.code = r.unit
    LEFT JOIN LATERAL (
      SELECT sum(s.on_hand - s.reserved) AS available
        FROM public.stock s
        JOIN public.warehouses w
          ON w.id = s.warehouse_id AND w.business_id = s.seller_id AND w.status = 'active'
       WHERE s.seller_id = r.sid AND s.variant_id = r.vid
      HAVING count(*) > 0
    ) st ON true
   WHERE r.visible
      OR EXISTS (SELECT 1 FROM public.cart_items ci
                  WHERE ci.buyer_id = v_buyer AND ci.packaging_id = r.pid)
   ORDER BY r.pid;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "buyer_cart_packagings"(uuid[]) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "buyer_cart_packagings"(uuid[]) TO app_user;
--> statement-breakpoint
-- 4) Sepet grubunun satıcı bilgisi (US-040 AC2): yalnız çağıranla bağlantı kaydı olan satıcılar
--    (rastgele kimlikle tarama yok). `connection_active` = aktif bağlantı + satıcı aktif ve onaylı
--    (`buyer_browse_sellers` koşulu); kredi limiti yalnız aktif bağlantıdan. En az sipariş tutarı ve
--    para birimi satıcının; liste kimliği/adı yok.
CREATE FUNCTION "buyer_cart_sellers"(p_seller_ids uuid[])
  RETURNS TABLE (
    seller_id uuid, legal_name text, currency_code text, stock_mode text,
    low_stock_display_threshold numeric, min_order_amount numeric, connection_active boolean,
    credit_limit numeric
  )
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_buyer uuid;
BEGIN
  v_buyer := public.connection_assert_buyer_caller('buyer_cart_sellers');
  IF coalesce(cardinality(p_seller_ids), 0) > 500 THEN
    RAISE EXCEPTION 'buyer_cart_sellers: en fazla 500 satıcı' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  SELECT b.id,
         b.legal_name,
         coalesce(b.currency_code, co.default_currency)::text,
         coalesce(sp.stock_mode, 'availability'),
         coalesce(sp.low_stock_display_threshold, 5::numeric),
         sp.min_order_amount,
         (ka.id IS NOT NULL AND b.status = 'active' AND sc.business_id IS NOT NULL),
         ka.credit_limit
    FROM public.businesses b
    LEFT JOIN public.countries co ON co.code = b.country_code
    LEFT JOIN public.seller_profiles sp ON sp.business_id = b.id
    LEFT JOIN public.business_capabilities sc
      ON sc.business_id = b.id AND sc.capability = 'seller' AND sc.status = 'approved'
    LEFT JOIN public.connections ka
      ON ka.seller_id = b.id AND ka.buyer_id = v_buyer AND ka.status = 'active'
   WHERE b.id = ANY (p_seller_ids)
     AND EXISTS (SELECT 1 FROM public.connections k WHERE k.seller_id = b.id AND k.buyer_id = v_buyer)
   ORDER BY b.id;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "buyer_cart_sellers"(uuid[]) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "buyer_cart_sellers"(uuid[]) TO app_user;
--> statement-breakpoint
-- 5) R40/R52: arşivlenen perakendecinin sepeti silinir (favori deseni, 0046). `business_purge_rows`
--    önce `archived` yazdığı için şubeler silinmeden FK çözülür; ayrıca aşağıda açıkça silinir.
CREATE FUNCTION "businesses_archived_clear_carts"() RETURNS trigger
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  DELETE FROM public.cart_items WHERE buyer_id = NEW.id;
  DELETE FROM public.carts WHERE buyer_id = NEW.id;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "businesses_archived_clear_carts"() FROM PUBLIC;
--> statement-breakpoint
-- D6 kuralı (bütün DEFINER fonksiyonları app_user çalıştırır); tetikleyici fonksiyonu doğrudan çağrılamaz.
GRANT EXECUTE ON FUNCTION "businesses_archived_clear_carts"() TO app_user;
--> statement-breakpoint
CREATE TRIGGER "businesses_archived_clear_carts"
  AFTER UPDATE OF "status" ON "businesses"
  FOR EACH ROW
  WHEN (NEW.status = 'archived' AND OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION "businesses_archived_clear_carts"();
--> statement-breakpoint
-- `business_purge_rows` (0030 gövdesi aynen + sepet tabloları şubelerden önce; R52, F4 §6 madde 7).
CREATE OR REPLACE FUNCTION "business_purge_rows"(p_business_id uuid)
  RETURNS text[]
  LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_keys text[];
BEGIN
  IF current_setting('app.is_platform', true) IS DISTINCT FROM 'true' OR current_user <> 'migrator' THEN
    RAISE EXCEPTION 'business_purge_rows: yalnız platform bağlamındaki DEFINER fonksiyonu' USING ERRCODE = '42501';
  END IF;
  -- Son admin bekçisi arşivli işletmeyi atlar; logo FK'sı dosyalardan önce çözülür.
  UPDATE public.businesses SET status = 'archived', logo_file_id = NULL WHERE id = p_business_id;
  UPDATE public.users SET last_business_id = NULL WHERE last_business_id = p_business_id;
  DELETE FROM public.notifications WHERE business_id = p_business_id;
  DELETE FROM public.invitations WHERE business_id = p_business_id;
  DELETE FROM public.memberships WHERE business_id = p_business_id;
  DELETE FROM public.roles WHERE business_id = p_business_id;
  DELETE FROM public.cart_items WHERE buyer_id = p_business_id;
  DELETE FROM public.carts WHERE buyer_id = p_business_id;
  DELETE FROM public.branches WHERE business_id = p_business_id;
  DELETE FROM public.warehouses WHERE business_id = p_business_id;
  DELETE FROM public.subscriptions WHERE business_id = p_business_id;
  DELETE FROM public.entitlement_overrides WHERE business_id = p_business_id;
  DELETE FROM public.buyer_profiles WHERE business_id = p_business_id;
  DELETE FROM public.business_privacy WHERE business_id = p_business_id;
  DELETE FROM public.person_data WHERE business_id = p_business_id;
  DELETE FROM public.business_capabilities WHERE business_id = p_business_id;
  WITH removed AS (
    DELETE FROM public.files WHERE owner_business_id = p_business_id RETURNING object_key
  )
  SELECT coalesce(array_agg(object_key ORDER BY object_key), ARRAY[]::text[]) INTO v_keys FROM removed;
  DELETE FROM public.businesses WHERE id = p_business_id;
  RETURN v_keys;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "business_purge_rows"(uuid) FROM PUBLIC;
--> statement-breakpoint
-- 6) Kullanıcı kararı S7 = A (2026-12-04; F1.8a fark 1 kalkar): `cart.edit`, `cart.submit`,
--    `cart.approve`, `orders.cancel_own`, `orders.confirm_delivery` `all` kapsamı alır; perakendeci
--    İşletme Admini şablonu ve var olan perakendeci admin rolleri bu izinleri `all` ile alır (rol
--    izin sürümü artar, önbellek yenilenir). Boş veritabanında şablon seed'den (kod) gelir.
SELECT set_config('app.is_platform', 'true', true);
--> statement-breakpoint
INSERT INTO "role_template_permissions" ("template_id", "permission_code", "default_scope")
SELECT t.id, c.code, 'all'
  FROM "role_templates" t
 CROSS JOIN (VALUES ('cart.edit'), ('cart.submit'), ('cart.approve'), ('orders.cancel_own'),
                    ('orders.confirm_delivery')) AS c(code)
 WHERE t.code = 'buyer_business_admin'
   AND EXISTS (SELECT 1 FROM "permissions" p WHERE p.code = c.code)
ON CONFLICT DO NOTHING;
--> statement-breakpoint
WITH added AS (
  INSERT INTO "role_permissions" ("role_id", "permission_code", "scope")
  SELECT r.id, c.code, 'all'
    FROM "roles" r
   CROSS JOIN (VALUES ('cart.edit'), ('cart.submit'), ('cart.approve'), ('orders.cancel_own'),
                      ('orders.confirm_delivery')) AS c(code)
   WHERE r.is_business_admin AND r.capability = 'buyer'
     AND EXISTS (SELECT 1 FROM "permissions" p WHERE p.code = c.code)
  ON CONFLICT DO NOTHING
  RETURNING "role_id"
)
UPDATE "roles" SET "permissions_version" = "permissions_version" + 1
 WHERE "id" IN (SELECT DISTINCT "role_id" FROM added);
--> statement-breakpoint
SELECT set_config('app.is_platform', '', true);
