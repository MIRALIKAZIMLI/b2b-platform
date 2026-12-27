/**
 * ÜRETİLDİ — elle düzenleme.
 * Kaynak: docs/03-architecture/api/openapi.yaml · Yeniden üretmek için: pnpm generate:api
 */

export interface paths {
    "/api/v1/auth/otp/request": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** OTP kodu iste (US-001) */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        phone: components["schemas"]["PhoneE164"];
                        /** @enum {string} */
                        purpose: "login" | "register" | "invitation";
                    };
                };
            };
            responses: {
                /** @description Kod gönderildi */
                202: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** Format: uuid */
                            challengeId: string;
                            /** Format: date-time */
                            expiresAt: string;
                        };
                    };
                };
                429: components["responses"]["Error"];
                503: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/otp/verify": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** OTP kodunu doğrula ve oturum aç (US-001) */
        post: {
            parameters: {
                query?: never;
                header?: {
                    /** @description `web` → yenileme anahtarı yanıt gövdesinde dönmez, `b2b_rt` httpOnly cookie'sine yazılır (ADR-0006 madde 3, TM-04; F1.13a). Mobil başlığı göndermez; davranışı değişmez. */
                    "X-Client"?: components["parameters"]["XClient"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        /** Format: uuid */
                        challengeId: string;
                        code: string;
                        device?: components["schemas"]["DeviceInfo"];
                    };
                };
            };
            responses: {
                /** @description Doğrulandı. Web'de `refreshToken` gövdede yok, cookie'de. */
                200: {
                    headers: {
                        "Set-Cookie": components["headers"]["SetRefreshCookie"];
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["AuthResult"];
                    };
                };
                400: components["responses"]["Error"];
                403: components["responses"]["Error"];
                423: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/totp/verify": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** TOTP ikinci adımı (US-002) */
        post: {
            parameters: {
                query?: never;
                header?: {
                    /** @description `web` → yenileme anahtarı yanıt gövdesinde dönmez, `b2b_rt` httpOnly cookie'sine yazılır (ADR-0006 madde 3, TM-04; F1.13a). Mobil başlığı göndermez; davranışı değişmez. */
                    "X-Client"?: components["parameters"]["XClient"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        /** @description otp/verify yanıtındaki ön oturum anahtarı (nextStep = totp) */
                        pendingToken: string;
                        /** @description 6 haneli TOTP kodu veya kurtarma kodu (XXXXX-XXXXX, bir kez kullanılır; F1.6). Aynı TOTP kodu ikinci kez kabul edilmez. */
                        code: string;
                        device?: components["schemas"]["DeviceInfo"];
                    };
                };
            };
            responses: {
                /** @description Doğrulandı, oturum açıldı (nextStep = none). Web'de `refreshToken` cookie'de. */
                200: {
                    headers: {
                        "Set-Cookie": components["headers"]["SetRefreshCookie"];
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["AuthResult"];
                    };
                };
                401: components["responses"]["Error"];
                423: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/totp/setup": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * TOTP kurulumu başlat / tamamla (US-002)
         * @description Yetki Authorization Bearer ile: ön oturum anahtarı (otp/verify yanıtındaki pendingToken, nextStep = totp_setup; F1.6). confirmCode boşsa yeni sır üretilir ve otpauthUri döner; doluysa kod doğrulanır, kurulum etkinleşir ve 10 kurtarma kodu yalnızca bu yanıtta bir kez döner. Kurulu kullanıcı için 409 INVALID_STATE_TRANSITION.
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": {
                        /** @description Boşsa kurulum başlatılır */
                        confirmCode?: string;
                    };
                };
            };
            responses: {
                /** @description Kurulum bilgisi veya kurtarma kodları */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            otpauthUri?: string;
                            recoveryCodes?: string[];
                        };
                    };
                };
                400: components["responses"]["Error"];
                401: components["responses"]["Error"];
                409: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/refresh": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Erişim anahtarını yenile (yenileme anahtarı döndürülür)
         * @description Gövdedeki `refreshToken` (mobil) önceliklidir. Gövdede yoksa `b2b_rt` cookie'si okunur (web); bu durumda `X-Requested-With` zorunludur, yoksa anahtar tüketilmeden `401 UNAUTHENTICATED` (TM-21). Cookie ile yenilemede yeni anahtar yine cookie'ye yazılır ve gövdede dönmez; yenileme başarısızsa cookie silinir (F1.13a).
         */
        post: {
            parameters: {
                query?: never;
                header?: {
                    /** @description `web` → yenileme anahtarı yanıt gövdesinde dönmez, `b2b_rt` httpOnly cookie'sine yazılır (ADR-0006 madde 3, TM-04; F1.13a). Mobil başlığı göndermez; davranışı değişmez. */
                    "X-Client"?: components["parameters"]["XClient"];
                    /** @description Cookie ile yenilemede zorunlu (boş olmayan herhangi bir değer; web `fetch` gönderir); yoksa anahtar tüketilmeden `401 UNAUTHENTICATED` (CSRF, TM-21; F1.13a). */
                    "X-Requested-With"?: components["parameters"]["XRequestedWith"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": {
                        /** @description Mobil. Web'de httpOnly cookie kullanılır. */
                        refreshToken?: string;
                    };
                };
            };
            responses: {
                /** @description Yeni anahtarlar */
                200: {
                    headers: {
                        "Set-Cookie": components["headers"]["SetRefreshCookie"];
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["TokenPair"];
                    };
                };
                401: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/logout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Bu oturumdan çıkış
         * @description Oturum ailesi kapatılır; web cookie'si (`b2b_rt`) her durumda silinir (F1.13a).
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Çıkış yapıldı */
                204: {
                    headers: {
                        "Set-Cookie": components["headers"]["SetRefreshCookie"];
                        [name: string]: unknown;
                    };
                    content?: never;
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/sessions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Açık oturumlarım (US-004) */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Oturumlar */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Session"][];
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/sessions/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Bir oturumu kapat (US-004) */
        delete: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Kapatıldı */
                204: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
            };
        };
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Kullanıcı, üyelikler ve aktif işletmedeki izinler */
        get: {
            parameters: {
                query?: never;
                header?: {
                    "X-Business-Id"?: components["parameters"]["BusinessIdOptional"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Profil */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Me"];
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * Ad, dil, saat dilimi güncelle
         * @description Yalnızca verilen alanlar değişir. `preferredLanguage` etkin bir dil olmalıdır (US-058 AC1, AC4); pasif dil veya geçersiz saat dilimi `422 VALIDATION_FAILED` (F1.13a).
         */
        patch: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": {
                        fullName?: string;
                        preferredLanguage?: components["schemas"]["LanguageCode"];
                        /** @example Asia/Baku */
                        timezone?: string;
                        /**
                         * Format: uuid
                         * @description Son kullanılan işletme (US-003 AC1, F2.7). Kullanıcının aktif üyeliği olmayan işletme `422 VALIDATION_FAILED`.
                         */
                        lastBusinessId?: string;
                    };
                };
            };
            responses: {
                /** @description Güncellendi */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
                401: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        trace?: never;
    };
    "/api/v1/buyers/register": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Perakendeci self-servis kaydı (US-005)
         * @description Kimliksiz uç; yetki `Authorization: Bearer <pendingToken>` ile (otp/verify yanıtında `nextStep = register`; F2.3a K5). Erişim anahtarı veya TOTP ön oturumu kabul edilmez → `401`. Tek işlemde kullanıcı, işletme (`created_via = self_signup`), `buyer` yeteneği (`approved`), perakendeci profili, gizlilik (hepsi kapalı), varsayılan şube (`approval_rule = every_order`, adres boş), işletme admini rolü ve üyeliği, `onboarding.buyer_plan_code` planıyla abonelik ve `buyer.registered` olayı yazılır (R15). Para birimi ve saat dilimi bölgenin ülkesinden; dil `preferredLanguage` veya platform varsayılanı. `consentVersion` güncel veri paylaşım metni sürümü (`legal.data_sharing_version`) olmalı, aksi `422` (`consentVersion: outdated`); onay sürümü ve zamanı işletmeye yazılır (NFR-63). Bilinmeyen bölge, pasif faaliyet türü veya pasif dil `422` (`<alan>: not_found`). Telefon zaten kayıtlıysa `409 PHONE_ALREADY_REGISTERED` (US-005 AC4; istemci girişe yönlendirir). İdempotens kapsamı kayıt anahtarındaki telefondur (R13): aynı `Idempotency-Key` ve aynı gövde saklanan 201 gövdesini döner (oturum alanları olmadan); aynı anahtar farklı gövde `409 IDEMPOTENCY_CONFLICT`. Eşzamanlı ikinci istek ilkinin bitmesini bekler ve aynı yanıtı alır. Yanıt kayıtla aynı işlemde saklanır (R12). Kayıt anahtarı fiilen tek kullanımlıktır. İlk başarılı yanıtta oturum açılır (K6): `accessToken`, `expiresIn` ve mobilde `refreshToken`; `X-Client: web` ise yenileme anahtarı httpOnly cookie'de. IP başına saatte `buyer_registration.ip_max_per_hour` istek; aşılırsa `429 RATE_LIMITED` (`Retry-After`).
         */
        post: {
            parameters: {
                query?: never;
                header?: {
                    "Idempotency-Key"?: components["parameters"]["IdempotencyKey"];
                    "X-Client"?: "web";
                };
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        fullName: string;
                        legalName: string;
                        /** Format: uuid */
                        activityTypeId: string;
                        /** Format: uuid */
                        regionId: string;
                        /** @example v1 */
                        consentVersion: string;
                        preferredLanguage?: components["schemas"]["LanguageCode"];
                        device?: components["schemas"]["DeviceInfo"];
                    };
                };
            };
            responses: {
                /** @description Oluşturuldu */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** Format: uuid */
                            businessId: string;
                            profileCompleteness: number;
                            /** @description Yalnızca ilk başarılı yanıtta */
                            accessToken?: string;
                            /** @description saniye */
                            expiresIn?: number;
                            /** @description Yalnızca mobil */
                            refreshToken?: string;
                        };
                    };
                };
                401: components["responses"]["Error"];
                409: components["responses"]["Error"];
                422: components["responses"]["Error"];
                429: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/seller-applications": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Toptancı başvuru formu (US-008)
         * @description Kimliksiz. Başvuru `pending` durumunda kaydedilir ve admin başvuru listesine düşer (US-008 AC1). IP başına saatte `seller_application.ip_max_per_hour` başvuru; aşılırsa `429 RATE_LIMITED` (`details.retryAfter`, `Retry-After`). Aynı VÖEN ile `pending` başvuru varsa `409 SELLER_APPLICATION_ALREADY_PENDING` (AC3). Bilinmeyen bölge `422` (`regionId: not_found`).
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        legalName: string;
                        voen: components["schemas"]["Voen"];
                        contactName: string;
                        phone: components["schemas"]["PhoneE164"];
                        /** Format: uuid */
                        regionId: string;
                        categoryNote?: string;
                    };
                };
            };
            responses: {
                /** @description Başvuru alındı */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** Format: uuid */
                            id: string;
                            /** @enum {string} */
                            status: "pending";
                        };
                    };
                };
                409: components["responses"]["Error"];
                422: components["responses"]["Error"];
                429: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/business": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Aktif işletmenin profili
         * @description İzin `business.manage` (F2.3b, Mimar onayı). Perakendeci ana sayfasındaki "Profilinizi tamamlayın" kartı `profileCompleteness`'i buradan okur (US-005 AC2). Logo adresi profil düzenlemesine kadar `null`.
         */
        get: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description İşletme */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Business"];
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * İşletme profilini güncelle (VÖEN dahil, US-006)
         * @description İzin `business.manage` (F2.4). Yalnız gönderilen alanlar değişir; boş gövde `422`. F2.4'te desteklenen alanlar `voen`, `legalName`, `regionId`, `addressLine`, `businessPhone`; F2.10b ile 🔒 `contactName`, `personalPhone`, `email` (`person_data`; telefon ve e-posta `null` ile silinir, yetkili adı silinemez) ve `logoFileId` (bu işletmenin hazır `logo` dosyası, aksi `422 details.logoFileId = [invalid_logo]`; `null` kaldırır, ADR-0024). Biçimi hatalı VÖEN `422 VALIDATION_FAILED`, `details.voen = [VOEN_INVALID]` (US-006 AC1). Başka işletmede kayıtlı VÖEN `409 VOEN_ALREADY_REGISTERED` (AC3). `legalType` VÖEN'in son hanesinden türetilir; VÖEN değişince `verified` false olur (AC2, R20). VARSAYIM (F2.4 K2): VÖEN yalnız `buyer` yeteneği olan işletmede değişir, aksi `403 CAPABILITY_REQUIRED`. VARSAYIM (K3): VÖEN silinemez; aynı değer değişiklik sayılmaz.
         */
        patch: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["BusinessUpdate"];
                };
            };
            responses: {
                /** @description Güncellendi; güncel işletme */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Business"];
                    };
                };
                403: components["responses"]["Error"];
                409: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        trace?: never;
    };
    "/api/v1/business/privacy": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Görünürlük ayarları (US-007)
         * @description İzin `business.manage`, yetenek `buyer` (F2.10; VARSAYIM V1: yeteneği olmayan işletme `403 CAPABILITY_REQUIRED`). Yeni kayıtta `listedInDirectory` true, diğerleri false (AC1). Ünvan, faaliyet alanı ve şehir/rayon her zaman açıktır; anahtarları yoktur (AC3).
         */
        get: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Ayarlar */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Privacy"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
            };
        };
        /**
         * Görünürlük ayarlarını güncelle (US-007)
         * @description İzin `business.manage`, yetenek `buyer` (F2.10). Tam gövde: yedi anahtarın hepsi zorunlu, başka anahtar `422 VALIDATION_FAILED` (VARSAYIM V2; AC3 `showLegalName` gibi alan yok). Değişiklik varsa audit `business.privacy_updated` ve outbox `buyer.privacy_changed` (dizin indeksi, F2.11a). Yanıt güncel ayarlar.
         */
        put: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": components["schemas"]["Privacy"];
                };
            };
            responses: {
                /** @description Güncellendi; güncel ayarlar */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Privacy"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/branches": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Şubeler (F2.5; yalnız `buyer` yeteneği)
         * @description İzin `business.manage` (T8; ekip ekranı şube listesini depolardaki gibi bu izinle doldurur). İşletmenin `buyer` yeteneği yoksa `403 CAPABILITY_REQUIRED`. Aktifler önce, sonra ada göre.
         */
        get: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Branch"][];
                    };
                };
                403: components["responses"]["Error"];
            };
        };
        put?: never;
        /**
         * Şube oluştur (US-010 AC1, AC3)
         * @description `approvalRule` verilmezse `every_order` (AC3). `approvalThreshold` yalnız `above_amount`'ta ve orada zorunlu; > 0, en çok 2 ondalık. `lat` ve `lng` birlikte verilir. Bilinmeyen bölge 422.
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["BranchInput"];
                };
            };
            responses: {
                /** @description Oluşturuldu */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Branch"];
                    };
                };
                403: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/branches/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Şube */
        get: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Şube */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Branch"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * Şube güncelle / pasifleştir (US-010 AC4)
         * @description Kısmi. Silme ucu yoktur; şube `status: inactive` ile pasifleşir. Kural `above_amount` dışına geçince eşik silinir; `above_amount`'ta eşik (gelen ya da mevcut) yoksa 422. `lat`/`lng` birlikte; ikisi `null` konumu siler. Son aktif şube pasifleşemez: `409 INVALID_STATE_TRANSITION` (`reason: last_active_branch`). Aktif üyesi veya açık daveti olan şube pasifleşemez: `409 INVALID_STATE_TRANSITION` (`reason: branch_in_use`, `members`, `invitations`).
         */
        patch: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["BranchPatch"];
                };
            };
            responses: {
                /** @description Güncellendi */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Branch"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        trace?: never;
    };
    "/api/v1/business/seller-profile": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Satıcı profili (F2.6; yalnız `seller` yeteneği)
         * @description İzin `business.manage`; işletmenin `seller` yeteneği yoksa `403 CAPABILITY_REQUIRED`.
         */
        get: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Profil */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["SellerProfile"];
                    };
                };
                403: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * Satıcı profilini güncelle (F2.6)
         * @description Yalnız gönderilen alanlar yazılır. `minOrderAmount: null` alt sınırı kaldırır. Stok modu (F3.10, US-038 AC1) `none` veya `availability` olarak yazılır; `quantity` iki adımlı geçişle F3.11a'da gelir (S5 = B), bugün `422`. Mod değişince varyantların var/yok işaretleri silinmez, `availability`'ye dönünce yeniden geçerli olur. Düşük stok eşiği F3.11a'da, varsayılan fiyat listesi F3.6'da; varsayılan depo `PATCH /api/v1/warehouses/{id}` (`isDefault: true`) ile değişir.
         */
        patch: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["SellerProfileUpdate"];
                };
            };
            responses: {
                /** @description Güncellendi; güncel profil */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["SellerProfile"];
                    };
                };
                403: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        trace?: never;
    };
    "/api/v1/business/service-areas": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Hizmet bölgeleri (F2.6; yalnız `seller` yeteneği) */
        get: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Bölgeler */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ServiceAreas"];
                    };
                };
                403: components["responses"]["Error"];
            };
        };
        /**
         * Hizmet bölgelerini değiştir (F2.6)
         * @description Listenin tamamı gönderilir; eski liste bununla değişir (boş liste = hizmet bölgesi yok). Bilinmeyen bölge `422` (`details.regionIds = ['not_found']`).
         */
        put: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["ServiceAreas"];
                };
            };
            responses: {
                /** @description Güncellendi; güncel liste */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ServiceAreas"];
                    };
                };
                403: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/warehouses": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Depolar (US-011; yalnız `seller` yeteneği)
         * @description Varsayılan depo önce, sonra ada göre; pasif depolar da döner.
         */
        get: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Warehouse"][];
                    };
                };
                403: components["responses"]["Error"];
            };
        };
        put?: never;
        /**
         * Depo oluştur (US-011)
         * @description İlk depo varsayılan depo olur (AC1). Aktif depo sayısı `warehouses.max` hakkını aşacaksa `403 ENTITLEMENT_LIMIT_REACHED` (AC2; `details.key`, `details.limit`).
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": {
                        name: string;
                        addressLine?: string;
                    };
                };
            };
            responses: {
                /** @description Oluşturuldu */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Warehouse"];
                    };
                };
                403: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/warehouses/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * Depo güncelle, varsayılan yap, pasifleştir / etkinleştir (US-011)
         * @description Depo silinmez, yalnızca pasifleştirilir (AC3). Varsayılan depo pasifleştirilemez ve pasif depo varsayılan yapılamaz (`409 INVALID_STATE_TRANSITION`); önce başka depo varsayılan yapılır. `isDefault` yalnız `true` alır. Pasif depoyu etkinleştirmek `warehouses.max` hakkına tabidir (`403 ENTITLEMENT_LIMIT_REACHED`). Başka işletmenin deposu `404`.
         */
        patch: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": {
                        name?: string;
                        addressLine?: string | null;
                        /** @enum {boolean} */
                        isDefault?: true;
                        /** @enum {string} */
                        status?: "active" | "inactive";
                    };
                };
            };
            responses: {
                /** @description Güncellendi; güncel depo */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Warehouse"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        trace?: never;
    };
    "/api/v1/team/members": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Ekibin aktif üyeleri (US-013)
         * @description İzin `team.manage`. Yalnız bağlamdaki işletmenin `active` üyelikleri (F2.7a).
         */
        get: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["TeamMember"][];
                    };
                };
                403: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/team/members/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * Üyenin rolünü / kapsamını değiştir veya çıkar (US-013)
         * @description İzin `team.manage`. Yalnız verilen alanlar değişir; boş gövde `422`. Rol işletmenin rolü ve işletmenin yeteneğinde olmalı. Kapsam rolden türetilir (F2.7 K9): rolde `branch` kapsamlı izin varsa üyeliğin şubesi, `warehouse` kapsamlı izin varsa deposu olmalı; gerekmeyen kapsam alanı veya `assigned` kapsamı olmayan rolde `regionIds` `422 VALIDATION_FAILED`. Başka işletmenin şubesi/deposu veya olmayan bölge `404`. `status: removed` üyeliği çıkarır (bölgeleri silinir); tek admin kendi rolünü düşüremez / kendini çıkaramaz → `409 LAST_ADMIN_PROTECTED` (US-013 AC3). Çıkarılmış üye yalnızca yeniden davetle döner (`status: active` gönderilemez). Rol değişikliği audit'e kim, kime, eski ve yeni rol yazar; sonraki istekte geçerli olur (US-013 AC4). Aktif olmayan veya başka işletmenin üyeliği `404`. Kapsam kuralı (F2.5 S1, F3.11e S1 = A, S2 = B): işletme admini olmayan aktör kendi şubesine bağlıysa üyeyi yalnız o şubeye bağlar ve başka şubedeki üyeyi değiştiremez / çıkaramaz; kendi deposuna bağlıysa aynı kural depoda geçerlidir → `403 PERMISSION_DENIED` (`branchId` / `warehouseId: [beyond_actor]`). Şubeye / depoya bağlı olmayan aktör tüm şube ve depoları yönetir (rol koruması F2.8 aynen geçerli).
         */
        patch: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": {
                        /** Format: uuid */
                        roleId?: string;
                        /** Format: uuid */
                        branchId?: string | null;
                        /** Format: uuid */
                        warehouseId?: string | null;
                        regionIds?: string[];
                        /** @enum {string} */
                        status?: "removed";
                    };
                };
            };
            responses: {
                /** @description Üyeliğin son hâli */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["TeamMember"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        trace?: never;
    };
    "/api/v1/team/invitations": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Açık (kabul edilmemiş, süresi dolmamış) davetler */
        get: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["TeamInvitation"][];
                    };
                };
                403: components["responses"]["Error"];
            };
        };
        put?: never;
        /**
         * Kullanıcı davet et (US-013)
         * @description İzin `team.manage`. Unvan aktif ve işletmenin yeteneğinde, rol işletmenin rolü olmalı; kapsam kuralı `PATCH /team/members/{id}` ile aynı (şube/depo; F3.11e aktör kuralı dahil). Telefon kayıtlı değilse kullanıcı satırı `fullName` ile oluşur, kayıtlıysa adı değişmez (F2.7 K1); yanıt iki durumda aynıdır. Telefon işletmede aktif üye → `409 MEMBER_ALREADY_EXISTS`. Aynı telefona açık davet varsa kapanır, yenisi gider (VARSAYIM K3). Planın `users.max` hakkı aktif üye + açık davet sayısıyla denetlenir; doluysa `403 ENTITLEMENT_LIMIT_REACHED` (US-013 AC2, VARSAYIM K2). Geçerlilik `invitation.team_days`. SMS (`WEB_BASE_URL/<dil>/activate?token=`) işlemden sonra gider; gönderilemezse davet kalır, `smsSent: false`. Kabul `POST /team/invitations/accept`.
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": {
                        phone: components["schemas"]["PhoneE164"];
                        fullName: string;
                        /** Format: uuid */
                        jobTitleId: string;
                        /** Format: uuid */
                        roleId: string;
                        /** Format: uuid */
                        branchId?: string;
                        /** Format: uuid */
                        warehouseId?: string;
                    };
                };
            };
            responses: {
                /** @description Davet oluştu */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** Format: uuid */
                            invitationId: string;
                            /** Format: date-time */
                            expiresAt: string;
                            smsSent: boolean;
                        };
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/team/invitations/{id}/revoke": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Açık daveti geri çek (F2.7)
         * @description İzin `team.manage`. Davetin süresi şimdiye çekilir (`expires_at = now`); bağlantı artık kabul edilmez ve `users.max` sayacından düşer. Kabul edilmiş, süresi dolmuş veya başka işletmenin daveti `404`. İşletme admini olmayan aktör kendi şubesine / deposuna bağlıysa başka şubenin / deponun davetini geri çekemez → `403` (F2.5 K1, F3.11e).
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Geri çekildi */
                204: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/team/scope-options": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Ekip formunda seçilebilecek şube ve depolar (F3.11e)
         * @description İzin `team.manage`. Aktörün üyeye atayabileceği **aktif** şubeler (yetenek `buyer`) ve depolar (yetenek `seller`), ada göre sıralı. İşletme admini ve şubeye / depoya bağlı olmayan aktör hepsini alır; kendi şubesine / deposuna bağlı admin olmayan aktör yalnız onu alır (`PATCH /team/members/{id}` kapsam kuralı). İşletmenin yeteneğinde olmayan liste boş döner. `business.manage` gerekmez (F2.5 T8 notu).
         */
        get: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Seçenekler */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["TeamScopeOptions"];
                    };
                };
                403: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/team/invitations/accept": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Daveti kabul et (OTP ile giriş yapmış kullanıcı)
         * @description Yalnızca giriş ister (işletme bağlamı yok). Oturumdaki kullanıcının telefonu davetteki telefonla aynı olmalıdır. Geçersiz, süresi dolmuş, kullanılmış, başka telefona ait davet veya kullanıcının zaten o işletmede aktif üyeliği varsa hepsi aynı `404 NOT_FOUND` döner (F2.1a). Kullanıcının o işletmede çıkarılmış (`removed`) üyeliği varsa aynı üyelik davetteki rol, unvan ve kapsamla yeniden aktif olur (F2.7a, VARSAYIM K5).
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": {
                        token: string;
                    };
                };
            };
            responses: {
                /** @description Üyelik aktif */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** Format: uuid */
                            businessId: string;
                        };
                    };
                };
                404: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/team/roles": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * İşletme rolleri
         * @description İzin `team.manage`. İşletmenin yeteneğindeki roller, izinleri ve kapsamlarıyla; istemci hangi kapsam alanının gerektiğini buradan bilir. `isCustom` rolleri F2.8 özel rolleridir.
         */
        get: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["TeamRole"][];
                    };
                };
                403: components["responses"]["Error"];
            };
        };
        put?: never;
        /**
         * Şablondan özel rol oluştur (US-014)
         * @description İzin `team.manage`. Şablon işletmenin yeteneğinde olmalı; izinler rolün yeteneğine ait olmalı ve kapsam iznin kapsam seçeneklerinden biri olmalı (aksi `422`, US-014 AC2). Özel rol işletme admini değildir. İşletme admini olmayan çağıran yalnızca kendisinde aynı kapsamda veya `all` kapsamda olan izinleri ekleyebilir (aksi `403 PERMISSION_DENIED`).
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        /** Format: uuid */
                        templateId: string;
                        name: components["schemas"]["RoleName"];
                        permissions: components["schemas"]["RolePermission"][];
                    };
                };
            };
            responses: {
                /** @description Oluşturuldu */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["TeamRole"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/team/roles/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * Özel rolü düzenle (US-014)
         * @description İzin `team.manage`. Yalnızca `isCustom` roller (şablon kopyası `422 roleId: not_editable`). `POST` ile aynı izin kuralları. Rol bir aktif üyeye veya açık davete bağlıyken gereken kapsam alanları (şube / depo / bölge) değişemez (`422 permissions: scope_change_in_use`). İzin değişince rolün üyelerinin izin önbelleği temizlenir; değişiklik sonraki istekte geçerlidir.
         */
        patch: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        name?: components["schemas"]["RoleName"];
                        permissions?: components["schemas"]["RolePermission"][];
                    };
                };
            };
            responses: {
                /** @description Güncellendi */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["TeamRole"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        trace?: never;
    };
    "/api/v1/team/role-templates": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Özel rol için kopyalanabilir şablonlar (US-014)
         * @description İzin `team.manage`. İşletmenin yeteneğindeki rol şablonları, varsayılan izin ve kapsamlarıyla.
         */
        get: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RoleTemplate"][];
                    };
                };
                403: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/team/job-titles": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Davet formu için unvanlar (F2.7)
         * @description İzin `team.manage`. İşletmenin yeteneğindeki aktif unvanlar; `roleTemplateId` istemcinin önerilen rolü seçmesi içindir (işletme rolü `sourceTemplateId` ile eşleşir).
         */
        get: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["JobTitle"][];
                    };
                };
                403: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/directory/buyers": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Perakendeci dizini (US-019, US-020) — yalnızca seller
         * @description İzin `directory.search` (kapsam `all` / `assigned`). Filtre verilmezse yalnız toptancının
         *     hizmet bölgeleri (US-019 AC2); `assigned` kapsamlı üye yalnız atandığı bölgeleri görür,
         *     tam telefon / VÖEN araması dahil (US-019 AC3; F2.11b K3, kullanıcı değiştirebilir varsayım).
         *     `phone` veya `voen` tek başına verilir (diğer filtrelerle veya birlikte → 422); dizinde
         *     görünme kapalı perakendeciyi de bulur, kısmi değer eşleşmez (US-020). Kullanıcı başına
         *     dakikada `directory.search_max_per_minute` (60) arama; aşınca 429 + `Retry-After`
         *     (US-019 AC5). Dışa aktarma ucu yoktur (US-019 AC4). `history` (F2.12a): çağıran satıcının
         *     ilişki durumuna göre sayfa içinde süzülür (sayfa `limit`'ten kısa olabilir; `nextCursor` indeks sırasıdır).
         */
        get: {
            parameters: {
                query?: {
                    /** @description Ünvanda arama */
                    q?: string;
                    /** @description Tam E.164 eşleşme: işletme, kişisel veya admin giriş telefonu */
                    phone?: components["schemas"]["PhoneE164"];
                    /** @description Tam eşleşme */
                    voen?: components["schemas"]["Voen"];
                    /** @description Şehir verilirse ilçeleri de kapsar */
                    regionId?: string[];
                    activityTypeId?: string;
                    verified?: boolean;
                    history?: "never" | "rejected" | "cancelled" | "cooldown_over" | "pending" | "active";
                    cursor?: components["parameters"]["Cursor"];
                    limit?: number;
                };
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Sonuçlar (yalnızca görünür alanlar) */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            items: components["schemas"]["DirectoryBuyer"][];
                            nextCursor: string | null;
                            /**
                             * @description Liste neden boş (istemci hizmet bölgesi / bölge atama ekranına yönlendirir)
                             * @enum {string|null}
                             */
                            emptyReason: "no_service_areas" | "no_assigned_regions" | null;
                        };
                    };
                };
                403: components["responses"]["Error"];
                422: components["responses"]["Error"];
                429: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/connection-requests": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Bağlantı isteği gönder (US-021)
         * @description İzin `connections.request.send` (F2.12a). Kurallar sırasıyla (SF-03): aktif bağlantı (`409 CONNECTION_ALREADY_ACTIVE`),
         *     bekleyen istek (`409 CONNECTION_REQUEST_ALREADY_PENDING`), engel (`409 CONNECTION_BLOCKED`), bekleme süresi
         *     (`409 CONNECTION_COOLDOWN_ACTIVE`, `details.cooldownUntil`), günlük kota (`429 CONNECTION_DAILY_QUOTA_EXCEEDED`,
         *     `details.retryAfter` + `Retry-After` = satıcının saat diliminde gece yarısına kalan saniye). Etkin kota =
         *     `connection.daily_request_quota` ayarı ile plan hakkı `connection_requests.daily`'nin küçüğü (hak `null` = ayar).
         *     İstek alamayan perakendeci (yok, askıda/arşivde, `buyer` onaysız, çağıranın kendisi) veya temsilcinin
         *     (`assigned`) bölgesi dışındaki perakendeci `404 NOT_FOUND`. Salt-okunur abonelik `403 SUBSCRIPTION_READ_ONLY`.
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                    "Idempotency-Key"?: components["parameters"]["IdempotencyKey"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": {
                        /** Format: uuid */
                        buyerId: string;
                        /** @description Baştaki/sondaki boşluk atılır; boş mesaj gönderilmemiş sayılır */
                        message?: string;
                        proposedPaymentTermDays?: number;
                    };
                };
            };
            responses: {
                /** @description Oluşturuldu */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ConnectionRequest"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
                422: components["responses"]["Error"];
                429: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/connection-requests/outgoing": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Gönderilen istekler (seller), yeniden eskiye
         * @description İzin `connections.request.send`; temsilci (`assigned`) yalnız kendi gönderdiklerini görür (F2.12a). `limit` en fazla 50.
         */
        get: {
            parameters: {
                query?: {
                    cursor?: components["parameters"]["Cursor"];
                    limit?: number;
                    status?: "pending" | "accepted" | "rejected" | "expired" | "withdrawn";
                };
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            items: (components["schemas"]["ConnectionRequest"] & {
                                /** @description Perakendecinin ünvanı; artık istek alamıyorsa null */
                                buyerName: string | null;
                            })[];
                            nextCursor: string | null;
                        };
                    };
                };
                403: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/connection-requests/incoming": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Gelen bekleyen istekler (buyer) — satıcı profil özetiyle (US-023 AC1, AC6)
         * @description İzin `connections.view` (satın alma sorumlusu da görür, US-023 AC6). Yalnız `pending` ve süresi geçmemiş
         *     istekler (US-022 AC1, US-023 AC3), yeniden eskiye. Satıcı özeti yalnız ünvan, logo, tanıtım metni;
         *     ürün, fiyat, başka bağlantı bilgisi yok (F2.13a, R19). `limit` en fazla 50.
         */
        get: {
            parameters: {
                query?: {
                    cursor?: components["parameters"]["Cursor"];
                    limit?: number;
                };
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            items: (components["schemas"]["ConnectionRequest"] & {
                                seller: components["schemas"]["ConnectionSellerSummary"];
                            })[];
                            nextCursor: string | null;
                        };
                    };
                };
                403: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/connection-requests/{id}/accept": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * İsteği kabul et (US-023 AC2)
         * @description İzin `connections.request.respond` (yalnız `buyer`). Gövde veri paylaşım uyarısının onayıdır
         *     (`confirmDataSharing: true`, yoksa `422`); onay audit'e yazılır. İstek `accepted`, yeni `active` bağlantı;
         *     bağlantı vadesi 0 (önerilen vade yazılmaz, satıcı koşul ekranında öneri olarak görür; kullanıcı kararı
         *     2026-11-10). Başka perakendecinin isteği `404`; `pending` değilse
         *     `409 INVALID_STATE_TRANSITION`; süresi geçmişse `409 CONNECTION_REQUEST_EXPIRED`. Satıcı askıda veya
         *     salt-okunur olsa da kabul yapılır (SF-03).
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                    "Idempotency-Key"?: components["parameters"]["IdempotencyKey"];
                };
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        /** @constant */
                        confirmDataSharing: true;
                    };
                };
            };
            responses: {
                /** @description Bağlantı oluştu */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Connection"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/connection-requests/{id}/reject": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * İsteği reddet (US-023 AC3)
         * @description İzin `connections.request.respond`. Bekleme süresi başlar. Başka perakendecinin isteği `404`; `pending` değilse `409 INVALID_STATE_TRANSITION`; süresi geçmişse `409 CONNECTION_REQUEST_EXPIRED`.
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                    "Idempotency-Key"?: components["parameters"]["IdempotencyKey"];
                };
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Reddedildi */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ConnectionRequest"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/connection-requests/{id}/withdraw": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * İsteği geri çek (US-022 AC1)
         * @description İzin `connections.request.send`. Temsilci (`assigned`) yalnız kendi gönderdiğini çeker; başkasınınki ve başka
         *     satıcının isteği `404`; `pending` değilse `409 INVALID_STATE_TRANSITION`. Kota iadesi yok (US-022 AC2).
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                    "Idempotency-Key"?: components["parameters"]["IdempotencyKey"];
                };
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Geri çekildi */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ConnectionRequest"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/connections": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Bağlantılarım (seller veya buyer bakışı) (US-024 AC1, AC3)
         * @description İzin `connections.view`. Bakış işletmenin yeteneğinden: satıcıda karşı taraf perakendeci, alıcıda toptancı.
         *     Satıcıda `assigned` kapsamlı üye (temsilci) yalnız kendisine atanmış bağlantıları görür. Alıcı bakışında
         *     koşullardan yalnız `creditLimit` ve `paymentTermDays` döner; `suggestedTerms` yalnız satıcı bakışında ve
         *     koşul atanmamış aktif bağlantıda (önce önceki iptal edilmiş bağlantının atanmış koşulları, yoksa isteğin
         *     önerilen vadesi; F2.14a). Yeniden eskiye; `limit` en fazla 50.
         */
        get: {
            parameters: {
                query?: {
                    status?: "active" | "cancelled";
                    cursor?: components["parameters"]["Cursor"];
                    limit?: number;
                };
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ConnectionPage"];
                    };
                };
                403: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/connections/sales-reps": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Koşul ekranı için temsilci seçenekleri (US-024 AC2) — yalnızca seller
         * @description İzin `connections.terms.manage`. Satıcının satış temsilcisi rolündeki (`seller_sales_rep` şablonundan
         *     kopyalanan veya türetilen rol) aktif üyeleri; yalnız üyelik kimliği ve ad (telefon, rol yok).
         *     `PATCH .../terms` temsilci kuralıyla aynı küme (F2.14b; kullanıcı kararı 2026-11-10, B).
         */
        get: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            items: {
                                /** Format: uuid */
                                membershipId: string;
                                fullName: string;
                            }[];
                        };
                    };
                };
                403: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/connections/{id}/terms": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * Bağlantı koşulları (US-024 AC2) — yalnızca seller
         * @description İzin `connections.terms.manage` (yalnız `seller`, kapsam `all`; temsilci yalnız görür). Kısmi güncelleme,
         *     en az bir alan. Alıcı bu koşulları hiçbir yoldan değiştiremez (veritabanı bekçisi de reddeder). F3.6a:
         *     `priceListId` satıcının aktif fiyat listesi veya `null` (varsayılan liste); başka satıcının veya arşivli
         *     liste `422` (`priceListId: [invalid_price_list]`). F3.8: `branchPricingEnabled: true` plan hakkı
         *     `feature.branch_pricing` ister (yoksa `403 ENTITLEMENT_LIMIT_REACHED`, `details.key`); kapatmak her zaman
         *     serbesttir (şube fiyatları silinmez, yok sayılır; P4). Temsilci satıcının aktif üyesi olmalı (`422`). Başka işletmenin bağlantısı `404`; iptal edilmiş
         *     bağlantı `409 INVALID_STATE_TRANSITION`. Audit `connection.terms_updated`. Idempotency-Key gerekmez (PATCH).
         */
        patch: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": components["schemas"]["ConnectionTermsUpdate"];
                };
            };
            responses: {
                /** @description Güncellendi */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Connection"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        trace?: never;
    };
    "/api/v1/connections/{id}/cancel": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Bağlantıyı iptal et (US-025)
         * @description İzin `connections.cancel` (satıcı veya alıcı, kapsam `all`). Yalnız `active` bağlantı; çağıran tarafın
         *     gerekçesi ve ikinci onayı (`confirm: true`, yoksa `422 CONFIRMATION_REQUIRED`). Tek işlemde (F2.15a, SF-07):
         *     bağlantı `cancelled` (`ended_by_side` = çağıranın tarafı, `end_reason` = `reason`, `ended_at`,
         *     `ended_by_user_id`), `ConnectionCancelledHandler` kancaları (sepet kalemleri, `submitted` siparişler; F4.5),
         *     olay `connection.cancelled`, karşı tarafın aktif adminlerine bildirim, audit `connection.cancelled`
         *     (`note` yalnız audit'te, Mimar K1). Alıcı iptali bekleme süresi başlatır, satıcı iptali başlatmaz.
         *     Karşı taraf gerekçeyi görmez, yalnız `endedBySide` (K2). Başka çiftin bağlantısı `404`; iptal edilmiş
         *     bağlantı `409 INVALID_STATE_TRANSITION`.
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                    "Idempotency-Key"?: components["parameters"]["IdempotencyKey"];
                };
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        /** @enum {string} */
                        reason: "no_longer_working" | "payment_issue" | "quality_issue" | "other";
                        note?: string;
                        /** @constant */
                        confirm: true;
                    };
                };
            };
            responses: {
                /** @description İptal edildi */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @description İptal edilen `submitted` sipariş sayısı (F4.5 öncesi 0) */
                            cancelledOrders: number;
                        };
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/blocks": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Engellenen toptancılar (buyer), yeniden eskiye
         * @description İzin `connections.block` (F2.13a).
         */
        get: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            items: components["schemas"]["BlockedSeller"][];
                        };
                    };
                };
                403: components["responses"]["Error"];
            };
        };
        put?: never;
        /**
         * Toptancıyı engelle (US-023 AC4)
         * @description İzin `connections.block`. Tek işlemde: engel kaydı, çiftin bekleyen isteği `rejected`, aktif bağlantısı
         *     `cancelled` (`ended_by_side = buyer`, `end_reason = blocked`, olay `connection.cancelled`). Yalnız çağıranla
         *     isteği, bağlantısı veya engeli olan satıcı; değilse `404`. Tekrar çağrı aynı kaydı döner (`201`).
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                    "Idempotency-Key"?: components["parameters"]["IdempotencyKey"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": {
                        /** Format: uuid */
                        sellerId: string;
                    };
                };
            };
            responses: {
                /** @description Engellendi */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["BlockedSeller"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/blocks/{sellerId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /**
         * Engeli kaldır (US-023 AC5)
         * @description İzin `connections.block`. Engel yoksa da `204`. Satıcı yeniden istek gönderebilir (bekleme süresi kurallarıyla).
         */
        delete: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path: {
                    sellerId: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Kaldırıldı */
                204: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
                403: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/catalog/units": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Birim kataloğu (F3.1, US-028 AC1)
         * @description Giriş yapmış her kullanıcı (`@Authenticated`, işletme bağlamı gerekmez). Yalnız aktif birimler (kod sırasıyla) ve iki ucu da aktif olan dönüşümler. Ürün formu (F3.3) bu listeden seçer.
         */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["UnitCatalog"];
                    };
                };
                401: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/catalog/categories": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Kategori ağacı (F3.2a, US-029)
         * @description Giriş yapmış her kullanıcı (`@Authenticated`). Düz liste (seviye, sıra); yalnız kendisi ve bütün üstleri aktif düğümler (pasif üstün altı da gizlenir, AC4). Ağaç istemcide `parentId` ile kurulur; en çok 3 seviye.
         */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Category"][];
                    };
                };
                401: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/catalog/brands": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Markalar (F3.2a)
         * @description Giriş yapmış her kullanıcı. Yalnız onaylı (`active`) ve aktif markalar, ada göre; onay bekleyen talepler dönmez (V5; toptancı kendi taleplerini `GET /catalog/brand-requests` ile görür). `q` adın içinde büyük/küçük harf duyarsız arar.
         */
        get: {
            parameters: {
                query?: {
                    q?: string;
                    limit?: number;
                };
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["BrandOption"][];
                    };
                };
                401: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        put?: never;
        /**
         * Marka talebi (US-029 AC2)
         * @description İzin `catalog.manage` (yetenek `seller`). Talep `requested` durumunda açılır, admin onayına düşer; onaylanana kadar yalnız talep eden toptancı görür (V5). Ad büyük/küçük harf ve kenar boşluğu duyarsız tektir: aktif marka veya bekleyen başka bir talep aynı adı taşıyorsa 422 `name: [taken]` (kimin talep ettiği söylenmez; reddedilen ad yeniden talep edilebilir, K1). İşletme başına kayan 24 saatte en çok `catalog.brand_request_daily_limit` talep (varsayılan 10, K2); aşılırsa 429 `RATE_LIMITED`.
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        name: string;
                    };
                };
            };
            responses: {
                /** @description Talep oluştu */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["BrandRequest"];
                    };
                };
                403: components["responses"]["Error"];
                422: components["responses"]["Error"];
                429: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/catalog/brand-requests": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Toptancının kendi marka talepleri (F3.2a)
         * @description İzin `catalog.view` (yetenek `seller`). Bekleyen, onaylanan ve reddedilen talepler, yeniden eskiye (en çok 500).
         */
        get: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["BrandRequest"][];
                    };
                };
                403: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/catalog/activity-types": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Faaliyet alanları (F2.3a; kayıt formu)
         * @description Yalnızca aktif türler, `sortOrder` sırasıyla.
         */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ActivityType"][];
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/catalog/regions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Şehir / rayon listesi (F1.3) */
        get: {
            parameters: {
                query?: {
                    /** @description ISO 3166-1 alfa-2 ülke kodu. Bilinmeyen ülke boş liste döner. */
                    country?: string;
                };
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste (önce şehirler, sonra rayonlar; az adına göre) */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Region"][];
                    };
                };
                422: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/products": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Kendi ürünlerim (seller; F3.3a)
         * @description İzin `catalog.view` (yetenek `seller`); perakendeci 403. Yeniden eskiye, imleçli. `q`: SKU öneki veya herhangi bir dildeki ad (içerir, büyük/küçük harf duyarsız). Ad bütün dilleriyle döner; gösterim dili istemcide (`pickLocalizedText`, US-030 AC4).
         */
        get: {
            parameters: {
                query?: {
                    q?: string;
                    status?: "draft" | "active" | "archived";
                    cursor?: components["parameters"]["Cursor"];
                    limit?: components["parameters"]["Limit"];
                };
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            items: components["schemas"]["ProductListItem"][];
                            nextCursor: string | null;
                        };
                    };
                };
                403: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        put?: never;
        /**
         * Ürün oluştur (US-030 AC1, AC2, AC5)
         * @description İzin `catalog.manage` (yetenek `seller`). Ürün her zaman `draft` açılır. Kategori görünür (kendisi ve üstleri aktif) olmalı; marka aktif veya toptancının kendi bekleyen talebi (V5); birimler aktif. Ambalaj kuralları (F3.3a K4): varyantta seviye tek; seviye sırasıyla (`unit` < `inner` < `case` < `pallet`) `baseQty` kesin artar; `unit` seviyesinde `baseQty = 1` ve `unitCode = baseUnitCode`; ondalığa izin vermeyen birimde tam sayı; en az bir satış birimi; `minOrderQty` `orderMultiple`'ın katı. Ürün ve varyant SKU'su satıcı içinde tek (422 `sku: [taken]` / `variants.sku: [taken]`). `hasExpiry` ise `shelfLifeMonths` zorunlu (US-030 AC5). Görünürlük F3.3a'da yalnız bölge.
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                    "Idempotency-Key"?: components["parameters"]["IdempotencyKey"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": components["schemas"]["ProductInput"];
                };
            };
            responses: {
                /** @description Oluşturuldu */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Product"];
                    };
                };
                403: components["responses"]["Error"];
                409: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/products/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Ürün detayı (seller)
         * @description İzin `catalog.view`. Arşivli varyantlar durumuyla döner. Başka kiracının ürünü 404.
         */
        get: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Ürün */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Product"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * Ürün güncelle / yayınla / arşivle / geri al (US-030 AC6)
         * @description İzin `catalog.manage`. Kısmi. `variants` verilirse tam listedir: `id`'li varyant güncellenir (arşivliyse yeniden etkinleşir), `id`'siz eklenir, listede olmayan arşivlenir (silinmez; arşivli SKU yeniden kullanılamaz). Ambalaj seviyeye göre eşlenir: var olan seviye kimliğini korur. `visibility` verilirse tam liste. `status` geçişleri state-machines §14: `draft → active` (marka boş veya onaylı, aksi 422 `brandId: [not_approved]`), `draft|active → archived`, `archived → draft`; başka geçiş 409 `INVALID_STATE_TRANSITION`. Arşivdeki ürün düzenlenmez (409). Daha önce kaydedilmiş, sonradan pasifleşen kategori, marka veya birim üründe kalabilir; yeni seçilen kayıt aktif olmalı (422 `inactive`).
         */
        patch: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": components["schemas"]["ProductUpdate"];
                };
            };
            responses: {
                /** @description Güncellendi */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Product"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        trace?: never;
    };
    "/api/v1/products/{id}/images": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Ürüne görsel ekle (US-030 AC3, F3.4a)
         * @description İzin `catalog.manage`. `fileId`, F1.10 akışıyla (`/files/upload-url` → yükleme → `/files/{id}/complete`) `ready` olmuş `product_image` dosyasıdır. Görsel `processing` döner; worker 200/800/1600 px WebP üretir, sonra `ready` (ürün yanıtında `urls`). İşlenemeyen görsel `failed` kalır, ürün etkilenmez. Ürün başına en çok `catalog.product_images_max` (8) görsel (işlenen ve başarısız dahil) → 422 `fileId: [limit]`. Başka amaçlı veya `ready` olmayan dosya 422 `fileId: [invalid]`; başka görsele bağlı dosya 422 `fileId: [in_use]`; başka işletmenin dosyası veya ürünü 404. Arşivdeki ürün 409 `INVALID_STATE_TRANSITION`.
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        /** Format: uuid */
                        fileId: string;
                    };
                };
            };
            responses: {
                /** @description Eklendi (`processing`) */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ProductImage"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/products/{id}/images/order": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Görsel sırasını değiştir (F3.4a)
         * @description İzin `catalog.manage`. `imageIds` ürünün bütün görselleridir, her biri bir kez; ilk görsel kapak. Eksik, fazla veya tekrarlı liste 422 `imageIds: [mismatch]`. Arşivdeki ürün 409.
         */
        put: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        imageIds: string[];
                    };
                };
            };
            responses: {
                /** @description Sıra kaydedildi */
                204: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/products/{id}/images/{imageId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /**
         * Görseli üründen kaldır (F3.4a)
         * @description İzin `catalog.manage`. Başka ürünün veya kiracının görseli 404. Arşivdeki ürün 409.
         */
        delete: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path: {
                    id: components["parameters"]["Id"];
                    imageId: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Kaldırıldı */
                204: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
            };
        };
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/browse/products": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Perakendecinin ürün listesi — yalnızca aktif bağlantılar (US-032, US-033)
         * @description F3.12a, F3.12a2. İzin `catalog.browse` (yetenek `buyer`). Ürünler yalnız `buyer_visible_products` DEFINER
         *     fonksiyonundan gelir (R26): aktif bağlantılı, aktif satıcının `active` ürününün `active` varyantı;
         *     ürünün kategorisi ve bütün üst kategorileri aktif (Müfettiş N5); görünürlük kuralı (bölge VEYA etkin
         *     fiyat listesi, `ProductVisibilityInput`). Her varyant tek satır, en küçük satış birimiyle (S1 = A;
         *     diğer satış birimleri sepette, F4.1). Fiyat `PriceResolver` ile, miktar 1 satış birimi; liste adı
         *     dönmez (V10). Fiyatsız varyant `price.source = none` ile listelenir (V7). F3.8: fiyat seçilen `branchId`
         *     için çözülür: bağlantıda şube fiyatı açıksa o şubenin şube fiyatı (`source = branch_price`), şubeye uyan
         *     şube indirimi `branchDiscountPercent` alanında ayrı döner (US-036 AC2; birden çok kural uyarsa en büyüğü).
         *
         *     `branchId`: çağıranın aktif şubesi olmalı; `branch` kapsamlı üye yalnız kendi şubesi (aksi `403`),
         *     bilinmeyen şube `404`. `sellerId` (tekrarlı, en çok 50) yalnız bağlantı kümesini daraltır; bağlantısız
         *     satıcı boş sonuç verir. `categoryId` alt kategorileri kapsar. `isNew`: son `catalog.new_product_days`
         *     günde yayınlanan (V9). `inStock`: `none` modunda her ürün, `availability` modunda işaretli,
         *     `quantity` modunda en az bir satış birimi satılabilir. `priceMin`/`priceMax` (`Decimal`,
         *     `finalUnitPrice`) fiyat hesaplandıktan sonra sayfa içinde süzülür; fiyatsız ürün bu süzgeçte
         *     düşer; sayfa `limit`'ten kısa dönebilir, devam için `nextCursor` (null değilse) kullanılır.
         *     Sıralama: en yeni yayınlanan önce.
         *
         *     `q` (F3.12a2, US-032 AC3): kırpılır, boşsa yok sayılır, 2–100 karakter (kısa ise `422`, `q`:
         *     `too_short`). Ad (az/ru/tr), marka, varyant SKU ve özellik değerlerinde arar; Kiril ve Latin yazım
         *     aynı ürünü bulur ("шампунь" = "şampun"). Adaylar Meilisearch `products` indeksinden, yalnız
         *     çağıranın aktif bağlantılı satıcılarıyla süzülerek gelir (R27); her aday yine
         *     `buyer_visible_products` ile doğrulanır, alanlar ve fiyat veritabanındandır. `q` verilince sıra
         *     uygunluktur (en iyi eşleşme önce); diğer süzgeçler aynen geçerlidir. Bir aramada en çok
         *     `catalog.search_max_hits` aday sayfalanır. `q` modundaki `nextCursor` yalnız aynı `q` ile
         *     geçerlidir (aksi `422`, `cursor`: `invalid`); sayfa `limit`'ten kısa dönebilir. İndeks erişilemezse
         *     `503 SEARCH_UNAVAILABLE` (`q`'suz liste etkilenmez). `purchasedBefore` (F4.6a, V11): `true` iken
         *     yalnız `branchId` şubesinin `approved` ve sonraki durumdaki (`preparing`, `ready_to_ship`, `shipped`,
         *     `delivered_pending_confirmation`, `disputed`, `delivered`) siparişlerinde onaylanan miktarı 0'dan büyük
         *     satırı olan varyantlar; gönderilmiş, reddedilmiş ve iptal edilmiş siparişler sayılmaz.
         *
         *     `favorites` (F3.14, US-045 AC2): `true` iken yalnız çağıran kullanıcının bu işletmedeki favori
         *     ürünleri; diğer süzgeçler ve `q` aynen geçerlidir. Favori ürün de görünürlük kuralından geçer:
         *     bağlantısı biten toptancının veya yayından kalkan ürünün favorisi görünmez (kayıt silinmez, S1 = A).
         *     `isFavorite`: ürün çağıran kullanıcının favorisinde mi (favori kullanıcıya özeldir).
         */
        get: {
            parameters: {
                query: {
                    branchId: string;
                    q?: string;
                    gtin?: string;
                    sellerId?: string[];
                    categoryId?: string;
                    brandId?: string;
                    priceMin?: components["schemas"]["Decimal"];
                    priceMax?: components["schemas"]["Decimal"];
                    inStock?: boolean;
                    isNew?: boolean;
                    purchasedBefore?: boolean;
                    favorites?: boolean;
                    cursor?: components["parameters"]["Cursor"];
                    limit?: components["parameters"]["Limit"];
                };
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Ürünler, alıcıya uygulanacak fiyatla */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            items: components["schemas"]["BrowseProduct"][];
                            nextCursor: string | null;
                        };
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                422: components["responses"]["Error"];
                503: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/browse/options": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Ürün ekranının seçenekleri — şubeler ve bağlı toptancılar (F3.12b, US-032)
         * @description F3.12b. İzin `catalog.browse` (yetenek `buyer`). `branches`: çağıranın ürün listesine bakabileceği
         *     **aktif** şubeler, ada göre; `branch` kapsamlı üye yalnız kendi şubesini alır (`GET /branches`
         *     `business.manage` ister, şube çalışanında yoktur). `sellers`: aktif bağlantılı, aktif toptancılar
         *     (`buyer_browse_sellers`, R26), ada göre; yalnız kimlik ve ad döner. Toptancı süzgecinin seçenekleri.
         */
        get: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Seçenekler */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["BrowseOptions"];
                    };
                };
                403: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/favorites/{productId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Favorilere ekle (US-045)
         * @description F3.14. İzin `catalog.browse` (yetenek `buyer`); toptancı `403`. Favori kullanıcıya özeldir (aynı
         *     işletmenin başka üyesi görmez) ve ürün düzeyindedir. Yalnız çağırana görünen ürün eklenir;
         *     görünmeyen veya olmayan ürün aynı `404` (R26). Tekrar eklemek `204`. Sınır yok (S2 = A).
         */
        put: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path: {
                    productId: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Eklendi */
                204: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        post?: never;
        /**
         * Favorilerden çıkar
         * @description F3.14. İzin `catalog.browse`. Favoride değilse de `204`.
         */
        delete: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path: {
                    productId: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Çıkarıldı */
                204: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
                403: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/price-lists": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Fiyat listeleri (US-034)
         * @description F3.6a. İzin `pricing.view` (yetenek `seller`). Aktif ve arşivli listeler; önce varsayılan, sonra ada göre.
         */
        get: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            items: components["schemas"]["PriceList"][];
                        };
                    };
                };
            };
        };
        put?: never;
        /**
         * Fiyat listesi oluştur (US-034 AC1)
         * @description F3.6a. İzin `pricing.manage`. Satıcının ilk listesi `isDefault` verilmese de varsayılan olur; `isDefault: true`
         *     önceki varsayılanı düşürür (satıcı başına tek varsayılan, K1). Para birimi satıcının para birimi olmalı,
         *     değilse `422 CURRENCY_MISMATCH` (K6). Audit `price_list.created`.
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                    "Idempotency-Key"?: components["parameters"]["IdempotencyKey"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": components["schemas"]["PriceListInput"];
                };
            };
            responses: {
                /** @description Oluşturuldu */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["PriceList"];
                    };
                };
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/price-lists/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * Fiyat listesini düzenle, varsayılan yap, arşivle veya geri al
         * @description F3.6a. İzin `pricing.manage`. Kısmi, en az bir alan. Para birimi değişmez. Varsayılanlık yalnız başka liste
         *     `isDefault: true` yapılarak devredilir; varsayılan liste arşivlenemez: `409 PRICE_LIST_DEFAULT_PROTECTED` (K3).
         *     Aktif bir bağlantıya atanmış liste arşivlenemez: `409 PRICE_LIST_IN_USE` (K2 = A, kullanıcı kararı).
         *     Durum geçişleri state-machines §15; arşivli liste varsayılan yapılamaz (`409 INVALID_STATE_TRANSITION`).
         *     Başka satıcının listesi `404`. Audit `price_list.updated`, `price_list.archived`, `price_list.restored`.
         */
        patch: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": components["schemas"]["PriceListUpdate"];
                };
            };
            responses: {
                /** @description Güncellendi */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["PriceList"];
                    };
                };
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
            };
        };
        trace?: never;
    };
    "/api/v1/price-lists/{id}/items": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Listedeki fiyatlar (geçerli ve ileri tarihli)
         * @description F3.6a. İzin `pricing.view`. Fiyatı olan her ambalaj seviyesi için şu an geçerli fiyat ve henüz geçerli
         *     olmayan fiyatlar. Sayfalama ambalaj kimliğine göre (`cursor` = son `packagingId`). F3.6b: `packagingId`
         *     (tekrarlı, en çok 100) verilirse yalnız o ambalaj seviyeleri döner (ürün formu); başka satıcının ambalajı
         *     boş sonuç verir.
         */
        get: {
            parameters: {
                query?: {
                    cursor?: components["parameters"]["Cursor"];
                    limit?: components["parameters"]["Limit"];
                    packagingId?: string[];
                };
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            items: components["schemas"]["PriceListItem"][];
                            nextCursor: string | null;
                        };
                    };
                };
                404: components["responses"]["Error"];
            };
        };
        /**
         * Liste fiyatlarını toplu ayarla (geçerlilik tarihiyle; US-034 AC6)
         * @description F3.6a. İzin `pricing.manage`. Fiyat satış birimi (ambalaj seviyesi) başınadır. `validFrom` verilmezse fiyat
         *     hemen geçerli olur; verilirse yarın veya sonraki bir gündür ve o gün toptancının saat diliminde
         *     (`businesses.timezone`) 00:00'da geçerli olur (K4); bugün veya geçmiş gün `422`. Henüz geçerli olmayan bir
         *     fiyat aynı günle yeniden gönderilirse güncellenir; geçerli olmuş fiyat değişmez, yeni satır eklenir (K5).
         *     Ambalaj seviyesi aynı satıcının olmalı (`422`, `items.<i>.packagingId: [not_found]`). Arşivli listeye
         *     yazılamaz (`409 INVALID_STATE_TRANSITION`). Tek işlem; audit `price_list.items_set` (satır sayısı, gün).
         */
        put: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        /**
                         * Format: date
                         * @description Toptancının takvim günü (YYYY-MM-DD)
                         */
                        validFrom?: string;
                        items: {
                            /** Format: uuid */
                            packagingId: string;
                            unitPrice: string;
                        }[];
                    };
                };
            };
            responses: {
                /** @description Kaydedildi */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            count: number;
                            /** Format: date-time */
                            validFrom: string;
                        };
                    };
                };
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/customer-prices": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Bir perakendecinin müşteri fiyatları (US-035)
         * @description F3.7a. İzin `pricing.view`; `assigned` kapsamlı üye (temsilci) yalnız kendisine atanmış aktif bağlantının
         *     müşterisini görür (aksi 404). Müşteri fiyatı olan her ambalaj seviyesi için şu an geçerli fiyat ve henüz
         *     geçerli olmayan fiyatlar, SKU ve ürün adıyla. Bağlantı bittiyse fiyatlar saklanır (S3 = A) ve listelenir.
         *     Sayfalama ambalaj kimliğine göre (`cursor` = son `packagingId`). F3.8: `branchId` verilirse o şubenin
         *     şube fiyatları (yalnız aktif bağlantıda ve perakendecinin şubesiyse; aksi `404`, R31).
         */
        get: {
            parameters: {
                query: {
                    buyerId: string;
                    branchId?: string;
                    cursor?: components["parameters"]["Cursor"];
                    limit?: components["parameters"]["Limit"];
                };
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            items: components["schemas"]["CustomerPriceItem"][];
                            nextCursor: string | null;
                        };
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
            };
        };
        /**
         * Müşteri fiyatı ayarla (US-035 AC1; şube fiyatı F3.8)
         * @description F3.7a. İzin `pricing.manage`. Yalnız perakendeciyle **aktif bağlantı** varsa (aksi 404; bağlantı satırı
         *     kilitlenir, iptalle yarışta biri bekler). Fiyat satış birimi (ambalaj seviyesi) başınadır ve bu
         *     perakendecide liste fiyatının yerine geçer (ADR-0019). `validFrom` kuralları `PUT /price-lists/{id}/items`
         *     ile aynı: verilmezse hemen, verilirse yarın veya sonraki gün toptancının saat diliminde 00:00 (bugün veya
         *     geçmiş `422`); bekleyen fiyat aynı günle güncellenir, geçerli olmuş fiyat değişmez. Ambalaj aynı satıcının
         *     olmalı (`422`, `items.<i>.packagingId: [not_found]`). Audit `customer_price.set` (alıcı, gün, ambalaj
         *     başına önceki ve yeni fiyat).
         *
         *     F3.8 (US-036 AC1): `branchId` verilirse **şube fiyatı** yazılır; perakendecinin o şubesinde müşteri
         *     fiyatının ve listelerin önüne geçer (ADR-0019), yalnız bağlantıda şube fiyatı açıkken uygulanır (P4/P5).
         *     Sıra: plan hakkı `feature.branch_pricing` (`403 ENTITLEMENT_LIMIT_REACHED`, S3 = A), aktif bağlantı
         *     (`404`), şube perakendecinin aktif şubesi (`422`, `branchId: [not_found | inactive]`), bağlantıda şube
         *     fiyatı açık (`422`, `branchId: [branch_pricing_disabled]`). Audit `branch_price.set` (`after.branchId`).
         */
        put: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": {
                        /** Format: uuid */
                        buyerId: string;
                        /**
                         * Format: uuid
                         * @description F3.8: şube fiyatı
                         */
                        branchId?: string;
                        /**
                         * Format: date
                         * @description YYYY-MM-DD; toptancının saat diliminde 00:00
                         */
                        validFrom?: string;
                        items: {
                            /** Format: uuid */
                            packagingId: string;
                            unitPrice: string;
                        }[];
                    };
                };
            };
            responses: {
                /** @description Kaydedildi */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            count: number;
                            /** Format: date-time */
                            validFrom: string;
                        };
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        post?: never;
        /**
         * Müşteri fiyatını kaldır (S1 = A)
         * @description F3.7a. İzin `pricing.manage`. Bir ambalaj seviyesinin bu perakendecideki bütün müşteri fiyatı satırları
         *     (geçerli ve ileri tarihli) silinir; perakendeci yeniden liste fiyatını görür. Eski siparişler etkilenmez
         *     (fiyat siparişe kopyalanır, ADR-0019). Bağlantı durumu aranmaz (saklanan fiyat bağlantı bittikten sonra da
         *     kaldırılabilir). Kaldırılacak satır yoksa 404. Audit `customer_price.removed` (silinen fiyatlar). F3.8:
         *     `branchId` verilirse yalnız o şubenin şube fiyatları kaldırılır (plan hakkı aranmaz, S5 = A; audit
         *     `branch_price.removed`).
         */
        delete: {
            parameters: {
                query: {
                    buyerId: string;
                    branchId?: string;
                    packagingId: string;
                };
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Kaldırıldı */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @description Silinen fiyat satırı sayısı */
                            count: number;
                        };
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
            };
        };
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/branch-pricing": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Perakendecinin şubeleri ve şube fiyatlandırma durumu (F3.8, US-036; R31)
         * @description F3.8a. İzin `pricing.view`; `assigned` kapsamlı üye (temsilci) yalnız kendisine atanmış müşteriyi görür.
         *     Perakendeciyle **aktif bağlantı** yoksa `404`. Şubeler `connection_buyer_branches` D fonksiyonundan: yalnız
         *     kimlik, ad, bölge ve durum. `branchPricingEnabled` bağlantının şube fiyatı anahtarı; `entitled` toptancının
         *     planında `feature.branch_pricing` olup olmadığı (yoksa şube fiyatı ve indirimi yazılamaz; var olanlar
         *     çalışmaya devam eder, S5 = A).
         */
        get: {
            parameters: {
                query: {
                    buyerId: string;
                };
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Şubeler ve durum */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["BranchPricing"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/branch-discounts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Bir perakendecinin şube indirimleri (US-036 AC2)
         * @description F3.8a. İzin `pricing.view`; temsilci yalnız atandığı müşteri. Aktif bağlantı yoksa `404`. `branchId`
         *     verilirse yalnız o şube. Sıra: şube, hedef, başlangıç. `state` kuralın şu anki durumu.
         */
        get: {
            parameters: {
                query: {
                    buyerId: string;
                    branchId?: string;
                };
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Kurallar */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            items: components["schemas"]["BranchDiscount"][];
                        };
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
            };
        };
        put?: never;
        /**
         * Şube indirimi oluştur (US-036 AC2)
         * @description F3.8a. İzin `pricing.manage`. Şube fiyatı anahtarından bağımsızdır (D3). Hedef `all` (tüm ürünler),
         *     `brand` (`brandId` zorunlu) veya `category` (`categoryId` zorunlu; alt kategoriler dahil, S2 = A); diğer
         *     kimlik verilemez (`422`). Yüzde `0 < x ≤ 100`. İndirim perakendecinin o şubedeki fiyatına kademeden sonra
         *     uygulanır ve ayrı alan olarak döner (`branchDiscountPercent`, ADR-0019); bir ürüne birden çok kural uyarsa
         *     en büyük yüzde uygulanır, toplanmaz (S1 = A). Günler toptancının saat diliminde (S4 = A): `validFrom`
         *     verilmezse hemen, verilirse yarın veya sonrası 00:00 (`must_be_future_day`); `validTo` son gün (dahil;
         *     ertesi gün 00:00'da biter), verilmezse süresiz, başlangıçtan önce olamaz (`before_valid_from`).
         *     Ön koşullar (sıra): plan hakkı `feature.branch_pricing` (`403 ENTITLEMENT_LIMIT_REACHED`, S3 = A), aktif
         *     bağlantı (`404`; satır `FOR SHARE`), şube perakendecinin aktif şubesi (`422`, `branchId: [not_found |
         *     inactive]`), marka/kategori aktif (`422`, `brandId|categoryId: [not_found]`). Aynı şube ve hedef için ikinci
         *     kural `422` (`target: [duplicate]`). Audit `branch_discount.created`.
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": components["schemas"]["BranchDiscountInput"];
                };
            };
            responses: {
                /** @description Oluşturuldu */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["BranchDiscount"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/branch-discounts/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /**
         * Şube indirimini kaldır
         * @description F3.8a. İzin `pricing.manage`. Bağlantı ve plan hakkı aranmaz (S5 = A: hak kaybında temizlenebilir).
         *     Başka satıcının veya olmayan kural `404`. Audit `branch_discount.removed`.
         */
        delete: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Kaldırıldı */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** Format: uuid */
                            id: string;
                        };
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
            };
        };
        options?: never;
        head?: never;
        /**
         * Şube indirimini değiştir (yüzde, bitiş günü)
         * @description F3.8a. İzin `pricing.manage`. Hedef, şube ve başlangıç değişmez (silip yeniden oluşturulur). Ön koşullar
         *     oluşturma ile aynı (plan hakkı yoksa değiştirilemez, S5 = A). `validTo: null` süresiz yapar. Başka
         *     satıcının kuralı `404`. Audit `branch_discount.updated` (önce/sonra).
         */
        patch: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": components["schemas"]["BranchDiscountUpdate"];
                };
            };
            responses: {
                /** @description Güncellendi */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["BranchDiscount"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        trace?: never;
    };
    "/api/v1/tier-prices": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Ambalaj seviyelerinin kademeli indirimleri (US-037)
         * @description F3.9. İzin `pricing.view` (kademe müşteriye bağlı değil; `assigned` kapsamlı temsilci de okur). İstenen her
         *     ambalaj seviyesi için kademeler, eşik artan; kademesi olmayan ambalaj boş listeyle döner. Başka satıcının veya
         *     olmayan ambalaj sonuçta yer almaz. `maxPerPackaging` = ayar `pricing.tier_max_per_packaging`.
         */
        get: {
            parameters: {
                query: {
                    packagingId: string[];
                };
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Kademeler */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["TierPricePage"];
                    };
                };
                403: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        /**
         * Kademeli fiyat ayarla (US-037)
         * @description F3.9. İzin `pricing.manage`. Ambalaj seviyesinin **bütün** kademeleri gövdedekilerle değişir; boş `tiers`
         *     kademeleri kaldırır. Kademe o ambalajı alan bütün perakendecilere uygulanır ve seçilen fiyatın (müşteri
         *     fiyatı, atanmış liste, varsayılan liste) üzerine, şube indiriminden önce gelir (ADR-0019). Miktar (satış
         *     birimi) eşiğe eşit veya büyükse ulaşılan en büyük kademe uygulanır. Tarih yok: hemen geçerli. Kurallar
         *     (S2 = A; `422`, alan `tiers.<i>.minQty|discountPercent`): eşik 1'den büyük (`min_qty_too_small`) ve tekrarsız
         *     (`duplicate_min_qty`); indirim 0'dan büyük, 100'den küçük (`percent_out_of_range`); eşik büyüdükçe indirim
         *     de büyür (`percent_not_increasing`, büyük eşikli satırda). Kademe sayısı ayardan (`tiers: [too_many]`).
         *     Başka satıcının ambalajı `404`. Aynı ambalaja eşzamanlı iki yazım sıralanır. Audit `tier_price.set`
         *     (ambalajın önceki ve yeni kademeleri).
         */
        put: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": {
                        /** Format: uuid */
                        packagingId: string;
                        tiers: {
                            /** @description Satış birimi cinsinden eşik; 1'den büyük */
                            minQty: string;
                            /** @description 0 < x < 100 */
                            discountPercent: string;
                        }[];
                    };
                };
            };
            responses: {
                /** @description Kaydedildi */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["PackagingTiers"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/prices/explain": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Bir alıcı için fiyatın kaynağını göster (US-034 AC5)
         * @description F3.6a. İzin `pricing.view`; `assigned` kapsamlı üye (temsilci) yalnız kendisine atanmış müşteriyi görür.
         *     Alıcıyla aktif bağlantı yoksa `404`. Sıra ADR-0019; kaynaklar şube fiyatı (F3.8), müşteri fiyatı (F3.7a),
         *     atanmış liste ve varsayılan liste. F3.8: `branchId` perakendecinin şubesi olmalı (aksi `404`, R31); şube
         *     fiyatı yalnız bağlantıda açıkken (P4/P5), şube indirimi `branchDiscountPercent` (kademeden sonra, P8). F3.9: `qty` satış birimi
         *     cinsinden miktar (verilmezse 1); miktar bir kademeye ulaşırsa `tierDiscountPercent` dolu ve `finalUnitPrice`
         *     indirimli (US-037 AC1, P7).
         */
        get: {
            parameters: {
                query: {
                    buyerId: string;
                    branchId?: string;
                    packagingId: string;
                    /** @description Sıfırdan büyük; F3.9 */
                    qty?: string;
                };
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Çözümlenen fiyat ve kaynağı */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["PriceExplanation"];
                    };
                };
                404: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/stock": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Depo stokları (seller; F3.11a, US-039)
         * @description İzin `inventory.view`. Kapsam `warehouse` olan kullanıcı yalnız kendi deposunu görür; başka
         *     `warehouseId` `403`. Sayılar temel birimde (`numeric(14,3)`), `available = onHand − reserved`.
         *     `low=true`: `available ≤ eşik` satırları. Eşik satış biriminde
         *     (`seller_profiles.low_stock_display_threshold`, S1 = A); karşılaştırma temel birimde:
         *     `available ≤ eşik × en büyük satış biriminin baseQty'si` (satış birimi yoksa × 1). Satırın
         *     `lowThreshold`'u (temel birim) doluysa önceliklidir; bugün yazılmaz. Sıra: varyant SKU, depo; imleçli.
         *     Stok her modda okunur (S5 = B hazırlık adımı); perakendeci gösterimi yalnız `quantity` modunda.
         */
        get: {
            parameters: {
                query?: {
                    warehouseId?: string;
                    variantId?: string;
                    low?: boolean;
                    cursor?: components["parameters"]["Cursor"];
                    limit?: components["parameters"]["Limit"];
                };
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            items: components["schemas"]["StockRow"][];
                            nextCursor: string | null;
                        };
                    };
                };
                403: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/stock/warehouses": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Stok ekranının depo seçicisi (seller; F3.11b)
         * @description İzin `inventory.view` (`GET /warehouses` `business.manage` ister; depo çalışanı burayı kullanır).
         *     Yalnız aktif depolar; varsayılan önce, sonra ada göre. Kapsam `warehouse`: yalnız kendi deposu
         *     (deposu atanmamışsa `403`).
         */
        get: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["StockWarehouse"][];
                    };
                };
                403: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/stock/items": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Depodaki tüm satılabilir varyantlar ve stokları (seller; F3.11b)
         * @description İzin `inventory.view`. Arşivli olmayan her varyant, verilen depodaki stok satırıyla; satırı
         *     olmayan varyant `counted: false` ve sayılar `null` (S5 = B: miktarlı moda geçmeden sayım).
         *     `filter=low`: sayılmış ve `available ≤ eşik × displayUnit.baseQty` (eşik satış biriminde,
         *     `GET /stock?low=true` ile aynı kural); `filter=uncounted`: satırı olmayanlar. `q` ürün adında
         *     (tüm diller), ürün ve varyant SKU'sunda arar. Sıra: varyant SKU, varyant kimliği; imleçli.
         *     Olmayan / pasif depo `404`; kapsam `warehouse` iken başka depo `403`.
         */
        get: {
            parameters: {
                query: {
                    warehouseId: string;
                    q?: string;
                    filter?: "all" | "low" | "uncounted";
                    cursor?: components["parameters"]["Cursor"];
                    limit?: components["parameters"]["Limit"];
                };
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            items: components["schemas"]["StockItem"][];
                            nextCursor: string | null;
                        };
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/stock/movements": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Stok hareketleri (seller; F3.11a)
         * @description İzin `inventory.view` (kapsam `warehouse`: yalnız kendi deposu, başka `warehouseId` `403`).
         *     Yeniden eskiye, imleçli. Hareketler değiştirilemez ve silinemez (R35).
         */
        get: {
            parameters: {
                query?: {
                    warehouseId?: string;
                    variantId?: string;
                    cursor?: components["parameters"]["Cursor"];
                    limit?: components["parameters"]["Limit"];
                };
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            items: components["schemas"]["StockMovement"][];
                            nextCursor: string | null;
                        };
                    };
                };
                403: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        put?: never;
        /**
         * Mal girişi veya sayım düzeltmesi (US-039 AC1, AC7; F3.11a)
         * @description İzin `inventory.manage`; kapsam `warehouse` olan kullanıcı yalnız kendi deposuna yazar
         *     (başka depo `403`, R36). `Idempotency-Key` zorunlu (yoksa `422`); aynı anahtar ve gövde aynı
         *     yanıtı döner, tek hareket yazılır. Miktar temel birimde, en çok 3 ondalık.
         *     - `receipt` (mal girişi): `qty > 0`; `onHand` `qty` kadar artar.
         *     - `adjustment` (sayım düzeltmesi, kullanıcı kararı S1 = A): `qty` sayılan **toplamdır**
         *       (`≥ 0`); hareket farkı (`qty − onHand`) yazar. Fark 0 ise hareket yazılmaz
         *       (`movement: null`); yalnız satırın ilk sayımı 0 ise 0 farklı hareket satırı açar
         *       (varyant "sayıldı", `POST /stock-mode/quantity` uyarısına girmez). Sayılan < `reserved` ise `409 STOCK_INSUFFICIENT`.
         *     Stok yalnız bu hareketle değişir; doğrudan değiştirme yolu yoktur (veritabanında zorlanır).
         *     Her stok modunda yazılabilir (S5 = B: miktarlı moda geçmeden önce sayım girilir).
         *     Pasif veya başka satıcının deposu, olmayan varyant `404`; arşivli varyant / ürün
         *     `409 INVALID_STATE_TRANSITION`. Lot ve son kullanma tarihi isteğe bağlıdır (D24).
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                    "Idempotency-Key": string;
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": {
                        /** Format: uuid */
                        warehouseId: string;
                        /** Format: uuid */
                        variantId: string;
                        /** @enum {string} */
                        type: "receipt" | "adjustment";
                        qty: string;
                        lotNo?: string;
                        /** Format: date */
                        expiryDate?: string;
                        note?: string;
                    };
                };
            };
            responses: {
                /** @description Kaydedildi */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            movement: components["schemas"]["StockMovement"] | null;
                            stock: components["schemas"]["StockRow"];
                        };
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/stock-mode/quantity": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Miktarlı stoğu etkinleştir (S5 = B ikinci adım; F3.11a)
         * @description İzin `business.manage` (mod ayarı). Mod `quantity` olur; audit `seller_profile.updated`.
         *     Aktif bir depoda stok satırı olmayan satılabilir varyant (varyant ve ürün arşivli değil)
         *     varsa ve `confirmUncounted: true` verilmemişse `409 STOCK_UNCOUNTED_VARIANTS`
         *     (`details.uncountedCount`); onayla açılır, sayılmamış varyant perakendecide "Stokta yok"
         *     görünür (kullanıcı kararı S2 = A). Mod zaten `quantity` ise sonuç aynı, audit yazılmaz.
         *     Moddan çıkış `PATCH /business/seller-profile` ile (`none` / `availability`).
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": {
                        /** @default false */
                        confirmUncounted?: boolean;
                    };
                };
            };
            responses: {
                /** @description Mod `quantity` */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            stockMode: components["schemas"]["StockMode"];
                            uncountedCount: number;
                        };
                    };
                };
                403: components["responses"]["Error"];
                409: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/stock-mode": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Toptancının stok modu (F3.10)
         * @description `inventory.view` ile okunur (satıcı profili `business.manage` ister; depo ve satış ekranları modu buradan öğrenir). Mod `PATCH /api/v1/business/seller-profile` ile değişir.
         */
        get: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Mod */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["StockModeView"];
                    };
                };
                403: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/variants/{id}/availability": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Var / yok işaretle (US-038 AC2, F3.10)
         * @description İzin `inventory.manage` (kapsam `all` veya `warehouse`: işaret depoya değil varyanta aittir). Yalnız stok modu `availability` iken: başka modda `409 STOCK_MODE_MISMATCH`. Arşivli varyant veya arşivli ürün `409 INVALID_STATE_TRANSITION`; başka satıcının veya olmayan varyant `404`. Aynı değer tekrar gönderilirse sonuç aynıdır, audit yazılmaz; değişince audit `variant.availability_set`. `isAvailable: false` varyant perakendecide "Stokta yok" görünür ve sepete eklenemez (liste F3.12a, sepet F4.1; kural `@b2b/shared` `variantBlockedByStock`).
         */
        put: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": {
                        isAvailable: boolean;
                    };
                };
            };
            responses: {
                /** @description Güncellendi */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["VariantAvailability"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/cart": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Şube sepeti (US-040)
         * @description F4.1a. İzin `cart.edit`; `branch` kapsamlı üye yalnız kendi şubesi, `all` kapsamlı (perakendeci
         *     İşletme Admini, S7 = A) işletmenin her şubesi. Başka işletmenin veya kapsam dışı şubenin sepeti
         *     `404`. Sepet her okumada güncel fiyatla yeniden hesaplanır (US-040 AC4); sepete fiyat yazılmaz.
         *     Sepeti hiç açılmamış şube boş sepet (`groups: []`) döner. Pasif şubenin sepeti okunabilir.
         */
        get: {
            parameters: {
                query: {
                    branchId: string;
                };
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Satıcıya göre gruplu sepet, güncel fiyatlarla */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Cart"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/cart/items": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Kalem ekle / miktar güncelle (0 = sil)
         * @description F4.1a (US-040 AC3, AC6; US-038 AC2; S1 = B, S2 = A; V1, V2, V12). Ambalaj çağırana görünür bir
         *     varyantın satış birimi olmalı (aksi `404`; bağlantısız toptancı ve olmayan ambalaj aynı yanıt).
         *     Miktar satış biriminde; geçersiz miktar en yakın sipariş katına yuvarlanır (eşitlikte yukarı,
         *     en az sipariş miktarının altına inmez) ve yazılan satır `qtyRounded`, `requestedQty` ile
         *     işaretlenir. `qty = 0` satırı siler (yoksa da `200`). Aynı ambalaj ikinci kez yazılırsa satır
         *     güncellenir; ekleyen kişi ilk ekleyendir. Fiyatı yok veya 0 → `422 PRICE_NOT_AVAILABLE`; stokta
         *     yok (var/yok işareti veya miktarlı stokta 0) → `422 VARIANT_UNAVAILABLE`; miktarlı stokta
         *     satılabilirden fazlası yazılır, satırda `stockWarning`. Yeni satır `cart.max_items` sınırını
         *     aşarsa `422 CART_ITEM_LIMIT`. Pasif şube `409 BRANCH_INACTIVE`; onay bekleyen sepet `409
         *     CART_NOT_OPEN`.
         */
        put: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": {
                        /** Format: uuid */
                        branchId: string;
                        /** Format: uuid */
                        packagingId: string;
                        qty: components["schemas"]["Decimal"];
                    };
                };
            };
            responses: {
                /** @description Güncel sepet */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Cart"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/cart/submit": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Sepeti gönder veya onaya gönder (US-041, US-042)
         * @description F4.3a (US-042 AC1–AC5, US-041 AC4, US-006 AC4–AC5; ADR-0015; SF-04). İzin `cart.submit`;
         *     `branch` kapsamlı üye yalnız kendi şubesi (başka şube `404`); pasif şube `409 BRANCH_INACTIVE`.
         *     `Idempotency-Key` **zorunlu** (yoksa `422 VALIDATION_FAILED`); aynı anahtarla tekrar aynı yanıt.
         *     VÖEN'i olmayan perakendeci `422 VOEN_REQUIRED` (doğrulanmamış VÖEN yeterli); adresi olmayan şube
         *     `422 BRANCH_ADDRESS_REQUIRED` (data-model `branches.address_line`). Boş sepet `422
         *     CART_EMPTY`; onay bekleyen sepet `409 CART_NOT_OPEN`. Tek veritabanı işleminde sepet toptancı
         *     başına siparişlere bölünür (`submitted`). Bağlantısı aktif olmayan grup `CONNECTION_NOT_ACTIVE`,
         *     en az tutarın altındaki grup `BELOW_MIN_ORDER_AMOUNT` (S5 = A: KDV dahil), sağlam satırı
         *     kalmayan grup `PRICE_NOT_AVAILABLE` ile `skippedGroups`'a düşer ve sepette kalır. K1 = A:
         *     gönderilen grubun sorunlu satırları (`unavailable`, `no_price`, `blocked_by_stock`)
         *     `skippedItems` ile döner ve sepette kalır. Fiyat gönderim anında yeniden hesaplanır; son
         *     görülenden farklı satırlar `priceChangedPackagingIds` ile bildirilir, gönderim durmaz.
         *     Şube onay kuralı gönderilecek grupların KDV dahil toplamıyla karşılaştırılır (`none` veya eşik
         *     altı/eşit → doğrudan gönderim; karışık para biriminde `above_amount` onaya düşer, M3 = A).
         *     F4.2a (US-041 AC1): onay gerekiyorsa sipariş oluşmaz; sepet `pending_approval` olur, düzenlemeye
         *     kapanır (yalnız onaylayıcı yazar) ve şubenin onaylayıcılarına (`cart.approve` `all` veya bu
         *     şubeye `branch`; gönderen hariç) bildirim gider: `202 SubmitPending`. Kullanıcı kararı K1 = A:
         *     gönderen bu şubede `cart.approve` yetkiliyse onay adımı atlanır, siparişler oluşur (`200`).
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                    "Idempotency-Key"?: components["parameters"]["IdempotencyKey"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": {
                        /** Format: uuid */
                        branchId: string;
                    };
                };
            };
            responses: {
                /** @description Onay gerekmedi; siparişler oluştu */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["SubmitResult"];
                    };
                };
                /** @description Şube onayı bekleniyor (F4.2a) */
                202: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["SubmitPending"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/cart/approve": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Şube admini onaylar ve gönderir (US-041)
         * @description F4.2a (US-041 AC2; SF-04; R50, R55). İzin `cart.approve`; `branch` kapsamlı üye yalnız kendi
         *     şubesi (başka şube ve şubesi boş üye `404`). `Idempotency-Key` **zorunlu** (yoksa `422
         *     VALIDATION_FAILED`); aynı anahtarla tekrar aynı yanıt; eşzamanlı ikinci istek `409
         *     IDEMPOTENCY_CONFLICT`. Sepet `pending_approval` değilse `409 INVALID_STATE_TRANSITION`.
         *     Pasif şube `409 BRANCH_INACTIVE`; VÖEN ve şube adresi kuralları `/cart/submit` ile aynı. Onay
         *     kuralı yeniden sorulmaz; bölünme `/cart/submit` ile aynı (fiyat onay anında yeniden
         *     hesaplanır, `priceChangedPackagingIds`). Miktar düzeltmesi önceden `PUT /cart/items` ile
         *     (onay bekleyen sepete yalnız onaylayıcı yazar). Sepet `open` olur; gönderilemeyen gruplar ve
         *     sorunlu satırlar sepette kalır. Siparişlerin gönderen kullanıcısı onaya gönderen kişidir, onaylayan ayrıca kaydedilir (F4.2b K1).
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                    "Idempotency-Key"?: components["parameters"]["IdempotencyKey"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": {
                        /** Format: uuid */
                        branchId: string;
                    };
                };
            };
            responses: {
                /** @description Siparişler oluştu */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["SubmitResult"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/cart/return": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Şube admini sepeti geri gönderir (US-041 AC3)
         * @description F4.2a. İzin `cart.approve`; kapsam `/cart/approve` ile aynı. Not zorunlu (boşluk dışında en az
         *     bir karakter, en çok 500; aksi `422 VALIDATION_FAILED`). Sepet `pending_approval` değilse `409
         *     INVALID_STATE_TRANSITION`. Sepet `open` olur; not `Cart.returnNote`'ta görünür (sepet yeniden
         *     gönderilince silinir). Onaya gönderene (hâlâ aktif üyeyse ve geri gönderen kendisi değilse)
         *     bildirim gider; not metni bildirime girmez.
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": {
                        /** Format: uuid */
                        branchId: string;
                        note: string;
                    };
                };
            };
            responses: {
                /** @description Geri gönderildi; güncel sepet */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Cart"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/orders": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Siparişler (seller veya buyer bakışı)
         * @description F4.6a (R50). İzin `orders.view`; bakış işletmenin yeteneğinden (satıcı yeteneği varsa satıcı).
         *     Kapsam: satıcıda `all` tüm siparişler, `assigned` bağlantısında temsilci olarak atandığı
         *     perakendecilerin siparişleri (kargocunun teslimatları F5.1'de eklenir), `warehouse` karşılama deposu
         *     üyenin deposu olan siparişler (F4.6a K1 = A; depo boş sipariş görünmez); alıcıda `all` tüm şubeler,
         *     `branch` yalnız üyenin şubesi (şubesiz üye boş liste; başka `branchId` süzgeci `404`). `mine=true`
         *     yalnız çağıranın gönderdiği siparişler (`submitted_by_user_id`; onaylanan sepette onaya gönderen,
         *     F4.2b K1 = A). `counterpartyId` satıcıda perakendeci, alıcıda toptancı kimliğidir; `from`/`to`
         *     `submittedAt` üzerinde (ikisi birlikte verilirse `from` ≤ `to`, değilse `422`). Sıra en yeni önce;
         *     `nextCursor` son siparişin kimliğidir.
         */
        get: {
            parameters: {
                query?: {
                    status?: components["schemas"]["OrderStatus"][];
                    branchId?: string;
                    counterpartyId?: string;
                    from?: string;
                    to?: string;
                    /** @description F4.6a: yalnız çağıranın gönderdiği siparişler */
                    mine?: boolean;
                    cursor?: components["parameters"]["Cursor"];
                    limit?: components["parameters"]["Limit"];
                };
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["OrderList"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/orders/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Sipariş detayı
         * @description F4.6a. İzin `orders.view`; listeyle aynı kapsam (listede görünmeyen sipariş `404`). Satırlar,
         *     toptancının miktar değişikliği gerekçesi (`changeReason`), durum geçmişi (`actor`: kişisiz kayıt
         *     `system`, değilse geçişi yapan taraf) ve 🔒 `deliverySnapshot` (yalnız taraflara; arşivlenen
         *     perakendecide iletişim alanları boş).
         */
        get: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Sipariş */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Order"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/orders/{id}/approve": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Tam veya kısmi onay (US-043)
         * @description F4.4a (US-043 AC1–AC2, AC4; US-039 AC2, AC5; SF-05). İzin `orders.approve` (satıcı). Başka
         *     işletmenin siparişi `404`. `Idempotency-Key` **zorunlu** (yoksa `422 VALIDATION_FAILED`). Salt-okunur
         *     abonelik `403 SUBSCRIPTION_READ_ONLY`. Yalnız `submitted` sipariş; değilse `409 INVALID_STATE_TRANSITION`.
         *     `quantity` modunda varsayılan depo yoksa `409 INVALID_STATE_TRANSITION` (`reason: no_default_warehouse`);
         *     diğer modlarda depo açmamış toptancı onaylar, karşılama deposu boş kalır.
         *     `lines` yoksa tüm satırlar istenen miktarla onaylanır; verilmeyen satır da istenen miktarla.
         *     İstenenden fazla miktar `422 ORDER_QTY_INCREASE_NOT_ALLOWED`; değişen ve 0 olmayan miktar ambalajın
         *     sipariş katı değilse `422 QTY_NOT_MULTIPLE`; tüm satırlar 0 ise `422 ORDER_EMPTY_USE_REJECT`.
         *     Kullanıcı kararı K1 = A: en az sipariş miktarı/tutarı onayda denetlenmez. Değişen satır
         *     `order_item_changes`'a yazılır; birim fiyat ve indirimler sabit kalır, toplamlar onaylanan miktarla
         *     yeniden hesaplanır. `quantity` stok modunda varsayılan depodan rezervasyon yapılır; yetmezse hiçbir şey
         *     yazılmaz: `409 STOCK_INSUFFICIENT` (`details.lines[]`: `itemId`, `availableQty` satış biriminde).
         *     Bildirim `order_approved` ya da `order_approved_with_changes` (gönderen + şubenin onaylayıcıları).
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                    "Idempotency-Key"?: components["parameters"]["IdempotencyKey"];
                };
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": {
                        /** @description Boşsa tüm satırlar istenen miktarla onaylanır; `itemId` tekrar edemez */
                        lines?: {
                            /** Format: uuid */
                            itemId: string;
                            qtyApproved: components["schemas"]["Decimal"];
                            /** @description Yalnız değişen satırda saklanır */
                            reason?: string;
                            lotNo?: string;
                            /** Format: date */
                            expiryDate?: string;
                        }[];
                    };
                };
            };
            responses: {
                /** @description Onaylandı */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["OrderDecisionResult"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/orders/{id}/reject": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Reddet (US-043)
         * @description F4.4a (US-043 AC3). İzin `orders.approve`. Gerekçe zorunlu (kırpılmış 1–500; değilse `422
         *     VALIDATION_FAILED`). Yalnız `submitted`; değilse `409 INVALID_STATE_TRANSITION`. Rezervasyon yoktur
         *     (onaydan önce). Salt-okunur abonelik red yapabilir (F4.4a T3). Bildirim `order_rejected`.
         *     Idempotency-Key gerekmez (ikinci çağrı `409`).
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": {
                        reason: string;
                    };
                };
            };
            responses: {
                /** @description Reddedildi */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["OrderDecisionResult"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/orders/{id}/cancel": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * İptal (buyer yalnızca submitted; seller approved/preparing/ready_to_ship, teslim edilemeyen shipped)
         * @description F4.5 (state-machines §3). Taraf üyeliğin yeteneğinden: perakendeci `orders.cancel_own`
         *     (`branch` kapsamı yalnız kendi şubesinin siparişi; diğeri `404`) ile yalnız `submitted`;
         *     toptancı `orders.cancel` ile `approved` / `preparing` siparişi iptal eder; başka durum
         *     `409 INVALID_STATE_TRANSITION`. Gerekçe iki tarafta zorunlu (kırpılmış 1–500; değilse `422
         *     VALIDATION_FAILED`) ve durum geçmişinin notu olarak iki tarafa görünür. Toptancı iptalinde
         *     miktarlı rezervasyon siparişin kendi hareketlerinden geri bırakılır. Salt-okunur abonelik
         *     iptali engellemez. Bildirim karşı tarafa: `order_cancelled_by_buyer` (toptancının onay
         *     yetkilileri) / `order_cancelled_by_seller` (gönderen + şube onaylayıcıları). Idempotency-Key
         *     gerekmez (ikinci çağrı `409`).
         *
         *     F5.2a (S2 = B, ADR-0025): toptancı ayrıca `ready_to_ship` siparişi (kargocu atanmış, yola
         *     çıkmamış; rezervasyon bırakılır, teslimat `cancelled`) ve `shipped` siparişi iptal eder. `shipped`
         *     iptali yalnız teslimatın en az bir "teslim edilemedi" kaydı varsa (`POST
         *     /deliveries/{id}/failed`); yoksa `409 ORDER_CANCEL_NOT_ALLOWED`. Miktarlı modda mal `return`
         *     hareketiyle siparişin `ship` hareketleri kadar ve aynı depoya geri girer. Kargocuya
         *     `delivery_cancelled` bildirimi. `delivered_pending_confirmation` ve sonrası `409
         *     INVALID_STATE_TRANSITION`.
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": {
                        reason: string;
                    };
                };
            };
            responses: {
                /** @description İptal edildi */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["OrderDecisionResult"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/orders/{id}/prepare": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Hazırlanıyor (US-043 AC5)
         * @description F4.4a (US-043 AC5). İzin `orders.prepare`; `warehouse` kapsamlı üye yalnız siparişin
         *     `fulfillment_warehouse_id` deposu (başka depo `404`). Yalnız `approved → preparing`; değilse
         *     `409 INVALID_STATE_TRANSITION`. Bildirim yok (F4 spesifikasyonu).
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Güncellendi */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["OrderDecisionResult"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/orders/{id}/confirm-delivery": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Perakendeci teslimi onaylar (US-048)
         * @description F5.3a (US-048 AC1; state-machines §3–§4; R63). İzin `orders.confirm_delivery` (`all` her şube,
         *     `branch` yalnız üyenin şubesinin siparişi; kapsam dışı ve başka işletmenin siparişi `404`;
         *     toptancı `403`). Yalnız `delivered_pending_confirmation`; değilse `409
         *     INVALID_STATE_TRANSITION` (ikinci onay, itiraz edilmiş ya da otomatik onaylanmış sipariş).
         *     Aynı işlemde: teslimat `confirmed`, sipariş `delivered` (`deliveredAt` = onay anı), cari
         *     `order_delivered` borcu (tutar sipariş toplamı, para birimi siparişin; vade = teslimatın
         *     bildirilen teslim günü toptancının saat diliminde + `paymentTermDays`; toplamı 0 ise borç
         *     yok), toptancının `orders.approve` yetkililerine + atayana `order_delivered` bildirimi.
         *     Bağlantı iptal edilmiş olsa da çalışır (R68); arşivli perakendeci `403`. Gövde yok.
         *     İsteğe bağlı `Idempotency-Key` (aynı anahtar aynı yanıt).
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                    "Idempotency-Key"?: components["parameters"]["IdempotencyKey"];
                };
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Teslim kesinleşti; güncel sipariş */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Order"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/orders/{id}/dispute": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Perakendeci itiraz eder (US-048)
         * @description F5.3a (US-048 AC2; SF-06; V11). İzin ve kapsam `confirm-delivery` ile aynı. Yalnız
         *     `delivered_pending_confirmation` ve otomatik onay süresi dolmadan (`autoConfirmAt` geçmişse
         *     `409 INVALID_STATE_TRANSITION`). Açıklama kırpılmış 1–1000; `fileId` verilirse perakendecinin
         *     `dispute_photo` amaçlı `ready` dosyası (değilse `422 VALIDATION_FAILED`, alan `fileId`).
         *     Aynı işlemde teslimat ve sipariş `disputed`, `disputes(open)`; toptancının `orders.approve`
         *     yetkililerine + atayana `order_disputed` bildirimi (🔒 açıklama bildirime, log ve audit'e
         *     girmez; sipariş detayında iki tarafa görünür). Sipariş başına tek açık itiraz. Borç yazılmaz
         *     (çözüm F5.4, `resolve-dispute`). İsteğe bağlı `Idempotency-Key`.
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                    "Idempotency-Key"?: components["parameters"]["IdempotencyKey"];
                };
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": {
                        type: components["schemas"]["DisputeType"];
                        description: string;
                        /** Format: uuid */
                        fileId?: string;
                    };
                };
            };
            responses: {
                /** @description İtiraz açıldı; güncel sipariş */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Order"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/orders/{id}/resolve-dispute": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Toptancı itirazı çözer (US-048 AC4)
         * @description F5.4 (US-048 AC4; state-machines §3–§5; R59, R63; V11; S4 = A; K1 = A). İzin
         *     `orders.resolve_dispute` (`all`); perakendeci `403`, başka işletmenin siparişi `404`. Sipariş
         *     `disputed` ve açık itirazı olmalı; değilse (ikinci çözüm dahil) `409 INVALID_STATE_TRANSITION`.
         *     `Idempotency-Key` **zorunlu** (yoksa `422 VALIDATION_FAILED`); aynı anahtarla tekrar aynı yanıt.
         *     `note` iki kararda zorunlu (kırpılmış 1–1000; 🔒 log, audit ve bildirime girmez; sipariş detayında
         *     iki tarafa görünür). **accept:** `lines` en az 1, tekrarsız; her satır siparişin satırı, `qtyDelivered`
         *     0 ≤ x ≤ onaylanan miktar ve en az bir satır azalmalı (aksi `422`, alan `lines.<i>.itemId` /
         *     `lines.<i>.qtyDelivered` / `lines`). Azalan satırlara `qtyDelivered` ve değişiklik kaydı
         *     (`order_item_changes.kind = dispute`); sipariş toplamları teslim edilen (yoksa onaylanan) miktarlarla
         *     yeniden hesaplanır (`line_total` ve `qtyApproved` değişmez). **reject:** `lines` gönderilmez (gönderilirse
         *     `422`); toplamlar değişmez. İki kararda aynı işlemde itiraz `accepted`/`rejected`, teslimat `resolved`,
         *     sipariş `delivered` (`deliveredAt` = çözüm anı) ve cariye tek `order_delivered` borcu (tutar sipariş
         *     toplamı, vade bildirilen teslim günü + sipariş vadesi; toplam 0 ise borç yok). Stok değişmez (S4 = A).
         *     Perakendecide itirazı açana ve şubenin onay yetkililerine `order_dispute_resolved` bildirimi.
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                    "Idempotency-Key"?: components["parameters"]["IdempotencyKey"];
                };
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": {
                        /** @enum {string} */
                        decision: "accept";
                        note: string;
                        lines: {
                            /** Format: uuid */
                            itemId: string;
                            qtyDelivered: components["schemas"]["Decimal"];
                        }[];
                    } | {
                        /** @enum {string} */
                        decision: "reject";
                        note: string;
                    };
                };
            };
            responses: {
                /** @description Çözüldü; güncel sipariş */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Order"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/orders/{id}/document": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Sipariş belgesi PDF üret / getir (US-044)
         * @description F4.7. İzin `documents.generate` (iki taraf; kapsam satıcıda `all` / `assigned`, alıcıda
         *     `all` / `branch`; kapsam dışı veya başka işletmenin siparişi `404`). Belge `Accept-Language`
         *     dilinde (az, ru, tr; desteklenmeyen dil → varsayılan) üretilir. Sipariş `approved` veya sonraki
         *     teslim durumunda olmalı; `submitted`, `rejected` ve hiç onaylanmamış `cancelled` →
         *     `409 ORDER_DOCUMENT_NOT_AVAILABLE`. F5.8 (#119): önce onaylanıp sonra iptal edilen siparişin
         *     belgesi istenebilir; PDF'te "iptal edildi" bandı çıkar (içerik değiştiği için yeni belge).
         *     Aynı sipariş, dil ve içerik için belge yeniden üretilmez: hazırsa `200` + 5 dk geçerli bağlantı;
         *     üretiliyorsa (veya `failed` belge yeniden kuyruğa alındıysa) `202` + `status: pending`. İstemci
         *     `GET /api/v1/documents/{id}` ile yoklar. Gövde yok; idempotent (`Idempotency-Key` gerekmez).
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Hazır; süreli indirme bağlantısı */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["DocumentRef"];
                    };
                };
                /** @description Üretiliyor; `GET /api/v1/documents/{id}` ile tekrar sorgulayın */
                202: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["DocumentRef"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/orders/{id}/einvoice-number": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** e-qaimə numarasını elle gir (US-053 AC2) */
        put: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": {
                        einvoiceNumber: string;
                    };
                };
            };
            responses: {
                /** @description Kaydedildi */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
            };
        };
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/orders/{id}/reorder": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Tekrar sipariş — kalemleri sepete ekler (US-045)
         * @description F4.8 (US-045 AC1). İzin `cart.edit` (yetenek `buyer`; toptancı `403`). Sipariş `orders.view`
         *     kapsamında görünmeli ve `cart.edit` siparişin şubesini kapsamalı; değilse `404`. Kalemler
         *     siparişin şubesinin sepetine, sepet kurallarıyla (F4.1a) yazılır: K1 = A miktar perakendecinin
         *     istediği (`qty_ordered`), bugünkü en az miktar / kata yuvarlanır (`rounded`); K2 = A ürün
         *     sepette varsa büyük miktar kalır (`kept`; ikinci çağrı aynı sonucu verir, Idempotency-Key
         *     gerekmez); K3 = A her durumdaki sipariş (iptal / red dahil). Fiyat sepete yazılmaz; sepet
         *     açılışında güncel fiyatla hesaplanır. Eklenemeyenler `skipped` (`not_available` görünmez,
         *     arşivli veya bağlantı yok; `out_of_stock`; `no_price`; `cart_limit` sepet satır sınırı).
         *     Pasif şube `409 BRANCH_INACTIVE`; onay bekleyen sepet `409 CART_NOT_OPEN` (hiçbir satır
         *     yazılmaz).
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Eklenen ve eklenemeyen kalemler */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ReorderResult"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/orders/{id}/delivery": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Kargocu ata, yeniden ata veya dış kargoya ver (US-046, US-049)
         * @description F5.1a: yalnız `own_courier`. `preparing` siparişte teslimat (`assigned`) oluşur ve sipariş `ready_to_ship` olur (201);
         *     `ready_to_ship` iken aynı uç kargocuyu değiştirir (200). Kapsam: `delivery.assign` `all` ya da `warehouse`
         *     (siparişin `fulfillment_warehouse_id`'si), kapsam dışı 404. Kargocu satıcının ekibinden, aktif ve `delivery.update_own` izinli
         *     olmalı (aksi 422 `COURIER_NOT_ELIGIBLE`). Salt-okunur abonelik engellemez.
         *     F5.5 (US-049): `manual_carrier` yalnız teslimatı olmayan `preparing` siparişte; aynı işlemde teslimat `in_transit`
         *     (`departedAt` = şimdi), stok `ship` (miktarlı modda), sipariş `shipped`, olay `order.shipped` (201). Firma ve takip no
         *     kırpılır (1–100); biçim denetimi yok. Teslimatı olan sipariş (ör. `ready_to_ship`) ya da ikinci çağrı 409.
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        /** @constant */
                        provider: "own_courier";
                        /** Format: uuid */
                        courierMembershipId: string;
                    } | {
                        /** @constant */
                        provider: "manual_carrier";
                        carrierName: string;
                        trackingNo: string;
                    };
                };
            };
            responses: {
                /** @description Kargocu değişti (ya da aynı kargocu, değişiklik yok) */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Delivery"];
                    };
                };
                /** @description Teslimat oluştu, sipariş `ready_to_ship` (`own_courier`) ya da `shipped` (`manual_carrier`) */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Delivery"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                /** @description `INVALID_STATE_TRANSITION` (sipariş `preparing`/`ready_to_ship` değil, teslimat yola çıkmış ya da dış kargoda teslimat zaten var) */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Error"];
                    };
                };
                /** @description `VALIDATION_FAILED`, `COURIER_NOT_ELIGIBLE` (`DELIVERY_PROVIDER_NOT_AVAILABLE` F5.5'ten beri dönmez; kod listede kalır) */
                422: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Error"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/deliveries": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Toptancının teslimat listesi (F5.1a)
         * @description Kapsam `delivery.view` `all` ya da `warehouse` (siparişin deposu). Yeni atanan önce.
         */
        get: {
            parameters: {
                query?: {
                    cursor?: components["parameters"]["Cursor"];
                    limit?: number;
                    status?: components["schemas"]["DeliveryStatus"];
                    courierMembershipId?: string;
                };
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["DeliveryList"];
                    };
                };
                403: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/deliveries/couriers": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Atanabilir kargocular (F5.1a, E2)
         * @description İzin `delivery.assign`. Çağıran toptancının aktif, `delivery.update_own` izinli üyeleri. Telefon dönmez.
         */
        get: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["CourierList"];
                    };
                };
                403: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/deliveries/mine": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Kargocunun açık teslimatları (US-046 AC3)
         * @description İzin `delivery.update_own`. Yalnız çağıran kargocuya atanmış `assigned` / `in_transit` teslimatlar. Tahsil edilecek tutar sipariş toplamıdır (S1 = A).
         */
        get: {
            parameters: {
                query?: {
                    cursor?: components["parameters"]["Cursor"];
                    limit?: number;
                    status?: "assigned" | "in_transit";
                };
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["CourierDeliveryList"];
                    };
                };
                403: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/deliveries/{id}/depart": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Yola çıktım (US-046 AC2)
         * @description İzin `delivery.update_own`. Yalnız atanmış kargocu (başkasının teslimatı 404). Aynı işlemde stok `ship` (miktarlı modda), teslimat `in_transit`,
         *     sipariş `shipped`, olay `order.shipped`. İkinci çağrı 409.
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Yola çıkıldı */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Delivery"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/deliveries/{id}/delivered": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Teslim ettim (US-047)
         * @description F5.2a (SF-06; R60, R61; Mimar V5–V8). İzin `delivery.update_own` (`assigned`); yalnız kendi
         *     teslimatı (başkasınınki `404`), teslimat `in_transit` değilse `409 INVALID_STATE_TRANSITION`.
         *     `Idempotency-Key` zorunlu (aynı anahtar aynı yanıtı döner; tek kanıt, tek ödeme; R66). Sıra:
         *     `cashCollected` biçimi ve izni → zaman → fotoğraf → kilit + geçiş → **kapıda tahsilat** → konum →
         *     kanıt → teslimat `delivered_pending` → sipariş `delivered_pending_confirmation` →
         *     `order_delivered_pending` bildirimi (şube onaylayıcıları).
         *     **Kapıda tahsilat (F5.7a; US-051 AC2; S3 = A; V12; Mimar M1, E2):** yalnız nakit; tutar > 0, en
         *     çok 2 ondalık (sipariş toplamından farklı olabilir: eski borç ödemesi); para birimi siparişinki
         *     (aksi `422 VALIDATION_FAILED`, `reason = CASH_CURRENCY_MISMATCH`); kargocuda
         *     `ledger.payment.create` yoksa `403`. Aynı işlemde ödeme (`cash`, `posted`, `deliveryId`,
         *     `receivedAt` = teslim anı) + cari alacağı + kargocu nakdi (`held`) yazılır; herhangi bir hata
         *     işlemi geri alır (kanıt dahil hiçbir şey yazılmaz). Teslimat başına bir kapıda tahsilat. Teslim
         *     sonra itiraz ya da kesinleşme beklese de alacak kalır. Perakendecinin adminlerine
         *     `payment_posted` (K1 = A). Dış kargo (`manual_carrier`) yolu nakit almaz.
         *     **Zaman:** `deliveredAt` yoksa sunucu zamanı; `delivery.offline_max_age_hours`'tan (24) eski
         *     `422 DELIVERY_TIMESTAMP_TOO_OLD`, `delivery.client_clock_skew_minutes`'tan (5) ileri `422
         *     DELIVERY_TIMESTAMP_IN_FUTURE`. `autoConfirmAt = sunucu kayıt anı + delivery.auto_confirm_hours`
         *     (F5.3a; çevrimdışı teslimde perakendeci tam süre alır, vade `deliveredAt` gününden).
         *     **Fotoğraf:** toptancı `requireDeliveryPhoto` açıksa zorunlu (`422 DELIVERY_PHOTO_REQUIRED`);
         *     verilen dosya bu işletmenin `delivery_photo` amaçlı `ready` dosyası değilse `422
         *     DELIVERY_PHOTO_INVALID`. **Konum:** `lat` ve `lng` birlikte; yoksa `locationMismatch = true`;
         *     şubenin konumu varsa mesafe hesaplanır ve `delivery.location_mismatch_meters`'tan (300) uzaksa
         *     `locationMismatch = true`; şube konumu yoksa mesafe boş, işaret yok. 🔒 Konum log, audit ve
         *     outbox'a girmez; mesafe ve uyuşmazlık yalnız toptancıya döner.
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                    "Idempotency-Key"?: components["parameters"]["IdempotencyKey"];
                };
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": {
                        /** Format: uuid */
                        photoFileId?: string;
                        lat?: number;
                        lng?: number;
                        /**
                         * Format: date-time
                         * @description Çevrimdışı gönderimde istemci zamanı
                         */
                        deliveredAt?: string;
                        /** @description F5.7a kapıda nakit tahsilatı (yalnız kendi kargocu) */
                        cashCollected?: {
                            amount: components["schemas"]["Decimal"];
                            currency: components["schemas"]["CurrencyCode"];
                        };
                    };
                };
            };
            responses: {
                /** @description Onay bekliyor */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Delivery"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/deliveries/{id}/failed": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Teslim edilemedi (US-047 AC4)
         * @description F5.2a. İzin `delivery.update_own` (`assigned`); yalnız kendi `in_transit` teslimatı (aksi `404` /
         *     `409`). Teslimat ve sipariş durumu değişmez (`shipped` kalır); bir deneme kaydı yazılır ve
         *     toptancının `orders.approve` yetkilileri ile atayan kullanıcıya `delivery_failed` bildirimi
         *     gider. Anahtarsız her çağrı ayrı denemedir (Mimar E4). F5.2b: isteğe bağlı `Idempotency-Key`
         *     ile aynı anahtar aynı yanıtı döner, tek deneme kaydı yazılır (mobil çevrimdışı kuyruk). 🔒 Konum
         *     log, audit ve outbox'a girmez. Deneme kaydı toptancının siparişi iptal edebilmesinin ön
         *     koşuludur (S2 = B).
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                    "Idempotency-Key"?: components["parameters"]["IdempotencyKey"];
                };
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": {
                        /** @enum {string} */
                        reason: "closed" | "not_reachable" | "refused" | "address_wrong" | "other";
                        note?: string;
                        lat?: number;
                        lng?: number;
                    };
                };
            };
            responses: {
                /** @description Kaydedildi */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Delivery"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/deliveries/{id}/carrier-delivered": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Dış kargo teslim edildi (US-049 AC2)
         * @description F5.5 (Mimar E1, E3). İzin `delivery.assign`; kapsam `all` ya da `warehouse` (siparişin deposu), kapsam dışı ve
         *     başka işletmenin teslimatı 404. Yalnız `manual_carrier` + `in_transit` teslimat (aksi `409 INVALID_STATE_TRANSITION`).
         *     Gövde yok. Teslim anı sunucu zamanıdır (`Clock`); `autoConfirmAt = şimdi + delivery.auto_confirm_hours`; konum ve
         *     fotoğraf yok, `locationMismatch` false. Sıra: kanıt (`seller_delivered`) → teslimat `delivered_pending` → sipariş
         *     `delivered_pending_confirmation` → `order_delivered_pending` bildirimi (şube onaylayıcıları). İsteğe bağlı
         *     `Idempotency-Key`: aynı anahtar aynı yanıtı döner; anahtarsız ikinci çağrı 409.
         *     F5.7a (Mimar C2): bu yol nakit almaz; gövdede `cashCollected` gelirse `422 VALIDATION_FAILED` (`reason =
         *     CASH_COLLECTION_OWN_COURIER_ONLY`; hiçbir şey yazılmaz). Kapıda tahsilat yalnız kendi kargocunun `/delivered` yolunda.
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                    "Idempotency-Key"?: components["parameters"]["IdempotencyKey"];
                };
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Onay bekliyor */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Delivery"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ledger/balances": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Karşı taraf bazında bakiyeler (US-050)
         * @description F5.6a (US-050 AC3, R65, R68). İzin `ledger.view`. Satıcı: `all` tüm perakendeciler, `assigned` çiftin son
         *     bağlantısında temsilci olduğu perakendeciler; alıcı: tüm toptancılar. Satır = karşı taraf × para birimi;
         *     iptal edilmiş bağlantılar dahil (`connectionStatus`). `balance = Σborç − Σalacak` (artı = perakendeci borçlu;
         *     iki tarafta aynı sayı). `overdue` ve `dueNext7Days` FIFO: alacaklar en eski vadeli borçtan düşülür; vadesiz
         *     borç kayıt günü vadeli; "bugün" toptancının saat diliminde. İmleç karşı taraf kimliğidir.
         */
        get: {
            parameters: {
                query?: {
                    cursor?: components["parameters"]["Cursor"];
                    limit?: components["parameters"]["Limit"];
                };
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Bakiyeler (para birimine göre) */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            items: components["schemas"]["Balance"][];
                            nextCursor: string | null;
                        };
                    };
                };
                403: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ledger/entries": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Bir karşı tarafla cari hareketleri (US-050 AC2)
         * @description F5.6a. İzin ve kapsam `/ledger/balances` ile aynı; görünmeyen ya da hiç bağlantısı olmamış karşı taraf `404`.
         *     `currency` yoksa çiftin tüm para birimleri, her biri ayrı bakiye. `from` / `to` toptancının günü (dahil).
         *     `openingCarry`: `from`'dan önceki hareketlerin para birimi başına toplamı (devir). Satırlar `postedAt`, `id`
         *     sırasıyla; `runningBalance` devir dahil, satırın para birimindeki yürüyen bakiye. İmleç son satırın kimliği.
         */
        get: {
            parameters: {
                query: {
                    counterpartyId: string;
                    currency?: components["schemas"]["CurrencyCode"];
                    from?: string;
                    to?: string;
                    cursor?: components["parameters"]["Cursor"];
                    limit?: components["parameters"]["Limit"];
                };
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Hareketler */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["LedgerEntryPage"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ledger/opening-balances": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Açılış bakiyesi gir (F5.6a, S5 = A) — yalnız seller
         * @description İzin `ledger.adjust` (`all`). Çift + para birimi başına bir kez; ikincisi `409 LEDGER_OPENING_EXISTS` (düzeltme
         *     `/ledger/adjustments` ile). Çiftin bağlantı kaydı yoksa (iptal edilmiş olabilir) `404 LEDGER_PAIR_NOT_FOUND`.
         *     `side = debit` perakendecinin borcu, `credit` alacağı. `dueDate` isteğe bağlı (K1 = A); boşsa kayıt günü vadeli
         *     (vadesi gelmiş) sayılır. Gerekçe zorunlu; audit ve bildirime girmez. `Idempotency-Key` zorunlu. K2 = A:
         *     perakendecinin aktif adminlerine `ledger_entry_posted` bildirimi (tür, tutar, para birimi).
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                    "Idempotency-Key"?: components["parameters"]["IdempotencyKey"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": components["schemas"]["LedgerOpeningBalanceInput"];
                };
            };
            responses: {
                /** @description Kaydedildi */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["LedgerEntry"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ledger/adjustments": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Elle cari düzeltmesi (F5.6a, S6 = A) — yalnız seller
         * @description İzin `ledger.adjust` (`all`). Borç ya da alacak, tutar > 0, gerekçe zorunlu; vade yok (kayıt günü vadeli).
         *     Kayıt değiştirilmez; düzeltme yeni kayıttır (ADR-0020). Bağlantı kaydı yoksa `404`. `Idempotency-Key` zorunlu.
         *     K2 = A bildirimi açılışla aynı.
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                    "Idempotency-Key"?: components["parameters"]["IdempotencyKey"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": components["schemas"]["LedgerAdjustmentInput"];
                };
            };
            responses: {
                /** @description Kaydedildi */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["LedgerEntry"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/payments": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Tahsilatlar (F5.7a; muhasebe onay kuyruğu, temsilci girişleri, perakendeci ödemeleri)
         * @description İzin `ledger.view`. Satıcı `all` tümü; `assigned` (temsilci) yalnız çiftin son bağlantısında temsilcisi
         *     olduğu perakendecilerin tahsilatları; alıcı yalnız `posted` ödemelerini görür (Mimar E3; onay bekleyen ve
         *     reddedilen satıcının iç kaydıdır). Sıra `receivedAt` azalan, `id` azalan; imleç son satırın kimliği.
         */
        get: {
            parameters: {
                query?: {
                    status?: "pending_review" | "posted" | "rejected";
                    counterpartyId?: string;
                    cursor?: components["parameters"]["Cursor"];
                    limit?: components["parameters"]["Limit"];
                };
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["PaymentList"];
                    };
                };
                403: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        put?: never;
        /**
         * Tahsilat gir (US-051 AC1, AC4) — yalnız seller
         * @description F5.7a (state-machines §7; R64, R67, R68; Mimar M2, M3, E1, E4). İzin `ledger.payment.create`. Kapsam `all`
         *     (muhasebe, işletme admini) → `posted`; aynı işlemde cariye alacak (`payment`) yazılır, bakiye düşer ve
         *     perakendecinin adminlerine `payment_posted` bildirimi gider (K1 = A). Kapsam `assigned` → yalnız çiftin
         *     **son** bağlantısında temsilcisi olan üye için `pending_review` (cari değişmez; `ledger.payment.review`
         *     yetkililerine `payment_pending_review`); temsilcisi olmadığı perakendeci `404` (kargocu bu uçtan giremez,
         *     kapıda tahsilat yalnız `/deliveries/{id}/delivered`). Çiftin bağlantı kaydı yoksa (iptal edilmiş olabilir,
         *     R68) `404 LEDGER_PAIR_NOT_FOUND`. `receivedAt` sunucu saatinden `delivery.client_clock_skew_minutes`'tan
         *     (5) ileri olamaz (`422 VALIDATION_FAILED`, `reason = RECEIVED_AT_IN_FUTURE`). Tutar > 0, en çok 2 ondalık
         *     ve 999999999999.99. `Idempotency-Key` zorunlu (aynı anahtar aynı yanıt, tek ödeme). Perakendeci tahsilat
         *     giremez (M3). 🔒 Not log, audit ve bildirime girmez.
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                    "Idempotency-Key": string;
                };
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": components["schemas"]["PaymentInput"];
                };
            };
            responses: {
                /** @description Kaydedildi (`posted` veya `pending_review`) */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Payment"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/payments/{id}/review": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Temsilci tahsilatını onayla / reddet (US-051 AC4)
         * @description F5.7a (V14; Mimar M2). İzin `ledger.payment.review` (`all`). Ödeme kilitlenir (`FOR UPDATE`); `pending_review`
         *     değilse `409 INVALID_STATE_TRANSITION` (eşzamanlı ikinci karar dahil). Tahsilatı giren kişi kendi kaydına
         *     karar veremez (`403 FORBIDDEN`). `post` → `posted`, aynı işlemde cariye alacak + `payment_posted` (K1 = A);
         *     `reject` → `rejected`, cariye hiçbir şey yazılmaz, girene `payment_rejected`. `note` isteğe bağlı (yalnız
         *     kayıtta; log, audit ve bildirime girmez).
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        /** @enum {string} */
                        decision: "post" | "reject";
                        note?: string;
                    };
                };
            };
            responses: {
                /** @description Karar verildi */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Payment"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/courier-cash": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Kargocularda bekleyen nakit (US-051 AC2)
         * @description F5.7a. İzin `ledger.courier_cash.manage` (`all`). Süzgeç `status` (varsayılan `held`) ve
         *     `courierMembershipId`. `totals`: süzgece uyan **tüm** satırların para birimi başına toplamı (sayfadan
         *     bağımsız). Sıra `createdAt` azalan, `id` azalan; imleç son satırın kimliği.
         */
        get: {
            parameters: {
                query?: {
                    status?: "held" | "handed_over";
                    courierMembershipId?: string;
                    cursor?: components["parameters"]["Cursor"];
                    limit?: components["parameters"]["Limit"];
                };
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["CourierCashList"];
                    };
                };
                403: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/courier-cash/mine": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Üzerimdeki nakit (kargocu; US-051 AC2, F5.7b)
         * @description F5.7b (#134 E8). İzin `delivery.update_own` (`assigned`). Yalnız çağıranın kargocu üyeliğinin
         *     (`courierMembershipId` = çağıran) kayıtları; kargocu süzgeci istemciden alınmaz. Süzgeç `status`
         *     (varsayılan `held`). `totals` süzgece uyan tüm satırların para birimi başına toplamı. Sıra ve imleç
         *     `/courier-cash` ile aynı. Salt-okunur.
         */
        get: {
            parameters: {
                query?: {
                    status?: "held" | "handed_over";
                    cursor?: components["parameters"]["Cursor"];
                    limit?: components["parameters"]["Limit"];
                };
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["CourierCashList"];
                    };
                };
                403: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/courier-cash/{id}/hand-over": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Nakit teslim alındı (US-051 AC3)
         * @description F5.7a. İzin `ledger.courier_cash.manage` (`all`). Satır kilitlenir (`FOR UPDATE`); `held` değilse `409
         *     INVALID_STATE_TRANSITION` (ikinci teslim alma dahil). `handedOverAt` sunucu saati, `confirmedBy` çağıran.
         *     Cari değişmez (alacak kapıda tahsilatta yazıldı; S3 = A). Kendi nakdini teslim almak serbest (Mimar E9).
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Kapandı */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["CourierCash"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/statements": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Ekstre PDF iste (US-052)
         * @description F5.8. İzin `documents.generate`; kapsam `ledger.view` (satıcıda `all` / `assigned`: temsilci
         *     yalnız atandığı müşterinin; alıcıda `all`). `ledger.view` yoksa `403`; karşı taraf görünmüyor
         *     veya çift arasında bağlantı kaydı yoksa `404`. `from` / `to` satıcının günü, iki uç dahil
         *     (`GET /ledger/entries` ile aynı); `from > to` veya aralık `documents.statement_max_days`'ten
         *     (366) uzunsa `422 VALIDATION_FAILED`. İçerik: para birimi başına dönem başı devir, hareketler
         *     (tarih, tür, sipariş no, gerekçe, borç, alacak, yürüyen bakiye), dönem toplamı ve dönem sonu
         *     bakiye; iki tarafın ünvanı ve VÖEN'i; "bilgi amaçlıdır" notu. Belge `Accept-Language` dilinde.
         *     Aynı çift, dönem, dil ve içerik için yeniden üretilmez: hazırsa `200` + 5 dk geçerli bağlantı;
         *     üretiliyorsa (veya `failed` belge yeniden kuyruğa alındıysa) `202` + `status: pending`. İstemci
         *     `GET /api/v1/documents/{id}` ile yoklar. Idempotent (`Idempotency-Key` gerekmez).
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        /** Format: uuid */
                        counterpartyId: string;
                        /** Format: date */
                        from: string;
                        /** Format: date */
                        to: string;
                    };
                };
            };
            responses: {
                /** @description Hazır; süreli indirme bağlantısı */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["DocumentRef"];
                    };
                };
                /** @description Üretiliyor; `GET /api/v1/documents/{id}` ile tekrar sorgulayın */
                202: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["DocumentRef"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/documents/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Belge durumu ve süreli indirme bağlantısı
         * @description F4.7. İzin `documents.generate`; belgenin siparişi çağıranın kapsamında olmalı (değilse `404`).
         *     F5.8 ekstre belgesinde karşı taraf çağıranın `ledger.view` kapsamında olmalı (değilse `404`).
         *     `ready` ise `downloadUrl` 5 dk geçerli (`files.download_url_ttl_minutes`); `pending` ve `failed`
         *     belgede `null`. Sipariş sonradan iptal edilse de üretilmiş belge okunur.
         */
        get: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Belge */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["DocumentRef"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/exports/einvoice": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** e-qaimə uyumlu .xlsx dışa aktarma (US-053) */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": {
                        /** Format: date */
                        from: string;
                        /** Format: date */
                        to: string;
                    };
                };
            };
            responses: {
                /** @description Üretiliyor */
                202: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["DocumentRef"];
                    };
                };
                403: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/imports": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Excel içe aktarma başlat (US-031)
         * @description F3.5a. İzin `imports.run`. `fileId`, F1.10 ile `purpose: import` yüklenmiş ve `ready`
         *     durumdaki bu işletmenin dosyasıdır (başka işletmenin dosyası 404). Desteklenen türler
         *     `products`, (F3.7a) `customer_prices` ve (F3.11c) `stock`.
         *     `customer_prices` (US-035 AC2, S2 = A: bir dosya bir müşteri): `buyerId` zorunlu, ek izin
         *     `pricing.manage` (yoksa 403), perakendeciyle aktif bağlantı (yoksa `422`, `buyerId: [not_connected]`).
         *     Diğer türlerde `buyerId` verilirse `422` (`buyerId: [not_allowed]`).
         *     `stock` (F3.11c, S3 = A: bir dosya bir depo; US-039 AC7): `warehouseId` zorunlu, ek izin
         *     `inventory.manage` (yoksa 403; kapsamı `warehouse` olan üye yalnız kendi deposu, başka depo 403, R36),
         *     depo satıcının ve aktif olmalı (aksi `422`, `warehouseId: [not_found]`). Diğer türlerde
         *     `warehouseId` verilirse `422` (`warehouseId: [not_allowed]`). Stok yalnız `adjustment` hareketiyle
         *     değişir (sayılan toplam, fark sistemce; S1 = A). `products` türünde `stock` sütunu (V3): `quantity`
         *     modunda varsayılan depoya sayım, `availability` modunda 0 = yok / > 0 = var, `none` modunda yok
         *     sayılır (`stock_column_ignored`); varsayılan depoya stok yazma hakkı yoksa satır uyarısı
         *     `stock_ignored_no_permission`.
         *     Aynı dosya ikinci işe bağlanamaz (`fileId: in_use`). Doğrulama arka planda; durum
         *     `GET /imports/{id}` ile izlenir. Hata raporu ve şablon kullanıcının diline göre
         *     (`Accept-Language`). Fiyat sütunu yalnız `pricing.manage` izniyle yazılır; izin yoksa
         *     satır uyarısı `price_ignored_no_permission`.
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": {
                        /** @enum {string} */
                        type: "products" | "customer_prices" | "stock";
                        /** Format: uuid */
                        fileId: string;
                        /**
                         * Format: uuid
                         * @description Yalnız `customer_prices` (F3.7a)
                         */
                        buyerId?: string;
                        /**
                         * Format: uuid
                         * @description Yalnız `stock` (F3.11c)
                         */
                        warehouseId?: string;
                    };
                };
            };
            responses: {
                /** @description İş oluştu (`uploaded`) */
                202: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ImportJob"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/imports/template": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Şablon .xlsx indirme bağlantısı
         * @description F3.5a (US-031 AC1). Veri sayfası, açıklama sayfası, kategori ve birim listeleri;
         *     başlık ve açıklamalar kullanıcının dilinde. Desteklenmeyen tür `422 VALIDATION_FAILED`.
         *     F3.7a `customer_prices`: `buyerId` zorunlu, izin ayrıca `pricing.manage`, aktif bağlantı (aksi
         *     `422 buyerId: [not_connected]`). Veri sayfası satıcının arşivli olmayan varyantlarıyla dolu gelir
         *     (`sku`, `name`, `current_price` = bu perakendecinin bugünkü fiyatı, `price` boş); yalnız `sku` ve
         *     `price` okunur, fiyatı boş satır atlanır.
         *     F3.11c `stock`: `warehouseId` zorunlu, izin ayrıca `inventory.manage` (kapsamı `warehouse` ise yalnız
         *     kendi deposu, aksi 403), depo aktif (aksi `422 warehouseId: [not_found]`). Veri sayfası depodaki
         *     satılabilir varyantlarla dolu gelir (`sku`, `name`, `base_unit`, `current_stock` = şablon anındaki
         *     `on_hand`, sayılmamışsa 0; `stock` boş). `sku`, `current_stock`, `stock` okunur; `stock` boş satır
         *     atlanır; `current_stock` bugünkü stoktan farklıysa satır uygulanmaz (`stock_changed`, S2 = B).
         *     F3.15 (K1 = A): `current_stock` sütunu var ama hücresi boşsa satır uygulanır, uyarı
         *     `stock_not_checked` (şablondan sonraki değişiklik kontrol edilmedi). Sütun hiç yoksa uyarı yok.
         *     F3.15: dolu şablon `imports.max_rows` satırla sınırlıdır; aşılırsa `truncated: true` ve yalnız ilk
         *     `maxRows` satır şablona girer (ekran uyarı gösterir). Ürün şablonu boş gelir, `truncated` hep `false`.
         */
        get: {
            parameters: {
                query: {
                    type: "products" | "customer_prices" | "stock";
                    /** @description Yalnız `customer_prices` */
                    buyerId?: string;
                    /** @description Yalnız `stock` (F3.11c) */
                    warehouseId?: string;
                };
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Süreli bağlantı */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** Format: uri */
                            url: string;
                            /** Format: date-time */
                            expiresAt: string;
                            /** @description F3.15 dolu şablon `maxRows` satırda kesildi (fazlası şablona girmedi) */
                            truncated: boolean;
                            /** @description F3.15 şablona girebilen en çok satır (`imports.max_rows`) */
                            maxRows: number;
                        };
                    };
                };
                403: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/imports/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * İş durumu ve önizleme
         * @description Başka işletmenin işi 404. `preview_ready` iş `expiresAt` anında silinir (SF-08).
         */
        get: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description İş */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ImportJob"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/imports/{id}/apply": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Önizlemeyi uygula
         * @description F3.5c (US-031 AC3, SF-08). İzin `imports.run`; yalnız işi açan kullanıcı onaylar (S1 = A,
         *     başkası 403). İş `preview_ready` olmalı (değilse 409); `preview_ready → applying` ve outbox
         *     `import.apply_requested` aynı işlemde. Worker dosyayı yeniden okur, satırları taze veriyle
         *     yeniden doğrular ve hatasız satırları 500'lük partilerle uygular; ilerleme
         *     `GET /imports/{id}` ile izlenir, bitince `resultReportUrl` dolar. Süresi dolmuş önizleme 404.
         *     F3.11c: `stock` işi ve stok sütunu yazan `products` işi onay anında da `inventory.manage` ve depo
         *     kapsamını ister (yoksa 403, iş `preview_ready` kalır).
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Uygulanıyor (iş `applying`) */
                202: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ImportJob"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/files/upload-url": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Süreli imzalı yükleme URL'si (SF-09, NFR-49)
         * @description İzin `purpose`'a göre (F1.10): product_image → catalog.manage; logo → business.manage;
         *     delivery_photo → delivery.update_own; dispute_photo → orders.confirm_delivery veya
         *     orders.resolve_dispute; import → imports.run. Tür veya boyut sınırı aşılırsa 422 FILE_INVALID.
         *     Platform dosyası yüklemesi bu uçta yok (F1.10 kararı); X-Business-Id zorunlu.
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": {
                        /** @enum {string} */
                        purpose: "product_image" | "logo" | "delivery_photo" | "dispute_photo" | "import";
                        contentType: string;
                        sizeBytes: number;
                    };
                };
            };
            responses: {
                /** @description URL */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** Format: uuid */
                            fileId: string;
                            /** Format: uri */
                            uploadUrl: string;
                            /** @enum {string} */
                            method: "PUT";
                            headers: {
                                [key: string]: string;
                            };
                            /** Format: date-time */
                            expiresAt: string;
                        };
                    };
                };
                401: components["responses"]["Error"];
                403: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/files/{id}/complete": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Yüklemeyi tamamla ve doğrula (boyut + ilk 16 bayt imzası)
         * @description Dosyayı oluşturan işletmenin bağlamında çağrılır; başka işletmenin dosyası 404.
         *     Geçersiz dosya → nesne silinir, satır rejected, 422 FILE_INVALID. Aynı dosya için
         *     tekrar çağrı mevcut durumu döner (ready → 200, rejected → 422).
         */
        post: {
            parameters: {
                query?: never;
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Hazır */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** Format: uuid */
                            fileId: string;
                            /** @enum {string} */
                            status: "ready";
                            contentType: string;
                            sizeBytes: number;
                            /**
                             * Format: uri
                             * @description Yalnızca public dosyada CDN adresi
                             */
                            url?: string;
                        };
                    };
                };
                401: components["responses"]["Error"];
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/notifications": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Uygulama içi bildirimler (US-054 AC1; en yeni önce) */
        get: {
            parameters: {
                query?: {
                    cursor?: components["parameters"]["Cursor"];
                    limit?: components["parameters"]["Limit"];
                };
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            items: components["schemas"]["Notification"][];
                            nextCursor: string | null;
                        };
                    };
                };
                401: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/notifications/read": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Okundu işaretle */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": {
                        ids?: string[];
                        all?: boolean;
                    };
                };
            };
            responses: {
                /** @description Güncellendi */
                204: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
                401: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/notifications/preferences": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Bildirim tercihleri (US-054 AC2); anahtar bildirim türü, değer push açık mı */
        put: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": {
                        [key: string]: boolean;
                    };
                };
            };
            responses: {
                /** @description Güncellendi; tüm türlerin güncel tercihi */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            [key: string]: boolean;
                        };
                    };
                };
                401: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/push-tokens": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Cihaz push anahtarını kaydet (anahtar başka kullanıcıdaysa bu kullanıcıya taşınır) */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": {
                        /** @description ExponentPushToken[...] */
                        token: string;
                        /** @enum {string} */
                        platform: "ios" | "android";
                    };
                };
            };
            responses: {
                /** @description Kaydedildi */
                204: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
                401: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/dashboard": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Rol bazlı dashboard kartları (US-056) */
        get: {
            parameters: {
                query?: {
                    range?: "today" | "week" | "month" | "custom";
                    from?: string;
                    to?: string;
                };
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Kartlar */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            cards?: components["schemas"]["DashboardCard"][];
                        };
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/i18n/{lang}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Arayüz çevirileri (önbelleklenebilir, ETag; US-058, F1.3)
         * @description Dilin bütün arayüz anahtarları. Dilde eksik olan anahtar varsayılan dilin (az) değeriyle
         *     gelir (US-058 AC3). Yanıt `Cache-Control: no-cache` taşır: istemci önbelleğini her
         *     kullanımda `If-None-Match` ile doğrular; değişiklik yoksa `304`.
         */
        get: {
            parameters: {
                query?: never;
                header?: {
                    "If-None-Match"?: string;
                };
                path: {
                    /**
                     * @description Dil kodu. `languages` tablosunda olmayan (ör. `xx`) veya pasif (`is_active = false`)
                     *     dil `404 NOT_FOUND` döner; bu yüzden şema enum değildir.
                     */
                    lang: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Anahtar → metin sözlüğü */
                200: {
                    headers: {
                        /** @description Sözlüğün sürüm özeti (güçlü ETag) */
                        ETag?: string;
                        "Cache-Control"?: string;
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            [key: string]: string;
                        };
                    };
                };
                /** @description İstemcideki sürüm güncel (gövde yok) */
                304: {
                    headers: {
                        ETag?: string;
                        [name: string]: unknown;
                    };
                    content?: never;
                };
                404: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/app-config": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Mobil minimum sürüm ve genel ayarlar (US-060) — sürümsüz uç nokta */
        get: {
            parameters: {
                query: {
                    platform: "ios" | "android";
                    version: string;
                };
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Yapılandırma */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            minVersion: string;
                            recommendedVersion: string;
                            updateRequired: boolean;
                            /**
                             * Format: uri
                             * @description Mağaza veya test dağıtım bağlantısı; ayarlanmamışsa alan yok (F1.14b)
                             */
                            storeUrl?: string;
                            maintenance: boolean;
                        };
                    };
                };
                422: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/health": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Sağlık kontrolü (veritabanı ve Redis) */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Sağlıklı */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
                /** @description Bağımlılık erişilemiyor */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/sellers": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Toptancılar (platform rolü super_admin, operations) */
        get: {
            parameters: {
                query?: {
                    cursor?: components["parameters"]["Cursor"];
                    limit?: components["parameters"]["Limit"];
                };
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste (yeniden eskiye) */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            items: components["schemas"]["AdminSeller"][];
                            nextCursor: string | null;
                        };
                    };
                };
                403: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        put?: never;
        /**
         * Toptancı aç (US-009; platform rolü super_admin, operations)
         * @description Tek işlemde işletme (`created_via = admin`, `active`), `seller` yeteneği (`approved`), satıcı profili, hizmet bölgeleri, seçilen planın aboneliği, işletme admin rolü, yetkilinin kullanıcı kaydı (yoksa) ve aktivasyon daveti (`invitation.seller_activation_days`) oluşur. Aktivasyon SMS'i işlemden sonra gider; gönderilemezse işletme yine oluşur ve `activationSmsSent: false` döner. Aynı VÖEN herhangi bir işletmede kayıtlıysa `409`. `applicationId` verilirse (F2.2) başvuru aynı işlemde `approved` olur ve işletmeye bağlanır; başvuru yoksa `404`, `pending` değilse `409 INVALID_STATE_TRANSITION`.
         */
        post: {
            parameters: {
                query?: never;
                header?: {
                    "Idempotency-Key"?: components["parameters"]["IdempotencyKey"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": {
                        legalName: string;
                        voen: components["schemas"]["Voen"];
                        /** Format: uuid */
                        regionId: string;
                        addressLine?: string;
                        ownerPhone: components["schemas"]["PhoneE164"];
                        ownerName: string;
                        /** Format: uuid */
                        planId: string;
                        serviceAreaRegionIds?: string[];
                        currency: components["schemas"]["CurrencyCode"];
                        /** @description IANA saat dilimi adı */
                        timezone: string;
                        /**
                         * Format: uuid
                         * @description Başvurudan açma (F2.2
                         */
                        applicationId?: string;
                    };
                };
            };
            responses: {
                /** @description Oluşturuldu */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** Format: uuid */
                            businessId: string;
                            /** Format: date-time */
                            invitationExpiresAt: string;
                            activationSmsSent: boolean;
                        };
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/sellers/{id}/activation": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Yeni aktivasyon daveti gönder (US-009 AC3)
         * @description İşletmenin açık admin davetleri geçersiz olur, aynı yetkiliye yeni davet ve SMS gider. İşletmede aktif admin üyeliği varsa `409 INVALID_STATE_TRANSITION`; toptancı yoksa `404`.
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Yeni davet oluşturuldu */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** Format: date-time */
                            invitationExpiresAt: string;
                            activationSmsSent: boolean;
                        };
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/seller-applications": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Toptancı başvuruları (US-008 AC1; platform rolü super_admin, operations) */
        get: {
            parameters: {
                query?: {
                    status?: "pending" | "approved" | "rejected";
                    cursor?: components["parameters"]["Cursor"];
                    limit?: components["parameters"]["Limit"];
                };
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste (yeniden eskiye) */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            items: components["schemas"]["SellerApplication"][];
                            nextCursor: string | null;
                        };
                    };
                };
                403: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/seller-applications/{id}/reject": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Başvuruyu reddet (platform rolü super_admin, operations)
         * @description Yalnızca `pending` başvuru; değilse `409 INVALID_STATE_TRANSITION`, yoksa `404`.
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Reddedildi */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["SellerApplication"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/buyers": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Perakendeciler (F2.18, US-015 AC1; platform rolü super_admin, operations, support)
         * @description Filtre: `all` (arşivliler hariç), `voen_pending` (VÖEN girilmiş, doğrulanmamış; moderasyon kuyruğu), `dormant` (bağlantısız hesap aşaması, F2.17 doldurur), `suspended`. Yeniden eskiye.
         */
        get: {
            parameters: {
                query?: {
                    filter?: "all" | "voen_pending" | "dormant" | "suspended";
                    cursor?: components["parameters"]["Cursor"];
                    limit?: components["parameters"]["Limit"];
                };
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            items: components["schemas"]["AdminBuyer"][];
                            nextCursor: string | null;
                        };
                    };
                };
                403: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/buyers/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Perakendeci kaydı (F2.18, US-015 AC1; super_admin, operations, support)
         * @description Toptancı, arşivli veya olmayan kayıt `404`. e-taxes.gov.az bağlantısı istemcide.
         */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Kayıt */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["AdminBuyer"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/buyers/{id}/verify": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * VÖEN doğrula / reddet (F2.18, US-015 AC2; super_admin, operations)
         * @description `verify`: `verified_at`, `verified_by` yazılır; dizinde rozet ve üstte sıralama. `reject`: VÖEN (ve türetilen hukuki tip) temizlenir; perakendecinin aktif adminlerine `voen_rejected` bildirimi (metin gerekçe koduna göre). Gerekçe sabit kod listesidir (outbox yükü ve bildirim serbest metin taşımaz, ADR-0010 §3); `note` yalnız audit'e yazılır. VÖEN yoksa `422 VOEN_REQUIRED`; zaten doğrulanmışsa `409 INVALID_STATE_TRANSITION`.
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        /** @constant */
                        decision: "verify";
                    } | {
                        /** @constant */
                        decision: "reject";
                        /** @enum {string} */
                        reason: "voen_not_found" | "name_mismatch" | "voen_inactive" | "other";
                        /** @description Yalnız audit; perakendeciye gitmez */
                        note?: string;
                    };
                };
            };
            responses: {
                /** @description Güncel kayıt */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["AdminBuyer"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/businesses/{id}/status": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Askıya al / kaldır / sil (F2.18, US-016 AC1–AC3; super_admin, operations)
         * @description Geçişler `BusinessStateMachine` ile (state-machines §9); tablo dışı `409 INVALID_STATE_TRANSITION`. `suspend` / `unsuspend` her işletmede: kullanıcıları işletme bağlamlı uçlarda `403 BUSINESS_SUSPENDED` alır, dizinden düşer; bağlantı, istek ve siparişler değişmez (AC1). `archive` (= admin "sil") yalnız perakendecide (değilse `422`): geçmişi (bağlantı, bağlantı isteği, engel; sipariş/belge/cari F3–F5) yoksa kayıt ve kişisel veri kalıcı silinir (`outcome: deleted`, AC3); varsa arşivlenir, `person_data` silinir, açık davetler kapanır, aktif bağlantılar platformca kapanır (`ended_by_side = platform`, `end_reason = business_archived`; toptancı adminlerine "bağlantı iptal edildi") (AC2). Arşivli veya olmayan işletme `404`. `reason` yalnız audit'te.
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        /** @enum {string} */
                        action: "suspend" | "unsuspend" | "archive";
                        reason: string;
                    };
                };
            };
            responses: {
                /** @description Sonuç */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** Format: uuid */
                            id: string;
                            /** @enum {string} */
                            outcome: "updated" | "archived" | "deleted";
                            /**
                             * @description Kalıcı silmede null
                             * @enum {string|null}
                             */
                            status: "active" | "suspended" | "archived" | null;
                        };
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/buyers/merge": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Mükerrer perakendecileri birleştir (US-016 AC4) */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": {
                        /** Format: uuid */
                        sourceId: string;
                        /** Format: uuid */
                        targetId: string;
                        reason: string;
                    };
                };
            };
            responses: {
                /** @description Birleştirildi */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/settings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Ayarlar (kapsam ile; US-017, F2.19; platform rolü super_admin)
         * @description Kayıttaki (`packages/shared/src/settings.ts`) her anahtar için bu kapsamdaki değer (yoksa `null`) ve bu kapsamda değer olmasaydı geçerli olacak miras değer ile kaynağı döner. Miras: platform kapsamında kod varsayılanı; plan kapsamında platform → varsayılan; işletme kapsamında işletmenin güncel aboneliğinin planı → platform → varsayılan. `scope=platform` iken `scopeId` verilmez; `plan` ve `business` için zorunludur. Olmayan plan veya işletme `404`.
         */
        get: {
            parameters: {
                query?: {
                    scope?: "platform" | "plan" | "business";
                    scopeId?: string;
                };
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Ayarlar (kayıt sırasıyla) */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @enum {string} */
                            scope: "platform" | "plan" | "business";
                            /** Format: uuid */
                            scopeId: string | null;
                            items: components["schemas"]["AdminSettingItem"][];
                        };
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        /**
         * Ayar güncelle (US-017; platform rolü super_admin)
         * @description Değer anahtarın tipine, alt/üst sınırına ve çapraz kuralına (`dormant.*`) uymazsa `422 SETTING_OUT_OF_RANGE` (US-017 AC3). Anahtar bu kapsamda yazılamıyorsa (`scopes`, US-017 "Kapsam") `422 SETTING_SCOPE_NOT_ALLOWED`. Eski ve yeni değer aynı işlemde audit'e yazılır (`setting.updated`, US-017 AC2). Olmayan plan veya işletme `404`. Yanıt, güncellenen anahtarın bu kapsamdaki güncel hâlidir.
         */
        put: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        /** @enum {string} */
                        scope: "platform" | "plan" | "business";
                        /** Format: uuid */
                        scopeId?: string | null;
                        key: string;
                        value: unknown;
                    };
                };
            };
            responses: {
                /** @description Güncellendi */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["AdminSettingItem"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/plans": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Planlar (yalnız okuma; F2.1a'da toptancı formu için öne alındı, yönetim F6.3) */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            items: components["schemas"]["AdminPlan"][];
                        };
                    };
                };
                403: components["responses"]["Error"];
            };
        };
        put?: never;
        /** Plan oluştur (US-055) */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["PlanInput"];
                };
            };
            responses: {
                /** @description Oluşturuldu */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/subscriptions/{businessId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Abonelik ata / ödeme işaretle / istisna (US-055) */
        put: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    businessId: string;
                };
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": {
                        /** Format: uuid */
                        planId?: string;
                        markPaid?: boolean;
                        paymentNote?: string;
                        overrides?: {
                            [key: string]: unknown;
                        };
                    };
                };
            };
            responses: {
                /** @description Güncellendi */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
            };
        };
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/catalog/{kind}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Genel katalog kaydı oluştur (regions)
         * @description Unvan ve rol şablonu (`job-titles`, `role-templates`, F2.9), birimler (`units`, `unit-conversions`, F3.1), kategori, marka ve faaliyet alanı (`categories`, `brands`, `activity-types`, F3.2a) kendi yollarında tanımlıdır.
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    kind: "regions";
                };
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": Record<string, never>;
                };
            };
            responses: {
                /** @description Oluşturuldu */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/catalog/{kind}/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Genel katalog kaydı güncelle / pasifleştir */
        patch: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    kind: string;
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": Record<string, never>;
                };
            };
            responses: {
                /** @description Güncellendi */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
            };
        };
        trace?: never;
    };
    "/api/v1/admin/catalog/categories": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Kategoriler, pasifler dahil (F3.2a, US-029)
         * @description Platform rolü `super_admin` veya `content` (F2.9 V1 ile aynı). Düz liste (seviye, sıra).
         */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Category"][];
                    };
                };
                403: components["responses"]["Error"];
            };
        };
        put?: never;
        /**
         * Kategori oluştur (US-029 AC1)
         * @description `parentId` yoksa üst kategori (seviye 1). Üst yoksa 422 `parentId: [not_found]`, pasifse `parentId: [inactive]`, 3. seviyedeyse `parentId: [max_depth]` (ağaç ≤ 3). Aynı üst altında herhangi bir dilde aynı ad 422 `name: [taken]` (K3). Üst kategori sonradan değişmez (K4).
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        /** Format: uuid */
                        parentId?: string | null;
                        name: components["schemas"]["CatalogName"];
                        sortOrder?: components["schemas"]["SortOrder"];
                    };
                };
            };
            responses: {
                /** @description Oluşturuldu */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Category"];
                    };
                };
                403: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/catalog/categories/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * Kategoriyi güncelle / pasifleştir
         * @description Silme ucu yoktur (R38): kategori yalnız pasifleşir. Pasif kategori ve altı ürün formu listesinde görünmez; onu kullanan kayıtlar etkilenmez.
         */
        patch: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": components["schemas"]["CatalogEntryPatch"];
                };
            };
            responses: {
                /** @description Güncellendi */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Category"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        trace?: never;
    };
    "/api/v1/admin/catalog/brands": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Markalar ve marka talepleri (F3.2a, US-029 AC2)
         * @description Platform rolü `super_admin` veya `content`. Yeniden eskiye, en çok 500; `status=requested` onay kuyruğudur. Talep eden işletme `requestedBy` alanında.
         */
        get: {
            parameters: {
                query?: {
                    status?: "requested" | "active" | "rejected";
                    q?: string;
                };
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["AdminBrand"][];
                    };
                };
                403: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        put?: never;
        /**
         * Marka oluştur (US-029 AC1)
         * @description Admin markası doğrudan `active` açılır. Ad tekliği `POST /catalog/brands` ile aynı (422 `name: [taken]`).
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        name: string;
                    };
                };
            };
            responses: {
                /** @description Oluşturuldu */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["AdminBrand"];
                    };
                };
                403: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/catalog/brands/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * Marka talebini onayla / reddet, adı düzelt, pasifleştir
         * @description `status`: `requested → active` (onay) veya `requested → rejected` (red); başka geçiş 409 `INVALID_STATE_TRANSITION` (state-machines §13). Karar talebi gönderen (hâlâ aktif üyeyse) ve toptancının aktif adminlerine bildirilir (`brand_request_approved` / `brand_request_rejected`). `isActive` yalnız `active` markada değişir (aksi 409). Silme ucu yoktur (R38).
         */
        patch: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        name?: string;
                        /** @enum {string} */
                        status?: "active" | "rejected";
                        isActive?: boolean;
                    };
                };
            };
            responses: {
                /** @description Güncellendi */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["AdminBrand"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        trace?: never;
    };
    "/api/v1/admin/catalog/activity-types": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Faaliyet alanları, pasifler dahil (F3.2a)
         * @description Platform rolü `super_admin` veya `content`. Kayıt formu listesi `GET /catalog/activity-types` (yalnız aktifler).
         */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ActivityTypeAdmin"][];
                    };
                };
                403: components["responses"]["Error"];
            };
        };
        put?: never;
        /**
         * Faaliyet alanı oluştur (US-029 AC1)
         * @description Herhangi bir dilde var olan bir adla 422 `name: [taken]`.
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        name: components["schemas"]["CatalogName"];
                        sortOrder?: components["schemas"]["SortOrder"];
                    };
                };
            };
            responses: {
                /** @description Oluşturuldu */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ActivityTypeAdmin"];
                    };
                };
                403: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/catalog/activity-types/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * Faaliyet alanını güncelle / pasifleştir
         * @description Silme ucu yoktur (R38). Pasif tür kayıt formunda görünmez; onu seçmiş perakendeciler etkilenmez.
         */
        patch: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": components["schemas"]["CatalogEntryPatch"];
                };
            };
            responses: {
                /** @description Güncellendi */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ActivityTypeAdmin"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        trace?: never;
    };
    "/api/v1/admin/catalog/units": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Birimler (pasifler dahil) ve dönüşümler (F3.1, US-028)
         * @description Platform rolü `super_admin` veya `content` (F2.9 V1 ile aynı).
         */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["UnitCatalog"];
                    };
                };
                403: components["responses"]["Error"];
            };
        };
        put?: never;
        /**
         * Birim oluştur (US-028 AC1)
         * @description Aktif açılır ve ürün formunda hemen seçilebilir. `code` benzersiz (aksi 422 `code: [taken]`); `code` ve `kind` sonradan değişmez. Toptancı kullanıcısının birim açma yolu yoktur (AC4).
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        code: components["schemas"]["UnitCode"];
                        kind: components["schemas"]["UnitKind"];
                        name: components["schemas"]["CatalogName"];
                        abbreviation: components["schemas"]["UnitAbbreviation"];
                        allowsDecimal: boolean;
                    };
                };
            };
            responses: {
                /** @description Oluşturuldu */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Unit"];
                    };
                };
                403: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/catalog/units/{code}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * Birimi güncelle / pasifleştir (US-028 AC3)
         * @description Silme ucu yoktur: birim yalnız pasifleştirilir (AC3, R38). Pasif birim `GET /catalog/units`'te görünmez; onu kullanan kayıtlar etkilenmez.
         */
        patch: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    code: components["schemas"]["UnitCode"];
                };
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        name?: components["schemas"]["CatalogName"];
                        abbreviation?: components["schemas"]["UnitAbbreviation"];
                        allowsDecimal?: boolean;
                        isActive?: boolean;
                    };
                };
            };
            responses: {
                /** @description Güncellendi */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Unit"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        trace?: never;
    };
    "/api/v1/admin/catalog/unit-conversions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Dönüşüm oranı kaydet (US-028 AC2)
         * @description `1 fromCode = factor toCode` (ör. 1 KGM = 1000 GRM). Varsa oran güncellenir. İki birim var olmalı (aksi 422 `fromCode|toCode: [not_found]`), aynı türde olmalı (`toCode: [kind_mismatch]`), farklı olmalı (`toCode: [same_unit]`); ters yön kayıtlıysa `toCode: [reverse_exists]`.
         */
        put: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        fromCode: components["schemas"]["UnitCode"];
                        toCode: components["schemas"]["UnitCode"];
                        factor: components["schemas"]["UnitFactor"];
                    };
                };
            };
            responses: {
                /** @description Kaydedildi */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["UnitConversion"];
                    };
                };
                403: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/catalog/unit-conversions/{fromCode}/{toCode}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Dönüşüm oranını sil */
        delete: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    fromCode: components["schemas"]["UnitCode"];
                    toCode: components["schemas"]["UnitCode"];
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Silindi */
                204: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
            };
        };
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/catalog/role-templates": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Rol şablonları, izinleri ve sürümleriyle (US-012)
         * @description Platform rolü `super_admin` veya `content` (F2.9 V1).
         */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            items: components["schemas"]["AdminRoleTemplate"][];
                        };
                    };
                };
                403: components["responses"]["Error"];
            };
        };
        put?: never;
        /**
         * Rol şablonu oluştur (US-012 AC1)
         * @description Şablon hiçbir zaman işletme admini değildir. İzinler şablonun yeteneğine ait olmalı ve kapsam iznin seçeneklerinden biri olmalı (aksi 422). Aynı işlemde yeteneğin var olan tüm işletmelerine rol olarak kopyalanır (F2.9 V4). `code` benzersiz (aksi 422 `code: [taken]`).
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        code: components["schemas"]["CatalogCode"];
                        name: components["schemas"]["CatalogName"];
                        /** @enum {string} */
                        capability: "seller" | "buyer";
                        permissions: components["schemas"]["RolePermission"][];
                    };
                };
            };
            responses: {
                /** @description Oluşturuldu */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["AdminRoleTemplate"];
                    };
                };
                403: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/catalog/role-templates/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * Rol şablonunu güncelle (US-012 AC2)
         * @description İzin listesi değişirse `version` 1 artar, işletmelerin kopyaları değişmez ve şablondan rolü olan her arşivlenmemiş işletmenin aktif adminlerine "yeni şablon sürümü" bildirimi gider (outbox `role_template.version_published`). Yalnız ad değişikliği sürüm artırmaz (F2.9 V2). İşletme admin şablonunun izinleri değişmez (422 `permissions: [admin_template_locked]`, V6). `code` ve `capability` değişmez.
         */
        patch: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        name?: components["schemas"]["CatalogName"];
                        permissions?: components["schemas"]["RolePermission"][];
                    };
                };
            };
            responses: {
                /** @description Güncellendi */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["AdminRoleTemplate"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        trace?: never;
    };
    "/api/v1/admin/catalog/job-titles": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Unvanlar, pasifler dahil (US-012)
         * @description Platform rolü `super_admin` veya `content` (F2.9 V1). `inUse` silinebilirliği gösterir (AC3).
         */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            items: components["schemas"]["AdminJobTitle"][];
                        };
                    };
                };
                403: components["responses"]["Error"];
            };
        };
        put?: never;
        /**
         * Unvan oluştur (US-012 AC1)
         * @description Şablon unvanla aynı yetenekte olmalı (aksi 422 `roleTemplateId: [capability]`). Aktif unvan işletmelerin davet ekranında (`GET /team/job-titles`) hemen görünür.
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        code: components["schemas"]["CatalogCode"];
                        name: components["schemas"]["CatalogName"];
                        /** @enum {string} */
                        capability: "seller" | "buyer";
                        /** Format: uuid */
                        roleTemplateId: string;
                    };
                };
            };
            responses: {
                /** @description Oluşturuldu */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["AdminJobTitle"];
                    };
                };
                403: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/catalog/job-titles/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /**
         * Kullanılmayan unvanı sil (US-012 AC3)
         * @description Bir üyelik (`removed` dahil) veya davet unvanı gösteriyorsa `409 JOB_TITLE_IN_USE`; yalnız pasifleştirilebilir (F2.9 V7).
         */
        delete: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Silindi */
                204: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                409: components["responses"]["Error"];
            };
        };
        options?: never;
        head?: never;
        /**
         * Unvanı güncelle / pasifleştir (US-012 AC3)
         * @description Pasif unvan davet ekranında görünmez; var olan üyelikler etkilenmez. `code` ve `capability` değişmez.
         */
        patch: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: components["parameters"]["Id"];
                };
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        name?: components["schemas"]["CatalogName"];
                        /** Format: uuid */
                        roleTemplateId?: string;
                        isActive?: boolean;
                    };
                };
            };
            responses: {
                /** @description Güncellendi */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["AdminJobTitle"];
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        trace?: never;
    };
    "/api/v1/admin/translations": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Arayüz çevirileri ve eksik anahtar raporu */
        get: {
            parameters: {
                query?: {
                    missing?: boolean;
                };
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Liste */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
            };
        };
        /** Çeviri güncelle (US-058) */
        put: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": {
                        key: string;
                        lang: components["schemas"]["LanguageCode"];
                        value: string;
                    };
                };
            };
            responses: {
                /** @description Güncellendi */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
            };
        };
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/impersonations": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Salt-okunur kullanıcı taklidi başlat (US-018) */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": {
                        /** Format: uuid */
                        targetUserId: string;
                        /** Format: uuid */
                        targetBusinessId: string;
                        reason: string;
                    };
                };
            };
            responses: {
                /** @description Taklit oturumu anahtarları */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/audit-logs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Audit log, kiracı (F6.2, US-057 AC2; `audit.view`)
         * @description Yalnız `X-Business-Id` bağlamındaki işletmenin kayıtları; işletme parametre olarak verilemez (DEFINER `audit_log_page` işletmeyi bağlamdan alır). `business_id` boş (platform geneli) kayıtlar görünmez. Sıra `occurredAt desc, id desc`. Aralık: `to` yoksa şimdi, `from` yoksa `to − audit.max_range_days` (366); daha uzun aralık `422 VALIDATION_FAILED` (`reason: AUDIT_RANGE_TOO_LONG`). Aktör (M3): `user` aktörünün adı yalnız işletmenin (herhangi durumdaki) üyesiyse; `platform` aktöründe `userId`, `name`, `before`, `after` null (admin gerekçesi ve iç notu gösterilmez); `system` adsız. 🔒 alanlar `***`; IP dönmez. Yalnız okuma (US-057 AC3).
         */
        get: {
            parameters: {
                query?: {
                    /** @description Virgülle ayrılmış işlem adları (tam eşleşme, en çok 20; `@b2b/shared` AUDIT_ACTIONS) */
                    action?: components["parameters"]["AuditAction"];
                    actorUserId?: components["parameters"]["AuditActorUserId"];
                    from?: components["parameters"]["AuditFrom"];
                    to?: components["parameters"]["AuditTo"];
                    cursor?: components["parameters"]["Cursor"];
                    limit?: components["parameters"]["Limit"];
                };
                header: {
                    "X-Business-Id": components["parameters"]["BusinessId"];
                };
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Sayfa */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["AuditLogPage"];
                    };
                };
                403: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/audit-logs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Audit log, platform (F6.2, US-057; platform rolü super_admin, operations, support)
         * @description Tüm işletmeler (platform geneli kayıtlar dahil); `businessId` ile tek işletme. Aktör adı ve `businessName` dolu. Süzgeç, sıra ve aralık kiracı ucuyla aynı. 🔒 alanlar `***`; IP dönmez.
         */
        get: {
            parameters: {
                query?: {
                    businessId?: string;
                    /** @description Virgülle ayrılmış işlem adları (tam eşleşme, en çok 20; `@b2b/shared` AUDIT_ACTIONS) */
                    action?: components["parameters"]["AuditAction"];
                    actorUserId?: components["parameters"]["AuditActorUserId"];
                    from?: components["parameters"]["AuditFrom"];
                    to?: components["parameters"]["AuditTo"];
                    cursor?: components["parameters"]["Cursor"];
                    limit?: components["parameters"]["Limit"];
                };
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Sayfa */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["AuditLogPage"];
                    };
                };
                403: components["responses"]["Error"];
                422: components["responses"]["Error"];
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/dev/sms-outbox": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Mock SMS kutusu — yalnızca development ve staging (NFR-96). Production'da 404. */
        get: {
            parameters: {
                query?: {
                    phone?: components["schemas"]["PhoneE164"];
                };
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Son 50 mesaj */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/dev/storage": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Yerel dosya deposundan okuma (imzalı, süreli) — production'da yok */
        get: {
            parameters: {
                query: {
                    token: string;
                };
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Dosya içeriği */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/octet-stream": string;
                    };
                };
                403: components["responses"]["Error"];
                404: components["responses"]["Error"];
            };
        };
        /**
         * Yerel dosya deposuna yükleme (STORAGE_PROVIDER=local, ADR-0023) — production'da yok
         * @description `token` (sorgu parametresi), `local` deposunun ürettiği imzalı (HMAC) ve süreli yükleme bağlantısıdır. İmza veya süre
         *     geçersizse, Content-Type ya da gövde boyutu imzadakinden farklıysa veya nesne zaten yazılmışsa
         *     (tek yazım, R2'de `If-None-Match: *`) 403.
         */
        put: {
            parameters: {
                query: {
                    token: string;
                };
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/octet-stream": string;
                };
            };
            responses: {
                /** @description Yüklendi */
                204: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
                403: components["responses"]["Error"];
            };
        };
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        /** @description Audit kaydı (F6.2). `ip` yanıtta yoktur; 🔒 alanlar `***`. */
        AuditLogEntry: {
            /** @description bigserial */
            id: string;
            /** Format: date-time */
            occurredAt: string;
            actor: {
                /** @enum {string} */
                type: "user" | "system" | "platform";
                /** Format: uuid */
                userId: string | null;
                /** @description İstemci null adı `user` için "Kullanıcı", `platform` için "Platform ekibi", `system` için "Sistem" gösterir (M3) */
                name: string | null;
            };
            impersonated: boolean;
            /** Format: uuid */
            businessId: string | null;
            /** @description Yalnız platform ucunda dolu */
            businessName: string | null;
            action: string;
            targetType: string;
            targetId: string;
            /** @description Önceki değer (maskeli) */
            before: unknown;
            /** @description Yeni değer (maskeli) */
            after: unknown;
            requestId: string | null;
        };
        AuditLogPage: {
            items: components["schemas"]["AuditLogEntry"][];
            nextCursor: string | null;
        };
        Error: {
            code: components["schemas"]["ErrorCode"];
            /** @description Accept-Language dilinde */
            message: string;
            requestId: string;
            /** @description Örn. alan hataları { field: [mesaj] }, retryAfter, available */
            details?: {
                [key: string]: unknown;
            };
        };
        /** @enum {string} */
        ErrorCode: "VALIDATION_FAILED" | "UNAUTHENTICATED" | "PERMISSION_DENIED" | "CAPABILITY_REQUIRED" | "NOT_FOUND" | "INVALID_STATE_TRANSITION" | "IDEMPOTENCY_CONFLICT" | "RATE_LIMITED" | "CONFIRMATION_REQUIRED" | "OTP_RATE_LIMITED" | "OTP_INVALID" | "OTP_EXPIRED" | "OTP_LOCKED" | "SMS_UNAVAILABLE" | "SEARCH_UNAVAILABLE" | "TOTP_REQUIRED" | "TOTP_INVALID" | "REFRESH_TOKEN_REUSED" | "USER_DISABLED" | "BUSINESS_SUSPENDED" | "SUBSCRIPTION_READ_ONLY" | "ENTITLEMENT_LIMIT_REACHED" | "VOEN_INVALID" | "VOEN_ALREADY_REGISTERED" | "VOEN_REQUIRED" | "SELLER_APPLICATION_ALREADY_PENDING" | "PHONE_ALREADY_REGISTERED" | "LAST_ADMIN_PROTECTED" | "MEMBER_ALREADY_EXISTS" | "CONNECTION_ALREADY_ACTIVE" | "CONNECTION_REQUEST_ALREADY_PENDING" | "CONNECTION_REQUEST_EXPIRED" | "CONNECTION_BLOCKED" | "CONNECTION_COOLDOWN_ACTIVE" | "CONNECTION_DAILY_QUOTA_EXCEEDED" | "CONNECTION_NOT_ACTIVE" | "PRICE_NOT_AVAILABLE" | "QTY_NOT_MULTIPLE" | "BELOW_MIN_ORDER_QTY" | "BELOW_MIN_ORDER_AMOUNT" | "VARIANT_UNAVAILABLE" | "CURRENCY_MISMATCH" | "STOCK_INSUFFICIENT" | "ORDER_QTY_INCREASE_NOT_ALLOWED" | "ORDER_EMPTY_USE_REJECT" | "DELIVERY_PHOTO_REQUIRED" | "DELIVERY_TIMESTAMP_TOO_OLD" | "FILE_INVALID" | "IMPORT_TOO_MANY_ROWS" | "SETTING_OUT_OF_RANGE" | "SETTING_SCOPE_NOT_ALLOWED" | "JOB_TITLE_IN_USE" | "PRICE_LIST_IN_USE" | "PRICE_LIST_DEFAULT_PROTECTED" | "STOCK_MODE_MISMATCH" | "STOCK_UNCOUNTED_VARIANTS" | "CART_NOT_OPEN" | "CART_ITEM_LIMIT" | "BRANCH_INACTIVE" | "CART_EMPTY" | "BRANCH_ADDRESS_REQUIRED" | "ORDER_DOCUMENT_NOT_AVAILABLE" | "COURIER_NOT_ELIGIBLE" | "DELIVERY_PROVIDER_NOT_AVAILABLE" | "DELIVERY_TIMESTAMP_IN_FUTURE" | "DELIVERY_PHOTO_INVALID" | "CASH_COLLECTION_NOT_AVAILABLE" | "ORDER_CANCEL_NOT_ALLOWED" | "LEDGER_OPENING_EXISTS" | "LEDGER_PAIR_NOT_FOUND" | "LEDGER_ALREADY_REVERSED" | "INTERNAL_ERROR";
        /** @example +994501234567 */
        PhoneE164: string;
        Voen: string;
        /** @enum {string} */
        LanguageCode: "az" | "ru" | "tr" | "en";
        /** @example AZN */
        CurrencyCode: string;
        /** @example 12.50 */
        Decimal: string;
        Money: {
            amount: components["schemas"]["Decimal"];
            currency: components["schemas"]["CurrencyCode"];
        };
        ActivityType: {
            /** Format: uuid */
            id: string;
            name: components["schemas"]["LocalizedText"];
            sortOrder: number;
        };
        Region: {
            /** Format: uuid */
            id: string;
            /** @example AZ */
            countryCode: string;
            /**
             * Format: uuid
             * @description Rayonun bağlı olduğu şehir
             */
            parentId: string | null;
            /** @enum {string} */
            type: "city" | "district";
            name: components["schemas"]["LocalizedText"];
        };
        LocalizedText: {
            az?: string;
            ru?: string;
            tr?: string;
            en?: string;
        };
        DeviceInfo: {
            /** @enum {string} */
            type?: "web" | "ios" | "android";
            name?: string;
            appVersion?: string;
        };
        TokenPair: {
            accessToken: string;
            /** @description saniye (900) */
            expiresIn: number;
            /** @description Yalnızca mobil; web'de cookie */
            refreshToken?: string;
        };
        /** @description nextStep = none iken accessToken ve expiresIn dolu (oturum açıldı). nextStep = register iken oturum açılmaz; accessToken yok, pendingToken kayıt için kısa ömürlü anahtardır (F1.5b). */
        AuthResult: {
            accessToken?: string;
            /** @description saniye (900) */
            expiresIn?: number;
            /** @description Yalnızca mobil; web'de cookie */
            refreshToken?: string;
            /** @enum {string} */
            nextStep: "none" | "register" | "totp" | "totp_setup";
            /** @description nextStep = register (kayıt, F2.3; telefonu taşır, 15 dk) veya totp / totp_setup (yalnızca /auth/totp/* uçlarında geçerli ön oturum, F1.6) ise. Erişim anahtarı olarak kabul edilmez. */
            pendingToken?: string;
            memberships: components["schemas"]["MembershipSummary"][];
        };
        Session: {
            /** Format: uuid */
            id?: string;
            deviceType?: string;
            deviceName?: string;
            city?: string;
            /** Format: date-time */
            lastUsedAt?: string;
            current?: boolean;
        };
        MembershipSummary: {
            /**
             * Format: uuid
             * @description F1.8b
             */
            membershipId?: string;
            /** Format: uuid */
            businessId?: string;
            businessName?: string;
            /**
             * @description F1.8b: askıdaki / arşivli işletme listede görünür ama işletme bağlamlı uçlar 403 BUSINESS_SUSPENDED döner
             * @enum {string}
             */
            businessStatus?: "active" | "suspended" | "dormant" | "archived";
            /** @enum {string} */
            capability?: "seller" | "buyer";
            roleName?: string;
        };
        Me: {
            /** Format: uuid */
            id?: string;
            fullName?: string;
            phone?: components["schemas"]["PhoneE164"];
            preferredLanguage?: components["schemas"]["LanguageCode"];
            timezone?: string | null;
            platformRole?: string | null;
            /** @description TOTP kurulu ve etkin mi (F1.6) */
            totpEnabled?: boolean;
            /** @description Kullanıcının aktif bir işletme admini üyeliği var ve TOTP kurulu değil (US-002 AC3, F1.8b) */
            twoFactorRecommended?: boolean;
            memberships?: components["schemas"]["MembershipSummary"][];
            /**
             * Format: uuid
             * @description Son kullanılan işletme; aktif üyeliği kalmadıysa null (US-003 AC1, F2.7). İstemci işletme seçicide varsayılan alır.
             */
            lastBusinessId?: string | null;
            activeBusiness?: {
                /** Format: uuid */
                id?: string;
                /**
                 * @description Rolün yeteneği, işletmede onaylıysa. Yetenek onaylı değilse (beklemede / askıda) null; bu durumda işletme bağlamlı uçlar 403 CAPABILITY_REQUIRED döner (F1.8b).
                 * @enum {string|null}
                 */
                capability?: "seller" | "buyer" | null;
                timezone?: string;
                currency?: components["schemas"]["CurrencyCode"];
                permissions?: components["schemas"]["RolePermission"][];
                subscriptionStatus?: string;
            };
        };
        TeamMember: {
            /**
             * Format: uuid
             * @description Üyelik kimliği
             */
            id: string;
            /** Format: uuid */
            userId: string;
            fullName: string;
            phone: components["schemas"]["PhoneE164"];
            /** Format: uuid */
            roleId: string;
            /** Format: uuid */
            jobTitleId: string;
            /** Format: uuid */
            branchId: string | null;
            /** Format: uuid */
            warehouseId: string | null;
            regionIds: string[];
            isBusinessAdmin: boolean;
            isSelf: boolean;
            /** Format: date-time */
            joinedAt: string | null;
        };
        TeamInvitation: {
            /** Format: uuid */
            id: string;
            phone: components["schemas"]["PhoneE164"];
            /** Format: uuid */
            roleId: string;
            /** Format: uuid */
            jobTitleId: string;
            /** Format: uuid */
            branchId: string | null;
            /** Format: uuid */
            warehouseId: string | null;
            /** Format: date-time */
            expiresAt: string;
            /** Format: date-time */
            createdAt: string;
        };
        TeamScopeOptions: {
            branches: components["schemas"]["TeamScopeOption"][];
            warehouses: components["schemas"]["TeamScopeOption"][];
        };
        TeamScopeOption: {
            /** Format: uuid */
            id: string;
            name: string;
        };
        TeamRole: {
            /** Format: uuid */
            id: string;
            name: components["schemas"]["LocalizedText"];
            /** @enum {string} */
            capability: "seller" | "buyer";
            isBusinessAdmin: boolean;
            /** Format: uuid */
            sourceTemplateId: string | null;
            isCustom: boolean;
            permissions: components["schemas"]["RolePermission"][];
        };
        RoleTemplate: {
            /** Format: uuid */
            id: string;
            code: string;
            name: components["schemas"]["LocalizedText"];
            /** @enum {string} */
            capability: "seller" | "buyer";
            permissions: components["schemas"]["RolePermission"][];
        };
        /** @description Özel rol adı; en az bir dil, her biri 1–80 karakter. */
        RoleName: {
            az?: string;
            ru?: string;
            tr?: string;
        };
        JobTitle: {
            /** Format: uuid */
            id: string;
            code: string;
            name: components["schemas"]["LocalizedText"];
            /** @enum {string} */
            capability: "seller" | "buyer";
            /** Format: uuid */
            roleTemplateId: string | null;
        };
        /** @description Benzersiz kod (seed eşleşme anahtarı); sonradan değişmez (F2.9 V5). */
        CatalogCode: string;
        /** @description Katalog adı; az, ru, tr zorunlu, en isteğe bağlı (ADR-0007); her biri 1–80 karakter. */
        CatalogName: {
            az: string;
            ru: string;
            tr: string;
            en?: string;
        };
        /** @description UN/ECE Rec 20 kodu (ör. `KGM`, `XCT`); sonradan değişmez (F3.1 K1). */
        UnitCode: string;
        /** @enum {string} */
        UnitKind: "count" | "weight" | "volume" | "length" | "area" | "package";
        /** @description Kısaltma; az, ru, tr zorunlu, en isteğe bağlı; her biri 1–16 karakter. */
        UnitAbbreviation: {
            az: string;
            ru: string;
            tr: string;
            en?: string;
        };
        /**
         * @description Dönüşüm oranı; `> 0`, en çok 12 tam ve 6 ondalık hane (`numeric(18,6)`).
         * @example 1000
         */
        UnitFactor: string;
        Unit: {
            code: components["schemas"]["UnitCode"];
            kind: components["schemas"]["UnitKind"];
            name: components["schemas"]["LocalizedText"];
            abbreviation: components["schemas"]["LocalizedText"];
            allowsDecimal: boolean;
            isActive: boolean;
        };
        UnitConversion: {
            fromCode: components["schemas"]["UnitCode"];
            toCode: components["schemas"]["UnitCode"];
            factor: components["schemas"]["UnitFactor"];
        };
        UnitCatalog: {
            items: components["schemas"]["Unit"][];
            conversions: components["schemas"]["UnitConversion"][];
        };
        /** @description Listede sıra (küçük önce). */
        SortOrder: number;
        /** @description Kategori / faaliyet alanı güncellemesi (F3.2a); en az bir alan. */
        CatalogEntryPatch: {
            name?: components["schemas"]["CatalogName"];
            sortOrder?: components["schemas"]["SortOrder"];
            isActive?: boolean;
        };
        Category: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            parentId: string | null;
            name: components["schemas"]["LocalizedText"];
            depth: number;
            sortOrder: number;
            isActive: boolean;
        };
        BrandOption: {
            /** Format: uuid */
            id: string;
            /** @description Marka adı tek metin (F3 V4) */
            name: string;
        };
        BrandRequest: {
            /** Format: uuid */
            id: string;
            name: string;
            /** @enum {string} */
            status: "requested" | "active" | "rejected";
            isActive: boolean;
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            decidedAt: string | null;
        };
        AdminBrand: components["schemas"]["BrandRequest"] & {
            /** @description Talep eden toptancı; admin markasında null */
            requestedBy: {
                /** Format: uuid */
                businessId: string;
                legalName: string | null;
            } | null;
        };
        ActivityTypeAdmin: {
            /** Format: uuid */
            id: string;
            name: components["schemas"]["LocalizedText"];
            sortOrder: number;
            isActive: boolean;
        };
        AdminRoleTemplate: {
            /** Format: uuid */
            id: string;
            code: string;
            name: components["schemas"]["LocalizedText"];
            /** @enum {string} */
            capability: "seller" | "buyer";
            /** @description true ise izinleri değişmez (V6) */
            isBusinessAdmin: boolean;
            version: number;
            permissions: components["schemas"]["RolePermission"][];
            /** Format: date-time */
            updatedAt: string;
        };
        AdminJobTitle: {
            /** Format: uuid */
            id: string;
            code: string;
            name: components["schemas"]["LocalizedText"];
            /** @enum {string} */
            capability: "seller" | "buyer";
            /** Format: uuid */
            roleTemplateId: string | null;
            isActive: boolean;
            /** @description Üyelik veya davet gösteriyor; silinemez (AC3) */
            inUse: boolean;
        };
        RolePermission: {
            /** @example orders.approve */
            code: string;
            /** @enum {string} */
            scope: "all" | "branch" | "warehouse" | "assigned";
        };
        Business: {
            /** Format: uuid */
            id?: string;
            legalName?: string;
            voen?: string | null;
            legalType?: string | null;
            /** Format: uuid */
            regionId?: string;
            addressLine?: string | null;
            businessPhone?: string | null;
            logoUrl?: string | null;
            /** Format: uuid */
            logoFileId?: string | null;
            /** @description 🔒 Yalnız `GET|PATCH /business` (kendi işletmesi, `business.manage`). */
            contactName?: string | null;
            /** @description 🔒 */
            personalPhone?: string | null;
            /** @description 🔒 */
            email?: string | null;
            status?: string;
            verified?: boolean;
            profileCompleteness?: number;
            timezone?: string;
            currency?: components["schemas"]["CurrencyCode"];
        };
        BusinessUpdate: {
            legalName?: string;
            voen?: components["schemas"]["Voen"];
            /** Format: uuid */
            regionId?: string;
            addressLine?: string;
            businessPhone?: string;
            /**
             * Format: uuid
             * @description Bu işletmenin hazır `logo` dosyası (`/files` akışı); `null` logoyu kaldırır (F2.10b).
             */
            logoFileId?: string | null;
            contactName?: string;
            /** @description 🔒 `null` siler (F2.10b V5). */
            personalPhone?: components["schemas"]["PhoneE164"] | null;
            /**
             * Format: email
             * @description 🔒 `null` siler (F2.10b V5).
             */
            email?: string | null;
        };
        /** @description US-007, ADR-0014. `showPersonalContact` kişisel telefon ve e-postayı birlikte açar. */
        Privacy: {
            listedInDirectory: boolean;
            showLogo: boolean;
            showAddress: boolean;
            showBusinessPhone: boolean;
            showVoen: boolean;
            showContactName: boolean;
            showPersonalContact: boolean;
        };
        Branch: {
            /** Format: uuid */
            id: string;
            name: string;
            /** Format: uuid */
            regionId: string | null;
            /** @description Kayıtta açılan varsayılan şubede boş (F2.3a) */
            addressLine: string | null;
            lat: number | null;
            lng: number | null;
            /** @enum {string} */
            approvalRule: "every_order" | "above_amount" | "none";
            approvalThreshold: components["schemas"]["Decimal"] | null;
            /** @enum {string} */
            status: "active" | "inactive";
        };
        BranchInput: {
            name: string;
            /** Format: uuid */
            regionId: string;
            addressLine: string;
            lat?: number;
            lng?: number;
            /**
             * @default every_order
             * @enum {string}
             */
            approvalRule: "every_order" | "above_amount" | "none";
            approvalThreshold?: string | null;
        };
        BranchPatch: {
            name?: string;
            /** Format: uuid */
            regionId?: string;
            addressLine?: string;
            lat?: number | null;
            lng?: number | null;
            /** @enum {string} */
            approvalRule?: "every_order" | "above_amount" | "none";
            approvalThreshold?: string | null;
            /** @enum {string} */
            status?: "active" | "inactive";
        };
        Warehouse: {
            /** Format: uuid */
            id: string;
            name: string;
            addressLine: string | null;
            isDefault: boolean;
            /** @enum {string} */
            status: "active" | "inactive";
        };
        SellerProfile: {
            description: components["schemas"]["LocalizedText"] | null;
            /** @description İşletmenin para biriminde; yoksa alt sınır yok. */
            minOrderAmount: components["schemas"]["Decimal"] | null;
            requireDeliveryPhoto: boolean;
            /** Format: uuid */
            defaultWarehouseId: string | null;
            stockMode: components["schemas"]["StockMode"];
            /** @description F3.11b (US-039 AC6, kullanıcı kararı S1 = A). "Son X koli" / "az qalan" eşiği, satış biriminde tam sayı; varsayılan 5. */
            lowStockDisplayThreshold: string;
        };
        /**
         * @description ADR-0018. `none` her aktif varyant sipariş edilebilir; `availability` var/yok işareti; `quantity` miktarlı stok (F3.11a; `POST /stock-mode/quantity` ile açılır).
         * @enum {string}
         */
        StockMode: "none" | "availability" | "quantity";
        StockModeView: {
            stockMode: components["schemas"]["StockMode"];
        };
        VariantAvailability: {
            /** Format: uuid */
            variantId: string;
            isAvailable: boolean;
        };
        /** @description F3.11a. Bir depodaki bir varyantın stoğu; sayılar temel birimde. */
        StockRow: {
            /** Format: uuid */
            warehouseId: string;
            /** Format: uuid */
            variantId: string;
            /** Format: uuid */
            productId: string;
            productName: components["schemas"]["LocalizedText"];
            /** @description Varyant SKU */
            sku: string;
            baseUnitCode: string;
            onHand: components["schemas"]["Decimal"];
            reserved: components["schemas"]["Decimal"];
            available: components["schemas"]["Decimal"];
            lowThreshold: components["schemas"]["Decimal"] | null;
            /** Format: date-time */
            updatedAt: string;
        };
        /** @description F3.11b. Stok ekranı depo seçicisi. */
        StockWarehouse: {
            /** Format: uuid */
            id: string;
            name: string;
            isDefault: boolean;
        };
        /**
         * @description F3.11b. Bir depodaki bir satılabilir varyant. Sayılar temel birimde; `displayUnit` en büyük
         *     satış birimi (ekranda "koli"; satış birimi yoksa null). Sayılmamış varyantta sayılar null.
         */
        StockItem: {
            /** Format: uuid */
            variantId: string;
            /** Format: uuid */
            productId: string;
            productName: components["schemas"]["LocalizedText"];
            attributes: {
                [key: string]: unknown;
            };
            /** @description Varyant SKU */
            sku: string;
            baseUnitCode: string;
            /** @description Küçükten büyüğe. */
            packaging: {
                /** @enum {string} */
                level: "unit" | "inner" | "case" | "pallet";
                unitCode: string;
                baseQty: components["schemas"]["Decimal"];
                isSalesUnit: boolean;
            }[];
            displayUnit: {
                unitCode: string;
                baseQty: components["schemas"]["Decimal"];
            } | null;
            counted: boolean;
            onHand: components["schemas"]["Decimal"] | null;
            reserved: components["schemas"]["Decimal"] | null;
            available: components["schemas"]["Decimal"] | null;
            /** @description `filter=low` kuralı (sayılmamışta false) */
            low: boolean;
            /** Format: date-time */
            updatedAt: string | null;
        };
        /** @description F3.11a. Silinmez, değiştirilemez stok hareketi (R35). */
        StockMovement: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            warehouseId: string;
            /** Format: uuid */
            variantId: string;
            /** @enum {string} */
            type: "receipt" | "reserve" | "release" | "ship" | "return" | "adjustment";
            onHandDelta: components["schemas"]["Decimal"];
            reservedDelta: components["schemas"]["Decimal"];
            /** Format: uuid */
            orderId: string | null;
            lotNo: string | null;
            /** Format: date */
            expiryDate: string | null;
            note: string | null;
            /** Format: uuid */
            createdBy: string | null;
            /** Format: date-time */
            createdAt: string;
        };
        SellerProfileUpdate: {
            /** @description Dil başına en çok 2000 karakter; `null` metni siler. */
            description?: components["schemas"]["LocalizedText"] | null;
            /** @description 0 veya pozitif, en çok 2 ondalık (`numeric(14,2)`); `null` kaldırır. */
            minOrderAmount?: string | null;
            requireDeliveryPhoto?: boolean;
            /**
             * @description F3.10. `quantity` yalnız `POST /stock-mode/quantity` ile (F3.11a, S5 = B); burada `422`. Miktarlı moddan çıkış buradan.
             * @enum {string}
             */
            stockMode?: "none" | "availability";
            /** @description F3.11b (S1 = A). Satış biriminde 0–9999; audit `seller_profile.updated`. */
            lowStockDisplayThreshold?: string;
        };
        ServiceAreas: {
            regionIds: string[];
        };
        /**
         * @description Yalnızca görünürlük ayarına göre açık alanlar dolu döner, kapalı alan `null` (US-007 AC1–AC2).
         *     Kişisel telefon ve e-posta yalnız `showPersonalContact` açıkken dolu. Diğer bağlantılar ve
         *     alım hacmi asla dönmez (US-007 AC6). Alanlar her istekte veritabanından taze okunur.
         */
        DirectoryBuyer: {
            /** Format: uuid */
            id: string;
            legalName: string;
            /** Format: uuid */
            activityTypeId: string;
            activityType: components["schemas"]["LocalizedText"];
            /** Format: uuid */
            regionId: string;
            /**
             * Format: uuid
             * @description Bölge ilçeyse üst şehri
             */
            cityId: string;
            region: components["schemas"]["LocalizedText"];
            verified: boolean;
            logoUrl: string | null;
            addressLine: string | null;
            businessPhone: string | null;
            voen: string | null;
            contactName: string | null;
            personalPhone: string | null;
            email: string | null;
            /** @description Bu satıcıyla ilişki durumu; yalnız çağıran satıcının istek/bağlantı satırlarından (F2.12a). `canRequest` kota hariç çift kurallarıdır */
            relation: {
                /** @enum {string} */
                status: "none" | "pending" | "active" | "rejected" | "cancelled" | "blocked";
                /** Format: date-time */
                cooldownUntil: string | null;
                canRequest: boolean;
            };
        };
        ConnectionRequest: {
            /** Format: uuid */
            id?: string;
            /** Format: uuid */
            sellerId?: string;
            /** Format: uuid */
            buyerId?: string;
            /** @enum {string} */
            status?: "pending" | "accepted" | "rejected" | "expired" | "withdrawn";
            message?: string | null;
            proposedPaymentTermDays?: number | null;
            /** Format: date-time */
            expiresAt?: string;
            /** Format: date-time */
            createdAt?: string;
        };
        Connection: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            sellerId: string;
            /** Format: uuid */
            buyerId: string;
            /** @description Karşı tarafın ünvanı; artık görünmüyorsa null. */
            counterpartyName: string | null;
            /** @enum {string} */
            status: "active" | "cancelled";
            /** @description Satıcı koşulları en az bir kez kaydetti mi (US-024 AC1 "koşul atanmadı"). */
            termsAssigned: boolean;
            terms: components["schemas"]["ConnectionTerms"];
            /** @description Yalnız satıcı bakışında; koşul atanmamış aktif bağlantıda öneri, yoksa null (US-024 AC3). */
            suggestedTerms?: components["schemas"]["ConnectionTermsSuggestion"] | null;
            /** Format: date-time */
            startedAt: string;
            /** Format: date-time */
            endedAt: string | null;
            /**
             * @description `platform` = perakendecinin hesabı platformca kapatıldı (F2.18, US-016 AC2).
             * @enum {string|null}
             */
            endedBySide: "seller" | "buyer" | "platform" | null;
        };
        ConnectionPage: {
            items: components["schemas"]["Connection"][];
            nextCursor: string | null;
        };
        ConnectionTermsSuggestion: {
            /** @enum {string} */
            source: "previous_connection" | "request";
            creditLimit: string | null;
            paymentTermDays: number;
            /**
             * Format: uuid
             * @description Önceki temsilci hâlâ aktif üyeyse.
             */
            salesRepMembershipId: string | null;
        };
        /** @description Perakendecinin gördüğü toptancı özeti (US-023 AC1); ürün, fiyat, başka bağlantı yok. */
        ConnectionSellerSummary: {
            /** Format: uuid */
            id: string;
            name: string;
            logoUrl: string | null;
            description: components["schemas"]["LocalizedText"] | null;
            /** @description Toptancının kategorileri (US-023 AC1; F3.3a, S3 = A): `active` ürünlerinin aktif kök kategorileri, sıra numarasıyla. Ürünü olmayan toptancıda boş. */
            categories: {
                /** Format: uuid */
                id: string;
                name: components["schemas"]["CatalogName"];
            }[];
        };
        BlockedSeller: {
            /** Format: uuid */
            sellerId: string;
            sellerName: string;
            logoUrl: string | null;
            /** Format: date-time */
            createdAt: string;
        };
        /** @description Alıcı bakışında yalnız `creditLimit` ve `paymentTermDays` döner. */
        ConnectionTerms: {
            /**
             * Format: uuid
             * @description null = satıcının varsayılan listesi
             */
            priceListId?: string | null;
            branchPricingEnabled?: boolean;
            /** @description AZN, 2 ondalık; MVP'de yalnız uyarı */
            creditLimit: string | null;
            paymentTermDays: number;
            /** Format: uuid */
            salesRepMembershipId?: string | null;
        };
        ConnectionTermsUpdate: {
            /**
             * Format: uuid
             * @description F3.6a: satıcının aktif listesi; null = varsayılan liste
             */
            priceListId?: string | null;
            /** @description F3.8: true için plan hakkı feature.branch_pricing */
            branchPricingEnabled?: boolean;
            creditLimit?: string | null;
            paymentTermDays?: number;
            /** Format: uuid */
            salesRepMembershipId?: string | null;
        };
        Notification: {
            /** Format: uuid */
            id: string;
            type: string;
            /** Format: uuid */
            businessId: string | null;
            title: string;
            body: string;
            data: {
                type: string;
                id: string;
            };
            /** Format: date-time */
            readAt: string | null;
            /** Format: date-time */
            createdAt: string;
        };
        /**
         * @description Miktar (`numeric(14,3)`), pozitif, en çok 3 ondalık
         * @example 24
         */
        Quantity: string;
        /** @description GTIN-8/12/13/14, GS1 kontrol hanesi doğrulanır */
        Gtin: string;
        PackagingInput: {
            /** @enum {string} */
            level: "unit" | "inner" | "case" | "pallet";
            /** @example XCT */
            unitCode: string;
            baseQty: components["schemas"]["Quantity"];
            gtin?: components["schemas"]["Gtin"] | null;
            weightG?: number | null;
            dimensionsMm?: {
                l: number;
                w: number;
                h: number;
            } | null;
            /** @default false */
            isSalesUnit: boolean;
            minOrderQty?: components["schemas"]["Quantity"];
            orderMultiple?: components["schemas"]["Quantity"];
        };
        Packaging: components["schemas"]["PackagingInput"] & {
            /** Format: uuid */
            id: string;
        };
        VariantInput: {
            /**
             * Format: uuid
             * @description Yalnız PATCH'te var olan varyant
             */
            id?: string;
            sku: string;
            /**
             * @example {
             *       "volume_ml": 400
             *     }
             */
            attributes?: {
                [key: string]: string | number | boolean;
            };
            gtin?: components["schemas"]["Gtin"] | null;
            packaging: components["schemas"]["PackagingInput"][];
        };
        Variant: {
            /** Format: uuid */
            id: string;
            sku: string;
            attributes: {
                [key: string]: unknown;
            };
            gtin: string | null;
            /** @description Stok modu `availability` (uç F3.10) */
            isAvailable: boolean;
            /** @enum {string} */
            status: "active" | "archived";
            packaging: components["schemas"]["Packaging"][];
        };
        /** @description En az bir dilde dolu (US-030 AC1); boş diller atılır */
        ProductName: {
            az?: string;
            ru?: string;
            tr?: string;
            en?: string;
        };
        BrowseOptions: {
            branches: {
                /** Format: uuid */
                id: string;
                name: string;
            }[];
            sellers: {
                /** Format: uuid */
                id: string;
                name: string;
            }[];
        };
        /** @description Bölge kuralı (F3.3a K5): boş liste = bütün bağlı perakendecilere görünür; dolu liste = perakendecinin bölgesi (`businesses.region_id`, V8) listedeyse. F3.12a: `priceListIds` dolu ise perakendecinin etkin fiyat listesi (bağlantıya atanmış aktif liste, yoksa varsayılan liste; S2 = A) listedeyse. Bölge ve fiyat listesi kuralları VEYA ile değerlendirilir; ikisi de boş = herkese görünür. `priceListIds` yalnız satıcının aktif listeleri (aksi `422`, alan `visibility.priceListIds`). Verilmeyen alan PATCH'te boş sayılır (görünürlük nesnesi bütün olarak yazılır). */
        ProductVisibilityInput: {
            regionIds?: string[];
            priceListIds?: string[];
        };
        ProductInput: {
            sku: string;
            name: components["schemas"]["ProductName"];
            description?: components["schemas"]["LocalizedText"] | null;
            /** Format: uuid */
            categoryId: string;
            /** Format: uuid */
            brandId?: string | null;
            baseUnitCode: string;
            /** @default false */
            hasExpiry: boolean;
            shelfLifeMonths?: number | null;
            variants: components["schemas"]["VariantInput"][];
            visibility?: components["schemas"]["ProductVisibilityInput"];
        };
        ProductUpdate: {
            sku?: string;
            name?: components["schemas"]["ProductName"];
            description?: components["schemas"]["LocalizedText"] | null;
            /** Format: uuid */
            categoryId?: string;
            /** Format: uuid */
            brandId?: string | null;
            baseUnitCode?: string;
            hasExpiry?: boolean;
            shelfLifeMonths?: number | null;
            /** @enum {string} */
            status?: "draft" | "active" | "archived";
            variants?: components["schemas"]["VariantInput"][];
            visibility?: components["schemas"]["ProductVisibilityInput"];
        };
        /** @description Toptancı bakışı. Görseller sırayla, ilki kapak (F3.4a). */
        Product: {
            /** Format: uuid */
            id: string;
            sku: string;
            name: components["schemas"]["LocalizedText"];
            description: components["schemas"]["LocalizedText"] | null;
            /** Format: uuid */
            categoryId: string;
            /** Format: uuid */
            brandId: string | null;
            brand: {
                /** Format: uuid */
                id: string;
                name: string;
                /** @enum {string} */
                status: "requested" | "active";
            } | null;
            baseUnitCode: string;
            hasExpiry: boolean;
            shelfLifeMonths: number | null;
            /** @enum {string} */
            status: "draft" | "active" | "archived";
            /** Format: date-time */
            publishedAt: string | null;
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            updatedAt: string;
            variants: components["schemas"]["Variant"][];
            visibility: {
                regionIds: string[];
                priceListIds: string[];
            };
            images: components["schemas"]["ProductImage"][];
        };
        /** @description F3.4a. `urls` yalnız `ready` iken; uzun kenar 200 (thumb), 800 (medium), 1600 (large) px, WebP, küçük görsel büyütülmez. Orijinal dosyanın adresi dönmez. */
        ProductImage: {
            /** Format: uuid */
            id: string;
            sortOrder: number;
            /** @enum {string} */
            status: "processing" | "ready" | "failed";
            urls: {
                thumb: string;
                medium: string;
                large: string;
            } | null;
        };
        ProductListItem: {
            /** Format: uuid */
            id: string;
            sku: string;
            name: components["schemas"]["LocalizedText"];
            /** @enum {string} */
            status: "draft" | "active" | "archived";
            /** Format: uuid */
            categoryId: string;
            brand: {
                /** Format: uuid */
                id: string;
                name: string;
            } | null;
            activeVariantCount: number;
            /** @description İlk `ready` görselin 200 px adresi (F3.4a) */
            thumbUrl: string | null;
            /** Format: date-time */
            updatedAt: string;
        };
        /** @description Perakendeci bakışı (F3.12a). Alan listesi sabittir (R26); maliyet, liste adı, başka müşterinin fiyatı, stok miktarı (yalnız "Son X") dönmez. `imageUrl` kapak görselinin 200 px adresi. */
        BrowseProduct: {
            /** Format: uuid */
            productId: string;
            /** Format: uuid */
            variantId: string;
            /** Format: uuid */
            packagingId: string;
            /** Format: uuid */
            sellerId: string;
            sellerName: string;
            /** @description İstek dilinde (geri dönüşlü) */
            name: string;
            /** @description Varyant SKU */
            sku: string;
            /** @description Varyant özellikleri */
            attributes: {
                [key: string]: string | number | boolean;
            };
            brand: string | null;
            imageUrl: string | null;
            /** @description Birim kodu (`units.code`) */
            salesUnit: string;
            baseQtyPerUnit: components["schemas"]["Decimal"];
            minOrderQty: components["schemas"]["Decimal"];
            orderMultiple: components["schemas"]["Decimal"];
            price: components["schemas"]["ResolvedPrice"];
            stock: {
                /** @enum {string} */
                state: "untracked" | "in_stock" | "low" | "out_of_stock";
                lowQty: string | null;
            };
            isFavorite: boolean;
        };
        /** @description `PriceResolver` sonucu (ADR-0019). `source: none` iken fiyat alanları `null` (US-034 AC4). */
        ResolvedPrice: {
            unitPrice: components["schemas"]["Money"] | null;
            /** @enum {string} */
            source: "branch_price" | "customer_price" | "price_list" | "default_list" | "none";
            tierDiscountPercent: components["schemas"]["Decimal"] | null;
            branchDiscountPercent: components["schemas"]["Decimal"] | null;
            finalUnitPrice: components["schemas"]["Money"] | null;
            vatIncluded: boolean | null;
            vatRate: components["schemas"]["Decimal"] | null;
        };
        /** @description Yalnız satıcı bakışı; alıcıya giden `BrowseProduct.price` liste adını taşımaz. */
        PriceExplanation: components["schemas"]["ResolvedPrice"] & {
            priceList: {
                /** Format: uuid */
                id: string;
                name: string;
            } | null;
            /** Format: date-time */
            validFrom: string | null;
        };
        PriceListInput: {
            name: string;
            currency: components["schemas"]["CurrencyCode"];
            vatIncluded: boolean;
            /** @description 0–100 */
            vatRate: string;
            isDefault?: boolean;
        };
        PriceListUpdate: {
            name?: string;
            vatIncluded?: boolean;
            vatRate?: string;
            /** @constant */
            isDefault?: true;
            /** @enum {string} */
            status?: "active" | "archived";
        };
        PriceList: {
            /** Format: uuid */
            id: string;
            name: string;
            currency: components["schemas"]["CurrencyCode"];
            vatIncluded: boolean;
            vatRate: components["schemas"]["Decimal"];
            isDefault: boolean;
            /** @enum {string} */
            status: "active" | "archived";
            /** @description Fiyatı girilmiş ambalaj seviyesi sayısı */
            itemCount: number;
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            updatedAt: string;
        };
        TierPrice: {
            minQty: components["schemas"]["Decimal"];
            discountPercent: components["schemas"]["Decimal"];
        };
        /** @description F3.9 (US-037). Kademeler eşik artan; boş liste = kademe yok. */
        PackagingTiers: {
            /** Format: uuid */
            packagingId: string;
            tiers: components["schemas"]["TierPrice"][];
        };
        TierPricePage: {
            items: components["schemas"]["PackagingTiers"][];
            /** @description Ayar `pricing.tier_max_per_packaging` */
            maxPerPackaging: number;
        };
        CustomerPriceItem: {
            /** Format: uuid */
            packagingId: string;
            /** Format: uuid */
            variantId: string;
            /** @description Varyant SKU'su */
            sku: string;
            productName: components["schemas"]["LocalizedText"];
            /** @enum {string} */
            packagingLevel: "unit" | "inner" | "case" | "pallet";
            current: components["schemas"]["PricePoint"] | null;
            scheduled: components["schemas"]["PricePoint"][];
        };
        PricePoint: {
            unitPrice: components["schemas"]["Decimal"];
            /** Format: date-time */
            validFrom: string;
        };
        PriceListItem: {
            /** Format: uuid */
            packagingId: string;
            current: components["schemas"]["PricePoint"] | null;
            scheduled: components["schemas"]["PricePoint"][];
        };
        BranchDiscountInput: {
            /** Format: uuid */
            buyerId: string;
            /** Format: uuid */
            branchId: string;
            /** @enum {string} */
            target: "all" | "brand" | "category";
            /**
             * Format: uuid
             * @description Yalnız target = brand
             */
            brandId?: string;
            /**
             * Format: uuid
             * @description Yalnız target = category
             */
            categoryId?: string;
            /** @description 0 < x ≤ 100 */
            percent: string;
            /**
             * Format: date
             * @description YYYY-MM-DD; yarın veya sonrası; verilmezse hemen
             */
            validFrom?: string;
            /**
             * Format: date
             * @description YYYY-MM-DD son gün (dahil); null = süresiz
             */
            validTo?: string | null;
        };
        BranchDiscountUpdate: {
            /** @description 0 < x ≤ 100 */
            percent?: string;
            /**
             * Format: date
             * @description YYYY-MM-DD son gün (dahil); null = süresiz
             */
            validTo?: string | null;
        };
        BranchDiscount: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            buyerId: string;
            /** Format: uuid */
            branchId: string;
            /** @enum {string} */
            target: "all" | "brand" | "category";
            /** Format: uuid */
            brandId: string | null;
            brandName: string | null;
            /** Format: uuid */
            categoryId: string | null;
            categoryName: components["schemas"]["LocalizedText"] | null;
            percent: components["schemas"]["Decimal"];
            /** Format: date-time */
            validFrom: string;
            /**
             * Format: date-time
             * @description Hariç sınır (son günün ertesi 00:00)
             */
            validTo: string | null;
            /** @enum {string} */
            state: "scheduled" | "active" | "expired";
        };
        /** @description R31 — toptancıya yalnız ad, bölge ve durum döner. */
        BuyerBranch: {
            /** Format: uuid */
            id: string;
            name: string;
            /** Format: uuid */
            regionId: string;
            /** @enum {string} */
            status: "active" | "inactive";
        };
        BranchPricing: {
            branchPricingEnabled: boolean;
            /** @description Planda feature.branch_pricing */
            entitled: boolean;
            branches: components["schemas"]["BuyerBranch"][];
        };
        /**
         * @description F4.1a (US-040). Gruplar satıcı adına göre, satırlar eklenme sırasına göre. Tutarlar yalnız `ok`
         *     durumundaki satırlardan; satır tutarı = son birim fiyat × miktar (2 hane yarım yukarı). KDV
         *     dahil listede satır tutarı brüttür, KDV ayrıştırılır; hariç listede KDV eklenir (V4).
         *     `belowMinimum`: KDV dahil `total` < `minOrderAmount` (S5 = A; eşitlik geçer).
         *     `creditLimitWarning`: `total` > `creditLimit` (S4 = A; yalnız uyarı; açık siparişler F4.3a'da,
         *     cari bakiye F5.6'da eklenir). Satıcının para birimi yoksa tutarlar `null`.
         */
        Cart: {
            /** Format: uuid */
            branchId: string;
            /** @enum {string} */
            status: "open" | "pending_approval";
            /**
             * @description F4.2a: gönderilecek grupların toplamı şube onay kuralına göre onaya düşüyor (onay bekleyen
             *     sepette `true`). Çağıranın kendi onay yetkisi (K1 = A) hesaba katılmaz; istemci düğme
             *     metnini izinle seçer.
             */
            approvalRequired: boolean;
            /** @description F4.2a; onaya gönderen (yalnız `pending_approval`'da dolu). */
            submittedBy: {
                /** Format: uuid */
                userId: string;
                name: string;
            } | null;
            /** Format: date-time */
            submittedAt: string | null;
            /** @description F4.2a (US-041 AC3); şube admininin geri gönderme notu; sepet yeniden gönderilince silinir. */
            returnNote: string | null;
            groups: {
                /** Format: uuid */
                sellerId: string;
                sellerName: string;
                connectionActive: boolean;
                currency: components["schemas"]["CurrencyCode"] | null;
                /** @description İndirimler sonrası KDV hariç ara toplam. */
                subtotal: components["schemas"]["Money"] | null;
                vatTotal: components["schemas"]["Money"] | null;
                /** @description İndirimler sonrası KDV dahil ödenecek toplam. */
                total: components["schemas"]["Money"] | null;
                minOrderAmount: components["schemas"]["Money"] | null;
                belowMinimum: boolean;
                creditLimit: components["schemas"]["Money"] | null;
                creditLimitWarning: boolean;
                items: components["schemas"]["CartLine"][];
            }[];
        };
        /**
         * @description `status`: `ok` sipariş edilebilir; `unavailable` artık alınamaz (görünmez: bağlantı bitti, ürün
         *     arşivli, bölge dışı; ürün kimliği ve birim kuralı `null`, ad görünür); `no_price` fiyat yok veya
         *     0 (S1 = B); `blocked_by_stock` stokta yok. `priceChanged`: birim fiyat satır yazıldığından beri
         *     değişti (V5; satır yeniden yazılınca söner), `previousUnitPrice` o zamanki fiyat. `qtyRounded`
         *     ve `requestedQty` yalnız `PUT` yanıtında yazılan satırda.
         */
        CartLine: {
            /** Format: uuid */
            packagingId: string;
            /** Format: uuid */
            productId: string | null;
            /** Format: uuid */
            variantId: string | null;
            name: string;
            sku: string | null;
            salesUnit: string | null;
            minOrderQty: components["schemas"]["Decimal"] | null;
            orderMultiple: components["schemas"]["Decimal"] | null;
            qty: components["schemas"]["Decimal"];
            /** @enum {string} */
            status: "ok" | "unavailable" | "no_price" | "blocked_by_stock";
            price: components["schemas"]["ResolvedPrice"];
            lineTotal: components["schemas"]["Money"] | null;
            priceChanged: boolean;
            previousUnitPrice: components["schemas"]["Money"] | null;
            /** @description US-037 AC1: kademe indirimi bu miktarda uygulandı. */
            tierApplied: boolean;
            /** @description S2 = A; miktarlı stokta istenen miktar satılabilirden fazla. */
            stockWarning: {
                availableQty: components["schemas"]["Decimal"];
            } | null;
            qtyRounded: boolean;
            requestedQty: components["schemas"]["Decimal"] | null;
            addedBy: {
                /** Format: uuid */
                userId: string;
                name: string;
            };
        };
        /** @description F4.4a; onay, red ve hazırlık yanıtı. Tutarlar onaylanan miktarla. */
        OrderDecisionResult: {
            /** Format: uuid */
            id: string;
            number: string;
            /** @enum {string} */
            status: "approved" | "rejected" | "preparing" | "cancelled";
            currency: components["schemas"]["CurrencyCode"];
            subtotal: components["schemas"]["Decimal"];
            discountTotal: components["schemas"]["Decimal"];
            vatTotal: components["schemas"]["Decimal"];
            total: components["schemas"]["Decimal"];
            changedItemIds: string[];
        };
        /** @description F4.2a (US-041 AC1); sepet şube onayı bekliyor. */
        SubmitPending: {
            /** @enum {string} */
            status: "pending_approval";
        };
        /** @description F4.8 tekrar sipariş sonucu (US-045 AC1); sıra siparişin satır sırası. */
        ReorderResult: {
            /** Format: uuid */
            branchId: string;
            added: {
                /** Format: uuid */
                packagingId: string;
                name: string;
                /** @description Sepetteki miktar (satış biriminde) */
                qty: string;
                /** @description Bugünkü en az miktar / kata yuvarlandı */
                rounded: boolean;
                /** @description K2 = A sepetteki miktar büyük olduğu için korundu */
                kept: boolean;
            }[];
            skipped: {
                /** Format: uuid */
                packagingId: string;
                name: string;
                /** @enum {string} */
                reason: "not_available" | "out_of_stock" | "no_price" | "cart_limit";
            }[];
        };
        SubmitResult: {
            orders: {
                /** Format: uuid */
                id: string;
                number: string;
                /** Format: uuid */
                sellerId: string;
                total: components["schemas"]["Money"];
            }[];
            skippedGroups: {
                /** Format: uuid */
                sellerId: string;
                reason: components["schemas"]["ErrorCode"];
            }[];
            /** @description F4.3a K1 = A — gönderilen grupta sepette kalan sorunlu satırlar */
            skippedItems: {
                /** Format: uuid */
                sellerId: string;
                /** Format: uuid */
                packagingId: string;
                /** @enum {string} */
                status: "unavailable" | "no_price" | "blocked_by_stock";
            }[];
            /** @description F4.3a (SF-04) — gönderimde fiyatı son görülenden farklı çıkan satırlar */
            priceChangedPackagingIds: string[];
        };
        /** @enum {string} */
        DeliveryStatus: "assigned" | "in_transit" | "delivered_pending" | "confirmed" | "disputed" | "resolved" | "cancelled";
        DeliverySummary: {
            /** Format: uuid */
            id: string;
            /** @enum {string} */
            provider: "own_courier" | "manual_carrier";
            status: components["schemas"]["DeliveryStatus"];
            courierName: string | null;
            /** @description F5.5 dış kargo firması (`manual_carrier`); iki tarafa (K1 = A) */
            carrierName: string | null;
            /** @description F5.5 dış kargo takip numarası (`manual_carrier`); iki tarafa (K1 = A) */
            trackingNo: string | null;
            /** Format: date-time */
            assignedAt: string;
            /** Format: date-time */
            departedAt: string | null;
            /**
             * Format: date-time
             * @description F5.2a "Teslim ettim" anı (çevrimdışıysa istemcinin bildirdiği)
             */
            deliveredAt: string | null;
            /**
             * Format: date-time
             * @description F5.3a sunucu kayıt anı + `delivery.auto_confirm_hours` (F5.2a'da teslim anından)
             */
            autoConfirmAt: string | null;
            /** @description F5.2a "teslim edilemedi" kayıt sayısı */
            attemptCount: number;
            /** @description F5.2a; yalnız toptancıya (V7) */
            locationMismatch?: boolean;
            /** @description F5.2a teslim konumunun şubeye uzaklığı (m); yalnız toptancıya (V7) */
            distanceM?: number | null;
            /** @description F5.2a teslim fotoğrafı */
            photoUrl?: string | null;
        };
        Delivery: components["schemas"]["DeliverySummary"] & {
            /** Format: uuid */
            orderId: string;
            orderNumber: string;
            orderStatus: components["schemas"]["OrderStatus"];
            /** Format: uuid */
            buyerId: string;
            buyerName: string | null;
            branchName: string;
            /** Format: uuid */
            courierMembershipId: string | null;
        };
        DeliveryList: {
            items: components["schemas"]["Delivery"][];
            nextCursor: string | null;
        };
        /** @description 🔒 Kargocunun "Bugün" satırı (US-046 AC3); iletişim bilgisi log ve audit'e girmez. */
        CourierDelivery: {
            /** Format: uuid */
            id: string;
            /** @enum {string} */
            status: "assigned" | "in_transit";
            /** Format: uuid */
            orderId: string;
            orderNumber: string;
            buyerName: string | null;
            branchName: string;
            addressLine: string;
            /** Format: uuid */
            regionId: string | null;
            geoLat: string | null;
            geoLng: string | null;
            contactName: string | null;
            contactPhone: string | null;
            amountToCollect: components["schemas"]["Decimal"];
            currency: components["schemas"]["CurrencyCode"];
            /** Format: date-time */
            assignedAt: string;
            /** Format: date-time */
            departedAt: string | null;
            /** @description F5.2b — toptancı teslim fotoğrafını zorunlu tutuyor (US-047 AC2) */
            requireDeliveryPhoto: boolean;
        };
        CourierDeliveryList: {
            items: components["schemas"]["CourierDelivery"][];
            nextCursor: string | null;
        };
        Courier: {
            /** Format: uuid */
            membershipId: string;
            fullName: string;
        };
        CourierList: {
            items: components["schemas"]["Courier"][];
        };
        /** @enum {string} */
        OrderStatus: "submitted" | "approved" | "rejected" | "cancelled" | "preparing" | "ready_to_ship" | "shipped" | "delivered_pending_confirmation" | "disputed" | "delivered";
        /** @description F4.6a liste satırı. `sellerName`/`buyerName` yalnız çağıran ve ortak siparişli işletme için dolu. */
        OrderSummary: {
            /** Format: uuid */
            id: string;
            number: string;
            status: components["schemas"]["OrderStatus"];
            /** Format: uuid */
            sellerId: string;
            sellerName: string | null;
            /** Format: uuid */
            buyerId: string;
            buyerName: string | null;
            /** Format: uuid */
            branchId: string;
            /** @description Gönderim anındaki şube adı (teslim bilgisinden) */
            branchName: string;
            currency: components["schemas"]["CurrencyCode"];
            total: components["schemas"]["Decimal"];
            itemCount: number;
            /** Format: date-time */
            submittedAt: string;
            /** Format: date-time */
            approvedAt: string | null;
            /** @description F5.1a; teslimat yoksa null */
            delivery: components["schemas"]["DeliverySummary"] | null;
        };
        OrderList: {
            items: components["schemas"]["OrderSummary"][];
            nextCursor: string | null;
        };
        /**
         * @description F5.3a itiraz türü (eksik, hasarlı, gelmedi)
         * @enum {string}
         */
        DisputeType: "missing" | "damaged" | "not_received";
        /** @description F5.3a (US-048 AC2) sipariş detayındaki itiraz özeti; F5.4 çözüm notu ve anı */
        DisputeSummary: {
            /** Format: uuid */
            id: string;
            type: components["schemas"]["DisputeType"];
            /** @description 🔒 Log/audit/bildirime girmez */
            description: string;
            /** @enum {string} */
            status: "open" | "accepted" | "rejected";
            /** Format: date-time */
            openedAt: string;
            /** @description Fotoğraf varsa süreli okuma adresi */
            photoUrl: string | null;
            /** @description F5.4 toptancının çözüm notu (açıkken null; 🔒 log/audit/bildirime girmez) */
            resolutionNote: string | null;
            /** Format: date-time */
            resolvedAt: string | null;
        };
        /** @description F4.6a detay; F4.6b ekranları için alanlar zorunlu işaretlendi (`autoConfirmAt` F5'te). */
        Order: {
            /** Format: uuid */
            id: string;
            number: string;
            /** Format: uuid */
            sellerId: string;
            sellerName: string | null;
            /** Format: uuid */
            buyerId: string;
            buyerName: string | null;
            /** Format: uuid */
            branchId: string;
            branchName: string;
            status: components["schemas"]["OrderStatus"];
            currency: components["schemas"]["CurrencyCode"];
            vatIncluded: boolean;
            subtotal: components["schemas"]["Decimal"];
            discountTotal: components["schemas"]["Decimal"];
            vatTotal: components["schemas"]["Decimal"];
            total: components["schemas"]["Decimal"];
            paymentTermDays: number;
            /** Format: date-time */
            submittedAt: string;
            /** Format: date-time */
            approvedAt: string | null;
            /** Format: date-time */
            deliveredAt: string | null;
            /**
             * Format: date-time
             * @description F5.2a teslimatın `autoConfirmAt` değeri (V8)
             */
            autoConfirmAt?: string | null;
            autoConfirmed: boolean;
            /** @description F4.6a; yalnız `rejected` siparişte dolu */
            rejectReason: string | null;
            /** @description F5.3a; siparişin son itirazı (yoksa null), iki tarafa */
            dispute: components["schemas"]["DisputeSummary"] | null;
            /** @description F5.1a; teslimat yoksa null. Alıcı kargocu adını görür, telefonu görmez. */
            delivery: components["schemas"]["DeliverySummary"] | null;
            /** @description 🔒 Teslim bilgisi; log ve audit'e girmez */
            deliverySnapshot: {
                branchName: string;
                addressLine: string;
                /** Format: uuid */
                regionId: string | null;
                geoLat: string | null;
                geoLng: string | null;
                contactName: string | null;
                contactPhone: string | null;
            };
            items: {
                /** Format: uuid */
                id: string;
                /** Format: uuid */
                variantId: string;
                /** Format: uuid */
                packagingId: string;
                /** @description Tüm dillerde ad */
                name: {
                    [key: string]: string;
                };
                unitCode: string;
                qtyOrdered: components["schemas"]["Decimal"];
                qtyApproved: string | null;
                /** @description F5.4 itiraz kabulünde teslim edilen miktar; null = onaylanan teslim edildi */
                qtyDelivered: string | null;
                unitPrice: components["schemas"]["Decimal"];
                priceSource: string;
                tierDiscountPercent: components["schemas"]["Decimal"];
                branchDiscountPercent: components["schemas"]["Decimal"];
                vatRate: components["schemas"]["Decimal"];
                lineTotal: components["schemas"]["Decimal"];
                /** @description F4.6a (US-043 AC2): toptancının miktar değişikliği gerekçesi */
                changeReason: string | null;
                lotNo: string | null;
                /** Format: date */
                expiryDate: string | null;
            }[];
            history: {
                from: string | null;
                to: string;
                /** Format: date-time */
                at: string;
                /** @enum {string} */
                actor: "buyer" | "seller" | "system";
                note: string | null;
            }[];
        };
        Balance: {
            /** Format: uuid */
            counterpartyId: string;
            counterpartyName: string;
            /** @enum {string} */
            connectionStatus: "active" | "cancelled";
            currency: components["schemas"]["CurrencyCode"];
            balance: components["schemas"]["Decimal"];
            overdue: components["schemas"]["Decimal"];
            dueNext7Days: components["schemas"]["Decimal"];
        };
        /** @enum {string} */
        LedgerEntryType: "order_delivered" | "payment" | "adjustment" | "reversal" | "opening_balance";
        /** @description F5.6a cari kaydı (yalnız eklenir). `debit` ve `credit`'ten tam olarak biri > 0. */
        LedgerEntry: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            counterpartyId: string;
            currency: components["schemas"]["CurrencyCode"];
            type: components["schemas"]["LedgerEntryType"];
            debit: components["schemas"]["Decimal"];
            credit: components["schemas"]["Decimal"];
            /** Format: uuid */
            orderId: string | null;
            /** Format: uuid */
            paymentId: string | null;
            /** Format: uuid */
            reversesEntryId: string | null;
            /** Format: date */
            dueDate: string | null;
            /** @description Gerekçe (açılış */
            note: string | null;
            /** Format: date-time */
            postedAt: string;
        };
        LedgerEntryRow: components["schemas"]["LedgerEntry"] & {
            runningBalance: components["schemas"]["Decimal"];
        };
        LedgerEntryPage: {
            /** Format: uuid */
            counterpartyId: string;
            /** @description `from`'dan önceki toplam (para birimi başına; `from` yoksa boş) */
            openingCarry: components["schemas"]["Money"][];
            items: components["schemas"]["LedgerEntryRow"][];
            nextCursor: string | null;
        };
        LedgerOpeningBalanceInput: {
            /** Format: uuid */
            buyerId: string;
            currency: components["schemas"]["CurrencyCode"];
            /** @enum {string} */
            side: "debit" | "credit";
            /** @description > 0, en çok 999999999999.99 */
            amount: string;
            /** Format: date */
            dueDate?: string | null;
            note: string;
        };
        LedgerAdjustmentInput: {
            /** Format: uuid */
            buyerId: string;
            currency: components["schemas"]["CurrencyCode"];
            /** @enum {string} */
            side: "debit" | "credit";
            /** @description > 0, en çok 999999999999.99 */
            amount: string;
            note: string;
        };
        /** @enum {string} */
        PaymentMethod: "cash" | "bank_transfer" | "card";
        /** @enum {string} */
        PaymentStatus: "pending_review" | "posted" | "rejected";
        PaymentInput: {
            /** Format: uuid */
            buyerId: string;
            /** @description > 0, en çok 999999999999.99 */
            amount: string;
            currency: components["schemas"]["CurrencyCode"];
            method: components["schemas"]["PaymentMethod"];
            /** Format: date-time */
            receivedAt: string;
            note?: string;
        };
        /**
         * @description F5.7a tahsilat (state-machines §7). `posted` olurken aynı işlemde cari alacağı yazılır (`ledgerEntryId`).
         *     Satıcıya tüm alanlar; alıcıya yalnız `posted` ödemeler ve `note`, `reviewNote`, giren/inceleyen kimlikleri boş.
         */
        Payment: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            counterpartyId: string;
            currency: components["schemas"]["CurrencyCode"];
            amount: components["schemas"]["Decimal"];
            method: components["schemas"]["PaymentMethod"];
            status: components["schemas"]["PaymentStatus"];
            /** Format: date-time */
            receivedAt: string;
            /**
             * Format: uuid
             * @description Kapıda tahsilat
             */
            deliveryId: string | null;
            /** Format: uuid */
            enteredByUserId: string | null;
            /** @description F5.7b (Mimar E2) girenin adı; yalnız toptancı bakışında, perakendeciye her zaman null. */
            enteredByName: string | null;
            /** Format: uuid */
            reviewedByUserId: string | null;
            /** Format: date-time */
            reviewedAt: string | null;
            note: string | null;
            reviewNote: string | null;
            /** Format: uuid */
            ledgerEntryId: string | null;
            /** Format: date-time */
            createdAt: string;
        };
        PaymentList: {
            items: components["schemas"]["Payment"][];
            nextCursor: string | null;
        };
        /** @description F5.7a kargocuda bekleyen nakit (US-051 AC2, AC3); `held → handed_over` bir kez. */
        CourierCash: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            paymentId: string;
            /** Format: uuid */
            deliveryId: string;
            /** Format: uuid */
            buyerId: string;
            /** Format: uuid */
            courierMembershipId: string;
            /** @description F5.7b (Mimar E3) kargocunun adı; üyelik kaldırılmışsa null. */
            courierName: string | null;
            currency: components["schemas"]["CurrencyCode"];
            amount: components["schemas"]["Decimal"];
            /** @enum {string} */
            status: "held" | "handed_over";
            /** Format: date-time */
            handedOverAt: string | null;
            /** Format: uuid */
            confirmedBy: string | null;
            /** Format: date-time */
            createdAt: string;
        };
        CourierCashList: {
            items: components["schemas"]["CourierCash"][];
            /** @description Süzgece uyan tüm satırların para birimi başına toplamı */
            totals: components["schemas"]["Money"][];
            nextCursor: string | null;
        };
        DocumentRef: {
            /** Format: uuid */
            id: string;
            /** @enum {string} */
            status: "pending" | "ready" | "failed";
            /**
             * Format: uri
             * @description 5 dk geçerli
             */
            downloadUrl: string | null;
        };
        ImportJob: {
            /** Format: uuid */
            id: string;
            /** @enum {string} */
            type: "products" | "customer_prices" | "stock";
            /**
             * Format: uuid
             * @description F3.7a: `customer_prices` işinin perakendecisi
             */
            buyerId: string | null;
            /**
             * Format: uuid
             * @description F3.11c: `stock` işinin deposu
             */
            warehouseId: string | null;
            /** @enum {string} */
            status: "uploaded" | "validating" | "preview_ready" | "applying" | "done" | "failed";
            /**
             * @description `preview_ready`'de önizleme sayıları; F3.5c'de `done` olunca gerçekten uygulanan sayılar
             *     (uygulama anındaki yeniden doğrulama ve satır hataları dahil).
             */
            stats: {
                insert: number;
                update: number;
                error: number;
                /** @description Uygulanacak ama uyarılı satır sayısı */
                warning: number;
            };
            /** @description İş düzeyinde notlar (ör. `stock_column_ignored`) */
            notes: string[];
            /**
             * @description İlk `imports.preview_problems_max` (100) hatalı/uyarılı satır; tamamı raporda. Kodlar
             *     `imports.row.<kod>` çeviri anahtarlarıdır; F3.5c ekleri: `packaging_conflict`,
             *     `no_unit_packaging`, `taken`. F3.7a (`customer_prices`) uyarısı `price_unchanged`: fiyat
             *     bugünkü müşteri fiyatıyla aynı, satır yazılmaz (yalnız `warning` sayısına girer; `insert` =
             *     yeni müşteri fiyatı, `update` = değişen müşteri fiyatı). F3.11c (`stock`): `insert` = ilk sayım
             *     (stok satırı yok), `update` = değişen, `warning` = aynı (`stock_unchanged`, hareket yazılmaz);
             *     hatalar `below_reserved` (sayılan < rezerve), `stock_changed` (`current_stock` sütununda; şablondan
             *     sonra stok değişti, S2 = B); V3 ürün türünde `no_default_warehouse`, uyarı
             *     `stock_ignored_no_permission`. F3.15 (K1 = A) uyarısı `stock_not_checked`: `current_stock`
             *     sütunu var, hücre boş; satır uygulanır (`insert`/`update` sayısına ve uyarılı satır olarak
             *     `warning` sayısına girer).
             */
            problems: {
                /** @description Excel satır numarası (başlık 1) */
                row: number;
                sku: string | null;
                issues: {
                    column: string;
                    code: string;
                }[];
            }[];
            /**
             * @description F3.5c: `APPLY_FAILED` uygulama beklenmedik hatayla durdu (uygulanan partiler kalır);
             *     `TIMED_OUT` iş `imports.stuck_after_minutes` boyunca ilerlemedi. F3.7a:
             *     `CONNECTION_INACTIVE` `customer_prices` işinin perakendecisiyle bağlantı uygulama sırasında bitti.
             *     F3.11c: `WAREHOUSE_INACTIVE` `stock` işinin deposu doğrulamada veya uygulamada pasif (uygulanan
             *     partiler kalır).
             * @enum {string|null}
             */
            failureCode: "FILE_INVALID" | "IMPORT_TOO_MANY_ROWS" | "APPLY_FAILED" | "TIMED_OUT" | "CONNECTION_INACTIVE" | "WAREHOUSE_INACTIVE" | null;
            /** @description F3.5c, `applying`/`failed`'da son uygulanan Excel satırı (0 = henüz parti bitmedi) */
            appliedUntilRow: number | null;
            /**
             * Format: uri
             * @description Süreli; önizleme hata/uyarı raporu
             */
            errorReportUrl: string | null;
            /**
             * Format: uri
             * @description F3.5c (US-031 AC3), süreli; `done` işin sonuç raporu (her satır eklendi / güncellendi / uygulanmadı + neden)
             */
            resultReportUrl: string | null;
            /**
             * Format: date-time
             * @description Yalnız `preview_ready` iken
             */
            expiresAt: string | null;
            /**
             * @description F3.7a (#85 notu): iş `preview_ready` ve isteyen kullanıcı onaylayabilir (işi açan kendisi; fiyat
             *     yazan işte `pricing.manage` hâlâ var; F3.11c stok yazan işte `inventory.manage` ve depo kapsamı). İstemci "Uygula" düğmesini buna göre gösterir.
             */
            canApply: boolean;
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            updatedAt: string;
        };
        DashboardCard: {
            /** @example orders_pending_approval */
            key?: string;
            title?: string;
            value?: string;
            unit?: string | null;
            compareValue?: string | null;
            /** @description İstemci yönlendirme yolu ve filtre */
            link?: string;
        };
        AdminSeller: {
            /** Format: uuid */
            id: string;
            legalName: string;
            voen: string | null;
            /** Format: uuid */
            regionId: string;
            /** @enum {string} */
            status: "active" | "suspended" | "dormant" | "archived";
            /** Format: date-time */
            createdAt: string;
            /**
             * @description accepted = aktif admin üyeliği var; pending = süresi dolmamış açık davet var
             * @enum {string}
             */
            activation: "pending" | "accepted" | "expired";
        };
        /** @description Platform admininin gördüğü perakendeci kaydı (F2.18). Kişisel veri yok. */
        AdminBuyer: {
            /** Format: uuid */
            id: string;
            legalName: string;
            voen: string | null;
            /** @enum {string|null} */
            legalType: "legal_entity" | "individual_entrepreneur" | null;
            /** Format: uuid */
            regionId: string;
            /** @enum {string} */
            status: "active" | "suspended" | "dormant";
            /** Format: date-time */
            verifiedAt: string | null;
            profileCompleteness: number;
            /** Format: date-time */
            createdAt: string;
        };
        /** @description Toptancı başvurusu (US-008). contactName ve phone kişisel veridir (yalnız platform). */
        SellerApplication: {
            /** Format: uuid */
            id: string;
            legalName: string;
            voen: components["schemas"]["Voen"];
            contactName: string;
            phone: components["schemas"]["PhoneE164"];
            /** Format: uuid */
            regionId: string;
            categoryNote: string | null;
            /** @enum {string} */
            status: "pending" | "approved" | "rejected";
            /**
             * Format: uuid
             * @description Onayda açılan işletme
             */
            businessId: string | null;
            /** Format: date-time */
            createdAt: string;
        };
        /** @description Ayar ekranı satırı (F2.19). `value` bu kapsamdaki kayıt; `inheritedValue` kayıt yokken geçerli değer. */
        AdminSettingItem: {
            key: string;
            /** @enum {string} */
            kind: "int" | "int_list" | "bool" | "enum" | "version" | "url" | "country_codes";
            min?: number;
            max?: number;
            options?: string[];
            scopes: ("platform" | "plan" | "business")[];
            /** @description Bu kapsamdaki değer; yoksa null */
            value: unknown;
            /** @description Bu kapsamda değer yokken geçerli olan değer */
            inheritedValue: unknown;
            /** @enum {string} */
            inheritedFrom: "plan" | "platform" | "default";
            /** Format: date-time */
            updatedAt: string | null;
        };
        AdminPlan: {
            /** Format: uuid */
            id: string;
            code: string;
            name: components["schemas"]["LocalizedText"];
            /** @enum {string} */
            capability: "seller" | "buyer";
            price: components["schemas"]["Decimal"];
            currencyCode: components["schemas"]["CurrencyCode"];
            /** @enum {string} */
            period: "month" | "year";
            isActive: boolean;
        };
        PlanInput: {
            code: string;
            name: components["schemas"]["LocalizedText"];
            /** @enum {string} */
            capability: "seller" | "buyer";
            price: components["schemas"]["Decimal"];
            currency: components["schemas"]["CurrencyCode"];
            /** @enum {string} */
            period: "month" | "year";
            entitlements: {
                [key: string]: unknown;
            };
        };
    };
    responses: {
        /** @description Hata */
        Error: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/json": components["schemas"]["Error"];
            };
        };
    };
    parameters: {
        BusinessId: string;
        BusinessIdOptional: string;
        /** @description `web` → yenileme anahtarı yanıt gövdesinde dönmez, `b2b_rt` httpOnly cookie'sine yazılır (ADR-0006 madde 3, TM-04; F1.13a). Mobil başlığı göndermez; davranışı değişmez. */
        XClient: "web";
        /** @description Cookie ile yenilemede zorunlu (boş olmayan herhangi bir değer; web `fetch` gönderir); yoksa anahtar tüketilmeden `401 UNAUTHENTICATED` (CSRF, TM-21; F1.13a). */
        XRequestedWith: string;
        IdempotencyKey: string;
        Id: string;
        Cursor: string;
        /** @description Virgülle ayrılmış işlem adları (tam eşleşme, en çok 20; `@b2b/shared` AUDIT_ACTIONS) */
        AuditAction: string;
        AuditActorUserId: string;
        AuditFrom: string;
        AuditTo: string;
        Limit: number;
    };
    requestBodies: never;
    headers: {
        /** @description Yalnızca web (`X-Client: web` veya cookie ile yenileme): `b2b_rt=<anahtar>; HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth; Max-Age=<auth.refresh_token_days>`. `Domain` yok; web API'yi kendi kökeninden çağırır (Next rewrite). Silme: aynı bayraklarla `b2b_rt=; Max-Age=0`. */
        SetRefreshCookie: string;
    };
    pathItems: never;
}
export type $defs = Record<string, never>;
export type operations = Record<string, never>;
