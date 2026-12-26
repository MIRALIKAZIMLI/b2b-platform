CREATE TABLE "courier_cash" (
	"id" uuid PRIMARY KEY NOT NULL,
	"seller_id" uuid NOT NULL,
	"courier_membership_id" uuid NOT NULL,
	"payment_id" uuid NOT NULL,
	"delivery_id" uuid NOT NULL,
	"buyer_id" uuid NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"currency_code" char(3) NOT NULL,
	"status" text NOT NULL,
	"handed_over_at" timestamp with time zone,
	"confirmed_by" uuid,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "courier_cash_status_check" CHECK ("courier_cash"."status" in ('held', 'handed_over')),
	CONSTRAINT "courier_cash_amount_check" CHECK ("courier_cash"."amount" > 0),
	CONSTRAINT "courier_cash_currency_check" CHECK ("courier_cash"."currency_code" ~ '^[A-Z]{3}$'),
	CONSTRAINT "courier_cash_handover_check" CHECK (("courier_cash"."status" = 'handed_over') = ("courier_cash"."handed_over_at" is not null and "courier_cash"."confirmed_by" is not null))
);
--> statement-breakpoint
CREATE TABLE "payments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"seller_id" uuid NOT NULL,
	"buyer_id" uuid NOT NULL,
	"currency_code" char(3) NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"method" text NOT NULL,
	"received_at" timestamp with time zone NOT NULL,
	"status" text NOT NULL,
	"entered_by_user_id" uuid NOT NULL,
	"reviewed_by_user_id" uuid,
	"reviewed_at" timestamp with time zone,
	"review_note" text,
	"delivery_id" uuid,
	"provider" text DEFAULT 'manual' NOT NULL,
	"note" text,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "payments_method_check" CHECK ("payments"."method" in ('cash', 'bank_transfer', 'card')),
	CONSTRAINT "payments_status_check" CHECK ("payments"."status" in ('pending_review', 'posted', 'rejected')),
	CONSTRAINT "payments_amount_check" CHECK ("payments"."amount" > 0),
	CONSTRAINT "payments_currency_check" CHECK ("payments"."currency_code" ~ '^[A-Z]{3}$'),
	CONSTRAINT "payments_pair_check" CHECK ("payments"."seller_id" <> "payments"."buyer_id"),
	CONSTRAINT "payments_provider_check" CHECK ("payments"."provider" = 'manual'),
	CONSTRAINT "payments_note_check" CHECK ("payments"."note" is null or (char_length("payments"."note") between 1 and 500 and "payments"."note" = btrim("payments"."note"))),
	CONSTRAINT "payments_review_note_check" CHECK ("payments"."review_note" is null or (char_length("payments"."review_note") between 1 and 500 and "payments"."review_note" = btrim("payments"."review_note"))),
	CONSTRAINT "payments_delivery_cash_check" CHECK ("payments"."delivery_id" is null or "payments"."method" = 'cash'),
	CONSTRAINT "payments_review_check" CHECK (("payments"."reviewed_by_user_id" is null) = ("payments"."reviewed_at" is null))
);
--> statement-breakpoint
ALTER TABLE "courier_cash" ADD CONSTRAINT "courier_cash_seller_id_businesses_id_fk" FOREIGN KEY ("seller_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "courier_cash" ADD CONSTRAINT "courier_cash_buyer_id_businesses_id_fk" FOREIGN KEY ("buyer_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_seller_id_businesses_id_fk" FOREIGN KEY ("seller_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_buyer_id_businesses_id_fk" FOREIGN KEY ("buyer_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "courier_cash_payment_uq" ON "courier_cash" USING btree ("payment_id");--> statement-breakpoint
CREATE INDEX "courier_cash_seller_status_idx" ON "courier_cash" USING btree ("seller_id","status","courier_membership_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payments_delivery_uq" ON "payments" USING btree ("delivery_id") WHERE "payments"."delivery_id" is not null;--> statement-breakpoint
CREATE INDEX "payments_seller_status_idx" ON "payments" USING btree ("seller_id","status","received_at");--> statement-breakpoint
CREATE INDEX "payments_buyer_status_idx" ON "payments" USING btree ("buyer_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "ledger_entries_payment_uq" ON "ledger_entries" USING btree ("payment_id") WHERE "ledger_entries"."type" = 'payment';--> statement-breakpoint
-- F5.7a tahsilat, kapıda tahsilat, kargocu nakdi (kart docs/tasks/F5.7a.md; data-model §4.14;
-- state-machines §7, §7a; US-051; R64, R66–R68; kararlar S3 = A, K1 = A; Mimar M1–M3, E1–E9, C1–C3).
-- Elle eklenen bölüm: FK'lar, RLS (`payments` P, `courier_cash` T), kolon izinleri, bekçiler,
-- ertelenmiş bütünlük kısıtları (C1), `ledger_entries` `payment` dalı ve geçmiş fonksiyonları.
-- Birinci savunma `PaymentsService`; tetikleyiciler ikinci savunmadır. Satır silinmez (NFR-68).
-- 1) FK'lar (bileşik üyelik FK'sı deliveries kalıbı; döngüsel TS içe aktarması olmadan).
ALTER TABLE "payments" ADD CONSTRAINT "payments_entered_by_fk" FOREIGN KEY ("entered_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_reviewed_by_fk" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_delivery_fk" FOREIGN KEY ("delivery_id") REFERENCES "public"."deliveries"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "courier_cash" ADD CONSTRAINT "courier_cash_courier_fk" FOREIGN KEY ("seller_id","courier_membership_id") REFERENCES "public"."memberships"("business_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "courier_cash" ADD CONSTRAINT "courier_cash_payment_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payments"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "courier_cash" ADD CONSTRAINT "courier_cash_delivery_fk" FOREIGN KEY ("delivery_id") REFERENCES "public"."deliveries"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "courier_cash" ADD CONSTRAINT "courier_cash_confirmed_by_fk" FOREIGN KEY ("confirmed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_payment_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payments"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
-- 2) `payments` (P): taraflar okur (alıcı yalnız `posted`, Mimar E3), yalnız satıcı ekler ve karar
--    verir; platform yalnız okur (data-model §1.1, check-rls yasak listesi).
COMMENT ON TABLE "payments" IS 'rls:P';
--> statement-breakpoint
ALTER TABLE "payments" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "payments" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON TABLE "payments" FROM PUBLIC;
--> statement-breakpoint
CREATE POLICY "payments_party_select" ON "payments" FOR SELECT
  USING ("seller_id" = nullif(current_setting('app.business_id', true), '')::uuid
      OR ("buyer_id" = nullif(current_setting('app.business_id', true), '')::uuid AND "status" = 'posted'));
--> statement-breakpoint
CREATE POLICY "payments_seller_insert" ON "payments" FOR INSERT
  WITH CHECK ("seller_id" = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "payments_seller_update" ON "payments" FOR UPDATE
  USING ("seller_id" = nullif(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK ("seller_id" = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "payments_platform_select" ON "payments" FOR SELECT
  USING (current_setting('app.is_platform', true) = 'true');
--> statement-breakpoint
-- Geçmiş fonksiyonları ve DEFINER'lar (migrator) okur.
CREATE POLICY "payments_definer_select" ON "payments" FOR SELECT TO migrator USING (true);
--> statement-breakpoint
GRANT SELECT, INSERT ON TABLE "payments" TO app_user;
--> statement-breakpoint
GRANT UPDATE ("status", "reviewed_by_user_id", "reviewed_at", "review_note", "updated_at") ON TABLE "payments" TO app_user;
--> statement-breakpoint
GRANT SELECT ON TABLE "payments" TO readonly;
--> statement-breakpoint
-- 3) `courier_cash` (T: `seller_id`): yalnız toptancının kendi satırları; perakendeciye politika yok.
COMMENT ON TABLE "courier_cash" IS 'rls:T';
--> statement-breakpoint
ALTER TABLE "courier_cash" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "courier_cash" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON TABLE "courier_cash" FROM PUBLIC;
--> statement-breakpoint
CREATE POLICY "courier_cash_tenant" ON "courier_cash" FOR ALL
  USING ("seller_id" = nullif(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK ("seller_id" = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "courier_cash_platform_select" ON "courier_cash" FOR SELECT
  USING (current_setting('app.is_platform', true) = 'true');
--> statement-breakpoint
CREATE POLICY "courier_cash_definer_select" ON "courier_cash" FOR SELECT TO migrator USING (true);
--> statement-breakpoint
GRANT SELECT, INSERT ON TABLE "courier_cash" TO app_user;
--> statement-breakpoint
GRANT UPDATE ("status", "handed_over_at", "confirmed_by", "updated_at") ON TABLE "courier_cash" TO app_user;
--> statement-breakpoint
GRANT SELECT ON TABLE "courier_cash" TO readonly;
--> statement-breakpoint
-- 4) Ödeme ekleme bekçisi (çağıranın bağlamıyla; DEFINER değil). Kapsam `all` olmayan giriş yalnız
--    `pending_review` doğar (E1); kapıda tahsilat kendi kargocusunun `in_transit` teslimatında (M1).
CREATE FUNCTION "payments_guard"() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_ctx uuid := nullif(current_setting('app.business_id', true), '')::uuid;
  v_user uuid := nullif(current_setting('app.user_id', true), '')::uuid;
  v_platform boolean := coalesce(nullif(current_setting('app.is_platform', true), ''), 'false') = 'true';
  v_delivery public.deliveries%ROWTYPE;
  v_currency char(3);
BEGIN
  IF v_platform OR v_ctx IS NULL OR v_ctx IS DISTINCT FROM NEW.seller_id THEN
    RAISE EXCEPTION 'payments: yalnız çiftin satıcısı yazar' USING ERRCODE = '42501';
  END IF;
  IF v_user IS NULL OR v_user IS DISTINCT FROM NEW.entered_by_user_id THEN
    RAISE EXCEPTION 'payments: kaydı giren çağıran kullanıcı olmalı' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.connections c
                  WHERE c.seller_id = NEW.seller_id AND c.buyer_id = NEW.buyer_id) THEN
    RAISE EXCEPTION 'payments: çiftin bağlantı kaydı yok' USING ERRCODE = '23514';
  END IF;
  IF NEW.status NOT IN ('posted', 'pending_review')
     OR NEW.reviewed_by_user_id IS NOT NULL OR NEW.reviewed_at IS NOT NULL OR NEW.review_note IS NOT NULL THEN
    RAISE EXCEPTION 'payments: ödeme posted ya da pending_review doğar, incelenmemiş' USING ERRCODE = '23514';
  END IF;
  IF NEW.delivery_id IS NOT NULL THEN
    SELECT d.* INTO v_delivery FROM public.deliveries d WHERE d.id = NEW.delivery_id;
    SELECT o.currency_code INTO v_currency FROM public.orders o WHERE o.id = v_delivery.order_id;
    IF v_delivery.id IS NULL
       OR v_delivery.seller_id <> NEW.seller_id OR v_delivery.buyer_id <> NEW.buyer_id
       OR v_delivery.provider <> 'own_courier' OR v_delivery.status <> 'in_transit'
       OR public.delivery_courier_user(v_delivery.seller_id, v_delivery.courier_membership_id) IS DISTINCT FROM v_user
       OR v_currency IS DISTINCT FROM NEW.currency_code
       OR NEW.status <> 'posted' THEN
      RAISE EXCEPTION 'payments: kapıda tahsilat kendi kargocusunun yoldaki teslimatında, sipariş para biriminde' USING ERRCODE = '23514';
    END IF;
  ELSIF NEW.status = 'posted'
        AND NOT EXISTS (SELECT 1 FROM public.memberships m
                          JOIN public.role_permissions rp ON rp.role_id = m.role_id
                         WHERE m.business_id = v_ctx AND m.user_id = v_user AND m.status = 'active'
                           AND rp.permission_code = 'ledger.payment.create' AND rp.scope = 'all') THEN
    RAISE EXCEPTION 'payments: doğrudan posted yalnız tam kapsamlı tahsilat yetkisiyle' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "payments_guard"() FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER "payments_guard" BEFORE INSERT ON "payments"
  FOR EACH ROW EXECUTE FUNCTION "payments_guard"();
--> statement-breakpoint
-- 5) Karar bekçisi (M2): yalnız `pending_review → posted | rejected`, bir kez; inceleyen giren değil.
CREATE FUNCTION "payments_update_guard"() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_ctx uuid := nullif(current_setting('app.business_id', true), '')::uuid;
  v_user uuid := nullif(current_setting('app.user_id', true), '')::uuid;
  v_platform boolean := coalesce(nullif(current_setting('app.is_platform', true), ''), 'false') = 'true';
BEGIN
  IF v_platform OR v_ctx IS NULL OR v_ctx IS DISTINCT FROM OLD.seller_id
     OR v_user IS NULL OR NEW.reviewed_by_user_id IS DISTINCT FROM v_user THEN
    RAISE EXCEPTION 'payments: kararı satıcının çağıran kullanıcısı verir' USING ERRCODE = '42501';
  END IF;
  IF NEW.reviewed_by_user_id = OLD.entered_by_user_id THEN
    RAISE EXCEPTION 'payments: giren kendi tahsilatına karar veremez' USING ERRCODE = '42501';
  END IF;
  IF OLD.status <> 'pending_review' OR NEW.status NOT IN ('posted', 'rejected') OR NEW.reviewed_at IS NULL THEN
    RAISE EXCEPTION 'payments: yalnız onay bekleyen tahsilata bir kez karar verilir' USING ERRCODE = '23514';
  END IF;
  IF (NEW.id, NEW.seller_id, NEW.buyer_id, NEW.currency_code, NEW.amount, NEW.method, NEW.received_at,
      NEW.entered_by_user_id, NEW.delivery_id, NEW.provider, NEW.note, NEW.created_at)
     IS DISTINCT FROM
     (OLD.id, OLD.seller_id, OLD.buyer_id, OLD.currency_code, OLD.amount, OLD.method, OLD.received_at,
      OLD.entered_by_user_id, OLD.delivery_id, OLD.provider, OLD.note, OLD.created_at) THEN
    RAISE EXCEPTION 'payments: tahsilatın yalnız karar alanları değişir' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "payments_update_guard"() FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER "payments_update_guard" BEFORE UPDATE ON "payments"
  FOR EACH ROW EXECUTE FUNCTION "payments_update_guard"();
--> statement-breakpoint
-- Tahsilat ve kargocu nakdi silinmez (yetkili rol için de; NFR-68).
CREATE FUNCTION "payments_no_delete"() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION '%: kayıt silinemez', TG_TABLE_NAME USING ERRCODE = '42501';
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "payments_no_delete"() FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER "payments_no_delete" BEFORE DELETE ON "payments"
  FOR EACH ROW EXECUTE FUNCTION "payments_no_delete"();
--> statement-breakpoint
CREATE TRIGGER "payments_no_truncate" BEFORE TRUNCATE ON "payments"
  FOR EACH STATEMENT EXECUTE FUNCTION "payments_no_delete"();
--> statement-breakpoint
CREATE TRIGGER "courier_cash_no_delete" BEFORE DELETE ON "courier_cash"
  FOR EACH ROW EXECUTE FUNCTION "payments_no_delete"();
--> statement-breakpoint
CREATE TRIGGER "courier_cash_no_truncate" BEFORE TRUNCATE ON "courier_cash"
  FOR EACH STATEMENT EXECUTE FUNCTION "payments_no_delete"();
--> statement-breakpoint
-- 6) Kargocu nakdi bekçileri: ödemenin aynası olarak doğar (`held`), yalnız `held → handed_over` bir kez.
CREATE FUNCTION "courier_cash_guard"() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_ctx uuid := nullif(current_setting('app.business_id', true), '')::uuid;
  v_platform boolean := coalesce(nullif(current_setting('app.is_platform', true), ''), 'false') = 'true';
  v_payment public.payments%ROWTYPE;
  v_courier uuid;
BEGIN
  IF v_platform OR v_ctx IS NULL OR v_ctx IS DISTINCT FROM NEW.seller_id THEN
    RAISE EXCEPTION 'courier_cash: yalnız satıcı yazar' USING ERRCODE = '42501';
  END IF;
  SELECT p.* INTO v_payment FROM public.payments p WHERE p.id = NEW.payment_id;
  SELECT d.courier_membership_id INTO v_courier FROM public.deliveries d WHERE d.id = NEW.delivery_id;
  IF v_payment.id IS NULL
     OR v_payment.seller_id <> NEW.seller_id OR v_payment.buyer_id <> NEW.buyer_id
     OR v_payment.status <> 'posted' OR v_payment.method <> 'cash'
     OR v_payment.delivery_id IS DISTINCT FROM NEW.delivery_id
     OR v_payment.amount <> NEW.amount OR v_payment.currency_code <> NEW.currency_code
     OR v_courier IS DISTINCT FROM NEW.courier_membership_id
     OR NEW.status <> 'held' OR NEW.handed_over_at IS NOT NULL OR NEW.confirmed_by IS NOT NULL THEN
    RAISE EXCEPTION 'courier_cash: nakit kapıda tahsilatın aynası olarak held doğar' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "courier_cash_guard"() FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER "courier_cash_guard" BEFORE INSERT ON "courier_cash"
  FOR EACH ROW EXECUTE FUNCTION "courier_cash_guard"();
--> statement-breakpoint
CREATE FUNCTION "courier_cash_update_guard"() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_ctx uuid := nullif(current_setting('app.business_id', true), '')::uuid;
  v_user uuid := nullif(current_setting('app.user_id', true), '')::uuid;
  v_platform boolean := coalesce(nullif(current_setting('app.is_platform', true), ''), 'false') = 'true';
BEGIN
  IF v_platform OR v_ctx IS NULL OR v_ctx IS DISTINCT FROM OLD.seller_id
     OR v_user IS NULL OR NEW.confirmed_by IS DISTINCT FROM v_user THEN
    RAISE EXCEPTION 'courier_cash: teslim almayı satıcının çağıran kullanıcısı onaylar' USING ERRCODE = '42501';
  END IF;
  IF OLD.status <> 'held' OR NEW.status <> 'handed_over' OR NEW.handed_over_at IS NULL THEN
    RAISE EXCEPTION 'courier_cash: nakit yalnız bir kez teslim alınır' USING ERRCODE = '23514';
  END IF;
  IF (NEW.id, NEW.seller_id, NEW.courier_membership_id, NEW.payment_id, NEW.delivery_id, NEW.buyer_id,
      NEW.amount, NEW.currency_code, NEW.created_at)
     IS DISTINCT FROM
     (OLD.id, OLD.seller_id, OLD.courier_membership_id, OLD.payment_id, OLD.delivery_id, OLD.buyer_id,
      OLD.amount, OLD.currency_code, OLD.created_at) THEN
    RAISE EXCEPTION 'courier_cash: yalnız teslim alanları değişir' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "courier_cash_update_guard"() FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER "courier_cash_update_guard" BEFORE UPDATE ON "courier_cash"
  FOR EACH ROW EXECUTE FUNCTION "courier_cash_update_guard"();
--> statement-breakpoint
-- 7) C1: ertelenmiş bütünlük kısıtları (0059 `orders_delivered_ledger` kalıbı). `posted` ödemenin
--    commit'te tam bir `payment` alacağı; kapıda tahsilatın commit'te kargocu nakdi satırı olmalı.
CREATE FUNCTION "payments_posted_ledger_check"() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF NEW.status = 'posted'
     AND NOT EXISTS (SELECT 1 FROM public.ledger_entries e
                      WHERE e.payment_id = NEW.id AND e.type = 'payment'
                        AND e.seller_id = NEW.seller_id AND e.buyer_id = NEW.buyer_id
                        AND e.currency_code = NEW.currency_code
                        AND e.credit = NEW.amount AND e.debit = 0) THEN
    RAISE EXCEPTION 'payments: kesinleşen tahsilatın cari alacağı yazılmadı' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "payments_posted_ledger_check"() FROM PUBLIC;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER "payments_posted_ledger" AFTER INSERT OR UPDATE OF "status" ON "payments"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  WHEN (NEW.status = 'posted')
  EXECUTE FUNCTION "payments_posted_ledger_check"();
--> statement-breakpoint
CREATE FUNCTION "payments_delivery_cash_check"() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.courier_cash c WHERE c.payment_id = NEW.id) THEN
    RAISE EXCEPTION 'payments: kapıda tahsilatın kargocu nakdi yazılmadı' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "payments_delivery_cash_check"() FROM PUBLIC;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER "payments_delivery_cash" AFTER INSERT ON "payments"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  WHEN (NEW.delivery_id IS NOT NULL)
  EXECUTE FUNCTION "payments_delivery_cash_check"();
--> statement-breakpoint
-- 8) `ledger_entries_guard` yeniden yazılır (0060 gövdesi + F5.7a `payment` dalı; diğer dallar aynı).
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
  v_payment public.payments%ROWTYPE;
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
  -- F5.7a (US-051): tahsilat alacağı. Ödeme aynı çift ve para biriminde, `posted`; tutar ödeme kadar
  -- alacak; vadesiz, gerekçesiz, sipariş/ters kayıt bağı yok. Ödeme başına tek kayıt benzersiz dizinde.
  IF NEW.type = 'payment' THEN
    SELECT p.* INTO v_payment FROM public.payments p WHERE p.id = NEW.payment_id;
    IF v_payment.id IS NULL
       OR v_payment.seller_id <> NEW.seller_id OR v_payment.buyer_id <> NEW.buyer_id
       OR v_payment.currency_code <> NEW.currency_code
       OR v_payment.status <> 'posted' THEN
      RAISE EXCEPTION 'ledger_entries: tahsilat alacağı kesinleşmiş ödemenin çiftine ve para birimine' USING ERRCODE = '23514';
    END IF;
    IF NEW.credit <> v_payment.amount OR NEW.debit <> 0 THEN
      RAISE EXCEPTION 'ledger_entries: tahsilat alacağı ödeme tutarı kadar' USING ERRCODE = '23514';
    END IF;
    IF NEW.due_date IS NOT NULL OR NEW.order_id IS NOT NULL OR NEW.reverses_entry_id IS NOT NULL
       OR NEW.note IS NOT NULL THEN
      RAISE EXCEPTION 'ledger_entries: tahsilat alacağı vadesiz, gerekçesiz ve yalnız ödemeye bağlı' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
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
-- 9) R40, R64: tahsilat "geçmiş"tir (bağlantı kaydı zaten şart; açık yazım). `business_purge_rows`
--    ödeme ve kargocu nakdine ulaşmaz ve değişmez.
CREATE OR REPLACE FUNCTION "business_has_history"(p_business_id uuid) RETURNS boolean
  LANGUAGE sql
  STABLE
  SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT EXISTS (SELECT 1 FROM public.connections x WHERE x.buyer_id = p_business_id)
      OR EXISTS (SELECT 1 FROM public.connection_requests x WHERE x.buyer_id = p_business_id)
      OR EXISTS (SELECT 1 FROM public.blocks x WHERE x.buyer_id = p_business_id)
      OR EXISTS (SELECT 1 FROM public.orders x WHERE x.buyer_id = p_business_id)
      OR EXISTS (SELECT 1 FROM public.ledger_entries x WHERE x.buyer_id = p_business_id)
      OR EXISTS (SELECT 1 FROM public.payments x WHERE x.buyer_id = p_business_id);
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "business_has_history"(uuid) FROM PUBLIC;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "dormant_eligible"(p_business_id uuid) RETURNS boolean
  LANGUAGE sql
  STABLE
  SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.businesses b
      JOIN public.business_capabilities c
        ON c.business_id = b.id AND c.capability = 'buyer' AND c.status = 'approved'
     WHERE b.id = p_business_id
       AND b.status IN ('active', 'dormant')
       AND NOT EXISTS (SELECT 1 FROM public.connections x WHERE x.buyer_id = b.id)
       AND NOT EXISTS (SELECT 1 FROM public.orders x WHERE x.buyer_id = b.id)
       AND NOT EXISTS (SELECT 1 FROM public.ledger_entries x WHERE x.buyer_id = b.id)
       AND NOT EXISTS (SELECT 1 FROM public.payments x WHERE x.buyer_id = b.id)
  );
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "dormant_eligible"(uuid) FROM PUBLIC;
