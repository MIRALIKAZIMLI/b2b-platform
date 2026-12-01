ALTER TABLE "product_visibility" ALTER COLUMN "region_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "product_visibility" ADD COLUMN "price_list_id" uuid;--> statement-breakpoint
ALTER TABLE "product_visibility" ADD CONSTRAINT "product_visibility_product_price_list_uq" UNIQUE("product_id","price_list_id");--> statement-breakpoint
ALTER TABLE "product_visibility" ADD CONSTRAINT "product_visibility_target_check" CHECK (("product_visibility"."region_id" is null) <> ("product_visibility"."price_list_id" is null));--> statement-breakpoint
-- ===== Elle eklenen bölüm (F3.12a; kart docs/tasks/F3.12a.md; data-model "Perakendeci ürün listesi") =====
-- Perakendeci satıcının ürün, fiyat ve stok tablolarını yalnız aşağıdaki DEFINER fonksiyonlarıyla okur
-- (R26, R30). Çağıran her zaman bağlamdaki işletmedir (`connection_assert_buyer_caller`); perakendeci
-- kimliği parametre değildir. Görünürlüğün tek tanımı `browse_visible_variants` (kullanıcı kararları
-- S1 = A en küçük satış birimi, S2 = A etkin liste; Müfettiş 26 N5 pasif kategori).
--
-- 1) Fiyat listesi kuralının hedefi aynı satıcının listesi olmalı (başka satıcının listesi yazılamaz).
ALTER TABLE "product_visibility" ADD CONSTRAINT "product_visibility_price_list_fk" FOREIGN KEY ("price_list_id","seller_id") REFERENCES "public"."price_lists"("id","seller_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
-- Liste sıralaması için: satıcının yayındaki ürünleri, en yeni önce.
CREATE INDEX "products_seller_active_published_idx" ON "products" USING btree ("seller_id", "published_at" DESC) WHERE "status" = 'active';
--> statement-breakpoint
-- 2) DEFINER okuması için yalnız migrator'a açık politikalar (perakendeciye doğrudan politika yok).
CREATE POLICY "product_variants_definer_select" ON "product_variants" FOR SELECT TO migrator USING (true);
--> statement-breakpoint
CREATE POLICY "product_packaging_definer_select" ON "product_packaging" FOR SELECT TO migrator USING (true);
--> statement-breakpoint
CREATE POLICY "product_visibility_definer_select" ON "product_visibility" FOR SELECT TO migrator USING (true);
--> statement-breakpoint
CREATE POLICY "product_images_definer_select" ON "product_images" FOR SELECT TO migrator USING (true);
--> statement-breakpoint
CREATE POLICY "price_lists_definer_select" ON "price_lists" FOR SELECT TO migrator USING (true);
--> statement-breakpoint
CREATE POLICY "price_list_items_definer_select" ON "price_list_items" FOR SELECT TO migrator USING (true);
--> statement-breakpoint
CREATE POLICY "tier_prices_definer_select" ON "tier_prices" FOR SELECT TO migrator USING (true);
--> statement-breakpoint
CREATE POLICY "stock_definer_select" ON "stock" FOR SELECT TO migrator USING (true);
--> statement-breakpoint
CREATE POLICY "warehouses_definer_select" ON "warehouses" FOR SELECT TO migrator USING (true);
--> statement-breakpoint
COMMENT ON TABLE "products" IS 'rls:T,D';
--> statement-breakpoint
COMMENT ON TABLE "product_variants" IS 'rls:T,D';
--> statement-breakpoint
COMMENT ON TABLE "product_packaging" IS 'rls:T,D';
--> statement-breakpoint
COMMENT ON TABLE "product_visibility" IS 'rls:T,D';
--> statement-breakpoint
COMMENT ON TABLE "product_images" IS 'rls:T,D';
--> statement-breakpoint
COMMENT ON TABLE "price_lists" IS 'rls:T,D';
--> statement-breakpoint
COMMENT ON TABLE "price_list_items" IS 'rls:T,D';
--> statement-breakpoint
COMMENT ON TABLE "customer_prices" IS 'rls:T,D';
--> statement-breakpoint
COMMENT ON TABLE "tier_prices" IS 'rls:T,D';
--> statement-breakpoint
COMMENT ON TABLE "stock" IS 'rls:T,D';
--> statement-breakpoint
COMMENT ON TABLE "warehouses" IS 'rls:T,D';
--> statement-breakpoint
-- 3) Görünürlüğün tek tanımı (iç yardımcı; DEFINER değil, app_user çalıştıramaz). Yalnız aşağıdaki
--    DEFINER fonksiyonlarının içinden, migrator yetkisiyle çağrılır. Satır = görünür varyant + en küçük
--    satış birimi (S1 = A). Kurallar: aktif bağlantı; satıcı işletmesi aktif ve `seller` onaylı (K1);
--    ürün ve varyant `active`; kategori ve bütün üstleri aktif (N5; derinlik ≤ 3); görünürlük kaydı
--    yoksa herkese, varsa bölge (V8) VEYA etkin fiyat listesi (atanmış aktif liste, yoksa varsayılan; S2 = A).
CREATE FUNCTION "browse_visible_variants"(p_buyer uuid)
  RETURNS TABLE (seller_id uuid, product_id uuid, variant_id uuid, packaging_id uuid, published_at timestamptz)
  LANGUAGE sql
  STABLE
AS $$
  SELECT p.seller_id, p.id, v.id, pk.id, coalesce(p.published_at, p.created_at)
    FROM public.connections k
    JOIN public.businesses sb ON sb.id = k.seller_id AND sb.status = 'active'
    JOIN public.business_capabilities sc
      ON sc.business_id = k.seller_id AND sc.capability = 'seller' AND sc.status = 'approved'
    JOIN public.businesses bb ON bb.id = k.buyer_id
    LEFT JOIN public.seller_profiles sp ON sp.business_id = k.seller_id
    LEFT JOIN public.price_lists al
      ON al.id = k.price_list_id AND al.seller_id = k.seller_id AND al.status = 'active'
    JOIN public.products p ON p.seller_id = k.seller_id AND p.status = 'active'
    JOIN public.categories c1 ON c1.id = p.category_id AND c1.is_active
    LEFT JOIN public.categories c2 ON c2.id = c1.parent_id
    LEFT JOIN public.categories c3 ON c3.id = c2.parent_id
    JOIN public.product_variants v
      ON v.product_id = p.id AND v.seller_id = p.seller_id AND v.status = 'active'
    JOIN LATERAL (
      SELECT pp.id
        FROM public.product_packaging pp
       WHERE pp.variant_id = v.id AND pp.seller_id = v.seller_id AND pp.is_sales_unit
       ORDER BY pp.base_qty, pp.id
       LIMIT 1
    ) pk ON true
   WHERE k.buyer_id = p_buyer
     AND k.status = 'active'
     AND (c1.parent_id IS NULL OR c2.is_active)
     AND (c2.parent_id IS NULL OR c3.is_active)
     AND (
       NOT EXISTS (SELECT 1 FROM public.product_visibility r
                    WHERE r.product_id = p.id AND r.seller_id = p.seller_id)
       OR EXISTS (SELECT 1 FROM public.product_visibility r
                   WHERE r.product_id = p.id AND r.seller_id = p.seller_id
                     AND (r.region_id = bb.region_id
                          OR r.price_list_id = coalesce(al.id, sp.default_price_list_id)))
     )
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "browse_visible_variants"(uuid) FROM PUBLIC;
--> statement-breakpoint
-- 4) Aktif bağlantılı satıcılar: ad, para birimi, stok modu, "Son X" eşiği. Liste kimliği/adı yok.
CREATE FUNCTION "buyer_browse_sellers"()
  RETURNS TABLE (seller_id uuid, legal_name text, currency_code text, stock_mode text,
                 low_stock_display_threshold numeric)
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_buyer uuid;
BEGIN
  v_buyer := public.connection_assert_buyer_caller('buyer_browse_sellers');

  RETURN QUERY
  SELECT b.id,
         b.legal_name,
         coalesce(b.currency_code, co.default_currency)::text,
         coalesce(sp.stock_mode, 'availability'),
         coalesce(sp.low_stock_display_threshold, 5::numeric)
    FROM public.connections k
    JOIN public.businesses b ON b.id = k.seller_id AND b.status = 'active'
    JOIN public.business_capabilities sc
      ON sc.business_id = b.id AND sc.capability = 'seller' AND sc.status = 'approved'
    LEFT JOIN public.countries co ON co.code = b.country_code
    LEFT JOIN public.seller_profiles sp ON sp.business_id = b.id
   WHERE k.buyer_id = v_buyer
     AND k.status = 'active'
   ORDER BY b.id;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "buyer_browse_sellers"() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "buyer_browse_sellers"() TO app_user;
--> statement-breakpoint
-- 5) Görünür varyantlar, süzgeçli ve imleçli (`published_at desc, variant_id desc`). Sabit kolonlar
--    (F3.12a-SCHEMA); fiyat yok. `available_base`: aktif depolarda `on_hand − reserved` toplamı,
--    sayılmamışsa null (V6). `p_in_stock`: `none` hepsi, `availability` işaret, `quantity` ≥ 1 satış birimi.
CREATE FUNCTION "buyer_visible_products"(
  p_seller_ids uuid[],
  p_category_id uuid,
  p_brand_id uuid,
  p_gtin text,
  p_new_since timestamptz,
  p_in_stock boolean,
  p_after_published timestamptz,
  p_after_variant uuid,
  p_limit int
)
  RETURNS TABLE (
    product_id uuid, variant_id uuid, packaging_id uuid, seller_id uuid, published_at timestamptz,
    name jsonb, variant_sku text, attributes jsonb, brand_name text, unit_code text, base_qty numeric,
    min_order_qty numeric, order_multiple numeric, is_available boolean, available_base numeric,
    image_bucket text, image_object_key text
  )
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_buyer uuid;
BEGIN
  v_buyer := public.connection_assert_buyer_caller('buyer_visible_products');
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 101 THEN
    RAISE EXCEPTION 'buyer_visible_products: limit 1–101' USING ERRCODE = '22023';
  END IF;
  IF coalesce(cardinality(p_seller_ids), 0) > 50 THEN
    RAISE EXCEPTION 'buyer_visible_products: en fazla 50 satıcı' USING ERRCODE = '22023';
  END IF;
  IF (p_after_published IS NULL) <> (p_after_variant IS NULL) THEN
    RAISE EXCEPTION 'buyer_visible_products: imleç eksik' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  SELECT x.product_id,
         x.variant_id,
         x.packaging_id,
         x.seller_id,
         x.published_at,
         p.name,
         v.sku,
         v.attributes,
         br.name,
         pk.unit_code,
         pk.base_qty,
         pk.min_order_qty,
         pk.order_multiple,
         v.is_available,
         st.available,
         img.bucket,
         img.object_key
    FROM public.browse_visible_variants(v_buyer) x
    JOIN public.products p ON p.id = x.product_id AND p.seller_id = x.seller_id
    JOIN public.product_variants v ON v.id = x.variant_id AND v.seller_id = x.seller_id
    JOIN public.product_packaging pk ON pk.id = x.packaging_id AND pk.seller_id = x.seller_id
    LEFT JOIN public.seller_profiles sp ON sp.business_id = x.seller_id
    LEFT JOIN public.brands br ON br.id = p.brand_id
    LEFT JOIN LATERAL (
      SELECT sum(s.on_hand - s.reserved) AS available
        FROM public.stock s
        JOIN public.warehouses w
          ON w.id = s.warehouse_id AND w.business_id = s.seller_id AND w.status = 'active'
       WHERE s.seller_id = x.seller_id AND s.variant_id = x.variant_id
      HAVING count(*) > 0
    ) st ON true
    LEFT JOIN LATERAL (
      SELECT f.bucket, f.object_key
        FROM public.product_images i
        JOIN public.files f ON f.id = i.file_id AND f.owner_business_id = i.seller_id
       WHERE i.product_id = x.product_id AND i.seller_id = x.seller_id AND i.status = 'ready'
       ORDER BY i.sort_order, i.id
       LIMIT 1
    ) img ON true
   WHERE (p_seller_ids IS NULL OR x.seller_id = ANY (p_seller_ids))
     AND (p_category_id IS NULL OR p.category_id IN (
           SELECT c.id FROM public.categories c
            WHERE c.id = p_category_id
               OR c.parent_id = p_category_id
               OR c.parent_id IN (SELECT c2.id FROM public.categories c2 WHERE c2.parent_id = p_category_id)))
     AND (p_brand_id IS NULL OR p.brand_id = p_brand_id)
     AND (p_gtin IS NULL
          OR v.gtin = p_gtin
          OR EXISTS (SELECT 1 FROM public.product_packaging g
                      WHERE g.variant_id = v.id AND g.seller_id = v.seller_id AND g.gtin = p_gtin))
     AND (p_new_since IS NULL OR x.published_at >= p_new_since)
     AND (p_in_stock IS NOT TRUE OR CASE coalesce(sp.stock_mode, 'availability')
                                      WHEN 'none' THEN true
                                      WHEN 'availability' THEN v.is_available
                                      ELSE coalesce(st.available, 0) >= pk.base_qty
                                    END)
     AND (p_after_published IS NULL
          OR (x.published_at, x.variant_id) < (p_after_published, p_after_variant))
   ORDER BY x.published_at DESC, x.variant_id DESC
   LIMIT p_limit;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "buyer_visible_products"(uuid[], uuid, uuid, text, timestamptz, boolean, timestamptz, uuid, int) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "buyer_visible_products"(uuid[], uuid, uuid, text, timestamptz, boolean, timestamptz, uuid, int) TO app_user;
--> statement-breakpoint
-- 6) `PriceResolver` girdileri (ADR-0019; hesap uygulamada). Yalnız görünür varyantların satış birimi
--    ambalajları. `kind`: `assigned` (bağlantıya atanmış aktif liste), `default` (varsayılan liste) —
--    `p_now` anında geçerli fiyat; `customer` — yalnız çağıranın geçerli müşteri fiyatı (R30); `tier` —
--    kademeler. Liste kimliği ve adı dönmez (V10).
CREATE FUNCTION "buyer_price_inputs"(p_packaging_ids uuid[], p_now timestamptz)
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
BEGIN
  v_buyer := public.connection_assert_buyer_caller('buyer_price_inputs');
  IF coalesce(cardinality(p_packaging_ids), 0) > 101 THEN
    RAISE EXCEPTION 'buyer_price_inputs: en fazla 101 ambalaj' USING ERRCODE = '22023';
  END IF;
  IF p_now IS NULL THEN
    RAISE EXCEPTION 'buyer_price_inputs: p_now gerekli' USING ERRCODE = '22023';
  END IF;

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
       WHERE cp.seller_id = pk.seller_id AND cp.buyer_id = v_buyer AND cp.packaging_id = pk.id
         AND cp.valid_from <= p_now
       ORDER BY cp.valid_from DESC
       LIMIT 1
    ) c ON true
  UNION ALL
  SELECT pk.id, 'tier'::text, NULL::numeric, NULL::timestamptz, NULL::boolean, NULL::numeric,
         NULL::text, t.min_qty, t.discount_percent
    FROM pk
    JOIN public.tier_prices t ON t.seller_id = pk.seller_id AND t.packaging_id = pk.id
   ORDER BY 1, 2, 8;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "buyer_price_inputs"(uuid[], timestamptz) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "buyer_price_inputs"(uuid[], timestamptz) TO app_user;
