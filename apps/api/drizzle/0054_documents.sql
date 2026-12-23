CREATE TABLE "documents" (
	"id" uuid PRIMARY KEY NOT NULL,
	"seller_id" uuid NOT NULL,
	"buyer_id" uuid NOT NULL,
	"type" text NOT NULL,
	"order_id" uuid,
	"period_from" date,
	"period_to" date,
	"language_code" char(2) NOT NULL,
	"content_hash" char(64) NOT NULL,
	"file_id" uuid,
	"status" text NOT NULL,
	"failure_code" text,
	"requested_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "documents_type_check" CHECK ("documents"."type" in ('order_document', 'statement')),
	CONSTRAINT "documents_order_check" CHECK ("documents"."type" <> 'order_document' or "documents"."order_id" is not null),
	CONSTRAINT "documents_status_check" CHECK ("documents"."status" in ('pending', 'ready', 'failed')),
	CONSTRAINT "documents_file_check" CHECK (("documents"."status" = 'ready') = ("documents"."file_id" is not null)),
	CONSTRAINT "documents_failure_check" CHECK (("documents"."status" = 'failed') = ("documents"."failure_code" is not null)
        and ("documents"."failure_code" is null or "documents"."failure_code" in ('RENDER_FAILED', 'STORAGE_FAILED'))),
	CONSTRAINT "documents_language_check" CHECK ("documents"."language_code" ~ '^[a-z]{2}$'),
	CONSTRAINT "documents_content_hash_check" CHECK ("documents"."content_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
ALTER TABLE "files" DROP CONSTRAINT "files_purpose_check";--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_order_fk" FOREIGN KEY ("order_id","seller_id","buyer_id") REFERENCES "public"."orders"("id","seller_id","buyer_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "documents_order_content_uq" ON "documents" USING btree ("order_id","language_code","content_hash") WHERE "documents"."type" = 'order_document';--> statement-breakpoint
CREATE INDEX "documents_seller_idx" ON "documents" USING btree ("seller_id");--> statement-breakpoint
CREATE INDEX "documents_buyer_idx" ON "documents" USING btree ("buyer_id");--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_purpose_check" CHECK ("files"."purpose" in ('product_image', 'logo', 'delivery_photo', 'dispute_photo', 'import', 'order_document'));--> statement-breakpoint
-- F4.7 (US-044, R53; data-model §4.15). Elle yazılan kısım: modüller arası FK'lar, RLS (P),
-- kolon düzeyinde güncelleme izni, `documents_guard` ve iki DEFINER. Belge ticari kayıttır
-- (NFR-68): silme izni yok, `business_purge_rows`'a girmez.
ALTER TABLE "documents" ADD CONSTRAINT "documents_file_fk" FOREIGN KEY ("file_id") REFERENCES "public"."files"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_requested_by_fk" FOREIGN KEY ("requested_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
COMMENT ON TABLE "documents" IS 'rls:P';
--> statement-breakpoint
ALTER TABLE "documents" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "documents" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "documents_party_select" ON "documents" FOR SELECT
  USING ("seller_id" = nullif(current_setting('app.business_id', true), '')::uuid
      OR "buyer_id" = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "documents_party_insert" ON "documents" FOR INSERT
  WITH CHECK ("seller_id" = nullif(current_setting('app.business_id', true), '')::uuid
      OR "buyer_id" = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "documents_party_update" ON "documents" FOR UPDATE
  USING ("seller_id" = nullif(current_setting('app.business_id', true), '')::uuid
      OR "buyer_id" = nullif(current_setting('app.business_id', true), '')::uuid)
  WITH CHECK ("seller_id" = nullif(current_setting('app.business_id', true), '')::uuid
      OR "buyer_id" = nullif(current_setting('app.business_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "documents_platform_select" ON "documents" FOR SELECT
  USING (current_setting('app.is_platform', true) = 'true');
--> statement-breakpoint
-- `document_file_ref` (DEFINER, migrator) belgeyi okur.
CREATE POLICY "documents_definer_select" ON "documents" FOR SELECT TO migrator USING (true);
--> statement-breakpoint
GRANT SELECT, INSERT ON TABLE "documents" TO app_user;
--> statement-breakpoint
GRANT UPDATE ("status", "file_id", "failure_code", "updated_at") ON TABLE "documents" TO app_user;
--> statement-breakpoint
GRANT SELECT ON TABLE "documents" TO readonly;
--> statement-breakpoint
-- Guard (R44 kalıbı, ikinci savunma; birincisi `DocumentsService`). Çağıranın bağlamıyla çalışır
-- (DEFINER değil): sipariş ve dosya okuması kendi RLS'iyle.
CREATE FUNCTION "documents_guard"() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_ctx uuid := nullif(current_setting('app.business_id', true), '')::uuid;
  v_user uuid := nullif(current_setting('app.user_id', true), '')::uuid;
BEGIN
  IF v_ctx IS NULL OR (v_ctx IS DISTINCT FROM NEW.seller_id AND v_ctx IS DISTINCT FROM NEW.buyer_id) THEN
    RAISE EXCEPTION 'documents: yalnız belgenin tarafı yazar' USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.type <> 'order_document' THEN
      RAISE EXCEPTION 'documents: bu adımda yalnız sipariş belgesi' USING ERRCODE = '23514';
    END IF;
    IF v_user IS NULL OR v_user IS DISTINCT FROM NEW.requested_by_user_id THEN
      RAISE EXCEPTION 'documents: isteyen çağıran kullanıcı olmalı' USING ERRCODE = '42501';
    END IF;
    IF NEW.status <> 'pending' OR NEW.file_id IS NOT NULL OR NEW.failure_code IS NOT NULL THEN
      RAISE EXCEPTION 'documents: yeni belge pending ve dosyasız olmalı' USING ERRCODE = '23514';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.orders o
                    WHERE o.id = NEW.order_id
                      AND o.seller_id = NEW.seller_id
                      AND o.buyer_id = NEW.buyer_id
                      AND o.status IN ('approved', 'preparing', 'ready_to_ship', 'shipped',
                                       'delivered_pending_confirmation', 'disputed', 'delivered')) THEN
      RAISE EXCEPTION 'documents: sipariş onaylanmış olmalı' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  -- UPDATE: kolon izni yalnız durum alanlarını açar; geçişler burada.
  IF OLD.status = 'pending' AND NEW.status = 'ready' THEN
    IF NOT EXISTS (SELECT 1 FROM public.files f
                    WHERE f.id = NEW.file_id
                      AND f.purpose = 'order_document'
                      AND f.status = 'ready'
                      AND f.owner_business_id IN (NEW.seller_id, NEW.buyer_id)) THEN
      RAISE EXCEPTION 'documents: dosya belgenin hazır PDF dosyası olmalı' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  IF (OLD.status = 'pending' AND NEW.status = 'failed')
     OR (OLD.status = 'failed' AND NEW.status = 'pending') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'documents: geçersiz durum geçişi % → %', OLD.status, NEW.status USING ERRCODE = '23514';
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "documents_guard"() FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER "documents_guard"
  BEFORE INSERT OR UPDATE ON "documents"
  FOR EACH ROW EXECUTE FUNCTION "documents_guard"();
--> statement-breakpoint
-- `document_order_parties` (DEFINER): belgedeki iki tarafın ünvanı, VÖEN'i ve satıcının saat
-- dilimi (US-044 AC1). Yalnız işletme bağlamında ve yalnız çağıran siparişin tarafıysa; değilse
-- satır yok. Kişisel veri (iletişim, telefon) dönmez.
CREATE FUNCTION "document_order_parties"(p_order_id uuid)
  RETURNS TABLE (seller_legal_name text, seller_voen text, seller_timezone text,
                 buyer_legal_name text, buyer_voen text)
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
    RAISE EXCEPTION 'document_order_parties: işletme bağlamı gerekli' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT s.legal_name, s.voen::text, s.timezone, b.legal_name, b.voen::text
    FROM public.orders o
    JOIN public.businesses s ON s.id = o.seller_id
    JOIN public.businesses b ON b.id = o.buyer_id
   WHERE o.id = p_order_id
     AND (o.seller_id = v_business OR o.buyer_id = v_business);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "document_order_parties"(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "document_order_parties"(uuid) TO app_user;
--> statement-breakpoint
-- `document_file_ref` (DEFINER): hazır belgenin dosya nesnesi. Dosya onu üreten tarafın `files`
-- satırıdır (T); karşı taraf onu RLS ile göremez, bu yüzden yalnız buradan, yalnız çağıran
-- belgenin tarafıysa ve belge `ready` ise.
CREATE FUNCTION "document_file_ref"(p_document_id uuid)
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
    RAISE EXCEPTION 'document_file_ref: işletme bağlamı gerekli' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT f.bucket, f.object_key
    FROM public.documents d
    JOIN public.files f ON f.id = d.file_id
   WHERE d.id = p_document_id
     AND d.status = 'ready'
     AND f.status = 'ready'
     AND f.purpose = 'order_document'
     AND (d.seller_id = v_business OR d.buyer_id = v_business);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "document_file_ref"(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "document_file_ref"(uuid) TO app_user;
