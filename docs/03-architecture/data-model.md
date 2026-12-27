# Veri Modeli

| Alan | Değer |
| --- | --- |
| Sürüm | 1.0 |
| Tarih | 2026-10-24 |
| Veritabanı | PostgreSQL 16 |
| İlgili belgeler | [c4-component.md](c4-component.md) (tablo sahipliği) · [state-machines.md](state-machines.md) (durum alanları) · [glossary.md](../02-requirements/glossary.md) |

## 1. Genel kurallar

| Konu | Kural |
| --- | --- |
| Birincil anahtar | `id uuid` (UUIDv7, uygulama üretir; zamana göre sıralanabilir). İstisnalar belirtilmiştir. |
| Zaman | `timestamptz`, UTC. Her tabloda `created_at timestamptz not null default now()`; değişebilen tablolarda `updated_at`. |
| Para | Birim fiyat `numeric(14,4)`; tutarlar `numeric(14,2)`; her para alanının yanında `currency_code char(3)` veya kaydın para birimine bağlı. |
| Miktar | `numeric(14,3)` (kg gibi ondalıklı birimler için). |
| Çok dilli içerik | `jsonb`: `{"az": "...", "ru": "...", "tr": "...", "en": "..."}`. Eksik anahtar geri dönüşü uygulamada (ADR-0007). |
| Durum alanları | `text` + `CHECK (status IN (...))`. PostgreSQL enum tipi kullanılmaz (migration'da değer eklemek zahmetli). |
| Silme | İş kayıtları silinmez: `status = 'archived'` veya `archived_at`. Fiziksel silme yalnızca kişisel veri temizliğinde ve geçmişi olmayan kayıtlarda. |
| Kişisel veri | 🔒 ile işaretli alanlar. Loglanmaz (maskelenir), dışa aktarmalarda yalnızca yetkiliye, silme talebinde temizlenir. |
| Adlandırma | Tablolar çoğul `snake_case`; yabancı anahtar `<tekil>_id`; satıcı işletme `seller_id`, alıcı işletme `buyer_id` (her ikisi de `businesses.id`). |

### 1.1 Kiracı izolasyonu (RLS) sınıfları

Her istek işleminin başında uygulama `SET LOCAL app.business_id = '<uuid>'` çalıştırır. Platform yönetici uç noktaları ayrıca `SET LOCAL app.is_platform = 'true'` çalıştırır (ADR-0003).

| Sınıf | Kural | Örnek tablolar |
| --- | --- | --- |
| **T** (tek kiracı) | `business_id = current_setting('app.business_id')::uuid` (satıcı tablolarında sütun adı `seller_id`, alıcı tablolarında `buyer_id`) | `products`, `price_lists`, `stock`, `carts`, `branches` |
| **P** (çift kiracı) | `seller_id = app.business_id OR buyer_id = app.business_id` | `connections`, `orders`, `order_items`, `deliveries`, `ledger_entries`, `payments` |
| **G** (genel katalog) | Herkes okur; yalnızca `app.is_platform = true` yazar | `units`, `categories`, `brands` (aktif), `activity_types`, `languages`, `currencies`, `regions`, `permissions`, `job_titles`, `role_templates`, `plans` |
| **U** (kullanıcıya bağlı) | `user_id = app.user_id` | `user_sessions`, `push_tokens`, `notifications`, `notification_preferences` |
| **S** (sistem) | RLS dışında; yalnızca belirli servisler erişir; uygulama rolünün doğrudan okuma izni yok, yalnızca güvenli fonksiyonlar | `otp_challenges`, `idempotency_keys`, `outbox_events`, `audit_logs` (yalnızca ekleme), `settings`, `dev_sms_outbox` |
| **D** (dizin) | Perakendeci dizini sorguları yalnızca `directory` modülünün `SECURITY DEFINER` fonksiyonu ve Meilisearch indeksi üzerinden; görünürlük ayarları fonksiyon içinde uygulanır | `businesses`, `buyer_profiles`, `business_privacy`, `person_data` (yetkili adı F2.11a; kişisel iletişim yalnız açıksa F2.11b), `files` (yalnız logo, F2.11b), `seller_profiles` (yalnız tanıtım metni; perakendecinin gördüğü toptancı özeti, `connections` modülü, F2.13a) (başka kiracının okuması) |

**Ek RLS kuralları:**

- `withSystemTx` yalnızca bağlamsız sistem okumaları (ayar, worker) içindir; kiracı verisi göremez: `app.business_id`, `app.user_id` ve `app.is_platform` boştur, T/P/U tablolarında 0 satır döner. S tablolarına yalnızca `SECURITY DEFINER` fonksiyonlarla erişir (F1.4a).
- Platform bağlamı (`app.is_platform = true`) `orders`, `order_items`, `ledger_entries`, `payments`, `price_lists`, `price_list_items`, `customer_prices`, `branch_discounts` (F3.8), `tier_prices` (F3.9) tablolarında **yazma** iznine sahip değildir (US-016 AC5). F3.3a (R39): `products`, `product_variants`, `product_packaging`, `product_visibility` ve F3.4a'da `product_images`, F3.5a'da `import_jobs`, F4.3a'da `order_status_history` ve `seller_sequences`, F4.4a'da `order_item_changes`, F4.7'de `documents`, F5.1a'da `deliveries`, F5.2a'da `delivery_proofs` ve `delivery_attempts`, F5.3a'da `disputes`, F5.7a'da `courier_cash` da bu listededir (platform yalnız okur).
- T tablolarında kiracı politikasının yanında ayrı bir platform politikası bulunur: `current_setting('app.is_platform', true) = 'true'` iken USING ve WITH CHECK (c4-component §7; `withPlatformTx` `app.business_id`'yi boş bıraktığı için kiracı politikası platforma 0 satır gösterir). İlk uygulama F1.7 (`businesses` grubu). US-016 AC5 listesindeki tablolara bu politika **asla** eklenmez. F2.18: `pnpm check-rls` bu listeyi (`PLATFORM_WRITE_FORBIDDEN_TABLES`, `check-rls.ts`) denetler: listedeki tabloda `app.is_platform` geçen veya kiracı koşulu taşımayan yazma politikası (INSERT, UPDATE, DELETE, FOR ALL) CI'ı kırar; tablo henüz yoksa kural atlanır.
- Alıcı, satıcının ürün ve fiyat tablolarını yalnızca **aktif bağlantı** varsa okuyabilir: bu sorgular `catalog` modülünün `buyer_visible_products` fonksiyonu (ve F3.12a fiyat girdileri için `buyer_price_inputs`) üzerinden yapılır; perakendeci bağlamdan alınır, fonksiyon aktif bağlantıyı kontrol eder.

## 2. ERD — Kimlik, işletme, erişim, bağlantı

```mermaid
erDiagram
    users ||--o{ memberships : "üyesidir"
    users ||--o{ user_sessions : "oturum"
    users ||--o| platform_staff : "platform rolü"
    businesses ||--o{ business_capabilities : "yetenek"
    businesses ||--o| seller_profiles : "satıcı profili"
    businesses ||--o| buyer_profiles : "alıcı profili"
    businesses ||--o| person_data : "kişisel veri"
    businesses ||--o| business_privacy : "görünürlük"
    businesses ||--o{ branches : "şube"
    businesses ||--o{ warehouses : "depo"
    businesses ||--o{ memberships : "üye"
    businesses ||--o{ roles : "rol"
    roles ||--o{ role_permissions : "izin"
    permissions ||--o{ role_permissions : ""
    role_templates ||--o{ roles : "kopyalanır"
    job_titles }o--|| role_templates : "varsayılan"
    memberships }o--|| roles : ""
    businesses ||--o{ subscriptions : "abonelik"
    plans ||--o{ subscriptions : ""
    plans ||--o{ plan_entitlements : "hak"
    businesses ||--o{ connection_requests : "seller_id / buyer_id"
    businesses ||--o{ connections : "seller_id / buyer_id"
    connection_requests ||--o| connections : "kabulde oluşur"
    businesses ||--o{ blocks : "buyer_id / seller_id"
```

## 3. ERD — Katalog, fiyat, stok, sipariş, teslimat, cari

```mermaid
erDiagram
    products ||--o{ product_variants : "varyant"
    product_variants ||--o{ product_packaging : "ambalaj seviyesi"
    products ||--o{ product_images : "görsel"
    categories ||--o{ products : ""
    brands ||--o{ products : ""
    units ||--o{ product_packaging : "unit_code"
    price_lists ||--o{ price_list_items : ""
    product_packaging ||--o{ price_list_items : "satış birimi fiyatı"
    product_packaging ||--o{ customer_prices : ""
    product_packaging ||--o{ tier_prices : "kademe"
    connections }o--o| price_lists : "atanmış liste"
    warehouses ||--o{ stock : ""
    product_variants ||--o{ stock : ""
    stock ||--o{ stock_movements : ""
    branches ||--|| carts : "şube sepeti"
    carts ||--o{ cart_items : ""
    carts ||--o{ orders : "bölünme"
    orders ||--o{ order_items : ""
    order_items ||--o{ order_item_changes : ""
    orders ||--o{ order_status_history : ""
    orders ||--o| deliveries : ""
    deliveries ||--o{ delivery_proofs : ""
    deliveries ||--o{ disputes : ""
    orders ||--o{ ledger_entries : "borç"
    payments ||--o{ ledger_entries : "alacak"
    orders ||--o{ documents : "belge"
```

## 4. Tablolar

Sütun listesinde `id`, `created_at`, `updated_at` her tabloda vardır ve tekrar yazılmamıştır (istisnalar belirtilmiştir).

### 4.1 `core`

#### `outbox_events` (S)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| id | bigserial | PK | `id` uuid değil; sıra önemli |
| type | text | not null | ör. `order.submitted`, `connection.request_created` |
| aggregate_type | text | not null | `order`, `connection`, … |
| aggregate_id | uuid | not null | |
| business_ids | uuid[] | not null | Olayla ilgili kiracılar |
| payload | jsonb | not null | Kişisel veri içermez; kimlikler taşır |
| processed_at | timestamptz | null | |
| attempts | int | not null default 0 | |
| last_error | text | null | |

İndeks: `(processed_at) WHERE processed_at IS NULL`.

#### `ops_metrics` (S)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| id | bigserial | PK | |
| measured_at | timestamptz | not null | 5 dakikada bir (worker) |
| key | text | not null | ör. `http.5xx_rate`, `queue.oldest_age_s`, `sms.sent_today` |
| value | numeric(18,4) | not null | |
| labels | jsonb | null | ör. `{"queue": "notifications"}` |

İndeks: `(key, measured_at DESC)`. 90 günden eski kayıtlar gece silinir. Kaynak: [observability.md](../06-operations/observability.md) §2.
F2.16'dan beri zamanlanmış işler her başarılı çalışmada bir satır yazar: `key = job.<iş adı>` (ör. `job.connections.expire_requests`), `value` = işlenen kayıt sayısı, `labels` boş. app_user yalnız INSERT yapar; okuma ve temizlik F6.7.

#### `idempotency_keys` (S)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| key | text | PK (key, user_id) | İstemcinin `Idempotency-Key` başlığı |
| user_id | uuid | not null | |
| endpoint | text | not null | |
| request_hash | text | not null | Yöntem + yol + sorgu dizesi + `X-Business-Id` + kanonik JSON gövdenin SHA-256 özeti; aynı anahtar farklı istekle gelirse `IDEMPOTENCY_CONFLICT` (F1.2b) |
| status_code | int | null | null = istek işleniyor (kilit); yalnızca 2xx yanıt saklanır |
| response_body | jsonb | null | null = istek işleniyor |
| locked_until | timestamptz | null | İşlenen isteğin kilidi (`idempotency.lock_seconds`); geçince kayıt sahipsiz sayılır, yeni istek işlenir |
| expires_at | timestamptz | not null | `idempotency.ttl_hours` (varsayılan 24 saat); süresi dolan anahtar yeni istek sayılır |

#### `audit_logs` (S, yalnızca ekleme)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| id | bigserial | PK | |
| occurred_at | timestamptz | not null | |
| actor_user_id | uuid | null | Sistem işlerinde null |
| actor_type | text | `user` / `system` / `platform` | |
| impersonation_session_id | uuid | null | |
| business_id | uuid | null | İşlemin ait olduğu kiracı |
| action | text | not null | ör. `role.updated`, `connection.cancelled` |
| target_type | text | not null | |
| target_id | text | not null | |
| before | jsonb | null | 🔒 alanlar maskelenir |
| after | jsonb | null | 🔒 alanlar maskelenir |
| ip | inet | null | |
| request_id | text | null | |

İndeks: `(business_id, occurred_at DESC)`, `(target_type, target_id)`, `(occurred_at DESC, id DESC)` (F6.2, platform ekranı). Saklama 2 yıl (NFR-52); uygulama rolünün `SELECT`/`UPDATE`/`DELETE` izni yoktur (yalnız `INSERT`).

**Okuma (F6.2, `0063_audit_read.sql`; US-057 AC2).** Yalnız migrator sahipli iki `SECURITY DEFINER` fonksiyonla; `app_user`'a yalnız `EXECUTE`, tabloya `SELECT` açılmaz. İkisi de `occurred_at desc, id desc` sıralı, `(occurred_at, id)` imleçli, `limit` en çok 101; süzgeç işlem listesi, aktör kullanıcısı ve zorunlu `[from, to]` aralığı (uygulamada en çok `audit.max_range_days`). `ip` hiçbir zaman dönmez.
- `audit_log_page(...)`: işletme **yalnız** `app.business_id`'den (parametre yok); bağlamsız veya `app.is_platform` ise `42501`. `business_id` boş kayıtlar dönmez. Aktör adı (`users.full_name`) yalnız aktör bu işletmede herhangi durumda üyelik satırına sahipse; `platform` aktöründe kullanıcı kimliği, ad, `before` ve `after` null (admin gerekçesi ve iç notu perakendeciye gösterilmez, Mimar Q1).
- `audit_log_platform_page(p_business, ...)`: yalnız `app.is_platform = 'true'`, `app.user_id` dolu, `app.business_id` boş ve çağıran aktif `super_admin` / `operations` / `support` ise (aksi `42501`); tüm işletmeler (platform geneli kayıtlar dahil), isteğe bağlı işletme süzgeci, aktör adı ve `businesses.legal_name`.

### 4.2 `identity`

#### `users` (U — kendisi; diğerleri üyelik üzerinden)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| phone_e164 | text | unique, not null | 🔒 ör. `+994501234567` |
| full_name | text | not null | 🔒 |
| preferred_language | char(2) | FK `languages.code` | |
| timezone | text | null | IANA; null ise işletme saat dilimi |
| status | text | `active` / `locked` / `deleted` | |
| last_login_at | timestamptz | null | |
| last_business_id | uuid | null, FK `businesses.id` (migration'da elle, F2.7a) | Son kullanılan işletme (US-003 AC1, S8); kullanıcı `PATCH /me` ile yazar, aktif üyelik yoksa `/me` null döner |

**RLS (F1.5a):** `SELECT` ve `UPDATE` yalnızca kendi satırı (`id = app.user_id`); `phone_e164`, `status` ve `last_login_at` yalnızca platform bağlamında değişir (tetikleyici `users_guard_platform_columns`, ihlal 42501); platform bağlamı (`app.is_platform = 'true'`) tüm işlemler. Üyelik üzerinden görme: `users_member_select` (F2.7a) — bağlamdaki işletmede (`app.business_id`) aktif üyeliği olan kullanıcıların satırı okunur; yazma yok. Davet edilen kişinin satırı `user_ensure_for_invitation()` ile (F2.7a). Önceki adımlarda FK'sız bırakılan `settings.updated_by`, `businesses.verified_by`, `business_capabilities.approved_by`, `entitlement_overrides.created_by` sütunlarına `users(id)` FK'sı F1.5a migration'ında eklenir (`audit_logs.actor_user_id` FK'sız kalır: yalnızca ekleme yapılan kayıt).

#### `otp_challenges` (S)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| phone_e164 | text | not null | 🔒 |
| purpose | text | `login` / `register` / `invitation` | |
| code_hash | text | not null | Kod düz metin saklanmaz |
| expires_at | timestamptz | not null | +5 dk |
| attempts | smallint | not null default 0 | 5'te kilit |
| consumed_at | timestamptz | null | |
| request_ip | inet | null | |

İndeks: `(phone_e164, created_at DESC)`. 7 günden eski kayıtlar gece silinir.

`code_hash` = `HMAC-SHA256(OTP_HASH_KEY, 'otp:' + challengeId + ':' + kod)` (hex); karşılaştırma sabit zamanlı (F1.5a). Uygulama tabloya yalnızca `SECURITY DEFINER` fonksiyonlarla erişir: `otp_challenge_create`, `otp_challenge_lock` (doğrulama için satırı kilitler), `otp_challenge_fail`, `otp_challenge_close`; mock SMS kutusu için `dev_sms_outbox_insert`, `dev_sms_outbox_list`.

**Numara kilidi ve hız sınırları tabloda değil, Redis'tedir (F1.5a):** kilit süreli bir anahtardır (`otp.lock_minutes`); numara ve IP sayaçları kayan penceredir. Anahtarlarda telefon düz yazılmaz, `OTP_HASH_KEY` ile HMAC'li hâli kullanılır. Redis'e ulaşılamazsa kod gönderilmez ve doğrulama yapılmaz (`503 SMS_UNAVAILABLE`).

#### `user_sessions` (U)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| user_id | uuid | FK users | |
| refresh_token_hash | text | unique | Döndürülür; eskisi kullanılırsa tüm aile iptal |
| family_id | uuid | not null | Döndürme ailesi |
| device_type | text | `web` / `ios` / `android` | |
| device_name | text | null | |
| ip_city | text | null | |
| last_used_at | timestamptz | | |
| expires_at | timestamptz | | +30 gün |
| revoked_at | timestamptz | null | |
| impersonation_session_id | uuid | null | |

**F1.5b:** Yenileme anahtarı 32 rastgele bayt (base64url); `refresh_token_hash` = SHA-256 (hex). Her yenilemede aynı `family_id` ile yeni satır açılır, eski satır `revoked_at` ile kapanır; iptal edilmiş satırın anahtarı tekrar gelirse aynı ailedeki tüm satırlar iptal edilir (`401 REFRESH_TOKEN_REUSED`, audit `session.refresh_reused`). Oturum listesinde aile başına geçerli satır görünür; oturumu kapatmak ailesini iptal eder. `device_type` istekte yoksa `web`; `ip_city` kaynağı belgede yok, şimdilik null.

**RLS (F1.5b):** `SELECT`, `INSERT`, `UPDATE` yalnızca kendi satırları (`user_id = app.user_id`); platform bağlamı tüm işlemler; silme yok. Kullanıcı bağlamı dışından erişim (doğrulama, yenileme) yalnızca `SECURITY DEFINER` fonksiyonlarla: `identity_user_by_phone`, `user_session_rotate`, `identity_record_login` (`users.last_login_at`). Bu fonksiyonlar kullanıcı bağlamı olmadan çalıştığı için `users` (SELECT, UPDATE) ve `user_sessions` (ALL) tablolarında yalnızca `migrator` rolüne açık politikalar vardır (`TO migrator`; `app_user` bu rolü üstlenemez). Koruma tetikleyicileri: `users_guard_platform_columns` fonksiyon sahibi `migrator` olarak çalışan yazmaya izin verir, `app_user` bu alanları yine yazamaz; `user_sessions_guard_columns` ile `app_user` platform dışında oturumu yalnızca kapatabilir (anahtar özeti, aile, süre, cihaz değişmez; kapatılmış oturum açılmaz).

#### `user_totp` (U)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| user_id | uuid | PK, FK users | `id` yok |
| secret_encrypted | bytea | not null | Uygulama anahtarıyla şifreli |
| recovery_codes_hash | jsonb | not null | 10 kod |
| enabled_at | timestamptz | null | |
| last_used_step | bigint | null | Son kabul edilen TOTP adımı (30 sn); aynı kod tekrar kullanılamaz (F1.6) |

**F1.6:** `secret_encrypted` = AES-256-GCM (`TOTP_ENCRYPTION_KEY`), biçim `nonce (12 bayt) ‖ etiket (16) ‖ şifreli metin`; her şifrelemede yeni rastgele nonce, ek doğrulama verisi (AAD) `user_id`. `recovery_codes_hash` = `[{ "hash": HMAC-SHA256(OTP_HASH_KEY, 'recovery:' + user_id + ':' + kod), "usedAt": null | zaman }]`; kurulum onaylanınca 10 kod üretilir ve yalnızca o yanıtta bir kez gösterilir; her kod bir kez kullanılır. Onaysız kurulumda (`enabled_at` null) liste boştur ve yeni kurulum sırrı ezer. RLS: kullanıcı yalnızca kendi satırını okur, ekler, günceller (`user_id = app.user_id`); platform bağlamı her şey; silme yok.

#### `platform_staff` (S)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| user_id | uuid | PK, FK users | |
| role | text | `super_admin` / `operations` / `support` / `content` | |
| is_active | boolean | default true | |

**F1.6:** S sınıfı: `app_user`'ın tablo izni yok; giriş akışı rolü `platform_staff_role(user_id)` SECURITY DEFINER fonksiyonuyla okur (aktif satır yoksa null). Yazma şimdilik yalnızca seed (`SUPER_ADMIN_PHONE` → `super_admin`); platform admin paneli F2.

#### `dev_sms_outbox` (S — yalnızca dev/staging)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| phone_e164 | text | | 🔒 |
| body | text | | |

Production'da tablo boş kalır; production'da mock sağlayıcıyla uygulama başlamaz (NFR-97).

### 4.3 `settings`, `i18n`, `files`

#### `settings` (S)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| id | uuid | PK, `default gen_random_uuid()` | Satırı yalnızca `settings_put` fonksiyonu yazar; kimlik veritabanında üretilir |
| scope | text | `platform` / `plan` / `business` (CHECK) | |
| scope_id | uuid | null (platform için); plan ve işletme için not null (CHECK) | |
| key | text | not null | ör. `connection.cooldown_after_reject_days` |
| value | jsonb | not null | |
| updated_by | uuid | FK users (F1.5a'da eklenir) | `settings_put` fonksiyonu `app.user_id`'den yazar |
| created_at, updated_at | timestamptz | not null default now() | |

Benzersiz: `(scope, coalesce(scope_id, '00000000-0000-0000-0000-000000000000'), key)`. Anahtar listesi: [user-stories.md](../02-requirements/user-stories.md) US-017.

Erişim (S sınıfı, F1.4a): `app_user`'ın tabloda hiçbir izni yoktur. `migrator` sahipli `SECURITY DEFINER` fonksiyonlar:

- `settings_get(p_key text, p_business_id uuid)` → `(scope, value)` satırları: platform satırı ve (`p_business_id` verildiyse) işletme satırı ile işletmenin güncel aboneliğinin (`subscriptions.status IN ('active','grace','read_only')`) planına ait `scope = 'plan'` satırı (F1.4b). İşletme ve plan satırları yalnızca `p_business_id = app.business_id` iken veya platform bağlamında döner.
- `settings_put(p_scope text, p_scope_id uuid, p_key text, p_value jsonb) RETURNS jsonb`: yalnızca platform bağlamında (`app.is_platform = 'true'`); `updated_by` = `app.user_id`. Aynı kapsamdaki önceki değeri döner (yoksa `NULL`); `SettingsService.set` bunu aynı işlemde audit'e eski değer olarak yazar (US-017 AC2, F1.9). Değer doğrulaması uygulamada (`SettingsService`).
- `settings_admin_list(p_scope text, p_scope_id uuid)` → `(scope, key, value, updated_at)` satırları (F2.19, admin ayar ekranı): yalnızca platform bağlamında (aksi `42501`). Platform satırları; `p_scope = 'plan'` ise o planın satırları; `p_scope = 'business'` ise işletmenin satırları ve işletmenin güncel aboneliğinin planının satırları (`settings_get` ile aynı plan seçimi).

SECURITY DEFINER fonksiyonlarda search_path her zaman `pg_catalog, public, pg_temp` ile (pg_temp en sonda) sabitlenir.

#### `languages` (G) — `code char(2) PK`, `name text`, `is_active bool`, `is_default bool`, `sort_order int`, `direction text (ltr/rtl)`

Tek varsayılan dil: `is_default` üzerinde kısmi benzersiz indeks (`WHERE is_default`). `direction` CHECK `ltr`/`rtl`.

#### `ui_translations` (G) — `key text`, `lang char(2)`, `value text`; PK `(key, lang)`

`lang` FK `languages(code)`. Anahtar adı coding-guidelines §2 (`<alan>.<ekran>.<öğe>`); hata mesajları `errors.<ErrorCode>` (F1.3).

#### `currencies` (G) — `code char(3) PK`, `symbol text`, `decimals smallint`, `is_active bool`

`decimals` CHECK `0–4`.

#### `countries` (G) — `code char(2) PK`, `name jsonb`, `default_currency char(3)`, `default_timezone text`, `phone_prefix text`

`default_currency` FK `currencies(code)`. `default_timezone` IANA adı (ör. `Asia/Baku`).

#### `regions` (G)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| id | uuid | PK, `default gen_random_uuid()` | Geçici istisna (UUIDv7 kuralı, `settings.id` gibi; açık soru S5). Satırları admin ekranı veya SQL ile girer. |
| country_code | char(2) | FK countries | |
| parent_id | uuid | null, FK regions | Şehir → rayon |
| type | text | `city` / `district` | |
| name | jsonb | not null | |

G tablolarının hepsinde `created_at`, `updated_at` (§1). RLS: `SELECT USING (true)`; `INSERT` (WITH CHECK), `UPDATE` (USING ve WITH CHECK), `DELETE` (USING) politikaları yalnızca `current_setting('app.is_platform', true) = 'true'` iken. `app_user`: SELECT, INSERT, UPDATE, DELETE (yazma RLS ile sınırlanır); `readonly`: SELECT (F1.3).

#### `files` (T: `owner_business_id`)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| id | uuid | PK (UUIDv7, uygulamada) | Anahtardaki `<fileId>` |
| owner_business_id | uuid | null, FK businesses | Platform dosyalarında null |
| purpose | text | `product_image` / `logo` / `delivery_photo` / `dispute_photo` / `import` (CHECK) | Bucket ve izin buna göre (F1.10) |
| bucket | text | `public` / `private` (CHECK) | |
| object_key | text | not null, unique | `<businessId>/<purpose>/<fileId>.<ext>` (platform: `platform/...`) |
| content_type | text | not null | İstekte bildirilen; `ready` olunca imzayla doğrulanmış tür |
| size_bytes | int | not null, > 0 | İstekte bildirilen; `ready` olunca depodaki gerçek boyut |
| status | text | `pending` / `ready` / `rejected` (CHECK) | |
| created_by | uuid | not null, FK users | |
| created_at, updated_at | timestamptz | not null default now() | |

Benzersiz: `(owner_business_id, id)` (bileşik FK hedefi). RLS (F1.10): `files_tenant` — `owner_business_id = app.business_id` (FOR ALL); `files_platform` — `app.is_platform = 'true'` (FOR ALL). Platform dosyası (`owner_business_id` null) yalnızca platform bağlamında görünür ve yazılır. `app_user`: SELECT, INSERT, UPDATE (DELETE yok; reddedilen dosyanın satırı `rejected` olarak kalır); `readonly`: SELECT.

`businesses.logo_file_id` FK'sı bileşiktir: `(id, logo_file_id) → files(owner_business_id, id)`; işletme yalnızca kendi dosyasını logo yapabilir (FK denetimi RLS dışıdır, F1.8a kuralı).

### 4.4 `businesses`

#### `businesses` (T kendisi; D başkaları için)

RLS: `rls:T,D`; kiracı politikası `id = app.business_id`, platform politikası (§1.1). Başka kiracının dizin okuması (D) F2 dizin adımındaki `SECURITY DEFINER` fonksiyonuyla gelir. `buyer_profiles` ve `business_privacy` da `rls:T,D`; bu bölümdeki diğer T tabloları `rls:T`. Kimlikler (`id`) uygulamada UUIDv7 (`IdGenerator`, F1 faz spesifikasyonu S5 = A).

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| legal_name | text | not null | Ünvan |
| voen | char(10) | unique (null hariç) | Format: 10 rakam, son hane 1/2 |
| legal_type | text | `legal_entity` / `individual_entrepreneur`, null | VÖEN'den türetilir |
| country_code | char(2) | FK, default `AZ` | |
| region_id | uuid | FK regions, not null | Şehir/rayon |
| address_line | text | null | Gizlilik ayarına bağlı |
| geo_lat, geo_lng | numeric(9,6) | null | |
| business_phone | text | null | Gizlilik ayarına bağlı |
| logo_file_id | uuid | FK files | |
| default_language | char(2) | FK | |
| currency_code | char(3) | FK | |
| timezone | text | not null | IANA, ör. `Asia/Baku` |
| status | text | `active` / `suspended` / `dormant` / `archived` | |
| verified_at | timestamptz | null | Moderatör doğrulaması |
| verified_by | uuid | null | |
| created_via | text | `admin` / `self_signup` | |
| data_consent_version | text | null | NFR-63 |
| data_consent_at | timestamptz | null | |
| profile_completeness | smallint | 0–100 | |

İndeks: `(region_id) WHERE status = 'active'`. `voen` biçimi veritabanında da `CHECK (voen ~ '^[0-9]{9}[12]$')`.

Alan koruması (F1.7): `status`, `verified_at`, `verified_by`, `created_via` yalnızca platform bağlamında değişir. `BEFORE INSERT OR UPDATE` tetikleyicisi `businesses_guard_platform_columns` (SECURITY DEFINER değil; `SET search_path = pg_catalog, public, pg_temp`, `REVOKE ALL FROM PUBLIC`): kiracı bağlamında INSERT yalnızca `status = active`, `created_via = self_signup` ve doğrulama alanları boşken; UPDATE bu dört alanı değiştiremez. İhlal `42501`. F2.4 (migration 0016, R20): aynı tetikleyici her bağlamda `legal_type`'ı VÖEN'in son hanesinden türetir (1 = `legal_entity`, 2 = `individual_entrepreneur`, VÖEN yoksa null) ve UPDATE'te `voen` değişip aynı ifadede `verified_at`/`verified_by` değiştirilmezse doğrulama rozetini sıfırlar (`verified_at = verified_by = null`); kiracı bu alanları yine yazamaz, platform aynı ifadede VÖEN + doğrulama yazarsa korunur. Not: `dormant` geçişleri (state-machines §9) geldikleri adımda platform bağlamı veya ayrı bir fonksiyon gerektirir.

**Platform yönetimi (F2.18, `0029_buyer_moderation.sql`; US-015, US-016).** Doğrulama `verified_at = now`, `verified_by = admin`; red VÖEN'i temizler (tetikleyici hukuki tipi ve rozeti sıfırlar). Askı/arşiv `BusinessStateMachine` ile. "Sil": migrator sahipli `SECURITY DEFINER` `business_purge(p_business_id) RETURNS TABLE (purged boolean, object_keys text[])` — yalnız platform bağlamı (`app.is_platform`, `app.user_id` dolu, `app.business_id` boş; aksi `42501`), yalnız `buyer` yetenekli işletme; satırı `FOR UPDATE` kilitler, geçmişi (alıcının herhangi bir `connections`, `connection_requests`, `blocks` satırı; F3–F5'te sipariş/belge/cari eklenir) kilitten sonra denetler; geçmiş varsa hiçbir şey silmez (`purged = false`) ve çağıran arşivler (`status = archived`, `person_data` silinir, açık davetler kapanır). Geçmiş yoksa işletmeye bağlı satırları (bildirim, davet, üyelik, rol, şube, depo, abonelik, hak istisnası, alıcı profili, gizlilik, `person_data`, yetenek, dosya) ve işletmeyi siler, `users.last_business_id` null olur; `audit_logs` ve `outbox_events` kalır; dosya nesneleri commit sonrası silinir. `memberships_last_admin_guard` arşivli işletmede son admini korumaz. Yalnız migrator'a açık politikalar: `notifications_definer_select`, `notifications_definer_delete`.

#### `business_capabilities` (T)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| business_id | uuid | PK parçası | `id` yok |
| capability | text | PK parçası; `seller` / `buyer` | |
| status | text | `pending` / `approved` / `suspended` | |
| approved_by | uuid | null | |
| approved_at | timestamptz | null | |

Kural: `seller` yeteneği yalnızca platform bağlamında `approved` yapılabilir (K1). RLS ile uygulanır (F1.7): kiracı kendi satırlarını okur ve yalnızca INSERT yapabilir — `buyer` + `approved` (perakendeci kaydı) veya `seller` + `pending`, `approved_by`/`approved_at` boş. Kiracıya UPDATE/DELETE politikası yoktur (0 satır); `approved` ↔ `suspended` geçişleri (`buyer` dahil) yalnızca platform politikasıyla. İhlal `42501`. MVP'de bir işletmenin yalnızca bir yeteneği olur; ikinci yetenek ekleme uç noktası özellik bayrağıyla kapalıdır (D20).

#### `seller_profiles` (T)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| business_id | uuid | PK | |
| description | jsonb | null | Tanıtım metni |
| stock_mode | text | `none` / `availability` / `quantity` | default `availability` |
| min_order_amount | numeric(14,2) | null | Para birimi: işletme |
| require_delivery_photo | boolean | default false | |
| low_stock_display_threshold | numeric(14,3) | default 5 | US-039 AC6; satış biriminde tam sayı 0–9999, `PATCH /business/seller-profile` (F3.11b, S1 = A). "Az qalan": `available ≤ eşik × en büyük satış biriminin base_qty'si` |
| default_price_list_id | uuid | FK price_lists | |
| default_warehouse_id | uuid | FK warehouses | Bileşik FK `(business_id, default_warehouse_id)` → `warehouses(business_id, id)`: yalnızca kendi deposu (FK kontrolü RLS'e bakmaz) |

#### `service_areas` (T) — `seller_id uuid`, `region_id uuid`; PK `(seller_id, region_id)`

#### `buyer_profiles` (T)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| business_id | uuid | PK | |
| activity_type_id | uuid | FK activity_types, not null | |
| listed_in_directory | boolean | default true | US-007 AC4 |
| dormant_stage | text | `none` / `reminded_7` / `reminded_30` / `warned` / `deactivated` | US-027 |
| dormant_stage_at | timestamptz | null | |
| dormant_since | timestamptz | not null, default `now()` | F2.17: bağlantısız hesap sayacının başladığı an (kayıt; her girişte veya oturum yenilemede yeniden). Mevcut satırlar `businesses.created_at` ile dolduruldu |

**Bağlantısız hesap (F2.17, `0030_dormant_accounts.sql`; US-027, state-machines §9).** `dormant_stage`, `dormant_stage_at`, `dormant_since` kiracı bağlamında değişmez: `BEFORE INSERT OR UPDATE` bekçisi `buyer_profiles_guard_dormant_columns` (kiracı INSERT'te aşama `none`, aşama anı boş; UPDATE'te üç kolon yalnız `current_user = migrator` (aşağıdaki fonksiyonlar) veya platform bağlamında; aksi `42501`). `businesses_guard_platform_columns` migrator yolunda (platform bağlamı yok) yalnız `active → dormant`, `dormant → active`, `dormant → archived` geçişlerine izin verir. Migrator sahipli `SECURITY DEFINER` fonksiyonlar (`search_path = pg_catalog, public, pg_temp`, PUBLIC EXECUTE yok, yalnız `app_user`):

- `dormant_scan(p_now, p_after, p_min_days, p_limit)` → `(business_id, status, stage, stage_at, since)`: yalnız bağlamsız (`withSystemTx`; `app.business_id`, `app.user_id`, `app.is_platform` boş, aksi `42501`; ortak denetim `dormant_assert_system`). Uygun perakendeci (`dormant_eligible`) = `status` `active` veya `dormant`, onaylı `buyer` yeteneği, alıcı olduğu hiçbir `connections` satırı yok (iptal dahil; sipariş/cari F3–F5'te eklenir, US-027 AC5); sayacı en az `p_min_days` gün; kimlik sırasıyla `p_after`'dan sonra (keyset), `FOR UPDATE OF buyer_profiles SKIP LOCKED`. Hedef aşama uygulamadaki saf kuraldan (`dormant-policy.ts`).
- `dormant_advance(p_business_id, p_stage, p_now)` → `boolean`: yalnız bağlamsız; kilitli satırda uygunluğu ve aşama sırasını yeniden denetler (hatırlatma yalnız ileri, `warned` uyarı öncesinden, `deactivated` yalnız `warned` + `active`'ten), `dormant_stage`/`_at` yazar; `deactivated`'da işletme `dormant` olur. Uygun değilse `false`.
- `dormant_archive(p_business_id, p_now)` → `(outcome, person_rows, invitations_closed, object_keys)`: yalnız bağlamsız; aşama `deactivated` ve işletme `dormant` olmalı (aksi `skipped`). Kullanıcı kararı S1 = B (admin "sil" ile aynı): `business_has_history` (bağlantı, istek, engel) yoksa `business_purge_rows` ile kalıcı silinir (`purged`; satır silme platform politikalarıyla, fonksiyon içinde platform bağlamı geçici açılır ve hemen kapanır); varsa `archived`, `person_data` silinir, açık davetler kapanır. `users` silinmez. Dosya nesneleri worker'da silinmez (F2.16b artık temizliği).
- `business_purge_rows(p_business_id)` (DEFINER değil, PUBLIC EXECUTE yok; yalnız migrator + platform bağlamında) ve `business_has_history(p_business_id)`: 0029 `business_purge`'ün silme listesi ve geçmiş tanımı tek yere taşındı; `business_purge` davranışı aynı.
- `dormant_recipients(p_business_id, p_kind)` → `(user_id, business_id)`: yalnız bağlamsız; `buyer_admins` = perakendecinin aktif adminleri; `region_sellers` = hizmet bölgesi (`service_areas`) perakendecinin bölgesini kapsayan, `active` ve `seller` yeteneği onaylı toptancıların aktif adminleri; perakendeci dizinde gizliyse (`listed_in_directory = false`) veya toptancıyı engellediyse (`blocks`) toptancı listede yok.
- `buyer_dormant_touch(p_now, p_min_interval_minutes)` → `(business_id, reactivated)`: yalnız kullanıcı bağlamı (`withUserTx`; `app.user_id` dolu, işletme/platform boş). Kullanıcının aktif üyesi olduğu perakendecilerde aşama `none`, `dormant_since = p_now`; `dormant` işletme `active` olur. Yazma yalnız aşama `none` değilse, işletme `dormant` ise veya sayaç `p_min_interval_minutes`'tan eskiyse.

Yalnız migrator'a açık politikalar: `connections_definer_select`, `service_areas_definer_select`, `buyer_profiles_definer_update`, `businesses_definer_dormant_update` (USING `status in (active, dormant)`), `person_data_definer_delete`.

#### `business_privacy` (T)

| Alan | Tip | Varsayılan |
| --- | --- | --- |
| business_id | uuid PK | |
| show_logo | boolean | false |
| show_address | boolean | false |
| show_business_phone | boolean | false |
| show_voen | boolean | false |
| show_contact_name | boolean | false |
| show_personal_contact | boolean | false |

#### `person_data` (T, D)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| business_id | uuid | unique, FK | Bir işletmeye bir kayıt |
| contact_name | text | | 🔒 |
| personal_phone | text | null | 🔒 |
| email | text | null | 🔒 |

İndeks (F2.11a): `person_data_personal_phone_idx (personal_phone) WHERE personal_phone IS NOT NULL`; `businesses_business_phone_digits_idx (regexp_replace(business_phone, '[^0-9]', '', 'g')) WHERE business_phone IS NOT NULL` (tam telefon eşleşmesi).

**Dizin D okuması (F2.11a, `0020_directory.sql`).** `businesses`, `buyer_profiles`, `business_privacy` ve `person_data` (yalnız yetkili adı) başka kiracı için yalnız migrator sahipli `SECURITY DEFINER` fonksiyonlarla okunur (`search_path = pg_catalog, public, pg_temp`, PUBLIC EXECUTE yok, yalnız `app_user`). Fonksiyonlar için yalnız migrator'a açık okuma politikaları: `buyer_profiles_definer_select`, `business_privacy_definer_select`, `person_data_definer_select`, `business_capabilities_definer_select`, `memberships_definer_select`, `roles_definer_select` (`businesses`, `users` için 0013 / 0008'de var). Çağıran kontrolü `directory_assert_caller` (SECURITY DEFINER değil, PUBLIC EXECUTE yok); ihlal `42501`.

- `directory_buyer_documents(p_ids uuid[])` (en fazla 1000): `buyer` yeteneği `approved` ve işletmesi `active` olanların belgesi. Ünvan, faaliyet alanı, bölge, şehir (bölge rayonsa üstü), doğrulanmış her zaman; logo kimliği, adres, işletme telefonu, VÖEN, yetkili adı yalnız `business_privacy` açıksa, değilse `null`; `listed_in_directory`. Kişisel telefon, e-posta, bağlantı ve alım verisi hiç dönmez (US-007 AC6). Çağıran: onaylı ve aktif `seller` bağlamı, platform veya bağlamsız sistem işlemi (worker).
- `directory_buyer_page(p_after uuid, p_limit int)` (1–1000): dizinde görünmesi gereken kimlikler, `id` sırasıyla. Yalnız platform / bağlamsız sistem işlemi (yeniden indeksleme).
- `directory_buyer_exact_match(p_phone text, p_voen text)`: yalnız biri; tam E.164 telefon veya 10 haneli VÖEN. Biçimsiz/kısmi değer boş döner (US-020 AC2). "Dizinde görünme" kapalı olsa da bulur; `active` + `buyer approved` şartı. Telefon (kullanıcı kararı 2026-11-09): işletme telefonu (yalnız rakamlar karşılaştırılır), kişisel telefon veya işletme admini aktif üyenin giriş telefonu. Yalnız kimlik döner, en fazla 20. Çağıran yalnız onaylı ve aktif `seller` bağlamı.

- `directory_buyer_cards(p_ids uuid[])` (F2.11b, `0021_directory_cards.sql`; en fazla 20): arama ucunun kartı. Kimlikler yalnız indeks sonucundan veya `directory_buyer_exact_match`'ten gelir, istemciden gelmez (Müfettiş 15 L1). `directory_buyer_documents` alanları + bölge ve faaliyet adları (`LocalizedText`) + kişisel telefon ve e-posta (yalnız `show_personal_contact` açıksa, US-007 AC2) + logo nesnesi (`bucket`, `object_key`; yalnız `show_logo` açık ve dosya `ready`). Çağıran yalnız onaylı ve aktif `seller` bağlamı. Bunun için `files` sınıfı `rls:T,D` olur ve yalnız migrator'a açık `files_definer_select` politikası eklenir. Uç alanları her istekte buradan taze okur; indeks bayatsa (gizlenmiş, askıya alınmış, filtreden çıkmış) kayıt dönmez. Kişisel iletişim indekse hiç yazılmaz.

İndeks `buyer_directory` (Meilisearch) yalnız `active` + `buyer approved` + dizinde görünen perakendecileri ve yalnız açık alanları tutar; aranabilir yalnız `legalName`, filtre `regionId`, `cityId`, `activityTypeId`, `verified`. Outbox `buyer.registered`, `buyer.privacy_changed`, `buyer.profile_changed` (yükte yalnız `businessId`) belgeyi D fonksiyonundan yeniden okur; gece tam yeniden indeksleme (`directory.reindex_hour_utc`) ve `pnpm search:reindex` yeni indeksi doldurup takas eder (Redis kilidi). Kilit tutulurken her artımlı yenileme kimliği önce `directory:reindex:dirty` kümesine ekler; takastan hemen sonra küme boşaltılıp bu kimlikler yeni indekste yeniden işlenir (Müfettiş 15 M1).

#### `branches` (T)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| business_id | uuid | FK | |
| name | text | not null | |
| region_id | uuid | FK | |
| address_line | text | null | Kayıtta açılan varsayılan şubede boş (F2.3a); sepet onayı / sipariş gönderiminde zorunlu (F4) |
| geo_lat, geo_lng | numeric(9,6) | null | Konum uyuşmazlığı hesabı |
| approval_rule | text | `every_order` / `above_amount` / `none` | default `every_order` |
| approval_threshold | numeric(14,2) | null | `above_amount` için zorunlu |
| status | text | `active` / `inactive` | |

Benzersiz `(business_id, id)`: memberships / invitations bileşik FK hedefi (F1.8a).

**F2.5 (`0028_branches.sql`, US-010):** CHECK'ler: eşik yalnız `above_amount`'ta (`branches_approval_threshold_only_above_check`) ve > 0; `geo_lat`/`geo_lng` ikisi birden dolu ya da boş, −90..90 / −180..180. Silme yok, yalnız `status = inactive`; son aktif şube ve aktif üyesi / açık daveti olan şube pasifleşemez (servis, işletme satırı kilidiyle; üye/davet sayımı `BranchUsageGate`, uygulaması `access`; atama ve davet şube satırını `FOR SHARE` okur). Eşiğe tam eşit toplam onaysız gider (kullanıcı kararı S4). Kural hesabı tek yerde: `businesses` `requiresBranchApproval` (F4 sepeti kullanır). Ekip: işletme admini olmayan yönetici üyeyi yalnız kendi şubesine bağlar, başka şubedeki üyeyi değiştiremez (kullanıcı kararı 2026-11-13, `team.service`) ve başka şubenin davetini geri çekemez (Mimar kararı K1).

#### `warehouses` (T) — `business_id`, `name`, `address_line`, `is_default bool`, `status (active/inactive)`; benzersiz `(business_id, id)` (bileşik FK hedefi); işletme başına tek `is_default` (kısmi benzersiz indeks)

#### `seller_applications` (G — yalnızca platform okur)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| legal_name | text | | |
| voen | char(10) | | Açık başvurularda unique |
| contact_name | text | | 🔒 |
| phone_e164 | text | | 🔒 |
| region_id | uuid | FK | |
| category_note | text | null, ≤ 500 | |
| status | text | `pending` / `approved` / `rejected` | default `pending`; geçişler [state-machines.md](state-machines.md) §12 |
| reviewed_by | uuid | null, FK `users` | Onaylayan / reddeden platform kullanıcısı |
| business_id | uuid | null, FK `businesses` | Onayda oluşan işletme |

**Kurallar (F2.2):** `id` UUIDv7 (uygulama), `created_at`, `updated_at`. VÖEN tekilliği kısmi benzersiz indeksle: `voen WHERE status = 'pending'` (US-008 AC3). Tutarlılık `CHECK`'i: `pending` iken `reviewed_by` ve `business_id` boş; `approved` iken ikisi dolu; `rejected` iken `reviewed_by` dolu, `business_id` boş. **RLS:** G sınıfının istisnası: okuma ve güncelleme yalnızca `app.is_platform = 'true'` (kişisel veri; herkes okumaz). Kimliksiz başvuru yalnızca `seller_application_submit(...)` `SECURITY DEFINER` fonksiyonuyla eklenir (`withSystemTx`); fonksiyon yalnızca `pending` satır yazar, migrator'a özel (`TO migrator`) ekleme politikası yalnızca bu fonksiyonun içinde etkilidir. Silme yok.

#### Perakendeci kaydı (F2.3a, SF-02)

Kayıt tek kiracı işlemidir: `withTenantTx({ businessId: yeni, userId: yeni })` (R15). İşletme, yetenek, profiller, kişisel veri, gizlilik, şube, rol ve üyelik mevcut kiracı politikalarıyla yazılır (F1.7 tetikleyicisi ve `business_capabilities_tenant_insert` yalnızca `self_signup` + `active` / `buyer` + `approved` kabul eder). Kiracının yazamadığı satırlar migrator sahipli `SECURITY DEFINER` fonksiyonlarla (`0015_buyer_signup.sql`); kimlikler parametreden değil bağlamdan alınır:

| Fonksiyon | Yazdığı | Koşul |
| --- | --- | --- |
| `user_create_self_signup(phone, full_name, preferred_language, now)` | `users` (`id = app.user_id`) | Kiracı ve kullanıcı bağlamı dolu; telefon kayıtlıysa `users_phone_e164_uq` 23505 (eşzamanlı ikinci kayıt bu satırda bekler) |
| `subscription_start_self_signup(id, plan_id, start, end, now)` | `subscriptions` (`business_id = app.business_id`, `active`) | İşletme `self_signup` + `active`, `buyer` yeteneği `approved`, hiç aboneliği yok; plan aktif, `buyer`, fiyatı 0. Aksi 42501 |
| `idempotency_lookup_by_phone(phone, key, endpoint, hash, now)` | — (okur) | Kimliksiz kayıt idempotensi, kapsam telefon (R13): `new` / `registered` / `conflict` / `replay` |
| `idempotency_store(key, endpoint, hash, status, body, expires_at)` | `idempotency_keys` (`user_id = app.user_id`) | Yanıt kayıt işleminin içinde yazılır (R12 çözümü) |

Yalnız bu fonksiyonların içinde etkili politikalar: `users_definer_insert`, `subscriptions_definer_insert` (`TO migrator`). Plan ayardan seçilir (`onboarding.buyer_plan_code`); para birimi ve saat dilimi bölgenin ülkesinden (`countries.default_currency/default_timezone`). `profile_completeness` VARSAYIM (K10): 10 alan × %10, kayıtta 40.

#### `activity_types` (G) — `name jsonb`, `is_active bool`, `sort_order int`. `id` `default gen_random_uuid()` (G tablosu istisnası, `regions` gibi; S5). Seed F2.3a'da: onaylı liste [F2-seed-listeleri.md](../tasks/F2-seed-listeleri.md) §2 (`seedBusinesses`, ada göre tekrar çalışır). Liste `GET /api/v1/catalog/activity-types` ile (yalnız aktifler).

### 4.5 `access`

#### `permissions` (G)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| code | text | PK | ör. `orders.approve` |
| capability | text | `seller` / `buyer` / `any` | |
| module | text | | |
| description | jsonb | | |

İzin kodları kodda sabittir ve migration ile eklenir; admin yalnızca şablonlara atar.

#### `role_templates` (G) — `code text unique`, `name jsonb`, `capability`, `is_business_admin boolean default false` (kopyalanan rolün admin bayrağı, F1.8a), `version int`

#### `role_template_permissions` (G) — `template_id`, `permission_code`, `default_scope`; PK `(template_id, permission_code)`

#### `job_titles` (G) — `code text unique` (seed eşleşme anahtarı, F1.8a), `name jsonb`, `capability`, `role_template_id`, `is_active`

**F2.9 (US-012, admin kataloğu; yeni kolon yok):** şablon ve unvanı platform admini açar (`/api/v1/admin/catalog/*`, platform bağlamı). `code` adminin girdiği, sonradan değişmeyen anahtardır; `capability` değişmez. Admin ekranından açılan şablon hiçbir zaman `is_business_admin` değildir; admin şablonunun izinleri değişmez. Yeni şablon aynı işlemde yeteneğin var olan işletmelerine rol olarak kopyalanır (F2.7c kuralı). `role_templates.version` yalnız izin listesi değişince 1 artar; işletme kopyaları (`roles.source_template_version`) değişmez, şablondan rolü olan arşivlenmemiş işletmelerin aktif adminlerine "yeni şablon sürümü" bildirimi gider (outbox `role_template.version_published`). Bir üyelik (`removed` dahil) veya davet unvanı gösteriyorsa unvan silinemez (`409 JOB_TITLE_IN_USE`), yalnız `is_active = false` olur; pasif unvan davet listesinde görünmez.

#### `roles` (T)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| business_id | uuid | FK | |
| name | jsonb | | |
| capability | text | | İşletmenin yeteneğiyle eşleşmeli |
| is_business_admin | boolean | default false | |
| source_template_id | uuid | null | |
| source_template_version | int | null | Yeni sürüm bildirimi için |
| is_custom | boolean | not null default false | F2.8 (US-014): şablondan kopyalanıp izinleri değiştirilmiş işletmeye özel rol; yalnız bu roller düzenlenir. Özel rol hiçbir zaman işletme admini değildir |
| permissions_version | int | not null default 1 | F2.8 (R22): rolün izinleri her değiştiğinde 1 artar; izin önbelleği rol kimliği + bu sürümle doğrulanır |

F2.8: `roles_business_template_copy_uq` kısmi tekil indeksi `(business_id, source_template_id) WHERE source_template_id IS NOT NULL AND NOT is_custom` aynı şablonun ikinci kopyasını veritabanında engeller (Müfettiş 12 notu); özel roller bu kısıta girmez.

#### `role_permissions` (T) — `role_id`, `permission_code`, `scope (all/branch/warehouse/assigned)`; PK `(role_id, permission_code)`

`business_id` kolonu yoktur; RLS politikası `roles` satırının görünür olmasını ister (`EXISTS`). F2.7c: işletme açılışında (F2.1a, F2.3a) yeteneğin tüm `role_templates` satırları rol olarak kopyalanır (admin dahil; aynı `source_template_id` ikinci kez açılmaz). Var olan işletmeler `business_roles_backfill(p_business_id uuid default null)` (0018; SECURITY DEFINER değil, yalnız `app.is_platform`, aksi 42501; PUBLIC EXECUTE yok) ile tamamlanır. Kapsamın iznin kapsam seçeneklerinden biri olması ve iznin rolün yeteneğine uyması servis kuralıdır (`permissions.ts`, F1.8a Mimar K3).

#### `memberships` (T)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| user_id | uuid | FK | |
| business_id | uuid | FK | |
| role_id | uuid | FK roles | |
| job_title_id | uuid | FK | |
| branch_id | uuid | null | Kapsam `branch` ise |
| warehouse_id | uuid | null | Kapsam `warehouse` ise |
| status | text | `active` / `removed` | |
| joined_at | timestamptz | | |

Benzersiz: `(user_id, business_id)`. Kural: her işletmede en az bir `active` ve `is_business_admin` rollü üyelik (trigger ile).

F1.8a uygulaması: `memberships` UPDATE/DELETE ve `roles` UPDATE (`is_business_admin` true→false) tetikleyicileri son admini korur; ihlal `LAST_ADMIN_PROTECTED` (SQLSTATE `AC001`). Eşzamanlı kaldırma işletme başına `pg_advisory_xact_lock` ile sıraya girer. `role_id`, `branch_id`, `warehouse_id` bileşik FK ile aynı işletmeye bağlıdır (`(business_id, x_id)`; FK denetimi RLS dışıdır). Kullanıcının tüm işletmelerdeki aktif üyelikleri `list_my_memberships()` SECURITY DEFINER fonksiyonuyla okunur (yalnız `app.user_id` satırları); `app_user` için T kuralına ek politika yoktur.

#### `membership_regions` (T) — `membership_id`, `region_id`; satış temsilcisinin `assigned` kapsamı (US-019 AC3). `business_id` yok; RLS `memberships` üzerinden (`EXISTS`).

#### `invitations` (T)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| business_id | uuid | | |
| phone_e164 | text | | 🔒 |
| role_id | uuid | | |
| job_title_id | uuid | | |
| branch_id, warehouse_id | uuid | null | |
| token_hash | text | unique | SHA-256 (hex); ham token 32 bayt base64url, yalnızca SMS bağlantısında |
| expires_at | timestamptz | | Toptancı aktivasyonu: ayar `invitation.seller_activation_days` (varsayılan 7 gün); yeniden gönderimde açık davetler `expires_at = now` ile kapanır |
| accepted_at | timestamptz | null | |
| created_by | uuid | | |

**Kabul (F2.1a):** `invitation_accept(p_token_hash, p_membership_id, p_now)` (migrator sahipli `SECURITY DEFINER`, `0013_invitation_accept.sql`). Kullanıcı `app.user_id`'den alınır. Davet `FOR UPDATE` kilitlenir; kabul edilmemiş, süresi dolmamış, kullanıcı aktif ve telefonu davetteki telefonla aynı, işletme `active` ve kullanıcının o işletmede üyeliği yoksa aktif üyelik eklenir ve `accepted_at` yazılır; aksi hâlde hiçbir şey yazılmaz (uç `404`). Fonksiyon için yalnız migrator'a açık politikalar: `invitations_definer_select`, `invitations_definer_update`, `businesses_definer_select`, `memberships_definer_insert` (`user_id = app.user_id`).

**Ekip daveti (F2.7a, `0017_team.sql`):** Kiracı (`team.manage`) daveti kendi işleminde yazar. Davet edilen telefonun kullanıcı satırı `user_ensure_for_invitation(p_id, p_phone, p_full_name, p_now)` ile (migrator sahipli `SECURITY DEFINER`; `app.business_id` + `app.user_id` bağlamı ve çağıranın o işletmede `team.manage` izinli aktif üyeliği yoksa 42501; telefon kayıtlıysa var olan kimlik, ad değişmez; yalnız kimlik döner; politika `users_definer_insert_invited`). Kabul fonksiyonu genişledi: kullanıcının o işletmede `removed` üyeliği varsa aynı satır davetteki rol/unvan/şube/depo ile `active` olur (VARSAYIM K5; politika `memberships_definer_update`, `user_id = app.user_id`). Aynı telefona açık davet yenisiyle kapanır (`expires_at = now`, VARSAYIM K3); geri çekme de aynı. `users.max` kullanımı = aktif üyelik + açık davet (VARSAYIM K2). Üyelik çıkarılınca `membership_regions` satırları silinir.

### 4.6 `billing`

#### `plans` (G)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| id | uuid | PK | UUIDv7, uygulama üretir (`IdGenerator`) |
| code | text | unique, not null | Yalnızca seed ve admin ekranında kullanılır; kod plan adına göre dallanmaz (ADR-0009 §3) |
| name | jsonb | not null | Çok dilli |
| capability | text | `seller` / `buyer` (CHECK) | |
| price | numeric(14,2) | not null, ≥ 0 (CHECK) | Kodda `Money`, asla `number` |
| currency_code | char(3) | FK currencies, not null | |
| period | text | `month` / `year` (CHECK) | |
| is_active | boolean | not null default true | |

Seed (F1.4b): `pilot` (seller, 0.00 AZN, aylık, bütün sayısal haklar sınırsız, bütün `feature.*` açık) ve `buyer_free` (buyer, 0.00 AZN, aylık, bütün sayısal haklar sınırsız, bütün `feature.*` kapalı). Gerçek fiyatlar F6.3 admin ekranından girilir.

#### `plan_entitlements` (G) — `plan_id` (FK plans), `key text`, `value jsonb not null`; PK `(plan_id, key)`; `id` yok

Anahtarlar ve tipleri (kayıt: `packages/shared/src/entitlements.ts`; yazımda Zod ile doğrulanır, bilinmeyen anahtar veya yanlış tip → `VALIDATION_FAILED`):

| Anahtar | Tip |
| --- | --- |
| `users.max`, `buyers.active.max`, `warehouses.max`, `connection_requests.daily` | tamsayı ≥ 0 veya `null` (= sınırsız) |
| `feature.courier_app`, `feature.export`, `feature.branch_pricing` | boolean |

#### `subscriptions` (T)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| id | uuid | PK | UUIDv7, uygulama üretir (`IdGenerator`) |
| business_id | uuid | FK businesses, not null | |
| plan_id | uuid | FK plans, not null | |
| status | text | `active` / `grace` / `read_only` / `cancelled` (CHECK) | Geçişler: state-machines §8 |
| current_period_start | date | not null | |
| current_period_end | date | not null, ≥ start (CHECK) | |
| grace_until | date | null | +7 gün |
| payment_note | text | null | Manuel ödeme notu |

Benzersiz: `(business_id) WHERE status IN ('active','grace','read_only')`. Bu üç durumdaki satır işletmenin **güncel aboneliğidir**; hak kontrolü ve ayarların plan katmanı bu satırın planını kullanır.

#### `entitlement_overrides` (T) — `business_id` (FK businesses), `key text`, `value jsonb not null`, `reason text null`, `created_by uuid null` (FK users F1.5a'da); PK `(business_id, key)`; `id` yok

Değer tipi `plan_entitlements` ile aynıdır ve aynı kayıtla doğrulanır.

**RLS (F1.4b, Mimar düzeltmesi D1):** `subscriptions` ve `entitlement_overrides` için kiracı politikası yalnızca `FOR SELECT` (kiracı kendi aboneliğini ve istisnasını okur, yazamaz); yazma yalnızca platform politikasıyla (`app.is_platform = 'true'`, USING ve WITH CHECK). `plans` ve `plan_entitlements` G kalıbı (F1.3).

**Hak kontrolü (`EntitlementService`, F1.4b):** değer sırası `entitlement_overrides` → güncel aboneliğin planı (`plan_entitlements`). Güncel aboneliği olmayan işletmede veya planda anahtar yoksa sayısal hak reddedilir (`ENTITLEMENT_LIMIT_REACHED`), `feature.*` kapalı sayılır. `null` = sınırsız.

### 4.7 `connections`

#### `connection_requests` (P)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| seller_id | uuid | FK businesses | |
| buyer_id | uuid | FK businesses | |
| sent_by_user_id | uuid | | |
| message | text | null, ≤ 500 karakter | |
| proposed_payment_term_days | int | null | |
| status | text | `pending` / `accepted` / `rejected` / `expired` / `withdrawn` | |
| expires_at | timestamptz | not null | |
| responded_at | timestamptz | null | |
| responded_by_user_id | uuid | null | |
| seller_local_date | date | not null | Kota hesabı için, satıcının saat diliminde |

Benzersiz: `(seller_id, buyer_id) WHERE status = 'pending'`. İndeks: `(seller_id, seller_local_date)` (kota), `(buyer_id, status)`, `(expires_at) WHERE status = 'pending'`.

#### `connections` (P)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| seller_id | uuid | | |
| buyer_id | uuid | | |
| request_id | uuid | FK connection_requests | |
| status | text | `active` / `cancelled` | |
| price_list_id | uuid | null | null = satıcının varsayılan listesi |
| branch_pricing_enabled | boolean | default false | D3 |
| credit_limit | numeric(14,2) | null | MVP'de uyarı amaçlı |
| payment_term_days | int | default 0 | |
| sales_rep_membership_id | uuid | null, FK memberships (F2.14a) | Satıcının satış temsilcisi rolündeki aktif üyesi (atanırken; `0025`) |
| terms_set_at | timestamptz | null | F2.14a: koşulların son kaydı; null = "koşul atanmadı" (US-024 AC1) |
| terms_set_by_user_id | uuid | null, FK users | `terms_set_at` ile birlikte dolu/boş |
| started_at | timestamptz | | |
| ended_at | timestamptz | null | |
| ended_by_side | text | `seller` / `buyer` / `platform` (F2.18), null | |
| end_reason | text | null | |
| ended_by_user_id | uuid | null | |

Benzersiz: `(seller_id, buyer_id) WHERE status = 'active'`. İndeks: `(buyer_id) WHERE status = 'active'`.

#### `blocks` (T: `buyer_id`; satıcı yalnızca var/yok bilgisini fonksiyonla alır)

`buyer_id uuid`, `seller_id uuid`, `created_by_user_id uuid`; PK `(buyer_id, seller_id)`.

**RLS ve fonksiyonlar (F2.12a):** `connection_requests` ve `connections` P: okuma ve güncelleme `seller_id` veya `buyer_id` = `app.business_id`; istek yalnız satıcı (`seller_id` = bağlam), bağlantı yalnız alıcı (`buyer_id` = bağlam, kabul F2.13) ekler; silme yok; platform yalnız okur. `app_user`'ın UPDATE izni kolon düzeyindedir: taraf ve kimlik kolonları (`id`, `seller_id`, `buyer_id`, `request_id`, `sent_by_user_id`, `seller_local_date`, `started_at`, `created_at`) değiştirilemez (Müfettiş 16 M1). `blocks` T (alıcı). `migrator` sahipli `SECURITY DEFINER`, yalnız onaylı ve aktif satıcı bağlamında: `connection_buyer_targets(p_ids uuid[])` (≤20; onaylı `buyer`, aktif, çağıran olmayan işletmelerin ünvanı, bölgesi/şehri ve çağıranı engelleyip engellemediği), `connection_request_recipients(p_request_id uuid)` (çağıranın `pending` isteğindeki alıcının aktif işletme adminleri). Kota günü satıcının saat dilimindeki `seller_local_date`; aynı satıcının eşzamanlı istekleri `pg_advisory_xact_lock` ile sıralanır.

**Yanıt, geri çekme, engel (F2.13a, `0023_connection_responses.sql`):** `connections.request_id` benzersiz. İstek gönderme ve engel aynı çift için `pg_advisory_xact_lock` alır (önce çift, sonra satıcı kotası; Müfettiş 17 M1). Süresi geçmiş istek kabul edilemez ve reddedilemez (`409 CONNECTION_REQUEST_EXPIRED`). Tetikleyiciler (DEFINER değil, ikinci savunma): `connection_requests_guard` — yeni istek yalnız `pending` ve yanıt alanları boş; geçiş yalnız `pending →`; `accepted`/`rejected` yalnız alıcı bağlamında ve `responded_at`/`responded_by_user_id` dolu; `withdrawn` yalnız satıcı bağlamında, yanıt alanları boş; `expired` yalnız bağlamsız ve `current_user = migrator` (F2.16'nın sahipli fonksiyonu); durum değişmeden yanıt alanı yazılamaz. `connections_guard` — bağlantıyı yalnız alıcı bağlamı ekler, yalnız `active` ve yalnız aynı çiftin `accepted` isteğinden; `started_at` = isteğin `responded_at`'i, satıcı koşulları (`price_list_id`, `credit_limit`, `sales_rep_membership_id`) boş, `branch_pricing_enabled = false`, `payment_term_days` = 0 (F2.14a'dan önce: önerilen vade), bitiş alanları boş (Müfettiş 17 M2); `cancelled` bir daha `active` olmaz. Engel aktif bağlantıyı kapatırsa `ended_by_side = buyer`, `end_reason = blocked`. Kabulde `payment_term_days` = 0 (kullanıcı kararı 2026-11-10, F2.13a K1 = B; F2.14a'dan önce önerilen vade yazılıyordu, o satırlar değiştirilmedi). `migrator` sahipli `SECURITY DEFINER`, yalnız onaylı ve aktif `buyer` bağlamında (`connection_assert_buyer_caller`): `connection_seller_summaries(p_ids uuid[])` (≤50; yalnız çağıranla isteği, bağlantısı veya engeli olan satıcıların ünvanı, `seller_profiles.description` ve `ready` logo nesnesi; satıcının gizlilik ayarı yoktur) ve `connection_seller_recipients(p_request_id uuid)` (çağıranın yanıtladığı isteği gönderen, hâlâ aktif üyeyse, + satıcının aktif işletme adminleri). Bunun için `seller_profiles` sınıfı `rls:T,D` ve yalnız migrator'a açık `seller_profiles_definer_select` politikası.

**Koşullar (F2.14a, `0024_connection_terms.sql`; US-024):** `terms_set_at`, `terms_set_by_user_id` eklenir (app_user UPDATE izni yalnız bu iki kolona genişler; taraf kolonları değişmez). `connections_guard` yeniden: INSERT'te `payment_term_days = 0` ve `terms_set_*` boş; UPDATE'te koşul kolonlarından (`price_list_id`, `branch_pricing_enabled`, `credit_limit`, `payment_term_days`, `sales_rep_membership_id`, `terms_set_*`) biri değişirse bağlam satırın `seller_id`'si olmalı (alıcı, bağlamsız veya boş bağlam `42501`; Müfettiş 17 #60 L2), eski ve yeni durum `active` olmalı (`23514`), yeni temsilci aynı satıcının `active` üyeliği olmalı (`23514`). **`0025_connection_sales_rep_role.sql`** (kullanıcı kararı 2026-11-10, temsilci B): yeni temsilcinin rolü `seller_sales_rep` şablonundan (`roles.source_template_id` → `role_templates.code`) gelmeli; özel rol bu şablondan türetildiyse de geçerli. Denetim yalnız temsilci değişirken çalışır: rolü sonradan değişen üyenin var olan ataması korunur, satırlar değiştirilmez. Fiyat listesi ve şube fiyatı F3.6'ya kadar API'de kapalı. Koşul önerisi (`suggestedTerms`, satıcı bakışı): aynı çiftin son iptal edilmiş ve `terms_set_at` dolu bağlantısı, yoksa isteğin önerilen vadesi; yazılmaz.

**İptal (F2.15a, `0026_connection_cancel.sql`; US-025, SF-07):** `connections_guard` (0025'in kuralları aynen) iptal kurallarıyla genişler: `active → cancelled` geçişinde `ended_at`, `ended_by_side`, `end_reason`, `ended_by_user_id` dolu olmalı (`23514`) ve `ended_by_side` bağlamın tarafı olmalı (`seller_id` = bağlam → `seller`, `buyer_id` = bağlam → `buyer`; bağlamsız, boş veya yabancı bağlam `42501`); `active` satırda bitiş alanları yazılamaz, `cancelled` satırda bitiş alanları değişmez (`23514`). Platform kaynaklı kapatma (F2.18, `0029`): yalnız migrator sahipli `SECURITY DEFINER` `business_close_archived_connections(p_business_id, p_now)` (platform bağlamı, işletme `archived`) yazar; bekçi platform bağlamında yalnız `current_user = migrator`, `ended_by_side = platform`, `end_reason = business_archived` ve alıcı arşivliyken kabul eder (aksi `42501`); politika `connections_definer_platform_update` (yalnız migrator). Askıya alma bağlantıyı kapatmaz (US-016 AC1). F2.17 anonimleştirmesi aynı yolu kullanabilir. `end_reason`: `no_longer_working`, `payment_issue`, `quality_issue`, `other` (API) veya `blocked` (engel); iptal notu kolon değil, yalnız audit'te (Mimar K1). Karşı taraf `end_reason`'ı hiçbir yoldan görmez (K2; engel bilgisi sızmaz). `migrator` sahipli `SECURITY DEFINER` `connection_counterpart_admins(p_connection_id uuid) RETURNS TABLE (user_id uuid)`: çağıran bağlam bağlantının tarafı ve onaylı, aktif bir işletme; bağlantı `cancelled`; karşı tarafın aktif `is_business_admin` üyelerinin kullanıcı kimlikleri (bildirim alıcıları, US-054 "Bağlantı iptal edildi").

### 4.8 `catalog`

#### `units` (G) — `code text PK` (UN/ECE), `kind (count/weight/volume/length/area/package)`, `name jsonb`, `abbreviation jsonb`, `allows_decimal bool`, `is_active bool`

#### `unit_conversions` (G) — `from_code`, `to_code`, `factor numeric(18,6)`; PK `(from_code, to_code)`

**Birim kataloğu (F3.1, `0032_units.sql`; US-028):** `units.code` UN/ECE Rec 20 biçimi (`^[A-Z0-9]{2,3}$`, CHECK); `kind` CHECK ile altı değerden biri; `name` ve `abbreviation` az/ru/tr zorunlu jsonb; `created_at`, `updated_at`. `code` ve `kind` sonradan değişmez. `units` silinmez (US-028 AC3, R38): `app_user`'a yalnız `SELECT, INSERT, UPDATE` verilir, silme politikası yoktur; ürün tabloları (F3.3a) `units.code`'a FK ile bağlanır. `unit_conversions`: iki uç `units.code` FK, `from_code <> to_code` ve `factor > 0` CHECK; `1 from = factor to`; aynı türde olma ve ters yönün kayıtlı olmaması servis kuralı (422). Başlangıç verisi `pnpm db:seed` (19 birim, 5 dönüşüm; liste `docs/tasks/F3.1.md`).

#### `categories` (G) — `parent_id`, `name jsonb`, `depth smallint CHECK (depth BETWEEN 1 AND 3)`, `sort_order`, `is_active`

#### `brands` (G) — `name text unique`, `status (active/requested/rejected)`, `is_active bool`, `requested_by_business_id uuid null`, `requested_by_user_id uuid null`, `decided_at`, `decided_by_user_id`

**Kategori, marka, faaliyet alanı (F3.2a, `0033_catalog_taxonomy.sql`; US-029):** `categories.id` veritabanında üretilir (`gen_random_uuid()`, G istisnası, `regions` gibi); `name` az/ru/tr zorunlu jsonb. `categories_guard` tetikleyicisi (BEFORE INSERT/UPDATE) `depth`'i her zaman üstten hesaplar (kök 1, aksi üst + 1), 3'ü aşarsa `23514`; `parent_id` sonradan değişmez (`23514`; kart K4). Aynı üst altında herhangi bir dilde aynı ad olamaz (servis kuralı, 422; K3); faaliyet alanlarında da aynı kural. Görünür ağaç: kendisi ve bütün üstleri aktif düğümler. `brands`: `id` uygulamada (UUIDv7); ad tek metin (V4); `is_active` pasifleştirme içindir (K6, R38; yalnız `active` markada değişir). Benzersiz indeks `brands_name_uq` `lower(btrim(name)) WHERE status <> 'rejected'` (K1: reddedilen ad yeniden talep edilebilir). CHECK: `requested` ise `requested_by_business_id` dolu. FK'lar: `requested_by_business_id` → `businesses`, `requested_by_user_id` ve `decided_by_user_id` → `users`. RLS: okuma `status = 'active'` veya `requested_by_business_id = app.business_id` veya platform (V5); yazma yalnız platform; ayrıca yalnız `migrator`'a `brands_definer_insert` (`status = 'requested'`, işletme = bağlam). Toptancı talebi yalnız migrator sahipli `SECURITY DEFINER` `brand_request_create(p_id, p_name, p_user_id, p_limit, p_now)` ile (R37): bağlam onaylı `seller` yetenekli aktif işletme, `p_user_id` onun aktif üyesi (aksi `42501`); işletme başına `pg_advisory_xact_lock`; son 24 saatteki talep sayısı `p_limit`e (ayar `catalog.brand_request_daily_limit`, K2) ulaştıysa SQLSTATE `CT001` (API 429). Üç tabloda da (`categories`, `brands`, `activity_types`) silme politikası yoktur (R38); `activity_types_platform_delete` kaldırıldı (`app_user`'ın DELETE izni 0004'teki F1.7 testleri için duruyor, etkisi 0 satır). Durum geçişleri state-machines §13. Başlangıç verisi `pnpm db:seed`: 8 üst + 43 alt kategori (`docs/tasks/F3-seed-listeleri.md`). `business_has_history` / `business_purge_rows` değişmez: `brands` `buyer_id` taşımaz ve arşivlenen işletmenin satırı silinmez.

**Ürün tabloları (F3.3a, `0034_products.sql`; US-030):** dördü T (`seller_id`, `rls:T`). Kimlikler uygulamada (UUIDv7). Çocuk tablolar üst satıra bileşik FK ile bağlanır (`(product_id, seller_id)` → `products(id, seller_id)`, `(variant_id, seller_id)` → `product_variants(id, seller_id)`): başka satıcının ürününe satır eklenemez. RLS: kiracı politikası `seller_id = app.business_id`; platform yalnız `FOR SELECT` (R39; `check-rls` yasak listesi); perakendeciye hiçbir politika yok (perakendeci listesi yalnız `buyer_visible_products`, F3.12a). `products` ve `product_variants` silinmez (DELETE izni yok; kaldırılan varyant `archived`, kart K3); `product_packaging` ve `product_visibility` silinebilir. `app_user`'ın UPDATE izni kolon düzeyinde (`id`, `seller_id`, `product_id`, `variant_id`, `level`, `created_at` değişmez). Ek kolonlar: `products.published_at`, `products.created_at/updated_at`, `product_variants.sort_order`, zaman damgaları. CHECK: `has_expiry` ise `shelf_life_months` 1–120, değilse boş (US-030 AC5); `base_qty`, `min_order_qty`, `order_multiple` > 0; `weight_g` > 0. Benzersiz: `products (seller_id, lower(sku))`, `product_variants (seller_id, lower(sku))` (arşivliler dahil; F3.5a, kullanıcı kararı A: SKU büyük/küçük harf duyarsız, `0037`), `product_packaging (variant_id, level)`, `product_visibility (product_id, region_id)`. Ambalaj kuralları servis katmanında (kart K4): seviye sırasıyla `base_qty` kesin artar; `unit` seviyesi `base_qty = 1` ve `unit_code = base_unit_code`; ondalığa izin vermeyen birimde tam sayı; ≥ 1 satış birimi; `min_order_qty` `order_multiple`'ın katı. `product_visibility` F3.3a'da yalnız `region_id` (not null, FK `regions`); `price_list_id` F3.6a kendi migration'ıyla eklenir. Marka reddi (V5): `brands` üzerindeki `brands_rejected_clear_products` tetikleyicisi (`requested → rejected`) migrator sahipli `SECURITY DEFINER` `product_brand_rejected_clear()` ile talep eden satıcının o markalı ürünlerinde `brand_id`'yi boşaltır (yalnız migrator'a `products_definer_brand_clear`). Satıcı özeti (S3 = A): `connection_seller_summaries` ek kolon `categories jsonb` = satıcının `active` ürünlerinin aktif kök (depth 1) kategorileri `[{id, name}]` (yalnız migrator'a `products_definer_select`). `business_has_history` / `business_purge_rows` değişmez (ürün tablolarında `buyer_id` yok; kalıcı silme yalnız perakendeci). Durum geçişleri state-machines §14.

**Perakendeci ürün listesi (F3.12a, `0044_browse_products.sql`; US-032, R26, R30):** perakendeci satıcının ürün, fiyat ve stok tablolarını yalnız üç `SECURITY DEFINER` fonksiyonla okur (migrator sahipli, `app_user`'a EXECUTE; başka hiçbir politika açılmaz). Çağıran her zaman bağlamdaki işletmedir (`connection_assert_buyer_caller`: onaylı `buyer`, aktif); perakendeci kimliği parametre değildir.
- İç yardımcı `browse_visible_variants(p_buyer)` (DEFINER değil, `app_user`'a kapalı; görünürlüğün tek tanımı): aktif bağlantı (`connections.status = 'active'`) + satıcı işletmesi aktif ve `seller` yeteneği onaylı + ürün `active` + varyant `active` + ürünün kategorisi ve bütün üstleri `is_active` (Müfettiş N5) + görünürlük kuralı (kayıt yok VEYA bölge = perakendecinin `businesses.region_id` VEYA fiyat listesi = etkin liste). Satır başına en küçük satış birimi (`is_sales_unit`, en küçük `base_qty`; S1 = A).
- `buyer_browse_sellers()`: aktif bağlantılı satıcılar; `seller_id`, `legal_name`, `currency_code`, `stock_mode`, `low_stock_display_threshold`. Liste kimliği/adı dönmez.
- `buyer_visible_products(p_seller_ids, p_category_id, p_brand_id, p_gtin, p_new_since, p_in_stock, p_after_published, p_after_variant, p_limit, p_variant_ids)` (limit 1–101; F3.12a2 `0045`: `p_variant_ids` en çok 101 aday, verilirse yalnız bunlardan görünür olanlar): sabit kolonlar `product_id, variant_id, packaging_id, seller_id, published_at, name, variant_sku, attributes, brand_name, unit_code, base_qty, min_order_qty, order_multiple, is_available, available_base, image_bucket, image_object_key`. Kategori alt kategorileri kapsar; `gtin` varyant veya ambalaj barkoduyla tam eşleşir; `available_base` aktif depolarda `on_hand − reserved` toplamı (sayılmamışsa null, V6); `p_in_stock` stok moduna göre (`none` hepsi, `availability` işaret, `quantity` ≥ bir satış birimi). Sıra `published_at desc, variant_id desc` (imleç bu ikili).
- `buyer_price_inputs(p_packaging_ids, p_now)` (en çok 101): yalnız `browse_visible_variants` içindeki ambalajlar için `PriceResolver` girdileri: etkin anda geçerli liste fiyatı (atanmış aktif liste ve varsayılan liste; `kind = assigned/default`, ƏDV bilgisi, liste kimliği ve adı yok), **yalnız çağıranın** geçerli müşteri fiyatı (`customer`) ve kademeler (`tier`). Hesap uygulamada `resolvePrice` ile (ADR-0019).
- Okuma için yalnız migrator'a `FOR SELECT` politikaları: `product_variants`, `product_packaging`, `product_visibility`, `product_images`, `price_lists`, `price_list_items`, `tier_prices`, `stock`, `warehouses` (`*_definer_select`); bu tablolar `rls:T,D` olur. `business_has_history` / `business_purge_rows` değişmez (yeni `buyer_id` tablosu yok).

**Ürün arama indeksi (F3.12a2, `0045_product_search.sql`; US-032 AC3, R26, R27; ADR-0011):** Meilisearch `products` indeksi yalnız **aday** varyant bulur; görünürlük, ad, fiyat, stok ve görsel her istekte yine `buyer_visible_products` (`p_variant_ids`) ile veritabanından gelir, bu yüzden indeks geride kalsa da (bağlantı bitti, ürün arşivlendi, kategori pasif) ürün görünmez. Belge = varyant (S1 = A), sabit alanlar: `id` (varyant), `productId`, `sellerId`, `brandId`, `categoryPath` (kategori + üstleri), `names` (ad, her dil), `brand` (marka adı), `sku`, `attributeValues`; fiyat, stok, müşteri, fiyat listesi ve görünürlük kuralı yazılmaz. Metin alanları ve sorgu aynı harf çevirisinden geçer (Kiril → Azerbaycan Latin: "шампунь" → "şampun"). Aranabilir `names`, `brand`, `sku`, `attributeValues`; süzgeç `sellerId` (sunucuda, çağıranın aktif bağlantılarından), `brandId`, `categoryPath`; her kelime eşleşmeli, SKU'da yazım toleransı yok. Belgeleri yalnız iki DEFINER fonksiyon okur, yalnız bağlamsız sistem işleminde (`directory_assert_caller(…, true, false)`; işletme bağlamında 42501): `product_search_documents(p_product_ids)` (en çok 1000; her varyant bir satır, `indexable` = ürün ve varyant `active`; kolonlar `variant_id, product_id, seller_id, indexable, name, brand_id, brand_name, variant_sku, attributes, category_path`) ve `product_search_page(p_after, p_limit)` (`active` ürün kimlikleri, `id` sırasıyla, 1–1000). Outbox `product.search_changed` (yükte yalnız `productId`; ürün düzenleme/durum değişikliği ve Excel güncellemesi) belgeyi yeniden okur: `indexable` ise yazar, değilse siler. Gece tam yeniden indeksleme (`catalog.search_reindex_hour_utc`) ve `pnpm search:reindex` yeni indeksi doldurup takas eder (kilit `lock:catalog:search_reindex`, kirli küme `catalog:search_reindex:dirty`, Müfettiş 15 M1 kalıbı). Marka adı değişikliği gece işinde yansır. `0045` ayrıca sıralama dizinini liste ifadesine uydurur: `products_seller_active_order_idx (seller_id, coalesce(published_at, created_at) DESC) WHERE status = 'active'` (eski `products_seller_active_published_idx` kalktı).

#### `products` (T: `seller_id`)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| seller_id | uuid | | |
| sku | text | not null | |
| name | jsonb | not null, en az bir dil | |
| description | jsonb | null | |
| category_id | uuid | FK | |
| brand_id | uuid | FK, null | |
| base_unit_code | text | FK units | |
| has_expiry | boolean | default false | |
| shelf_life_months | smallint | `has_expiry` ise zorunlu | |
| status | text | `draft` / `active` / `archived` | |

Benzersiz: `(seller_id, lower(sku))` (F3.5a: harf duyarsız).

#### `product_variants` (T)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| product_id | uuid | FK | |
| seller_id | uuid | | |
| sku | text | | |
| attributes | jsonb | | ör. `{"volume_ml": 400}` |
| gtin | text | null | Tüketici birimi barkodu |
| is_available | boolean | default true | Stok modu `availability` |
| status | text | `active` / `archived` | |

Benzersiz: `(seller_id, lower(sku))` (F3.5a: harf duyarsız, arşivliler dahil). İndeks: `(seller_id, gtin)`.

#### `product_packaging` (T)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| variant_id | uuid | FK | |
| seller_id | uuid | | |
| level | text | `unit` / `inner` / `case` / `pallet` | |
| unit_code | text | FK units | ör. `H87`, `XCT` |
| base_qty | numeric(14,3) | > 0 | İçerdiği temel birim sayısı |
| gtin | text | null | |
| weight_g | int | null | |
| dimensions_mm | jsonb | null | `{l, w, h}` |
| is_sales_unit | boolean | | En az biri true |
| min_order_qty | numeric(14,3) | default 1 | Satış biriminde |
| order_multiple | numeric(14,3) | default 1 | |

Benzersiz: `(variant_id, level)`.

#### `product_images` (T) — F3.4a

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| id | uuid | PK | |
| product_id, seller_id | uuid | FK `(product_id, seller_id) → products(id, seller_id)` | |
| file_id | uuid | unique; FK `(seller_id, file_id) → files(owner_business_id, id)` | Aynı işletmenin `product_image` amaçlı `ready` dosyası (servis denetler); bir dosya tek görsel |
| sort_order | smallint | ≥ 0 | Küçükten büyüğe; ilk görsel kapak. Silmede boşluk kalabilir |
| status | text | `processing` / `ready` / `failed` (CHECK) | Worker küçültünce `ready`; çözülemeyen veya piksel sınırını aşan görsel `failed` (R34) |
| created_at, updated_at | timestamptz | | |

Ürün başına en çok `catalog.product_images_max` (8) satır (servis, ürün satırı `FOR UPDATE`). Boyutlar ayrı satır değildir: anahtar `<işletme>/product_image/<fileId>-<200|800|1600>.webp` (public bucket); orijinalin adresi API'de dönmez. RLS: `product_images_tenant` (FOR ALL), `product_images_platform_select`; `app_user` SELECT, INSERT, DELETE, UPDATE (`sort_order`, `status`, `updated_at`). Satır silinince depo nesneleri kalır (temizlik F2.16b önerisi).

#### `product_visibility` (T) — `product_id`, `seller_id`, `price_list_id uuid null`, `region_id uuid null`. Kayıt yoksa ürün tüm bağlı perakendecilere görünür. (F3.3a: yalnız `region_id`. F3.12a, `0044`: `price_list_id` eklendi, `region_id` null olabilir; CHECK `product_visibility_target_check` ikisinden tam biri dolu; bileşik FK `(price_list_id, seller_id) → price_lists(id, seller_id)`; benzersiz `(product_id, price_list_id)`. Kurallar VEYA ile değerlendirilir: perakendecinin bölgesi (V8) veya etkin fiyat listesi (bağlantıya atanmış aktif liste, yoksa varsayılan; kullanıcı kararı S2 = A) bir kurala uyarsa ürün görünür.)

#### `import_jobs` (T) — sahibi `imports` modülü

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| id | uuid | PK | |
| seller_id | uuid | FK businesses | |
| type | text | `products` / `customer_prices` / `stock` | F3.5a `products`; F3.7a `customer_prices`; F3.11c `stock` (stok sayımı) |
| buyer_id | uuid | null; FK businesses; CHECK `(type = 'customer_prices') = (buyer_id is not null)` | F3.7a (S2 = A): `customer_prices` işinin perakendecisi (bir dosya bir müşteri) |
| warehouse_id | uuid | null; bileşik FK `(seller_id, warehouse_id) → warehouses(business_id, id)`; CHECK `(type = 'stock') = (warehouse_id is not null)` | F3.11c (S3 = A): `stock` işinin deposu (bir dosya bir depo) |
| file_id | uuid | tekil; bileşik FK `(seller_id, file_id) → files(owner_business_id, id)` | Bir dosya tek işe bağlanır (`fileId: in_use`) |
| status | text | `uploaded` / `validating` / `preview_ready` / `applying` / `done` / `failed` | state-machines §11 |
| stats | jsonb | nesne | `{insert, update, error, warning, notes[], problems[]}`; `problems` ilk 100 sorunlu satır (`{row, sku, issues[{column, code}]}`), tamamı raporda |
| error_report_file_id | uuid | null; bileşik FK `files` | Önizleme hata/uyarı raporu .xlsx (`purpose: import`, özel depo) |
| result_report_file_id | uuid | null; bileşik FK `files` | F3.5c (US-031 AC3): `done` işin sonuç raporu .xlsx (her satır eklendi / güncellendi / uygulanmadı + neden) |
| failure_code | text | null; yalnız `failed`'da dolu | `FILE_INVALID` / `IMPORT_TOO_MANY_ROWS` / `APPLY_FAILED` / `TIMED_OUT` (F3.5c) / `CONNECTION_INACTIVE` (F3.7a) |
| applied_until_row | integer | null | F3.5c: son uygulanan Excel satırı; 0 = iş alındı, henüz parti bitmedi (yinelenen teslim ikinci kez almaz) |
| can_write_prices | boolean | | İşi açanın `pricing.manage` izni (Mimar S2); yoksa fiyat sütunu yok sayılır + satır uyarısı. F3.5c: iş açılınca değişmez (UPDATE izni yok); onaylayan = işi açan (S1 = A) |
| can_write_stock | boolean | default false | F3.11c (V3): `products` işini açanın varsayılan depoya stok yazma hakkı (`inventory.manage`, kapsamı varsayılan depoyu içerir); yoksa stok sütunu yok sayılır + satır uyarısı `stock_ignored_no_permission`. İş açılınca değişmez (UPDATE izni yok); onayda yeniden denetlenir |
| locale | text | | İstekteki Accept-Language (en çok 200 karakter); rapor metinlerinin dili |
| created_by | uuid | FK users | |
| created_at, updated_at | timestamptz | | Süre dolumu `updated_at` + `imports.preview_ttl_hours` |

F3.5a (`0037_import_jobs.sql`): RLS `import_jobs_tenant` (FOR ALL), `import_jobs_platform_select`; perakendeci erişemez; platform yazamaz (`check-rls` yasak listesi). `app_user` SELECT, INSERT, UPDATE (`status`, `stats`, `error_report_file_id`, `failure_code`, `applied_until_row`, `can_write_prices`, `updated_at`); DELETE yok. SF-08 süre dolumu: migrator sahipli `SECURITY DEFINER` `import_jobs_expire(p_cutoff, p_limit)` yalnız bağlamsız sistem işleminden; süresi dolan `preview_ready` işleri ve bağlı `import` dosya satırlarını (yüklenen dosya + rapor) tek deyimde siler, depo anahtarlarını döner (worker nesneleri sonra siler). Yalnız migrator'a açık politikalar: `import_jobs_definer_select` (SELECT) ve `import_jobs_definer_expire` (DELETE), ikisi de yalnız `preview_ready`; `files_definer_import_delete` (DELETE, yalnız `purpose = 'import'`). Dosya okuması 0021'deki `files_definer_select` ile gelir. Politika kümesi bekçi testiyle sabit (`imports.isolation.test.ts`). İndeksler `(seller_id, created_at)`, `(status, updated_at)`.

F3.5c (`0038_import_apply.sql`): `result_report_file_id` + bileşik FK `import_jobs_result_file_fk`; `failure_code` CHECK'e `TIMED_OUT`; `app_user` UPDATE listesinden `can_write_prices` çıkar, `result_report_file_id` girer. `import_jobs_expire(p_preview_cutoff, p_result_cutoff, p_limit)` artık `imports.result_ttl_days` (30) geçen `done`/`failed` işleri de yüklenen dosya, hata ve sonuç raporuyla siler (S2 = A); sınırlar `now()`'dan sonra olamaz (22023). Yeni DEFINER `import_jobs_time_out(p_cutoff, p_limit)`: `imports.stuck_after_minutes` (60) boyunca ilerlemeyen `uploaded`/`validating`/`applying` işi `failed` + `TIMED_OUT` yapar (`applied_until_row` korunur). Migrator politikaları: `import_jobs_definer_select` (SELECT, bütün durumlar), `import_jobs_definer_expire` (DELETE, `preview_ready`/`done`/`failed`), `import_jobs_definer_time_out` (UPDATE, takılı durumdan yalnız `failed` + `TIMED_OUT`'a).

F3.7a (`0039_customer_prices.sql`): `buyer_id` + CHECK `import_jobs_buyer_check`; `failure_code` CHECK'e `CONNECTION_INACTIVE` (müşteri fiyatı işinin bağlantısı uygulama sırasında bitti). `buyer_id` iş açılınca değişmez (UPDATE izni yok).

F3.11c (`0043_import_stock.sql`; US-039 AC7, kullanıcı kararları S1 = A sayılan toplam, S2 = B, S3 = A): `warehouse_id` + CHECK `import_jobs_warehouse_check` + bileşik FK `import_jobs_warehouse_fk`, `can_write_stock`; `failure_code` CHECK'e `WAREHOUSE_INACTIVE` (depo doğrulamada veya uygulamada pasif). RLS ve GRANT değişmez (iki kolon iş açılınca değişmez). `stock` işi stoğa yalnız `inventory` modülünün `StockImport` kapısıyla yazar: satır başına elle sayımla aynı `StockService.countTx` (`adjustment` hareketi, fark o anki `on_hand`'den, sayılan < `reserved` satır hatası `below_reserved`); şablondaki `current_stock` bugünkü `on_hand`'den farklıysa (sayılmamış = 0) satır uygulanmaz (`stock_changed`, S2 = B). Parti başına depo `FOR SHARE`, varyant kilitleri kimlik sırasıyla. Ürün şablonunun `stock` sütunu (V3): `quantity` → varsayılan depoya aynı sayım, `availability` → `product_variants.is_available` (0 = yok), `none` → yok sayılır (`stock_column_ignored`). Hareket başına audit yok; iş başına `import.applied` (+ `warehouseId`).

### 4.9 `pricing`

#### `price_lists` (T)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| id | uuid | PK; `unique (id, seller_id)` | Bileşik FK hedefi (`price_list_items`, `connections`, `seller_profiles`) |
| seller_id | uuid | FK businesses | |
| name | text | 1–120 karakter | |
| currency_code | char(3) | FK currencies | F3.6a K6: satıcının para birimi (`businesses.currency_code`, boşsa ülkenin varsayılanı) olmalı |
| vat_included | boolean | | |
| vat_rate | numeric(5,2) | 0–100 | Liste düzeyinde tek ƏDV oranı (F3 kararı S2 = A, 2026-11-16); ürün bazında farklı oran gerekirse `products.vat_rate` sonradan eklenir |
| is_default | boolean | Satıcı başına tek (kısmi benzersiz dizin `WHERE is_default`); varsayılan liste `active` olmalı (CHECK) | Satıcının ilk listesi varsayılan olur; `seller_profiles.default_price_list_id` aynı işlemde yazılır (K1) |
| status | text | `active` / `archived` | state-machines §15. Varsayılan liste ve aktif bağlantıya atanmış liste arşivlenemez (K2 = A, K3) |
| created_at, updated_at | timestamptz | | |

RLS: `price_lists_tenant` (FOR ALL), `price_lists_platform_select`; perakendeci erişemez. `app_user` SELECT, INSERT, UPDATE (`name`, `vat_included`, `vat_rate`, `is_default`, `status`, `updated_at`); silme yok. Platform yazamaz (`check-rls` yasak listesi, R39).

#### `price_list_items` (T)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| price_list_id | uuid | FK `(price_list_id, seller_id) → price_lists(id, seller_id)` | |
| seller_id | uuid | | |
| packaging_id | uuid | FK `(packaging_id, seller_id) → product_packaging(id, seller_id)` ON DELETE CASCADE | Fiyat satış birimi başınadır; ambalaj seviyesi silinince fiyatları da silinir (sipariş fiyatı kopyadır) |
| unit_price | numeric(14,4) | ≥ 0 | |
| valid_from | timestamptz | not null | Geleceğe tarihli değişiklik: gün, toptancının `businesses.timezone`'unda 00:00 (US-034 AC6) |
| created_at | timestamptz | | |
| created_by | uuid | null | Yazan kullanıcı |

PK: `(price_list_id, packaging_id, valid_from)`. Geçerli fiyat: `valid_from ≤ now()` olan en büyük `valid_from`. Geçerli olmuş satır değişmez (K5); henüz geçerli olmayan satırın yalnız `unit_price`'ı güncellenir. RLS: `price_list_items_tenant` (FOR ALL), `price_list_items_platform_select`; `app_user` SELECT, INSERT, UPDATE (`unit_price`); silme yok. `connections.price_list_id` ve `seller_profiles.default_price_list_id` F3.6a'da bileşik FK aldı.

#### `customer_prices` (T: `seller_id`)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| seller_id | uuid | FK businesses | |
| buyer_id | uuid | FK businesses | Perakendeci; yalnız aktif bağlantıda yazılır (US-035 AC1, R30) |
| branch_id | uuid | null; bileşik FK `(buyer_id, branch_id) → branches(business_id, id)` | F3.8: null = müşteri fiyatı; dolu = şube fiyatı (yalnız `connections.branch_pricing_enabled` iken uygulanır, P4/P5) |
| packaging_id | uuid | FK `(packaging_id, seller_id) → product_packaging(id, seller_id)` ON DELETE CASCADE | Fiyat satış birimi başınadır (liste satırlarıyla aynı) |
| unit_price | numeric(14,4) | ≥ 0 | |
| valid_from | timestamptz | not null | Gün, toptancının `businesses.timezone`'unda 00:00 veya hemen (F3.6a K4 ile aynı) |
| created_at | timestamptz | | |
| created_by | uuid | null | Yazan kullanıcı |

F3.7a (`0039_customer_prices.sql`): PK `(seller_id, buyer_id, packaging_id, valid_from)`; F3.8 `branch_id`'yi ekleyince benzersizlik `(seller_id, buyer_id, coalesce(branch_id, …), packaging_id, valid_from)` olur. Geçerli fiyat: `valid_from ≤ now()` olan en büyük `valid_from`; geçerli olmuş satırın fiyatı değişmez, henüz geçerli olmayanın `unit_price`'ı güncellenir. Kaldırma (kullanıcı kararı S1 = A): bir ambalajın bu perakendecideki bütün satırları silinir (`DELETE /customer-prices`, audit `customer_price.removed`). Bağlantı biterse satırlar kalır (S3 = A); perakendeci bağlantısızken hiçbir fiyat görmez. RLS: `customer_prices_tenant` (FOR ALL, `seller_id`), `customer_prices_platform_select`; perakendeciye politika yok (alıcı fiyatı yalnız `PriceResolver` üzerinden). `app_user` SELECT, INSERT, UPDATE (`unit_price`), DELETE. Arşiv (R40): `businesses.status` `archived` olunca migrator sahipli DEFINER tetikleyici `businesses_archived_clear_customer_prices` o perakendecinin bütün satırlarını siler (admin arşivi, 180. gün arşivi ve `business_purge_rows` önce `archived` yazar); yalnız migrator'a açık `customer_prices_definer_select` ve `customer_prices_definer_archive` (DELETE) politikaları. İndeks `(packaging_id)` (ambalaj silinince FK kaskadı) ve `(buyer_id)` (arşiv); kiracı sorguları PK önekini `(seller_id, buyer_id, …)` kullanır. F3.7b (`0040_customer_prices_archive_guard.sql`, Müfettiş 30 not 1): arşiv tetikleyicisi silmeden önce perakendecinin aktif bağlantı satırlarını `FOR NO KEY UPDATE` kilitler (yazım bağlantıyı `FOR SHARE` tutar; süren yazım biter, silme onu da görür; kilit sırası her iki yolda bağlantı → fiyat, tablo kilidi yok); migrator sahipli DEFINER `customer_prices_buyer_guard` (BEFORE INSERT) arşivli perakendeciye yazımı `55000` ile reddeder (uç 404, içe aktarma `CONNECTION_INACTIVE`). Excel ile yazılan fiyatlar da parti başına `customer_price.set` audit'i bırakır (`after.importJobId`).

F3.8a (`0047_branch_pricing.sql`; US-036 AC1, kullanıcı kararları S1–S5 = A): PK kalktı, yerine `customer_prices_key` = `UNIQUE NULLS NOT DISTINCT (seller_id, buyer_id, branch_id, packaging_id, valid_from)`; kiracı sorguları bu önekle. Müşteri fiyatı sorguları `branch_id IS NULL`, şube fiyatı sorguları `branch_id = …` ile süzer. Şube fiyatı `PUT /customer-prices` + `branchId` ile yazılır (plan hakkı `feature.branch_pricing`, aktif bağlantı, perakendecinin aktif şubesi, bağlantıda anahtar açık); anahtar kapanınca satırlar silinmez, yok sayılır. Audit `branch_price.set` / `branch_price.removed` (`branchId` ile). Arşiv tetikleyicisi bütün satırları (şube fiyatları dahil) siler.

#### `branch_discounts` (T: `seller_id`)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| id | uuid | PK | |
| seller_id | uuid | FK businesses | |
| buyer_id | uuid | FK businesses | Perakendeci; yalnız aktif bağlantıda yazılır (R30) |
| branch_id | uuid | bileşik FK `(buyer_id, branch_id) → branches(business_id, id)` | |
| target | text | `all` / `brand` / `category` | CHECK: `brand` ↔ yalnız `brand_id`, `category` ↔ yalnız `category_id`, `all` ↔ ikisi boş |
| brand_id, category_id | uuid | null; FK brands / categories | Kategori kuralı alt kategorileri kapsar (S2 = A) |
| percent | numeric(5,2) | 0 < x ≤ 100 | |
| valid_from | timestamptz | not null | Hemen veya ileri gün 00:00 (toptancının saat dilimi) |
| valid_to | timestamptz | null; `> valid_from` | Hariç sınır: son günün ertesi 00:00; null = süresiz (S4 = A) |
| created_at, updated_at | timestamptz | | |
| created_by | uuid | null | |

F3.8a (`0047_branch_pricing.sql`; US-036 AC2, D3, ADR-0019): `branch_discounts_rule_key` = `UNIQUE NULLS NOT DISTINCT (seller_id, buyer_id, branch_id, target, brand_id, category_id)` (aynı şube + hedef için tek kural). Şube fiyatı anahtarından bağımsızdır (D3). Uygulama: `branch_discount_matches(p_seller, p_buyer, p_branch, p_packaging_ids, p_now)` (SECURITY INVOKER, çağıranın politikalarıyla; satıcı açıklaması ve `buyer_price_inputs` aynı tanımı kullanır) şubeye `p_now` anında uyan her kuralın yüzdesini döner (hedef `all`, ürünün markası veya kategorisi ya da üst kategorileri); en büyüğü uygulanır, toplanmaz (S1 = A); kademeden sonra (`PriceResolver`). RLS: `branch_discounts_tenant` (FOR ALL, `seller_id`), `branch_discounts_platform_select`; perakendeciye politika yok; yalnız migrator'a açık `branch_discounts_definer_select` ve `branch_discounts_definer_archive`. `app_user` SELECT, INSERT, DELETE, UPDATE (`percent`, `valid_to`, `updated_at`). Arşiv (R40): migrator sahipli DEFINER tetikleyici `businesses_archived_clear_branch_discounts` (0040 ile aynı kilit sırası); arşivli perakendeciye yazım `customer_prices_buyer_guard` fonksiyonunu kullanan `branch_discounts_buyer_guard` ile `55000`. İndeks `(buyer_id)`. Plan hakkı `feature.branch_pricing` yazımda (S3 = A); hak kaybında var olan kurallar çalışır, yalnız oluşturma ve değiştirme kapanır, kaldırma serbest (S5 = A). Audit `branch_discount.created/updated/removed`.

**Şube okuması (R31):** `branches` sınıfı `rls:T,D`; yalnız migrator'a açık `branches_definer_select`. `connection_buyer_branches(p_buyer_id)` (migrator sahipli DEFINER, `directory_assert_caller` ile onaylı aktif toptancı) yalnız çağıranın **aktif bağlantısı** olan perakendecinin şubelerinden `id, name, region_id, status` döner. `buyer_price_inputs(p_packaging_ids, p_now, p_branch_id DEFAULT NULL)`: şube çağıranın aktif şubesi değilse yok sayılır; yeni türler `branch` (bağlantıda anahtar açıkken) ve `branch_discount` (`discount_percent`).

#### `tier_prices` (T: `seller_id`)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| seller_id | uuid | PK parçası; FK businesses | |
| packaging_id | uuid | PK parçası; bileşik FK `(packaging_id, seller_id)` → `product_packaging(id, seller_id)` ON DELETE CASCADE | Satış birimi (ambalaj seviyesi) |
| min_qty | numeric(14,3) | PK parçası; `> 1` | Satış birimi cinsinden eşik; miktar eşiğe eşitse uygulanır (P7) |
| discount_percent | numeric(5,2) | `> 0` ve `< 100` | |
| created_at | timestamptz | default now() | |
| created_by | uuid | null | |

F3.9 (`0041_tier_prices.sql`; US-037 AC1, ADR-0019): PK `(seller_id, packaging_id, min_qty)` (ambalaj tek satıcıya ait olduğundan `(packaging_id, min_qty)` benzersizliğini de verir; FK kaskadı PK önekini kullanır). Kademe ambalaj seviyesinin **bütün** perakendecilerine uygulanır (`buyer_id` yok; arşiv tetikleyicisi gerekmez) ve `PriceResolver`'da seçilen fiyatın (müşteri fiyatı, atanmış liste, varsayılan liste) üzerine, şube indiriminden önce gelir; miktarın ulaştığı en büyük eşik seçilir. Tarih yok: hemen geçerli. Kurallar (kullanıcı kararı S2 = A, servis + şema): eşik tekrarsız, eşik büyüdükçe indirim büyür; ambalaj başına en çok `pricing.tier_max_per_packaging` (5) kademe. `PUT /tier-prices` ambalajın bütün satırlarını siler ve yeniden yazar (ambalaj satırı `FOR NO KEY UPDATE`; eşzamanlı yazımlar sıralanır); audit `tier_price.set` (önceki ve yeni kademeler). RLS: `tier_prices_tenant` (FOR ALL, `seller_id`), `tier_prices_platform_select`; perakendeciye politika yok. `app_user` SELECT, INSERT, DELETE (UPDATE yok).

F3.10 (migration yok; US-038, ADR-0018): `seller_profiles.stock_mode` satıcı profili PATCH'iyle `none` / `availability` yazılır (`quantity` F3.11a'da iki adımlı geçişle, S5 = B). `product_variants.is_available` yalnız `inventory` modülünde (`PUT /variants/{id}/availability`) ve yalnız mod `availability` iken yazılır; mod değişince işaret silinmez, `none` / `quantity` modunda yok sayılır. Ürün düzenlemesi işarete dokunmaz.

### 4.10 `inventory`

#### `stock` (T)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| seller_id | uuid | PK parçası; FK businesses | |
| warehouse_id | uuid | PK parçası; bileşik FK `(seller_id, warehouse_id)` → `warehouses(business_id, id)` | Yalnızca kendi deposu |
| variant_id | uuid | PK parçası; bileşik FK `(variant_id, seller_id)` → `product_variants(id, seller_id)` | Yalnızca kendi varyantı; `id` yok |
| on_hand | numeric(14,3) | ≥ 0 | Temel birimde (F3.11a K1) |
| reserved | numeric(14,3) | ≥ 0, ≤ on_hand | Rezervasyon F4.4 |
| low_threshold | numeric(14,3) | null | Temel birimde satır eşiği; doluysa "az qalan" kuralında önceliklidir. Kullanıcı kararı S1 = A (F3.11b): yazılmaz, eşik `seller_profiles.low_stock_display_threshold` |
| updated_at | timestamptz | | Son hareketin anı |

#### `stock_movements` (T, yalnızca ekleme)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| id | uuid | PK | |
| seller_id | uuid | bileşik FK `(seller_id, warehouse_id, variant_id)` → `stock` | |
| warehouse_id | uuid | | |
| variant_id | uuid | | |
| type | text | `receipt` / `reserve` / `release` / `ship` / `return` / `adjustment` | F3.11a yalnız `receipt`, `adjustment` yazar |
| on_hand_delta | numeric(14,3) | `receipt`: > 0 | `adjustment`: sayılan − on_hand; 0 yalnız satırın ilk sayımında |
| reserved_delta | numeric(14,3) | default 0; `receipt` / `adjustment`: = 0 | |
| order_id | uuid | null; bileşik FK `(order_id, seller_id)` → `orders (id, seller_id)` | F4.4a: `reserve`, `release`, `ship` |
| lot_no | text | null, ≤ 64 | D24 |
| expiry_date | date | null | |
| note | text | null, ≤ 500 | |
| created_by | uuid | null; FK users | |
| created_at | timestamptz | | `Clock` |

İndeks: `(seller_id, warehouse_id, variant_id, created_at)`; F4.4a: `(seller_id, order_id) WHERE order_id IS NOT NULL`.

F4.5 (`0053_order_cancel.sql`, #113 Müfettiş N1): `stock_movements_order_guard` (BEFORE INSERT, `order_id` doluysa): hareket siparişin durumuna bağlı: `reserve` yalnız `submitted`, `release` yalnız `approved`/`preparing`, `ship` yalnız `approved`/`preparing`/`ready_to_ship` (aksi `23514`; F5.1 `ship`'i daraltır); siparişsiz `reserve`/`release`/`ship` F4.4a CHECK'leriyle zaten yasak.

F3.11a (`0042_stock.sql`; US-039 AC1, AC7, ADR-0018, R35, R36, R39). **Stok yalnızca hareketle değişir ve bu veritabanında zorlanır:** `stock_movements` BEFORE INSERT tetikleyicisi `stock_movements_apply` (migrator sahipli `SECURITY DEFINER`, D6) stok satırını ekler veya `on_hand += on_hand_delta`, `reserved += reserved_delta` ile günceller; CHECK ihlali (`on_hand < 0`, `reserved > on_hand`) hareketi de geri alır. `app_user`: `stock` yalnız SELECT (INSERT / UPDATE / DELETE yok), `stock_movements` SELECT + INSERT (UPDATE / DELETE yok). RLS: `stock_tenant`, `stock_movements_tenant` (FOR ALL, `seller_id`; tetikleyici aynı kiracı ayarıyla çalışır), `*_platform_select`; platform yazma politikası yok (`check-rls` yasak listesi), perakendeciye politika yok (gösterim F3.12a'da). Eşzamanlılık: `StockService` her hareketten önce varyant satırını `FOR NO KEY UPDATE` kilitler (aynı varyantın hareketleri sıralanır; sayım farkı taze sayıdan hesaplanır). Sayım düzeltmesi (kullanıcı kararı S1 = A): kullanıcı sayılan **toplamı** girer, `on_hand_delta = sayılan − on_hand`; fark 0 ise hareket yazılmaz (yalnız satırın ilk sayımı 0 ise 0 farklı hareket satırı açar: varyant "sayıldı" olur); sayılan < `reserved` ise `409 STOCK_INSUFFICIENT`. Hareket başına audit yazılmaz (hareket kaydı kendisi izdir, F3.11a K2).

Miktarlı moda geçiş (S5 = B, iki adım; yeni kolon yok): stok her modda yazılabilir (hazırlık), yalnız `quantity` modunda gösterimde ve siparişte kullanılır. İkinci adım `POST /api/v1/stock-mode/quantity` (`inventory` modülü, `business.manage`) `seller_profiles.stock_mode = quantity` yazar; aktif bir depoda stok satırı olmayan satılabilir varyant (varyant ve ürün arşivli değil) varsa ve `confirmUncounted` verilmemişse `409 STOCK_UNCOUNTED_VARIANTS` (`details.uncountedCount`; kullanıcı kararı S2 = A: onayla açılır, sayılmamış varyant "Stokta yok"). `quantity` modundan `PATCH /business/seller-profile` ile çıkış serbesttir; stok satırları saklanır (F3.11a K3). Kullanıcı kararı S6 = A: rezervasyon varken de çıkış serbesttir; açık siparişler kendi hareketleriyle kapanır (`release`/`ship` siparişin `reserve` toplamına bakar, moda bakmaz).

**F4.4a (`0051_order_approval.sql`; US-039 AC2–AC5, US-043).** Sipariş hareketleri CHECK ile biçimlenir: `reserve` → `on_hand_delta = 0`, `reserved_delta > 0`, `order_id` dolu; `release` → `on_hand_delta = 0`, `reserved_delta < 0`, `order_id` dolu; `ship` → `on_hand_delta < 0`, `reserved_delta = on_hand_delta`, `order_id` dolu. Rezervasyon yalnız `quantity` modunda ve siparişin `fulfillment_warehouse_id` deposundan (S3 = A, toptancının varsayılan deposu); depo `FOR SHARE`, varyantlar id sırasıyla `FOR NO KEY UPDATE` kilitlenir (kilitlenme yok), satılabilir = `on_hand − reserved` taze okunur; yetmeyen satır varsa hiç hareket yazılmaz (`409 STOCK_INSUFFICIENT`). `release` ve `ship` siparişin depo/varyant başına kalan rezervasyonunu (Σ `reserved_delta` > 0) kapatır; rezervasyon yoksa hareket yazmaz.

**F5.2a (`0056_delivery_proofs.sql`; S2 = B, R58).** CHECK `stock_movements_return_check`: `return` → `on_hand_delta > 0`, `reserved_delta = 0`, `order_id` dolu. Siparişli `return` yalnız yoldaki siparişin toptancı iptalinde yazılır: `stock_movements_order_guard` sipariş `shipped`, teslimatı `in_transit` ve en az bir `delivery_attempts` kaydı arar; depo/varyant başına toplam `return` siparişin `ship` toplamını (mutlak değer) aşamaz (çift iade yok). Hareket sipariş güncellenmeden önce yazılır (F4.5 `release` sırası). `release` artık `ready_to_ship` siparişte de kabul edilir (kargocu atanmış ama yola çıkmamış siparişin iptali).

**F5.5 (`0057_manual_carrier.sql`; R58, Müfettiş #122).** `stock_movements_order_guard`: `ship` `ready_to_ship` siparişte ya da `preparing` siparişte **yalnız** siparişin `manual_carrier` + `in_transit` teslimatı varken (teslimatsız ve `own_courier` teslimatlı `preparing` siparişte `23514`). Sıra: teslimat INSERT → stok `ship` → sipariş `shipped`. `return`: `manual_carrier` `in_transit` teslimatlı `shipped` siparişte deneme kaydı aranmaz (K2 = A); çift iade toplamı denetimi aynı.

### 4.11 `cart`

#### `carts` (T: `buyer_id`)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| id | uuid | PK | UUIDv7 |
| buyer_id | uuid | FK businesses | |
| branch_id | uuid | unique; bileşik FK `(buyer_id, branch_id)` → `branches (business_id, id)` | Şube başına tek sepet |
| status | text | `open` / `pending_approval` | |
| submitted_by_user_id | uuid | null; FK users | F4.2a |
| submitted_at | timestamptz | null | F4.2a |
| return_note | text | null, ≤ 500 | F4.2a |
| created_at, updated_at | timestamptz | | `Clock` |

#### `cart_items` (T)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| id | uuid | PK | UUIDv7 |
| cart_id | uuid | bileşik FK `(cart_id, buyer_id)` → `carts`, ON DELETE CASCADE | |
| buyer_id | uuid | | |
| seller_id | uuid | FK businesses; bileşik FK `(packaging_id, seller_id)` → `product_packaging`, ON DELETE CASCADE | |
| packaging_id | uuid | | Görünür varyantın satış birimi (V2) |
| qty | numeric(14,3) | > 0 | Satış biriminde |
| last_seen_unit_price | numeric(14,4) | null, ≥ 0 | V5: satır yazıldığında görülen son birim fiyat; **fiyat değildir** |
| added_by_user_id | uuid | FK users | İlk ekleyen |
| created_at, updated_at | timestamptz | | `Clock` |

Benzersiz: `(cart_id, packaging_id)`.

**F4.1a (`0048_cart.sql`; US-040, ADR-0015, R42, R50, R52).** RLS ENABLE + FORCE, `rls:T`: `carts_tenant`, `cart_items_tenant` (FOR ALL, `buyer_id = app.business_id`), `*_platform_select` (platform yalnız okur; check-rls yasak listesi), yalnız migrator'a `*_definer_select` ve `*_definer_archive` (DELETE). Toptancıya politika yoktur: satıcı sepeti göremez. `app_user`: `carts` SELECT + INSERT, UPDATE yalnız `status`, `submitted_*`, `return_note`, `updated_at` (sepet silinmez); `cart_items` SELECT + INSERT + DELETE, UPDATE yalnız `qty`, `last_seen_unit_price`, `added_by_user_id`, `updated_at` (ambalaj ve satıcı değişmez). **Sepete fiyat yazılmaz** (F4 §6 madde 1): fiyat her okumada `PriceResolver` ile (perakendeci portu `BROWSE_PRICE_PORT`, satır miktarıyla kademe, V3) hesaplanır. Kullanıcı kararı V5 (kolon): `priceChanged` = güncel son birim fiyat ≠ `last_seen_unit_price`; satır yazılınca (PUT) yenilenir, okuma (GET) veriye yazmaz; F4.3a gönderimde sıfırlar.

DEFINER fonksiyonları (migrator sahipli, `connection_assert_buyer_caller`, `search_path = pg_catalog, public, pg_temp`, PUBLIC EXECUTE yok, app_user EXECUTE): `buyer_cart_packagings(p_packaging_ids uuid[])` (≤ 500) — görünürlüğün tek tanımı `browse_visible_variants` ile görünür varyantın **satış birimi** ambalajları `is_visible = true` (ad, SKU, birim, ondalık izni, katlar, var/yok, aktif depoların satılabilir toplamı); görünmeyen ambalaj yalnız çağıranın kendi sepetinde varsa `is_visible = false` (yalnız ad ve SKU; "artık alınamaz" satırı). `buyer_cart_sellers(p_seller_ids uuid[])` (≤ 500) — yalnız çağıranla bağlantı kaydı olan satıcılar: ad, para birimi, stok modu, "Son X" eşiği, `min_order_amount`, `connection_active` (aktif bağlantı + aktif onaylı satıcı), aktif bağlantının `credit_limit`'i.

Arşiv ve silme (R40, R52): `businesses_archived_clear_carts` tetikleyicisi (favori deseni) arşivlenen perakendecinin kalemlerini ve sepetlerini siler; `business_purge_rows` sepet tablolarını şubelerden önce siler. Kullanıcı kararı S7 = A: `cart.edit`, `cart.submit`, `cart.approve`, `orders.cancel_own`, `orders.confirm_delivery` `all` kapsamı da alır; migration perakendeci İşletme Admini şablonuna ve var olan admin rollerine `all` ile ekler, rol `permissions_version` artar.

#### `cart_approvals` (T: `buyer_id`)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| id | uuid | PK | UUIDv7 |
| cart_id | uuid | bileşik FK `(cart_id, buyer_id)` → `carts`, ON DELETE CASCADE | |
| buyer_id | uuid | | |
| branch_id | uuid | bileşik FK `(buyer_id, branch_id)` → `branches (business_id, id)` | |
| action | text | `submitted` / `approved` / `returned` | |
| user_id | uuid | FK users | İşlemi yapan |
| note | text | null, ≤ 500 | Yalnız `returned` |
| order_ids | uuid[] | default `{}` | `approved`: oluşan siparişler |
| created_at | timestamptz | | `Clock` |

İndeks: `(cart_id, created_at)`.

**F4.2a (`0050_cart_approvals.sql`; US-041, SF-04, state-machines §6, R50).** RLS ENABLE + FORCE, `rls:T`: `cart_approvals_tenant` (FOR ALL, `buyer_id = app.business_id`), `cart_approvals_platform_select` (platform yalnız okur), yalnız migrator'a `*_definer_select` ve `*_definer_archive`. Toptancıya politika yok. `app_user`: SELECT + INSERT (yalnız ekleme; UPDATE / DELETE yok). Sepet silinince (0048 arşiv tetikleyicisi, `business_purge_rows`) cascade ile silinir; fonksiyonlar değişmez. `carts` kolon eki yok: `submitted_by_user_id`, `submitted_at` onaya gönderimde dolar, onay ve geri göndermede silinir; `return_note` geri göndermede yazılır, sonraki gönderimde silinir. Onay bildiriminin alıcıları (US-054) aynı işletmenin aktif üyelerinden rolünde `cart.approve` kapsamı `all` olanlar ve `branch` olup bu şubeye bağlı olanlar (gönderen hariç); kiracı bağlamında `memberships` + `role_permissions` okunur, DEFINER gerekmez.

### 4.12 `orders`

#### `seller_sequences` (T) — `seller_id`, `kind ('order')`, `year smallint`, `next_value int`; PK `(seller_id, kind, year)`

F4.3a (V7): satıcı yalnız kendi satırlarını okur (`seller_sequences_tenant` SELECT); `app_user`'a yalnız SELECT. Numara yalnız DEFINER `order_next_number(p_seller_id uuid, p_now timestamptz)` ile alınır: çağıran onaylı perakendeci (`connection_assert_buyer_caller`) ve satıcıyla **aktif** bağlantısı olmalı; yıl satıcının saat diliminde (`businesses.timezone`); `INSERT … ON CONFLICT DO UPDATE … RETURNING` (satır kilidi, eşzamanlı gönderimde numara tekil; boşluksuz olması şart değil); dönüş `YYYY-NNNNNN`.

#### `orders` (P)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| number | text | unique `(seller_id, number)` | ör. `2026-000123` |
| seller_id | uuid | | |
| buyer_id | uuid | | |
| branch_id | uuid | | |
| connection_id | uuid | | |
| cart_id | uuid | null | |
| currency_code | char(3) | | |
| language_code | char(2) | | Belge dili |
| status | text | bkz. [state-machines.md](state-machines.md) §3 | |
| vat_included | boolean | | |
| subtotal | numeric(14,2) | | |
| discount_total | numeric(14,2) | | |
| vat_total | numeric(14,2) | | |
| total | numeric(14,2) | | |
| payment_term_days | int | | Bağlantıdan kopya |
| delivery_snapshot | jsonb | | 🔒 Şube adresi, konum, iletişim adı ve telefonu |
| submitted_by_user_id | uuid | | Siparişi gönderen; onaylanan sepette onaya gönderen (F4.2b K1) |
| branch_approved_by_user_id | uuid | null | Şube onayını veren (onay veya onaylayıcının kendi gönderimi); onay gerekmeyen gönderimde null |
| created_by_seller_user_id | uuid | null | US-061 |
| seller_decided_by_user_id | uuid | null | |
| submitted_at | timestamptz | | |
| approved_at | timestamptz | null | |
| shipped_at | timestamptz | null | |
| delivered_at | timestamptz | null | Kesinleşme anı |
| auto_confirmed | boolean | default false | KPI-05 |
| cancelled_at | timestamptz | null | |
| reject_reason | text | null | |
| einvoice_number | text | null | US-053 AC2 |
| id, created_at, updated_at | uuid, timestamptz | | UUIDv7; `Clock` |

İndeks: `(seller_id, status, submitted_at DESC)`, `(buyer_id, status, submitted_at DESC)`, `(branch_id, submitted_at DESC)`.

**F4.3a (`0049_orders.sql`; US-042, ADR-0015, R43–R46, R52, R53).** `rls:P`, ENABLE + FORCE. Politikalar: `orders_party_select` (`seller_id` veya `buyer_id` = `app.business_id`), `orders_buyer_insert` (`buyer_id` = bağlam), `orders_platform_select` (platform yalnız okur; check-rls yasak listesi), migrator'a `orders_definer_select` ve `orders_definer_archive` (UPDATE; yalnız arşiv tetikleyicisi). `app_user`: SELECT + INSERT; **UPDATE politikası ve kolon izni F4.4a'da** (onay, red, hazırlık). Bileşik FK'ler: `(buyer_id, branch_id)` → `branches (business_id, id)`; `connection_id` → `connections`; benzersiz `(seller_id, number)` ve `(id, seller_id, buyer_id)` (satır FK hedefi). CHECK: durum listesi (state-machines §3), tutarlar ≥ 0, `language_code` ve `currency_code` biçimi.
`orders_guard` (BEFORE INSERT OR UPDATE): eklemede bağlam = alıcı; `status = 'submitted'`; `connection_id` bu çiftin **aktif** bağlantısı; şube alıcının **aktif** şubesi; satıcı kararı, onay, sevk, teslim, iptal, red, e-qaimə alanları boş; `created_by_seller_user_id` boş (US-061 kapsam dışı). Güncellemede arşiv tetikleyicisinin (migrator) `delivery_snapshot` değişikliği geçer; F4.4a geçişleri aşağıda.
`delivery_snapshot` (🔒, K2 = A kullanıcı kararı 2026-12-06): `{branchName, addressLine, regionId, geoLat, geoLng, contactName, contactPhone}`; iletişim = siparişi gönderen kullanıcının adı ve telefonu. Log, outbox ve audit'e girmez. `businesses_archived_strip_order_contacts` (DEFINER tetikleyici): perakendeci arşivlenince siparişlerinden `contactName` ve `contactPhone` silinir, adres ve konum kalır (R52, NFR-64).
**F4.4a (`0051_order_approval.sql`; US-043, SF-05).** Yeni kolon `fulfillment_warehouse_id uuid null`: bileşik FK `(seller_id, fulfillment_warehouse_id)` → `warehouses (business_id, id)`; onayda toptancının varsayılan deposu yazılır (her stok modunda; eklemede boş). Depo açmamış toptancı miktarsız modda depo boş onaylar (Müfettiş #113 M1); miktarlı modda depo şart. `orders_seller_update` politikası (`seller_id = app.business_id`); `app_user` UPDATE yalnız `status`, `approved_at`, `seller_decided_by_user_id`, `reject_reason`, `subtotal`, `discount_total`, `vat_total`, `total`, `fulfillment_warehouse_id`, `updated_at`. Benzersiz `(id, seller_id)` (hareket ve değişiklik FK hedefi). `orders_guard` güncelleme dalı (bağlam = satıcı, `app.user_id` dolu; karar dışı kolon değişmez): `submitted → approved` (`approved_at` dolu, karar veren = çağıran, red gerekçesi boş, `subtotal`/`vat_total`/`total` artmaz; `discount_total` yalnız bilgi alanıdır, 4 haneli fiyat yuvarlamasında artabilir, M2), `submitted → rejected` (gerekçe kırpılmış 1–500, karar veren = çağıran, onay ve depo boş, toplamlar aynı), `approved → preparing` (yalnız `status`, `updated_at`); başka geçiş 23514. Toplamlar onaylanan miktarla yeniden hesaplanır (`order-totals.ts`; birim fiyat, kademe ve indirim yüzdesi sabit kalır, F4.4a T1).
Alıcılar: DEFINER `order_decision_recipients(p_order_id uuid)` (US-054 "Sipariş onaylandı/değişti/reddedildi"): yalnız siparişin satıcısı çağırır, yalnız `approved`/`rejected` sipariş; perakendecinin aktif üyelerinden gönderen ve `cart.approve` kapsamı `all` ya da bu şubede `branch` olanlar; yalnız kullanıcı kimliği döner.
**F4.5 (`0053_order_cancel.sql`; US-025 AC2–AC4).** Kolon yok. `orders_buyer_update` politikası; `app_user`'a ek kolon izni `UPDATE (cancelled_at)` (satıcının `status`, `updated_at` izni F4.4a'dan). `orders_guard` iptal dalı: yalnız `status`, `cancelled_at`, `updated_at` değişir ve `cancelled_at` dolu (`23514`); alıcı bağlamı yalnız `submitted → cancelled`, satıcı yalnız `approved`/`preparing → cancelled`, migrator yalnız bağlantısı `cancelled` olan `submitted` siparişi (`42501`). DEFINER'lar (migrator sahipli, `search_path` sabit, PUBLIC'ten alınmış, `app_user`'a verilmiş): `connection_cancel_assert_caller` (bağlantı `cancelled`; çağıran taraf ya da platform arşivi), `connection_cancel_submitted_orders(p_connection_id, p_order_ids, p_history_ids, p_now)` (siparişleri `FOR UPDATE` kilitler, `cancelled` + sistem geçmişi), `connection_cancel_clear_cart(p_connection_id, p_now)` (çiftin aktif bağlantısı yoksa o toptancının sepet kalemlerini siler; boşalan `pending_approval` sepet `open`, gönderen alanları boş; migrator'a `carts_definer_update`), `order_cancel_recipients(p_order_id)` (STABLE; iptal edilmiş sipariş; çağıran alıcıysa satıcının `orders.approve` üyeleri, satıcıysa gönderen + şubenin `cart.approve` onaylayıcıları). Bunlar `ConnectionCancelledHandler` uygulamalarından (sepet, sipariş) bağlantı iptali işleminin içinde çağrılır.

**F4.6a (`0052_order_views.sql`; tablo değişikliği yok).** DEFINER `order_party_names(p_business_ids uuid[])`: sipariş listesi/detayındaki taraf ünvanları (`id`, `legal_name`); yalnız işletme bağlamında (platform ve bağlamsız `42501`), yalnız çağıranın kendisi ve çağıranla en az bir ortak siparişi olan işletmeler; en çok 100 kimlik (`22023`). `buyer_visible_products` `p_purchased_branch uuid` parametresi alır (V11 "daha önce aldıklarım"): doluysa yalnız çağıran perakendecinin o şubesinin `approved` ve sonraki durumdaki siparişlerinde `qty_approved > 0` satırı olan varyantlar. Okuma kapsamı servis katmanında (`orders.view`): satıcı `all` / `assigned` (`connections.sales_rep_membership_id`) / `warehouse` (`fulfillment_warehouse_id` = üyenin deposu; F4.6a K1 = A), alıcı `all` / `branch`; `mine` = `submitted_by_user_id`.
"Geçmiş": `business_has_history` ve `dormant_eligible` `orders` satırını sayar (US-027 AC5: siparişli perakendeci kalıcı silinmez, arşivlenir).

#### `order_items` (P)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| order_id | uuid | | |
| seller_id, buyer_id | uuid | | RLS için |
| variant_id | uuid | | |
| packaging_id | uuid | | |
| name_snapshot | jsonb | | Tüm dillerde ad |
| unit_code | text | | |
| base_qty_per_unit | numeric(14,3) | | |
| qty_ordered | numeric(14,3) | | |
| qty_approved | numeric(14,3) | null | Toptancı onayında |
| qty_delivered | numeric(14,3) | null | F5.4: itiraz kabulünde teslim edilen miktar (yalnız azalan satır) |
| unit_price | numeric(14,4) | | |
| price_source | text | `branch_price` / `customer_price` / `price_list` / `default_list` | |
| tier_discount_pct | numeric(5,2) | default 0 | |
| branch_discount_pct | numeric(5,2) | default 0 | |
| line_total | numeric(14,2) | | |
| vat_rate | numeric(5,2) | | |
| lot_no | text | null | |
| expiry_date | date | null | |
| base_unit_price | numeric(14,4) | ≥ 0 | F4.3a: indirimler öncesi birim fiyat (`ResolvedPrice.unitPrice`); `orders.discount_total` buradan |
| vat_included | boolean | | F4.3a: fiyat listesinin KDV dahil bilgisi (V4) |
| id, created_at | uuid, timestamptz | | |

**F4.3a.** `rls:P`, ENABLE + FORCE; `order_items_party_select`, `order_items_buyer_insert`, `order_items_platform_select`. Bileşik FK `(order_id, seller_id, buyer_id)` → `orders (id, seller_id, buyer_id)` (satır siparişle aynı taraflarda); `(packaging_id, seller_id)` → `product_packaging (id, seller_id)` ve `(variant_id, seller_id)` → `product_variants (id, seller_id)` (ON DELETE yok: sipariş geçmişi ambalajın silinmesini engeller). CHECK: `qty_ordered > 0`, `qty_approved` null veya 0 ≤ `qty_approved` ≤ `qty_ordered`, fiyat ve tutarlar ≥ 0, yüzdeler 0–100, `price_source` listesi. `order_items_guard` (BEFORE INSERT): bağlam = alıcı, sipariş `submitted` ve siparişin durum geçmişi henüz yok (satırlar ve toplam tek işlemde). `app_user`: SELECT + INSERT; F4.4a: `order_items_seller_update` politikası ve UPDATE yalnız `qty_approved`, `lot_no`, `expiry_date`; `order_items_update_guard` (BEFORE UPDATE): bağlam = satıcı, sipariş `submitted`, `qty_approved` bir kez yazılır, lot 1–64. F5.4 (`0060_dispute_resolution.sql`): `qty_delivered` (CHECK null ya da `qty_approved` dolu ve 0 ≤ `qty_delivered` ≤ `qty_approved`); UPDATE izni yalnız bu kolona da açılır; bekçi dalı: satıcı kullanıcısı, yalnız bu kolon değişir, bir kez yazılır, `qty_approved`'dan küçük, sipariş `disputed` ve açık itiraz var. Toplam kaynağı tek: `order_totals_from_items(order_id)` (SQL, çağıran yetkisiyle; miktar = `coalesce(qty_delivered, qty_approved, qty_ordered)`) ve `@b2b/shared` `orderTotals` (aynı kural; API ve web önizlemesi bunu kullanır). Benzersiz `(id, order_id)`. Satır tutarı ve sipariş toplamları sunucuda `PriceResolver` çıktısından hesaplanır (`cart-totals.ts`; satır 2 hane yarım yukarı; `subtotal` = Σ net, `vat_total` = Σ KDV, `total` = Σ brüt, `discount_total` = Σ (`base_unit_price` − `unit_price`) × miktar, 2 hane); istemciden gelmez.

#### `order_item_changes` (P) — `order_item_id`, `order_id`, `seller_id`, `buyer_id`, `old_qty`, `new_qty`, `reason`, `user_id`

F4.4a: `id`, `created_at` eklenir; `reason` null, ≤ 500. `rls:P`, ENABLE + FORCE; `order_item_changes_party_select`, `order_item_changes_seller_insert`, `order_item_changes_platform_select` (check-rls yasak listesi). `app_user` yalnız SELECT + INSERT (yalnız ekleme). FK `(order_item_id, order_id)` → `order_items (id, order_id)`, `(order_id, seller_id, buyer_id)` → `orders`, `user_id` → `users`. `order_item_changes_guard` (BEFORE INSERT): satıcı kendi adına yazar (`user_id = app.user_id`), sipariş `submitted`, `old_qty = qty_ordered`, `new_qty = qty_approved`. Kısmi onayda değişen her satır için bir kayıt. F5.4: `kind text not null default 'approval'` CHECK (`approval`, `dispute`); `dispute` dalı: açık itirazlı `disputed` sipariş, `old_qty = qty_approved`, `new_qty = qty_delivered`, satır başına tek `dispute` kaydı; `reason` serbest metin (itiraz çözümünde boş; not `disputes.resolution_note`'ta). Sipariş detayındaki satır gerekçesi yalnız `approval` kayıtlarından.

#### `order_status_history` (P, yalnızca ekleme) — `order_id`, `seller_id`, `buyer_id`, `from_status`, `to_status`, `actor_user_id null`, `actor_type (user/system)`, `note`

F4.3a: `id`, `created_at` eklenir. `rls:P`, ENABLE + FORCE; `order_status_history_party_select`, `order_status_history_party_insert` (taraflardan biri), `order_status_history_platform_select`. `app_user`'a yalnız SELECT + INSERT (UPDATE/DELETE yok, NFR yalnız ekleme). Bileşik FK `(order_id, seller_id, buyer_id)` → `orders`. `order_status_history_guard` (BEFORE INSERT): `to_status` siparişin güncel durumu, `from_status` null ise `to_status = 'submitted'`, ekleyen alıcı ve sipariş başına bir kez; F4.4a: `from_status` dolu kayıtta `from_status` son kaydın `to_status`'u olmalı ve çift `(submitted, approved)`, `(submitted, rejected)`, `(approved, preparing)` biri; yazan satıcı, `actor_user_id = app.user_id` (F4.5 iptal geçişlerini ekler). Durum yalnız `OrderStateMachine` ile değişir.

F4.5 (`0053_order_cancel.sql`): `order_status_history_guard` iptal çiftlerini ekler: `(submitted, cancelled)` alıcı kullanıcısı ya da sistem (yalnız migrator sahipli DEFINER, `actor_user_id` boş, bağlantı `cancelled`); `(approved|preparing, cancelled)` satıcı kullanıcısı ve `note` 1–500 zorunlu. Migrator'a `order_status_history_definer_insert`.

F5.1a (`0055_deliveries.sql`): `orders_guard` iki geçişi ekler: `preparing → ready_to_ship` (yalnız `status`, `updated_at`; `assigned` teslimat şart) ve `ready_to_ship → shipped` (yalnız `status`, `shipped_at` dolu, `updated_at`; teslimat `in_transit` ve yazan kargocunun kullanıcısı). `app_user`'a `UPDATE (shipped_at)`. `order_status_history_guard` çiftleri `(preparing, ready_to_ship)`, `(ready_to_ship, shipped)` ekler (yazan satıcı bağlamındaki kullanıcı) ve alıcı iptalinde `(submitted, cancelled)` için `note` 1–500 zorunlu olur (#117 L1). `stock_movements_order_guard`: `ship` yalnız `preparing`/`ready_to_ship` (R58; `approved`'da artık yok). `order_decision_recipients` `shipped` siparişi de kabul eder (olay `order.shipped`).

F5.2a (`0056_delivery_proofs.sql`): `orders_guard` üç geçiş ekler: `shipped → delivered_pending_confirmation` (yalnız `status`, `updated_at`; teslimat `delivered_pending` ve yazan kargocunun kullanıcısı), `ready_to_ship → cancelled` ve `shipped → cancelled` (satıcı iptali, yalnız `status`, `cancelled_at`, `updated_at`; teslimat önce `cancelled` olmalı). `order_status_history_guard` çiftleri `(shipped, delivered_pending_confirmation)` (satıcı bağlamında kargocu), `(ready_to_ship, cancelled)` ve `(shipped, cancelled)` (satıcı, gerekçe `note` 1–500 zorunlu) ekler. Teslim anı `deliveries.delivered_at`'tadır; `orders.delivered_at` F5.3a'da (perakendeci onayı) dolar.

F5.3a (`0059_delivery_confirmation.sql`; US-048, Mimar E1): `app_user`'a ek `UPDATE (delivered_at, auto_confirmed)`. `orders_guard` **alıcı** dalı: `delivered_pending_confirmation → delivered` yalnız `status`, `delivered_at`, `auto_confirmed`, `updated_at` değişir ve teslimat `confirmed` olmalı; kullanıcı boşsa (sistem) `auto_confirmed = true` ve teslimatın `auto_confirm_at < now()` (aksi `42501`); kişi `auto_confirmed` işaretleyemez (`23514`). `delivered_pending_confirmation → disputed` kullanıcı ister, yalnız `status` değişir, teslimat `disputed` olmalı. `order_status_history_guard`: alıcı bağlamında `(dpc, delivered)` ve `(dpc, disputed)` aktör = `app.user_id`; kullanıcısız alıcı bağlamında `(dpc, delivered)` aktör boş (sistem), sipariş `auto_confirmed`.

F5.5 (`0057_manual_carrier.sql`): `orders_guard` `preparing → shipped` ekler (yalnız `status`, `shipped_at` dolu, `updated_at`; siparişin `manual_carrier` `in_transit` teslimatı var) ve `shipped → delivered_pending_confirmation`'a dış kargo dalı (teslimat `manual_carrier` `delivered_pending`, `seller_delivered` kanıtını yazan çağıran). `order_status_history_guard` satıcı çiftlerine `(preparing, shipped)` eklenir.

DEFINER `order_submitted_recipients(p_order_id uuid)` (US-054 "Yeni sipariş"): siparişin satıcısında `orders.approve` izinli rolü olan aktif üyeler; yalnız siparişin alıcısı (`connection_assert_buyer_caller`) çağırır, yalnız `submitted` sipariş; yalnız kullanıcı kimliği döner.

#### `favorites` (T: `buyer_id`) — `buyer_id`, `user_id`, `product_id`, `created_at`; PK `(buyer_id, user_id, product_id)`

F3.14 (US-045 AC2). Favori kullanıcıya ve işletmeye özeldir: RLS `buyer_id = app.business_id` **ve** `user_id = app.user_id` (aynı işletmenin başka üyesi görmez); PK `buyer_id` içerir, iki perakendecide üye olan kullanıcının favorileri karışmaz. Ürün düzeyindedir (ürünün her çeşidi birlikte işaretlenir). Satır yalnız `buyer_product_visible` (DEFINER) doğruysa yazılır; liste `buyer_visible_products(..., p_favorites_only)` ile süzülür, bu yüzden bağlantısı biten toptancının veya yayından kalkan ürünün favorisi görünmez ama silinmez (S1 = A). Sınır yok (S2 = A). FK: `products` ve `users` ON DELETE CASCADE. Perakendeci arşivlenince satırlar silinir (`businesses_archived_clear_favorites`, R40). Platform yalnız okur.

### 4.13 `delivery`

#### `deliveries` (P)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| order_id | uuid | unique | |
| seller_id, buyer_id | uuid | | |
| provider | text | `own_courier` / `manual_carrier` | |
| courier_membership_id | uuid | null | |
| carrier_name | text | null | |
| tracking_no | text | null | |
| status | text | bkz. [state-machines.md](state-machines.md) §4 | |
| assigned_at | timestamptz | | |
| departed_at | timestamptz | null | |
| delivered_at | timestamptz | null | "Teslim ettim" anı |
| auto_confirm_at | timestamptz | null | sunucu kayıt anı + `delivery.auto_confirm_hours` (F5.3a) |
| confirmed_at | timestamptz | null | F5.3a'da yazılmaz (onay anı `orders.delivered_at`) |
| location_mismatch | boolean | default false | |
| assigned_by | uuid | null | F5.2a: son atayan kullanıcı (teslim edilemedi bildirimi) |
| confirm_reminder_at | timestamptz | null | F5.3a (K1 = A): kayıt anı + `delivery.confirm_reminder_hours`; süre otomatik onaydan kısa değilse boş |
| confirm_reminder_sent_at | timestamptz | null | F5.3a: hatırlatma işaretlendi (bir kez) |

İndeks: `(auto_confirm_at) WHERE status = 'delivered_pending'`, `(courier_membership_id, status)`.

F5.1a (`0055_deliveries.sql`): `id`, `created_at`, `updated_at` eklenir. CHECK: `provider` ∈ (`own_courier`, `manual_carrier`), `status` ∈ (`assigned`, `in_transit`, `delivered_pending`, `confirmed`, `disputed`, `resolved`); `own_courier` → `courier_membership_id` dolu. Ek indeksler: `(seller_id, status, assigned_at)`, `(buyer_id)`. Bileşik FK `(order_id, seller_id, buyer_id)` → `orders`; `(seller_id, courier_membership_id)` → `memberships(business_id, id)` (kargocu satıcının ekibinden, S7 = A). `rls:P`, ENABLE + FORCE; `deliveries_party_select` (taraflardan biri), `deliveries_seller_insert` / `deliveries_seller_update` (yalnız satıcı), `deliveries_platform_select`, `deliveries_definer_select` (migrator). `app_user`'a SELECT + INSERT ve yalnız `UPDATE (courier_membership_id, status, assigned_at, departed_at, updated_at)`; DELETE yok. `deliveries_guard` (BEFORE INSERT/UPDATE): bağlam satıcı ve kullanıcı dolu; INSERT yalnız `own_courier` + `assigned`, sipariş `preparing`, kargocu uygun; `assigned → assigned` yalnız kargocu değişir, sipariş `ready_to_ship`; `assigned → in_transit` yalnız `departed_at`, sipariş `ready_to_ship` ve yazan atanmış kargocunun kullanıcısı (aksi `42501`); başka geçiş `23514` (F5.2a ve sonrası genişletir). Uygun kargocu = aktif üyelik ve rolünde `delivery.update_own`.

DEFINER'lar (migrator sahipli, `search_path` sabit, yalnız `app_user`): `delivery_courier_user(p_seller_id, p_membership_id)` uygun kargocunun kullanıcı kimliği (bağlam o satıcı olmalı); `delivery_couriers()` çağıran satıcının uygun kargocuları (`membership_id`, `user_id`, `full_name`; telefon yok); `delivery_courier_names(p_delivery_ids uuid[])` çağıranın taraf olduğu teslimatların kargocu adı (en çok 100 kimlik, aksi `22023`). Platform bağlamı `42501`.

F5.2a (`0056_delivery_proofs.sql`; US-047, S2 = B, Mimar V5–V8, E2, E3): `status` CHECK'e `cancelled` eklenir (state-machines §4: `assigned → cancelled`, `in_transit → cancelled`, sipariş iptaliyle aynı işlemde). Yeni kolon `assigned_by` (atayan kullanıcı; INSERT ve yeniden atamada `app.user_id` olmalı; F5.1a satırlarında boş). Benzersiz `(id, seller_id, buyer_id)` (kanıt/deneme FK'sı için). `app_user`'a ek `UPDATE (delivered_at, auto_confirm_at, location_mismatch, assigned_by)`. `deliveries_guard` dalları: `in_transit → delivered_pending` (yalnız `status`, `delivered_at` dolu, `auto_confirm_at` dolu, `location_mismatch`, `updated_at`; siparişin `courier_delivered` kanıtı var; yazan kargocu; sipariş `shipped`); `assigned → cancelled` (sipariş `ready_to_ship`) ve `in_transit → cancelled` (sipariş `shipped`, en az bir deneme) yalnız `status`, `updated_at` değişir, yazan satıcının kullanıcısı. `delivered_at` kayıtlı teslim anıdır (çevrimdışıysa istemcinin bildirdiği; sunucu en çok `delivery.offline_max_age_hours` geri, `delivery.client_clock_skew_minutes` ileri kabul eder); `auto_confirm_at = delivered_at + delivery.auto_confirm_hours` (V8). Sunucu kayıt anı `delivery_proofs.created_at`'tadır (E3). `delivery_courier_user` artık kullanıcı hesabının da `active` olmasını ister (Müfettiş #122 N4).

F5.5 (`0057_manual_carrier.sql`; US-049; kullanıcı kararları K1 = A, K2 = A; Mimar E1–E4): CHECK `deliveries_manual_carrier_check`: `manual_carrier` → `carrier_name` ve `tracking_no` dolu (kırpılmış, 1–100 karakter), `courier_membership_id` boş. Firma ve takip no yalnız INSERT'te yazılır (UPDATE izni yok; biçim denetimi yok, aynı takip no iki siparişte serbest). `deliveries_guard` dalları: INSERT `manual_carrier` yalnız `in_transit`, `departed_at` dolu, teslim/onay alanları boş, sipariş `preparing`, `assigned_by` çağıran; `in_transit → delivered_pending` `manual_carrier`'da yazan satıcı kullanıcısı ve kanıt `seller_delivered` (kanıtı yazan çağıran), `location_mismatch` false; `in_transit → cancelled` `manual_carrier`'da deneme şartı yok (K2 = A). `own_courier` dalları değişmez; `assigned` durumu `manual_carrier`'da yoktur. İki taraf da firma ve takip noyu görür (K1 = A).

#### `delivery_attempts` (P) — F5.2a

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| id | uuid | PK | |
| delivery_id | uuid | | |
| seller_id, buyer_id | uuid | | Bileşik FK `(delivery_id, seller_id, buyer_id)` → `deliveries` |
| reason | text | `closed` / `not_reachable` / `refused` / `address_wrong` / `other` | US-047 AC4 |
| note | text | null, 1–500 | |
| geo_lat, geo_lng | numeric(9,6) | null, ikisi birlikte | 🔒 Log/outbox/audit'e girmez (R61) |
| user_id | uuid | | Yazan kargocu |
| created_at | timestamptz | | `Clock` |

İndeks `(delivery_id, created_at)`. Yalnız ekleme (UPDATE/DELETE izni yok).

#### `delivery_proofs` (P)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| delivery_id | uuid | | |
| seller_id, buyer_id | uuid | | |
| kind | text | `courier_delivered` / `buyer_confirmed` / `auto_confirmed` / `buyer_disputed` | |
| file_id | uuid | null | Fotoğraf |
| geo_lat, geo_lng | numeric(9,6) | null | |
| distance_m | int | null | Şubeye uzaklık |
| user_id | uuid | null | |
| reported_at | timestamptz | | F5.2a: bildirilen teslim anı (`deliveries.delivered_at` ile aynı) |
| created_at | timestamptz | | F5.2a: sunucu kayıt anı (`Clock`; E3) |

F5.2a (`0056_delivery_proofs.sql`): `id` PK; `kind` CHECK dört değer (F5.2a yalnız `courier_delivered` yazar); bileşik FK `(delivery_id, seller_id, buyer_id)` → `deliveries`, `(seller_id, file_id)` → `files(owner_business_id, id)` (fotoğraf toptancının dosyası); konum çifti birlikte; `distance_m ≥ 0`; benzersiz `(delivery_id) WHERE kind = 'courier_delivered'` (tek teslim kanıtı). F5.5: `kind` CHECK'e `seller_delivered` eklenir (dış kargoda toptancının "Teslim edildi" kaydı; dosya, konum, mesafe boş; `user_id` diyen kullanıcı, `reported_at` sunucu zamanı); benzersiz indeks `delivery_proofs_delivered_uq` `(delivery_id) WHERE kind IN ('courier_delivered', 'seller_delivered')` olur (teslimat başına tek teslim kanıtı). Bekçi: `courier_delivered` yalnız `own_courier` teslimatta; `seller_delivered` yalnız `manual_carrier` `in_transit` teslimatta, yazan satıcının aktif üyesi. 🔒 Konum log/outbox/audit'e girmez; mesafe ve uyuşmazlık yalnız toptancıya döner (V7).

**Kanıt ve deneme RLS (P, F5.2a):** iki tablo `rls:P`, ENABLE + FORCE; `*_party_select` (taraflardan biri), `*_seller_insert` (yalnız satıcı), `*_platform_select`, `*_definer_select` (migrator); `app_user` yalnız SELECT + INSERT (UPDATE/DELETE yok). INSERT bekçileri `delivery_proofs_guard` / `delivery_attempts_guard`: bağlam satıcı, teslimat `in_transit`, yazan teslimatın kargocusu (`user_id = app.user_id`), taraflar teslimatla aynı; kanıtta dosya varsa `delivery_photo`, `ready`. DEFINER'lar: `delivery_proof_file_ref(p_delivery_id)` teslim kanıtı fotoğrafının nesnesi (`bucket`, `object_key`), yalnız çağıran teslimatın tarafıysa (F4.7 `document_file_ref` kalıbı; adı genel, F5.3a itiraz fotoğrafı için `kind` süzgeciyle genişler); `delivery_failed_recipients(p_delivery_id)` toptancının `orders.approve` yetkilileri + `assigned_by` (aktif üyelik); `order_confirm_recipients(p_order_id)` "onaylayın" alıcıları (şubenin `cart.approve` onaylayıcıları, kapsam dahil; gönderen değil, E6). Platform bağlamı `42501`.

F5.3a (`0059_delivery_confirmation.sql`; US-048, R62, R63; Mimar E1, ONAYLA şartları 1–2; K1 = A). `auto_confirm_at` artık **sunucu kayıt anından** hesaplanır (`delivered_at` çevrimdışı bildirilen an olarak kalır; vade ondan, S9 = A). Kolonlar `confirm_reminder_at`, `confirm_reminder_sent_at`; indeks `deliveries_confirm_reminder_idx (confirm_reminder_at) WHERE status = 'delivered_pending' AND confirm_reminder_sent_at IS NULL`. `app_user`'a ek `UPDATE (confirm_reminder_at)` (hatırlatma işareti yalnız DEFINER yazar). Politikalar: `deliveries_buyer_update` (alıcı bağlamı), `deliveries_definer_update` (migrator). `deliveries_guard` yeni dallar: **alıcı** yalnız `delivered_pending → confirmed | disputed`, yalnız `status`, `updated_at`, sipariş hâlâ `delivered_pending_confirmation` (aksi `23514`); kullanıcı boşsa (otomatik onay, aktör sistem) yalnız `confirmed` ve yalnız `auto_confirm_at < now()` (aksi `42501`; erken sahte otomatik onay DB'de reddedilir). **migrator** (DEFINER) yalnız `confirm_reminder_sent_at` boş → dolu, teslimat `delivered_pending`. "Teslim ettim" dalında `confirm_reminder_at` yazılabilir ve `auto_confirm_at`'ten küçük olmalı; INSERT'te iki hatırlatma kolonu boş.

DEFINER'lar (F5.3a): `delivery_due_auto_confirms(p_now, p_limit, p_exclude uuid[])` yalnız bağlamsız (sistem) işlemde süresi dolan `delivered_pending` teslimatların sipariş/çift kimliklerini döner (salt okuma; limit 1–1000, aksi `22023`); `delivery_claim_confirm_reminders(p_now, p_limit)` zamanı gelen hatırlatmaları `FOR UPDATE SKIP LOCKED` ile işaretler ve şube onaylayıcılarını (şubede `cart.approve`, kapsam dahil) kalan saatle döner (iki iş kopyası aynı hatırlatmayı iki kez alamaz); `dispute_file_ref(p_order_id)` siparişin son itiraz fotoğrafının nesnesi, yalnız taraflara; `delivery_failed_recipients` artık **alıcı** bağlamında da çağrılabilir (onay ve itiraz bildirimi alıcı bağlamında yazılır; alıcılar yine toptancının yetkilileri + atayan).

#### `disputes` (P)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| delivery_id, order_id | uuid | | |
| seller_id, buyer_id | uuid | | |
| type | text | `missing` / `damaged` / `not_received` | |
| description | text | | |
| file_id | uuid | null | |
| status | text | `open` / `accepted` / `rejected` | |
| resolution_note | text | null | |
| resolved_by | uuid | null | |
| resolved_at | timestamptz | null | |
| opened_by | uuid | | F5.3a: itirazı açan perakendeci kullanıcısı |

F5.3a (`0059_delivery_confirmation.sql`; US-048 AC2, V11). `id`, `created_at`, `updated_at` eklenir. CHECK: tür ve durum listeleri, `description` kırpılmış 1–1000, `resolution_note` boş ya da 1–1000. Bileşik FK `(delivery_id, seller_id, buyer_id)` → `deliveries`, `(order_id, seller_id, buyer_id)` → `orders`, `(buyer_id, file_id)` → `files(owner_business_id, id)` (fotoğraf perakendecinin dosyası); `opened_by` → `users`. İndeksler: `(order_id)`, `(seller_id, status)`, `(buyer_id)`; benzersiz `disputes_order_open_uq (order_id) WHERE status = 'open'`. `rls:P`, ENABLE + FORCE; `disputes_party_select`, `disputes_buyer_insert` (yalnız alıcı), `disputes_platform_select`, `disputes_definer_select` (migrator). `app_user` yalnız SELECT + INSERT (çözüm F5.4'te). `disputes_guard` (BEFORE INSERT): bağlam alıcı ve `opened_by = app.user_id` (aksi `42501`); `open` doğar, çözüm alanları boş; sipariş ve teslimat aynı işlemde `disputed` olmuş; dosya varsa alıcının `dispute_photo`, `ready` dosyası (aksi `23514`). 🔒 Açıklama log/outbox/audit'e girmez (yalnız bu tabloda ve sipariş detayında).

F5.4 (`0060_dispute_resolution.sql`; US-048 AC4). `disputes_seller_update` politikası; `app_user` UPDATE yalnız `status`, `resolution_note`, `resolved_by`, `resolved_at`, `updated_at`. `disputes_update_guard` (BEFORE UPDATE): bağlam satıcı ve `resolved_by = app.user_id` (aksi `42501`); `open` → `accepted`/`rejected` bir kez; not zorunlu (kırpılmış 1–1000, K1 = A); diğer kolonlar değişmez; sipariş ve teslimat `disputed`; ret satır miktarı yazılmamış, kabulde en az bir `qty_delivered` (aksi `23514`). Sıra (tek işlem): sipariş → teslimat → itiraz kilidi → (kabulde) `qty_delivered` + `order_item_changes(kind = dispute)` → itiraz → teslimat `resolved` → sipariş `delivered` (kabulde toplamlar `order_totals_from_items` ile eşit, en çok eski toplam; retde toplam değişmez) + geçmiş (aktör satıcı) → `order_delivered` borcu (tutar yeni toplam, vade `ledger_order_due_date`) → `order.dispute_resolved`. Stok değişmez (S4 = A). 🔒 Çözüm notu log/outbox/audit'e girmez.

**F5.4 DEFINER'lar** (migrator sahibi, `search_path` sabit, PUBLIC'ten REVOKE, `app_user`'a GRANT; değer döndürmeyenler yalnız outbox yazar, yük yalnız kimlik + kod): `ledger_order_due_date(order_id) → date` (taraf denetimi; bildirilen teslim günü satıcı saat diliminde + `payment_term_days`; `ledger_entries_guard` `order_delivered` vadesini buna kilitler, #129 a); `delivery_notify_seller_staff(delivery_id, type, code)` (yalnız `order.delivered` [`buyer`/`system`] ve `order.disputed` [itiraz türü], aksi `22023`; çağıran teslimatın alıcısı, aksi `42501`; teslimat `confirmed`/`disputed`, aksi `23514`; alıcı bağlamında toptancı personel kimliği dönmez, #129 b); `order_notify_dispute_resolved(order_id, decision)` (yalnız satıcı bağlamı; alıcıda itirazı açan + `cart.approve` şube onaylayıcıları). `delivery_failed_recipients` alıcı bağlamında artık `42501`. `delivery_due_auto_confirms` `auto_confirm_at < least(p_now, now())` (#129 c).

**`delivery_proofs` notu (F5.3a, Mimar E5):** `buyer_confirmed`, `auto_confirmed`, `dispute_photo` kanıt türleri CHECK'te kalır ama F5.3a'da **kullanılmaz**; onay ve itiraz kanıt satırı yazmaz (onay `orders` + `order_status_history`, itiraz `disputes`).

### 4.14 `ledger`

#### `ledger_entries` (P, yalnızca ekleme)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| seller_id, buyer_id | uuid | | |
| currency_code | char(3) | | |
| type | text | `order_delivered` / `payment` / `adjustment` / `reversal` / `opening_balance` | |
| debit | numeric(14,2) | ≥ 0 | |
| credit | numeric(14,2) | ≥ 0 | |
| order_id | uuid | null | |
| payment_id | uuid | null | |
| reverses_entry_id | uuid | null | |
| due_date | date | null | Teslim + vade |
| posted_at | timestamptz | | |
| created_by | uuid | null | |
| note | text | null | F5.6a: gerekçe (1–500 karakter, kırpılmış) |

Kısıt: `(debit > 0) <> (credit > 0)` (tam olarak biri). Benzersiz: `(order_id) WHERE type = 'order_delivered'`. İndeks: `(seller_id, buyer_id, currency_code, posted_at)`. Bakiye saklanmaz; sorguyla hesaplanır.

**F5.6a (`0058_ledger.sql`; US-050, ADR-0020, R63–R65, R68; kararlar S5 = A, S6 = A, K1 = A, K2 = A).** Ek kolonlar: `id` (PK, UUIDv7), `note`, `created_at`. FK `seller_id`, `buyer_id` → `businesses`; `reverses_entry_id` → `ledger_entries(id)`; `order_id` → `orders(id)`. CHECK: tür listesi, `currency_code ~ '^[A-Z]{3}$'`, `seller_id <> buyer_id`, `debit >= 0`, `credit >= 0`, tam olarak biri > 0, `note` boş ya da 1–500 ve kırpılmış, `reversal` ⇔ `reverses_entry_id` dolu. Benzersiz ek: `ledger_entries_opening_uq (seller_id, buyer_id, currency_code) WHERE type = 'opening_balance'` (çift + para birimi başına tek açılış), `ledger_entries_reverses_uq (reverses_entry_id)` (bir kayıt en çok bir kez ters çevrilir). `due_date`: açılışta isteğe bağlı (K1 = A); boş borç kayıt günü (satıcının saat diliminde) vadeli sayılır.

`rls:P`, ENABLE + FORCE; `ledger_entries_party_select` (taraf), `ledger_entries_seller_insert` (`seller_id = app.business_id`), `ledger_entries_platform_select`, `ledger_entries_definer_select` (migrator). `app_user`: **yalnız SELECT, INSERT**; UPDATE/DELETE izni yok (ADR-0020, US-050 AC4, NFR-68). Platform yazamaz (§1.1 listesi).

Bekçiler (ikinci savunma; birinci `LedgerService`): `ledger_entries_guard` (BEFORE INSERT): bağlam satıcı (`seller_id = app.business_id`, platform değil), `created_by = app.user_id`; çiftin en az bir `connections` kaydı var (iptal dahil; `connections` çift başına tekil olmadığından bileşik FK yok); `opening_balance` / `adjustment` / `reversal` gerekçeli; `reversal` → hedef aynı çift ve para birimi, hedef `reversal` değil, borç↔alacak yer değiştirmiş ve tutar eşit; `order_delivered` ve `payment` bu adımda `23514` (F5.3a / F5.7a açar). `ledger_entries_immutable` (BEFORE UPDATE OR DELETE): her zaman `42501` (yetkili rol için de).

**F5.3a (`0059_delivery_confirmation.sql`; US-048 AC1, AC3; R63; Mimar E1, E6).** Teslim borcu siparişin **alıcı** bağlamında yazılır (perakendeci onayı ve otomatik onay aynı yol). Politika `ledger_entries_buyer_order_insert` (`buyer_id = app.business_id AND type = 'order_delivered'`). `ledger_entries_guard` yeniden yazılır: platform ya da bağlamsız `42501`; `order_delivered` → bağlam çiftin satıcısı ya da alıcısı, sipariş çift ve para birimiyle eşleşir ve `delivered`, `debit = orders.total`, `credit = 0`, `due_date` dolu, `note`/`payment_id`/`reverses_entry_id` boş, `created_by = app.user_id` (boş yalnız `orders.auto_confirmed` ise); diğer türler satıcı bağlamı ister, `payment` hâlâ `23514` (F5.7a). Ertelenmiş kısıt tetikleyicisi `orders_delivered_ledger` (`AFTER UPDATE OF status`, `DEFERRABLE INITIALLY DEFERRED`, sipariş `delivered`'a geçerken): toplamı `> 0` olan siparişin `order_delivered` kaydı yoksa commit'te `23514`; **toplamı 0 olan sipariş borçsuz kapanır** (E6; tutar `> 0` CHECK'i nedeniyle kayıt yazılmaz). Vade = `deliveries.delivered_at` günü satıcının saat diliminde + `orders.payment_term_days` (S9 = A).

**F5.7a (`0061_payments.sql`; US-051).** FK `payment_id` → `payments(id)`; benzersiz `ledger_entries_payment_uq (payment_id) WHERE type = 'payment'` (ödeme başına tek alacak). `ledger_entries_guard` `payment` dalı açılır: satıcı bağlamı, `created_by = app.user_id`; ödeme var, aynı çift ve para birimi, `status = 'posted'`; `credit = amount`, `debit = 0`; `due_date`, `order_id`, `reverses_entry_id`, `note` boş. Ödeme `posted` olurken aynı işlemde yazılır (`payments_posted_ledger` ertelenmiş kısıtı tersini denetler). `reversal` hedefi `payment` olabilir (kural değişmez).

`business_has_history` ve `dormant_eligible` `ledger_entries`'i (alıcı) sayar; `business_purge_rows` cari satırını silmez (geçmişi olan işletme kalıcı silinmez, arşivlenir; R40, R64).

DEFINER `ledger_counterparties(p_ids uuid[])` (yalnız işletme bağlamı): çağıranla karşı taraf arasında en az bir bağlantı kaydı varsa karşı tarafın `legal_name`'i, satıcının `timezone`'u ve çiftin **son** bağlantısının (`started_at` en yeni) `status`, `payment_term_days`, `sales_rep_membership_id`'si (alıcı satıcının `businesses` satırını RLS ile göremez). `connection_counterpart_admins` K2 bildirim alıcıları için kullanılır.

#### `payments` (P)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| seller_id, buyer_id | uuid | | |
| currency_code | char(3) | | |
| amount | numeric(14,2) | > 0 | |
| method | text | `cash` / `bank_transfer` / `card` | |
| received_at | timestamptz | | |
| status | text | `pending_review` / `posted` / `rejected` | |
| entered_by_user_id | uuid | | |
| reviewed_by_user_id | uuid | null | |
| reviewed_at | timestamptz | null | F5.7a |
| review_note | text | null | F5.7a: red/onay notu (V14), 1–500, kırpılmış |
| delivery_id | uuid | null | Kapıda tahsilat |
| provider | text | default `manual` | İleride ödeme sağlayıcısı (D1) |
| note | text | null | 1–500, kırpılmış |

**F5.7a (`0061_payments.sql`; US-051, state-machines §7; R64, R66–R68; S3 = A, K1 = A; Mimar M1–M3, E1–E9, C1–C3).** Ek kolonlar: `id` (PK, UUIDv7), `reviewed_at`, `review_note`, `created_at`, `updated_at`. CHECK: yöntem ve durum listeleri, `amount > 0`, `currency_code ~ '^[A-Z]{3}$'`, `seller_id <> buyer_id`, `provider = 'manual'`, `note` / `review_note` boş ya da 1–500 ve kırpılmış, `delivery_id` doluysa `method = 'cash'`, inceleme alanları (`reviewed_by_user_id`, `reviewed_at`) birlikte dolu ya da boş. FK: `seller_id`, `buyer_id` → `businesses`; `entered_by_user_id`, `reviewed_by_user_id` → `users`; `delivery_id` → `deliveries(id)`. Benzersiz `payments_delivery_uq (delivery_id) WHERE delivery_id IS NOT NULL` (teslimat başına tek kapıda tahsilat; R66'nın DB savunması). İndeksler `(seller_id, status, received_at)`, `(buyer_id, status)`.

`rls:P`, ENABLE + FORCE; `payments_party_select` (`seller_id = app.business_id OR (buyer_id = app.business_id AND status = 'posted')`; alıcı onay bekleyen ve reddedileni görmez, E3), `payments_seller_insert`, `payments_seller_update` (satıcı), `payments_platform_select`, `payments_definer_select` (migrator). `app_user`: SELECT, INSERT, UPDATE yalnız `status`, `reviewed_by_user_id`, `reviewed_at`, `review_note`, `updated_at`; DELETE yok. Platform yazamaz (§1.1).

Bekçiler (ikinci savunma; birinci `PaymentsService`): `payments_guard` (BEFORE INSERT): bağlam satıcı (`seller_id = app.business_id`, platform/bağlamsız `42501`), `entered_by_user_id = app.user_id` (`42501`); çiftin en az bir bağlantı kaydı (iptal dahil, R68); `posted` ya da `pending_review` doğar; inceleme alanları boş; `delivery_id` doluysa teslimat bu çiftin `own_courier` + `in_transit` teslimatı, kargocusu çağıran (`delivery_courier_user`), para birimi siparişinki (M1) ve doğuş `posted` — aksi `23514`. `payments_update_guard` (BEFORE UPDATE): bağlam satıcı ve `reviewed_by_user_id = app.user_id` (`42501`); yalnız `pending_review → posted | rejected`, bir kez; inceleyen girenden farklı (M2, `42501`); `reviewed_at` dolu; diğer kolonlar değişmez (`23514`). `payments_no_delete` (BEFORE DELETE / TRUNCATE): her zaman `42501`.

Ertelenmiş kısıtlar (C1; `DEFERRABLE INITIALLY DEFERRED` constraint trigger, 0059 `orders_delivered_ledger` kalıbı): `payments_posted_ledger` — `posted` doğan ya da `posted`'a geçen ödemenin commit'te tam bir `payment` cari kaydı olmalı (aynı çift, para birimi, `credit = amount`); `payments_delivery_cash` — `delivery_id` dolu ödemenin commit'te `courier_cash` satırı olmalı. Aksi `23514`.

`business_has_history` ve `dormant_eligible` `payments`'ı (alıcı) sayar; `business_purge_rows` ödeme ve kargocu nakdine dokunmaz (geçmişi olan arşivlenir; R40, R64). 🔒 `note` / `review_note` log, audit ve outbox'a girmez.

Yanlış `posted` ödeme silinmez ve değiştirilmez: düzeltme `POST /ledger/adjustments` (borç, gerekçeli; C3, state-machines §7). Ödeme `posted` kalır; düzeltme kargocu nakdine dokunmaz.

#### `courier_cash` (T: `seller_id`)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| seller_id | uuid | | |
| courier_membership_id | uuid | | Teslimatın kargocusu |
| payment_id | uuid | unique | Kapıda tahsilat ödemesi |
| delivery_id | uuid | | F5.7a |
| buyer_id | uuid | | F5.7a (liste ve süzgeç) |
| amount | numeric(14,2) | > 0 | |
| currency_code | char(3) | | |
| status | text | `held` / `handed_over` | |
| handed_over_at | timestamptz | null | |
| confirmed_by | uuid | null | Teslim alan kullanıcı |

F5.7a (US-051 AC2, AC3). Ek kolonlar `id` (PK, UUIDv7), `created_at`, `updated_at`. CHECK: durum listesi, `amount > 0`, para birimi biçimi, `handed_over` ⇔ `handed_over_at` ve `confirmed_by` dolu. FK `(seller_id, courier_membership_id)` → `memberships(business_id, id)`; `payment_id` → `payments(id)`; `delivery_id` → `deliveries(id)`; `buyer_id` → `businesses`; `confirmed_by` → `users`. İndeks `(seller_id, status, courier_membership_id)`. `rls:T`, ENABLE + FORCE; `courier_cash_tenant` (`seller_id = app.business_id`), `courier_cash_definer_select` (migrator). `app_user`: SELECT, INSERT, UPDATE yalnız `status`, `handed_over_at`, `confirmed_by`, `updated_at`; DELETE yok. Platform yazamaz (§1.1). `courier_cash_guard` (BEFORE INSERT): satıcı bağlamı; ödeme aynı satıcının `posted` kapıda tahsilatı, tutar/para birimi/alıcı/teslimat ödemeyle eşit, kargocu teslimatın kargocusu; `held` doğar. `courier_cash_update_guard`: yalnız `held → handed_over` bir kez, `confirmed_by = app.user_id`; diğer kolonlar değişmez. DELETE / TRUNCATE `42501`.

### 4.15 `documents`

#### `documents` (P)

| Alan | Tip | Kısıt | Not |
| --- | --- | --- | --- |
| seller_id, buyer_id | uuid | | |
| type | text | `order_document` / `statement` | |
| order_id | uuid | null | |
| period_from, period_to | date | null | Ekstre |
| language_code | char(2) | | |
| file_id | uuid | null | |
| status | text | `pending` / `ready` / `failed` | |

**F4.7 (`0054_documents.sql`; US-044, R53, NFR-16, NFR-68).** Ek kolonlar: `id` (PK), `content_hash char(64)` (PDF'e giren içerik modelinin SHA-256'sı, küçük harf onaltılık), `requested_by_user_id` (FK `users`; ilk isteyen; onay olayındaki ön üretimde onaylayan), `failure_code text null` (`RENDER_FAILED` / `STORAGE_FAILED`), `created_at`, `updated_at`. FK `(order_id, seller_id, buyer_id)` → `orders`, `file_id` → `files`. Kurallar: `type = 'order_document'` ise `order_id` dolu; `status = 'ready'` ⇔ `file_id` dolu; `failed` ⇔ `failure_code` dolu. Benzersiz `documents_order_content_uq (order_id, language_code, content_hash) WHERE type = 'order_document'`: aynı sipariş, dil ve içerik tek belge (aynı istek yeniden üretmez, eşzamanlı ikinci istek aynı satırı bulur); içerik değişince (lot, miktar, ünvan, VÖEN) yeni satır.

`rls:P`, ENABLE + FORCE; `documents_party_select`, `documents_party_insert`, `documents_party_update` (taraf `seller_id` veya `buyer_id` = `app.business_id`), `documents_platform_select`, `documents_definer_select` (migrator). `app_user`: SELECT, INSERT, yalnız `status, file_id, failure_code, updated_at` kolonlarında UPDATE; DELETE yok (ticari kayıt, NFR-68; `business_purge_rows`'a girmez, belgesi olan perakendecinin siparişi de vardır ve arşivlenir). `documents_guard` (BEFORE INSERT OR UPDATE): eklemede bağlam taraflardan biri, `requested_by_user_id = app.user_id`, sipariş `approved` / `preparing` / `ready_to_ship` / `shipped` / `delivered_pending_confirmation` / `disputed` / `delivered`, satır `pending` ve dosyasız; güncellemede yalnız `pending → ready` (dosya bu belgenin taraflarından birinin `order_document` amaçlı `ready` dosyası), `pending → failed`, `failed → pending`.

DEFINER (`0054`, yalnız işletme bağlamı; platform ve bağlamsız 42501): `document_order_parties(p_order_id)` → çağıran siparişin tarafıysa `seller_legal_name, seller_voen, seller_timezone, buyer_legal_name, buyer_voen` (belge anındaki güncel değer; sipariş VÖEN'siz gönderilemediği için alıcıda dolu), değilse satır yok. `document_file_ref(p_document_id)` → çağıran belgenin tarafıysa ve belge `ready` ise dosyanın `bucket, object_key`'i (karşı tarafın yazdığı dosya `files` RLS'iyle görünmez). `files.purpose` listesine `order_document` (private; istemci yüklemesine kapalı, yalnız sunucu yazar) eklenir.

PDF'e iletişim adı ve telefonu yazılmaz (yalnız teslim adresi); worker iş yükünde yalnız kimlik; log'a adres, VÖEN, telefon yazılmaz.

**F5.8 (`0062_statements.sql`; US-052, V15, R70, Mimar E1–E6, C1–C4).** Ekstre `type = 'statement'`: CHECK `documents_statement_check` (`statement` ⇔ `order_id` boş, `period_from` ve `period_to` dolu, `period_from <= period_to`; dönem satıcının günü, iki uç dahil). Benzersiz `documents_statement_content_uq (seller_id, buyer_id, period_from, period_to, language_code, content_hash) WHERE type = 'statement'` (içerik özeti: para birimi bölümleri, devir, satırlar, dönem, dil, iki tarafın ünvanı ve VÖEN'i; üretim saati girmez). Benzersiz `documents_file_uq (file_id) WHERE file_id IS NOT NULL` (#119: bir dosya tek belgeye; migration önce mevcut tekrarları denetler, varsa durur). `files.purpose` listesine `statement` (private, yalnız sunucu yazar). `documents_guard`: ekstre eklemesinde çift arasında bağlantı kaydı (iptal edilmiş dahil) olmalı; sipariş belgesi `cancelled` siparişte yalnız `approved_at` doluysa (önce onaylanmış; PDF'te iptal bandı, Mimar E3/C4); `pending → ready`'de dosyanın amacı belge türüyle aynı, sahibi yazan işletme (`app.business_id`) ve `ready`. `document_file_ref` amacı belge türüne eşit dosyayı döner. Yeni DEFINER `document_statement_parties(p_seller_id, p_buyer_id)` → iki tarafın ünvanı, VÖEN'i, satıcının saat dilimi; yalnız işletme bağlamında, çağıran çiftin tarafıysa ve bağlantı kaydı varsa (yoksa satır yok; platform ve bağlamsız 42501). Ekstre hareketleri `LedgerService.statementSourceTx`'ten (`/ledger/entries` ile aynı hesap). PDF'e adres, iletişim, telefon yazılmaz; iş yükünde yalnız kimlik.

### 4.16 `notifications`

| Tablo | Sınıf | Alanlar |
| --- | --- | --- |
| `push_tokens` | U | `id`, `user_id`, `token text unique`, `platform (ios/android)`, `last_seen_at`, `created_at`, `updated_at` |
| `notifications` | U | `id`, `user_id`, `business_id` (boş olabilir; işletmesiz bildirim), `type`, `payload jsonb`, `read_at`, `source_event_id bigint` (boş olabilir; bildirimi doğuran outbox olayı), `created_at`; dizin `(user_id, id)`; benzersiz `(user_id, source_event_id)` |
| `notification_templates` | G | `type`, `lang`, `title`, `body`, `created_at`, `updated_at`; PK `(type, lang)` |
| `notification_preferences` | U | `user_id`, `type`, `push_enabled bool`, `created_at`, `updated_at`; PK `(user_id, type)` |

**Kurallar (F1.11):**

- `notifications.payload` = `{ id, params }`: yalnızca kimlik, sayı veya kod (outbox yükü kuralı, ADR-0010 §3). Başlık ve metin satırda saklanmaz; okunurken alıcının dilindeki şablondan üretilir (yoksa `az`, US-058 AC3). Şablonda `{ad}` yer tutucusu `params.ad` ile doldurulur.
- Tercih satırı yoksa push açıktır (`push_enabled = true` varsayılan).
- **İdempotens (ADR-0010 §4):** outbox olayından gelen bildirim `source_event_id` taşır; aynı olay aynı alıcı için ikinci kez işlenirse satır eklenmez (`ON CONFLICT DO NOTHING`) ve push gönderilmez.
- **RLS:** `push_tokens` app_user için `SELECT`, `DELETE` (kendi satırı); ekleme ve başka kullanıcıdan taşıma yalnızca `push_token_register(id, token, platform, now)` SECURITY DEFINER fonksiyonuyla (kullanıcı `app.user_id`'den alınır, parametreden değil). `notifications` için `SELECT`, `INSERT`, yalnızca `read_at` kolonunda `UPDATE`. `notification_preferences` için `SELECT`, `INSERT`, `UPDATE`. Silme yok (token hariç).
- Worker alıcı adına `withUserTx({ userId: alıcı })` ile yazar; dil `users.preferred_language` (kendi satırı).

### 4.17 `platform-admin`

#### `impersonation_sessions` (S) — `staff_user_id`, `target_user_id`, `target_business_id`, `reason text not null`, `started_at`, `ends_at (+30 dk)`, `ended_at`

## 5. Kişisel veri alanları özeti

| Tablo | Alanlar |
| --- | --- |
| `users` | `phone_e164`, `full_name` |
| `otp_challenges` | `phone_e164` |
| `person_data` | `contact_name`, `personal_phone`, `email` |
| `invitations` | `phone_e164` |
| `seller_applications` | `contact_name`, `phone_e164` |
| `orders` | `delivery_snapshot` (iletişim adı ve telefonu) |
| `dev_sms_outbox` | `phone_e164` |

Silme / anonimleştirme talebinde (NFR-64): `users.full_name` → `Silinmiş kullanıcı`, `phone_e164` → `+000<id kısaltması>`; `person_data` silinir; `orders.delivery_snapshot` içindeki iletişim alanları silinir, adres korunur.

## 6. Migration kuralları

1. Migration'lar Drizzle Kit ile üretilir ve `apps/api/drizzle/` altında sürüm kontrolündedir.
2. Her migration geri alınabilir olmalıdır (veri kaybettiren geri alma yasak; kolon silme iki adımda: önce kullanımdan kaldır, sonraki sürümde sil).
3. Her yeni kiracı tablosu, aynı migration içinde RLS politikasıyla gelir. CI, RLS'si olmayan T/P sınıfı tabloyu reddeder (bkz. [test-strategy.md](../05-planning/test-strategy.md)).
4. Başlangıç verileri (birimler, diller, para birimleri, AZ bölgeleri, izinler, rol şablonları, platform ayarları) `seed` betikleriyle yüklenir ve idempotendir.
5. Veritabanı rolleri (`app_user`, `migrator`, `readonly`) migration dışında `pnpm db:bootstrap` ile süper kullanıcıyla oluşturulur; şifreler depoda tutulmaz, ortam değişkenlerinden atanır. `ALTER DEFAULT PRIVILEGES` kullanılmaz; her migration tablo izinlerini `GRANT` ile verir. RLS politikaları elle SQL ile yazılır (ADR-0005) ve bağlamı `nullif(current_setting('app.business_id', true), '')::uuid` kalıbıyla okur. Yalnızca testte kullanılan tablolar migration'a girmez.
6. Her tablo, oluşturulduğu migration'da RLS sınıfını tablo yorumu olarak taşır: `COMMENT ON TABLE <tablo> IS 'rls:<sınıf>'` (sınıf: T, P, G, U, S, D; birden fazlaysa virgülle, örn. `rls:T,D`). `pnpm check-rls` (apps/api/src/core/db/check-rls.ts) bu yorumu okur; yorumsuz tablo, RLS'i/`FORCE`'u/politikası eksik T, P, U tablosu ve `app_user`'ın SELECT izni olan S tablosu CI'ı kırar. G tablosunun her yazma politikası `app.is_platform` koşulu taşır; tek istisna yalnızca `migrator` rolüne verilmiş (`TO migrator`) politikalardır, çünkü bunlar yalnızca `SECURITY DEFINER` fonksiyonların içinde etkilidir ve fonksiyonlar `security-definer.int.test.ts` ile ayrıca denetlenir (F2.2).

✅ ÇÖZÜLDÜ (2026-10-31): Pilot `regions` ve `activity_types` listeleri platform sahibince onaylandı: [docs/tasks/F2-seed-listeleri.md](../tasks/F2-seed-listeleri.md). Tam ülke listesi sonra, aynı onay yoluyla eklenir.
