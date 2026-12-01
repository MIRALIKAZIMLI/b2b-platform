-- F3.12a2 ürün arama indeksi (kart docs/tasks/F3.12a2.md; data-model "Ürün arama indeksi"; ADR-0011;
-- US-032 AC3; R26, R27). Tablo ve politika değişmez. Meilisearch `products` indeksi yalnız aday varyant
-- bulur; görünürlük, ad, fiyat ve stok her istekte yine `buyer_visible_products` ile veritabanından gelir.
--
-- 1) Sıralama dizini (Müfettiş #95 notu 2): liste `coalesce(published_at, created_at)` ile sıralanır;
--    dizin aynı ifadeyi taşır.
DROP INDEX "products_seller_active_published_idx";
--> statement-breakpoint
CREATE INDEX "products_seller_active_order_idx" ON "products" USING btree ("seller_id", (coalesce("published_at", "created_at")) DESC) WHERE "status" = 'active';
--> statement-breakpoint
-- 2) `buyer_visible_products` aday kümesiyle: `p_variant_ids` verilirse yalnız bu varyantlardan görünür
--    olanlar döner (en çok 101; arama sırası uygulamada). Gövde 0044 ile aynı; kolon listesi değişmez.
DROP FUNCTION "buyer_visible_products"(uuid[], uuid, uuid, text, timestamptz, boolean, timestamptz, uuid, int);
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
  p_variant_ids uuid[]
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
REVOKE ALL ON FUNCTION "buyer_visible_products"(uuid[], uuid, uuid, text, timestamptz, boolean, timestamptz, uuid, int, uuid[]) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "buyer_visible_products"(uuid[], uuid, uuid, text, timestamptz, boolean, timestamptz, uuid, int, uuid[]) TO app_user;
--> statement-breakpoint
-- 3) İndeks belgeleri (yalnız bağlamsız sistem işlemi: worker tüketicisi ve `search:reindex`;
--    işletme bağlamında 42501). Verilen ürünlerin her varyantı için bir satır; `indexable` = ürün ve
--    varyant `active`. Alanlar sabit: fiyat, stok, müşteri, fiyat listesi, görünürlük kuralı yok
--    (F3.12a2-DOC). `category_path` = kategori ve üstleri (alt kategori süzgeci için).
CREATE FUNCTION "product_search_documents"(p_product_ids uuid[])
  RETURNS TABLE (
    variant_id uuid, product_id uuid, seller_id uuid, indexable boolean, name jsonb,
    brand_id uuid, brand_name text, variant_sku text, attributes jsonb, category_path uuid[]
  )
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  PERFORM public.directory_assert_caller('product_search_documents', true, false);
  IF coalesce(cardinality(p_product_ids), 0) > 1000 THEN
    RAISE EXCEPTION 'product_search_documents: en fazla 1000 ürün' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  SELECT v.id,
         p.id,
         p.seller_id,
         (p.status = 'active' AND v.status = 'active'),
         p.name,
         p.brand_id,
         br.name,
         v.sku,
         v.attributes,
         array_remove(ARRAY[c1.id, c2.id, c3.id], NULL)
    FROM public.products p
    JOIN public.product_variants v ON v.product_id = p.id AND v.seller_id = p.seller_id
    LEFT JOIN public.brands br ON br.id = p.brand_id
    LEFT JOIN public.categories c1 ON c1.id = p.category_id
    LEFT JOIN public.categories c2 ON c2.id = c1.parent_id
    LEFT JOIN public.categories c3 ON c3.id = c2.parent_id
   WHERE p.id = ANY (p_product_ids)
   ORDER BY p.id, v.id;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "product_search_documents"(uuid[]) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "product_search_documents"(uuid[]) TO app_user;
--> statement-breakpoint
-- 4) Yeniden indeksleme sayfası: `active` ürün kimlikleri, `id` sırasıyla `p_after`'dan sonra en çok
--    `p_limit` (1–1000). Yalnız bağlamsız sistem işlemi.
CREATE FUNCTION "product_search_page"(p_after uuid, p_limit int)
  RETURNS SETOF uuid
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  PERFORM public.directory_assert_caller('product_search_page', true, false);
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 1000 THEN
    RAISE EXCEPTION 'product_search_page: p_limit 1–1000 olmalı' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  SELECT p.id
    FROM public.products p
   WHERE p.status = 'active'
     AND (p_after IS NULL OR p.id > p_after)
   ORDER BY p.id
   LIMIT p_limit;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "product_search_page"(uuid, int) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "product_search_page"(uuid, int) TO app_user;
