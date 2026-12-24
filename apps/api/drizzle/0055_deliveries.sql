CREATE TABLE "deliveries" (
	"id" uuid PRIMARY KEY NOT NULL,
	"order_id" uuid NOT NULL,
	"seller_id" uuid NOT NULL,
	"buyer_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"courier_membership_id" uuid,
	"carrier_name" text,
	"tracking_no" text,
	"status" text NOT NULL,
	"assigned_at" timestamp with time zone NOT NULL,
	"departed_at" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	"auto_confirm_at" timestamp with time zone,
	"confirmed_at" timestamp with time zone,
	"location_mismatch" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "deliveries_provider_check" CHECK ("deliveries"."provider" in ('own_courier', 'manual_carrier')),
	CONSTRAINT "deliveries_status_check" CHECK ("deliveries"."status" in ('assigned', 'in_transit', 'delivered_pending', 'confirmed', 'disputed', 'resolved')),
	CONSTRAINT "deliveries_courier_check" CHECK ("deliveries"."provider" <> 'own_courier' or "deliveries"."courier_membership_id" is not null)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "deliveries_order_uq" ON "deliveries" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "deliveries_courier_status_idx" ON "deliveries" USING btree ("courier_membership_id","status");--> statement-breakpoint
CREATE INDEX "deliveries_seller_status_idx" ON "deliveries" USING btree ("seller_id","status","assigned_at");--> statement-breakpoint
CREATE INDEX "deliveries_buyer_idx" ON "deliveries" USING btree ("buyer_id");--> statement-breakpoint
CREATE INDEX "deliveries_auto_confirm_idx" ON "deliveries" USING btree ("auto_confirm_at") WHERE "deliveries"."status" = 'delivered_pending';--> statement-breakpoint
-- F5.1a teslimat çekirdeği (kart docs/tasks/F5.1a.md; data-model §4.13, §4.12; state-machines §3–§4;
-- US-046, US-039 AC3; R57–R59, R68, R71; kullanıcı kararları S1 = A, S7 = A; Mimar V1–V4, V13).
-- Elle yazılan kısım: modüller arası bileşik FK'lar, RLS (P), kolon izinleri, `deliveries_guard`,
-- `orders_guard` / `order_status_history_guard` yeni geçişleri, `stock_movements_order_guard`
-- daraltması (R58), DEFINER'lar. Birinci savunma `DeliveryStateMachine` + `OrderStateMachine` ve
-- servisler; tetikleyiciler ikinci savunmadır. Teslimat siparişe bağlı ticari kayıttır: silme yok.
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_order_fk" FOREIGN KEY ("order_id","seller_id","buyer_id") REFERENCES "public"."orders"("id","seller_id","buyer_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_courier_fk" FOREIGN KEY ("seller_id","courier_membership_id") REFERENCES "public"."memberships"("business_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
COMMENT ON TABLE "deliveries" IS 'rls:P';
--> statement-breakpoint
ALTER TABLE "deliveries" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "deliveries" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "deliveries_party_select" ON "deliveries" FOR SELECT
  USING ("seller_id" = nullif(current_setting('app.business_id', true), '')::uuid
      OR "buyer_id" = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "deliveries_seller_insert" ON "deliveries" FOR INSERT
  WITH CHECK ("seller_id" = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "deliveries_seller_update" ON "deliveries" FOR UPDATE
  USING ("seller_id" = nullif(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK ("seller_id" = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "deliveries_platform_select" ON "deliveries" FOR SELECT
  USING (current_setting('app.is_platform', true) = 'true');
--> statement-breakpoint
-- `delivery_courier_names` (DEFINER, migrator) teslimatı okur.
CREATE POLICY "deliveries_definer_select" ON "deliveries" FOR SELECT TO migrator USING (true);
--> statement-breakpoint
GRANT SELECT, INSERT ON TABLE "deliveries" TO app_user;
--> statement-breakpoint
GRANT UPDATE ("courier_membership_id", "status", "assigned_at", "departed_at", "updated_at") ON TABLE "deliveries" TO app_user;
--> statement-breakpoint
GRANT SELECT ON TABLE "deliveries" TO readonly;
--> statement-breakpoint
-- `ready_to_ship → shipped` (kargocu "Yola çıktım") sevk anını yazar.
GRANT UPDATE ("shipped_at") ON TABLE "orders" TO app_user;
--> statement-breakpoint
-- 1) Atanabilir kargocu (V2, S7 = A): toptancının aktif üyesi ve rolünde `delivery.update_own` var.
--    Rol adına değil izne bakılır. Uygunsa üyeliğin kullanıcısı, değilse null. Yalnız o toptancının
--    bağlamı çağırır (platform ve başka işletme 42501). Guard ve servis aynı kuralı kullanır.
CREATE FUNCTION "delivery_courier_user"(p_seller_id uuid, p_membership_id uuid)
  RETURNS uuid
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_business uuid := nullif(current_setting('app.business_id', true), '')::uuid;
  v_platform boolean := coalesce(nullif(current_setting('app.is_platform', true), ''), 'false') = 'true';
  v_user uuid;
BEGIN
  IF v_platform OR v_business IS NULL OR v_business IS DISTINCT FROM p_seller_id THEN
    RAISE EXCEPTION 'delivery_courier_user: satıcı bağlamı gerekli' USING ERRCODE = '42501';
  END IF;
  SELECT m.user_id INTO v_user
    FROM public.memberships m
   WHERE m.id = p_membership_id
     AND m.business_id = p_seller_id
     AND m.status = 'active'
     AND EXISTS (SELECT 1 FROM public.role_permissions rp
                  WHERE rp.role_id = m.role_id
                    AND rp.permission_code = 'delivery.update_own');
  RETURN v_user;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "delivery_courier_user"(uuid, uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "delivery_courier_user"(uuid, uuid) TO app_user;
--> statement-breakpoint
-- 2) Atama listesi (E2, `GET /deliveries/couriers`): çağıran toptancının uygun kargocuları; yalnız
--    üyelik, kullanıcı kimliği ve ad (telefon dönmez).
CREATE FUNCTION "delivery_couriers"()
  RETURNS TABLE (membership_id uuid, user_id uuid, full_name text)
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_business uuid := nullif(current_setting('app.business_id', true), '')::uuid;
  v_platform boolean := coalesce(nullif(current_setting('app.is_platform', true), ''), 'false') = 'true';
BEGIN
  IF v_platform OR v_business IS NULL THEN
    RAISE EXCEPTION 'delivery_couriers: işletme bağlamı gerekli' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT m.id, m.user_id, u.full_name
    FROM public.memberships m
    JOIN public.users u ON u.id = m.user_id
   WHERE m.business_id = v_business
     AND m.status = 'active'
     AND EXISTS (SELECT 1 FROM public.role_permissions rp
                  WHERE rp.role_id = m.role_id
                    AND rp.permission_code = 'delivery.update_own')
   ORDER BY u.full_name, m.id;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "delivery_couriers"() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "delivery_couriers"() TO app_user;
--> statement-breakpoint
-- 3) Teslimatın kargocu adı (sipariş detayı/listesi, toptancı listesi): çağıran teslimatın tarafıysa
--    (satıcı veya alıcı). Alıcı yalnız adı görür; telefon dönmez. Üye sonradan çıkarılmış olsa da ad
--    döner (geçmiş kaydı). En çok 100 kimlik (22023).
CREATE FUNCTION "delivery_courier_names"(p_delivery_ids uuid[])
  RETURNS TABLE (delivery_id uuid, full_name text)
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_business uuid := nullif(current_setting('app.business_id', true), '')::uuid;
  v_platform boolean := coalesce(nullif(current_setting('app.is_platform', true), ''), 'false') = 'true';
BEGIN
  IF v_platform OR v_business IS NULL THEN
    RAISE EXCEPTION 'delivery_courier_names: işletme bağlamı gerekli' USING ERRCODE = '42501';
  END IF;
  IF coalesce(cardinality(p_delivery_ids), 0) > 100 THEN
    RAISE EXCEPTION 'delivery_courier_names: en çok 100 kimlik' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
  SELECT d.id, u.full_name
    FROM public.deliveries d
    JOIN public.memberships m ON m.id = d.courier_membership_id AND m.business_id = d.seller_id
    JOIN public.users u ON u.id = m.user_id
   WHERE d.id = ANY (p_delivery_ids)
     AND (d.seller_id = v_business OR d.buyer_id = v_business)
   ORDER BY d.id;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "delivery_courier_names"(uuid[]) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "delivery_courier_names"(uuid[]) TO app_user;
--> statement-breakpoint
-- 4) `deliveries_guard` (BEFORE INSERT OR UPDATE; çağıranın bağlamıyla, DEFINER değil). Yalnız
--    siparişin satıcısı (`app.user_id` dolu) yazar. Durum eşleşmesi (state-machines §4) sipariş
--    güncellenmeden önceki durumla denetlenir (servis sırası: teslimat → sipariş):
--      INSERT `→ assigned`: own_courier, sipariş `preparing`, kargocu uygun, sonraki alanlar boş;
--      `assigned → assigned` (V3 yeniden atama): yalnız kargocu ve atama anı; sipariş `ready_to_ship`;
--      `assigned → in_transit` ("Yola çıktım"): yalnız durum ve çıkış anı; sipariş `ready_to_ship`;
--        çağıran kullanıcı teslimatın kargocusu ve kargocu hâlâ uygun (çıkarılan üye yola çıkamaz).
CREATE FUNCTION "deliveries_guard"() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_ctx uuid := nullif(current_setting('app.business_id', true), '')::uuid;
  v_user uuid := nullif(current_setting('app.user_id', true), '')::uuid;
  v_order_status text;
  v_reassign_cols text[] := ARRAY['courier_membership_id', 'assigned_at', 'updated_at'];
  v_depart_cols text[] := ARRAY['status', 'departed_at', 'updated_at'];
BEGIN
  IF v_ctx IS NULL OR v_user IS NULL OR v_ctx IS DISTINCT FROM NEW.seller_id THEN
    RAISE EXCEPTION 'deliveries: teslimatı yalnız satıcısı yazar' USING ERRCODE = '42501';
  END IF;
  SELECT o.status INTO v_order_status FROM public.orders o
   WHERE o.id = NEW.order_id AND o.seller_id = NEW.seller_id AND o.buyer_id = NEW.buyer_id;
  -- Sipariş yoksa (ya da başka tarafların) karar bileşik FK'nin (`23503`).
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.provider <> 'own_courier' OR NEW.status <> 'assigned' THEN
      RAISE EXCEPTION 'deliveries: yeni teslimat own_courier / assigned olmalı' USING ERRCODE = '23514';
    END IF;
    IF NEW.departed_at IS NOT NULL OR NEW.delivered_at IS NOT NULL OR NEW.auto_confirm_at IS NOT NULL
       OR NEW.confirmed_at IS NOT NULL OR NEW.carrier_name IS NOT NULL OR NEW.tracking_no IS NOT NULL
       OR NEW.location_mismatch THEN
      RAISE EXCEPTION 'deliveries: yeni teslimatta sonraki aşama alanları boş olmalı' USING ERRCODE = '23514';
    END IF;
    IF v_order_status <> 'preparing' THEN
      RAISE EXCEPTION 'deliveries: kargocu yalnız hazırlanan siparişe atanır' USING ERRCODE = '23514';
    END IF;
    IF public.delivery_courier_user(NEW.seller_id, NEW.courier_membership_id) IS NULL THEN
      RAISE EXCEPTION 'deliveries: kargocu uygun değil' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status = 'assigned' AND NEW.status = 'assigned' THEN
    IF (to_jsonb(NEW) - v_reassign_cols) <> (to_jsonb(OLD) - v_reassign_cols) THEN
      RAISE EXCEPTION 'deliveries: yeniden atamada yalnız kargocu değişir' USING ERRCODE = '23514';
    END IF;
    IF v_order_status <> 'ready_to_ship' THEN
      RAISE EXCEPTION 'deliveries: teslimat ve sipariş durumu uyuşmuyor' USING ERRCODE = '23514';
    END IF;
    IF public.delivery_courier_user(NEW.seller_id, NEW.courier_membership_id) IS NULL THEN
      RAISE EXCEPTION 'deliveries: kargocu uygun değil' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status = 'assigned' AND NEW.status = 'in_transit' THEN
    IF NEW.departed_at IS NULL
       OR (to_jsonb(NEW) - v_depart_cols) <> (to_jsonb(OLD) - v_depart_cols) THEN
      RAISE EXCEPTION 'deliveries: yola çıkışta yalnız durum ve çıkış anı değişir' USING ERRCODE = '23514';
    END IF;
    IF v_order_status <> 'ready_to_ship' THEN
      RAISE EXCEPTION 'deliveries: teslimat ve sipariş durumu uyuşmuyor' USING ERRCODE = '23514';
    END IF;
    IF public.delivery_courier_user(NEW.seller_id, OLD.courier_membership_id) IS DISTINCT FROM v_user THEN
      RAISE EXCEPTION 'deliveries: yalnız teslimatın kargocusu yola çıkar' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'deliveries: geçersiz teslimat geçişi' USING ERRCODE = '23514';
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "deliveries_guard"() FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER "deliveries_guard"
  BEFORE INSERT OR UPDATE ON "deliveries"
  FOR EACH ROW EXECUTE FUNCTION "deliveries_guard"();
--> statement-breakpoint
-- 5) `orders_guard`: 0053 dalları aynen; satıcı bağlamına iki geçiş eklenir (iptal dalından sonra,
--    karar kolonları denetiminden önce):
--      `preparing → ready_to_ship`: yalnız `status`, `updated_at`; siparişin `assigned` teslimatı var;
--      `ready_to_ship → shipped`: yalnız `status`, `shipped_at` (dolu), `updated_at`; teslimat
--        `in_transit` ve kargocusunun kullanıcısı çağıran.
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
  v_cancel_cols text[] := ARRAY['status', 'cancelled_at', 'updated_at'];
  v_ship_cols text[] := ARRAY['status', 'shipped_at', 'updated_at'];
  v_is_cancel boolean;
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

  v_is_cancel := NEW.status = 'cancelled' AND OLD.status <> 'cancelled';
  IF v_is_cancel
     AND (NEW.cancelled_at IS NULL
          OR (to_jsonb(NEW) - v_cancel_cols) <> (to_jsonb(OLD) - v_cancel_cols)) THEN
    RAISE EXCEPTION 'orders: iptalde yalnız durum ve iptal anı değişir' USING ERRCODE = '23514';
  END IF;

  -- Bağlantı iptali (US-025 AC3): yalnız `connection_cancel_submitted_orders` (migrator).
  IF current_user = 'migrator' THEN
    IF v_is_cancel AND OLD.status = 'submitted'
       AND EXISTS (SELECT 1 FROM public.connections k
                    WHERE k.id = OLD.connection_id AND k.status = 'cancelled') THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'orders: sistem yalnız iptal edilen bağlantının bekleyen siparişini iptal eder' USING ERRCODE = '42501';
  END IF;

  IF v_ctx IS NULL OR v_user IS NULL THEN
    RAISE EXCEPTION 'orders: siparişi yalnız tarafları günceller' USING ERRCODE = '42501';
  END IF;

  -- Perakendeci: yalnız toptancı onayı bekleyen siparişini iptal eder (orders.cancel_own).
  IF v_ctx = OLD.buyer_id AND v_ctx IS DISTINCT FROM OLD.seller_id THEN
    IF v_is_cancel AND OLD.status = 'submitted' THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'orders: alıcı yalnız bekleyen siparişi iptal eder' USING ERRCODE = '42501';
  END IF;

  IF v_ctx IS DISTINCT FROM OLD.seller_id THEN
    RAISE EXCEPTION 'orders: siparişi yalnız satıcısı günceller' USING ERRCODE = '42501';
  END IF;

  -- Satıcı iptali (orders.cancel): onaylanmış veya hazırlanan sipariş.
  IF v_is_cancel THEN
    IF OLD.status IN ('approved', 'preparing') THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'orders: satıcı yalnız onaylı/hazırlanan siparişi iptal eder' USING ERRCODE = '23514';
  END IF;

  -- F5.1a: kargocu atandı (delivery.assign). Teslimat satırı siparişten önce yazılır.
  IF OLD.status = 'preparing' AND NEW.status = 'ready_to_ship' THEN
    IF (to_jsonb(NEW) - 'status' - 'updated_at') <> (to_jsonb(OLD) - 'status' - 'updated_at') THEN
      RAISE EXCEPTION 'orders: sevke hazırda yalnız durum değişir' USING ERRCODE = '23514';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.deliveries d
                    WHERE d.order_id = OLD.id AND d.seller_id = OLD.seller_id
                      AND d.status = 'assigned') THEN
      RAISE EXCEPTION 'orders: sevke hazır siparişin atanmış teslimatı olmalı' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  -- F5.1a: kargocu yola çıktı (delivery.update_own). Teslimat `in_transit` siparişten önce yazılır.
  IF OLD.status = 'ready_to_ship' AND NEW.status = 'shipped' THEN
    IF NEW.shipped_at IS NULL
       OR (to_jsonb(NEW) - v_ship_cols) <> (to_jsonb(OLD) - v_ship_cols) THEN
      RAISE EXCEPTION 'orders: sevkte yalnız durum ve sevk anı değişir' USING ERRCODE = '23514';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.deliveries d
                     JOIN public.memberships m
                       ON m.id = d.courier_membership_id AND m.business_id = d.seller_id
                    WHERE d.order_id = OLD.id AND d.seller_id = OLD.seller_id
                      AND d.status = 'in_transit' AND m.user_id = v_user) THEN
      RAISE EXCEPTION 'orders: siparişi yalnız teslimatın kargocusu sevk eder' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF (to_jsonb(NEW) - v_decision_cols) <> (to_jsonb(OLD) - v_decision_cols) THEN
    RAISE EXCEPTION 'orders: satıcı yalnız karar alanlarını değiştirir' USING ERRCODE = '42501';
  END IF;

  IF OLD.status = 'submitted' AND NEW.status = 'approved' THEN
    IF NEW.approved_at IS NULL
       OR NEW.seller_decided_by_user_id IS DISTINCT FROM v_user
       OR NEW.reject_reason IS NOT NULL
       OR NEW.total > OLD.total
       OR NEW.subtotal > OLD.subtotal
       OR NEW.vat_total > OLD.vat_total THEN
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
-- 6) Durum geçmişi: 0053 kuralları aynen +
--      #117 L1: `(submitted, cancelled)` kullanıcı kaydında gerekçe (not) kırpılmış 1–500 zorunlu;
--      `(preparing, ready_to_ship)`: yazan satıcı, aktör çağıran;
--      `(ready_to_ship, shipped)`: yazan satıcı bağlamı, aktör çağıran (kargocu; sipariş bekçisi
--        kargocuyu zaten denetledi, geçmiş siparişin güncel durumuna bağlı).
CREATE OR REPLACE FUNCTION "order_status_history_guard"() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_ctx uuid := nullif(current_setting('app.business_id', true), '')::uuid;
  v_user uuid := nullif(current_setting('app.user_id', true), '')::uuid;
  v_status text;
  v_connection uuid;
  v_last text;
BEGIN
  SELECT o.status, o.connection_id INTO v_status, v_connection FROM public.orders o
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

  IF NEW.actor_type = 'system' THEN
    IF current_user = 'migrator' AND NEW.actor_user_id IS NULL
       AND (NEW.from_status, NEW.to_status) = ('submitted', 'cancelled')
       AND EXISTS (SELECT 1 FROM public.connections k
                    WHERE k.id = v_connection AND k.status = 'cancelled') THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'order_status_history: sistem kaydı yalnız bağlantı iptalinde' USING ERRCODE = '42501';
  END IF;

  IF (NEW.from_status, NEW.to_status) = ('submitted', 'cancelled') THEN
    IF v_ctx IS DISTINCT FROM NEW.buyer_id OR NEW.actor_user_id IS DISTINCT FROM v_user THEN
      RAISE EXCEPTION 'order_status_history: alıcı iptalini yalnız alıcı yazar' USING ERRCODE = '42501';
    END IF;
    IF NEW.note IS NULL OR char_length(btrim(NEW.note)) NOT BETWEEN 1 AND 500 THEN
      RAISE EXCEPTION 'order_status_history: alıcı iptalinde gerekçe zorunlu' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  IF (NEW.from_status, NEW.to_status) IN (('approved', 'cancelled'), ('preparing', 'cancelled')) THEN
    IF v_ctx IS DISTINCT FROM NEW.seller_id OR NEW.actor_user_id IS DISTINCT FROM v_user THEN
      RAISE EXCEPTION 'order_status_history: satıcı iptalini yalnız satıcı yazar' USING ERRCODE = '42501';
    END IF;
    IF NEW.note IS NULL OR char_length(btrim(NEW.note)) NOT BETWEEN 1 AND 500 THEN
      RAISE EXCEPTION 'order_status_history: satıcı iptalinde gerekçe zorunlu' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  IF (NEW.from_status, NEW.to_status) IN (('submitted', 'approved'), ('submitted', 'rejected'),
                                          ('approved', 'preparing'), ('preparing', 'ready_to_ship'),
                                          ('ready_to_ship', 'shipped')) THEN
    IF v_ctx IS DISTINCT FROM NEW.seller_id OR NEW.actor_user_id IS DISTINCT FROM v_user THEN
      RAISE EXCEPTION 'order_status_history: satıcı geçişini yalnız satıcı yazar' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'order_status_history: geçiş kaydı bu adımda yazılamaz' USING ERRCODE = '23514';
END;
$$;
--> statement-breakpoint
-- 7) R58: siparişe bağlı `ship` yalnız `ready_to_ship` (kargocu yola çıkarken, sipariş güncellenmeden
--    önce) ve `preparing` (F5.5 dış kargo); `approved` kapanır. `reserve` / `release` 0053 ile aynı.
CREATE OR REPLACE FUNCTION "stock_movements_order_guard"() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_status text;
BEGIN
  IF NEW.order_id IS NULL OR NEW.type NOT IN ('reserve', 'release', 'ship') THEN
    RETURN NEW;
  END IF;
  SELECT o.status INTO v_status FROM public.orders o
   WHERE o.id = NEW.order_id AND o.seller_id = NEW.seller_id;
  -- Sipariş yoksa (ya da başka satıcınınsa) karar bileşik FK'nin (`23503`).
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;
  IF (NEW.type = 'reserve' AND v_status <> 'submitted')
     OR (NEW.type = 'release' AND v_status NOT IN ('approved', 'preparing'))
     OR (NEW.type = 'ship' AND v_status NOT IN ('preparing', 'ready_to_ship')) THEN
    RAISE EXCEPTION 'stock_movements: % hareketi sipariş durumuna uymuyor', NEW.type USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
-- 8) V13 (#117 L3): "Sipariş yola çıktı" alıcıları "onaylandı" ile aynı kural (gönderen + şubenin
--    `cart.approve` onaylayıcıları; kapsam dahil). Yalnız siparişin satıcısı; `shipped` da kabul.
CREATE OR REPLACE FUNCTION "order_decision_recipients"(p_order_id uuid)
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
     AND o.status IN ('approved', 'rejected', 'shipped');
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
