# Ortamlar ve CI/CD

| Alan | Değer |
| --- | --- |
| Sürüm | 1.0 |
| Tarih | 2026-10-24 |
| İlgili belgeler | [infrastructure.md](../03-architecture/infrastructure.md) · [test-strategy.md](../05-planning/test-strategy.md) · [runbook.md](runbook.md) · [coding-guidelines.md](../07-ai-development/coding-guidelines.md) |

## 1. Ortamlar

| Ortam | Amaç | Altyapı | Veri | SMS | Dağıtım |
| --- | --- | --- | --- | --- | --- |
| `local` | Geliştirme | Geliştirici bilgisayarı; `docker compose -f docker-compose.dev.yml` (PostgreSQL 16, Redis 7, Meilisearch; dosyalar diskte, ADR-0023) | `seed` + `seed-demo` | `mock` | — |
| `test` | CI testleri | GitHub Actions; servis container'ları | Test fabrikaları | `mock` | Her PR |
| `staging` | Uçtan uca, UAT, yük testi | Küçük Lightsail sunucusu; PostgreSQL aynı sunucuda Docker | Demo verisi; **gerçek kişisel veri yok** | `mock` | `main`'e birleştirmede otomatik |
| `production` | Pilot ve canlı | [infrastructure.md](../03-architecture/infrastructure.md) §2 | Gerçek | Gerçek sağlayıcı (Y2'den itibaren) | Etiketle + manuel onay |

**Ortamlar arası kurallar:**

1. Production verisi hiçbir ortama kopyalanmaz.
2. Her ortamın R2 bucket'ı, Meilisearch anahtarı ve JWT imza anahtarı ayrıdır.
3. Uygulama, `APP_ENV` değerine göre başlangıçta yapılandırmayı doğrular; eksik veya geçersiz değişkenle **başlamaz** (bkz. §5).

## 2. Dal stratejisi

| Dal | Kural |
| --- | --- |
| `main` | Korumalı. Yalnızca pull request ile; CI zorunlu; doğrudan push kapalı; force push kapalı. Her zaman dağıtılabilir. |
| `feature/<adım-id>-<kısa-ad>` | Her backlog adımı için bir dal (ör. `feature/F2.12-connection-request`). Ömrü kısa tutulur (≤ 2 gün). |
| `fix/<kısa-ad>` | Hata düzeltmeleri. |
| Etiket `vX.Y.Z` | Production dağıtımı (backend + web). |
| Etiket `mobile-vX.Y.Z` | Mobil derleme ve test dağıtımı. |

Birleştirme yöntemi: **squash merge**. Commit mesajı biçimi: `<tür>(<adım-id>): <açıklama>` (ör. `feat(F2.12): bağlantı isteği uç noktası`). Türler: `feat`, `fix`, `docs`, `test`, `refactor`, `chore`.

## 3. CI hattı (her pull request)

```mermaid
flowchart LR
    A["PR açıldı / güncellendi"] --> B["Kurulum<br/>pnpm install --frozen-lockfile"]
    B --> C["Statik kontroller<br/>lint · tip · bağımlılık sınırları ·<br/>gizli bilgi taraması"]
    B --> D["Birim testleri"]
    B --> E["Entegrasyon + izolasyon testleri<br/>PostgreSQL + Redis servisleri"]
    B --> F["Sözleşme kontrolü<br/>üretilen OpenAPI = openapi.yaml"]
    B --> G["Bağımlılık güvenlik taraması"]
    C --> H{"Hepsi yeşil mi?<br/>Kapsam eşikleri sağlandı mı?"}
    D --> H
    E --> H
    F --> H
    G --> H
    H -->|evet| I["Birleştirmeye izin"]
    H -->|hayır| J["Birleştirme engellenir"]
```

| İş | İçerik | Başarısızlık koşulu |
| --- | --- | --- |
| `lint` | ESLint (bağımlılık sınırı kuralları dahil), Prettier kontrolü | Herhangi bir hata |
| `typecheck` | `tsc --noEmit` tüm paketlerde | Herhangi bir hata |
| `secrets` | Gizli bilgi taraması (gitleaks) | Herhangi bir bulgu |
| `unit` | Vitest birim testleri | Başarısız test |
| `integration (1/3)`–`(3/3)` + `integration` | F4.9: Vitest + Supertest testleri 3 parçada paralel (`--shard=i/3`, kapsam blob raporu; `vitest.coverage.shard.config.mts`); her parça kendi PostgreSQL 16, Redis 7 ve Meilisearch servis container'larıyla sıra: `db:bootstrap` → `db:migrate` (sıfırdan) → `check-rls` → `test:coverage:backend:shard` (api birim + entegrasyon/izolasyon testleri; F1.5a). `integration` işi parçaların blob raporlarını birleştirir (`test:coverage:backend:merge`, `vitest --merge-reports --coverage`) ve kapsam eşiklerini (`vitest.coverage.config.mts`) birleşik raporda uygular; kontrol adı `integration` (parça kırmızıysa bu iş de kırmızı). Rol şifreleri her çalıştırmada rastgele üretilir ve loglarda maskelenir | Başarısız test (herhangi bir parçada); birleşik kapsam eşiği (NFR-80/81) altı; `check-rls` hatası (RLS sınıfı yorumu eksik tablo, RLS'siz kiracı tablosu) |
| `e2e` | Playwright web uçtan uca (E2E-01, F1.13b); PostgreSQL 16 ve Redis 7 servis container'ları; `db:bootstrap` → `db:migrate` → `db:seed`, api (mock SMS, yerel dosya deposu) ve web üretim derlemesi Playwright `webServer` ile açılır. Rol şifreleri ve anahtarlar her çalıştırmada rastgele ve maskeli | Başarısız test |
| `contract` | API'den OpenAPI üret → `docs/03-architecture/api/openapi.yaml` ile karşılaştır; kırıcı değişiklik denetimi | Fark var veya `/api/v1`'de kırıcı değişiklik |
| `deps-audit` | `pnpm audit --audit-level=high` | Yüksek / kritik açık |
| `build` | Tüm uygulamaların derlenmesi | Derleme hatası |

**Bağımlılık taraması istisnaları.** Yüksek/kritik bir açık için istisna yalnızca şu üç koşul birlikte sağlanırsa verilir: düzeltilmiş sürüm yok veya düzeltme kırıcı; açık yalnızca geliştirme aracında çalışıyor (production paketine veya sunucuya girmiyor); platform sahibi onayladı. İstisna kök `package.json` → `pnpm.auditConfig.ignoreGhsas` içine GHSA kimliğiyle yazılır ve aşağıdaki tabloya eklenir. Her istisna, gözden geçirme tarihinde veya ilgili paket yükseltildiğinde yeniden değerlendirilir.

| GHSA | Paket (yol) | Neden | Onay | Gözden geçirme |
| --- | --- | --- | --- | --- |
| GHSA-86w9-cpqp-85rv | node-forge 1.4.0 (`expo` → `@expo/cli`) | Düzeltilmiş sürüm yok; yalnızca geliştirici bilgisayarındaki Expo CLI | Platform sahibi, 2026-10-24 (F0.3b) | Expo SDK yükseltmesinde veya 2027-01-31 |
| GHSA-mrhx-c7xc-m3w5 | zod 3.25.76 (`expo` → `@expo/cli`) | Düzeltme yalnızca zod 4'te; @expo/cli zod 3 istiyor; yalnızca Expo CLI | Platform sahibi, 2026-10-24 (F0.3b) | Expo SDK yükseltmesinde veya 2027-01-31 |

Hedef süre: < 10 dakika (NFR-83). Bağımlılık önbelleği kullanılır.

## 4. CD hattı

```mermaid
flowchart TB
    M["main'e birleştirme"] --> IMG["Docker imajları build<br/>api · worker · web<br/>etiket: git SHA"]
    IMG --> PUSH["GHCR'ye push"]
    PUSH --> STG["Staging'e dağıt<br/>(otomatik)"]
    STG --> MIG1["Migration'lar (migrator rolü)"]
    MIG1 --> UP1["compose pull + up"]
    UP1 --> SMK1["Duman testi<br/>/api/health + E2E (web)"]
    TAG["vX.Y.Z etiketi"] --> APP{"GitHub Environment<br/>production onayı (manuel)"}
    APP --> MIG2["Production migration"]
    MIG2 --> UP2["compose pull + up<br/>(api, worker, web)"]
    UP2 --> SMK2["Duman testi /api/health"]
    SMK2 -->|başarısız| RB["Otomatik geri dönüş:<br/>önceki SHA'ya compose up (RB-03)"]
```

**Kurallar:**

1. Production'a yalnızca staging'de duman testinden geçmiş bir SHA dağıtılır.
2. Migration'lar **geriye uyumlu** yazılır (genişlet → taşı → daralt). Kolon silme veya ad değiştirme iki ayrı sürümde yapılır. Böylece yeni migration eski kodla da çalışır ve geri dönüş güvenlidir.
3. Dağıtım SSH ile sunucuda yalnızca `/opt/app/deploy.sh <sha>` betiğini çalıştırır (SSH anahtarı bu komutla sınırlı).
4. Önerilen production dağıtım saati: Asia/Baku 20:00 sonrası ([test-strategy.md](../05-planning/test-strategy.md) §7).
5. `api` yeniden başlarken birkaç saniyelik kesinti olur; Caddy, `api` sağlıklı olana kadar 503 yerine bekletme (retry) yapar. 📌 VARSAYIM: Bu kısa kesinti iş saatleri dışı dağıtımla kabul edilebilir; kesintisiz dağıtım ihtiyacı doğarsa ikinci `api` kopyası eklenir ([infrastructure.md](../03-architecture/infrastructure.md) §6).

### 4.1 Mobil

| Adım | Araç | Tetikleyici |
| --- | --- | --- |
| Derleme | EAS Build (iOS, Android) | `mobile-vX.Y.Z` etiketi |
| Test dağıtımı | EAS Submit → TestFlight, Google Play iç test | Derleme başarılı |
| OTA güncelleme (yalnızca JS değişikliği) | Expo Updates, `production` kanalı | Manuel komut, staging kanalında denendikten sonra |
| Minimum sürüm | `settings`: `mobile.min_version.ios`, `mobile.min_version.android` | Yerel modül veya API kırıcı değişikliğinde artırılır |

## 5. Gizli bilgi ve yapılandırma yönetimi

| Ortam | Kaynak |
| --- | --- |
| `local` | `.env` (git'te yok); `.env.example` depoda, değerler sahte |
| `test` (CI) | GitHub Actions secrets; testler yalnızca mock adaptörler kullanır |
| `staging`, `production` | AWS SSM Parameter Store (`/b2b/<env>/<ANAHTAR>`, SecureString). Sunucudaki `deploy.sh` açılışta okur ve container'lara ortam değişkeni olarak verir. |

**Ortam değişkenleri** (tam liste ve tipler `packages/shared/src/env.ts` Zod şemasında; uygulama açılışta doğrular):

| Değişken | Örnek / not |
| --- | --- |
| `APP_ENV` | `local` / `test` / `staging` / `production` |
| `PORT` | API dinleme portu; varsayılan `3000` |
| `LOG_LEVEL` | `fatal` / `error` / `warn` / `info` / `debug` / `trace` / `silent`; varsayılan `info` |
| `DATABASE_URL` | `app_user` rolüyle; TLS zorunlu (local hariç) |
| `DATABASE_MIGRATOR_URL` | Yalnızca migration adımında |
| `DB_POOL_MAX` | API/worker bağlantı havuzu üst sınırı; varsayılan `10` |
| `TEST_DATABASE_ADMIN_URL` | Yalnızca CI testleri; süper kullanıcı, test veritabanını hazırlar |
| `REDIS_URL` | `redis://` veya `rediss://`; api ve worker için zorunlu (F1.2a) |
| `MEILI_URL`, `MEILI_MASTER_KEY` | API (dizin araması, F2.11b), worker ve `search:reindex` (F2.11a). `local`/`test`'te isteğe bağlı (adres varsayılanı `http://127.0.0.1:7700`); `staging`/`production`'da ikisi zorunlu, production'da adres `https://`. Yoksa api ve worker açılmaz. Production'da arama için yalnız `search` yetkili ayrı anahtar ileride (Müfettiş 15 L4, operasyon) |
| `JWT_SIGNING_KEY`, `JWT_KEY_ID` | Ortam başına ayrı; HS256 imza anahtarı en az 32 karakter, `JWT_KEY_ID` 1–64 karakter (`A-Z a-z 0-9 . _ -`). Yoksa veya kısaysa api açılmaz (F1.5b) |
| `JWT_PREVIOUS_SIGNING_KEY`, `JWT_PREVIOUS_KEY_ID` | İsteğe bağlı, ikisi birlikte. Döndürmede eski anahtar: yalnızca doğrulamada kullanılır, yeni anahtar imzalar (F1.5b) |
| `TOTP_ENCRYPTION_KEY` | 32 bayt, base64 (TOTP sırrı AES-256-GCM anahtarı). Yoksa veya çözülünce 32 bayt değilse api açılmaz (F1.6) |
| `SUPER_ADMIN_PHONE` | İsteğe bağlı, E.164. `pnpm db:seed` bu numarayla ilk süper admini (`platform_staff.role = super_admin`) açar; yoksa seed bu adımı atlar (F1.6) |
| `STORAGE_PROVIDER` | api ve worker (F3.4a görsel küçültme): `r2` (staging, production) / `local` (yerel, CI). `APP_ENV=production` + `local` → api ve worker açılmaz (ADR-0023, F1.10) |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_PUBLIC`, `R2_BUCKET_PRIVATE`, `FILES_PUBLIC_BASE_URL` | `STORAGE_PROVIDER=r2` iken zorunlu; biri eksikse api ve worker açılmaz. `FILES_PUBLIC_BASE_URL` public bucket'ın CDN adresi (F1.10) |
| `STORAGE_LOCAL_DIR`, `STORAGE_LOCAL_BASE_URL` | Yalnızca `local`: depo klasörü (varsayılan `.local-storage`; api ve worker aynı klasörü görmeli) ve imzalı bağlantıların API adresi (varsayılan `http://localhost:<PORT>`; telefondan denerken bilgisayarın ağ adresi) (F1.10) |
| `WEB_BASE_URL` | Web uygulamasının adresi (sonunda `/` yok); SMS'teki toptancı aktivasyon bağlantısı `WEB_BASE_URL/<dil>/activate?token=…`. Varsayılan `http://localhost:3000`; production'da `https://` zorunlu (F2.1a) |
| `SMS_PROVIDER` | `mock` (production'da yasak; `APP_ENV=production` + `mock` → api açılmaz) / gerçek sağlayıcı adı (F6.5'e kadar yalnızca `mock` kabul edilir) |
| `SMS_API_KEY` | Gerçek sağlayıcıda |
| `OTP_HASH_KEY` | OTP kod özeti (HMAC-SHA256) anahtarı; en az 32 karakter, ortam başına ayrı ve rastgele. Yoksa veya kısaysa api açılmaz (F1.5a) |
| `PUSH_PROVIDER` | Yalnızca worker: `expo` / `mock` (production'da `mock` yasak; `APP_ENV=production` + `mock` → worker açılmaz, F1.11) |
| `EXPO_ACCESS_TOKEN` | İsteğe bağlı, yalnızca worker. Expo hesabında "enhanced push security" açıksa gerekir (F1.11) |
| `SENTRY_DSN` | Boş bırakılabilir |
| `CORS_ORIGINS` | Web alan adları |

**Kurallar:** Gizli bilgi koda, loga, hata mesajına, OpenAPI örneklerine ve AI sohbetine yazılmaz. Sızıntı şüphesinde [runbook.md](runbook.md) RB-07 uygulanır. Anahtarlar yılda bir ve personel/araç değişikliğinde döndürülür.

## 6. Özellik bayrakları

Özellik bayrakları `settings` tablosunda `feature.<ad>` anahtarlarıyla tutulur (platform → plan → işletme). Örnek: `feature.dual_capability` (D20, kapalı), `feature.seller_self_signup` (kapalı), `feature.rep_orders_on_behalf` (US-061). Yeni özellik kapalı yayınlanır, pilot toptancıda açılır, sonra herkese.
