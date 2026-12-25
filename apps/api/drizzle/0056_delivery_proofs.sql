CREATE TABLE "delivery_attempts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"delivery_id" uuid NOT NULL,
	"seller_id" uuid NOT NULL,
	"buyer_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"note" text,
	"geo_lat" numeric(9, 6),
	"geo_lng" numeric(9, 6),
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "delivery_attempts_reason_check" CHECK ("delivery_attempts"."reason" in ('closed', 'not_reachable', 'refused', 'address_wrong', 'other')),
	CONSTRAINT "delivery_attempts_note_check" CHECK ("delivery_attempts"."note" is null or char_length("delivery_attempts"."note") between 1 and 500),
	CONSTRAINT "delivery_attempts_geo_pair_check" CHECK (("delivery_attempts"."geo_lat" is null) = ("delivery_attempts"."geo_lng" is null))
);
--> statement-breakpoint
CREATE TABLE "delivery_proofs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"delivery_id" uuid NOT NULL,
	"seller_id" uuid NOT NULL,
	"buyer_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"file_id" uuid,
	"geo_lat" numeric(9, 6),
	"geo_lng" numeric(9, 6),
	"distance_m" integer,
	"user_id" uuid,
	"reported_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "delivery_proofs_kind_check" CHECK ("delivery_proofs"."kind" in ('courier_delivered', 'buyer_confirmed', 'auto_confirmed', 'buyer_disputed')),
	CONSTRAINT "delivery_proofs_geo_pair_check" CHECK (("delivery_proofs"."geo_lat" is null) = ("delivery_proofs"."geo_lng" is null)),
	CONSTRAINT "delivery_proofs_distance_check" CHECK ("delivery_proofs"."distance_m" is null or "delivery_proofs"."distance_m" >= 0)
);
--> statement-breakpoint
ALTER TABLE "deliveries" DROP CONSTRAINT "deliveries_status_check";--> statement-breakpoint
ALTER TABLE "deliveries" ADD COLUMN "assigned_by" uuid;--> statement-breakpoint
CREATE INDEX "delivery_attempts_delivery_idx" ON "delivery_attempts" USING btree ("delivery_id","created_at");--> statement-breakpoint
CREATE INDEX "delivery_proofs_delivery_idx" ON "delivery_proofs" USING btree ("delivery_id");--> statement-breakpoint
CREATE UNIQUE INDEX "delivery_proofs_courier_delivered_uq" ON "delivery_proofs" USING btree ("delivery_id") WHERE "delivery_proofs"."kind" = 'courier_delivered';--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_id_parties_uq" UNIQUE("id","seller_id","buyer_id");--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_status_check" CHECK ("deliveries"."status" in ('assigned', 'in_transit', 'delivered_pending', 'confirmed', 'disputed', 'resolved', 'cancelled'));--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_return_check" CHECK ("stock_movements"."type" <> 'return' or ("stock_movements"."on_hand_delta" > 0 and "stock_movements"."reserved_delta" = 0 and "stock_movements"."order_id" is not null));
--> statement-breakpoint
-- F5.2a teslim kanıtı, teslim edilemedi, yoldaki siparişin iptali (kart docs/tasks/F5.2a.md;
-- data-model §4.10, §4.12, §4.13; state-machines §3–§4; US-047; R58–R61, R69, R71; kullanıcı kararı
-- S2 = B; Mimar V5–V8, V13, E1–E6; ADR-0025). Elle yazılan kısım: bileşik FK'lar, RLS (P), kolon
-- izinleri, ekleme bekçileri, `deliveries_guard` / `orders_guard` / `order_status_history_guard` /
-- `stock_movements_order_guard` yeni dalları, DEFINER'lar. Birinci savunma durum makineleri ve
-- servisler; tetikleyiciler ikinci savunmadır. Kanıt ve deneme yalnız eklenir (UPDATE/DELETE yok).
-- 🔒 Konum (geo_lat, geo_lng) kişisel veridir: log/outbox/audit'e girmez; mesafe yalnız toptancıya.
ALTER TABLE "delivery_proofs" ADD CONSTRAINT "delivery_proofs_delivery_fk" FOREIGN KEY ("delivery_id","seller_id","buyer_id") REFERENCES "public"."deliveries"("id","seller_id","buyer_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "delivery_proofs" ADD CONSTRAINT "delivery_proofs_file_fk" FOREIGN KEY ("seller_id","file_id") REFERENCES "public"."files"("owner_business_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "delivery_proofs" ADD CONSTRAINT "delivery_proofs_user_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "delivery_attempts" ADD CONSTRAINT "delivery_attempts_delivery_fk" FOREIGN KEY ("delivery_id","seller_id","buyer_id") REFERENCES "public"."deliveries"("id","seller_id","buyer_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "delivery_attempts" ADD CONSTRAINT "delivery_attempts_user_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_assigned_by_fk" FOREIGN KEY ("assigned_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
-- 1) Kanıt ve deneme (P): taraflar okur, yalnız satıcı (kargocusu) ekler; platform yalnız okur.
COMMENT ON TABLE "delivery_proofs" IS 'rls:P';
--> statement-breakpoint
ALTER TABLE "delivery_proofs" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "delivery_proofs" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "delivery_proofs_party_select" ON "delivery_proofs" FOR SELECT
  USING ("seller_id" = nullif(current_setting('app.business_id', true), '')::uuid
      OR "buyer_id" = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "delivery_proofs_seller_insert" ON "delivery_proofs" FOR INSERT
  WITH CHECK ("seller_id" = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "delivery_proofs_platform_select" ON "delivery_proofs" FOR SELECT
  USING (current_setting('app.is_platform', true) = 'true');
--> statement-breakpoint
CREATE POLICY "delivery_proofs_definer_select" ON "delivery_proofs" FOR SELECT TO migrator USING (true);
--> statement-breakpoint
GRANT SELECT, INSERT ON TABLE "delivery_proofs" TO app_user;
--> statement-breakpoint
GRANT SELECT ON TABLE "delivery_proofs" TO readonly;
--> statement-breakpoint
COMMENT ON TABLE "delivery_attempts" IS 'rls:P';
--> statement-breakpoint
ALTER TABLE "delivery_attempts" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "delivery_attempts" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "delivery_attempts_party_select" ON "delivery_attempts" FOR SELECT
  USING ("seller_id" = nullif(current_setting('app.business_id', true), '')::uuid
      OR "buyer_id" = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "delivery_attempts_seller_insert" ON "delivery_attempts" FOR INSERT
  WITH CHECK ("seller_id" = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "delivery_attempts_platform_select" ON "delivery_attempts" FOR SELECT
  USING (current_setting('app.is_platform', true) = 'true');
--> statement-breakpoint
CREATE POLICY "delivery_attempts_definer_select" ON "delivery_attempts" FOR SELECT TO migrator USING (true);
--> statement-breakpoint
GRANT SELECT, INSERT ON TABLE "delivery_attempts" TO app_user;
--> statement-breakpoint
GRANT SELECT ON TABLE "delivery_attempts" TO readonly;
--> statement-breakpoint
-- 2) Teslimat: teslim anı, otomatik onay anı, konum işareti ve atayan yazılabilir (bekçi dallarıyla).
GRANT UPDATE ("delivered_at", "auto_confirm_at", "location_mismatch", "assigned_by") ON TABLE "deliveries" TO app_user;
--> statement-breakpoint
-- 3) Müfettiş #122 N4: kargocu uygunluğu kullanıcı hesabının da aktif olmasını ister.
CREATE OR REPLACE FUNCTION "delivery_courier_user"(p_seller_id uuid, p_membership_id uuid)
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
    JOIN public.users u ON u.id = m.user_id
   WHERE m.id = p_membership_id
     AND m.business_id = p_seller_id
     AND m.status = 'active'
     AND u.status = 'active'
     AND EXISTS (SELECT 1 FROM public.role_permissions rp
                  WHERE rp.role_id = m.role_id
                    AND rp.permission_code = 'delivery.update_own');
  RETURN v_user;
END;
$$;
--> statement-breakpoint
-- 4) Ekleme bekçileri (BEFORE INSERT; çağıranın bağlamıyla). Bağlam satıcı, yazan kendi adına ve
--    teslimatın (hâlâ uygun) kargocusu, teslimat `in_transit`. Kanıtta fotoğraf satıcının hazır
--    `delivery_photo` dosyası; bu adımda yalnız `courier_delivered` (F5.3a genişletir).
-- 4a) Teslim kanıtı.
CREATE FUNCTION "delivery_proofs_guard"() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_ctx uuid := nullif(current_setting('app.business_id', true), '')::uuid;
  v_user uuid := nullif(current_setting('app.user_id', true), '')::uuid;
  v_delivery public.deliveries%ROWTYPE;
BEGIN
  IF v_ctx IS NULL OR v_user IS NULL OR v_ctx IS DISTINCT FROM NEW.seller_id
     OR NEW.user_id IS DISTINCT FROM v_user THEN
    RAISE EXCEPTION 'delivery_proofs_guard: kaydı yalnız satıcının kargocusu kendi adına yazar' USING ERRCODE = '42501';
  END IF;
  SELECT d.* INTO v_delivery FROM public.deliveries d
   WHERE d.id = NEW.delivery_id AND d.seller_id = NEW.seller_id AND d.buyer_id = NEW.buyer_id;
  -- Teslimat yoksa (ya da başka tarafların) karar bileşik FK'nin (`23503`).
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;
  IF v_delivery.status <> 'in_transit' THEN
    RAISE EXCEPTION 'delivery_proofs_guard: teslimat yolda olmalı' USING ERRCODE = '23514';
  END IF;
  IF public.delivery_courier_user(NEW.seller_id, v_delivery.courier_membership_id) IS DISTINCT FROM v_user THEN
    RAISE EXCEPTION 'delivery_proofs_guard: yalnız teslimatın kargocusu yazar' USING ERRCODE = '42501';
  END IF;
  IF NEW.kind <> 'courier_delivered' THEN
    RAISE EXCEPTION 'delivery_proofs_guard: bu adımda yalnız courier_delivered kanıtı' USING ERRCODE = '23514';
  END IF;
  IF NEW.file_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.files f
                      WHERE f.id = NEW.file_id AND f.owner_business_id = NEW.seller_id
                        AND f.purpose = 'delivery_photo' AND f.status = 'ready') THEN
    RAISE EXCEPTION 'delivery_proofs_guard: fotoğraf satıcının hazır teslim fotoğrafı olmalı' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "delivery_proofs_guard"() FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER "delivery_proofs_guard"
  BEFORE INSERT ON "delivery_proofs"
  FOR EACH ROW EXECUTE FUNCTION "delivery_proofs_guard"();
--> statement-breakpoint
-- 4b) Teslim edilemedi denemesi.
CREATE FUNCTION "delivery_attempts_guard"() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_ctx uuid := nullif(current_setting('app.business_id', true), '')::uuid;
  v_user uuid := nullif(current_setting('app.user_id', true), '')::uuid;
  v_delivery public.deliveries%ROWTYPE;
BEGIN
  IF v_ctx IS NULL OR v_user IS NULL OR v_ctx IS DISTINCT FROM NEW.seller_id
     OR NEW.user_id IS DISTINCT FROM v_user THEN
    RAISE EXCEPTION 'delivery_attempts_guard: kaydı yalnız satıcının kargocusu kendi adına yazar' USING ERRCODE = '42501';
  END IF;
  SELECT d.* INTO v_delivery FROM public.deliveries d
   WHERE d.id = NEW.delivery_id AND d.seller_id = NEW.seller_id AND d.buyer_id = NEW.buyer_id;
  -- Teslimat yoksa (ya da başka tarafların) karar bileşik FK'nin (`23503`).
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;
  IF v_delivery.status <> 'in_transit' THEN
    RAISE EXCEPTION 'delivery_attempts_guard: teslimat yolda olmalı' USING ERRCODE = '23514';
  END IF;
  IF public.delivery_courier_user(NEW.seller_id, v_delivery.courier_membership_id) IS DISTINCT FROM v_user THEN
    RAISE EXCEPTION 'delivery_attempts_guard: yalnız teslimatın kargocusu yazar' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "delivery_attempts_guard"() FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER "delivery_attempts_guard"
  BEFORE INSERT ON "delivery_attempts"
  FOR EACH ROW EXECUTE FUNCTION "delivery_attempts_guard"();
--> statement-breakpoint
-- 5) `deliveries_guard`: F5.1a dalları + atayan (`assigned_by` = çağıran) +
--      `in_transit → delivered_pending`: yalnız durum, teslim anı, otomatik onay anı (> teslim anı),
--        konum işareti; sipariş `shipped`; yazan kargocu; `courier_delivered` kanıtı var;
--      `assigned → cancelled` (sipariş `ready_to_ship`) / `in_transit → cancelled` (sipariş `shipped`,
--        en az bir deneme): yalnız durum (S2 = B; sipariş iptalinden önce).
CREATE OR REPLACE FUNCTION "deliveries_guard"() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_ctx uuid := nullif(current_setting('app.business_id', true), '')::uuid;
  v_user uuid := nullif(current_setting('app.user_id', true), '')::uuid;
  v_order_status text;
  v_reassign_cols text[] := ARRAY['courier_membership_id', 'assigned_at', 'assigned_by', 'updated_at'];
  v_depart_cols text[] := ARRAY['status', 'departed_at', 'updated_at'];
  v_delivered_cols text[] := ARRAY['status', 'delivered_at', 'auto_confirm_at', 'location_mismatch', 'updated_at'];
  v_cancel_cols text[] := ARRAY['status', 'updated_at'];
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
    IF NEW.assigned_by IS DISTINCT FROM v_user THEN
      RAISE EXCEPTION 'deliveries: atayan çağıran kullanıcı olmalı' USING ERRCODE = '23514';
    END IF;
    IF public.delivery_courier_user(NEW.seller_id, NEW.courier_membership_id) IS NULL THEN
      RAISE EXCEPTION 'deliveries: kargocu uygun değil' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status = 'assigned' AND NEW.status = 'assigned' THEN
    IF (to_jsonb(NEW) - v_reassign_cols) <> (to_jsonb(OLD) - v_reassign_cols)
       OR NEW.assigned_by IS DISTINCT FROM v_user THEN
      RAISE EXCEPTION 'deliveries: yeniden atamada yalnız kargocu ve atayan değişir' USING ERRCODE = '23514';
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

  -- F5.2a "Teslim ettim": kanıt önce yazılır; sipariş henüz `shipped`.
  IF OLD.status = 'in_transit' AND NEW.status = 'delivered_pending' THEN
    IF NEW.delivered_at IS NULL OR NEW.auto_confirm_at IS NULL
       OR NEW.auto_confirm_at <= NEW.delivered_at
       OR (to_jsonb(NEW) - v_delivered_cols) <> (to_jsonb(OLD) - v_delivered_cols) THEN
      RAISE EXCEPTION 'deliveries: teslimde yalnız durum, teslim anı, otomatik onay anı ve konum işareti değişir' USING ERRCODE = '23514';
    END IF;
    IF v_order_status <> 'shipped' THEN
      RAISE EXCEPTION 'deliveries: teslimat ve sipariş durumu uyuşmuyor' USING ERRCODE = '23514';
    END IF;
    IF public.delivery_courier_user(NEW.seller_id, OLD.courier_membership_id) IS DISTINCT FROM v_user THEN
      RAISE EXCEPTION 'deliveries: yalnız teslimatın kargocusu teslim eder' USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.delivery_proofs p
                    WHERE p.delivery_id = OLD.id AND p.kind = 'courier_delivered') THEN
      RAISE EXCEPTION 'deliveries: teslimde kanıt kaydı olmalı' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  -- F5.2a (S2 = B): toptancı iptali; teslimat siparişten önce iptal edilir.
  IF NEW.status = 'cancelled' AND OLD.status IN ('assigned', 'in_transit') THEN
    IF (to_jsonb(NEW) - v_cancel_cols) <> (to_jsonb(OLD) - v_cancel_cols) THEN
      RAISE EXCEPTION 'deliveries: iptalde yalnız durum değişir' USING ERRCODE = '23514';
    END IF;
    IF (OLD.status = 'assigned' AND v_order_status <> 'ready_to_ship')
       OR (OLD.status = 'in_transit' AND v_order_status <> 'shipped') THEN
      RAISE EXCEPTION 'deliveries: teslimat ve sipariş durumu uyuşmuyor' USING ERRCODE = '23514';
    END IF;
    IF OLD.status = 'in_transit'
       AND NOT EXISTS (SELECT 1 FROM public.delivery_attempts a WHERE a.delivery_id = OLD.id) THEN
      RAISE EXCEPTION 'deliveries: yoldaki teslimat yalnız teslim edilemedi kaydından sonra iptal edilir' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'deliveries: geçersiz teslimat geçişi' USING ERRCODE = '23514';
END;
$$;
--> statement-breakpoint
-- 6) `orders_guard`: F5.1a dalları + satıcı iptali `ready_to_ship` / `shipped` (teslimat önce
--    `cancelled`) + `shipped → delivered_pending_confirmation` (yalnız durum; teslimat
--    `delivered_pending` ve yazan kargocu).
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
    -- F5.2a (S2 = B): kargocu atanmış / yoldaki sipariş; teslimatı aynı işlemde önce iptal edilmiş olmalı.
    IF OLD.status IN ('ready_to_ship', 'shipped') THEN
      IF NOT EXISTS (SELECT 1 FROM public.deliveries d
                      WHERE d.order_id = OLD.id AND d.seller_id = OLD.seller_id
                        AND d.status = 'cancelled') THEN
        RAISE EXCEPTION 'orders: sevkteki sipariş iptalinde teslimat önce iptal edilmeli' USING ERRCODE = '23514';
      END IF;
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'orders: satıcı bu durumdaki siparişi iptal edemez' USING ERRCODE = '23514';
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

  -- F5.2a: kargocu "Teslim ettim" (delivery.update_own). Teslimat `delivered_pending` önce yazılır.
  IF OLD.status = 'shipped' AND NEW.status = 'delivered_pending_confirmation' THEN
    IF (to_jsonb(NEW) - 'status' - 'updated_at') <> (to_jsonb(OLD) - 'status' - 'updated_at') THEN
      RAISE EXCEPTION 'orders: teslimde yalnız durum değişir' USING ERRCODE = '23514';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.deliveries d
                     JOIN public.memberships m
                       ON m.id = d.courier_membership_id AND m.business_id = d.seller_id
                    WHERE d.order_id = OLD.id AND d.seller_id = OLD.seller_id
                      AND d.status = 'delivered_pending' AND m.user_id = v_user) THEN
      RAISE EXCEPTION 'orders: siparişi yalnız teslimatın kargocusu teslim eder' USING ERRCODE = '42501';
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
-- 7) Durum geçmişi: F5.1a kuralları + `(ready_to_ship|shipped, cancelled)` satıcı iptali (gerekçe
--    zorunlu) + `(shipped, delivered_pending_confirmation)` satıcı bağlamında kargocu.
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
  IF (NEW.from_status, NEW.to_status) IN (('approved', 'cancelled'), ('preparing', 'cancelled'),
                                          ('ready_to_ship', 'cancelled'), ('shipped', 'cancelled')) THEN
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
                                          ('ready_to_ship', 'shipped'),
                                          ('shipped', 'delivered_pending_confirmation')) THEN
    IF v_ctx IS DISTINCT FROM NEW.seller_id OR NEW.actor_user_id IS DISTINCT FROM v_user THEN
      RAISE EXCEPTION 'order_status_history: satıcı geçişini yalnız satıcı yazar' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'order_status_history: geçiş kaydı bu adımda yazılamaz' USING ERRCODE = '23514';
END;
$$;
--> statement-breakpoint
-- 8) Stok: `release` `ready_to_ship`'te de (kargocu atanmış siparişin iptali); `return` yalnız
--    teslim edilemeyen yoldaki siparişte (sipariş `shipped`, teslimat `in_transit`, deneme var) ve
--    depo/varyant başına siparişin `ship` toplamını aşmadan (çift iade yok). Sipariş satırı çağıran
--    tarafından kilitlidir (eşzamanlı iki iptal sırayla).
CREATE OR REPLACE FUNCTION "stock_movements_order_guard"() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_status text;
  v_shipped numeric;
  v_returned numeric;
BEGIN
  IF NEW.order_id IS NULL OR NEW.type NOT IN ('reserve', 'release', 'ship', 'return') THEN
    RETURN NEW;
  END IF;
  SELECT o.status INTO v_status FROM public.orders o
   WHERE o.id = NEW.order_id AND o.seller_id = NEW.seller_id;
  -- Sipariş yoksa (ya da başka satıcınınsa) karar bileşik FK'nin (`23503`).
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;
  IF (NEW.type = 'reserve' AND v_status <> 'submitted')
     OR (NEW.type = 'release' AND v_status NOT IN ('approved', 'preparing', 'ready_to_ship'))
     OR (NEW.type = 'ship' AND v_status NOT IN ('preparing', 'ready_to_ship')) THEN
    RAISE EXCEPTION 'stock_movements: % hareketi sipariş durumuna uymuyor', NEW.type USING ERRCODE = '23514';
  END IF;
  IF NEW.type = 'return' THEN
    IF v_status <> 'shipped'
       OR NOT EXISTS (SELECT 1 FROM public.deliveries d
                       WHERE d.order_id = NEW.order_id AND d.seller_id = NEW.seller_id
                         AND d.status = 'in_transit'
                         AND EXISTS (SELECT 1 FROM public.delivery_attempts a WHERE a.delivery_id = d.id)) THEN
      RAISE EXCEPTION 'stock_movements: return yalnız teslim edilemeyen yoldaki siparişte' USING ERRCODE = '23514';
    END IF;
    SELECT coalesce(-sum(sm.on_hand_delta) FILTER (WHERE sm.type = 'ship'), 0),
           coalesce(sum(sm.on_hand_delta) FILTER (WHERE sm.type = 'return'), 0)
      INTO v_shipped, v_returned
      FROM public.stock_movements sm
     WHERE sm.order_id = NEW.order_id AND sm.seller_id = NEW.seller_id
       AND sm.warehouse_id = NEW.warehouse_id AND sm.variant_id = NEW.variant_id;
    IF v_returned + NEW.on_hand_delta > v_shipped THEN
      RAISE EXCEPTION 'stock_movements: return sevk edilen miktarı aşamaz' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
-- 9) Kanıt fotoğrafı nesnesi (V7; F4.7 `document_file_ref` kalıbı). Fotoğraf toptancının `files`
--    satırıdır; perakendeci onu RLS ile göremez, bu yüzden yalnız buradan ve yalnız çağıran teslimatın
--    tarafıysa. Ad geneldir: F5.3a itiraz fotoğrafı `kind` süzgeciyle aynı fonksiyonu genişletir.
CREATE FUNCTION "delivery_proof_file_ref"(p_delivery_id uuid)
  RETURNS TABLE (bucket text, object_key text)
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
    RAISE EXCEPTION 'delivery_proof_file_ref: işletme bağlamı gerekli' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT f.bucket, f.object_key
    FROM public.delivery_proofs p
    JOIN public.files f ON f.id = p.file_id AND f.owner_business_id = p.seller_id
   WHERE p.delivery_id = p_delivery_id
     AND p.kind = 'courier_delivered'
     AND f.status = 'ready'
     AND f.purpose = 'delivery_photo'
     AND (p.seller_id = v_business OR p.buyer_id = v_business)
   LIMIT 1;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "delivery_proof_file_ref"(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "delivery_proof_file_ref"(uuid) TO app_user;
--> statement-breakpoint
-- 10) V13 (#117 L3): "Teslim edilemedi" alıcıları: toptancının `orders.approve` yetkilileri + son
--     atayan (aktif üyelik). Yalnız teslimatın satıcısı çağırır.
CREATE FUNCTION "delivery_failed_recipients"(p_delivery_id uuid)
  RETURNS TABLE (user_id uuid)
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_business uuid := nullif(current_setting('app.business_id', true), '')::uuid;
  v_platform boolean := coalesce(nullif(current_setting('app.is_platform', true), ''), 'false') = 'true';
  v_delivery public.deliveries%ROWTYPE;
BEGIN
  IF v_business IS NULL OR v_platform THEN
    RAISE EXCEPTION 'delivery_failed_recipients: satıcı bağlamı gerekli' USING ERRCODE = '42501';
  END IF;
  SELECT d.* INTO v_delivery FROM public.deliveries d
   WHERE d.id = p_delivery_id AND d.seller_id = v_business;
  IF NOT FOUND THEN
    RETURN;
  END IF;
  RETURN QUERY
  SELECT DISTINCT m.user_id
    FROM public.memberships m
   WHERE m.business_id = v_delivery.seller_id
     AND m.status = 'active'
     AND (m.user_id = v_delivery.assigned_by
          OR EXISTS (SELECT 1 FROM public.role_permissions rp
                      WHERE rp.role_id = m.role_id
                        AND rp.permission_code = 'orders.approve'))
   ORDER BY m.user_id;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "delivery_failed_recipients"(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "delivery_failed_recipients"(uuid) TO app_user;
--> statement-breakpoint
-- 11) US-047 AC1 (E6): "Teslimatı onaylayın" alıcıları: şubenin `cart.approve` onaylayıcıları (kapsam
--     dahil: `all` ya da bu şube `branch`); siparişi gönderen çalışan ayrıca eklenmez. Yalnız
--     siparişin satıcısı (kargocu) çağırır, sipariş `delivered_pending_confirmation`.
CREATE FUNCTION "order_confirm_recipients"(p_order_id uuid)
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
    RAISE EXCEPTION 'order_confirm_recipients: satıcı bağlamı gerekli' USING ERRCODE = '42501';
  END IF;
  SELECT o.* INTO v_order FROM public.orders o
   WHERE o.id = p_order_id AND o.seller_id = v_business
     AND o.status = 'delivered_pending_confirmation';
  IF NOT FOUND THEN
    RETURN;
  END IF;
  RETURN QUERY
  SELECT DISTINCT m.user_id
    FROM public.memberships m
   WHERE m.business_id = v_order.buyer_id
     AND m.status = 'active'
     AND EXISTS (SELECT 1 FROM public.role_permissions rp
                  WHERE rp.role_id = m.role_id
                    AND rp.permission_code = 'cart.approve'
                    AND (rp.scope = 'all'
                         OR (rp.scope = 'branch' AND m.branch_id = v_order.branch_id)))
   ORDER BY m.user_id;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "order_confirm_recipients"(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "order_confirm_recipients"(uuid) TO app_user;
