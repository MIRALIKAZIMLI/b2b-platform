ALTER TABLE "order_item_changes" ADD COLUMN "kind" text DEFAULT 'approval' NOT NULL;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "qty_delivered" numeric(14, 3);--> statement-breakpoint
ALTER TABLE "order_item_changes" ADD CONSTRAINT "order_item_changes_kind_check" CHECK ("order_item_changes"."kind" in ('approval', 'dispute'));--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_qty_delivered_check" CHECK ("order_items"."qty_delivered" is null or ("order_items"."qty_approved" is not null and "order_items"."qty_delivered" >= 0 and "order_items"."qty_delivered" <= "order_items"."qty_approved"));--> statement-breakpoint
-- F5.4 itiraz çözümü (US-048 AC4; state-machines §3–§5; R59, R63; V11; S4 = A stok değişmez;
-- K1 = A not iki kararda zorunlu; Mimar E1–E7). Sıra (tek işlem, satıcı bağlamı): satır
-- `qty_delivered` → `order_item_changes(kind = 'dispute')` → itiraz `accepted|rejected` → teslimat
-- `resolved` → sipariş `delivered` (+ toplamlar) → geçmiş → cari borç (F5.3a bekçisi) → bildirim.
-- 1) Toplam kuralı SQL'de (E2): `order-totals.ts` (@b2b/shared `orderTotals`) ile aynı. Satır =
--    round(birim × miktar, 2) yarım yukarı (değerler ≥ 0); KDV dahil listede net = round(brüt × 100 /
--    (100 + oran), 2), hariçte KDV = round(net × oran / 100, 2); indirim = Σ max(0, round(taban × miktar, 2)
--    − satır). Miktar = teslim edilen, yoksa onaylanan. Çağıranın yetkisiyle (RLS) okur.
CREATE FUNCTION "order_totals_from_items"(p_order_id uuid)
  RETURNS TABLE (subtotal numeric, discount_total numeric, vat_total numeric, total numeric)
  LANGUAGE sql
  STABLE
  SET search_path = pg_catalog, public, pg_temp
AS $$
  WITH lines AS (
    SELECT i.vat_included, i.vat_rate,
           round(i.unit_price * q.qty, 2) AS line_total,
           round(i.base_unit_price * q.qty, 2) AS base_total
      FROM public.order_items i
      CROSS JOIN LATERAL (SELECT coalesce(i.qty_delivered, i.qty_approved, i.qty_ordered) AS qty) q
     WHERE i.order_id = p_order_id
  ), amounts AS (
    SELECT l.line_total, l.base_total,
           CASE WHEN l.vat_included THEN round(l.line_total * 100 / (100 + l.vat_rate), 2)
                ELSE l.line_total END AS net,
           CASE WHEN l.vat_included THEN l.line_total - round(l.line_total * 100 / (100 + l.vat_rate), 2)
                ELSE round(l.line_total * l.vat_rate / 100, 2) END AS vat
      FROM lines l
  )
  SELECT coalesce(sum(a.net), 0)::numeric(14, 2),
         coalesce(sum(greatest(a.base_total - a.line_total, 0)), 0)::numeric(14, 2),
         coalesce(sum(a.vat), 0)::numeric(14, 2),
         coalesce(sum(a.net + a.vat), 0)::numeric(14, 2)
    FROM amounts a;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "order_totals_from_items"(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "order_totals_from_items"(uuid) TO app_user;
--> statement-breakpoint
-- 2) Satır: teslim edilen miktar (E1). Onay dalı (F4.4a) aynen; yeni dal yalnız `qty_delivered`.
GRANT UPDATE ("qty_delivered") ON TABLE "order_items" TO app_user;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "order_items_update_guard"() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_ctx uuid := nullif(current_setting('app.business_id', true), '')::uuid;
  v_user uuid := nullif(current_setting('app.user_id', true), '')::uuid;
BEGIN
  IF v_ctx IS NULL OR v_ctx IS DISTINCT FROM OLD.seller_id THEN
    RAISE EXCEPTION 'order_items: satırı yalnız satıcı günceller' USING ERRCODE = '42501';
  END IF;
  -- F5.4 (US-048 AC4; V11): itiraz kabulünde teslim edilen miktar; bir kez, yalnız azalır.
  IF NEW.qty_delivered IS DISTINCT FROM OLD.qty_delivered THEN
    IF v_user IS NULL THEN
      RAISE EXCEPTION 'order_items: teslim miktarını yalnız satıcı kullanıcısı yazar' USING ERRCODE = '42501';
    END IF;
    IF (to_jsonb(NEW) - 'qty_delivered') <> (to_jsonb(OLD) - 'qty_delivered') THEN
      RAISE EXCEPTION 'order_items: itiraz çözümünde yalnız teslim miktarı değişir' USING ERRCODE = '42501';
    END IF;
    IF OLD.qty_delivered IS NOT NULL OR NEW.qty_delivered IS NULL OR OLD.qty_approved IS NULL
       OR NEW.qty_delivered >= OLD.qty_approved THEN
      RAISE EXCEPTION 'order_items: teslim miktarı bir kez ve onaylanandan az yazılır' USING ERRCODE = '23514';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.orders o
                     JOIN public.disputes x ON x.order_id = o.id AND x.status = 'open'
                    WHERE o.id = OLD.order_id AND o.seller_id = OLD.seller_id
                      AND o.status = 'disputed') THEN
      RAISE EXCEPTION 'order_items: teslim miktarı yalnız açık itirazlı siparişte yazılır' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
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
-- 3) Değişiklik kaydı (Mimar E7): `kind = 'dispute'` yalnız açık itirazlı `disputed` siparişte;
--    önceki = onaylanan, yeni = satıra önce yazılmış teslim edilen miktar. Onay dalı F4.4a ile aynı.
CREATE OR REPLACE FUNCTION "order_item_changes_guard"() RETURNS trigger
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
  IF NEW.kind = 'dispute' THEN
    IF NOT EXISTS (SELECT 1 FROM public.orders o
                     JOIN public.disputes x ON x.order_id = o.id AND x.status = 'open'
                    WHERE o.id = NEW.order_id AND o.seller_id = NEW.seller_id
                      AND o.buyer_id = NEW.buyer_id AND o.status = 'disputed') THEN
      RAISE EXCEPTION 'order_item_changes: itiraz kaydı yalnız açık itirazlı siparişe' USING ERRCODE = '23514';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.order_items i
                    WHERE i.id = NEW.order_item_id AND i.order_id = NEW.order_id
                      AND i.qty_approved = NEW.old_qty AND i.qty_delivered = NEW.new_qty) THEN
      RAISE EXCEPTION 'order_item_changes: önceki/yeni miktar satırla aynı olmalı' USING ERRCODE = '23514';
    END IF;
    IF EXISTS (SELECT 1 FROM public.order_item_changes c
                WHERE c.order_item_id = NEW.order_item_id AND c.kind = 'dispute') THEN
      RAISE EXCEPTION 'order_item_changes: itiraz kaydı satır başına bir kez' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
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
-- 4) İtiraz çözümü: yalnız satıcı, kendi adına, `open → accepted | rejected` bir kez; not zorunlu
--    (K1 = A); sipariş ve teslimat o an hâlâ `disputed`. 🔒 Not log/outbox/audit'e girmez.
CREATE POLICY "disputes_seller_update" ON "disputes" FOR UPDATE
  USING ("seller_id" = nullif(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK ("seller_id" = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
GRANT UPDATE ("status", "resolution_note", "resolved_by", "resolved_at", "updated_at") ON TABLE "disputes" TO app_user;
--> statement-breakpoint
CREATE FUNCTION "disputes_update_guard"() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_ctx uuid := nullif(current_setting('app.business_id', true), '')::uuid;
  v_user uuid := nullif(current_setting('app.user_id', true), '')::uuid;
  v_platform boolean := coalesce(nullif(current_setting('app.is_platform', true), ''), 'false') = 'true';
  v_cols text[] := ARRAY['status', 'resolution_note', 'resolved_by', 'resolved_at', 'updated_at'];
BEGIN
  IF v_platform OR v_ctx IS NULL OR v_ctx IS DISTINCT FROM OLD.seller_id THEN
    RAISE EXCEPTION 'disputes: itirazı yalnız siparişin satıcısı çözer' USING ERRCODE = '42501';
  END IF;
  IF v_user IS NULL OR NEW.resolved_by IS DISTINCT FROM v_user THEN
    RAISE EXCEPTION 'disputes: çözen çağıran kullanıcı olmalı' USING ERRCODE = '42501';
  END IF;
  IF OLD.status <> 'open' OR NEW.status NOT IN ('accepted', 'rejected')
     OR NEW.resolved_at IS NULL OR NEW.resolution_note IS NULL
     OR NEW.resolution_note <> btrim(NEW.resolution_note)
     OR (to_jsonb(NEW) - v_cols) <> (to_jsonb(OLD) - v_cols) THEN
    RAISE EXCEPTION 'disputes: açık itiraz bir kez, notla accepted ya da rejected olur' USING ERRCODE = '23514';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.orders o
                   JOIN public.deliveries d ON d.order_id = o.id
                  WHERE o.id = OLD.order_id AND o.seller_id = OLD.seller_id
                    AND o.status = 'disputed' AND d.id = OLD.delivery_id AND d.status = 'disputed') THEN
    RAISE EXCEPTION 'disputes: sipariş ve teslimat çözümden önce itirazlı olmalı' USING ERRCODE = '23514';
  END IF;
  -- Ret miktara dokunmaz; kabulde en az bir satır azalmış olmalı (E2 / F5.4-AC2).
  IF NEW.status = 'rejected' AND EXISTS (SELECT 1 FROM public.order_items i
                                          WHERE i.order_id = OLD.order_id AND i.qty_delivered IS NOT NULL) THEN
    RAISE EXCEPTION 'disputes: retde teslim miktarı yazılmaz' USING ERRCODE = '23514';
  END IF;
  IF NEW.status = 'accepted' AND NOT EXISTS (SELECT 1 FROM public.order_items i
                                              WHERE i.order_id = OLD.order_id AND i.qty_delivered IS NOT NULL) THEN
    RAISE EXCEPTION 'disputes: kabulde en az bir satırın teslim miktarı azalmalı' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "disputes_update_guard"() FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER "disputes_update_guard" BEFORE UPDATE ON "disputes"
  FOR EACH ROW EXECUTE FUNCTION "disputes_update_guard"();
--> statement-breakpoint
-- 5) Teslimat, sipariş ve durum geçmişi bekçileri (0059 gövdeleri + F5.4 dalları).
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

  -- F5.4 (US-048 AC4): toptancı itirazı çözdü; itiraz aynı işlemde önce çağıran kullanıcıca çözülür.
  IF OLD.status = 'disputed' AND NEW.status = 'resolved' THEN
    IF (to_jsonb(NEW) - v_cancel_cols) <> (to_jsonb(OLD) - v_cancel_cols) THEN
      RAISE EXCEPTION 'deliveries: itiraz çözümünde yalnız durum değişir' USING ERRCODE = '23514';
    END IF;
    IF v_order_status <> 'disputed' THEN
      RAISE EXCEPTION 'deliveries: teslimat ve sipariş durumu uyuşmuyor' USING ERRCODE = '23514';
    END IF;
    IF EXISTS (SELECT 1 FROM public.disputes x WHERE x.delivery_id = OLD.id AND x.status = 'open')
       OR NOT EXISTS (SELECT 1 FROM public.disputes x
                       WHERE x.delivery_id = OLD.id AND x.status IN ('accepted', 'rejected')
                         AND x.resolved_by = v_user) THEN
      RAISE EXCEPTION 'deliveries: itiraz önce çağıran kullanıcıca çözülmeli' USING ERRCODE = '42501';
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
  v_resolve_cols text[] := ARRAY['status', 'delivered_at', 'subtotal', 'discount_total', 'vat_total',
    'total', 'updated_at'];
  v_resolution text;
  v_totals record;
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

  -- F5.4 (US-048 AC4; E2): toptancı itirazı çözdü (orders.resolve_dispute). Teslimat aynı işlemde önce
  -- `resolved`, itiraz önce `accepted` / `rejected`. Retde toplamlar değişmez; kabulde toplamlar satırların
  -- teslim edilen miktarlarından (`order_totals_from_items`, `order-totals.ts` ile aynı kural).
  IF OLD.status = 'disputed' AND NEW.status = 'delivered' THEN
    IF NEW.delivered_at IS NULL OR NEW.auto_confirmed
       OR (to_jsonb(NEW) - v_resolve_cols) <> (to_jsonb(OLD) - v_resolve_cols) THEN
      RAISE EXCEPTION 'orders: itiraz çözümünde yalnız durum, kesinleşme anı ve toplamlar değişir' USING ERRCODE = '23514';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.deliveries d
                    WHERE d.order_id = OLD.id AND d.seller_id = OLD.seller_id AND d.status = 'resolved') THEN
      RAISE EXCEPTION 'orders: itiraz çözümünde teslimat önce çözülmeli' USING ERRCODE = '23514';
    END IF;
    SELECT x.status INTO v_resolution FROM public.disputes x
     WHERE x.order_id = OLD.id AND x.seller_id = OLD.seller_id AND x.resolved_by = v_user
       AND x.status IN ('accepted', 'rejected')
     ORDER BY x.resolved_at DESC, x.id DESC
     LIMIT 1;
    IF v_resolution IS NULL
       OR EXISTS (SELECT 1 FROM public.disputes x WHERE x.order_id = OLD.id AND x.status = 'open') THEN
      RAISE EXCEPTION 'orders: itiraz önce çağıran kullanıcıca çözülmeli' USING ERRCODE = '42501';
    END IF;
    IF v_resolution = 'rejected' THEN
      IF (NEW.subtotal, NEW.discount_total, NEW.vat_total, NEW.total)
         IS DISTINCT FROM (OLD.subtotal, OLD.discount_total, OLD.vat_total, OLD.total)
         OR EXISTS (SELECT 1 FROM public.order_items i WHERE i.order_id = OLD.id AND i.qty_delivered IS NOT NULL) THEN
        RAISE EXCEPTION 'orders: itiraz reddinde toplamlar ve miktarlar değişmez' USING ERRCODE = '23514';
      END IF;
      RETURN NEW;
    END IF;
    SELECT * INTO v_totals FROM public.order_totals_from_items(OLD.id);
    IF NOT EXISTS (SELECT 1 FROM public.order_items i
                    WHERE i.order_id = OLD.id AND i.qty_delivered IS NOT NULL)
       OR (NEW.subtotal, NEW.discount_total, NEW.vat_total, NEW.total)
          IS DISTINCT FROM (v_totals.subtotal, v_totals.discount_total, v_totals.vat_total, v_totals.total)
       OR NEW.total > OLD.total THEN
      RAISE EXCEPTION 'orders: itiraz kabulünde toplamlar teslim edilen miktarlardan' USING ERRCODE = '23514';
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

  -- F5.4 (US-048 AC4): toptancının itiraz çözümü.
  IF (NEW.from_status, NEW.to_status) = ('disputed', 'delivered') THEN
    IF v_ctx IS DISTINCT FROM NEW.seller_id OR v_user IS NULL
       OR NEW.actor_user_id IS DISTINCT FROM v_user THEN
      RAISE EXCEPTION 'order_status_history: itiraz çözümünü yalnız satıcı kullanıcısı yazar' USING ERRCODE = '42501';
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
    -- F5.4 (#129 a; S9 = A): vade = bildirilen teslim günü (toptancı saat dilimi) + sipariş vadesi.
    IF NEW.due_date IS DISTINCT FROM public.ledger_order_due_date(NEW.order_id) THEN
      RAISE EXCEPTION 'ledger_entries: teslim borcunun vadesi teslim günü + sipariş vadesi' USING ERRCODE = '23514';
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
-- 6) #129 a (S9 = A): teslim borcunun vadesi DB'de. Bildirilen teslim anının toptancı saat dilimindeki
--    günü + sipariş vadesi; çağıran siparişin tarafı değilse ya da teslim anı yoksa NULL (bekçi reddeder).
CREATE FUNCTION "ledger_order_due_date"(p_order_id uuid)
  RETURNS date
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_business uuid := nullif(current_setting('app.business_id', true), '')::uuid;
  v_due date;
BEGIN
  IF v_business IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT ((d.delivered_at AT TIME ZONE s.timezone)::date + o.payment_term_days) INTO v_due
    FROM public.orders o
    JOIN public.deliveries d ON d.order_id = o.id
    JOIN public.businesses s ON s.id = o.seller_id
   WHERE o.id = p_order_id
     AND (o.seller_id = v_business OR o.buyer_id = v_business)
     AND d.delivered_at IS NOT NULL;
  RETURN v_due;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "ledger_order_due_date"(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "ledger_order_due_date"(uuid) TO app_user;
--> statement-breakpoint
-- 7) #129 b (Mimar E4): toptancı personel kimlikleri yalnız toptancı bağlamında. Alıcı bağlamındaki
--    onay / itiraz / otomatik onay bildirimini `delivery_notify_seller_staff` DB içinde yazar.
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
  IF EXISTS (SELECT 1 FROM public.deliveries d
              WHERE d.id = p_delivery_id AND d.buyer_id = v_business AND d.seller_id <> v_business) THEN
    RAISE EXCEPTION 'delivery_failed_recipients: yalnız toptancı bağlamı' USING ERRCODE = '42501';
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
-- Dönüşsüz; sabit tür listesi (liste dışı 22023); çağıran teslimatın alıcısı ve teslimat o geçişte;
-- yük yalnız kimlik + kod (ADR-0010 §3; açıklama ve not girmez). Alıcılar `delivery_failed_recipients`
-- kuralı (toptancının `orders.approve` yetkilileri + atayan, aktif üye).
CREATE FUNCTION "delivery_notify_seller_staff"(p_delivery_id uuid, p_type text, p_code text)
  RETURNS void
  LANGUAGE plpgsql
  VOLATILE
  SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_business uuid := nullif(current_setting('app.business_id', true), '')::uuid;
  v_platform boolean := coalesce(nullif(current_setting('app.is_platform', true), ''), 'false') = 'true';
  v_delivery public.deliveries%ROWTYPE;
  v_code_key text;
BEGIN
  IF p_type = 'order.delivered' AND p_code IN ('buyer', 'system') THEN
    v_code_key := 'by';
  ELSIF p_type = 'order.disputed' AND p_code IN ('missing', 'damaged', 'not_received') THEN
    v_code_key := 'disputeType';
  ELSE
    RAISE EXCEPTION 'delivery_notify_seller_staff: geçersiz olay türü ya da kod' USING ERRCODE = '22023';
  END IF;
  IF v_business IS NULL OR v_platform THEN
    RAISE EXCEPTION 'delivery_notify_seller_staff: alıcı bağlamı gerekli' USING ERRCODE = '42501';
  END IF;
  SELECT d.* INTO v_delivery FROM public.deliveries d
   WHERE d.id = p_delivery_id AND d.buyer_id = v_business AND d.seller_id <> v_business;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'delivery_notify_seller_staff: yalnız teslimatın alıcısı' USING ERRCODE = '42501';
  END IF;
  IF (p_type = 'order.delivered' AND v_delivery.status <> 'confirmed')
     OR (p_type = 'order.disputed' AND v_delivery.status <> 'disputed') THEN
    RAISE EXCEPTION 'delivery_notify_seller_staff: teslimat bu olayın durumunda değil' USING ERRCODE = '23514';
  END IF;
  INSERT INTO public.outbox_events (type, aggregate_type, aggregate_id, business_ids, payload)
  SELECT p_type, 'order', v_delivery.order_id, ARRAY[v_delivery.seller_id, v_delivery.buyer_id],
         jsonb_build_object('orderId', v_delivery.order_id, 'sellerId', v_delivery.seller_id,
                            'buyerId', v_delivery.buyer_id, 'userId', r.user_id, v_code_key, p_code)
    FROM (SELECT DISTINCT m.user_id
            FROM public.memberships m
           WHERE m.business_id = v_delivery.seller_id
             AND m.status = 'active'
             AND (m.user_id = v_delivery.assigned_by
                  OR EXISTS (SELECT 1 FROM public.role_permissions rp
                              WHERE rp.role_id = m.role_id
                                AND rp.permission_code = 'orders.approve'))
           ORDER BY m.user_id) r;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "delivery_notify_seller_staff"(uuid, text, text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "delivery_notify_seller_staff"(uuid, text, text) TO app_user;
--> statement-breakpoint
-- 8) F5.4 bildirimi (E4 ile aynı desen, ters yön): itirazı açan (aktif üyeyse) + şubenin onay
--    yetkilileri (`order_confirm_recipients` kuralı). Yalnız satıcı bağlamı, sipariş itirazla kesinleşmiş.
CREATE FUNCTION "order_notify_dispute_resolved"(p_order_id uuid, p_decision text)
  RETURNS void
  LANGUAGE plpgsql
  VOLATILE
  SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_business uuid := nullif(current_setting('app.business_id', true), '')::uuid;
  v_platform boolean := coalesce(nullif(current_setting('app.is_platform', true), ''), 'false') = 'true';
  v_order public.orders%ROWTYPE;
  v_opener uuid;
BEGIN
  IF p_decision IS NULL OR p_decision NOT IN ('accepted', 'rejected') THEN
    RAISE EXCEPTION 'order_notify_dispute_resolved: geçersiz karar' USING ERRCODE = '22023';
  END IF;
  IF v_business IS NULL OR v_platform THEN
    RAISE EXCEPTION 'order_notify_dispute_resolved: satıcı bağlamı gerekli' USING ERRCODE = '42501';
  END IF;
  SELECT o.* INTO v_order FROM public.orders o
   WHERE o.id = p_order_id AND o.seller_id = v_business AND o.buyer_id <> v_business;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'order_notify_dispute_resolved: yalnız siparişin satıcısı' USING ERRCODE = '42501';
  END IF;
  SELECT x.opened_by INTO v_opener FROM public.disputes x
   WHERE x.order_id = p_order_id AND x.status = p_decision
   ORDER BY x.resolved_at DESC, x.id DESC
   LIMIT 1;
  IF v_order.status <> 'delivered' OR v_opener IS NULL THEN
    RAISE EXCEPTION 'order_notify_dispute_resolved: sipariş itiraz çözümüyle kesinleşmeli' USING ERRCODE = '23514';
  END IF;
  INSERT INTO public.outbox_events (type, aggregate_type, aggregate_id, business_ids, payload)
  SELECT 'order.dispute_resolved', 'order', v_order.id, ARRAY[v_order.seller_id, v_order.buyer_id],
         jsonb_build_object('orderId', v_order.id, 'sellerId', v_order.seller_id,
                            'buyerId', v_order.buyer_id, 'userId', r.user_id, 'decision', p_decision)
    FROM (SELECT DISTINCT m.user_id
            FROM public.memberships m
           WHERE m.business_id = v_order.buyer_id
             AND m.status = 'active'
             AND (m.user_id = v_opener
                  OR EXISTS (SELECT 1 FROM public.role_permissions rp
                              WHERE rp.role_id = m.role_id
                                AND rp.permission_code = 'cart.approve'
                                AND (rp.scope = 'all'
                                     OR (rp.scope = 'branch' AND m.branch_id = v_order.branch_id))))
           ORDER BY m.user_id) r;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "order_notify_dispute_resolved"(uuid, text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "order_notify_dispute_resolved"(uuid, text) TO app_user;
--> statement-breakpoint
-- 9) #129 c (Mimar E3): seçim DB saatini aşmaz; uygulama saati ileride olsa da DB bekçisinin
--    reddedeceği satır seçilmez (geride ise servis atlar, sonraki tur alır).
CREATE OR REPLACE FUNCTION "delivery_due_auto_confirms"(p_now timestamptz, p_limit integer, p_exclude uuid[])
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
     AND d.auto_confirm_at < least(p_now, now())
     AND NOT (d.order_id = ANY (coalesce(p_exclude, '{}'::uuid[])))
   ORDER BY d.auto_confirm_at, d.id
   LIMIT p_limit;
END;
$$;
