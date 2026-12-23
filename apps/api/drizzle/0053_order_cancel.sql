-- F4.5 sipariş iptalleri (kart docs/tasks/F4.5.md; data-model §`orders`, §`order_status_history`;
-- state-machines §3; US-025 AC2–AC4; R44, R48, R51; Müfettiş #113 N1). Elle yazılmış migration
-- (tablo/kolon değişikliği yok: `orders.cancelled_at` var, gerekçe `order_status_history.note`).
-- Birinci savunma `OrderStateMachine` + `OrdersService`; guard'lar ikinci savunmadır.
--
-- 1) Perakendecinin iptali: kendi siparişinde UPDATE politikası; kolon izni `cancelled_at` eklenir
--    (`status`, `updated_at` F4.4a'da verildi). Guard alıcıya yalnız `submitted → cancelled` açar.
CREATE POLICY "orders_buyer_update" ON "orders" FOR UPDATE
  USING ("buyer_id" = nullif(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK ("buyer_id" = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
GRANT UPDATE ("cancelled_at") ON TABLE "orders" TO app_user;
--> statement-breakpoint
-- Bağlantı iptali DEFINER'ları (migrator) platform bağlamında da geçmiş yazar ve boşalan sepeti açar.
CREATE POLICY "order_status_history_definer_insert" ON "order_status_history" FOR INSERT TO migrator
  WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY "carts_definer_update" ON "carts" FOR UPDATE TO migrator USING (true) WITH CHECK (true);
--> statement-breakpoint
-- 2) `orders_guard`: ekleme dalı ve arşiv dalı 0051 ile aynı. Yeni:
--      migrator (bağlantı iptali DEFINER'ı): yalnız `submitted → cancelled`, bağlantı `cancelled`;
--      alıcı bağlamı: yalnız `submitted → cancelled`;
--      satıcı bağlamı: `approved|preparing → cancelled` + F4.4a'nın üç geçişi.
--    İptalde yalnız `status`, `cancelled_at` (dolu), `updated_at` değişir.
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
-- 3) Durum geçmişi: 0051 kuralları aynen + iptal geçişleri.
--      (submitted, cancelled) `user`: yazan alıcı, aktör çağıran;
--      (submitted, cancelled) `system`: yalnız migrator (bağlantı iptali), aktör boş, bağlantı `cancelled`;
--      (approved|preparing, cancelled): yazan satıcı, aktör çağıran, gerekçe (not) kırpılmış 1–500.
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
                                          ('approved', 'preparing')) THEN
    IF v_ctx IS DISTINCT FROM NEW.seller_id OR NEW.actor_user_id IS DISTINCT FROM v_user THEN
      RAISE EXCEPTION 'order_status_history: satıcı geçişini yalnız satıcı yazar' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'order_status_history: geçiş kaydı bu adımda yazılamaz' USING ERRCODE = '23514';
END;
$$;
--> statement-breakpoint
-- 4) Bağlantı iptalinin çağıranı (iki DEFINER ortak kuralı): bağlantı `cancelled`; çağıran bağlantının
--    tarafı (işletme bağlamı) ya da platform (F2.18 arşivi: `ended_by_side = platform`, alıcı arşivli).
CREATE FUNCTION "connection_cancel_assert_caller"(p_connection_id uuid, p_fn text)
  RETURNS public.connections
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_business uuid := nullif(current_setting('app.business_id', true), '')::uuid;
  v_platform boolean := coalesce(nullif(current_setting('app.is_platform', true), ''), 'false') = 'true';
  v_conn public.connections%ROWTYPE;
BEGIN
  SELECT k.* INTO v_conn FROM public.connections k WHERE k.id = p_connection_id;
  IF NOT FOUND OR v_conn.status <> 'cancelled' THEN
    RAISE EXCEPTION '%: bağlantı iptal edilmiş olmalı', p_fn USING ERRCODE = '23514';
  END IF;
  IF v_platform THEN
    IF v_conn.ended_by_side IS DISTINCT FROM 'platform'
       OR NOT EXISTS (SELECT 1 FROM public.businesses b
                       WHERE b.id = v_conn.buyer_id AND b.status = 'archived') THEN
      RAISE EXCEPTION '%: platform yalnız arşivde kapatılan bağlantıda', p_fn USING ERRCODE = '42501';
    END IF;
  ELSIF v_business IS NULL OR v_business NOT IN (v_conn.seller_id, v_conn.buyer_id) THEN
    RAISE EXCEPTION '%: çağıran bağlantının tarafı olmalı', p_fn USING ERRCODE = '42501';
  END IF;
  RETURN v_conn;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "connection_cancel_assert_caller"(uuid, text) FROM PUBLIC;
--> statement-breakpoint
-- Yalnız denetim yapar (taraf ya da platform arşivi değilse hata); diğer DEFINER'lar gibi app_user'a açık
-- (security-definer bekçi testi D6), dönen satır çağıranın zaten görebildiği bağlantıdır.
GRANT EXECUTE ON FUNCTION "connection_cancel_assert_caller"(uuid, text) TO app_user;
--> statement-breakpoint
-- 5) US-025 AC3: iptal edilen bağlantının `submitted` siparişleri `cancelled` (aktör `system`, not
--    yok: bağlantı gerekçesi karşı tarafa sızmaz). Kimlikler uygulamadan (UUIDv7, `IdGenerator`):
--    `p_order_ids[i]` için geçmiş kimliği `p_history_ids[i]`. Listede olup artık `submitted` olmayan
--    (eşzamanlı onaylanmış) sipariş atlanır; satır `FOR UPDATE`. AC4: `approved` ve sonrası dokunulmaz.
CREATE FUNCTION "connection_cancel_submitted_orders"(
  p_connection_id uuid,
  p_order_ids uuid[],
  p_history_ids uuid[],
  p_now timestamptz
)
  RETURNS TABLE (order_id uuid)
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_conn public.connections%ROWTYPE;
  r record;
BEGIN
  v_conn := public.connection_cancel_assert_caller(p_connection_id, 'connection_cancel_submitted_orders');
  IF coalesce(cardinality(p_order_ids), 0) <> coalesce(cardinality(p_history_ids), 0) THEN
    RAISE EXCEPTION 'connection_cancel_submitted_orders: kimlik listeleri eşit olmalı' USING ERRCODE = '22023';
  END IF;
  FOR r IN
    SELECT o.id, o.seller_id, o.buyer_id, x.history_id
      FROM unnest(p_order_ids, p_history_ids) AS x(order_id, history_id)
      JOIN public.orders o ON o.id = x.order_id
     WHERE o.connection_id = v_conn.id AND o.status = 'submitted'
     ORDER BY o.id
       FOR UPDATE OF o
  LOOP
    UPDATE public.orders
       SET status = 'cancelled', cancelled_at = p_now, updated_at = p_now
     WHERE id = r.id AND status = 'submitted';
    IF FOUND THEN
      INSERT INTO public.order_status_history
        (id, order_id, seller_id, buyer_id, from_status, to_status, actor_user_id, actor_type, note, created_at)
      VALUES (r.history_id, r.id, r.seller_id, r.buyer_id, 'submitted', 'cancelled', NULL, 'system', NULL, p_now);
      order_id := r.id;
      RETURN NEXT;
    END IF;
  END LOOP;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "connection_cancel_submitted_orders"(uuid, uuid[], uuid[], timestamptz) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "connection_cancel_submitted_orders"(uuid, uuid[], uuid[], timestamptz) TO app_user;
--> statement-breakpoint
-- 6) US-025 AC2: perakendecinin bütün şube sepetlerinden o toptancının kalemleri silinir. Çift
--    arasında yeniden aktif bağlantı varsa hiçbir şey silinmez (sonradan çağrıyla sepet silinemesin).
--    Bu yüzden boşalan `pending_approval` sepeti `open`'a döner (F4.5 T3; onaylayıcı boş sepetle
--    kalmasın). Silinen kalem sayısı döner. Arşivde sepetler zaten silinmiştir (0048 tetikleyicisi).
CREATE FUNCTION "connection_cancel_clear_cart"(p_connection_id uuid, p_now timestamptz)
  RETURNS integer
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_conn public.connections%ROWTYPE;
  v_count integer;
  v_carts uuid[];
BEGIN
  v_conn := public.connection_cancel_assert_caller(p_connection_id, 'connection_cancel_clear_cart');
  IF EXISTS (SELECT 1 FROM public.connections k
              WHERE k.seller_id = v_conn.seller_id AND k.buyer_id = v_conn.buyer_id
                AND k.status = 'active') THEN
    RETURN 0;
  END IF;
  WITH deleted AS (
    DELETE FROM public.cart_items i
     WHERE i.buyer_id = v_conn.buyer_id AND i.seller_id = v_conn.seller_id
    RETURNING i.cart_id
  )
  SELECT count(*)::integer, array_agg(DISTINCT cart_id) INTO v_count, v_carts FROM deleted;
  IF v_count > 0 THEN
    UPDATE public.carts c
       SET status = 'open', submitted_by_user_id = NULL, submitted_at = NULL, updated_at = p_now
     WHERE c.id = ANY (v_carts)
       AND c.buyer_id = v_conn.buyer_id
       AND c.status = 'pending_approval'
       AND NOT EXISTS (SELECT 1 FROM public.cart_items i WHERE i.cart_id = c.id);
  END IF;
  RETURN v_count;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "connection_cancel_clear_cart"(uuid, timestamptz) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "connection_cancel_clear_cart"(uuid, timestamptz) TO app_user;
--> statement-breakpoint
-- 7) "Sipariş iptal edildi" alıcıları (kullanıcı kararı F4.5 K1 = A): iptal eden tarafın karşısı.
--    Çağıran alıcıysa toptancının `orders.approve` izinli aktif üyeleri; satıcıysa siparişi gönderen
--    (hâlâ aktif üyeyse) + o şubenin onaylayıcıları. Yalnız `cancelled` sipariş; yalnız kimlik.
CREATE FUNCTION "order_cancel_recipients"(p_order_id uuid)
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
    RAISE EXCEPTION 'order_cancel_recipients: işletme bağlamı gerekli' USING ERRCODE = '42501';
  END IF;
  SELECT o.* INTO v_order FROM public.orders o
   WHERE o.id = p_order_id AND o.status = 'cancelled'
     AND (o.seller_id = v_business OR o.buyer_id = v_business);
  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF v_business = v_order.buyer_id THEN
    RETURN QUERY
    SELECT DISTINCT m.user_id
      FROM public.memberships m
      JOIN public.role_permissions rp
        ON rp.role_id = m.role_id AND rp.permission_code = 'orders.approve'
     WHERE m.business_id = v_order.seller_id AND m.status = 'active'
     ORDER BY m.user_id;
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
REVOKE ALL ON FUNCTION "order_cancel_recipients"(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "order_cancel_recipients"(uuid) TO app_user;
--> statement-breakpoint
-- 8) Müfettiş #113 N1: siparişe bağlı stok hareketi siparişin durumuna uymalı. `reserve` yalnız
--    `submitted` (onay işlemi siparişi güncellemeden önce rezerve eder); `release` yalnız
--    `approved`/`preparing` (iptal işlemi siparişi güncellemeden önce bırakır); `ship` `approved`,
--    `preparing`, `ready_to_ship` (F5.1 daraltır). Siparişin satıcısı hareketin satıcısıdır (FK).
CREATE FUNCTION "stock_movements_order_guard"() RETURNS trigger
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
     OR (NEW.type = 'ship' AND v_status NOT IN ('approved', 'preparing', 'ready_to_ship')) THEN
    RAISE EXCEPTION 'stock_movements: % hareketi sipariş durumuna uymuyor', NEW.type USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "stock_movements_order_guard"() FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER "stock_movements_order_guard"
  BEFORE INSERT ON "stock_movements"
  FOR EACH ROW EXECUTE FUNCTION "stock_movements_order_guard"();
