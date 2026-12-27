# F5 — Teslimat ve cari: faz spesifikasyonu

> 2026-12-27: F5 F5.9 dışında tamam (#122–#136); F5.9 ertelendi (F0.1 bekleniyor).

| Alan | Değer |
| --- | --- |
| Hazırlayan | Mimar |
| Tarih | 2026-12-23 |
| Kararlar | S1 = A, S2 = B, S3 = A, S4 = A, S5 = A, S6 = A, S7 = A, S8 = A, S9 = A (platform sahibi, 2026-12-24) |
| Dayanak | `docs/07-ai-development/implementation-plan.md` F5 (F5.1–F5.9) · `docs/05-planning/backlog.md` F5 tablosu · `docs/05-planning/roadmap.md` M5 · ADR-0016, ADR-0017, ADR-0020 · state-machines §3, §4, §5, §7 · SF-06 · F4 kapanış raporu (`f4-plan/F4-kapanis-raporu.md`) |
| Milestone | **M5 — MVP özellik tamam** |
| Önceki faz | F4 bitti (PR #106–#120, son migration `0054`). |

M5 çıkış ölçütü (roadmap.md): PRD §5'teki 9 adımlı uçtan uca senaryo yerelde ve staging'de hatasız. F5'in karşıladığı adımlar: 7 (depo hazırlar, kargocu fotoğraf + GPS ile teslim eder) ve 8 (perakendeci teslimi onaylar, borç cariye yazılır, muhasebe tahsilatı girer, cari sıfırlanır). Kapsanan story'ler: US-046–US-053, US-050 AC1, US-039 AC3 (sevkte stok düşümü). E2E: **E2E-07**'nin geri kalanı (kargocu → teslim ettim → perakendeci onaylar → cari borç), **E2E-08** (tahsilat → bakiye sıfır → ekstre PDF).

"Staging'de" kısmı F0.4'e (bulut hesapları ve staging) bağlıdır; F0.4'ün durumu implementation-plan'da yazmıyor. F5'in işi değil, ama M5 kapanışında sorulacak.

Bu belge kod içermez. Her adımın görev kartı (`docs/tasks/<ID>.md`) adıma gelince yazılır.

Terimler (ilk kullanım): **cari** = toptancı ile perakendeci arasındaki borç-alacak hesabı; **ledger** (`ledger_entries`) = bu hesabın yalnız eklenen satırları; **ekstre** = bir tarih aralığındaki cari hareketlerinin PDF dökümü; **otomatik onay** = perakendeci 48 saatte yanıt vermezse teslimin sistemce kesinleşmesi; **haversine** = iki GPS noktası arasındaki mesafeyi hesaplayan formül.

## 0. Başlamadan önce: ön koşullar

| Konu | Durum | Ne yapılacak |
| --- | --- | --- |
| CI integration işi 14 dk 36 sn / 15 dk (#120, main) | **Engel.** F5'in her API kartı entegrasyon testi ekler. | F5.1a'dan önce "F4.9 temizlik" kartı (F4 kapanış raporu §6): işi parçalara bölmek (öneri) ve üç kararsız test. |
| F4 belge borçları (F4.1/F4.8 durum satırı, F2.16b satırı, backlog F4.2↔F4.3, `ai-context.md` 15.147 bayt, `docs/tasks/F4-faz-spesifikasyonu.md` yok) | Açık | Belge PR'ı (Sonnet, Müfettiş yok); aynı PR bu belgenin kopyasını S kararlarından sonra `docs/tasks/F5-faz-spesifikasyonu.md` olarak ekleyebilir. |
| F4'ten kalıcı sözleşmeler (`OrderStateMachine`, `StockService.ship`, `orderScope`, `documents` kuyruğu ve `DocumentRef`, `CONNECTION_CANCELLED_HANDLERS`, `files` amaçları `delivery_photo`/`dispute_photo`) | Hazır | F5 kartları bunları kullanır, yeniden yazmaz. |
| Ayarlar ve toptancı seçeneği | `delivery.auto_confirm_hours` (48), `delivery.location_mismatch_meters` (300) US-017 tablosunda; `seller_profiles.require_delivery_photo` ve web profil anahtarı (F2.6) var. | Otomatik onay işinin aralığı/kilidi gibi yeni ayarlar kartında US-017 tablosuna eklenir. |
| Sözleşme (`openapi.yaml`) | F5 uçlarının çoğu **var** (`/orders/{id}/delivery`, `/deliveries/mine`, `/depart`, `/delivered`, `/failed`, `/confirm-delivery`, `/dispute`, `/resolve-dispute`, `/ledger/balances`, `/ledger/entries`, `/payments`, `/payments/{id}/review`, `/courier-cash`, `/hand-over`, `/statements`, `/exports/einvoice`, `/einvoice-number`; şema `Balance`). | Eksikler §8'de; her kart kendi ucunu önce sözleşmede tamamlar. |
| Veri modeli | `deliveries`, `delivery_attempts`, `delivery_proofs`, `disputes`, `ledger_entries`, `payments`, `courier_cash` tanımlı (RLS ayrıntısı yok). | Eksikler §8'de (ör. itirazda teslim edilen miktar, cari düzeltme gerekçesi). |
| **F0.1 mali müşavir görüşmesi** | Yapılmadı (`docs/reports/accounting-notes.md` yok). | F5.9'un ön koşulu; kullanıcı işi (S8). |
| F2.16b yükleme artıkları temizliği | Kartı ve plan satırı hâlâ yok. | Teslim ve itiraz fotoğrafları yükleme sayısını artırır; F5.2a'dan önce yapılması önerilir, engel değil. |
| Çeviri onayı (az/ru/tr) | F2–F4'ten bekliyor | F5 ekranları da taslak anahtar ekler; pilot öncesi şart. |

## 1. Adımlar

"Tahmin" ve "Bağımlılık" backlog.md'den aynen alınmıştır. "Bölme" Mimar önerisidir (elle yazılmış diff ~2.000 satır, H7); adıma gelince kesinleşir ve implementation-plan.md'ye "Bölündü" notu eklenir.

| ID | Ne yapar (bir cümle) | Tahmin | Bağımlılık | Müfettiş | Bölme önerisi |
| --- | --- | --- | --- | --- | --- |
| F5.1 | Kargocu atama, "Yola çıktım" (stok düşümü), kargocunun "Bugün" listesi | M | F4.4 | **Zorunlu** (F5.1a: yeni P tablosu + RLS, stok `ship`, durum makinesi, kargocu perakendecinin adres ve telefonunu görür) | **F5.1a** (API + migration) · **F5.1b** (toptancı web: atama, teslimat listesi) · **F5.1c** (mobil kargocu "Bugün" + "Yola çıktım") |
| F5.2 | "Teslim ettim" (fotoğraf, GPS, konum uyuşmazlığı) ve "Teslim edilemedi"; çevrimdışı yeniden deneme | M | F5.1, F1.10 | **Zorunlu** (F5.2a: kişisel veri olan konum ve fotoğraf, istemci zamanı, durum) | **F5.2a** (API + migration) · **F5.2b** (mobil teslim ekranı + çevrimdışı kuyruk) |
| F5.6 | Cari: `LedgerService.post`, bakiyeler, hareketler (web + mobil) | M | F4.4 | **Zorunlu** (F5.6a: para, yalnız eklenen kayıt, iki taraflı tablo) | **F5.6a** (API + migration) · **F5.6b** (web cari: toptancı + perakendeci) · **F5.6c** (mobil "Borcum") |
| F5.3 | Perakendeci onayı / itirazı, otomatik onay işi, teslimde aynı işlemde borç kaydı | M | F5.2, F5.6 | **Zorunlu** (para, sistem işi, aynı işlemde borç, çift çalışma) | **F5.3a** (API + iş + migration) · **F5.3b** (perakendeci onay/itiraz ekranı web + mobil, E2E-07 tamamı) |
| F5.4 | İtiraz çözümü (kabul: satır düzeltme / ret), borç düzeltilmiş tutarla | S | F5.3 | **Zorunlu** (para düzeltmesi) | — (API + toptancı web ekranı tek PR) |
| F5.5 | Manuel dış kargo: firma + takip no ile `shipped`; toptancı "Teslim edildi" der | S | F5.1 (+ F5.2a, AC2 için) | Önerilir (stok `ship`) | — |
| F5.7 | Tahsilat, kapıda tahsilat, kargocu nakdi, temsilci tahsilatı onayı | M | F5.6 | **Zorunlu** (F5.7a: para, nakit, iki onay yolu) | **F5.7a** (API + migration) · **F5.7b** (ekranlar: muhasebe web, kargocu ve temsilci mobil; E2E-08 kısmi) |
| F5.8 | Ekstre PDF (kullanıcının dilinde) | S | F5.6, F4.7 | Önerilir (worker, dosya, kişisel veri) | — (E2E-08 tamamı burada) |
| F5.9 | e-qaimə uyumlu .xlsx dışa aktarma, e-qaimə numarası | S | F5.6, **F0.1** | Önerilir (VÖEN, dışa aktarılan ticari veri) | — |

"Müfettiş Zorunlu" dayanağı: `review-guide.md` §4 riskli yollar (migration, RLS, yetki, para, stok), `definition-of-done.md` §5. F5.4'ü Mimar ekledi: borç tutarını değiştiren tek yol. Model: Zorunlu kartlar, F5.2b (çevrimdışı kuyruk) ve F5.5 Opus; diğer ekran kartları, F5.8 ve F5.9 Sonnet (H10).

**Kullanıcı onay cümlesi gereken kartlar** (para / stok / başka işletme verisi; Usta kod yazmadan önce "<ID> planını onaylıyorum" ister): F5.1a, F5.2a, F5.5, F5.6a, F5.3a, F5.4, F5.7a. F5.8 ve F5.9 plan incelemesi Mimar'da; ekran kartlarında plan incelemesi yok.

Toplam: 9 adım, bölmelerle yaklaşık 16 PR (+ öncesinde F4.9 temizlik ve belge PR'ı).

## 2. Önerilen sıra

| # | Kart | Risk | Plan incelemesi | Bağımlılık / karar |
| --- | --- | --- | --- | --- |
| 0 | F4.9 temizlik (CI süresi) + belge PR'ı | normal | gerekmez | F4 kapanış raporu |
| 1 | F5.1a teslimat çekirdeği API (`deliveries`, atama, yola çıkış, stok `ship`) | yüksek | gerekli + onay cümlesi | S1 |
| 2 | F5.1b toptancı web: kargocu atama, teslimat listesi | normal | gerekmez | F5.1a |
| 3 | F5.1c mobil kargocu "Bugün" + "Yola çıktım" | normal | gerekmez | F5.1a |
| 4 | F5.2a "Teslim ettim" / "Teslim edilemedi" API | yüksek | gerekli + onay cümlesi | S2 |
| 5 | F5.2b mobil teslim ekranı + çevrimdışı kuyruk | orta | gerekli (Mimar) | F5.2a |
| 6 | F5.5 manuel dış kargo | orta | gerekli + onay cümlesi | F5.1a, F5.2a |
| 7 | F5.6a cari API (`ledger_entries`, `LedgerService`, bakiye) | yüksek | gerekli + onay cümlesi | S5, S6, S9 |
| 8 | F5.3a teslim onayı, itiraz, otomatik onay + borç | yüksek | gerekli + onay cümlesi | F5.2a, F5.6a |
| 9 | F5.3b perakendeci onay/itiraz ekranları + E2E-07 | normal | gerekmez | F5.3a |
| 10 | F5.4 itiraz çözümü (API + toptancı web) | yüksek | gerekli + onay cümlesi | F5.3a; S4 |
| 11 | F5.6b web cari ekranları | normal | gerekmez | F5.6a (hareket görmek için F5.3a) |
| 12 | F5.6c mobil "Borcum" | normal | gerekmez | F5.6a |
| 13 | F5.7a tahsilat, kapıda tahsilat, kargocu nakdi API | yüksek | gerekli + onay cümlesi | F5.6a, F5.2a; S3 |
| 14 | F5.7b tahsilat ekranları + E2E-08 kısmi | normal | gerekmez | F5.7a |
| 15 | F5.8 ekstre PDF + E2E-08 tamamı | normal | gerekli (Mimar) | F5.6a, F4.7 |
| 16 | F5.9 e-qaimə dışa aktarma | normal | gerekli (Mimar) | F0.1 (S8) |

Sıranın gerekçesi:

1. **Teslim zinciri önce, cari ortada.** implementation-plan ve backlog F5.6'yı F5.3'ten önce istiyor ("teslim kesinleşirken aynı işlemde `LedgerService.post`"). F5.6a'yı F5.2'den sonra koymak, ilk cari kaydının gerçek teslimden gelmesini sağlar; ama F5.6a teslimden bağımsızdır, gerekirse F5.1a'dan hemen sonra da yapılabilir.
2. **F5.5 F5.2a'dan sonra.** US-049 AC2 ("toptancı Teslim edildi der, US-048 akışı aynı başlar") F5.2a'nın teslim yolunu kullanır. backlog yalnız F5.1'e bağlıyor; bu küçük sapma belge PR'ında not edilir.
3. **Ekranlar API'den sonra.** Toptancının teslim/itiraz görünümü sipariş detay ekranına (F4.6b) eklenir; ayrı ekran yalnız teslimat listesi (F5.1b) ve cari (F5.6b).
4. **E2E-08 iki parçada.** Tahsilat ve sıfır bakiye F5.7b'de; ekstre PDF adımı F5.8'de eklenir.
5. **F5.9 en sonda,** F0.1 çıktısına bağlı (S8).

## 3. Riskli noktalar

Numaralar F4 spesifikasyonundan devam eder (R42–R56 orada).

| # | Risk | Adım | Önlem |
| --- | --- | --- | --- |
| R57 | **Kargocu başka işletmenin kişisel verisini görür** (perakendecinin şube adresi, iletişim adı ve telefonu, US-046 AC3). | F5.1a, F5.1c | Yalnız kendisine atanmış, teslim edilmemiş teslimatlar; başka kargocunun teslimatı `404` (US-046 AC4, izolasyon testi). Kargocunun `orders.view (assigned)` kapsamı teslimat atamasıyla tanımlanır (V1). Teslim kesinleşince liste dışına çıkar. |
| R58 | **Stok iki kez ya da yanlış durumda düşer.** F4.5 bekçisi `ship`'i `approved`'da da kabul ediyor. | F5.1a, F5.5 | `stock_movements_order_guard` daraltılır: `ship` yalnız `ready_to_ship` (kargocu yola çıktı) ve `preparing` (dış kargo). "Yola çıktım" ikinci kez `409` (durum makinesi); `ship` siparişin kendi `reserve` hareketlerinden okur (S6 = A, F4.4a). Miktarsız modda hareket yok. |
| R59 | **Sipariş ve teslimat durumu ayrışır** (state-machines §4 eşleşme tablosu). | F5.1a, F5.2a, F5.3a, F5.4, F5.5 | İkisi aynı işlemde; `DeliveryStateMachine` + `OrderStateMachine` geçiş tablosu testi (her izinsiz geçiş `INVALID_STATE_TRANSITION`); DB bekçisi `deliveries_guard` eşleşmeyi ikinci savunma olarak denetler. |
| R60 | **İstemci zamanı** (çevrimdışı `deliveredAt`). | F5.2a | 24 saatten eski `422 DELIVERY_TIMESTAMP_TOO_OLD` (SF-06); ileri tarih reddedilir (küçük saat kayması toleransı ayardan, V5); zaman `Clock`'tan; kayıtlı zaman ve sunucu zamanı ayrı saklanır mı kart karar verir (data-model önce). |
| R61 | **Konum ve fotoğraf kişisel veridir.** | F5.2a, F5.3a | Fotoğraf yalnız `private` depoda, 5 dk süreli bağlantı (SF-09); konum log, outbox ve audit'e girmez; fotoğrafı ve itiraz fotoğrafını iki taraf görür, mesafe ve "konum uyuşmazlığı" yalnız toptancı (V7). GPS izni yoksa konum boş ve `location_mismatch = true` (SF-06). |
| R62 | **Otomatik onay işi çok kiracılıdır ve platform bağlamı cariye yazamaz** (data-model §1.1: platform `ledger_entries`'e yazamaz). | F5.3a | İş sipariş başına, siparişin taraf bağlamında ya da dar bir DEFINER ile yazar (kart seçer, Müfettiş inceler); Redis kilidi + `status = delivered_pending` koşullu güncelleme (SF-06); iki kopya çalışınca tek borç (test-strategy §3.5); zaman yolculuğu testi (`FixedClock`). |
| R63 | **Borç bir kez ve doğru tutarla.** | F5.3a, F5.4 | Kısmi benzersiz `(order_id) WHERE type = 'order_delivered'`; tutar `orders.total` (F4.4a'da onaylı miktarlarla yeniden hesaplanmış; `line_total` değişmez, #115 N2); para birimi siparişin; vade S9; itiraz çözümünde borç düzeltilmiş tutarla (US-048 AC4) ve yine tek kayıt. |
| R64 | **Cari yalnız eklenir** (ADR-0020, US-050 AC4). | F5.6a, F5.7a | `app_user`'a UPDATE/DELETE izni yok; `check-rls` yasak listesine; düzeltme `reversal`/`adjustment` kaydıyla (S6); `CHECK ((debit > 0) <> (credit > 0))`; `business_purge_rows` cari satırını silmez, `business_has_history` cariyi sayar (R40), `archive.point_1` metni güncellenir. NFR-68 (5 yıl). |
| R65 | **Bakiye hesabı ve para kuralı.** | F5.6a | Bakiye saklanmaz, sorguyla (ADR-0020 m.3); `decimal.js`; para birimi başına ayrı; vadesi geçmiş ve 7 gün içinde vadesi gelecek tutar FIFO (state-machines §3 VARSAYIM, `Balance.overdue`, `dueNext7Days`); indeks `(seller_id, buyer_id, currency_code, posted_at)`; çok hareketle ölçüm kart "Test" satırında. |
| R66 | **Kapıda tahsilatta çift ödeme** (çevrimdışı kuyruk aynı isteği iki kez gönderir). | F5.2b, F5.7a | `/deliveries/{id}/delivered` `Idempotency-Key` zorunlu; ödeme + alacak + kargocu nakdi tek işlemde (S3); kuyruk anahtarı istekle saklar ve yeniden denemede aynısını gönderir; test: aynı anahtarla ikinci istek tek ödeme. |
| R67 | **Tahsilat yetkisi ve kapsamı.** Temsilci yalnız kendi müşterisi (`assigned`), kargocu yalnız kendi teslimatının perakendecisi, onay yalnız `ledger.payment.review`. | F5.7a | Kapsam servis katmanında + izolasyon testi; `pending_review` cariye yazılmaz; onay/red tek kez (`FOR UPDATE`, ikinci `409`); yanlış `posted` ödeme silinmez, `reversal` (state-machines §7). |
| R68 | **Bağlantı iptali ve arşiv teslim akışını kesmemeli** (K5, US-050 AC3). | F5.1a, F5.3a, F5.6a | `approved` ve sonrası siparişlere bağlantı iptali dokunmaz (F4.5); iptal edilmiş bağlantıda da teslim, onay, otomatik onay ve tahsilat çalışır; arşivlenmiş perakendeci onaylayamaz, otomatik onay kesinleştirir; cari iptal edilmiş bağlantılarda görünür (`Balance.connectionStatus`). Test: iptal edilmiş bağlantıda otomatik onay borç yazar. |
| R69 | **Teslim edilemeyen sipariş takılı kalır** (state-machines'te `shipped`'den çıkış yalnız teslim). Açık siparişler kredi limiti uyarısına sayılır (F4 S4). | F5.2a | S2 kararı. |
| R70 | **Ekstre ve e-qaimə dosyası ticari ve kişisel veri taşır** (VÖEN, adres). | F5.8, F5.9 | F4.7 kalıbı: yalnız `private` depo, iş yükünde yalnız kimlik, 5 dk bağlantı, içerik özeti ile aynı belgeyi yeniden kullanma; #119 notu (dosyanın belgeye aitliği) burada kapatılır. |
| R71 | **Bildirim alıcıları kapsamı.** Yeni olaylar: kargocuya atama, perakendeciye yola çıktı ve "onaylayın (48 saat)", toptancıya itiraz ve teslim edilemedi, (Should) 24. saat hatırlatması. #117 L3: alıcı yardımcısı kapsama bakmıyor. | F5.1a, F5.2a, F5.3a | Alıcılar tek yardımcıda, kapsam dahil (V13); yeni olay = `event-registry.ts` + `notification-types.ts` + 3 dilde şablon seed'i; push yönlendirmesi sipariş detayına (F4.6c notu). |
| R72 | **CI süresi.** | Tüm API kartları | Ön koşul (F4.9); her API kartı Usta planında yeni test süresini tahmin eder. |
| R73 | **PR boyutu.** Teslim zinciri üç istemci yüzü (toptancı web, kargocu mobil, perakendeci web + mobil). | F5.1, F5.2, F5.3, F5.6, F5.7 | a/b/c bölmeleri §1'de; Usta planında satır tahmini verir. |

## 4. Açık sorular

### 4.1 Platform sahibinin kararı gerekenler

| # | Soru | Seçenekler | Karar | Ne zaman |
| --- | --- | --- | --- | --- |
| S1 | **Kargocunun "Bugün" listesinde "tahsil edilecek tutar" ne?** (US-046 AC3; belgede tanımı yok) | **A)** Siparişin onaylı toplamı (`orders.total`). Artı: basit, her siparişte belli. Eksi: perakendecinin eski borcunu göstermez. **B)** Sipariş toplamı + perakendecinin o toptancıdaki açık cari bakiyesi. Artı: kargocu eski borcu da toplar. Eksi: kargocu perakendecinin tüm cari bakiyesini görür (daha fazla bilgi açılır); F5.6a'ya bağlanır. **C)** Gösterilmez; toptancı teslimatta elle "tahsil edilecek" tutar yazar. Eksi: yeni alan ve ekran. | **Karar (platform sahibi, 2026-12-24): A** | F5.1a |
| S2 | **Teslim edilemeyen sipariş ne olur?** (US-047 AC4: sipariş `shipped` kalır; mal geri dönerse çıkış yolu belgede yok) | **A)** Belgedeki gibi: `shipped` kalır, kargocu tekrar dener; mal depoya dönerse çözüm platform dışında. Artı: yeni geçiş yok. Eksi: sipariş sonsuza kadar açık kalabilir, kredi limiti uyarısını şişirir. **B)** Yeni geçiş `shipped → cancelled` (toptancı `orders.cancel`, gerekçe zorunlu, yalnız en az bir "teslim edilemedi" kaydı varsa); mal `return` stok hareketiyle depoya geri girer (miktarlı modda). Artı: takılı sipariş kalmaz, stok doğru. Eksi: state-machines ve data-model önce değişir, Müfettiş zaten Zorunlu. **C)** B gibi ama stok elle (sayım düzeltmesiyle) geri girer. Eksi: toptancı unutursa stok eksik kalır. | **Karar (platform sahibi, 2026-12-24): B** | F5.2a |
| S3 | **Kapıda alınan nakit cariye ne zaman yazılır?** (US-051 AC2) | **A)** Hemen, "Teslim ettim" ile aynı işlemde alacak (`payment`, `posted`) + kargocu nakdi (`held`). Borç teslim kesinleşince gelir; arada bakiye geçici olarak "perakendeci alacaklı" görünür. Artı: AC2 ile aynı, para kaybolmaz. Eksi: 48 saate kadar bakiye ters görünür. **B)** Nakit `courier_cash`'e hemen, alacak teslim kesinleşince yazılır. Artı: bakiye hiç ters dönmez. Eksi: itiraz ya da kesinleşme gecikirse alınmış para carisiz bekler; iki aşamalı kural. | **Karar (platform sahibi, 2026-12-24): A** | F5.7a |
| S4 | **İtiraz kabul edilip miktar düşülünce stok ne olur?** (US-048 AC4; belgede yok) | **A)** Stok değişmez; eksik/hasarlı mal depoya dönmez, toptancı gerekirse sayım düzeltmesi yapar. Artı: basit, gerçeğe yakın. Eksi: mal geri gelirse elle düzeltme. **B)** Düşülen fark kadar `return` hareketi (miktarlı modda). Artı: stok kendiliğinden düzelir. Eksi: hasarlı mal satılabilir stoğa girer (yanlış). | **Karar (platform sahibi, 2026-12-24): A** | F5.4 |
| S5 | **Açılış bakiyesi nasıl girer?** (US-050 AC2 ekranda "açılış bakiyesi" istiyor; giriş ucu yok, `opening_balance` türü var) | **A)** Muhasebe, çift ve para birimi başına bir kez `opening_balance` girer (yeni uç, sözleşme önce); ekranda ayrıca seçilen tarihten önceki devir gösterilir. Artı: pilot toptancı mevcut borçları taşır. Eksi: küçük ek uç ve ekran. **B)** Yalnız tarih aralığı devri; eski borçlar platforma girmez (cari pilot başında sıfır). Artı: kapsam en dar. Eksi: toptancı iki yerde cari tutar. **C)** Açılış bakiyeleri Excel ile toplu (yeni içe aktarma türü). Artı: çok müşteride hızlı. Eksi: büyük iş; F7 öncesine ertelenebilir. | **Karar (platform sahibi, 2026-12-24): A** | F5.6a |
| S6 | **Elle cari düzeltmesini kim yapar?** (ADR-0020: düzeltme `adjustment`/`reversal` kaydıyla; SF-06: süre dolduktan sonraki itiraz "cari düzeltme kaydıyla"; uç ve izin yok) | **A)** Yeni izin `ledger.adjust` (seller, `all`): İşletme Admini ve Muhasebe şablonlarına; `POST /ledger/adjustments` (borç ya da alacak, gerekçe zorunlu). Artı: ayrı, denetlenebilir yetki. Eksi: izin kataloğu ve şablon değişir (c4-component önce). **B)** Var olan `ledger.payment.review` izniyle. Artı: katalog değişmez. Eksi: iznin adı işi anlatmaz. **C)** F5'te yok. Eksi: SF-06'daki düzeltme yolu kalmaz. | **Karar (platform sahibi, 2026-12-24): A** | F5.6a |
| S7 | **Kargocu, toptancının kendi çalışanı değilse?** Belgede kargocu yalnız toptancı üyesi (`seller_courier` rolü); dış kargo `manual_carrier`. Soru yalnız onay için: kargocu her zaman toptancının ekibinde mi? | **A)** Evet; kargocu ekip davetiyle (F2.7) eklenir, rolü Kargocu. Artı: belgeyle aynı. **B)** Başka bir şirketin kargocusu da atanabilsin. Eksi: yeni işletmeler arası ilişki; Faz 2. | **Karar (platform sahibi, 2026-12-24): A** | F5.1a |
| S8 | **e-qaimə dışa aktarma (F5.9) ne zaman?** (F0.1 mali müşavir çıktısı yok; US-053 Should) | **A)** F0.1'i şimdi başlatırsınız (mali müşavirle görüşme, 4 soru: sütunlar, VÖEN kontrol hanesi, ƏDV oranları, yuvarlama); F5.9 en sona; çıktı gelmezse F5.9 F6'ya kayar. **B)** US-053 AC1'deki sütunlarla varsayımla yapılır, F0.1 gelince düzeltilir. Artı: F5 bekletmez. Eksi: ikinci iş çıkabilir. **C)** Faz 2'ye. Eksi: M5 "US-046–US-053" diyor. | **Karar (platform sahibi, 2026-12-24): A** | F5.9 |
| S9 | **Vade hangi günden başlar?** (US-050 AC3 "vade: teslim tarihi + bağlantı vadesi"; teslim tarihi iki türlü okunabilir) | **A)** Kargocunun "Teslim ettim" günü (`deliveries.delivered_at`). Artı: mal o gün elde; otomatik onayın 48 saati vadeyi uzatmaz. **B)** Teslimin kesinleştiği gün (`orders.delivered_at`). Artı: borç doğduğu gün vade başlar. Eksi: geç onaylayan perakendeci 2 gün kazanır. Gün, toptancının saat diliminde. | **Karar (platform sahibi, 2026-12-24): A** | F5.6a / F5.3a |

### 4.2 Mimar varsayımları (itiraz yoksa böyle uygulanır)

| # | Konu | Varsayım | Adım |
| --- | --- | --- | --- |
| V1 | Kargocunun `orders.view (assigned)` kapsamı | Temsilcide `assigned` = bağlantının temsilcisi; kargocuda = `deliveries.courier_membership_id` kendi üyeliği. `orderScope` ikisini VEYA ile birleştirir; tek yardımcı, rol adına değil izin + kapsama bakar. | F5.1a |
| V2 | Atanabilir kargocu | Aynı toptancının aktif üyesi ve `delivery.update_own` iznine sahip (rol adı değil, izin). Depo Sorumlusu (`delivery.assign` warehouse) yalnız kendi deposunun siparişine atar. | F5.1a |
| V3 | Yeniden atama | Teslimat `assigned` iken aynı uçla kargocu değiştirilebilir (eski kargocunun listesinden düşer, audit); `in_transit` sonrası değişmez. | F5.1a |
| V4 | Yola çıkış | Teslimat başına ("Yola çıktım" tek tek); toplu yola çıkış yok. | F5.1a/c |
| V5 | İleri tarihli `deliveredAt` | Sunucu saatinden ileri tarih reddedilir; küçük tolerans ayarla (`SettingsService`, US-017 tablosuna). | F5.2a |
| V6 | Şube konumu boş (F2.5 S2 = A elle enlem/boylam) | Mesafe hesaplanamaz: `distance_m` boş, `location_mismatch` işaretlenmez, toptancı ekranında "şube konumu yok". GPS yoksa SF-06 gibi `true`. | F5.2a |
| V7 | Kanıt görünürlüğü | Teslim ve itiraz fotoğrafı iki tarafa; konum, mesafe ve uyuşmazlık yalnız toptancıya (US-047 AC3 "toptancının teslimat ekranında"). | F5.2a, F5.3a |
| V8 | `auto_confirm_at` | Kayıtlı teslim anı (çevrimdışıysa istemci zamanı) + `delivery.auto_confirm_hours`; openapi `Order.autoConfirmAt` bu alandan (`deliveries`). | F5.2a |
| V9 | Otomatik onay işi | Aralık 15 dk (US-048 AC3), F2.16 kalıbı: aralık, parti boyu ve kilit ömrü ayar (US-017'ye eklenir). Hatırlatma push'u (Should) `auto_confirm_at`'ten 24 saat önce, sipariş başına bir kez. | F5.3a |
| V10 | Kesinleşme anı | `orders.delivered_at` = onay ya da otomatik onay anı; `auto_confirmed` yalnız sistem yolunda `true` (KPI-05). | F5.3a |
| V11 | İtiraz | Yalnız `delivered_pending_confirmation` iken, sipariş başına bir açık itiraz; süre dolduktan sonra `409` (SF-06), düzeltme S6 yoluyla. İtiraz kabulünde miktar yalnız azalır (F4 "toptancı yalnız azaltır" kuralı). | F5.3a, F5.4 |
| V12 | Kapıda tahsilat | Yalnız nakit (`cashCollected`); tutar sipariş toplamından farklı olabilir (eski borç ödemesi); `> 0`. Kart ve havale yalnız muhasebe girişinde. | F5.7a |
| V13 | Bildirim alıcıları | Atama → kargocu; yola çıktı → siparişi gönderen + şube onaylayıcıları (F4.4a `order_decision_recipients` kuralı); "onaylayın" → şube onaylayıcıları (US-047 AC1 "şube adminleri"); itiraz ve teslim edilemedi → toptancının `orders.approve` yetkilileri + atayan; kapsam dahil tek yardımcı (#117 L3). | F5.1a, F5.2a, F5.3a |
| V14 | Temsilci tahsilatı reddi | Gerekçe isteğe bağlı not; red cariye hiçbir şey yazmaz; temsilciye bildirim. | F5.7a |
| V15 | Ekstre | `documents.type = statement`, dönem `period_from/to`; içerik: dönem başı devir, hareketler, dönem sonu bakiye, para birimi başına ayrı bölüm; isteyenin dili; F4.7 içerik özeti kalıbı; "vergi faturası değildir" ibaresi (ADR-0017 m.2) gerekmez ama "bilgi amaçlıdır" notu kartta. | F5.8 |
| V16 | "Faturalandı" | `orders.einvoice_number` dolu = faturalandı (ayrı durum yok); yalnız `delivered` siparişte; değiştirilebilir mi kart netleştirir (audit'e yazılır). | F5.9 |
| V17 | Çevrimdışı kuyruk | Yalnız "Teslim ettim" (SF-06 VARSAYIM); cihazda `expo-file-system` ile saklanır, gönderilince silinir; fotoğraf önce yüklenir (`files` akışı), sonra teslim isteği; aynı `Idempotency-Key`. `expo-image-picker` listede var, sürümü tech-stack tablosuna yazılır. | F5.2b |
| V18 | Toptancı teslimat görünümü | Sipariş detayına (F4.6b) teslimat kartı (kargocu, durum, kanıt, uyuşmazlık); ayrıca `delivery.view` için teslimat listesi (yeni uç, §8). | F5.1b, F5.2a |

Kullanıcı kararı bekleyen eski notlar (değişmedi): az/ru/tr çeviri onayı; F1.8a şablon eşlemesindeki farklar 2–7 (fark 4: Satış Temsilcisine `delivery.view` verilmedi; F5'te temsilci teslimatı yalnız sipariş detayından görür).

## 5. F4'ten taşınan notlar ve kapsam dışı

| Not | Adım |
| --- | --- |
| F4.5 stok bekçisi `ship`'i `approved`'da da kabul ediyor | F5.1a daraltır (R58) |
| #117 L1 alıcı iptal gerekçesi DB bekçisinde zorunlu değil | F5.1a (aynı `orders_guard`'a dokunuyor) |
| #117 L2 bağlantı DEFINER hata kodlarından iptal edilmiş bağlantı sezilebiliyor | F5.1a ya da F6 güvenlik kontrolü (kart seçer) |
| #117 L3 bildirim alıcıları kapsama bakmıyor | V13 (F5.1a, F5.2a, F5.3a) |
| #119 iptal edilen siparişin PDF'inde iptal işareti yok | F5.8 |
| #119 `documents_guard` dosyanın belgeye aitliğini denetlemiyor | F5.8 (R70) |
| #119 `pdfjs-dist` üretim imajına girmemeli | F4.9 temizlik |
| #115 N2 `line_total` onayda değişmiyor | F5.3a/F5.6a borç `orders.total`'dan; F5.4 satır düzeltmesinde aynı tutar yardımcısı (`order-totals.ts`) |
| #113 N2 kat kontrolü güncel `order_multiple`; N3 `reserveTx` depo yoksa düz `Error` | F5.1a (stok servisine dokunuyor) |
| #114 çift yetenekli işletme yalnız satıcı bakışı, id sıralı sayfalama | F5.1b teslimat listesi aynı kalıbı kullanmaz (kart karar) |
| F4.6c push yönlendirmesi yok, mobilde tarih süzgeci yok | F5.1c / F5.2b (kargocu ve teslim bildirimleri) |
| openapi `Order.autoConfirmAt` ↔ `orders`'ta kolon yok | V8 |
| `business_has_history`, `business_purge_rows`, `archive.point_1` | F5.6a (cari ve tahsilat "geçmiş"e girer; silme listesine girmez) |
| CI integration süresi, kararsız testler | F4.9 (ön koşul) |
| F2.16b yükleme artıkları | F5.2a'dan önce önerilir |

Kapsam dışı (F5'te yok): online ödeme ve e-qaimə entegrasyonu (ADR-0017, K9; yalnız `PaymentProvider`/`EInvoiceProvider` arayüzleri belgede); teslim kodu OTP (ADR-0016); platform hakemliği (state-machines §5 VARSAYIM); tam çevrimdışı mod (Faz 3); kargo firması API'si (`DeliveryProvider` yalnız `own_courier` + `manual_carrier`); tahsilatın siparişlere dağıtımı (state-machines §3 VARSAYIM, FIFO yalnız raporda); lot bazlı stok; dashboard ve raporlar (F6.1); temsilcinin müşteri adına siparişi (US-061).

## 6. Ortak kurallar (F5 ekleri)

F1–F4 faz spesifikasyonlarının §6'sı geçerlidir. F5'te eklenenler:

1. **Sipariş ve teslimat durumu aynı işlemde** (`OrderStateMachine` + `DeliveryStateMachine`); her sipariş geçişi `order_status_history` + outbox olayı yazar (`order.shipped`, `order.delivered_pending`, `order.delivered`, `order.disputed`; teslimat olayları kartta adlandırılır).
2. **Cari yalnız `LedgerService.post(entry, tx)` ile ve yalnız eklenir;** bakiye saklanmaz; düzeltme ters kayıtla. Borç yalnız teslim kesinleştiği işlemde (ADR-0016 m.5, `delivery → ledger` yönü, c4-component). `ledger`, `delivery`'yi çağırmaz (döngü yasak; gerekirse olay).
3. **Stok `ship` yalnız sevkte,** siparişin kendi rezervasyonundan; bekçi daraltılır (R58).
4. **Para** `numeric` + `decimal.js`; tutarlar istemciden alınmaz (tahsilat tutarı hariç, o kullanıcı girdisidir ve `> 0`); para birimi her kayıtta.
5. **İki taraflı P tabloları** (`deliveries`, `delivery_attempts`, `delivery_proofs`, `disputes`, `ledger_entries`, `payments`): kolon düzeyinde UPDATE + guard; yalnız eklenen tablolarda UPDATE/DELETE yok; platform yalnız okur (`check-rls` yasak listesi). `courier_cash` T (`seller_id`).
6. **Kişisel veri:** konum, fotoğraf, telefon log/outbox/audit'e girmez; dosyalar `private`.
7. **Idempotens:** `/deliveries/{id}/delivered`, `/orders/{id}/confirm-delivery`, `/payments` `Idempotency-Key` ister (openapi'de var).
8. **Sistem işleri** (otomatik onay, hatırlatma) F2.16/F2.17 kalıbıyla: ayardan aralık, Redis kilidi, koşullu güncelleme, `Clock`.
9. Yeni uçlar `endpoint-access.test.ts`'e; yeni geçmiş/silme tabloları R40 kuralıyla aynı PR'da.

## 7. ADR ve belge uyumu

ADR'lerle çelişen bir F5 adımı bulunmadı. Uyum notları:

| Konu | Durum |
| --- | --- |
| ADR-0016 (uygulama içi onay + 48 saat otomatik onay + 300 m) ↔ US-047, US-048 ↔ SF-06 ↔ ayarlar | Aynı (süre ve mesafe ayardan). |
| ADR-0020 (çift başına yalnız eklenen cari) ↔ US-050 ↔ data-model `ledger_entries` | Aynı; düzeltme yolu için S6, açılış için S5. |
| ADR-0017 (online ödeme ve e-qaimə yok) ↔ F5.7, F5.9 | Aynı; `payments.provider = manual`. |
| ADR-0010 outbox, ADR-0011 BullMQ | Bildirimler, otomatik onay, ekstre ve dışa aktarma işi bu kalıpla. |
| ADR-0023 yerel disk deposu | Fotoğraf, ekstre, .xlsx depo arayüzünden. |
| state-machines §3 `shipped`'den yalnız teslim çıkışı ↔ US-047 AC4 | Boşluk → S2. |
| backlog F5.5 bağımlılığı "F5.1" ↔ US-049 AC2 teslim yolu | Küçük sapma (§2 madde 2); belge PR'ında "F5.1, F5.2". |
| implementation-plan F5.1 "integrations §6 `DeliveryProvider`" ↔ integrations §6 "gelecek adaptör, MVP'de uygulanmaz" | Belge farkı: MVP'de arayüz + iki yerel sağlayıcı (`own_courier`, `manual_carrier`), dış API yok. Kart bu okumayla yazılır; integrations §6'ya bir cümle eklenir. |
| openapi `Order.autoConfirmAt` ↔ `deliveries.auto_confirm_at` | V8. |
| F1.8a fark 4 (temsilci `delivery.view` yok) | Değişmedi; V18 notu. |

## 8. F5 için gereken belge güncellemeleri

1. `implementation-plan.md`: F5 adımlarına "Bölündü" notları; F5.5 bağımlılığı; F2.16b satırı (hâlâ yok).
2. `backlog.md`: F5.5 bağımlılığı "F5.1, F5.2".
3. `openapi.yaml` (sözleşme önce, kırıcı değişiklik yok): `Delivery` şeması ve `/deliveries/mine` yanıtı (adres, telefon, S1 tutarı); toptancı teslimat listesi `GET /deliveries` (`delivery.view`) ve detayı (kanıt, deneme, uyuşmazlık); `/orders/{id}/delivery` hata kodları (`403`, `409`, `422` kargocu uygun değil); manuel kargoda toptancının "Teslim edildi" yolu (US-049 AC2; `/deliveries/{id}/delivered` toptancıya da açık mı, kart); `/delivered` hata kodları (`DELIVERY_PHOTO_REQUIRED` vb.); `Order`'a teslimat ve itiraz özeti; `ledger/entries` yanıt şeması; tahsilat listesi (`GET /payments?status=pending_review`); S5 açılış bakiyesi ve S6 düzeltme uçları; S2 seçilirse iptal ucunun `shipped` durumu.
4. `data-model.md`: F5.1a (`deliveries` RLS, kolon izinleri, guard, DEFINER'lar; bekçi daraltması), F5.2a (`delivery_proofs`, `delivery_attempts`; istemci/sunucu zamanı), F5.3a (`disputes`; otomatik onay yazım yolu), F5.4 (itirazda teslim edilen miktar nerede: `order_items` yeni kolon ya da `order_item_changes` nedeni; `disputes.resolution` satırları), F5.6a (`ledger_entries` RLS, `note`/gerekçe kolonu (tabloda yok, S6 için gerekir), açılış bakiyesi tekilliği), F5.7a (`payments` red gerekçesi, `courier_cash` RLS), F5.9 (`documents.type` listesinde dışa aktarma türü yok; `/exports/einvoice` `DocumentRef` dönüyor).
5. `state-machines.md`: S2 = B ise `shipped → cancelled`; `DeliveryStateMachine` geçiş kimleri.
6. `c4-component.md`: S6 = A ise `ledger.adjust` izni ve şablonlar; V1 kargocu `assigned` kapsamı tanımı.
7. `user-stories.md` US-017: yeni ayarlar (otomatik onay işi aralığı/parti/kilit, hatırlatma saati, saat kayması toleransı).
8. `integrations.md` §6: `DeliveryProvider` MVP okuması (§7).
9. Bu belgenin kopyası `docs/tasks/F5-faz-spesifikasyonu.md` olarak depoya (belge PR'ı, Müfettiş gerekmez), S1–S9 kararları işlendikten sonra.
