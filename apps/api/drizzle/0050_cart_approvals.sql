CREATE TABLE "cart_approvals" (
	"id" uuid PRIMARY KEY NOT NULL,
	"cart_id" uuid NOT NULL,
	"buyer_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"action" text NOT NULL,
	"user_id" uuid NOT NULL,
	"note" text,
	"order_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "cart_approvals_action_check" CHECK ("cart_approvals"."action" in ('submitted', 'approved', 'returned')),
	CONSTRAINT "cart_approvals_note_check" CHECK ("cart_approvals"."note" is null or length("cart_approvals"."note") <= 500)
);
--> statement-breakpoint
ALTER TABLE "cart_approvals" ADD CONSTRAINT "cart_approvals_cart_fk" FOREIGN KEY ("cart_id","buyer_id") REFERENCES "public"."carts"("id","buyer_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cart_approvals_cart_idx" ON "cart_approvals" USING btree ("cart_id","created_at");--> statement-breakpoint
-- ===== Elle eklenen bölüm (F4.2a; kart docs/tasks/F4.2a.md; data-model §4.11 `cart_approvals`) =====
-- Sepetin şube onayı geçmişi (US-041, SF-04, R50). Perakendecinin T tablosu (`buyer_id`); yalnız
-- ekleme (UPDATE/DELETE izni yok). Sepet silinince (arşiv tetikleyicisi, kalıcı silme) bileşik FK
-- cascade ile gider; 0048 tetikleyicisi ve `business_purge_rows` değişmez. Toptancıya politika yok;
-- platform yalnız okur (check-rls yasak listesi).
--
-- 1) Modüller arası FK'lar: şube aynı perakendecinin (bileşik), işlemi yapan kullanıcı.
ALTER TABLE "cart_approvals" ADD CONSTRAINT "cart_approvals_branch_fk" FOREIGN KEY ("buyer_id","branch_id") REFERENCES "public"."branches"("business_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "cart_approvals" ADD CONSTRAINT "cart_approvals_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
-- 2) RLS (T): yalnız kendi işletmesi. FORCE: sahip (migrator) de politikaya tabi.
COMMENT ON TABLE "cart_approvals" IS 'rls:T';
--> statement-breakpoint
ALTER TABLE "cart_approvals" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "cart_approvals" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON TABLE "cart_approvals" FROM PUBLIC;
--> statement-breakpoint
CREATE POLICY "cart_approvals_tenant" ON "cart_approvals" FOR ALL
  USING ("buyer_id" = nullif(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK ("buyer_id" = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "cart_approvals_platform_select" ON "cart_approvals" FOR SELECT
  USING (current_setting('app.is_platform', true) = 'true');
--> statement-breakpoint
-- Arşiv/kalıcı silmede sepet cascade'i migrator sahipli tetikleyiciden çalışır; okuma ve silme
-- yalnız migrator'a açık (0048 `carts_definer_*` ile aynı desen).
CREATE POLICY "cart_approvals_definer_select" ON "cart_approvals" FOR SELECT TO migrator USING (true);
--> statement-breakpoint
CREATE POLICY "cart_approvals_definer_archive" ON "cart_approvals" FOR DELETE TO migrator USING (true);
--> statement-breakpoint
GRANT SELECT, INSERT ON TABLE "cart_approvals" TO app_user;
--> statement-breakpoint
GRANT SELECT ON TABLE "cart_approvals" TO readonly;
