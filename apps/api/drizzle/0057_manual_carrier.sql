ALTER TABLE "delivery_proofs" DROP CONSTRAINT "delivery_proofs_kind_check";--> statement-breakpoint
DROP INDEX "delivery_proofs_courier_delivered_uq";--> statement-breakpoint
CREATE UNIQUE INDEX "delivery_proofs_delivered_uq" ON "delivery_proofs" USING btree ("delivery_id") WHERE "delivery_proofs"."kind" in ('courier_delivered', 'seller_delivered');--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_manual_carrier_check" CHECK ("deliveries"."provider" <> 'manual_carrier' or ("deliveries"."courier_membership_id" is null and "deliveries"."carrier_name" is not null and "deliveries"."tracking_no" is not null and char_length("deliveries"."carrier_name") between 1 and 100 and char_length("deliveries"."tracking_no") between 1 and 100 and "deliveries"."carrier_name" = btrim("deliveries"."carrier_name") and "deliveries"."tracking_no" = btrim("deliveries"."tracking_no")));--> statement-breakpoint
ALTER TABLE "delivery_proofs" ADD CONSTRAINT "delivery_proofs_kind_check" CHECK ("delivery_proofs"."kind" in ('courier_delivered', 'seller_delivered', 'buyer_confirmed', 'auto_confirmed', 'buyer_disputed'));
--> statement-breakpoint
-- F5.5 manuel dış kargo (kart docs/tasks/F5.5.md; data-model §4.10, §4.12, §4.13; state-machines
-- §3–§4; US-049; R58, R59; kullanıcı kararları K1 = A, K2 = A; Mimar E1–E4). Elle yazılan kısım:
-- `deliveries_guard`, `delivery_proofs_guard`, `orders_guard`, `order_status_history_guard`,
-- `stock_movements_order_guard` yeni dalları (0056 gövdeleri + F5.5 dalları). Birinci savunma durum
-- makineleri ve servisler; tetikleyiciler ikinci savunmadır. Firma ve takip no yalnız INSERT'te yazılır
-- (UPDATE izni yok). Sıra: teslimat `in_transit` INSERT → stok `ship` (sipariş `preparing`) → sipariş
-- `shipped`; "Teslim edildi": kanıt `seller_delivered` → teslimat `delivered_pending` → sipariş.
-- 1) `deliveries_guard`: dış kargo INSERT (`in_transit`, sipariş `preparing`), dış kargoda toptancı
--    teslimi (`seller_delivered` kanıtını yazan çağıran) ve deneme şartsız iptal (K2 = A).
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

  IF TG_OP = 'INSERT' AND NEW.provider = 'manual_carrier' THEN
    -- F5.5 (US-049 AC1): dış kargo `in_transit` doğar; stok `ship` ve sipariş `shipped` sonra.
    IF NEW.status <> 'in_transit' OR NEW.departed_at IS NULL OR NEW.courier_membership_id IS NOT NULL
       OR NEW.delivered_at IS NOT NULL OR NEW.auto_confirm_at IS NOT NULL OR NEW.confirmed_at IS NOT NULL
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
-- 2) Kanıt bekçisi: `courier_delivered` yalnız kendi kargocu, `seller_delivered` yalnız dış kargo.
CREATE OR REPLACE FUNCTION "delivery_proofs_guard"() RETURNS trigger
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
    RAISE EXCEPTION 'delivery_proofs_guard: kaydı yalnız satıcının kullanıcısı kendi adına yazar' USING ERRCODE = '42501';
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
  IF NEW.kind = 'courier_delivered' THEN
    IF v_delivery.provider <> 'own_courier' THEN
      RAISE EXCEPTION 'delivery_proofs_guard: courier_delivered yalnız kendi kargocu teslimatında' USING ERRCODE = '23514';
    END IF;
    IF public.delivery_courier_user(NEW.seller_id, v_delivery.courier_membership_id) IS DISTINCT FROM v_user THEN
      RAISE EXCEPTION 'delivery_proofs_guard: yalnız teslimatın kargocusu yazar' USING ERRCODE = '42501';
    END IF;
  ELSIF NEW.kind = 'seller_delivered' THEN
    -- F5.5 (E1): dış kargoda toptancının "Teslim edildi" kaydı; dosya ve konum yok.
    IF v_delivery.provider <> 'manual_carrier' THEN
      RAISE EXCEPTION 'delivery_proofs_guard: seller_delivered yalnız dış kargo teslimatında' USING ERRCODE = '23514';
    END IF;
    IF NEW.file_id IS NOT NULL OR NEW.geo_lat IS NOT NULL OR NEW.distance_m IS NOT NULL THEN
      RAISE EXCEPTION 'delivery_proofs_guard: seller_delivered kanıtında dosya ve konum boş olmalı' USING ERRCODE = '23514';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.memberships m
                    WHERE m.business_id = NEW.seller_id AND m.user_id = v_user AND m.status = 'active') THEN
      RAISE EXCEPTION 'delivery_proofs_guard: yalnız satıcının aktif üyesi yazar' USING ERRCODE = '42501';
    END IF;
  ELSE
    RAISE EXCEPTION 'delivery_proofs_guard: bu adımda yalnız courier_delivered / seller_delivered kanıtı' USING ERRCODE = '23514';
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
-- 3) `orders_guard`: `preparing → shipped` (dış kargo) ve dış kargoda toptancı teslimi.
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
-- 4) Durum geçmişi: satıcı çiftlerine `(preparing, shipped)`.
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
-- 5) Stok (R58): `preparing`'de `ship` yalnız dış kargo yoldayken; dış kargoda `return` deneme istemez.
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
     -- F5.5 (R58, Müfettiş #122): `preparing`'de `ship` yalnız dış kargo teslimatı yoldayken.
     OR (NEW.type = 'ship' AND v_status <> 'ready_to_ship'
         AND NOT (v_status = 'preparing'
                  AND EXISTS (SELECT 1 FROM public.deliveries d
                               WHERE d.order_id = NEW.order_id AND d.seller_id = NEW.seller_id
                                 AND d.provider = 'manual_carrier' AND d.status = 'in_transit'))) THEN
    RAISE EXCEPTION 'stock_movements: % hareketi sipariş durumuna uymuyor', NEW.type USING ERRCODE = '23514';
  END IF;
  IF NEW.type = 'return' THEN
    IF v_status <> 'shipped'
       OR NOT EXISTS (SELECT 1 FROM public.deliveries d
                       WHERE d.order_id = NEW.order_id AND d.seller_id = NEW.seller_id
                         AND d.status = 'in_transit'
                         -- F5.5 (K2 = A): dış kargoda deneme kaydı aranmaz.
                         AND (d.provider = 'manual_carrier'
                              OR EXISTS (SELECT 1 FROM public.delivery_attempts a WHERE a.delivery_id = d.id))) THEN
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
