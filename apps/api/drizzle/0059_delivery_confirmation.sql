CREATE TABLE "disputes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"delivery_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"seller_id" uuid NOT NULL,
	"buyer_id" uuid NOT NULL,
	"type" text NOT NULL,
	"description" text NOT NULL,
	"file_id" uuid,
	"status" text NOT NULL,
	"opened_by" uuid NOT NULL,
	"resolution_note" text,
	"resolved_by" uuid,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "disputes_type_check" CHECK ("disputes"."type" in ('missing', 'damaged', 'not_received')),
	CONSTRAINT "disputes_status_check" CHECK ("disputes"."status" in ('open', 'accepted', 'rejected')),
	CONSTRAINT "disputes_description_check" CHECK (char_length("disputes"."description") between 1 and 1000 and "disputes"."description" = btrim("disputes"."description")),
	CONSTRAINT "disputes_resolution_note_check" CHECK ("disputes"."resolution_note" is null or char_length("disputes"."resolution_note") between 1 and 1000)
);
--> statement-breakpoint
ALTER TABLE "deliveries" ADD COLUMN "confirm_reminder_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "deliveries" ADD COLUMN "confirm_reminder_sent_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "disputes_order_idx" ON "disputes" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "disputes_seller_status_idx" ON "disputes" USING btree ("seller_id","status");--> statement-breakpoint
CREATE INDEX "disputes_buyer_idx" ON "disputes" USING btree ("buyer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "disputes_order_open_uq" ON "disputes" USING btree ("order_id") WHERE "disputes"."status" = 'open';--> statement-breakpoint
CREATE INDEX "deliveries_confirm_reminder_idx" ON "deliveries" USING btree ("confirm_reminder_at") WHERE "deliveries"."status" = 'delivered_pending' and "deliveries"."confirm_reminder_sent_at" is null;--> statement-breakpoint
-- F5.3a teslim onayı, itiraz, otomatik onay ve cariye borç (kart docs/tasks/F5.3a.md; data-model
-- §4.13 `disputes`, §4.14 `ledger_entries`; state-machines §3–§5; US-048, US-050 AC1; SF-06;
-- R61–R63, R68, R71; kullanıcı kararları S9 = A, K1 = A; Mimar E1–E6 ve ONAYLA şartları). Elle
-- eklenen bölüm. Onay ve otomatik onay **alıcı bağlamında** tek yoldan yazılır (otomatik onayda
-- kullanıcı boş, aktör `system`); birinci savunma `DeliveryConfirmationService`, buradakiler ikinci.
-- 1) `disputes` (P): taraflar okur, yalnız alıcı açar; çözüm kolonları F5.4'e kadar yazılamaz.
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_delivery_parties_fk" FOREIGN KEY ("delivery_id", "seller_id", "buyer_id") REFERENCES "public"."deliveries"("id", "seller_id", "buyer_id");
--> statement-breakpoint
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_order_parties_fk" FOREIGN KEY ("order_id", "seller_id", "buyer_id") REFERENCES "public"."orders"("id", "seller_id", "buyer_id");
--> statement-breakpoint
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_file_owner_fk" FOREIGN KEY ("buyer_id", "file_id") REFERENCES "public"."files"("owner_business_id", "id");
--> statement-breakpoint
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_opened_by_users_id_fk" FOREIGN KEY ("opened_by") REFERENCES "public"."users"("id");
--> statement-breakpoint
COMMENT ON TABLE "disputes" IS 'rls:P';
--> statement-breakpoint
ALTER TABLE "disputes" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "disputes" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "disputes_party_select" ON "disputes" FOR SELECT
  USING ("seller_id" = nullif(current_setting('app.business_id', true), '')::uuid
      OR "buyer_id" = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "disputes_buyer_insert" ON "disputes" FOR INSERT
  WITH CHECK ("buyer_id" = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "disputes_platform_select" ON "disputes" FOR SELECT
  USING (current_setting('app.is_platform', true) = 'true');
--> statement-breakpoint
CREATE POLICY "disputes_definer_select" ON "disputes" FOR SELECT TO migrator USING (true);
--> statement-breakpoint
GRANT SELECT, INSERT ON TABLE "disputes" TO app_user;
--> statement-breakpoint
GRANT SELECT ON TABLE "disputes" TO readonly;
--> statement-breakpoint
-- İtiraz bekçisi (BEFORE INSERT; çağıranın bağlamıyla). Sipariş ve teslimat aynı işlemde önce
-- `disputed` olur; fotoğraf alıcının `dispute_photo` amaçlı `ready` dosyası (R61).
CREATE FUNCTION "disputes_guard"() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_ctx uuid := nullif(current_setting('app.business_id', true), '')::uuid;
  v_user uuid := nullif(current_setting('app.user_id', true), '')::uuid;
  v_platform boolean := coalesce(nullif(current_setting('app.is_platform', true), ''), 'false') = 'true';
BEGIN
  IF v_platform OR v_ctx IS NULL OR v_ctx IS DISTINCT FROM NEW.buyer_id THEN
    RAISE EXCEPTION 'disputes: itirazı yalnız siparişin alıcısı açar' USING ERRCODE = '42501';
  END IF;
  IF v_user IS NULL OR NEW.opened_by IS DISTINCT FROM v_user THEN
    RAISE EXCEPTION 'disputes: açan çağıran kullanıcı olmalı' USING ERRCODE = '42501';
  END IF;
  IF NEW.status <> 'open' OR NEW.resolution_note IS NOT NULL OR NEW.resolved_by IS NOT NULL
     OR NEW.resolved_at IS NOT NULL THEN
    RAISE EXCEPTION 'disputes: yeni itiraz open doğar, çözüm alanları boş' USING ERRCODE = '23514';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.orders o
                   JOIN public.deliveries d ON d.order_id = o.id
                  WHERE o.id = NEW.order_id AND o.seller_id = NEW.seller_id AND o.buyer_id = NEW.buyer_id
                    AND o.status = 'disputed' AND d.id = NEW.delivery_id AND d.status = 'disputed') THEN
    RAISE EXCEPTION 'disputes: sipariş ve teslimat aynı işlemde itiraza düşmeli' USING ERRCODE = '23514';
  END IF;
  IF NEW.file_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.files f
                      WHERE f.id = NEW.file_id AND f.owner_business_id = NEW.buyer_id
                        AND f.purpose = 'dispute_photo' AND f.status = 'ready') THEN
    RAISE EXCEPTION 'disputes: fotoğraf alıcının hazır itiraz fotoğrafı olmalı' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "disputes_guard"() FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER "disputes_guard" BEFORE INSERT ON "disputes"
  FOR EACH ROW EXECUTE FUNCTION "disputes_guard"();
--> statement-breakpoint
-- 2) `deliveries`: alıcı yalnız `delivered_pending → confirmed | disputed` (yalnız `status`,
--    `updated_at`; Mimar şartı). Hatırlatma talebini yalnız DEFINER (migrator) işaretler.
CREATE POLICY "deliveries_buyer_update" ON "deliveries" FOR UPDATE
  USING ("buyer_id" = nullif(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK ("buyer_id" = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "deliveries_definer_update" ON "deliveries" FOR UPDATE TO migrator USING (true) WITH CHECK (true);
--> statement-breakpoint
GRANT UPDATE ("confirm_reminder_at") ON TABLE "deliveries" TO app_user;
--> statement-breakpoint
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
  v_delivered_cols text[] := ARRAY['status', 'delivered_at', 'auto_confirm_at', 'location_mismatch',
    'confirm_reminder_at', 'updated_at'];
  v_cancel_cols text[] := ARRAY['status', 'updated_at'];
BEGIN
  -- F5.3a (K1 = A): hatırlatma talebi (`delivery_claim_confirm_reminders`, migrator): yalnız gönderim anı.
  IF TG_OP = 'UPDATE' AND current_user = 'migrator' THEN
    IF OLD.status = 'delivered_pending' AND OLD.confirm_reminder_sent_at IS NULL
       AND NEW.confirm_reminder_sent_at IS NOT NULL
       AND (to_jsonb(NEW) - 'confirm_reminder_sent_at') = (to_jsonb(OLD) - 'confirm_reminder_sent_at') THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'deliveries: sistem yalnız hatırlatma anını işaretler' USING ERRCODE = '42501';
  END IF;

  -- F5.3a (US-048 AC1–AC3): perakendecinin onayı / itirazı ya da otomatik onay (alıcı bağlamı).
  IF TG_OP = 'UPDATE' AND v_ctx IS NOT NULL AND v_ctx = OLD.buyer_id AND v_ctx IS DISTINCT FROM OLD.seller_id THEN
    IF OLD.status <> 'delivered_pending' OR NEW.status NOT IN ('confirmed', 'disputed')
       OR (to_jsonb(NEW) - v_cancel_cols) <> (to_jsonb(OLD) - v_cancel_cols) THEN
      RAISE EXCEPTION 'deliveries: alıcı yalnız teslim bekleyen teslimatı onaylar ya da itiraz eder' USING ERRCODE = '23514';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.orders o
                    WHERE o.id = OLD.order_id AND o.buyer_id = OLD.buyer_id
                      AND o.status = 'delivered_pending_confirmation') THEN
      RAISE EXCEPTION 'deliveries: teslimat ve sipariş durumu uyuşmuyor' USING ERRCODE = '23514';
    END IF;
    -- Mimar şartı: kullanıcısız (sistem) yazım yalnız süre gerçekten dolduysa ve yalnız onay.
    IF v_user IS NULL AND (NEW.status <> 'confirmed' OR OLD.auto_confirm_at IS NULL OR OLD.auto_confirm_at >= now()) THEN
      RAISE EXCEPTION 'deliveries: otomatik onay süresi dolmadan yapılamaz' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF v_ctx IS NULL OR v_user IS NULL OR v_ctx IS DISTINCT FROM NEW.seller_id THEN
    RAISE EXCEPTION 'deliveries: teslimatı yalnız satıcısı yazar' USING ERRCODE = '42501';
  END IF;
  SELECT o.status INTO v_order_status FROM public.orders o
   WHERE o.id = NEW.order_id AND o.seller_id = NEW.seller_id AND o.buyer_id = NEW.buyer_id;
  -- Sipariş yoksa (ya da başka tarafların) karar bileşik FK'nin (`23503`).
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' AND NEW.provider = 'manual_carrier' THEN
    -- F5.5 (US-049 AC1): dış kargo `in_transit` doğar; stok `ship` ve sipariş `shipped` sonra.
    IF NEW.status <> 'in_transit' OR NEW.departed_at IS NULL OR NEW.courier_membership_id IS NOT NULL
       OR NEW.delivered_at IS NOT NULL OR NEW.auto_confirm_at IS NOT NULL OR NEW.confirmed_at IS NOT NULL
       OR NEW.confirm_reminder_at IS NOT NULL OR NEW.confirm_reminder_sent_at IS NOT NULL
       OR NEW.location_mismatch THEN
      RAISE EXCEPTION 'deliveries: dış kargo teslimatı in_transit doğar, teslim alanları boş' USING ERRCODE = '23514';
    END IF;
    IF v_order_status <> 'preparing' THEN
      RAISE EXCEPTION 'deliveries: dış kargo yalnız hazırlanan siparişe' USING ERRCODE = '23514';
    END IF;
    IF NEW.assigned_by IS DISTINCT FROM v_user THEN
      RAISE EXCEPTION 'deliveries: atayan çağıran kullanıcı olmalı' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.provider <> 'own_courier' OR NEW.status <> 'assigned' THEN
      RAISE EXCEPTION 'deliveries: yeni teslimat own_courier / assigned olmalı' USING ERRCODE = '23514';
    END IF;
    IF NEW.departed_at IS NOT NULL OR NEW.delivered_at IS NOT NULL OR NEW.auto_confirm_at IS NOT NULL
       OR NEW.confirmed_at IS NOT NULL OR NEW.carrier_name IS NOT NULL OR NEW.tracking_no IS NOT NULL
       OR NEW.confirm_reminder_at IS NOT NULL OR NEW.confirm_reminder_sent_at IS NOT NULL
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

  -- F5.2a "Teslim ettim": kanıt önce yazılır; sipariş henüz `shipped`. F5.3a: otomatik onay anı
  -- sunucu kayıt anından (bildirilen teslim anından sonra), hatırlatma ondan önce.
  IF OLD.status = 'in_transit' AND NEW.status = 'delivered_pending' THEN
    IF NEW.delivered_at IS NULL OR NEW.auto_confirm_at IS NULL
       OR NEW.auto_confirm_at <= NEW.delivered_at
       OR (NEW.confirm_reminder_at IS NOT NULL AND NEW.confirm_reminder_at >= NEW.auto_confirm_at)
       OR (to_jsonb(NEW) - v_delivered_cols) <> (to_jsonb(OLD) - v_delivered_cols) THEN
      RAISE EXCEPTION 'deliveries: teslimde yalnız durum, teslim anı, otomatik onay ve hatırlatma anı ve konum işareti değişir' USING ERRCODE = '23514';
    END IF;
    IF v_order_status <> 'shipped' THEN
      RAISE EXCEPTION 'deliveries: teslimat ve sipariş durumu uyuşmuyor' USING ERRCODE = '23514';
    END IF;
    -- F5.5 (US-049 AC2): dış kargoda toptancı "Teslim edildi" der; konum yok, kanıt `seller_delivered`.
    IF OLD.provider = 'manual_carrier' THEN
      IF NEW.location_mismatch THEN
        RAISE EXCEPTION 'deliveries: dış kargoda konum işareti yok' USING ERRCODE = '23514';
      END IF;
      IF NOT EXISTS (SELECT 1 FROM public.delivery_proofs p
                      WHERE p.delivery_id = OLD.id AND p.kind = 'seller_delivered'
                        AND p.user_id = v_user) THEN
        RAISE EXCEPTION 'deliveries: dış kargo teslimini kanıtı yazan toptancı kullanıcısı yapar' USING ERRCODE = '42501';
      END IF;
      RETURN NEW;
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
    -- F5.5 (K2 = A): dış kargoda deneme kaydı aranmaz.
    IF OLD.status = 'in_transit' AND OLD.provider = 'own_courier'
       AND NOT EXISTS (SELECT 1 FROM public.delivery_attempts a WHERE a.delivery_id = OLD.id) THEN
      RAISE EXCEPTION 'deliveries: yoldaki teslimat yalnız teslim edilemedi kaydından sonra iptal edilir' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'deliveries: geçersiz teslimat geçişi' USING ERRCODE = '23514';
END;
$$;
--> statement-breakpoint
-- 3) `orders_guard` (0057 + F5.3a alıcı dalı) ve durum geçmişi (alıcı onayı/itirazı, otomatik onay).
GRANT UPDATE ("delivered_at", "auto_confirmed") ON TABLE "orders" TO app_user;
--> statement-breakpoint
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
  v_confirm_cols text[] := ARRAY['status', 'delivered_at', 'auto_confirmed', 'updated_at'];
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

  -- F5.3a (US-048 AC1–AC3, V10): perakendeci onayı / itirazı ya da otomatik onay (alıcı bağlamı;
  -- otomatik onayda kullanıcı boş). Teslimat aynı işlemde önce `confirmed` / `disputed` olur.
  IF v_ctx IS NOT NULL AND v_ctx = OLD.buyer_id AND v_ctx IS DISTINCT FROM OLD.seller_id
     AND OLD.status = 'delivered_pending_confirmation' AND NEW.status IN ('delivered', 'disputed') THEN
    IF NEW.status = 'delivered' THEN
      IF NEW.delivered_at IS NULL
         OR (to_jsonb(NEW) - v_confirm_cols) <> (to_jsonb(OLD) - v_confirm_cols) THEN
        RAISE EXCEPTION 'orders: onayda yalnız durum, kesinleşme anı ve otomatik işareti değişir' USING ERRCODE = '23514';
      END IF;
      IF NOT EXISTS (SELECT 1 FROM public.deliveries d
                      WHERE d.order_id = OLD.id AND d.buyer_id = OLD.buyer_id AND d.status = 'confirmed') THEN
        RAISE EXCEPTION 'orders: onayda teslimat önce onaylanmalı' USING ERRCODE = '23514';
      END IF;
      IF v_user IS NULL THEN
        -- Mimar şartı: sistem onayı yalnız süre gerçekten dolmuşken ve otomatik işaretli.
        IF NOT NEW.auto_confirmed
           OR NOT EXISTS (SELECT 1 FROM public.deliveries d
                           WHERE d.order_id = OLD.id AND d.buyer_id = OLD.buyer_id
                             AND d.auto_confirm_at < now()) THEN
          RAISE EXCEPTION 'orders: otomatik onay süresi dolmadan yapılamaz' USING ERRCODE = '42501';
        END IF;
      ELSIF NEW.auto_confirmed THEN
        RAISE EXCEPTION 'orders: kişinin onayı otomatik işaretlenemez' USING ERRCODE = '23514';
      END IF;
      RETURN NEW;
    END IF;
    IF v_user IS NULL THEN
      RAISE EXCEPTION 'orders: itirazı yalnız perakendeci kullanıcısı açar' USING ERRCODE = '42501';
    END IF;
    IF (to_jsonb(NEW) - 'status' - 'updated_at') <> (to_jsonb(OLD) - 'status' - 'updated_at') THEN
      RAISE EXCEPTION 'orders: itirazda yalnız durum değişir' USING ERRCODE = '23514';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.deliveries d
                    WHERE d.order_id = OLD.id AND d.buyer_id = OLD.buyer_id AND d.status = 'disputed') THEN
      RAISE EXCEPTION 'orders: itirazda teslimat önce itiraza düşmeli' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  IF v_ctx IS NULL OR v_user IS NULL THEN
    RAISE EXCEPTION 'orders: siparişi yalnız tarafları günceller' USING ERRCODE = '42501';
  END IF;

  -- Perakendeci: yalnız toptancı onayı bekleyen siparişini iptal eder (orders.cancel_own).
  IF v_ctx = OLD.buyer_id AND v_ctx IS DISTINCT FROM OLD.seller_id THEN
    IF v_is_cancel AND OLD.status = 'submitted' THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'orders: alıcı yalnız bekleyen siparişi iptal eder, teslimi onaylar ya da itiraz eder' USING ERRCODE = '42501';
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

  -- F5.5 (US-049 AC1): dış kargoya verildi (delivery.assign). Teslimat `in_transit` siparişten önce yazılır.
  IF OLD.status = 'preparing' AND NEW.status = 'shipped' THEN
    IF NEW.shipped_at IS NULL
       OR (to_jsonb(NEW) - v_ship_cols) <> (to_jsonb(OLD) - v_ship_cols) THEN
      RAISE EXCEPTION 'orders: sevkte yalnız durum ve sevk anı değişir' USING ERRCODE = '23514';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.deliveries d
                    WHERE d.order_id = OLD.id AND d.seller_id = OLD.seller_id
                      AND d.provider = 'manual_carrier' AND d.status = 'in_transit') THEN
      RAISE EXCEPTION 'orders: hazırlanan sipariş yalnız dış kargoyla sevk edilir' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  -- F5.2a: kargocu "Teslim ettim" (delivery.update_own). Teslimat `delivered_pending` önce yazılır.
  -- F5.5: dış kargoda toptancı "Teslim edildi" (delivery.assign); kanıtı yazan çağıran.
  IF OLD.status = 'shipped' AND NEW.status = 'delivered_pending_confirmation' THEN
    IF (to_jsonb(NEW) - 'status' - 'updated_at') <> (to_jsonb(OLD) - 'status' - 'updated_at') THEN
      RAISE EXCEPTION 'orders: teslimde yalnız durum değişir' USING ERRCODE = '23514';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.deliveries d
                     JOIN public.memberships m
                       ON m.id = d.courier_membership_id AND m.business_id = d.seller_id
                    WHERE d.order_id = OLD.id AND d.seller_id = OLD.seller_id
                      AND d.status = 'delivered_pending' AND m.user_id = v_user)
       AND NOT EXISTS (SELECT 1 FROM public.deliveries d
                         JOIN public.delivery_proofs p
                           ON p.delivery_id = d.id AND p.kind = 'seller_delivered'
                        WHERE d.order_id = OLD.id AND d.seller_id = OLD.seller_id
                          AND d.provider = 'manual_carrier' AND d.status = 'delivered_pending'
                          AND p.user_id = v_user) THEN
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
    -- F5.3a (US-048 AC3): otomatik onay; alıcı bağlamı, kullanıcı boş, sipariş otomatik işaretli.
    IF current_user <> 'migrator' AND v_ctx IS NOT DISTINCT FROM NEW.buyer_id AND v_user IS NULL
       AND NEW.actor_user_id IS NULL
       AND (NEW.from_status, NEW.to_status) = ('delivered_pending_confirmation', 'delivered')
       AND EXISTS (SELECT 1 FROM public.orders o WHERE o.id = NEW.order_id AND o.auto_confirmed) THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'order_status_history: sistem kaydı yalnız bağlantı iptalinde ve otomatik onayda' USING ERRCODE = '42501';
  END IF;

  -- F5.3a (US-048 AC1, AC2): perakendecinin onayı ve itirazı.
  IF (NEW.from_status, NEW.to_status) IN (('delivered_pending_confirmation', 'delivered'),
                                          ('delivered_pending_confirmation', 'disputed')) THEN
    IF v_ctx IS DISTINCT FROM NEW.buyer_id OR v_user IS NULL
       OR NEW.actor_user_id IS DISTINCT FROM v_user THEN
      RAISE EXCEPTION 'order_status_history: onay ve itirazı yalnız alıcı kullanıcısı yazar' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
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
                                          ('ready_to_ship', 'shipped'), ('preparing', 'shipped'),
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
-- 4) Cari (R62, R63): alıcı bağlamı yalnız `order_delivered` ekler; bekçi tutarı siparişe kilitler.
--    Platform ve bağlamsız çağrı yine `42501`.
CREATE POLICY "ledger_entries_buyer_order_insert" ON "ledger_entries" FOR INSERT
  WITH CHECK ("buyer_id" = nullif(current_setting('app.business_id', true), '')::uuid
              AND "type" = 'order_delivered');
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "ledger_entries_guard"() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_ctx uuid := nullif(current_setting('app.business_id', true), '')::uuid;
  v_user uuid := nullif(current_setting('app.user_id', true), '')::uuid;
  v_platform boolean := coalesce(nullif(current_setting('app.is_platform', true), ''), 'false') = 'true';
  v_target public.ledger_entries%ROWTYPE;
  v_order public.orders%ROWTYPE;
BEGIN
  IF v_platform OR v_ctx IS NULL THEN
    RAISE EXCEPTION 'ledger_entries: yalnız çiftin tarafı yazar' USING ERRCODE = '42501';
  END IF;
  -- F5.3a (US-048 AC1, AC3; R63): teslimde borç. Alıcının onayı / otomatik onay alıcı bağlamında,
  -- F5.4 itiraz çözümü satıcı bağlamında yazar. Tutar = `orders.total`, para birimi siparişin,
  -- sipariş aynı işlemde `delivered`; kişisiz kayıt yalnız otomatik onaylı siparişte.
  IF NEW.type = 'order_delivered' THEN
    IF v_ctx IS DISTINCT FROM NEW.seller_id AND v_ctx IS DISTINCT FROM NEW.buyer_id THEN
      RAISE EXCEPTION 'ledger_entries: teslim borcunu yalnız siparişin tarafı yazar' USING ERRCODE = '42501';
    END IF;
    SELECT o.* INTO v_order FROM public.orders o WHERE o.id = NEW.order_id;
    IF NOT FOUND
       OR v_order.seller_id <> NEW.seller_id OR v_order.buyer_id <> NEW.buyer_id
       OR v_order.currency_code <> NEW.currency_code
       OR v_order.status <> 'delivered' THEN
      RAISE EXCEPTION 'ledger_entries: teslim borcu teslim edilmiş siparişin çiftine ve para birimine' USING ERRCODE = '23514';
    END IF;
    IF NEW.debit <> v_order.total OR NEW.credit <> 0 THEN
      RAISE EXCEPTION 'ledger_entries: teslim borcu sipariş toplamı kadar' USING ERRCODE = '23514';
    END IF;
    IF NEW.due_date IS NULL OR NEW.note IS NOT NULL OR NEW.payment_id IS NOT NULL
       OR NEW.reverses_entry_id IS NOT NULL THEN
      RAISE EXCEPTION 'ledger_entries: teslim borcu vadeli, gerekçesiz ve bağsız' USING ERRCODE = '23514';
    END IF;
    IF NEW.created_by IS DISTINCT FROM v_user OR (v_user IS NULL AND NOT v_order.auto_confirmed) THEN
      RAISE EXCEPTION 'ledger_entries: kaydı giren çağıran kullanıcı olmalı' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;
  IF v_ctx IS DISTINCT FROM NEW.seller_id THEN
    RAISE EXCEPTION 'ledger_entries: yalnız çiftin satıcısı yazar' USING ERRCODE = '42501';
  END IF;
  IF v_user IS NULL OR v_user IS DISTINCT FROM NEW.created_by THEN
    RAISE EXCEPTION 'ledger_entries: kaydı giren çağıran kullanıcı olmalı' USING ERRCODE = '42501';
  END IF;
  -- F5.7a (tahsilat) kendi yolunu açar.
  IF NEW.type = 'payment' THEN
    RAISE EXCEPTION 'ledger_entries: bu tür henüz yazılamaz' USING ERRCODE = '23514';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.connections c
                  WHERE c.seller_id = NEW.seller_id AND c.buyer_id = NEW.buyer_id) THEN
    RAISE EXCEPTION 'ledger_entries: çiftin bağlantı kaydı yok' USING ERRCODE = '23514';
  END IF;
  IF NEW.note IS NULL THEN
    RAISE EXCEPTION 'ledger_entries: gerekçe zorunlu' USING ERRCODE = '23514';
  END IF;
  IF NEW.type <> 'opening_balance' AND NEW.due_date IS NOT NULL THEN
    RAISE EXCEPTION 'ledger_entries: vade yalnız açılış bakiyesinde' USING ERRCODE = '23514';
  END IF;
  IF NEW.order_id IS NOT NULL OR NEW.payment_id IS NOT NULL THEN
    RAISE EXCEPTION 'ledger_entries: bu türde sipariş/ödeme bağı yok' USING ERRCODE = '23514';
  END IF;
  IF NEW.type = 'reversal' THEN
    SELECT * INTO v_target FROM public.ledger_entries e WHERE e.id = NEW.reverses_entry_id;
    IF NOT FOUND
       OR v_target.type = 'reversal'
       OR v_target.seller_id <> NEW.seller_id
       OR v_target.buyer_id <> NEW.buyer_id
       OR v_target.currency_code <> NEW.currency_code
       OR v_target.debit <> NEW.credit
       OR v_target.credit <> NEW.debit THEN
      RAISE EXCEPTION 'ledger_entries: ters kayıt hedefle eşleşmiyor' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
-- 5) Ters yön (Mimar kabulü): `delivered` olan siparişin işlem sonunda `order_delivered` borcu olmalı.
--    Tek istisna toplamı 0 olan sipariş (CHECK `debit > 0`; E6). Ertelenmiş: borç siparişten sonra yazılır.
CREATE FUNCTION "orders_delivered_ledger_check"() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF NEW.status = 'delivered' AND NEW.total > 0
     AND NOT EXISTS (SELECT 1 FROM public.ledger_entries e
                      WHERE e.order_id = NEW.id AND e.type = 'order_delivered') THEN
    RAISE EXCEPTION 'orders: teslim edilen siparişin cari borcu yazılmadı' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "orders_delivered_ledger_check"() FROM PUBLIC;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER "orders_delivered_ledger" AFTER UPDATE OF "status" ON "orders"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  WHEN (NEW.status = 'delivered' AND OLD.status IS DISTINCT FROM 'delivered')
  EXECUTE FUNCTION "orders_delivered_ledger_check"();
--> statement-breakpoint
-- 6) DEFINER'lar (migrator sahipli, `search_path` sabit, yalnız `app_user`).
-- 6a) Otomatik onay işi (US-048 AC3): süresi dolmuş, hâlâ onay bekleyen siparişler. Yalnız bağlamsız
--     sistem işlemi (işletme ya da platform bağlamı `42501`); yazma siparişin alıcı bağlamında yapılır.
CREATE FUNCTION "delivery_due_auto_confirms"(p_now timestamptz, p_limit integer, p_exclude uuid[])
  RETURNS TABLE (order_id uuid, seller_id uuid, buyer_id uuid)
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF nullif(current_setting('app.business_id', true), '') IS NOT NULL
     OR coalesce(nullif(current_setting('app.is_platform', true), ''), 'false') = 'true' THEN
    RAISE EXCEPTION 'delivery_due_auto_confirms: yalnız sistem işi çağırır' USING ERRCODE = '42501';
  END IF;
  IF p_now IS NULL OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 1000 THEN
    RAISE EXCEPTION 'delivery_due_auto_confirms: geçersiz parametre' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
  SELECT d.order_id, d.seller_id, d.buyer_id
    FROM public.deliveries d
    JOIN public.orders o ON o.id = d.order_id
   WHERE d.status = 'delivered_pending'
     AND o.status = 'delivered_pending_confirmation'
     AND d.auto_confirm_at < p_now
     AND NOT (d.order_id = ANY (coalesce(p_exclude, '{}'::uuid[])))
   ORDER BY d.auto_confirm_at, d.id
   LIMIT p_limit;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "delivery_due_auto_confirms"(timestamptz, integer, uuid[]) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "delivery_due_auto_confirms"(timestamptz, integer, uuid[]) TO app_user;
--> statement-breakpoint
-- 6b) K1 = A hatırlatması: zamanı gelen teslimatları tek seferde işaretler (FOR UPDATE SKIP LOCKED;
--     iki kopya aynı satırı almaz) ve şube onaylayıcılarını (`order_confirm_recipients` kuralı) döner.
--     Çağıran aynı işlemde outbox'a yazar: işaret ve olay birlikte kesinleşir. Yalnız sistem işi.
CREATE FUNCTION "delivery_claim_confirm_reminders"(p_now timestamptz, p_limit integer)
  RETURNS TABLE (order_id uuid, seller_id uuid, buyer_id uuid, user_id uuid, hours_left integer)
  LANGUAGE plpgsql
  VOLATILE
  SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF nullif(current_setting('app.business_id', true), '') IS NOT NULL
     OR coalesce(nullif(current_setting('app.is_platform', true), ''), 'false') = 'true' THEN
    RAISE EXCEPTION 'delivery_claim_confirm_reminders: yalnız sistem işi çağırır' USING ERRCODE = '42501';
  END IF;
  IF p_now IS NULL OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 1000 THEN
    RAISE EXCEPTION 'delivery_claim_confirm_reminders: geçersiz parametre' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
  WITH due AS (
    SELECT d.id FROM public.deliveries d
     WHERE d.status = 'delivered_pending'
       AND d.confirm_reminder_sent_at IS NULL
       AND d.confirm_reminder_at <= p_now
       AND d.auto_confirm_at > p_now
     ORDER BY d.confirm_reminder_at, d.id
     LIMIT p_limit
     FOR UPDATE SKIP LOCKED
  ), claimed AS (
    UPDATE public.deliveries d SET confirm_reminder_sent_at = p_now
      FROM due WHERE d.id = due.id
    RETURNING d.order_id, d.seller_id, d.buyer_id, d.auto_confirm_at
  )
  SELECT c.order_id, c.seller_id, c.buyer_id, m.user_id,
         greatest(1, ceil(extract(epoch FROM (c.auto_confirm_at - p_now)) / 3600))::integer
    FROM claimed c
    JOIN public.orders o ON o.id = c.order_id AND o.status = 'delivered_pending_confirmation'
    JOIN public.memberships m ON m.business_id = c.buyer_id AND m.status = 'active'
   WHERE EXISTS (SELECT 1 FROM public.role_permissions rp
                  WHERE rp.role_id = m.role_id
                    AND rp.permission_code = 'cart.approve'
                    AND (rp.scope = 'all' OR (rp.scope = 'branch' AND m.branch_id = o.branch_id)))
   ORDER BY c.order_id, m.user_id;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "delivery_claim_confirm_reminders"(timestamptz, integer) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "delivery_claim_confirm_reminders"(timestamptz, integer) TO app_user;
--> statement-breakpoint
-- 6c) R61: itiraz fotoğrafının nesnesi; iki taraf görür (alıcının dosyası; `delivery_proof_file_ref` kalıbı).
CREATE FUNCTION "dispute_file_ref"(p_order_id uuid)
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
    RAISE EXCEPTION 'dispute_file_ref: işletme bağlamı gerekli' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT f.bucket, f.object_key
    FROM public.disputes x
    JOIN public.files f ON f.id = x.file_id AND f.owner_business_id = x.buyer_id
   WHERE x.order_id = p_order_id
     AND f.status = 'ready'
     AND f.purpose = 'dispute_photo'
     AND (x.seller_id = v_business OR x.buyer_id = v_business)
   ORDER BY x.created_at DESC, x.id DESC
   LIMIT 1;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "dispute_file_ref"(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "dispute_file_ref"(uuid) TO app_user;
--> statement-breakpoint
-- 6d) V13: itiraz ve "teslim kesinleşti" bildirimleri alıcı bağlamında yazılır; alıcılar yine
--     toptancının `orders.approve` yetkilileri + atayan. Çağıran teslimatın tarafı olmalı.
CREATE OR REPLACE FUNCTION "delivery_failed_recipients"(p_delivery_id uuid)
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
    RAISE EXCEPTION 'delivery_failed_recipients: işletme bağlamı gerekli' USING ERRCODE = '42501';
  END IF;
  SELECT d.* INTO v_delivery FROM public.deliveries d
   WHERE d.id = p_delivery_id AND (d.seller_id = v_business OR d.buyer_id = v_business);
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
