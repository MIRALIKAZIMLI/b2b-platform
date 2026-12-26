# AI bağlam özeti

Usta ve Müfettiş göreve başlarken önce bu dosyayı ve görev kartını okur. Müfettiş ayrıca [review-guide.md](07-ai-development/review-guide.md) dosyasını okur. Bu dosya bir **özettir** (≤ 15 KB, H12); ayrıntı bağlantılı belgededir, çelişkide belge geçerlidir. Her PR gerekiyorsa bu dosyayı günceller; uzun ayrıntı arşive gider, buraya bir satır ve bağlantı kalır.

Son güncelleme: 2026-12-26 (F5.6c mobil Borcum).

**Arşiv (varsayılan okunmaz):** [ai-context-archive-steps.md](ai-context-archive-steps.md) (F0–F4 her adımın ayrıntısı) · [ai-context-archive-decisions.md](ai-context-archive-decisions.md) (kimlik, oturum, dosya, bildirim, davet vb. karar ayrıntıları).

## 1. Mimari özeti

- Modüler monolit, TypeScript her yerde ([ADR-0001](04-decisions/adr-0001-modular-monolith.md), [0002](04-decisions/adr-0002-typescript-full-stack.md)). NestJS (Fastify) API + aynı koddan worker; Drizzle ([0005](04-decisions/adr-0005-drizzle-orm.md)); PostgreSQL 16 + RLS ([0003](04-decisions/adr-0003-tenant-isolation-with-rls.md)); Redis + BullMQ, Meilisearch ([0011](04-decisions/adr-0011-meilisearch-and-bullmq.md)).
- Modüller arası içe aktarma yalnız hedef modülün `index.ts`'inden; bağımlılık yönü [c4-component.md](03-architecture/c4-component.md) §1. Controller → servis → kendi repository'si ([coding-guidelines](07-ai-development/coding-guidelines.md) §3). Modüller arası ihtiyaç port veya `*Tx` fonksiyonla (örnek [ADR-0024](04-decisions/adr-0024-business-logo-port.md)).
- Yan etkiler transactional outbox ile ([0010](04-decisions/adr-0010-transactional-outbox.md)); dış servisler adaptör arkasında ([0008](04-decisions/adr-0008-adapters-for-external-services.md)); yerelde SMS mock ([0021](04-decisions/adr-0021-mock-sms-in-non-production.md)); dosya deposu yerelde disk, prod R2 ([0023](04-decisions/adr-0023-local-disk-file-storage.md)).
- Yetki yetenek (`seller`/`buyer`) + izinle ([0004](04-decisions/adr-0004-capability-based-authorization.md)). Süre/kota → `SettingsService`, plan limiti → `EntitlementService` ([0009](04-decisions/adr-0009-layered-settings-and-entitlements.md)).
- Sözleşme önce: `openapi.yaml` ([0022](04-decisions/adr-0022-rest-api-versioning-and-contract-first.md)); `pnpm contract:check` uygulama ile sözleşmeyi karşılaştırır; `packages/api-client` üretilir.

## 2. Klasör yapısı

`apps/api/{drizzle (0000–0054), db/bootstrap, src/{core, infrastructure, modules}}` · `apps/web/src/{app/[locale]/(auth|admin|seller|buyer), features, lib}` · `apps/mobile/{app, src/{features,lib}}` · `packages/{shared, api-client, ui, config}`. Modüller: access, app-config, billing, businesses, catalog, connections, directory, documents, files, i18n, identity, imports, inventory, notifications, onboarding, orders, platform-admin, pricing, settings, dev (yalnız local/test/staging). Hedef yapı: [coding-guidelines](07-ai-development/coding-guidelines.md) §1.

## 3. Ortak kurallar

**DB erişimi** (`core/db/`): `withTenantTx({businessId,userId})` kiracı; `withPlatformTx` yalnız `platform-admin`; `withUserTx` yalnız `app.user_id` (U tabloları); `withSystemTx` bağlamsız (T/P/U'da 0 satır; S tablolarına yalnız DEFINER). Doğrudan `db` içe aktarılmaz. Başka kiracının kaydı `404`.

**RLS:** her yeni tablo aynı migration'da `COMMENT ON TABLE … IS 'rls:<sınıf>'` (T, P, G, U, S, D) ve politika taşır; `pnpm check-rls` denetler. T/P/U `ENABLE`+`FORCE`; G herkes okur, yazma `app.is_platform`; S yalnız DEFINER. Platform yalnız SELECT olacak tablolar `check-rls` yasak listesinde (US-016 AC5). Çocuk tablolar bileşik FK `(id, seller_id)` ile aynı kiracıya bağlı.

**Migration:** önce `data-model.md`; politika/fonksiyon/GRANT elle SQL, dosya sonunda "Elle eklenen bölüm" yorumuyla; `ALTER DEFAULT PRIVILEGES` yok, yetki tablo tablo; geriye uyumlu; şifre yok. Silinmeyen kayıtlar (`stock_movements`, `ledger_entries`…) için `app_user`'a UPDATE/DELETE verilmez.

**`SECURITY DEFINER`:** `SET search_path = pg_catalog, public, pg_temp` (pg_temp sonda), `REVOKE ALL FROM PUBLIC`, `GRANT EXECUTE TO app_user`; testte `proconfig` kontrolü. Bağlamsız sistem işleri (worker, süre dolumu) yalnız DEFINER + `withSystemTx`.

**Erişim kapısı:** her controller metodu bir işaret taşır (`@RequirePermission`, `@Public`, `@Authenticated`, `@RequirePlatformRole`); işaretsiz uç reddedilir (lint + `endpoint-access.test.ts`; yeni uç bu listeye bilinçli eklenir). `X-Business-Id` zorunlu; üyelik ve işletme durumu her istekte DB'den, rol izinleri Redis'te (sürümle doğrulanır).

**Durumlar** yalnız `*StateMachine` ile ([state-machines.md](03-architecture/state-machines.md)). **Hata:** `DomainError(code)`, kod `@b2b/shared` `ErrorCode` + `openapi.yaml` + `http-map.ts` + çeviri birlikte. **Para** `numeric` + `decimal.js` (`core/money.ts`); **saat** `Clock`; **kimlik** `IdGenerator` (UUIDv7). **Idempotens:** `Idempotency-Key`, yalnız 2xx saklanır, eşzamanlı aynı anahtar `409 IDEMPOTENCY_CONFLICT`. **Outbox:** yük yalnız kimlik/kod/sayı; yeni olay = `event-registry.ts` + `notification-types.ts` + 3 dilde şablon seed'i; tüketici idempotent.

**PII ve gizli bilgi:** OTP, JWT, anahtar, `person_data`, istek gövdesi loglanmaz; telefon `maskPhone`; audit 🔒 alanları `MASKED_AUDIT_FIELDS`; token yalnız SMS bağlantısında. Testlerde sır `randomBytes` ile üretilir. **i18n:** arayüz metni çeviri anahtarı (az, ru, tr), çeviriler taslak ve onay bekliyor; hata metni `errors.<KOD>`.

**Kimlik, oturum, dosya, davet:** [arşivde](ai-context-archive-decisions.md) §"Kimlik ve oturum özeti".

**Test:** testler `app_user` ile bağlanır (süper kullanıcı RLS'i atlar); test havuzu `DB_POOL_MAX=1` olabilir, işlem içinde ikinci bağlantı açan çağrı kilitlenir; test fikstürleri durum bekçilerine uyar (bağlam tarafıyla yazar). Test telefonu yalnız `randomTestPhone()` (`test/users.ts`). AC → test adı AC kimliğiyle başlar.

**Hız ve token (H1–H13,** [speed-and-tokens.md](07-ai-development/speed-and-tokens.md)**):** yerel kapı = lint + typecheck + değişen modül testi (PR'da "Yerel kapı"); tam takım CI'da; bir Usta = bir adım/a-b çifti; Müfettiş CI yeşilken ve PR olayıyla; ai-context ≤ 15 KB, kart ≤ 8 KB.

## 4. Bitmiş adımlar (özet; ayrıntı [arşivde](ai-context-archive-steps.md))

| Faz | PR | Ne geldi |
| --- | --- | --- |
| F0–F1 | #1–#34 | monorepo, CI; DB + RLS altyapısı; hata/log/idempotens/outbox; ayarlar + abonelik/hak; kimlik (OTP, JWT, TOTP); erişim (roller, izinler, AccessGuard); audit; bildirim + push; dosya deposu; `api-client`; web ve mobil kabuk + giriş |
| F2 | #35–#73 | toptancı açma ve başvuru; perakendeci kaydı + VÖEN; şube, depo, hizmet bölgesi; ekip, davet, özel roller, rol şablonları; görünürlük ayarı + logo; perakendeci dizini (Meilisearch); bağlantı isteği, kabul, engel, koşullar, iptal, süre dolumu; admin perakendeci yönetimi; bağlantısız hesap (180 gün); admin ayarlar |
| F3 | #74–#104 | birim kataloğu; kategori/marka; ürün, varyant, ambalaj, görsel; fiyat listeleri + `PriceResolver`; müşteri/kademe/şube fiyatı; Excel içe aktarma; stok modları + hareketler + Excel stok; perakendeci ürün listesi + arama; barkod; favoriler |
| F4 | #106–#120 | şube sepeti + şube onayı; sipariş çekirdeği ve sepet bölünmesi; toptancı onay/red/hazırlık + stok rezervasyonu; sipariş listesi/detayı (web + mobil); iptaller + bağlantı iptali kancaları; sipariş PDF belgesi (`documents`); tekrar sipariş |
| F4.9 | #121 | CI `integration` 3 parçada (`integration (i/3)`), eşik birleşik raporda (`integration`); `randomTestPhone` tekrar etmez |
| F5.1a | #122 | `deliveries` (0055) + `DeliveryStateMachine`; kargocu atama, yola çıktım (stok `ship` → `in_transit` → `shipped`); `/deliveries`, `/mine`, `/couriers` |
| F5.1b | #123 | toptancı web: kargocu atama penceresi, detayda kargocu kartı, `/seller/deliveries` |
| F5.1c | #124 | kargocu mobil "Bugün" (`delivery.update_own`), Yola çıktım, push yönlendirmesi |
| F5.2a | #125 | kanıt + deneme (0056); `/deliveries/{id}/delivered`, `/failed`; satıcı iptali `ready_to_ship` / denemeli `shipped` (ADR-0025) |
| F5.2b | #126 | mobil `/deliveries/[id]` (konum, foto, 5 neden); `/failed` Idempotency-Key |
| F5.5 | #127 | dış kargo (0057): firma + takip no → `in_transit` → `shipped`; `/deliveries/{id}/carrier-delivered` (sunucu zamanı) |
| F5.6a | #128 | cari (0058): `ledger_entries` yalnız ekleme; `LedgerService.postTx/reverseTx`; `/ledger/balances`, `/ledger/entries`; açılış + düzeltme (`ledger.adjust`) |
| F5.3a | #129 | onay/itiraz (0059): `/orders/{id}/confirm-delivery`, `/dispute` (`disputes`); iş `delivery.auto_confirm` (+ 24. sa hatırlatma, K1 = A); borç aynı işlemde |
| F5.3b | #130 | onay/itiraz ekranları (web + mobil); kanıt + itiraz kartı; denemeli yolda iptal |
| F5.4 | #131 | itiraz çözümü (0060): `/orders/{id}/resolve-dispute` kabul (`qty_delivered`) / ret, not zorunlu; tek borç; web "İtirazı çöz" |
| F5.6b | #132 | web cari `/seller/ledger` (+ açılış/düzeltme), `/buyer/ledger`; `ledger-view.ts` |
| F5.6c | 🔄 | mobil "Borcum" `/ledger`, `/ledger/[id]` (salt okunur) |

Son migration `0060`. **F1–F4 tamam**, F5 sürüyor ([spesifikasyon](tasks/F5-faz-spesifikasyonu.md), S1–S9 kararlı).

**F5.1a:** kilit sipariş → teslimat; iki durum aynı işlemde (`delivery → inventory` yok). Uygun kargocu = aktif üye + `delivery.update_own`. `orders` teslimat/itiraz tablolarını yalnız `orders/delivery-read.ts`'te okur.

**F5.2a:** teslimat iptali yalnız `OrdersService.cancel` → `ORDER_DELIVERY_CANCEL_PORT` (stok → teslimat → sipariş). `SettingsService.get`, `FilesService.readyFile`/`objectReadUrl` kendi bağlantısını açar: `withTenantTx` içinde çağrılmaz (test havuzu kilitlenir). Ham konum log/outbox/audit'e girmez.

**F5.6a cari:** yazım yalnız `LedgerService.postTx` (satıcı bağlamı + `created_by`; `payment` bekçide F5.7a'ya kadar 23514); `app_user` UPDATE yetkisi yok → `FOR UPDATE` yok, yarış benzersiz dizinle. Karşı taraf adı/saat dilimi DEFINER `ledger_counterparties`; temsilci = çiftin son bağlantısındaki `sales_rep`.

**F5.3a:** onay ve otomatik onay siparişin **alıcı** bağlamında tek yol (`DeliveryConfirmationService.confirmTx`; otomatikte kullanıcı boş); borç `postOrderDeliveredTx` (bekçi tutarı siparişe kilitler, ertelenmiş kısıt borçsuz `delivered`'ı reddeder, toplam 0 hariç). DB süreyi `now()` ile denetler (testte fikstür ~50 sa geride). İtiraz açıklaması ve çözüm notu log/outbox/audit'e girmez. **F5.4:** sipariş toplamı tek kaynak `@b2b/shared` `orderTotals` = SQL `order_totals_from_items`; borç vadesi DB'de `ledger_order_due_date`; alıcı bağlamında toptancı personeline bildirim yalnız DEFINER `delivery_notify_seller_staff`.

**F5.2b kuyruk** (`offline-queue.ts`): önce diske, sonra gönderim; anahtar + an bir kez; foto `fileId` kayıtta; çıkışta silinir.

**F4 kalıcı sözleşmeler (F5 bunlara dayanır; ayrıntı [arşivde](ai-context-archive-decisions.md#f4-sepet-ve-sipariş-sözleşmeleri)):**

- **Gönderim** (`POST /cart/submit`, F4.3a): tek `withTenantTx`; kapsam → VÖEN (`422 VOEN_REQUIRED`) → şube adresi (`422 BRANCH_ADDRESS_REQUIRED`) → sepet `FOR UPDATE` → toptancı grupları (sorunlu satır `skippedItems`, sepette kalır) → şube onayı gerekiyorsa `pending_approval` (F4.2a; onaylayıcının kendi gönderimi doğrudan) → `OrdersService.createFromCartTx`.
- **Sipariş:** durum yalnız `OrderStateMachine.assertTransition(from, to, actor)`; her geçiş `order_status_history` + outbox. `order_items.unit_price` = son fiyat; `delivery_snapshot` 🔒 (gönderenin adı/telefonu). Stok `StockService.reserveTx/releaseTx/shipTx` (varsayılan depo). `business_has_history` / `dormant_eligible` `orders`'ı sayar; kredi uyarısı `OPEN_ORDER_STATUSES` ekler.
- **Sepet:** fiyat sepete yazılmaz, her okumada `BROWSE_PRICE_PORT` ile; tutar `orders/order-totals.ts` + `cart/cart-totals.ts`; yuvarlama `roundCartQty`; şube kapsamı tek yardımcı `covers(tenant, izin, şube)`.

## 5. F3'ten kalıcı sözleşmeler (F4–F5 bunlara dayanır)

- **Fiyat:** tek hesap yeri `PriceResolver` (`pricing/price-resolver.ts`, P1–P11): liste → müşteri/şube fiyatı → kademe → şube indirimi (en büyük yüzde, toplanmaz); her adım 4 hane yarım yukarı. Girdiler yalnız DEFINER `buyer_price_inputs` ile (müşteri fiyatı yalnız çağıranın). İstemciden fiyat/toplam alınmaz. `GET /prices/explain` aktif bağlantıda.
- **Ambalaj/birim:** `toBaseQty`, `checkOrderQuantity` (`packaging-rules.ts`, `@b2b/shared`) F4'te sepet/sipariş doğrulamasında kullanılır.
- **Stok:** yalnız `stock_movements` ile değişir (tetikleyici `stock_movements_apply`); `stock`/hareket UPDATE-DELETE yok; modlar `none | availability | quantity` (ADR-0018); `variantBlockedByStock` / `stockDisplay` kuralı `@b2b/shared` (F4.1 sepet engeli); hareket `Idempotency-Key` ister; kilit sırası depo `FOR SHARE` → varyant `FOR NO KEY UPDATE`.
- **Perakendeci görünürlüğü:** tek tanım `browse_visible_variants` (app_user'a kapalı): aktif bağlantı + aktif onaylı satıcı + aktif ürün/varyant + aktif kategori zinciri + bölge veya etkin liste. Satıcı tablolarına yalnız DEFINER (`buyer_browse_sellers`, `buyer_visible_products`). Her varyant en küçük satış biriminde listelenir.
- **Arama:** Meilisearch yalnız **aday** bulur; adaylar DB'de süzülür; indeks hatası `503 SEARCH_UNAVAILABLE`; ilk dağıtımda `pnpm search:reindex` (RB-05).
- **Excel içe aktarma:** `import_jobs` durum makinesi; yalnız işi açan onaylar; 500'lük parti + satır başına savepoint; SKU harf duyarsız; 30 gün sonra silinir.
- **Arşiv:** arşivlenen perakendecinin müşteri fiyatı, şube indirimi, favorisi silinir (R40 tetikleyicileri); bağlantı bitince özel fiyat ve favori kalır ama görünmez.
- **Bağlantı/F2 kancaları:** `requireVoen()` (businesses) sepet gönderiminde çağrılır (US-006 AC4/AC5); `requiresBranchApproval` (eşiğe eşit = onaysız) sepet onayında; `CONNECTION_CANCELLED_HANDLERS` = sepet + sipariş (F4.5, `ConnectionCancelledHandlersModule`); iki yetenekli uç `@RequirePermission(kod, ...alsoAllowed)` (yeteneğe uyan kodlardan biri yeter); `PRICE_LIST_ASSIGNMENT_PORT`; bağlantı koşulları `PATCH /connections/{id}/terms`.
- **Plan hakları:** `feature.branch_pricing` vb. `EntitlementService` ile; kota/eşik `SettingsService` ile, sabit yazılmaz.

## 6. Açık riskler ve borçlar

- **Çeviriler (az/ru/tr) onay bekliyor** (F2.17, F3.5–F4.4a metinleri); gerçek cihaz push F6 (EAS); mobil ekranlar Expo Go'da elle denenmedi (mobil E2E elle kontrol listesi).
- `archive.point_1` metni seed'de `DO NOTHING` (var olan veritabanında elle güncellenir).
- Zip bombası denetimi bildirilen boyuta güveniyor; xlsx yükseltmede `xlsx-reader.test.ts` koşulmalı; Next.js sürüm yükseltmesi ayrı adım; `require_admin_2fa` plan/işletmede kapatılabiliyor (uyarı).

Kayıt: `CHANGELOG.md`. Sıra ve bağımlılıklar: faz spesifikasyonları (`docs/tasks/F1-…` – `F4-faz-spesifikasyonu.md`).
