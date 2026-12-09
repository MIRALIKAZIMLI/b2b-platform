# AI bağlam özeti

Usta ve Müfettiş göreve başlarken önce bu dosyayı ve görev kartını okur. Müfettiş ayrıca [review-guide.md](07-ai-development/review-guide.md) dosyasını okur. Bu dosya bir **özettir** (≤ 15 KB, H12); ayrıntı bağlantılı belgededir, çelişkide belge geçerlidir. Her PR gerekiyorsa bu dosyayı günceller; uzun ayrıntı arşive gider, buraya bir satır ve bağlantı kalır.

Son güncelleme: 2026-12-09 (F4.6b web sipariş ekranları).

**Arşiv (varsayılan okunmaz):** [ai-context-archive-steps.md](ai-context-archive-steps.md) (F0–F3 her adımın ayrıntısı) · [ai-context-archive-decisions.md](ai-context-archive-decisions.md) (kimlik, oturum, dosya, bildirim, davet vb. karar ayrıntıları).

## 1. Mimari özeti

- Modüler monolit, TypeScript her yerde ([ADR-0001](04-decisions/adr-0001-modular-monolith.md), [0002](04-decisions/adr-0002-typescript-full-stack.md)). NestJS (Fastify) API + aynı koddan worker; Drizzle ([0005](04-decisions/adr-0005-drizzle-orm.md)); PostgreSQL 16 + RLS ([0003](04-decisions/adr-0003-tenant-isolation-with-rls.md)); Redis + BullMQ, Meilisearch ([0011](04-decisions/adr-0011-meilisearch-and-bullmq.md)).
- Modüller arası içe aktarma yalnız hedef modülün `index.ts`'inden; bağımlılık yönü [c4-component.md](03-architecture/c4-component.md) §1. Controller → servis → kendi repository'si ([coding-guidelines](07-ai-development/coding-guidelines.md) §3). Modüller arası ihtiyaç port veya `*Tx` fonksiyonla (örnek [ADR-0024](04-decisions/adr-0024-business-logo-port.md)).
- Yan etkiler transactional outbox ile ([0010](04-decisions/adr-0010-transactional-outbox.md)); dış servisler adaptör arkasında ([0008](04-decisions/adr-0008-adapters-for-external-services.md)); yerelde SMS mock ([0021](04-decisions/adr-0021-mock-sms-in-non-production.md)); dosya deposu yerelde disk, prod R2 ([0023](04-decisions/adr-0023-local-disk-file-storage.md)).
- Yetki yetenek (`seller`/`buyer`) + izinle ([0004](04-decisions/adr-0004-capability-based-authorization.md)). Süre/kota → `SettingsService`, plan limiti → `EntitlementService` ([0009](04-decisions/adr-0009-layered-settings-and-entitlements.md)).
- Sözleşme önce: `openapi.yaml` ([0022](04-decisions/adr-0022-rest-api-versioning-and-contract-first.md)); `pnpm contract:check` uygulama ile sözleşmeyi karşılaştırır; `packages/api-client` üretilir.

## 2. Klasör yapısı

`apps/api/{drizzle (0000–0052), db/bootstrap, src/{core, infrastructure, modules}}` · `apps/web/src/{app/[locale]/(auth|admin|seller|buyer), features, lib}` · `apps/mobile/{app, src/{features,lib}}` · `packages/{shared, api-client, ui, config}`. Modüller: access, app-config, billing, businesses, catalog, connections, directory, files, i18n, identity, imports, inventory, notifications, onboarding, orders, platform-admin, pricing, settings, dev (yalnız local/test/staging). Hedef yapı: [coding-guidelines](07-ai-development/coding-guidelines.md) §1.

## 3. Ortak kurallar

**DB erişimi** (`core/db/`): `withTenantTx({businessId,userId})` kiracı; `withPlatformTx` yalnız `platform-admin`; `withUserTx` yalnız `app.user_id` (U tabloları); `withSystemTx` bağlamsız (T/P/U'da 0 satır; S tablolarına yalnız DEFINER). Doğrudan `db` içe aktarılmaz. Başka kiracının kaydı `404`.

**RLS:** her yeni tablo aynı migration'da `COMMENT ON TABLE … IS 'rls:<sınıf>'` (T, P, G, U, S, D) ve politika taşır; `pnpm check-rls` denetler. T/P/U `ENABLE`+`FORCE`; G herkes okur, yazma `app.is_platform`; S yalnız DEFINER. Platform yalnız SELECT olacak tablolar `check-rls` yasak listesinde (US-016 AC5). Çocuk tablolar bileşik FK `(id, seller_id)` ile aynı kiracıya bağlı.

**Migration:** önce `data-model.md`; politika/fonksiyon/GRANT elle SQL, dosya sonunda "Elle eklenen bölüm" yorumuyla; `ALTER DEFAULT PRIVILEGES` yok, yetki tablo tablo; geriye uyumlu; şifre yok. Silinmeyen kayıtlar (`stock_movements`, `ledger_entries`…) için `app_user`'a UPDATE/DELETE verilmez.

**`SECURITY DEFINER`:** `SET search_path = pg_catalog, public, pg_temp` (pg_temp sonda), `REVOKE ALL FROM PUBLIC`, `GRANT EXECUTE TO app_user`; testte `proconfig` kontrolü. Bağlamsız sistem işleri (worker, süre dolumu) yalnız DEFINER + `withSystemTx`.

**Erişim kapısı:** her controller metodu bir işaret taşır (`@RequirePermission`, `@Public`, `@Authenticated`, `@RequirePlatformRole`); işaretsiz uç reddedilir (lint + `endpoint-access.test.ts`; yeni uç bu listeye bilinçli eklenir). `X-Business-Id` zorunlu; üyelik ve işletme durumu her istekte DB'den, rol izinleri Redis'te (sürümle doğrulanır).

**Durumlar** yalnız `*StateMachine` ile ([state-machines.md](03-architecture/state-machines.md)). **Hata:** `DomainError(code)`, kod `@b2b/shared` `ErrorCode` + `openapi.yaml` + `http-map.ts` + çeviri birlikte. **Para** `numeric` + `decimal.js` (`core/money.ts`); **saat** `Clock`; **kimlik** `IdGenerator` (UUIDv7). **Idempotens:** `Idempotency-Key`, yalnız 2xx saklanır, eşzamanlı aynı anahtar `409 IDEMPOTENCY_CONFLICT`. **Outbox:** yük yalnız kimlik/kod/sayı; yeni olay = `event-registry.ts` + `notification-types.ts` + 3 dilde şablon seed'i; tüketici idempotent.

**PII ve gizli bilgi:** OTP, JWT, anahtar, `person_data`, istek gövdesi loglanmaz; telefon `maskPhone`; audit 🔒 alanları `MASKED_AUDIT_FIELDS`; token yalnız SMS bağlantısında. Testlerde sır `randomBytes` ile üretilir. **i18n:** arayüz metni çeviri anahtarı (az, ru, tr), çeviriler taslak ve onay bekliyor; hata metni `errors.<KOD>`.

**Kimlik ve oturum (ayrıntı arşivde):** OTP kodu HMAC ile saklanır, hız sınırı/kilit Redis'te (Redis yoksa `503 SMS_UNAVAILABLE`). Erişim anahtarı JWT HS256 (izin içermez, ömür `auth.access_token_minutes`); yenileme anahtarı opak, SHA-256 özeti saklanır, her yenilemede aynı ailede yeni satır, eski anahtar tekrar gelirse aile iptal (`REFRESH_TOKEN_REUSED`). Platform rolünde OTP sonrası TOTP zorunlu. Web: yenileme anahtarı `b2b_rt` HttpOnly cookie (`X-Client: web`, yenilemede `X-Requested-With`), erişim anahtarı yalnız bellekte, `localStorage` yok. Mobil: yenileme anahtarı yalnız `expo-secure-store`, gövdede. Dosya yükleme: private geçici anahtara yükle → `complete` doğrular ve kalıcı anahtara koşullu yazar. Davet token'ı 32 bayt, SHA-256 saklanır, yalnız SMS bağlantısında; kabulde her hata aynı `404`.

**Test:** testler `app_user` ile bağlanır (süper kullanıcı RLS'i atlar); test havuzu `DB_POOL_MAX=1` olabilir, işlem içinde ikinci bağlantı açan çağrı kilitlenir; test fikstürleri durum bekçilerine uyar (bağlam tarafıyla yazar). AC → test adı AC kimliğiyle başlar.

**Hız ve token (H1–H13,** [speed-and-tokens.md](07-ai-development/speed-and-tokens.md)**):** yerel kapı = lint + typecheck + değişen modül testi (PR'da "Yerel kapı"); tam takım CI'da; bir Usta = bir adım/a-b çifti; Müfettiş CI yeşilken ve PR olayıyla; ai-context ≤ 15 KB, kart ≤ 8 KB.

## 4. Bitmiş adımlar (özet; ayrıntı [arşivde](ai-context-archive-steps.md))

| Faz | PR | Ne geldi |
| --- | --- | --- |
| F0–F1 | #1–#34 | monorepo, CI; DB + RLS altyapısı; hata/log/idempotens/outbox; ayarlar + abonelik/hak; kimlik (OTP, JWT, TOTP); erişim (roller, izinler, AccessGuard); audit; bildirim + push; dosya deposu; `api-client`; web ve mobil kabuk + giriş |
| F2 | #35–#73 | toptancı açma ve başvuru; perakendeci kaydı + VÖEN; şube, depo, hizmet bölgesi; ekip, davet, özel roller, rol şablonları; görünürlük ayarı + logo; perakendeci dizini (Meilisearch); bağlantı isteği, kabul, engel, koşullar, iptal, süre dolumu; admin perakendeci yönetimi; bağlantısız hesap (180 gün); admin ayarlar |
| F3.1–F3.4 | #74–#80 | birim kataloğu; kategori, marka, faaliyet alanı; ürün/varyant/ambalaj/görünürlük; ürün görselleri (worker küçültme) |
| F3.5–F3.9 | #81–#88 | fiyat listeleri + `PriceResolver`; Excel içe aktarma (şablon, doğrulama, uygulama, sihirbaz); müşteri fiyatı; kademeli fiyat |
| F3.10–F3.15 | #89–#104 | stok modları 0–1 ve miktarlı stok + hareketler + depo ekranları + Excel stok; perakendeci ürün listesi + `q` araması + web/mobil ekran; barkod; favoriler; şube fiyatı/indirimi; F3 temizlik |

| F4.1a | #106 | şube sepeti API: `carts`, `cart_items` (0048), `GET /cart`, `PUT /cart/items`; DEFINER `buyer_cart_packagings`, `buyer_cart_sellers`; S1 = B sıfır fiyat "fiyat yok"; S7 = A İşletme Admini `cart.*`, `orders.*_own/confirm` `all` |
| F4.1b | #107 | web sepet `/buyer/cart?branch=` + "Səbətə at"; E2E `cart.spec.ts` |
| F4.1c | #108 | mobil sepet `/cart?branch=` + "Səbətə at" (`cart-state.ts`); ru ICU çoğulu mobilde kullanılmaz |
| F4.3a | #109 | sipariş çekirdeği: `orders`, `order_items`, `order_status_history` (P, guard, yalnız alıcı ekler; UPDATE F4.4a), `seller_sequences` (`order_next_number`, `YYYY-NNNNNN`) (0049); `OrderStateMachine` (tam tablo + taraf); `POST /cart/submit` tek işlemde bölünme; `order.submitted` bildirimi |
| F4.2a | #111 | şube onayı: `cart_approvals` (0050, yalnız ekleme), `CartStateMachine`; onay gereken sepet `202 pending_approval`, `POST /cart/approve`, `/cart/return`; K1 = A onaylayıcının gönderimi doğrudan |
| F4.2b | #112 | web + mobil gönder / onayla / geri gönder + sonuç kartı (`cart-submit.ts`); K1 = A sipariş onaya gönderenin adına; E2E-06 |
| F4.4a | #113 | `/orders/{id}/approve|reject|prepare`; `order_item_changes`, `fulfillment_warehouse_id` (0051); `StockService.reserveTx/releaseTx/shipTx` (varsayılan depo, yetmezse `409 STOCK_INSUFFICIENT`); K1 = A en az miktar denetlenmez |
| F4.6a | #114 | `GET /orders`, `/orders/{id}` (`orderScope`; `mine` = gönderen); DEFINER `order_party_names`, `buyer_visible_products` + `p_purchased_branch` (0052); K1 = A Depo Sorumlusu `orders.view` (warehouse) |
| F4.6b | — | web `/{seller,buyer}/orders` (+ `[id]`): liste, detay, onay/kısmi onay/red/hazırlık; kararlar `@b2b/shared` `order-view.ts` (F4.6c da); E2E-07 kısmi onay |

Son migration `0052`. **F1–F3 tamam; F4 sürüyor** (sıra: F4.6c → F4.5).

**F4 sipariş sözleşmeleri (F4.3a):** gönderim tek `withTenantTx`: kapsam (`cart.submit`) → VÖEN (`422 VOEN_REQUIRED`) → şube adresi (`422 BRANCH_ADDRESS_REQUIRED`) → sepet `FOR UPDATE` → gruplar (`CONNECTION_NOT_ACTIVE`, sağlam satır yok `PRICE_NOT_AVAILABLE`, `BELOW_MIN_ORDER_AMOUNT`; K1 = A sorunlu satır `skippedItems`, sepette kalır) → `approvalNeeded` (gönderilecek grupların KDV dahil toplamı; karışık para biriminde `above_amount` onaya, M3 = A) → onay gerekiyorsa ve gönderen o şubenin onaylayıcısı değilse `pending_approval` (F4.2a) → `OrdersService.createFromCartTx` → gönderilen kalemler silinir. Taslak/tutar `cart/order-drafts.ts` (`order_items.unit_price` = son, `base_unit_price` = indirim öncesi; `discount_total` = Σ taban − satır). `delivery_snapshot` 🔒 (K2 = A gönderen kullanıcının adı/telefonu; arşivde silinir). Durum yalnız `OrderStateMachine.assertTransition(from, to, actor)`; her geçiş `order_status_history` + outbox. `business_has_history` / `dormant_eligible` `orders`'ı sayar. Kredi uyarısı `OPEN_ORDER_STATUSES` ekler.

**Şube onayı (F4.2a):** kapsam tek yardımcı `covers(tenant, izin, şube)` (`all` her şube; `branch` yalnız kendi şubesi, şubesi boşsa hiçbiri). Onay bekleyen sepete yalnız onaylayıcı yazar (K2); approve gönderimle aynı `sendTx`; alıcılar `approverIdsTx` (`memberships` + `role_permissions`).

**F4 sepet sözleşmeleri (F4.1a):** sepete fiyat yazılmaz; fiyat her okumada `BROWSE_PRICE_PORT` ile satır miktarıyla (kademe). `last_seen_unit_price` yalnız `priceChanged` işareti (PUT'ta yenilenir). Tutar yardımcıları `orders/order-totals.ts` + `cart/cart-totals.ts` (satır 2 hane; KDV dahil/hariç; `belowMinimum` KDV dahil toplam, `exceedsCreditLimit(total, limit, committed)` F4.3a açık siparişleri `committed` ile ekler). Yuvarlama `roundCartQty` (`@b2b/shared`). Şube kapsamı: `cart.edit` `all` değilse yalnız kendi şubesi (404). Ayar `cart.max_items`.

## 5. F3'ten kalıcı sözleşmeler (F4 bunlara dayanır)

- **Fiyat:** tek hesap yeri `PriceResolver` (`pricing/price-resolver.ts`, P1–P11): liste → müşteri/şube fiyatı → kademe → şube indirimi (en büyük yüzde, toplanmaz); her adım 4 hane yarım yukarı. Girdiler yalnız DEFINER `buyer_price_inputs` ile (müşteri fiyatı yalnız çağıranın). İstemciden fiyat/toplam alınmaz. `GET /prices/explain` aktif bağlantıda.
- **Ambalaj/birim:** `toBaseQty`, `checkOrderQuantity` (`packaging-rules.ts`, `@b2b/shared`) F4'te sepet/sipariş doğrulamasında kullanılır.
- **Stok:** yalnız `stock_movements` ile değişir (tetikleyici `stock_movements_apply`); `stock`/hareket UPDATE-DELETE yok; modlar `none | availability | quantity` (ADR-0018); `variantBlockedByStock` / `stockDisplay` kuralı `@b2b/shared` (F4.1 sepet engeli); hareket `Idempotency-Key` ister; kilit sırası depo `FOR SHARE` → varyant `FOR NO KEY UPDATE`.
- **Perakendeci görünürlüğü:** tek tanım `browse_visible_variants` (app_user'a kapalı): aktif bağlantı + aktif onaylı satıcı + aktif ürün/varyant + aktif kategori zinciri + bölge veya etkin liste. Satıcı tablolarına yalnız DEFINER (`buyer_browse_sellers`, `buyer_visible_products`). Her varyant en küçük satış biriminde listelenir.
- **Arama:** Meilisearch yalnız **aday** bulur; adaylar DB'de süzülür; indeks hatası `503 SEARCH_UNAVAILABLE`; ilk dağıtımda `pnpm search:reindex` çalışana kadar arama boş (runbook RB-05).
- **Excel içe aktarma:** `import_jobs` durum makinesi; yalnız işi açan onaylar; 500'lük parti + satır başına savepoint; SKU harf duyarsız; 30 gün sonra silinir.
- **Arşiv:** arşivlenen perakendecinin müşteri fiyatı, şube indirimi, favorisi silinir (R40 tetikleyicileri); bağlantı bitince özel fiyat ve favori kalır ama görünmez.
- **Bağlantı/F2 kancaları:** `requireVoen()` (businesses) sepet gönderiminde çağrılır (US-006 AC4/AC5); `requiresBranchApproval` (eşiğe eşit = onaysız) sepet onayında; `CONNECTION_CANCELLED_HANDLERS` F4.5'te doldurulur; `PRICE_LIST_ASSIGNMENT_PORT`; bağlantı koşulları `PATCH /connections/{id}/terms`.
- **Plan hakları:** `feature.branch_pricing` vb. `EntitlementService` ile; kota/eşik `SettingsService` ile, sabit yazılmaz.

## 6. Açık riskler ve borçlar

- **Çeviriler (az/ru/tr) onay bekliyor** (F2.17, F3.5–F4.4a metinleri); gerçek cihaz push F6 (EAS); mobil ekranlar Expo Go'da elle denenmedi (mobil E2E elle kontrol listesi).
- F4.3a'da `business_has_history` + `orders`, `archive.point_1` metnine "sipariş" eklendi (seed `DO NOTHING`: var olan veritabanında metin elle güncellenir); F5'te cari tabloları da geçmişe eklenecek.
- Bilinen not: zip bombası denetimi bildirilen boyuta güveniyor (sağlamlaştırma adımı); xlsx kütüphanesi yükseltmede `xlsx-reader.test.ts` koşulmalı; Next.js sürüm yükseltmesi ayrı adım; `require_admin_2fa` plan/işletmede kapatılabiliyor (uyarı).
- Müfettiş notları ilgili kartlarda.

Kayıt: `CHANGELOG.md`. Sıra ve bağımlılıklar: faz spesifikasyonları (`tasks/F1-…`, `F2-…`, `F3-faz-spesifikasyonu.md`).
