-- F4.6a sipariş listesi ve detay (kart docs/tasks/F4.6a.md; data-model §`orders`; R50, R53; V11).
-- Elle yazılmış migration (tablo değişikliği yok).
--
-- 1) `buyer_visible_products` + `p_purchased_branch` (V11, US-032 AC2 "daha önce aldıklarım"): dolu
--    ise yalnız çağıran perakendecinin o şubesinin `approved` ve sonraki durumdaki siparişlerinde
--    onaylanan miktarı 0'dan büyük satırı olan varyantlar. Sipariş satırları `*_party_select`
--    politikasıyla (app.business_id = alıcı) okunur; ayrıca `o.buyer_id = v_buyer` aranır. Gövdenin
--    geri kalanı 0046 ile aynı; kolon listesi değişmez. Şube doğrulaması çağıranda (`assertBranchTx`).
DROP FUNCTION "buyer_visible_products"(uuid[], uuid, uuid, text, timestamptz, boolean, timestamptz, uuid, int, uuid[], boolean);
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
  p_favorites_only boolean,
  p_purchased_branch uuid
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
     AND (p_purchased_branch IS NULL OR EXISTS (
           SELECT 1 FROM public.order_items oi
             JOIN public.orders o ON o.id = oi.order_id AND o.buyer_id = oi.buyer_id
            WHERE o.buyer_id = v_buyer
              AND o.branch_id = p_purchased_branch
              AND o.status IN ('approved', 'preparing', 'ready_to_ship', 'shipped',
                               'delivered_pending_confirmation', 'disputed', 'delivered')
              AND oi.variant_id = x.variant_id
              AND oi.qty_approved > 0))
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
REVOKE ALL ON FUNCTION "buyer_visible_products"(uuid[], uuid, uuid, text, timestamptz, boolean, timestamptz, uuid, int, uuid[], boolean, uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "buyer_visible_products"(uuid[], uuid, uuid, text, timestamptz, boolean, timestamptz, uuid, int, uuid[], boolean, uuid) TO app_user;
--> statement-breakpoint
-- 2) `order_party_names` (DEFINER): sipariş listesi/detayındaki taraf ünvanları. Yalnız işletme
--    bağlamında (platform değil) ve yalnız çağıranın kendisi ya da çağıranla en az bir ortak siparişi
--    olan işletmeler döner (bağlantı bitse de ad görünür). Yalnız kimlik + ünvan; en çok 100 kimlik.
CREATE FUNCTION "order_party_names"(p_business_ids uuid[])
  RETURNS TABLE (id uuid, legal_name text)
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
    RAISE EXCEPTION 'order_party_names: işletme bağlamı gerekli' USING ERRCODE = '42501';
  END IF;
  IF coalesce(cardinality(p_business_ids), 0) > 100 THEN
    RAISE EXCEPTION 'order_party_names: en fazla 100 kimlik' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  SELECT b.id, b.legal_name
    FROM public.businesses b
   WHERE b.id = ANY (p_business_ids)
     AND (b.id = v_business
          OR EXISTS (SELECT 1 FROM public.orders o
                      WHERE (o.seller_id = v_business AND o.buyer_id = b.id)
                         OR (o.buyer_id = v_business AND o.seller_id = b.id)))
   ORDER BY b.id;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "order_party_names"(uuid[]) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "order_party_names"(uuid[]) TO app_user;
--> statement-breakpoint
-- 3) Kullanıcı kararı F4.6a K1 = A (2026-12-09): `orders.view` `warehouse` kapsamı alır (c4 §5);
--    Depo Sorumlusu şablonu ve şablondan gelen (özel olmayan) Depo Sorumlusu rolleri
--    `orders.view: warehouse` alır; rol izin sürümü artar (önbellek yenilenir). 0048 kalıbı. Boş
--    veritabanında şablon seed'den (kod) gelir.
SELECT set_config('app.is_platform', 'true', true);
--> statement-breakpoint
INSERT INTO "role_template_permissions" ("template_id", "permission_code", "default_scope")
SELECT t.id, 'orders.view', 'warehouse'
  FROM "role_templates" t
 WHERE t.code = 'seller_warehouse'
   AND EXISTS (SELECT 1 FROM "permissions" p WHERE p.code = 'orders.view')
ON CONFLICT DO NOTHING;
--> statement-breakpoint
WITH added AS (
  INSERT INTO "role_permissions" ("role_id", "permission_code", "scope")
  SELECT r.id, 'orders.view', 'warehouse'
    FROM "roles" r
    JOIN "role_templates" t ON t.id = r.source_template_id
   WHERE t.code = 'seller_warehouse'
     AND NOT r.is_custom
     AND EXISTS (SELECT 1 FROM "permissions" p WHERE p.code = 'orders.view')
  ON CONFLICT DO NOTHING
  RETURNING "role_id"
)
UPDATE "roles" SET "permissions_version" = "permissions_version" + 1
 WHERE "id" IN (SELECT DISTINCT "role_id" FROM added);
--> statement-breakpoint
SELECT set_config('app.is_platform', '', true);
