-- F3.8 şube fiyatı ve şube indirimi (US-036 AC1–AC2, D3, ADR-0019; data-model §4.9 `customer_prices`,
-- `branch_discounts`; kart docs/tasks/F3.8a.md; kullanıcı kararları S1–S5 = A; R28, R30, R31, R40).
-- Elle eklenen bölüm aşağıda (FK'lar, dizinler, RLS, GRANT, arşiv tetikleyicisi, D fonksiyonu,
-- `branch_discount_matches`, `buyer_price_inputs` yeni sürümü).
CREATE TABLE "branch_discounts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"seller_id" uuid NOT NULL,
	"buyer_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"target" text NOT NULL,
	"brand_id" uuid,
	"category_id" uuid,
	"percent" numeric(5, 2) NOT NULL,
	"valid_from" timestamp with time zone NOT NULL,
	"valid_to" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "branch_discounts_rule_key" UNIQUE NULLS NOT DISTINCT("seller_id","buyer_id","branch_id","target","brand_id","category_id"),
	CONSTRAINT "branch_discounts_target_check" CHECK (("branch_discounts"."target" = 'all' and "branch_discounts"."brand_id" is null and "branch_discounts"."category_id" is null)
        or ("branch_discounts"."target" = 'brand' and "branch_discounts"."brand_id" is not null and "branch_discounts"."category_id" is null)
        or ("branch_discounts"."target" = 'category' and "branch_discounts"."category_id" is not null and "branch_discounts"."brand_id" is null)),
	CONSTRAINT "branch_discounts_percent_check" CHECK ("branch_discounts"."percent" > 0 and "branch_discounts"."percent" <= 100),
	CONSTRAINT "branch_discounts_valid_to_check" CHECK ("branch_discounts"."valid_to" is null or "branch_discounts"."valid_to" > "branch_discounts"."valid_from"),
	CONSTRAINT "branch_discounts_parties_check" CHECK ("branch_discounts"."seller_id" <> "branch_discounts"."buyer_id")
);
--> statement-breakpoint
ALTER TABLE "customer_prices" DROP CONSTRAINT "customer_prices_pk";--> statement-breakpoint
ALTER TABLE "customer_prices" ADD COLUMN "branch_id" uuid;--> statement-breakpoint
ALTER TABLE "customer_prices" ADD CONSTRAINT "customer_prices_key" UNIQUE NULLS NOT DISTINCT("seller_id","buyer_id","branch_id","packaging_id","valid_from");
--> statement-breakpoint
-- ===== Elle eklenen bölüm (F3.8a) =====
-- `customer_prices.branch_id`: dolu = şube fiyatı. Şube perakendecinin şubesi olmalı (bileşik FK
-- `branches(business_id, id)`; FK denetimi RLS dışıdır). Boş = müşteri fiyatı (F3.7a, değişmez).
ALTER TABLE "customer_prices" ADD CONSTRAINT "customer_prices_branch_fk" FOREIGN KEY ("buyer_id","branch_id") REFERENCES "public"."branches"("business_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "branch_discounts" ADD CONSTRAINT "branch_discounts_seller_id_businesses_id_fk" FOREIGN KEY ("seller_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "branch_discounts" ADD CONSTRAINT "branch_discounts_buyer_id_businesses_id_fk" FOREIGN KEY ("buyer_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "branch_discounts" ADD CONSTRAINT "branch_discounts_branch_fk" FOREIGN KEY ("buyer_id","branch_id") REFERENCES "public"."branches"("business_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "branch_discounts" ADD CONSTRAINT "branch_discounts_brand_id_brands_id_fk" FOREIGN KEY ("brand_id") REFERENCES "public"."brands"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "branch_discounts" ADD CONSTRAINT "branch_discounts_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
-- Arşiv silmesi `buyer_id` ile; kiracı sorguları anahtar önekini `(seller_id, buyer_id, branch_id)` kullanır.
CREATE INDEX "branch_discounts_buyer_idx" ON "branch_discounts" USING btree ("buyer_id");
--> statement-breakpoint
COMMENT ON TABLE "branch_discounts" IS 'rls:T';
--> statement-breakpoint
ALTER TABLE "branch_discounts" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "branch_discounts" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON TABLE "branch_discounts" FROM PUBLIC;
--> statement-breakpoint
-- T tablosu (`seller_id`) ama `buyer_id` taşır (R30): kiracı yalnız kendi satırları, platform yalnız
-- okur (R39, `check-rls` PLATFORM_WRITE_FORBIDDEN_TABLES), perakendeciye politika yok (indirim yalnız
-- `buyer_price_inputs` üzerinden çözülmüş fiyatta).
CREATE POLICY "branch_discounts_tenant" ON "branch_discounts" FOR ALL
  USING ("seller_id" = nullif(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK ("seller_id" = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "branch_discounts_platform_select" ON "branch_discounts" FOR SELECT
  USING (current_setting('app.is_platform', true) = 'true');
--> statement-breakpoint
-- DEFINER okuması (`buyer_price_inputs` → `branch_discount_matches`) ve arşiv silmesi için yalnız migrator.
CREATE POLICY "branch_discounts_definer_select" ON "branch_discounts" FOR SELECT TO migrator
  USING (true);
--> statement-breakpoint
CREATE POLICY "branch_discounts_definer_archive" ON "branch_discounts" FOR DELETE TO migrator
  USING (true);
--> statement-breakpoint
-- Hedef, şube ve başlangıç değişmez (silip yeniden oluşturulur); yalnız yüzde ve bitiş güncellenir.
GRANT SELECT, INSERT, DELETE ON TABLE "branch_discounts" TO app_user;
--> statement-breakpoint
GRANT UPDATE ("percent", "valid_to", "updated_at") ON TABLE "branch_discounts" TO app_user;
--> statement-breakpoint
GRANT SELECT ON TABLE "branch_discounts" TO readonly;
--> statement-breakpoint
-- R40: arşivlenen perakendecinin şube indirimleri silinir (şube fiyatları `customer_prices` satırıdır,
-- 0039/0040 tetikleyicisi zaten siler). 0040 ile aynı kilit sırası: aktif bağlantı satırları
-- `FOR NO KEY UPDATE`, sonra silme (yazım bağlantıyı `FOR SHARE` tutar). `business_purge_rows` önce
-- `archived` yazdığı için şubeler silinmeden FK çözülür.
CREATE FUNCTION "businesses_archived_clear_branch_discounts"() RETURNS trigger
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  PERFORM 1 FROM public.connections c
    WHERE c.buyer_id = NEW.id AND c.status = 'active'
    ORDER BY c.id
    FOR NO KEY UPDATE;
  DELETE FROM public.branch_discounts WHERE buyer_id = NEW.id;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "businesses_archived_clear_branch_discounts"() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "businesses_archived_clear_branch_discounts"() TO app_user;
--> statement-breakpoint
CREATE TRIGGER "businesses_archived_clear_branch_discounts"
  AFTER UPDATE OF "status" ON "businesses"
  FOR EACH ROW
  WHEN (NEW.status = 'archived' AND OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION "businesses_archived_clear_branch_discounts"();
--> statement-breakpoint
-- Arşivli perakendeciye indirim yazımı 0040 bekçisiyle aynı fonksiyonla reddedilir (`55000`).
CREATE TRIGGER "branch_discounts_buyer_guard"
  BEFORE INSERT ON "branch_discounts"
  FOR EACH ROW
  EXECUTE FUNCTION "customer_prices_buyer_guard"();
--> statement-breakpoint
-- R31: toptancı perakendecinin şubelerini yalnız D fonksiyonuyla okur. `branches` T,D olur; yalnız
-- migrator'a açık okuma politikası (`connection_buyer_branches`, `buyer_price_inputs`).
COMMENT ON TABLE "branches" IS 'rls:T,D';
--> statement-breakpoint
CREATE POLICY "branches_definer_select" ON "branches" FOR SELECT TO migrator USING (true);
--> statement-breakpoint
-- Çağıran onaylı, aktif toptancı ve perakendeciyle **aktif bağlantısı** var: o perakendecinin şubeleri,
-- yalnız kimlik, ad, bölge ve durum (F2 ortak kural 4: dönen kolon listesi sabit, şema testi). Bağlantı
-- yoksa boş. Plan hakkı (`feature.branch_pricing`) yazımda servis tarafından denetlenir (S3, S5 = A).
CREATE FUNCTION "connection_buyer_branches"(p_buyer_id uuid)
  RETURNS TABLE (id uuid, name text, region_id uuid, status text)
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_seller uuid := nullif(current_setting('app.business_id', true), '')::uuid;
BEGIN
  PERFORM public.directory_assert_caller('connection_buyer_branches', false, true);
  RETURN QUERY
  SELECT b.id, b.name, b.region_id, b.status
    FROM public.branches b
   WHERE b.business_id = p_buyer_id
     AND EXISTS (SELECT 1 FROM public.connections k
                  WHERE k.seller_id = v_seller AND k.buyer_id = p_buyer_id AND k.status = 'active')
   ORDER BY b.name, b.id;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "connection_buyer_branches"(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "connection_buyer_branches"(uuid) TO app_user;
--> statement-breakpoint
-- Bir şubeye `p_now` anında uyan indirim kuralları (S1 = A: en büyüğünü çağıran seçer; S2 = A: kategori
-- kuralı alt kategorileri kapsar, derinlik en çok 3). Tek tanım: satıcı açıklaması (`app_user`, RLS
-- yalnız kendi satırları) ve perakendeci fiyatı (`buyer_price_inputs` içinde migrator) aynı fonksiyonu
-- çağırır. SECURITY INVOKER: çağıranın politikalarıyla okur, kendi başına hiçbir şey açmaz.
CREATE FUNCTION "branch_discount_matches"(
  p_seller uuid, p_buyer uuid, p_branch uuid, p_packaging_ids uuid[], p_now timestamptz
)
  RETURNS TABLE (packaging_id uuid, percent numeric)
  LANGUAGE sql
  STABLE
  SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT pp.id, d.percent
    FROM public.product_packaging pp
    JOIN public.product_variants v ON v.id = pp.variant_id AND v.seller_id = pp.seller_id
    JOIN public.products p ON p.id = v.product_id AND p.seller_id = pp.seller_id
    JOIN public.categories c1 ON c1.id = p.category_id
    LEFT JOIN public.categories c2 ON c2.id = c1.parent_id
    JOIN public.branch_discounts d
      ON d.seller_id = pp.seller_id AND d.buyer_id = p_buyer AND d.branch_id = p_branch
     AND d.valid_from <= p_now AND (d.valid_to IS NULL OR d.valid_to > p_now)
     AND (d.target = 'all'
          OR (d.target = 'brand' AND d.brand_id = p.brand_id)
          OR (d.target = 'category' AND d.category_id IN (c1.id, c1.parent_id, c2.parent_id)))
   WHERE pp.seller_id = p_seller AND pp.id = ANY (p_packaging_ids)
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "branch_discount_matches"(uuid, uuid, uuid, uuid[], timestamptz) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "branch_discount_matches"(uuid, uuid, uuid, uuid[], timestamptz) TO app_user;
--> statement-breakpoint
-- `buyer_price_inputs` + `p_branch_id` (F3.12a'daki şube seçimi; kendi şubesi değilse yok sayılır):
-- `customer` artık yalnız `branch_id IS NULL` satırlar; yeni türler `branch` (şube fiyatı, yalnız
-- bağlantıda `branch_pricing_enabled` iken; P4/P5) ve `branch_discount` (uyan her kuralın yüzdesi,
-- `discount_percent` kolonunda; en büyüğü uygulamada seçilir, S1 = A). Kolon listesi değişmez.
DROP FUNCTION "buyer_price_inputs"(uuid[], timestamptz);
--> statement-breakpoint
CREATE FUNCTION "buyer_price_inputs"(p_packaging_ids uuid[], p_now timestamptz, p_branch_id uuid DEFAULT NULL)
  RETURNS TABLE (
    packaging_id uuid, kind text, unit_price numeric, valid_from timestamptz, vat_included boolean,
    vat_rate numeric, currency_code text, min_qty numeric, discount_percent numeric
  )
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_buyer uuid;
  v_branch uuid;
BEGIN
  v_buyer := public.connection_assert_buyer_caller('buyer_price_inputs');
  IF coalesce(cardinality(p_packaging_ids), 0) > 101 THEN
    RAISE EXCEPTION 'buyer_price_inputs: en fazla 101 ambalaj' USING ERRCODE = '22023';
  END IF;
  IF p_now IS NULL THEN
    RAISE EXCEPTION 'buyer_price_inputs: p_now gerekli' USING ERRCODE = '22023';
  END IF;
  SELECT b.id INTO v_branch FROM public.branches b
   WHERE b.id = p_branch_id AND b.business_id = v_buyer AND b.status = 'active';

  RETURN QUERY
  WITH vis AS (
    SELECT DISTINCT x.seller_id, x.variant_id FROM public.browse_visible_variants(v_buyer) x
  ),
  pk AS (
    SELECT pp.id, pp.seller_id
      FROM public.product_packaging pp
      JOIN vis ON vis.variant_id = pp.variant_id AND vis.seller_id = pp.seller_id
     WHERE pp.id = ANY (p_packaging_ids) AND pp.is_sales_unit
  ),
  lists AS (
    SELECT k.seller_id, 'assigned'::text AS kind, al.id AS list_id
      FROM public.connections k
      JOIN public.price_lists al
        ON al.id = k.price_list_id AND al.seller_id = k.seller_id AND al.status = 'active'
     WHERE k.buyer_id = v_buyer AND k.status = 'active'
    UNION ALL
    SELECT k.seller_id, 'default'::text, sp.default_price_list_id
      FROM public.connections k
      JOIN public.seller_profiles sp ON sp.business_id = k.seller_id
     WHERE k.buyer_id = v_buyer AND k.status = 'active' AND sp.default_price_list_id IS NOT NULL
  )
  SELECT pk.id, l.kind, it.unit_price, it.valid_from, pl.vat_included, pl.vat_rate,
         pl.currency_code::text, NULL::numeric, NULL::numeric
    FROM pk
    JOIN lists l ON l.seller_id = pk.seller_id
    JOIN public.price_lists pl ON pl.id = l.list_id AND pl.seller_id = pk.seller_id
    JOIN LATERAL (
      SELECT i.unit_price, i.valid_from
        FROM public.price_list_items i
       WHERE i.price_list_id = l.list_id AND i.packaging_id = pk.id AND i.valid_from <= p_now
       ORDER BY i.valid_from DESC
       LIMIT 1
    ) it ON true
  UNION ALL
  SELECT pk.id, 'customer'::text, c.unit_price, c.valid_from, NULL::boolean, NULL::numeric,
         NULL::text, NULL::numeric, NULL::numeric
    FROM pk
    JOIN LATERAL (
      SELECT cp.unit_price, cp.valid_from
        FROM public.customer_prices cp
       WHERE cp.seller_id = pk.seller_id AND cp.buyer_id = v_buyer AND cp.branch_id IS NULL
         AND cp.packaging_id = pk.id AND cp.valid_from <= p_now
       ORDER BY cp.valid_from DESC
       LIMIT 1
    ) c ON true
  UNION ALL
  SELECT pk.id, 'branch'::text, c.unit_price, c.valid_from, NULL::boolean, NULL::numeric,
         NULL::text, NULL::numeric, NULL::numeric
    FROM pk
    JOIN public.connections k
      ON k.seller_id = pk.seller_id AND k.buyer_id = v_buyer AND k.status = 'active'
     AND k.branch_pricing_enabled
    JOIN LATERAL (
      SELECT cp.unit_price, cp.valid_from
        FROM public.customer_prices cp
       WHERE cp.seller_id = pk.seller_id AND cp.buyer_id = v_buyer AND cp.branch_id = v_branch
         AND cp.packaging_id = pk.id AND cp.valid_from <= p_now
       ORDER BY cp.valid_from DESC
       LIMIT 1
    ) c ON true
   WHERE v_branch IS NOT NULL
  UNION ALL
  SELECT m.packaging_id, 'branch_discount'::text, NULL::numeric, NULL::timestamptz, NULL::boolean,
         NULL::numeric, NULL::text, NULL::numeric, m.percent
    FROM (SELECT DISTINCT pk.seller_id FROM pk) s
    CROSS JOIN LATERAL public.branch_discount_matches(
      s.seller_id, v_buyer, v_branch,
      ARRAY(SELECT pk2.id FROM pk pk2 WHERE pk2.seller_id = s.seller_id), p_now
    ) m
   WHERE v_branch IS NOT NULL
  UNION ALL
  SELECT pk.id, 'tier'::text, NULL::numeric, NULL::timestamptz, NULL::boolean, NULL::numeric,
         NULL::text, t.min_qty, t.discount_percent
    FROM pk
    JOIN public.tier_prices t ON t.seller_id = pk.seller_id AND t.packaging_id = pk.id
   ORDER BY 1, 2, 8, 9;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "buyer_price_inputs"(uuid[], timestamptz, uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "buyer_price_inputs"(uuid[], timestamptz, uuid) TO app_user;
