ALTER TABLE "files" DROP CONSTRAINT "files_purpose_check";--> statement-breakpoint
CREATE UNIQUE INDEX "documents_statement_content_uq" ON "documents" USING btree ("seller_id","buyer_id","period_from","period_to","language_code","content_hash") WHERE "documents"."type" = 'statement';--> statement-breakpoint
-- F5.8 Mimar C3: dosya tekilliği dizininden önce mevcut tekrarlar denetlenir; varsa migration
-- anlaşılır hatayla durur (veri elle incelenmeden dizin kurulmaz).
DO $$
DECLARE
  v_count integer;
BEGIN
  SELECT count(*) INTO v_count FROM (
    SELECT file_id FROM public.documents WHERE file_id IS NOT NULL GROUP BY file_id HAVING count(*) > 1
  ) dup;
  IF v_count > 0 THEN
    RAISE EXCEPTION '0062: % dosya birden çok belgeye bağlı; documents_file_uq kurulamadı (önce elle inceleyin)', v_count
      USING ERRCODE = '23505';
  END IF;
END;
$$;
--> statement-breakpoint
CREATE UNIQUE INDEX "documents_file_uq" ON "documents" USING btree ("file_id") WHERE "documents"."file_id" is not null;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_statement_check" CHECK (("documents"."type" = 'statement') = ("documents"."order_id" is null and "documents"."period_from" is not null
        and "documents"."period_to" is not null and "documents"."period_from" <= "documents"."period_to"));--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_purpose_check" CHECK ("files"."purpose" in ('product_image', 'logo', 'delivery_photo', 'dispute_photo', 'import', 'order_document', 'statement'));--> statement-breakpoint
-- F5.8 (US-052, V15, R70; data-model §4.15). Elle yazılan kısım: `documents_guard` ekstre dalı,
-- iptal edilmiş onaylı siparişin belgesi (#119, Mimar E3/C4), `pending → ready`'de dosyanın belgeye
-- aitliği (#119: amaç = belge türü, sahibi yazan işletme, bir dosya tek belge), `document_file_ref`
-- iki amacı kabul eder, yeni DEFINER `document_statement_parties`.
CREATE OR REPLACE FUNCTION "documents_guard"() RETURNS trigger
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
    IF v_user IS NULL OR v_user IS DISTINCT FROM NEW.requested_by_user_id THEN
      RAISE EXCEPTION 'documents: isteyen çağıran kullanıcı olmalı' USING ERRCODE = '42501';
    END IF;
    IF NEW.status <> 'pending' OR NEW.file_id IS NOT NULL OR NEW.failure_code IS NOT NULL THEN
      RAISE EXCEPTION 'documents: yeni belge pending ve dosyasız olmalı' USING ERRCODE = '23514';
    END IF;
    IF NEW.type = 'statement' THEN
      -- Ekstre: çift arasında (iptal edilmiş olsa da) bağlantı kaydı olmalı (R68 ile aynı ölçüt).
      IF NOT EXISTS (SELECT 1 FROM public.connections c
                      WHERE c.seller_id = NEW.seller_id AND c.buyer_id = NEW.buyer_id) THEN
        RAISE EXCEPTION 'documents: ekstre yalnız bağlantı kaydı olan çifte' USING ERRCODE = '23514';
      END IF;
      RETURN NEW;
    END IF;
    IF NEW.type <> 'order_document' THEN
      RAISE EXCEPTION 'documents: bilinmeyen belge türü' USING ERRCODE = '23514';
    END IF;
    -- Sipariş belgesi: onaylanmış sipariş; iptal edilmişse yalnız önce onaylanmışsa (iptal bandıyla).
    IF NOT EXISTS (SELECT 1 FROM public.orders o
                    WHERE o.id = NEW.order_id
                      AND o.seller_id = NEW.seller_id
                      AND o.buyer_id = NEW.buyer_id
                      AND (o.status IN ('approved', 'preparing', 'ready_to_ship', 'shipped',
                                        'delivered_pending_confirmation', 'disputed', 'delivered')
                           OR (o.status = 'cancelled' AND o.approved_at IS NOT NULL))) THEN
      RAISE EXCEPTION 'documents: sipariş onaylanmış olmalı' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  -- UPDATE: kolon izni yalnız durum alanlarını açar; geçişler burada.
  IF OLD.status = 'pending' AND NEW.status = 'ready' THEN
    -- #119: dosya bu belge türünün amacında, yazan işletmenin hazır dosyası (tek belgeye bağlanması
    -- `documents_file_uq` ile).
    IF NOT EXISTS (SELECT 1 FROM public.files f
                    WHERE f.id = NEW.file_id
                      AND f.purpose = NEW.type
                      AND f.status = 'ready'
                      AND f.owner_business_id = v_ctx) THEN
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
CREATE OR REPLACE FUNCTION "document_file_ref"(p_document_id uuid)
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
     AND f.purpose = d.type
     AND (d.seller_id = v_business OR d.buyer_id = v_business);
END;
$$;
--> statement-breakpoint
-- `document_statement_parties` (DEFINER, F5.8): ekstredeki iki tarafın ünvanı, VÖEN'i ve satıcının
-- saat dilimi. Yalnız işletme bağlamında, çağıran çiftin tarafıysa ve çift arasında bağlantı kaydı
-- varsa; değilse satır yok. Kişisel veri (iletişim, telefon, adres) dönmez.
CREATE FUNCTION "document_statement_parties"(p_seller_id uuid, p_buyer_id uuid)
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
    RAISE EXCEPTION 'document_statement_parties: işletme bağlamı gerekli' USING ERRCODE = '42501';
  END IF;
  IF v_business IS DISTINCT FROM p_seller_id AND v_business IS DISTINCT FROM p_buyer_id THEN
    RETURN;
  END IF;
  RETURN QUERY
  SELECT s.legal_name, s.voen::text, s.timezone, b.legal_name, b.voen::text
    FROM public.businesses s
    JOIN public.businesses b ON b.id = p_buyer_id
   WHERE s.id = p_seller_id
     AND EXISTS (SELECT 1 FROM public.connections c
                  WHERE c.seller_id = p_seller_id AND c.buyer_id = p_buyer_id);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "document_statement_parties"(uuid, uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "document_statement_parties"(uuid, uuid) TO app_user;
