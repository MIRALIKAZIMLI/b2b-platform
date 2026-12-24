# F4 — Sepet ve sipariş: faz spesifikasyonu

| Alan | Değer |
| --- | --- |
| Hazırlayan | Mimar |
| Tarih | 2026-12-04 |
| Kararlar | S1 = B, S2 = A, S3 = A, S4 = A, S5 = A, S6 = A, S7 = A (platform sahibi, 2026-12-04) |
| Dayanak | `docs/07-ai-development/implementation-plan.md` F4 (F4.1–F4.8) · `docs/05-planning/backlog.md` F4 tablosu · `docs/05-planning/roadmap.md` M4 · F3 kapanış raporu (`f3-plan/F3-kapanis-raporu.md`) |
| Milestone | **M4 — Sipariş** |
| Önceki faz | F3 bitti (PR #74–#104, son migration `0047`); `ai-context.md` sıkıştırıldı (#105). |

M4 çıkış ölçütü (roadmap.md): iki toptancıdan tek sepet → şube onayı → iki sipariş; toptancı kısmi onay verir; stok rezerve edilir; PDF belge 3 dilde. Kapsanan story'ler: US-040–US-045 (US-045 AC2 F3.14'te bitti), US-025 AC2–AC4, US-039 AC2–AC5, US-006 AC4–AC5, US-048'in yalnız "liste/detay" kısmı (F4.6). E2E: **E2E-06** (tek sepet → şube onayı → iki sipariş), **E2E-09** (bağlantı iptali → sepet temizlenir), **E2E-07**'nin "kısmi onay" kısmı (geri kalanı F5).

Bu belge kod içermez. Her adımın görev kartı (`docs/tasks/<ID>.md`) adıma gelince yazılır.

## 0. Başlamadan önce: ön koşullar

| Konu | Durum | Ne yapılacak |
| --- | --- | --- |
| F3 kalıcı sözleşmeleri (`PriceResolver`, `browse_visible_variants`, `variantBlockedByStock`, `StockService`, `requireVoen()`, `requiresBranchApproval`, `CONNECTION_CANCELLED_HANDLERS`) | Hazır (ai-context §5) | F4 kartları bunları kullanır, yeniden yazmaz. |
| Sözleşme (`openapi.yaml`) | `/cart`, `/cart/items`, `/cart/submit`, `/cart/approve`, `/cart/return`, `/orders`, `/orders/{id}`, `/approve`, `/reject`, `/cancel`, `/prepare`, `/document`, `/reorder`, `/documents/{id}` ve `Cart`, `SubmitResult`, `Order`, `DocumentRef` şemaları **var**. | Eksikler §8'de; her kart kendi ucunu önce sözleşmede tamamlar (kırıcı değişiklik yok). |
| Veri modeli | `carts`, `cart_items`, `cart_approvals`, `orders`, `order_items`, `order_item_changes`, `order_status_history`, `seller_sequences`, `documents` tanımlı; `stock_movements.order_id` ve `reserve/release/ship` türleri var. | Eksik: `stock_movements` için `reserve/release/ship` delta CHECK'leri (F3.11b notu) → F4.4a. |
| F0.1 mali müşavir çıktısı yok | KDV gösterimi ve yuvarlama F3 varsayımıyla (4 hane, yarım yukarı; satır toplamı 2 hane). | Engel değil; belge (F4.7) "vergi faturası değildir" ibaresi taşır. |
| F2.16b (yükleme artıkları temizliği) | Kartı ve plan satırı hâlâ yok. | F4'e engel değil; F4.7 belge dosyaları artırır. Ayrı küçük kart olarak F4.7'den önce önerilir (§5). |
| Çeviri onayı (az/ru/tr) | F2–F3'ten bekliyor. | F4 ekranları da taslak anahtar ekler; engel değil, pilot öncesi şart. |

## 1. Adımlar

"Tahmin" ve "Bağımlılık" backlog.md'den aynen alınmıştır. "Bölme" Mimar önerisidir (elle yazılmış diff ~2.000 satır, H7); adıma gelince kesinleşir ve implementation-plan.md'ye "Bölündü" notu eklenir.

| ID | Ne yapar (bir cümle) | Tahmin | Bağımlılık | Müfettiş | Bölme önerisi |
| --- | --- | --- | --- | --- | --- |
| F4.1 | Şubenin ortak sepeti: kalem ekle/çıkar, toptancıya göre gruplama, güncel fiyat, minimum tutar ve kredi limiti uyarısı, sipariş katına yuvarlama | M | F3.12 | **Zorunlu** (F4.1a: yeni `buyer_id` tabloları + RLS; başka işletmenin ürün ve fiyatı sepette okunur) | **F4.1a** (API + migration) · **F4.1b** (web sepet + ürün listesinde "sepete ekle") · **F4.1c** (mobil sepet) |
| F4.2 | Şube onayı: onaya gönder, onayla ve gönder, not ile geri gönder, şube adminlerine push | M | F4.1 (+ §2 sıra notu: F4.3a) | Önerilir (yetki kapsamı; #94 yetki testleri) | **F4.2a** (API) · **F4.2b** (gönderim ve onay ekranları, web + mobil, E2E-06) |
| F4.3 | Sepetin toptancı başına tek işlemde siparişlere bölünmesi; sipariş tabloları ve `OrderStateMachine`; VÖEN kontrolü | L | F4.2 | **Zorunlu** (para, durum makinesi, iki işletmenin ortak P tablosu, VÖEN, "geçmiş" listesi) | **F4.3a** (sipariş çekirdeği + bölünme + onaysız doğrudan gönderim, API) — ekranı F4.2b'de |
| F4.4 | Toptancı onayı (tam/kısmi), red, "hazırlanıyor"; stok rezervasyonu; `StockService.reserve/release/ship` | L | F4.3, F3.11 | **Zorunlu** (stok, eşzamanlı son stok, para toplamları) | **F4.4a** (API + migration) — ekranı F4.6b/c'de |
| F4.5 | Sipariş iptali (perakendeci `submitted`, toptancı `approved`/`preparing`); bağlantı iptalinin sepet ve sipariş etkileri | S | F4.4, F2.15 | Önerilir (güçlü: stok geri bırakma, bağlantı iptal işlemi içinde başka işletmenin siparişi değişir) | — (API + iptal düğmeleri tek PR) |
| F4.6 | Sipariş listeleri ve detay (toptancı + perakendeci, web + mobil); durum geçmişi; "daha önce aldıklarım" filtresi | M | F4.4 | Önerilir (F4.6a: izolasyon, kapsam `branch`/`assigned`) | **F4.6a** (API + izolasyon) · **F4.6b** (web; toptancı onay/red/hazırlanıyor düğmeleri dahil) · **F4.6c** (mobil) |
| F4.7 | Sipariş belgesi PDF (az/ru/tr), worker'da üretim, süreli indirme | M | F4.4 | Önerilir (worker'da kiracı bağlamı, dosya deposu, PII) | Gerekirse **F4.7a** (tablo + iş + API) · **F4.7b** (düğmeler) |
| F4.8 | Tekrar sipariş: geçmiş siparişin hâlâ alınabilir kalemleri güncel fiyatla sepete | S | F4.3 | Gerekmez (F4.1a kurallarını yeniden kullanır) | — |

"Müfettiş Zorunlu" dayanağı: `review-guide.md` §4 riskli yollar (migration, RLS, yetki, para, stok), `definition-of-done.md` §5; F3 kapanış raporu (F4.3, F4.4). F4.1a'yı Mimar ekledi: F3.12a ve F3.14'teki gibi perakendeci başka işletmenin satırına dokunuyor ve fiyat gösteriliyor. "Önerilir" Mimar önerisidir. Model: Zorunlu kartlar ve F4.2a, F4.5 Opus; ekran kartları ve F4.8 Sonnet (H10).

**Kullanıcı onay cümlesi gereken kartlar** (para / stok / başka işletme verisi; Usta kod yazmadan önce "<ID> planını onaylıyorum" ister): F4.1a, F4.3a, F4.4a, F4.5, F4.8. F4.2a ve F4.6a plan incelemesi Mimar'da; F4.7 düşük risk.

Toplam: 8 adım, bölmelerle yaklaşık 14–15 PR.

## 2. Önerilen sıra

| # | Kart | Risk | Plan incelemesi | Bağımlılık / karar |
| --- | --- | --- | --- | --- |
| 1 | F4.1a sepet API (`carts`, `cart_items`) | yüksek | gerekli + onay cümlesi | S1, S2, S4, S5 kararları |
| 2 | F4.1b web sepet + "sepete ekle" | normal | gerekmez | F4.1a |
| 3 | F4.1c mobil sepet + "sepete ekle" | normal | gerekmez | F4.1a |
| 4 | **F4.3a** sipariş çekirdeği + bölünme (onay gerekmeyen şube için doğrudan gönderim) | yüksek | gerekli + onay cümlesi | F4.1a |
| 5 | F4.2a şube onayı API | orta | gerekli | F4.3a |
| 6 | F4.2b gönderim ve onay ekranları (web + mobil) + E2E-06 | normal | gerekmez | F4.2a |
| 7 | F4.4a toptancı onayı + stok rezervasyonu | yüksek | gerekli + onay cümlesi | F4.3a; S3, S6 kararları |
| 8 | F4.6a sipariş liste/detay API | orta | gerekli | F4.4a |
| 9 | F4.6b web sipariş ekranları (iki taraf; onay/kısmi onay/red/hazırlanıyor) | normal | gerekmez | F4.6a |
| 10 | F4.6c mobil sipariş ekranları | normal | gerekmez | F4.6a |
| 11 | F4.5 iptaller + `ConnectionCancelledHandler` + E2E-09 | yüksek | gerekli + onay cümlesi | F4.4a, F4.6b |
| 12 | F4.7 sipariş belgesi PDF | normal | gerekmez | F4.4a (önerilen önce F2.16b) |
| 13 | F4.8 tekrar sipariş | orta | gerekli + onay cümlesi | F4.3a, F4.6b (düğme detay ekranında) |

Sıranın gerekçesi:

1. **F4.3a, F4.2a'dan öne alındı (backlog bağımlılığından sapma; Mimar kararı, itiraz yoksa böyle).** backlog "F4.3 → F4.2" diyor, ama şube onayının "Onayla ve gönder" adımı (US-041 AC2) ve onay gerektirmeyen doğrudan gönderim (US-041 AC4) bölünmenin kendisidir. F4.2 önce gelirse onay ucu siparişsiz yarım kalır. Önerilen kesim: F4.3a `POST /cart/submit`'in "onay gerekmiyor" yolunu ve bölünmeyi getirir; onay gereken şubede F4.2a gelene kadar bu uç hata döner (kodu kart belirler). Arada kullanıcıya bir şey görünmez, çünkü "Gönder" düğmesi ancak F4.2b'de ekrana gelir. F4.2a aynı bölünme servisini `approve` ucundan çağırır. backlog.md'de F4.2 ↔ F4.3 bağımlılığı belge PR'ında güncellenir (§8).
2. **Ekranlar API'den sonra ve toplu.** Gönderim + onay ekranı (F4.2b) tek kartta: kullanıcı açısından tek akış (Gönder → onay bekliyor → onaylandı → oluşan siparişler ve gönderilemeyen gruplar). Toptancının onay ekranı F4.6b'nin içinde: onay düğmeleri sipariş detay ekranına konur, ayrı ekran yazılmaz.
3. **F4.5, F4.6b'den sonra.** İptal düğmesi sipariş detayında durur; E2E-09 sepet ekranını da kullanır.
4. **F4.7 ve F4.8 bağımsız ve küçük**; M4 için F4.7 gerekli, F4.8 "Could".

## 3. Riskli noktalar

Numaralar F3 spesifikasyonundan devam eder (R26–R41 orada).

| # | Risk | Adım | Önlem |
| --- | --- | --- | --- |
| R42 | **Sepet başka işletmenin ürününü ve fiyatını taşır.** `cart_items` perakendecinin T tablosudur ama `seller_id`/`packaging_id` toptancıya aittir; görünmeyen (bağlantısız, arşivli, bölge dışı) ürün sepete girmemeli. | F4.1a, F4.8 | Ekleme yalnız `browse_visible_variants` tanımıyla doğrulanır (DEFINER); fiyat yalnız `PriceResolver`'dan, sepete fiyat **yazılmaz** (her açılışta yeniden hesap, US-040 AC4). Toptancı `cart_items`'ı göremez (RLS). İzolasyon testi: bağlantısız satıcının ambalajı `404`; başka şubenin sepeti `404`. |
| R43 | **Bölünme yarım kalır.** Birden çok toptancı, sıra numarası, satır kopyası, sepetten silme tek işlemde olmalı (US-042 AC5, ADR-0015). | F4.3a | Tek `withTenantTx`; sepet satırı `FOR UPDATE`; ortada yapay hata testi (test-strategy §3.4); `seller_sequences` satır kilidiyle artar, numara boşluksuz değil ama tekil (`(seller_id, number)` unique). |
| R44 | **Sipariş iki işletmenin ortak tablosudur (P).** Alıcı yazar (oluşturma, `submitted` iptal), satıcı yazar (onay, red, hazırlık, iptal); taraflar diğerinin alanını değiştirmemeli. | F4.3a, F4.4a, F4.5 | `connections` kalıbı (F2.12a/F2.14a): kolon düzeyinde UPDATE izni + `orders_guard` tetikleyicisi (durum geçişini ve hangi tarafın yapabileceğini ikinci savunma olarak denetler); `order_status_history` yalnız ekleme (UPDATE/DELETE izni yok); platform yalnız okur (R39, `check-rls` yasak listesi). Satıcı sipariş oluşturamaz (US-061 kapsam dışı). |
| R45 | **Durum makinesi tutarsızlığı.** state-machines §3'te 14 geçiş var; F4 yalnız bir kısmını kullanır. | F4.3a | **Önce test:** geçiş tablosundan üretilen test (her izinli geçiş başarılı, her izinsiz `INVALID_STATE_TRANSITION`; test-strategy §3.3); `OrderStateMachine` tüm tabloyu bilir, F5 geçişleri yalnız uç olarak gelmez. |
| R46 | **Fiyat kopyası yanlış.** Siparişe yazılan birim fiyat, indirimler, kaynak ve KDV "o anki haliyle" kopyalanır (US-042 AC2); toplamlar para kuralına uymalı. | F4.3a, F4.4a | Kopya `PriceResolver` çıktısından; satır toplamı 2 hane yarım yukarı; sipariş toplamları satırlardan (istemciden toplam alınmaz); kısmi onayda toplamlar `qty_approved` ile yeniden hesaplanır (SF-05); sabit beklenen değerli testler. Onay anında fiyat değişmişse `priceChanged` işaretlenir, gönderim engellenmez (SF-04 VARSAYIM). |
| R47 | **Eşzamanlı son stok.** İki onay aynı anda son stoğu alır (US-039 AC5). | F4.4a | F3.11a kilit sırası (depo `FOR SHARE` → varyant `FOR NO KEY UPDATE`); sipariş `FOR UPDATE`; gerçek PostgreSQL'de paralel işlem testi (`*.concurrency.int.test.ts`, havuz ≥ 2); ikinci `409 STOCK_INSUFFICIENT`. Hareket türü başına delta CHECK'i (reserve: `on_hand_delta = 0`, `reserved_delta > 0`; release: `reserved_delta < 0`; ship: ikisi eşit ve negatif). |
| R48 | **Rezervasyon hangi depodan, geri bırakma nereye?** `order_items` depo taşımaz; perakendeciye gösterilen stok tüm aktif depoların toplamıdır (F3 V6), SF-05 ise varsayılan depodan rezerve eder. | F4.4a, F4.5 | S3 kararı. Geri bırakma ve sevk, siparişin kendi `reserve` hareketlerinden (`stock_movements.order_id`) depo ve miktarı okur; depo bilgisi tahmin edilmez. |
| R49 | **Stok modu değişirken açık rezervasyon** (data-model F3.11a: "rezervasyon varken çıkış F4.4'te ele alınır"). | F4.4a | S6 kararı + test. |
| R50 | **Şube onay yetkisi ve kapsam.** `cart.*` ve `orders.cancel_own`, `orders.view` `branch` kapsamlıdır; başka şubenin sepetine/siparişine erişim olmamalı. #94: kapsamı boş üyeyi bağlı yönetici değiştirebiliyor (testsiz). | F4.1a, F4.2a, F4.6a | Kapsam denetimi servis katmanında + test (başka şube `404`); onay push alıcıları = o şubede `cart.approve` kapsamı olan aktif üyeler + işletme adminleri; #94 durumu için F4.2a'da yetki testi (kapsamı boş üyenin sepet/onay yetkisi). |
| R51 | **Bağlantı iptali işlemi içinde sipariş değişir.** `ConnectionCancelledHandler` iptal eden işlemin içinde çalışır; hata iptali geri alır. | F4.5 | Kanca idempotent; yalnız `submitted` siparişler `cancelled` (US-025 AC3), `approved`+ dokunulmaz (AC4); sepetten o toptancının kalemleri silinir + bildirim (AC2); `endedBySide = platform` (arşiv) yolu da test edilir. İptal yarışında sipariş `FOR UPDATE` (onaylanmakta olan sipariş ya onaylanır ya iptal olur, ikisi birden değil). |
| R52 | **"Geçmiş" ve silme listeleri.** `orders` gelince perakendeci artık "geçmişli"dir; `carts`/`cart_items`/`cart_approvals` silme listesine girmeli. | F4.1a, F4.3a | R40 kuralı: F4.1a `business_purge_rows`'a sepet tablolarını ekler (+ test). F4.3a `business_has_history` ve `dormant_eligible`'a `orders`'ı ekler (US-027 AC5: "sipariş kaydı olan hesaba politika uygulanmaz"), `dormant_eligible`'a "yalnız perakendeci" koşulu (Müfettiş 24 notu) aynı PR'da doğrulanır; arşiv/silme talebinde `orders.delivery_snapshot` iletişim alanları silinir, adres korunur (data-model §PII, NFR-64). Test: siparişli perakendeci kalıcı silinmez, arşivlenir. |
| R53 | **Kişisel veri.** `delivery_snapshot` 🔒 (iletişim adı, telefon); belge PDF'i adres ve VÖEN taşır. | F4.3a, F4.6a, F4.7 | Log ve outbox yükünde yok; audit'te maskeli (`MASKED_AUDIT_FIELDS`); PDF yalnız private depoda, indirme bağlantısı 5 dk (`DocumentRef`); belge iş verisinde yalnız kimlik. |
| R54 | **Performans.** NFR-12 (5 toptancı, 100 kalem, gönderim p95 < 1,5 sn), NFR-13 (onay p95 < 800 ms), NFR-16 (PDF 100 satır p95 < 3 sn). | F4.3a, F4.4a, F4.7 | `PriceResolver` toplu çağrı (satır başına sorgu yok); kart "Test" satırında ölçüm; CI'da ölçüm kararsızsa eşik yalnız raporlanır (kart netleştirir). |
| R55 | **Çift gönderim.** Aynı sepet iki kez gönderilir / iki admin aynı anda onaylar. | F4.3a, F4.2a, F4.4a | `Idempotency-Key` zorunlu (`/cart/submit`, `/cart/approve`, `/orders/{id}/approve`); sepet satır kilidi; ikinci eşzamanlı `409 IDEMPOTENCY_CONFLICT` (SF-04). |
| R56 | **PR boyutu.** Sepet ve sipariş ekranları iki istemci × iki taraf. | F4.1b/c, F4.6b/c | a/b/c bölmeleri §1'de; Usta planında satır tahmini verir. |

## 4. Açık sorular

### 4.1 Platform sahibinin kararı gerekenler

| # | Soru | Seçenekler | Karar | Ne zaman |
| --- | --- | --- | --- | --- |
| S1 | **Fiyatı 0'a inen ürün sepete girer mi?** (#102: şube indirimi %100'e kadar; F3 V7 yalnız "fiyatı yok" durumunu kapatıyor, "fiyat 0" belgede yok) | **A)** Girer; siparişe 0 tutarla yazılır. Artı: toptancı bilerek "bedava" verebilir. Eksi: yanlışlıkla girilen %100 indirim bedava siparişe döner, kimse fark etmeyebilir. **B)** Girmez: 0 fiyat "fiyat yok" gibi davranır (`PRICE_NOT_AVAILABLE`), ürün listesinde "fiyat yok". Artı: hatalı indirim zarar doğurmaz; kural tek. Eksi: bilerek bedava vermek istenirse yapılamaz (MVP'de kampanya zaten yok, ADR-0019). **C)** F3.8 kuralı değişir: şube indirimi en çok %99,99; 0 fiyat yalnız fiyat listesinde elle 0 yazılırsa olur ve A gibi davranır. Artı: hata yolu kapanır. Eksi: F3.8'e dönüp değişiklik (küçük ek PR). | **Karar (platform sahibi, 2026-12-04): B** | F4.1a |
| S2 | **Miktarlı stokta, sepete stoktan fazla miktar yazılabilir mi?** (US-039 AC2 kontrolü toptancı onayında yapıyor; sepet için belgede yok) | **A)** Yazılabilir; satırda "stokta X var" uyarısı; asıl kontrol toptancı onayında (stok sıfırsa ekleme zaten engelli, `variantBlockedByStock`). Artı: belgedeki akışla aynı; stok gönderimle onay arasında değişebilir zaten. Eksi: perakendeci kısmi onayla daha az mal alabileceğini bilerek sipariş verir. **B)** Miktar satılabilir stokla sınırlanır (fazlası `422`). Artı: daha az hayal kırıklığı. Eksi: stok gösterimi tüm depoların toplamı (F3 V6), rezervasyon tek depodan (S3) olursa yine tutmayabilir; ek sorgu. | **Karar (platform sahibi, 2026-12-04): A** | F4.1a |
| S3 | **Rezervasyon hangi depodan?** (SF-05 VARSAYIM: varsayılan depo; F3 V6: perakendeci tüm aktif depoların toplamını görür → toptancı onayında "stok yetersiz" çıkabilir) | **A)** Varsayılan depodan (SF-05 aynen); perakendeci gösterimi değişmez. Artı: belgeyle aynı, en basit. Eksi: çok depolu toptancıda gösterilen stok onaylanabilir stoktan büyük olabilir. **B)** Varsayılan depodan + perakendeci gösterimi ve "stokta" süzgeci de yalnız varsayılan depoya bakar. Artı: gösterilen = onaylanabilir. Eksi: F3'teki `buyer_visible_products` değişir (migration, Müfettiş). **C)** Onay ekranında depo seçimi. Eksi: SF-05 bunu Faz 2'ye bırakmış; kapsam büyür. | **Karar (platform sahibi, 2026-12-04): A** (varsayılan depo; gösterim değişmez) | F4.4a |
| S4 | **Kredi limiti uyarısı neye bakar?** (US-040 AC2; cari bakiyesi F5.6'da geliyor, F4'te yok) | **A)** F4.1'de: o toptancı grubunun sepet ara toplamı + perakendecinin o toptancıdaki açık siparişleri (`submitted`…`delivered_pending_confirmation`, F4.3'ten sonra) > `credit_limit` ise uyarı; F5.6 cari bakiyeyi ekler. Artı: AC2 F4'te karşılanır. Eksi: F5.6'da kural genişler (ek test). **B)** Uyarı F5.6'ya ertelenir; F4.1'de `creditLimitWarning` hep `false`. Artı: kural bir kez yazılır. Eksi: AC2 F4'te eksik kalır. | **Karar (platform sahibi, 2026-12-04): A** (yalnız uyarı, gönderimi engellemez; F4.1a'da sepet ara toplamı, açık siparişler F4.3a'da eklenir, cari F5.6'da) | F4.1a |
| S5 | **Minimum sipariş tutarı hangi toplamla karşılaştırılır?** (`seller_profiles.min_order_amount`; KDV dahil/hariç belgede yok) | **A)** İndirimler sonrası, KDV dahil ödenecek grup toplamı. Artı: perakendecinin ekranda gördüğü tek sayı. Eksi: KDV hariç fiyat listesinde eşik KDV kadar erken aşılır. **B)** İndirimler sonrası, KDV hariç ara toplam. Artı: toptancı muhasebesine yakın. Eksi: ekranda iki sayı göstermek gerekir. | **Karar (platform sahibi, 2026-12-04): A** | F4.1a |
| S6 | **Miktarlı stoktan çıkılırken açık rezervasyon ne olur?** (data-model F3.11a: "F4.4'te ele alınır") | **A)** Çıkış serbest; açık siparişlerin rezervasyonu kalır, iptal/sevk siparişin kendi hareketlerine bakarak geri bırakır/düşer; yeni onaylar rezervasyon yapmaz. Artı: toptancı engellenmez; sayılar tutarlı kalır. Eksi: bir süre iki kural birlikte yaşar (test gerekir). **B)** Açık rezervasyon varken çıkış `409` (sayıyla birlikte). Artı: basit, tek kural. Eksi: toptancı tüm açık siparişleri bitirmeden modu değiştiremez. | **Karar (platform sahibi, 2026-12-04): A** | F4.4a |
| S7 | **Perakendeci İşletme Admini sepet kullanabilir mi?** (c4-component F1.8a fark 1, "kullanıcı onayı bekliyor": `cart.*`, `orders.cancel_own`, `orders.confirm_delivery` yalnız `branch` kapsamlı, İşletme Admini şablonunda yok. Sonuç: kendi kaydolan perakendecinin tek kullanıcısı İşletme Admini'dir ve sipariş veremez; üyelik tek rollüdür.) | **A)** Bu beş izne `all` kapsamı eklenir, İşletme Admini şablonu alır; her şubenin sepetinde çalışır, onaylar, kendi siparişini iptal eder, teslimi onaylar. Artı: tek kişilik dükkân sipariş verir. Eksi: izin kataloğu ve şablon değişir (F4.1a'da, Müfettiş zaten Zorunlu). **B)** Yalnız `cart.edit`, `cart.submit`, `cart.approve` `all` alır; iptal ve teslim onayı F4.5/F5.3 kartında ayrıca sorulur. Artı: değişiklik dar. Eksi: aynı soru iki kez gelir. | **Karar (platform sahibi, 2026-12-04): A** | F4.1a |

### 4.2 Mimar varsayımları (itiraz yoksa böyle uygulanır)

| # | Konu | Varsayım | Adım |
| --- | --- | --- | --- |
| V1 | Sipariş katına yuvarlama (US-040 AC3: "en yakın geçerli kat") | En yakın geçerli kat; eşitlikte yukarı; en az sipariş miktarının altına inmez; yuvarlanan satır yanıtta işaretlenir (`checkOrderQuantity` kuralı, `@b2b/shared` yardımcısı). | F4.1a |
| V2 | Ambalaj seçimi | Listede en küçük satış birimi (F3.12a S1 = A); koli/blok seçimi sepette (aynı varyantın farklı ambalajı ayrı satır; benzersiz `(cart_id, packaging_id)`). | F4.1a/b/c |
| V3 | Kademe fiyatı sepette (US-037 AC1) | Kademe satır miktarına göre (aynı ambalaj, P7 tam eşitlik); kademeye ulaşınca fiyat kendiliğinden değişir, satırda "kademe indirimi" gösterilir. | F4.1a |
| V4 | Fiyat gösteriminde KDV (#95) | Sepet ve sipariş KDV dahil/hariç bilgisini fiyat listesinden taşır (`vat_included`); grup başına KDV ayrı satırda. Ürün listesi süzgecindeki KDV ayrımı F4'te değişmez. | F4.1a, F4.3a |
| V5 | Sepet güncelliği | Sepet her açılışta yeniden hesaplanır; değişen fiyatlı satır `priceChanged` (son görülen fiyatla karşılaştırma için `cart_items.last_seen_unit_price` gerekir → data-model önce; alternatifi istemci tarafı karşılaştırma, kart karar verir). Görünmez olan ürün (arşiv, bağlantı bitti) satırda "artık alınamaz" görünür, gönderimde atlanır. | F4.1a |
| V6 | Gönderilemeyen gruplar | `skippedGroups` nedenleri: `CONNECTION_NOT_ACTIVE` (bağlantı yok veya toptancı aktif değil), `BELOW_MIN_ORDER_AMOUNT`, `PRICE_NOT_AVAILABLE`; grup sepette kalır (ADR-0015 m.4). VÖEN yoksa gönderimin tamamı `422 VOEN_REQUIRED`, istemci VÖEN ekranına yönlendirir (US-006 AC4; doğrulanmamış VÖEN engel değil, AC5). | F4.3a, F4.2b |
| V7 | Sipariş numarası | `seller_sequences` toptancı + yıl başına; yıl toptancının saat diliminde (`Clock`); biçim `YYYY-NNNNNN` (data-model örneği `2026-000123`). | F4.3a |
| V8 | Sipariş dili (`orders.language_code`) | Gönderen kullanıcının dili; `name_snapshot` tüm dilleri saklar; belge istenirken isteyen kullanıcının dili (US-044 AC1). | F4.3a, F4.7 |
| V9 | Red ve iptal gerekçesi | Serbest metin (≤ 500, openapi); US-043 AC3'teki "neden seçerek" için hazır neden listesi yok (belgede liste yok). | F4.4a, F4.5 |
| V10 | Toptancının mobil onayı | implementation-plan yalnız "toptancı sipariş onay ekranı" diyor; web'de F4.6b, mobilde F4.6c sipariş detayında aynı düğmeler. | F4.6b/c |
| V11 | "Daha önce aldıklarım" (US-032 AC2, F3 V1) | F4.6a'da perakendecinin ürün listesine bağlanır: o şubenin `delivered` **veya** `approved` ve sonrası siparişlerindeki varyantlar. | F4.6a |
| V12 | Pasif şube | Pasif şubenin sepetine yazılamaz, gönderilemez (`409`); var olan siparişleri görünür. | F4.1a |
| V13 | Lot ve son kullanma (US-044 AC2) | Toptancı onayda satıra isteğe bağlı girer (openapi `lotNo`, `expiryDate`); stok lot bazlı değil (Faz 2). | F4.4a, F4.7 |
| V14 | Sevk düşümü (`StockService.ship`) | Metot ve testi F4.4a'da (test-strategy §3.3), çağıran F5.1 (`shipped`). | F4.4a |
| V15 | US-061 (temsilci müşteri adına sipariş) | Kapsam dışı (Could, F6.13); `created_by_seller_user_id` boş kalır. | — |
| V16 | Belge ne zaman üretilir | İstek üzerine (`POST /orders/{id}/document`); hazırsa aynı belge döner, değilse `202`. SF-05'teki "onayda belge üretim işi" F4.7'de onay olayına bağlanır. | F4.7 |

Kullanıcı kararı bekleyen eski notlar (değişmedi): az/ru/tr çeviri onayı; F1.8a şablon eşlemesindeki 7 fark.

## 5. F3'ten taşınan notlar ve kapsam dışı

| Not | Adım |
| --- | --- |
| #102 şube indirimi %100, fiyat 0 | S1 → F4.1a |
| #95 fiyat süzgecinde KDV ayrımı yok | V4 → F4.1a (sepet gösterimi) |
| #98/#99 perakendeci mobil notları (503'te `q` sorguda kalıyor; 2. sayfa hatası kartları gizliyor; eski şube fiyatı soluk kalıyor) | F4.1c (aynı ekranlara "sepete ekle" eklenirken) |
| #94 kapsamı boş üyeyi bağlı yönetici değiştirebiliyor (testsiz) | F4.2a yetki testleri (R50) |
| `requireVoen()` çağrısı (US-006 AC4/AC5) | F4.3a gönderim; F4.2b istemci yönlendirmesi |
| `business_has_history` listesi, `dormant_eligible` yalnız perakendeci koşulu, `business_purge_rows` | F4.1a (sepet tabloları silme listesi), F4.3a (`orders` geçmişe) — R52 |
| `archive.point_1` metni ("geçmiş" = bağlantı, istek, engel) | F4.3a'da "+ sipariş" olarak güncellenir; cari F5.6'da. Çeviri onayı bekler. |
| #91 depo bazlı "sayılmamış" sayısı ile mod geçiş uyarısı farkı | F4.4a (rezervasyon "sayılmamış = 0" kuralını kullanır; aynı tanım tek yardımcıda) |
| F3.11b notu: `reserve/ship` delta CHECK'i | F4.4a (R47) |
| `ConnectionCancelledHandler` (F2.15) | F4.5 |
| F2.18 D1: arşivlenen perakendecinin bağlantısını platform kapatır | F4.5 (`endedBySide = platform` testi) |
| F2.18: `connection_closed_by_platform` push yönlendirmesi yok | F4.5'te sepet bildirimiyle birlikte ele alınabilir (kapsam kartta) |
| F2.16b yükleme artıkları temizliği (kartı yok) | F4.7'den önce ayrı küçük kart önerilir; implementation-plan'a satır eklenmeli |
| #85 ImportJob `canApply`, gerçek worker zinciri | F7 öncesi pilot hazırlığı (F4 değil) |

Kapsam dışı (F4'te yok): kargocu atama, "yola çıktım", teslim, teslim onayı, itiraz, otomatik onay (F5.1–F5.4); cari borç ve bakiye (F5.6; sipariş `delivered` olunca yazılır); `einvoice-number` ucu (F5.9); müşteri adına sipariş (US-061, F6.13); çok depolu rezervasyonda depo seçimi (Faz 2); kampanya (ADR-0019); online ödeme ve e-qaimə (K9).

## 6. Ortak kurallar (F4 ekleri)

F1–F3 faz spesifikasyonlarının §6'sı geçerlidir. F4'te eklenenler:

1. **Sepete fiyat yazılmaz;** fiyat her okumada `PriceResolver`'dan. Fiyat yalnız sipariş oluşurken `order_items`'a kopyalanır ve bir daha değişmez (toptancı fiyatı değiştiremez, US-043 VARSAYIM).
2. **Sipariş durumu yalnız `OrderStateMachine`**; her geçiş aynı işlemde `order_status_history` satırı ve outbox olayı yazar (`order.submitted`, `order.approved`, `order.rejected`, `order.cancelled`; sepet: `cart.approval_requested`, `cart.returned`). Yeni olay = `event-registry.ts` + `notification-types.ts` + 3 dilde şablon seed'i.
3. **Toptancı yalnız azaltır:** onayda miktar artırma `422 ORDER_QTY_INCREASE_NOT_ALLOWED`, tüm satırlar 0 `422 ORDER_EMPTY_USE_REJECT`, kısmi onay `order_item_changes`'e önceki/yeni yazar.
4. **Stok yalnız `StockService` ve hareketle** (`reserve`, `release`, `ship`; `order_id` dolu); yalnız `quantity` modunda; kilit sırası F3.11a ile aynı.
5. **İki taraflı P tabloları** (`orders`, `order_items`, `order_item_changes`, `order_status_history`, `documents`): kolon düzeyinde UPDATE + guard tetikleyicisi; yalnız ekleme yapılan tablolarda UPDATE/DELETE izni yok; platform yalnız okur.
6. **Yetki:** perakendeci tarafı `branch` kapsamıyla (yalnız kendi şubesi), toptancı `orders.view` `assigned` kapsamında yalnız temsilcisi olduğu bağlantılar, depo sorumlusu `orders.prepare` `warehouse` kapsamında yalnız kendi deposundan rezerve edilen siparişler. Yeni uçlar `endpoint-access.test.ts`'e.
7. **Yeni `buyer_id` tablosu → `business_purge_rows` aynı PR'da; geçmiş sayılan tablo → `business_has_history` aynı PR'da** (R52).
8. **Idempotens:** `/cart/submit`, `/cart/approve`, `/orders/{id}/approve` `Idempotency-Key` ister.

## 7. ADR ve belge uyumu

ADR'lerle çelişen bir F4 adımı bulunmadı. Uyum notları:

| Konu | Durum |
| --- | --- |
| ADR-0015 (ortak sepet, şube onayı, bölünme) ↔ US-040–US-042 ↔ SF-04 ↔ state-machines §6 | Aynı. |
| ADR-0019 (fiyat sırası) ↔ sipariş kopyası | Aynı; `order_items.price_source` değerleri `PriceResolver` kaynaklarıyla eşlenir (kart kontrol eder). |
| ADR-0018 (stok modları) ↔ US-039 AC2–AC5 ↔ SF-05 | Aynı; çok depo → S3, mod çıkışı → S6. |
| ADR-0010 (outbox), ADR-0011 (BullMQ) | Bildirimler ve PDF işi bu kalıpla. |
| ADR-0023 (yerel disk deposu) | F4.7 PDF yalnız depo arayüzünden. |
| backlog.md F4.3 → F4.2 bağımlılığı ↔ önerilen sıra | **Sapma** (§2 madde 1); belge PR'ında düzeltilir. |
| US-043 AC3 "neden seçerek" ↔ openapi serbest metin | Belge farkı → V9. |
| US-040 AC2 kredi limiti ↔ cari F5.6'da | Sıra farkı → S4. |
| openapi `Order.autoConfirmAt` ↔ data-model `orders`'ta kolon yok | F5.2 konusu; F4'te dokunulmaz (not). |

## 8. F4 için gereken belge güncellemeleri

1. `implementation-plan.md`: F4 adımlarına "Bölündü" notları; F4.3a ↔ F4.2 sıra notu; F2.16b satırı (hâlâ yok); F4.6'ya V11.
2. `backlog.md`: F4.2 bağımlılığı "F4.1, F4.3a"; F4.3 bağımlılığı "F4.1".
3. `openapi.yaml` (sözleşme önce, kırıcı değişiklik yok): `/cart/submit` `202` gövdesi; `Cart` satırına yuvarlama işareti, "artık alınamaz" durumu, stok uyarısı (S2), kademe bilgisi; `Order`'a `rejectReason`, `cancelReason`, toptancı/perakendeci bakışında karşı taraf adı; `/orders` liste yanıt şeması (şu an yalnız "Liste"); `/orders/{id}/reorder` yanıt şeması; hata kodları (`CART_NOT_OPEN`, `CART_BRANCH_INACTIVE` vb. kartta adlandırılır).
4. `data-model.md`: F4.1a (`carts`/`cart_items` RLS ayrıntısı, V5 kolonu kararı), F4.3a (`orders` kolon izinleri, guard, DEFINER'lar, `business_has_history`), F4.4a (hareket delta CHECK'leri, S3/S6 kararları).
5. `user-stories.md` US-017 ayar tablosu: F4'te yeni ayar çıkarsa (ör. sepet satır sınırı) aynı PR'da.
6. Bu belgenin kopyası `docs/tasks/F4-faz-spesifikasyonu.md` olarak depoya (belge PR'ı, Müfettiş gerekmez), S1–S6 kararları işlendikten sonra.
