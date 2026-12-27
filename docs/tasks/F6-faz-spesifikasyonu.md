# F6 — Dashboard ve yayın hazırlığı: faz spesifikasyonu

| Alan | Değer |
| --- | --- |
| Hazırlayan | Mimar |
| Tarih | 2026-12-27 |
| Kararlar | S1 = A, S2 = A, S3 = A, S4 = A, S5 = A, S6 = A, S7 = A, S8 = A, S9 = A (platform sahibi, 2026-12-27) |
| Dayanak | `docs/07-ai-development/implementation-plan.md` F6 (F6.1–F6.13) · `docs/05-planning/backlog.md` F6 tablosu · `docs/05-planning/roadmap.md` M6 · US-016 AC4, US-018, US-055–US-058, US-061 · NFR-01–21, NFR-36, NFR-40–53, NFR-70, NFR-98 · ADR-0009, ADR-0012, ADR-0020, ADR-0021 · state-machines §8 · F5 kapanış raporu (`f5-plan/F5-kapanis-raporu.md`) |
| Milestone | **M6 — Yayın hazır (Y1 çıkışı)** |
| Önceki faz | F5 bitti, F5.9 ertelendi (PR #122–#136, son migration `0062`). |

M6 çıkış ölçütü (roadmap.md): tüm Must story'ler bitti; yük testi NFR hedeflerini karşılıyor; güvenlik kontrol listesi tamam; geri yükleme provası yapıldı; production ve alarmlar hazır; gerçek SMS sağlayıcısı entegre; mobil TestFlight / Play iç testte. Kapsanan story'ler: US-016 AC4 (birleştirme), US-055, US-056, US-057 AC2 (ekran), US-058 AC2 (çeviri ekranı, aşağıda) + Could: US-018, US-061.

F6, önceki fazlardan farklı: adımların **yarısı kod değil**, platform sahibinin dış hesaplarla yapacağı işlere bağlı (bulut, SMS sağlayıcısı, uygulama mağazaları). Bu yüzden iki paralel hat öneriyorum: **kod hattı** (Usta'lar, sırayla) ve **yayın hattı** (önce platform sahibinin hesap işleri, sonra Usta).

Bu belge kod içermez. Her adımın görev kartı (`docs/tasks/<ID>.md`) adıma gelince yazılır.

Terimler (ilk kullanım): **dashboard** = role göre özet kartların olduğu ana ekran; **audit log** = kimin neyi ne zaman değiştirdiğinin silinemeyen kaydı; **salt-okunur mod** = aboneliği bitmiş toptancının yeni iş başlatamadığı durum; **staging** = production'ın küçük kopyası, gerçek müşteri verisi olmayan deneme sunucusu; **yük testi** = sisteme çok sayıda sahte kullanıcıyla aynı anda yüklenip hızını ölçmek (k6 aracıyla); **geri yükleme provası** = yedekten veritabanını gerçekten geri yükleyip süresini ölçmek; **TestFlight / Play iç test** = uygulamayı mağazada yayınlamadan seçili kişilere dağıtma yolları.

## 0. Başlamadan önce: ön koşullar

| Konu | Durum | Ne yapılacak |
| --- | --- | --- |
| F5 belge borçları (F5.8/F5.9 durum satırı, `ai-context.md` 15.233 B, kırık `product-report.md` bağlantısı) | Açık | **F6.0** belge PR'ı (Sonnet, Müfettiş yok); bu belgenin kopyası S kararlarından sonra `docs/tasks/F6-faz-spesifikasyonu.md`. |
| **F0.4 bulut hesapları ve staging** | **Yapılmadı** (`infra/` altında yalnız dev compose; `docs/reports/cost-baseline.md` yok) | Platform sahibi işi; F6.7, F6.9, F6.10, F6.11 ve M5'in staging kısmı buna bağlı (S1). |
| SMS sağlayıcısı | Seçilmedi (integrations.md §2 AÇIK SORU) | F6.5'in ön koşulu (S7). |
| Apple Developer ve Google Play Console hesapları | Bilinmiyor | F6.11'in ön koşulu (S8). Apple onayı günler sürebilir. |
| F0.1 mali müşavir görüşmesi | Yapılmadı | Yalnız ertelenen F5.9'u etkiler; F6'yı engellemez. |
| Onay bekleyen çeviriler (F2–F5) | Bekliyor | F6.6'da tek seferde (S6). |
| CI | integration 3 parça, en yavaşı 8 dk 43 sn / 15 dk | Engel değil; F6.1a'da parça dengesi kontrol edilir. |

## 1. Adımlar

"Tahmin" ve "Bağımlılık" backlog.md'den aynen alınmıştır. "Bölme" Mimar önerisidir (H7, ~2.000 satır).

| ID | Ne yapar (bir cümle) | Tahmin | Bağımlılık | Müfettiş | Bölme önerisi |
| --- | --- | --- | --- | --- | --- |
| F6.0 | F5 belge borçları + bu spesifikasyonun depoya kopyası | — | — | Yok (yalnız belge) | — |
| F6.1 | Rol bazlı dashboard kartları (API + web + mobil) | L | F5.7 | **Zorunlu** (F6.1a/b: işletmeler arası toplama, platform bağlamı, performans) | **F6.1a** reporting API + toptancı kartları · **F6.1b** platform admin kartları · **F6.1c** web dashboard · **F6.1d** mobil dashboard (kargocu, depo, temsilci, perakendeci) |
| F6.2 | Audit log ekranı (işletme admini kendi işletmesi, platform tümü) | S | F1.9 | **Zorunlu** (audit S sınıfı tablo, okuma DEFINER ile; kiracı izolasyonu) | — (API + web tek PR) |
| F6.3 | Plan yönetimi, abonelik/ödeme işareti, istisna, gece durum işi, salt-okunur mod | M | F1.4, F4.4 | **Zorunlu** (F6.3a: platform yetkisi, gece işi, salt-okunurun teslimat/cariyi kilitlememesi) | **F6.3a** API + gece işi · **F6.3b** admin ekranları + toptancı "salt-okunur" şeridi |
| F6.4 | Mükerrer perakendecileri birleştirme (tek işlem) | M | F5.6 | **Zorunlu** (iki kiracının verisi, cari, geri alınamaz) | Plan büyürse **F6.4a** API · **F6.4b** admin ekranı |
| F6.5 | Gerçek SMS sağlayıcısı adaptörü + devre kesici + alarm | S | F1.5; S7 | **Zorunlu** (gizli anahtar, OTP, production koruması) | — |
| F6.6 | Çevirilerin tamamlanması; CI eksik anahtar kontrolü; admin çeviri ekranı (US-058 AC2) | S | F6.1 | Önerilir (yalnız F6.6a) | **F6.6a** CI kontrolü + çeviri ekranı · **F6.6b** onaylı çeviri içeriği (yalnız seed) |
| F6.7 | Production ortamı, dağıtım, gözlem ve alarmlar | M | F0.4 | **Zorunlu** (CI/CD, gizli bilgiler, production yapılandırması) | **F6.7a** infra dosyaları + staging/prod dağıtım hattı · **F6.7b** metrikler, Sentry, uptime, alarmlar, log arşivi |
| F6.8 | Güvenlik gözden geçirmesi (TM-01–TM-32, ASVS L1) + düzeltmeler | M | F6.1 | Rapor: yok; **düzeltme PR'ları Zorunlu** | **F6.8** rapor (belge) · **F6.8a…** bulgu düzeltmeleri (F5 notları dahil) |
| F6.9 | Staging yük testi (k6) ve rapor | M | F6.7 | Yok (test betiği + rapor); `seed-demo.ts` Önerilir | — |
| F6.10 | Yedekten geri yükleme provası (RTO ≤ 4 saat) | S | F6.7 | Yok (rapor) | — |
| F6.11 | Mobil TestFlight + Play iç test dağıtımı | S | F6.8; S8 | Önerilir (CI iş akışı, imzalama anahtarları) | — |
| F6.12 | (Could) Loglu kullanıcı taklidi | S | F6.2 | Zorunlu (dahil edilirse) | S9 |
| F6.13 | (Could) Temsilcinin müşteri adına sipariş girmesi | M | F4.3 | Zorunlu (dahil edilirse) | S9 |
| F5.9 | (Ertelenen) e-qaimə dışa aktarma | S | F5.6, **F0.1** | Önerilir | F0.1 çıktısı gelince herhangi bir boşluğa |

**Kullanıcı onay cümlesi gereken kartlar** (para / başka işletme verisi; Usta kod yazmadan önce "<ID> planını onaylıyorum" ister): **F6.1b** (tüm işletmelerin toplu verisi), **F6.3a** (abonelik ödeme işareti, salt-okunur), **F6.4** (iki işletmenin verisi, cari, geri alınamaz), **F6.5** (production SMS), **F6.7a** (production dağıtımı). Diğerlerinde plan incelemesi Mimar'da; ekran kartlarında (F6.1c/d, F6.3b, F6.6b) plan incelemesi yok.

Model (H10): F6.1a, F6.1b, F6.2, F6.3a, F6.4, F6.5, F6.7a/b, F6.8 ve düzeltmeleri **Opus**; F6.0, F6.1c, F6.1d, F6.3b, F6.6a/b, F6.9, F6.10, F6.11 **Sonnet**.

Toplam: 13 adım (+F6.0), Could'lar hariç bölmelerle yaklaşık **18–20 PR** ve 3 rapor.

## 2. Önerilen sıra

**Kod hattı** (aynı anda tek Usta):

1. **F6.0** belge PR'ı.
2. **F6.2** audit ekranı — küçük, bağımsız; F6.4 birleştirmesi ve F6.3 ödeme işareti audit'e yazacağı için ekran önce gelsin.
3. **F6.3a → F6.3b** abonelik — pilotta toptancı açarken plan/abonelik ekranı gerekiyor.
4. **F6.4** birleştirme.
5. **F6.1a → F6.1b → F6.1c → F6.1d** dashboard — en büyük iş; diğer modüller durulduktan sonra (kartlar tüm modülleri okur).
6. **F6.6a → F6.6b** çeviri — tüm yeni ekran metinleri yazıldıktan sonra (yoksa iki kez yapılır).
7. **F6.8** güvenlik raporu → **F6.8a…** düzeltmeler (F5 notları dahil; Next.js sürüm yükseltmesi burada).
8. **F2.16b** yükleme artıkları temizliği (kartı yok; F6.7b'den önce önerilir, S, Sonnet).

**Yayın hattı** (platform sahibi işi şimdi başlar, Usta işi kod hattının boşluklarına girer):

- a. **F0.4** (platform sahibi; Mimar adım adım rehber yazar) → **F6.7a** → **F6.7b** → **F6.9** yük testi + **F6.10** geri yükleme provası.
- b. **SMS sağlayıcı seçimi** (S7) → **F6.5** (F6.7a'dan sonra; production gizli bilgisi SSM'de olacağı için).
- c. **Mağaza hesapları** (S8) → **F6.11** (F6.8'den sonra).

Aynı anda tek Usta kuralı korunur: yayın hattındaki Usta kartı, kod hattında bir PR birleşip sıradaki başlamadan önce araya girer.

Kapanış: M6 kontrolü (tüm Must story'lerin kapsam tablosu) F6 kapanış raporunda.

## 3. Riskli noktalar

1. **F0.4 en uzun yol.** AWS hesabı, Budgets, Lightsail sunucusu + veritabanı, Cloudflare alan adı, R2, SSM. Platform sahibi yazılımcı değil; her konsol adımı ekran adıyla yazılmalı. Maliyet sınırı ≤ 100 USD/ay (NFR-90). Gecikirse F6.7–F6.11 ve M5'in staging kısmı bekler.
2. **Dashboard performansı (NFR-15, p95 < 1,5 sn).** Kartlar sipariş, cari, teslimat, bağlantı tablolarını toplar. Yanlış sorgu tüm DB'yi yavaşlatır. Önlem: kart başına tek sorgu, gerekiyorsa aynı migration'da dizin; büyük veri ölçümü F6.9'da (`seed-demo.ts` tasarım tavanı). Önbellek yalnız ölçüm gerektirirse (V2).
3. **Platform kartları kiracılar arası veri okur** (F6.1b). `withPlatformTx` ile ve yalnız sayı/tutar toplamı; işletme listesi kartlarında kişisel veri maskesi (F1.9). İzolasyon testi: toptancı kullanıcısı platform kartını alamaz.
4. **Audit okuma** (F6.2). `audit_logs` S sınıfı; uygulama rolü doğrudan okuyamaz → okuma DEFINER fonksiyonuyla ve işletme süzgeci fonksiyonun içinde. Eski/yeni değerde kişisel veri olabilir → ekranda F1.9 maskesi.
5. **Salt-okunur mod yanlış kilitlerse para akışı durur** (F6.3a). AC4 teslimat ve cari işlemlerinin devam etmesini istiyor; gece işi zaman dilimi ve tekrar çalışmada çift geçiş yapmamalı. `SubscriptionStateMachine` ile, state-machines §8'deki geçişler dışında geçiş yok.
6. **Birleştirme geri alınamaz** (F6.4). İki işletmenin bağlantıları, siparişleri, cari kayıtları, kullanıcıları, favorileri, sepetleri tek işlemde taşınır. **Cari `ledger_entries` yalnız eklenen tablo** (ADR-0020, AGENTS "Yapma"): satırları "taşımak" kurala aykırı → S3. Aynı toptancıyla iki aktif bağlantı varsa ret + liste (plan Kabul). Meilisearch ve önbellekler birleştirmeden sonra yenilenir.
7. **Production yapılandırması** (F6.5, F6.7). `SMS_PROVIDER=mock`, `PUSH_PROVIDER=mock`, `STORAGE_PROVIDER=local` ile production süreci başlamamalı (mevcut korumalar var, dağıtımda testlenecek); `/api/v1/dev/*` production'da 404. Gizli bilgiler yalnız SSM'de; depoya, loga, sohbete girmez (AGENTS kural 11). Platform sahibine anahtarı sohbete yapıştırmaması ayrıca hatırlatılır.
8. **Çeviri hacmi** (F6.6). Binlerce anahtar × 3 dil. CI eksik anahtar kontrolü hemen "hata" moduna alınırsa tüm açık PR'lar kırmızı olur → önce rapor modu, F6.6b birleşince hata modu.
9. **Güvenlik bulguları kapsamı büyütebilir** (F6.8). Kritik/yüksek bulgu M6'yı durdurur. Bulgular ayrı küçük PR'lar (F6.8a, F6.8b…); her biri Müfettiş Zorunlu.
10. **`ai-context.md` sınırda** (15.233 / 15.360 B). F6.0'da ≤ 12 KB'a indirilmezse ilk F6 kartı sınırı aşar.

## 4. Açık sorular

### 4.1 Platform sahibinin kararı gerekenler

| # | Soru | Seçenekler | Öneri |
| --- | --- | --- | --- |
| **S1** | F0.4 (bulut hesapları, staging) ne zaman? | **A)** Şimdi başlat; Mimar ekran ekran rehber yazar, kod hattı paralel sürer. **B)** Önce bütün kod adımları, F0.4 en son (F6 sonu 2–3 hafta uzar, staging hataları geç çıkar). | **A** |
| **S2** | Dashboard'da hangi kartlar olsun? productreport.md "Dashboardlar" listesindeki bazı kartların verisi yok (satış hedefi, kampanya, iade talebi, satış haritası, SMS bakiyesi, destek talebi, şikayet, fatura/mutabakat). | **A)** Yalnız bugünkü veriden hesaplanabilen kartlar (liste §4.3); verisi olmayanlar Faz 2 backlog'a. **B)** Hepsi; eksik veriler için yeni özellikler (F6 çok büyür, kapsam koruma kuralı 1'e aykırı). | **A** |
| **S3** | Birleştirmede cari kayıtlar nasıl taşınsın? | **A)** Eski satırlar yerinde kalır; kaynak çiftin bakiyesi "devir çıkışı", hedef çiftte aynı tutar "devir girişi" olarak **yeni kayıtla** yazılır (yeni tür `merge_transfer`); geçmiş ekstrede görünür. **B)** Eski satırların perakendeci kimliği güncellenir (ADR-0020 ve AGENTS kuralına aykırı; yeni ADR gerekir). | **A** |
| **S4** | Salt-okunur modda ne kapanır? | **A)** Yalnız US-055 AC4'teki iki işlem (yeni bağlantı isteği, yeni sipariş onayı; ikisi bugün kodda var) + ekranda uyarı şeridi. **B)** Teslimat, cari ve okuma dışındaki tüm yazmalar (katalog, fiyat, davet de kapanır; belgede yok, daha sert). | **A** |
| **S5** | Sipariş durum değişiklikleri audit ekranında görünsün mü? US-057 AC1 "sipariş durumu audit loga" diyor; bugün bunlar `order_status_history`'de (yalnız eklenen), `audit_logs`'ta değil. | **A)** `order_status_history` sipariş için audit kaydı sayılır; audit ekranında sipariş satırı yok, sipariş detayındaki geçmiş yeterli (çift kayıt yok). **B)** Her durum geçişi ayrıca `audit_logs`'a da yazılır (her sipariş geçişinde ek yazım; tek ekranda her şey). | **A** |
| **S6** | Çeviriler kim onaylasın? | **A)** Mimar (AI) eksik/taslak anahtarları dil başına tabloya döker; siz az'ı, ru ve tr'yi bildiğiniz birine kontrol ettirirsiniz; onaylı tablo F6.6b'de seed'e girer. **B)** Profesyonel çevirmen (maliyet + süre). | **A** |
| **S7** | Gerçek SMS sağlayıcısı nasıl seçilsin? | **A)** Mimar 2–3 adayı (Azerbaycan operatörlerine teslim, fiyat, alfanümerik gönderici adı kaydı, teslim raporu) web'den araştırıp karşılaştırma tablosu çıkarır; siz seçer ve hesabı açarsınız. **B)** Siz doğrudan bildiğiniz bir sağlayıcıyı seçersiniz. | **A** |
| **S8** | Mobil mağaza hesapları? Apple Developer Program yıllık ücretli (yaklaşık 99 USD), Google Play Console bir kerelik (yaklaşık 25 USD); güncel ücreti kayıt sayfasında kontrol edin. | **A)** İkisini de şimdi açın (Apple işletme hesabı için D-U-N-S numarası günler sürebilir). **B)** Önce yalnız Android (Play iç test); iOS pilot sonrası (M6 ölçütü "TestFlight"ı kısmen karşılar). | **A** (bütçe sorunsa B) |
| **S9** | Could story'leri Y1'e girsin mi? (F6.12 kullanıcı taklidi, F6.13 temsilcinin müşteri adına sipariş girmesi; US-061'de ayrıca açık soru var) | **A)** İkisi de pilot sonrasına (Faz 2). **B)** F6.12 girsin (pilotta destek kolaylığı), F6.13 ertelensin. **C)** İkisi de girsin. | **A** |

### 4.2 Mimar varsayımları (itiraz yoksa böyle uygulanır)

- **V1** Dashboard yeni tablo açmaz; kartlar mevcut tablolardan okunur. Kart tanımları kodda tek kayıt defterinde (rol/izin → kart listesi); kart görünürlüğü işletme tipine değil **izne** bakar (AGENTS kural 2).
- **V2** Önce doğrudan sorgu + gerekli dizin; F6.9 ölçümü p95 > 1,5 sn gösterirse kısa süreli Redis önbelleği (süre `SettingsService`'te) ayrı PR.
- **V3** Tarih aralığı işletmenin saat diliminde (US-056 AC3); `custom` en çok 366 gün (ayar). Para birimi başına ayrı toplam (karışık para birimi toplanmaz).
- **V4** Çift yetenekli işletme dashboard'da da F5'teki gibi satıcı bakışıyla açılır; ayrım F7 geri bildirimine.
- **V5** Abonelik durum işi saatlik çalışır, işletmenin yerel tarihine bakar, idempotenttir; tolerans 7 gün **ayar** (`subscription.grace_days`), sabit değil. Bitişe N gün kala ve `grace`/`read_only` geçişinde toptancı adminlerine bildirim; N ayar (varsayılan 7).
- **V6** "Ödendi" işareti abonelik bitişini bir dönem uzatır (mevcut `subscription-period.ts`), not ve tutar audit'e yazılır; online ödeme yok (ADR-0017).
- **V7** Birleştirmede siparişler, bağlantılar, şubeler, favoriler, sepetler hedefe taşınır (bu tablolar yalnız-ekleme değil); `order_status_history`, `stock_movements`, `audit_logs` dokunulmaz. Kaynak işletme F2.18 arşiv yoluyla arşivlenir. Kaynak kullanıcıları hedefte üye olur (aynı kişi iki tarafta varsa tek üyelik, yüksek rol korunur).
- **V8** Audit ekranı süzgeçleri: işlem türü, tarih aralığı, kullanıcı; imleçli sayfalama; eski/yeni değer F1.9 maskesiyle. Platform ekranında işletme süzgeci.
- **V9** F5 kapanışındaki güvenlik notları (EXIF, ham konum, #131 L1, #134 L1/L2, #117 L2) F6.8 raporunun "bulgu" listesine girer; ayrı temizlik kartı yok.
- **V10** CI eksik anahtar kontrolü (F6.6a) ilk birleşmede uyarı modunda, F6.6b'de hata modunda.
- **V11** F5.9 beklemede: F0.1 çıktısı gelince Mimar kartı yazar; kod hattında sıradaki PR'dan önce girer.

### 4.3 S2 = A ise MVP kart listesi (öneri)

| Rol (izin) | Kartlar |
| --- | --- |
| Platform admini | Aktif toptancı / perakendeci; bu ay kayıt olan perakendeci; bağlantısız perakendeciler (aşamalara göre); bağlantı istekleri (gönderilen, kabul/red oranı, engelleme; toptancı bazında); sipariş adedi ve tutarı (para birimine göre), en aktif 10 toptancı; aboneliği bitmek üzere / `grace` / `read_only` toptancılar; kotasına yaklaşanlar; VÖEN doğrulama kuyruğu |
| Toptancı yönetim | Ciro, sipariş adedi, ortalama sepet (önceki dönemle); onay bekleyen sipariş, yanıt bekleyen giden istek, açık itiraz; aktif bağlantı ve dönem değişimi; toplam / vadesi geçmiş alacak; en çok satan 10 ürün, en çok alan 10 perakendeci |
| Toptancı satış (temsilci) | Kendi müşterilerinde ciro; bağlantı hunisi (istek → kabul → ilk sipariş); bölgede istek gönderilmemiş perakendeciler; bekleme süresi dolan eski müşteriler; X gündür sipariş vermeyen müşteriler (X ayar) |
| Lojistik / depo | Hazırlanacak siparişler (kalem adedi); bugün çıkacak sevkiyat; yoldaki ve geciken teslimatlar; kargocu bazında teslim sayısı/başarı; kritik ve biten stok; teslim edilemeyen siparişler ve nedenleri |
| Muhasebe | Toplam alacak + yaşlandırma (0–30/31–60/61–90/90+); bağlantısı bitmiş ama borcu açık müşteriler; dönem tahsilatı (yönteme göre); kredi limitini aşanlar; onay bekleyen tahsilat; kargocuda bekleyen nakit |
| Kargocu (mobil) | Bugünkü teslimatlar; teslim edilen / edilemeyen; üzerimdeki nakit |
| Perakendeci | Onay bekleyen sepet/teslim; açık siparişler; toptancı başına borç ve vadesi geçen |

Çıkarılanlar (Faz 2 backlog): satış hedefi, kampanya performansı, iade talebi, satış haritası, sepette bırakılan siparişler, SMS bakiyesi, destek talebi, şikayet, kesilecek fatura / mutabakat.

## 5. F5'ten taşınan notlar ve kapsam dışı

- F5 kapanış raporu §3-B: F6.8 (güvenlik notları), F6.2 (`carrierDelivered` audit, sipariş durumu → S5), F6.1 (çift yetenek, sunucu toplamları, bildirim yönlendirmesi), F6.9 (büyük ekstre), F6.6 (çeviriler).
- Kapsam dışı: online ödeme ve e-qaimə entegrasyonu (ADR-0017); F5.9 (beklemede); Faz 2 kartları (S2 = A ise çıkarılan kartlar); Could'lar (S9 = A ise).
- F7'ye kalan: pilot veri aktarımı, eğitim, Expo Go/elle mobil denemelerin cihazda tamamı.

## 6. Ortak kurallar (F6 ekleri)

1. Dashboard ve audit uçları **salt okuma**; yazma yan etkisi yok (sayaç bile).
2. Platform bağlamında okunan her uç `@RequirePlatformRole(...)` ve izolasyon testiyle; kiracı ucu `@RequirePermission(...)`.
3. Yeni ayarlar (tolerans günü, uyarı günü, dashboard aralık sınırı, uyuyan müşteri günü) US-017 tablosuna ve `SettingsService`'e.
4. Altyapı kartlarında (F6.7, F6.5, F6.11) gizli bilgi yalnız SSM / GitHub Secrets'ta; PR'da ve sohbette değer yok, yalnız anahtar adı.
5. Rapor çıktıları (`docs/reports/security-review-<tarih>.md`, `load-test-<tarih>.md`, `cost-baseline.md`, `docs/incidents/restore-drill-<tarih>.md`) depoya; kişisel veri içermez.
6. Platform sahibinin elle yapacağı her adım kartta "tıklanacak yer / yazılacak komut" düzeyinde yazılır.

## 7. ADR ve belge uyumu

- **ADR-0020** (yalnız eklenen cari): S3 = A ile uyumlu; B seçilirse yeni ADR gerekir.
- **ADR-0012** (Lightsail + Cloudflare): F0.4 ve F6.7 buna göre; farklı barındırma istenirse önce ADR.
- **ADR-0021** (mock SMS): F6.5 production'da gerçek sağlayıcı; dev/staging mock kalır.
- **ADR-0009** (katmanlı ayar ve haklar): F6.3 istisnaları `entitlement_overrides` üzerinden.
- **ADR-0017** (online ödeme, e-qaimə yok): F6.3 ödeme işareti elle.
- Çelişki bulunmadı. Belge eksikleri §8'de.

## 8. F6 için gereken belge güncellemeleri

1. `implementation-plan.md`: F6 adımlarına "Bölündü" notları; F6.6'ya US-058 AC2 (admin çeviri ekranı; bugün hiçbir adımda yok); F6.0 ve F2.16b konumu; `../product-report.md` bağlantıları → `../productreport.md`.
2. `openapi.yaml`: `DashboardCard` şeması (kart kimliği, değer, para birimi, hedef liste süzgeci — AC2), `/audit-logs` yanıt şeması ve süzgeçler, `PlanInput` + `PUT /admin/plans/{id}`, `/admin/subscriptions/{businessId}` yanıtı ve hata kodları, `/admin/buyers/merge` yanıtı (çakışma listesi, 409), `/admin/translations` PUT.
3. `data-model.md`: S3 = A ise `ledger_entries.type` için `merge_transfer`; abonelik işinin yazım yolu; audit okuma DEFINER'ı.
4. `state-machines.md` §8: gece işinin tetiklediği geçişler ve aktör (`system`).
5. `user-stories.md` US-017: yeni ayarlar (V3, V5, uyuyan müşteri günü); US-061 açık sorusu S9'a göre kapatılır.
6. `integrations.md` §2: seçilen SMS sağlayıcısı (S7 sonrası).
7. Bu belgenin kopyası `docs/tasks/F6-faz-spesifikasyonu.md` (F6.0'da, kararlardan sonra).

Sıradaki adım: Platform sahibi S1–S9'u yanıtlar (önerileri onaylamak için "F6 önerilerini onaylıyorum" yeterli); sonra Mimar F6.0 belge kartını yazar ve F0.4 rehberini hazırlar.
