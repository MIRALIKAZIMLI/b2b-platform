CREATE TABLE "order_item_changes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"order_item_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"seller_id" uuid NOT NULL,
	"buyer_id" uuid NOT NULL,
	"old_qty" numeric(14, 3) NOT NULL,
	"new_qty" numeric(14, 3) NOT NULL,
	"reason" text,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "order_item_changes_qty_check" CHECK ("order_item_changes"."new_qty" >= 0 and "order_item_changes"."new_qty" < "order_item_changes"."old_qty"),
	CONSTRAINT "order_item_changes_reason_check" CHECK ("order_item_changes"."reason" is null or char_length("order_item_changes"."reason") between 1 and 500)
);
--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_id_order_uq" UNIQUE("id","order_id");--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_id_seller_uq" UNIQUE("id","seller_id");--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "fulfillment_warehouse_id" uuid;--> statement-breakpoint
ALTER TABLE "order_item_changes" ADD CONSTRAINT "order_item_changes_order_fk" FOREIGN KEY ("order_id","seller_id","buyer_id") REFERENCES "public"."orders"("id","seller_id","buyer_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_item_changes" ADD CONSTRAINT "order_item_changes_item_fk" FOREIGN KEY ("order_item_id","order_id") REFERENCES "public"."order_items"("id","order_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "order_item_changes_order_idx" ON "order_item_changes" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "stock_movements_order_idx" ON "stock_movements" USING btree ("seller_id","order_id") WHERE "stock_movements"."order_id" is not null;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_reserve_check" CHECK ("stock_movements"."type" <> 'reserve' or ("stock_movements"."on_hand_delta" = 0 and "stock_movements"."reserved_delta" > 0 and "stock_movements"."order_id" is not null));--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_release_check" CHECK ("stock_movements"."type" <> 'release' or ("stock_movements"."on_hand_delta" = 0 and "stock_movements"."reserved_delta" < 0 and "stock_movements"."order_id" is not null));--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_ship_check" CHECK ("stock_movements"."type" <> 'ship' or ("stock_movements"."on_hand_delta" < 0 and "stock_movements"."reserved_delta" = "stock_movements"."on_hand_delta" and "stock_movements"."order_id" is not null));--> statement-breakpoint
-- ===== Elle eklenen bölüm (F4.4a; kart docs/tasks/F4.4a.md; data-model §4.10, §4.12) =====
-- Toptancı onayı, red, hazırlık (US-043, SF-05) ve stok rezervasyonu (US-039 AC2–AC5, R44, R47,
-- R48). Birinci savunma `OrderStateMachine` + `OrdersService`; guard'lar ikinci savunmadır.
--
-- 1) Modüller arası FK'lar: karşılama deposu satıcının deposu; hareketin siparişi aynı satıcının;
--    değişikliği yapan kullanıcı.
ALTER TABLE "orders" ADD CONSTRAINT "orders_fulfillment_warehouse_fk" FOREIGN KEY ("seller_id","fulfillment_warehouse_id") REFERENCES "public"."warehouses"("business_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_order_fk" FOREIGN KEY ("order_id","seller_id") REFERENCES "public"."orders"("id","seller_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "order_item_changes" ADD CONSTRAINT "order_item_changes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
-- 2) `order_item_changes` (P, yalnız ekleme): satıcı ekler, iki taraf okur, platform yalnız okur.
COMMENT ON TABLE "order_item_changes" IS 'rls:P';
--> statement-breakpoint
ALTER TABLE "order_item_changes" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "order_item_changes" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON TABLE "order_item_changes" FROM PUBLIC;
--> statement-breakpoint
CREATE POLICY "order_item_changes_party_select" ON "order_item_changes" FOR SELECT
  USING ("seller_id" = nullif(current_setting('app.business_id', true), '')::uuid
      OR "buyer_id" = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "order_item_changes_seller_insert" ON "order_item_changes" FOR INSERT
  WITH CHECK ("seller_id" = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "order_item_changes_platform_select" ON "order_item_changes" FOR SELECT
  USING (current_setting('app.is_platform', true) = 'true');
--> statement-breakpoint
GRANT SELECT, INSERT ON TABLE "order_item_changes" TO app_user;
--> statement-breakpoint
GRANT SELECT ON TABLE "order_item_changes" TO readonly;
--> statement-breakpoint
-- 3) Satıcı güncellemesi: yalnız kendi siparişi ve satırı, yalnız karar kolonları (R44).
--    Perakendecinin UPDATE politikası yok (iptal F4.5).
CREATE POLICY "orders_seller_update" ON "orders" FOR UPDATE
  USING ("seller_id" = nullif(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK ("seller_id" = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
GRANT UPDATE ("status", "approved_at", "seller_decided_by_user_id", "reject_reason", "subtotal", "discount_total", "vat_total", "total", "fulfillment_warehouse_id", "updated_at") ON TABLE "orders" TO app_user;
--> statement-breakpoint
CREATE POLICY "order_items_seller_update" ON "order_items" FOR UPDATE
  USING ("seller_id" = nullif(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK ("seller_id" = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
GRANT UPDATE ("qty_approved", "lot_no", "expiry_date") ON TABLE "order_items" TO app_user;
--> statement-breakpoint
-- 4) `orders_guard`: ekleme dalı 0049 ile aynı. Güncelleme: arşiv tetikleyicisi (migrator) aynen;
--    bağlam satıcıysa yalnız üç geçiş ve her geçişin kendi kolonları:
--      submitted → approved : approved_at, karar veren, depo dolu; gerekçe boş; toplamlar artmaz
--      submitted → rejected : gerekçe 1–500, karar veren dolu; onay, depo boş; toplamlar aynı
--      approved  → preparing: yalnız durum
--    Diğer kolonlar değişmez. İptal geçişleri F4.5'te eklenir.
CREATE OR REPLACE FUNCTION "orders_guard"() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_ctx uuid := nullif(current_setting('app.business_id', true), '')::uuid;
  v_user uuid := nullif(current_setting('app.user_id', true), '')::uuid;
  v_decision_cols text[] := ARRAY['status', 'approved_at', 'seller_decided_by_user_id',
    'reject_reason', 'subtotal', 'discount_total', 'vat_total', 'total',
    'fulfillment_warehouse_id', 'updated_at'];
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
       OR NEW.created_by_seller_user_id IS NOT NULL
       OR NEW.fulfillment_warehouse_id IS NOT NULL THEN
      RAISE EXCEPTION 'orders: yeni siparişte satıcı ve teslim alanları boş olmalı' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  -- Arşiv tetikleyicisi (migrator sahipli DEFINER, F4.3a): yalnız iletişim alanları.
  IF current_user = 'migrator'
     AND (to_jsonb(NEW) - 'delivery_snapshot' - 'updated_at')
         = (to_jsonb(OLD) - 'delivery_snapshot' - 'updated_at') THEN
    RETURN NEW;
  END IF;

  IF v_ctx IS NULL OR v_ctx IS DISTINCT FROM OLD.seller_id OR v_user IS NULL THEN
    RAISE EXCEPTION 'orders: siparişi yalnız satıcısı günceller' USING ERRCODE = '42501';
  END IF;
  IF (to_jsonb(NEW) - v_decision_cols) <> (to_jsonb(OLD) - v_decision_cols) THEN
    RAISE EXCEPTION 'orders: satıcı yalnız karar alanlarını değiştirir' USING ERRCODE = '42501';
  END IF;

  IF OLD.status = 'submitted' AND NEW.status = 'approved' THEN
    IF NEW.approved_at IS NULL
       OR NEW.seller_decided_by_user_id IS DISTINCT FROM v_user
       OR NEW.fulfillment_warehouse_id IS NULL
       OR NEW.reject_reason IS NOT NULL
       OR NEW.total > OLD.total
       OR NEW.subtotal > OLD.subtotal
       OR NEW.vat_total > OLD.vat_total
       OR NEW.discount_total > OLD.discount_total THEN
      RAISE EXCEPTION 'orders: onay alanları geçersiz' USING ERRCODE = '23514';
    END IF;
  ELSIF OLD.status = 'submitted' AND NEW.status = 'rejected' THEN
    IF NEW.reject_reason IS NULL
       OR char_length(btrim(NEW.reject_reason)) NOT BETWEEN 1 AND 500
       OR NEW.seller_decided_by_user_id IS DISTINCT FROM v_user
       OR NEW.approved_at IS NOT NULL
       OR NEW.fulfillment_warehouse_id IS NOT NULL
       OR (NEW.subtotal, NEW.discount_total, NEW.vat_total, NEW.total)
          IS DISTINCT FROM (OLD.subtotal, OLD.discount_total, OLD.vat_total, OLD.total) THEN
      RAISE EXCEPTION 'orders: red alanları geçersiz' USING ERRCODE = '23514';
    END IF;
  ELSIF OLD.status = 'approved' AND NEW.status = 'preparing' THEN
    IF (to_jsonb(NEW) - 'status' - 'updated_at') <> (to_jsonb(OLD) - 'status' - 'updated_at') THEN
      RAISE EXCEPTION 'orders: hazırlıkta yalnız durum değişir' USING ERRCODE = '23514';
    END IF;
  ELSE
    RAISE EXCEPTION 'orders: satıcı için geçersiz durum geçişi' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
-- 5) Satır güncellemesi (US-043 AC2, AC4; V13): yalnız satıcı, sipariş hâlâ `submitted` (onay
--    işlemi önce satırları, sonra siparişi yazar); `qty_approved` bir kez yazılır; başka kolon
--    değişmez. `qty_approved ≤ qty_ordered` tablo CHECK'inde.
CREATE FUNCTION "order_items_update_guard"() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_ctx uuid := nullif(current_setting('app.business_id', true), '')::uuid;
BEGIN
  IF v_ctx IS NULL OR v_ctx IS DISTINCT FROM OLD.seller_id THEN
    RAISE EXCEPTION 'order_items: satırı yalnız satıcı günceller' USING ERRCODE = '42501';
  END IF;
  IF (to_jsonb(NEW) - 'qty_approved' - 'lot_no' - 'expiry_date')
     <> (to_jsonb(OLD) - 'qty_approved' - 'lot_no' - 'expiry_date') THEN
    RAISE EXCEPTION 'order_items: yalnız onay alanları değişir' USING ERRCODE = '42501';
  END IF;
  IF OLD.qty_approved IS NOT NULL OR NEW.qty_approved IS NULL THEN
    RAISE EXCEPTION 'order_items: onaylanan miktar bir kez yazılır' USING ERRCODE = '23514';
  END IF;
  IF NEW.lot_no IS NOT NULL AND char_length(NEW.lot_no) NOT BETWEEN 1 AND 64 THEN
    RAISE EXCEPTION 'order_items: lot numarası 1–64 karakter' USING ERRCODE = '23514';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.orders o
                  WHERE o.id = OLD.order_id AND o.seller_id = OLD.seller_id
                    AND o.status = 'submitted') THEN
    RAISE EXCEPTION 'order_items: satır yalnız submitted siparişte güncellenir' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "order_items_update_guard"() FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER "order_items_update_guard"
  BEFORE UPDATE ON "order_items"
  FOR EACH ROW EXECUTE FUNCTION "order_items_update_guard"();
--> statement-breakpoint
-- 6) Değişiklik kaydı: yalnız satıcı, kendi kullanıcısı adına, sipariş `submitted`; önceki miktar
--    satırın istenen miktarı, yeni miktar satıra yazılmış onaylanan miktar (önce satır güncellenir).
CREATE FUNCTION "order_item_changes_guard"() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_ctx uuid := nullif(current_setting('app.business_id', true), '')::uuid;
  v_user uuid := nullif(current_setting('app.user_id', true), '')::uuid;
BEGIN
  IF v_ctx IS NULL OR v_ctx IS DISTINCT FROM NEW.seller_id OR NEW.user_id IS DISTINCT FROM v_user THEN
    RAISE EXCEPTION 'order_item_changes: değişikliği yalnız satıcı kendi adına yazar' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.orders o
                  WHERE o.id = NEW.order_id AND o.seller_id = NEW.seller_id
                    AND o.buyer_id = NEW.buyer_id AND o.status = 'submitted') THEN
    RAISE EXCEPTION 'order_item_changes: yalnız submitted siparişe yazılır' USING ERRCODE = '23514';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.order_items i
                  WHERE i.id = NEW.order_item_id AND i.order_id = NEW.order_id
                    AND i.qty_ordered = NEW.old_qty AND i.qty_approved = NEW.new_qty) THEN
    RAISE EXCEPTION 'order_item_changes: önceki/yeni miktar satırla aynı olmalı' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "order_item_changes_guard"() FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER "order_item_changes_guard"
  BEFORE INSERT ON "order_item_changes"
  FOR EACH ROW EXECUTE FUNCTION "order_item_changes_guard"();
--> statement-breakpoint
-- 7) Durum geçmişi: ilk kayıt 0049 ile aynı. Geçiş kaydı: `from_status` son kaydın `to_status`'u,
--    `to_status` siparişin güncel durumu, çift satıcı geçişleri listesinde, ekleyen satıcı ve aktör
--    işlemi yapan kullanıcı. İptal geçişleri F4.5'te.
CREATE OR REPLACE FUNCTION "order_status_history_guard"() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_ctx uuid := nullif(current_setting('app.business_id', true), '')::uuid;
  v_user uuid := nullif(current_setting('app.user_id', true), '')::uuid;
  v_status text;
  v_last text;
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
    RETURN NEW;
  END IF;

  SELECT h.to_status INTO v_last FROM public.order_status_history h
   WHERE h.order_id = NEW.order_id
   ORDER BY h.created_at DESC, h.id DESC
   LIMIT 1;
  IF v_last IS DISTINCT FROM NEW.from_status THEN
    RAISE EXCEPTION 'order_status_history: from_status son kaydın durumu olmalı' USING ERRCODE = '23514';
  END IF;
  IF (NEW.from_status, NEW.to_status) IN (('submitted', 'approved'), ('submitted', 'rejected'),
                                          ('approved', 'preparing')) THEN
    IF v_ctx IS DISTINCT FROM NEW.seller_id OR NEW.actor_type <> 'user'
       OR NEW.actor_user_id IS DISTINCT FROM v_user THEN
      RAISE EXCEPTION 'order_status_history: satıcı geçişini yalnız satıcı yazar' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'order_status_history: geçiş kaydı bu adımda yazılamaz' USING ERRCODE = '23514';
END;
$$;
--> statement-breakpoint
-- 8) "Sipariş onaylandı / düzenlendi / reddedildi" alıcıları (US-054): siparişi gönderen (hâlâ
--    perakendecinin aktif üyesiyse) + o şubenin onaylayıcıları (`cart.approve` `all` veya bu şubeye
--    `branch`). Yalnız siparişin satıcısı, yalnız `approved` / `rejected` sipariş; yalnız kimlik.
CREATE FUNCTION "order_decision_recipients"(p_order_id uuid)
  RETURNS TABLE (user_id uuid)
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_business uuid := nullif(current_setting('app.business_id', true), '')::uuid;
  v_platform boolean := coalesce(nullif(current_setting('app.is_platform', true), ''), 'false') = 'true';
  v_order public.orders%ROWTYPE;
BEGIN
  IF v_business IS NULL OR v_platform THEN
    RAISE EXCEPTION 'order_decision_recipients: satıcı bağlamı gerekli' USING ERRCODE = '42501';
  END IF;
  SELECT o.* INTO v_order FROM public.orders o
   WHERE o.id = p_order_id AND o.seller_id = v_business
     AND o.status IN ('approved', 'rejected');
  IF NOT FOUND THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT DISTINCT m.user_id
    FROM public.memberships m
   WHERE m.business_id = v_order.buyer_id
     AND m.status = 'active'
     AND (m.user_id = v_order.submitted_by_user_id
          OR EXISTS (SELECT 1 FROM public.role_permissions rp
                      WHERE rp.role_id = m.role_id
                        AND rp.permission_code = 'cart.approve'
                        AND (rp.scope = 'all'
                             OR (rp.scope = 'branch' AND m.branch_id = v_order.branch_id))))
   ORDER BY m.user_id;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "order_decision_recipients"(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "order_decision_recipients"(uuid) TO app_user;
