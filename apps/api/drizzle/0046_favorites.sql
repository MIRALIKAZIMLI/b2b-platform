CREATE TABLE "favorites" (
	"buyer_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "favorites_pk" PRIMARY KEY("buyer_id","user_id","product_id")
);
--> statement-breakpoint
CREATE INDEX "favorites_user_idx" ON "favorites" USING btree ("user_id");
--> statement-breakpoint
CREATE INDEX "favorites_product_idx" ON "favorites" USING btree ("product_id");
--> statement-breakpoint
-- ===== Elle eklenen bölüm (F3.14; kart docs/tasks/F3.14.md; data-model §4.12 `favorites`) =====
-- Perakendecinin T tablosu (`buyer_id`). Favori kullanıcıya özeldir: kiracı politikası işletme VE
-- kullanıcı ister (aynı işletmenin başka üyesi görmez). Satıcının ürününe kimlikle başvurur ama ürün
-- yalnız `buyer_product_visible` doğruysa yazılır (R26: görünmeyen ürünün varlığı sızmaz). Bağlantı
-- bitince satır kalır, liste `buyer_visible_products` ile süzüldüğü için görünmez (S1 = A).
ALTER TABLE "favorites" ADD CONSTRAINT "favorites_buyer_id_businesses_id_fk" FOREIGN KEY ("buyer_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "favorites" ADD CONSTRAINT "favorites_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "favorites" ADD CONSTRAINT "favorites_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
COMMENT ON TABLE "favorites" IS 'rls:T';
--> statement-breakpoint
ALTER TABLE "favorites" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "favorites" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON TABLE "favorites" FROM PUBLIC;
--> statement-breakpoint
CREATE POLICY "favorites_tenant" ON "favorites" FOR ALL
  USING ("buyer_id" = nullif(current_setting('app.business_id', true), '')::uuid
         AND "user_id" = nullif(current_setting('app.user_id', true), '')::uuid)
  WITH CHECK ("buyer_id" = nullif(current_setting('app.business_id', true), '')::uuid
              AND "user_id" = nullif(current_setting('app.user_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "favorites_platform_select" ON "favorites" FOR SELECT
  USING (current_setting('app.is_platform', true) = 'true');
--> statement-breakpoint
-- DEFINER okuması (`buyer_visible_products` süzgeci) ve arşiv silmesi için yalnız migrator'a açık.
CREATE POLICY "favorites_definer_select" ON "favorites" FOR SELECT TO migrator USING (true);
--> statement-breakpoint
CREATE POLICY "favorites_definer_archive" ON "favorites" FOR DELETE TO migrator USING (true);
--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON TABLE "favorites" TO app_user;
--> statement-breakpoint
GRANT SELECT ON TABLE "favorites" TO readonly;
--> statement-breakpoint
-- Ürün çağıran perakendeciye görünür mü (favori ekleme ön koşulu). Görünürlüğün tek tanımı
-- `browse_visible_variants` (0044); ürünün herhangi bir görünür varyantı yeterlidir.
CREATE FUNCTION "buyer_product_visible"(p_product_id uuid)
  RETURNS boolean
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_buyer uuid;
BEGIN
  v_buyer := public.connection_assert_buyer_caller('buyer_product_visible');
  RETURN EXISTS (SELECT 1 FROM public.browse_visible_variants(v_buyer) x
                  WHERE x.product_id = p_product_id);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "buyer_product_visible"(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "buyer_product_visible"(uuid) TO app_user;
--> statement-breakpoint
-- `buyer_visible_products` + `p_favorites_only`: doğruysa yalnız çağıran kullanıcının (`app.user_id`)
-- bu işletmedeki favori ürünleri. Gövdenin geri kalanı 0045 ile aynı; kolon listesi değişmez.
DROP FUNCTION "buyer_visible_products"(uuid[], uuid, uuid, text, timestamptz, boolean, timestamptz, uuid, int, uuid[]);
--> statement-breakpoint
CREATE FUNCTION "buyer_visible_products"(
  p_seller_ids uuid[],
  p_category_id uuid,
  p_brand_id uuid,
  p_gtin text,
  p_new_since timestamptz,
  p_in_stock boolean,
  p_after_published timestamptz,
  p_after_variant uuid,
  p_limit int,
  p_variant_ids uuid[],
  p_favorites_only boolean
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
  v_user uuid := nullif(current_setting('app.user_id', true), '')::uuid;
BEGIN
  v_buyer := public.connection_assert_buyer_caller('buyer_visible_products');
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 101 THEN
    RAISE EXCEPTION 'buyer_visible_products: limit 1–101' USING ERRCODE = '22023';
  END IF;
  IF coalesce(cardinality(p_seller_ids), 0) > 50 THEN
    RAISE EXCEPTION 'buyer_visible_products: en fazla 50 satıcı' USING ERRCODE = '22023';
  END IF;
  IF coalesce(cardinality(p_variant_ids), 0) > 101 THEN
    RAISE EXCEPTION 'buyer_visible_products: en fazla 101 varyant' USING ERRCODE = '22023';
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
     AND (p_variant_ids IS NULL OR x.variant_id = ANY (p_variant_ids))
     AND (p_favorites_only IS NOT TRUE OR EXISTS (
           SELECT 1 FROM public.favorites fv
            WHERE fv.buyer_id = v_buyer AND fv.user_id = v_user AND fv.product_id = x.product_id))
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
REVOKE ALL ON FUNCTION "buyer_visible_products"(uuid[], uuid, uuid, text, timestamptz, boolean, timestamptz, uuid, int, uuid[], boolean) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "buyer_visible_products"(uuid[], uuid, uuid, text, timestamptz, boolean, timestamptz, uuid, int, uuid[], boolean) TO app_user;
--> statement-breakpoint
-- R40: arşivlenen perakendecinin favorileri silinir (`customer_prices` deseni, 0039); işletme satırı
-- silinmeden önce FK'yı çözer.
CREATE FUNCTION "businesses_archived_clear_favorites"() RETURNS trigger
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  DELETE FROM public.favorites WHERE buyer_id = NEW.id;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "businesses_archived_clear_favorites"() FROM PUBLIC;
--> statement-breakpoint
-- D6 kuralı (bütün DEFINER fonksiyonları app_user çalıştırır); tetikleyici fonksiyonu doğrudan çağrılamaz.
GRANT EXECUTE ON FUNCTION "businesses_archived_clear_favorites"() TO app_user;
--> statement-breakpoint
CREATE TRIGGER "businesses_archived_clear_favorites"
  AFTER UPDATE OF "status" ON "businesses"
  FOR EACH ROW
  WHEN (NEW.status = 'archived' AND OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION "businesses_archived_clear_favorites"();
