# Durum Makineleri

| Alan | Değer |
| --- | --- |
| Sürüm | 1.0 |
| Tarih | 2026-10-24 |

Durumu değişen her varlığın geçişleri bu belgede tanımlıdır. Kod (`*StateMachine` sınıfları) bu tablolarla birebir aynı olmalıdır: tabloda olmayan bir geçiş `409 INVALID_STATE_TRANSITION` döner. Her geçiş `audit_logs`'a, sipariş geçişleri ayrıca `order_status_history`'ye yazılır.

## 1. Bağlantı isteği (`connection_requests.status`)

```mermaid
stateDiagram-v2
    [*] --> pending: toptancı gönderir
    pending --> accepted: perakendeci kabul eder
    pending --> rejected: perakendeci reddeder / engeller
    pending --> withdrawn: toptancı geri çeker
    pending --> expired: süre doldu (sistem)
    accepted --> [*]
    rejected --> [*]
    withdrawn --> [*]
    expired --> [*]
```

| Geçiş | Kim | Koşul (guard) | Yan etki |
| --- | --- | --- | --- |
| → pending | Satıcı, `connections.request.send` izni | `ConnectionPolicy.canRequest` geçer (aktif bağlantı yok, bekleyen istek yok, engel yok, bekleme süresi yok, kota var) | Kota sayacı; olay `connection.request_created` (push) |
| pending → accepted | Alıcı, `connections.request.respond` | İstek süresi dolmamış | Yeni `connections` satırı (`active`); olay `connection.accepted` |
| pending → rejected | Alıcı, `connections.request.respond` veya `connections.block` | — | Bekleme süresi başlar; olay `connection.rejected` |
| pending → withdrawn | İsteği gönderen satıcı | — | Olay yok |
| pending → expired | Sistem (15 dk'da bir; `connection.request_expiry_interval_minutes`) | `expires_at <= now()` (kabul/red ile aynı sınır: o andan sonra yanıtlanamaz) | Olay `connection.request_expired` (gönderen + satıcı adminlerine bildirim) |

## 2. Bağlantı (`connections.status`)

```mermaid
stateDiagram-v2
    [*] --> active: istek kabul edildi
    active --> cancelled: toptancı iptal eder
    active --> cancelled: perakendeci iptal eder / engeller
    active --> cancelled: platform (perakendeci arşivlendi)
    cancelled --> [*]
```

| Geçiş | Kim | Koşul | Yan etki |
| --- | --- | --- | --- |
| active → cancelled | Satıcı veya alıcı, `connections.cancel` | Gerekçe ve ikinci onay | `submitted` siparişler `cancelled`; o satıcının sepet kalemleri silinir; `ended_by_side`; alıcı iptalinde bekleme süresi başlar; olay `connection.cancelled` |
| active → cancelled | Platform (alıcı arşivlenince, F2.18) | Alıcı `archived` | `ended_by_side = platform`, `end_reason = business_archived`; aynı kancalar ve `connection.cancelled`; satıcı adminlerine "bağlantı iptal edildi". Yalnız migrator sahipli `business_close_archived_connections` yazar |

Kodda `ConnectionStateMachine` (F2.15a); tablo dışı geçiş `409 INVALID_STATE_TRANSITION`. Engel de bu geçişi kullanır (`end_reason = blocked`); sepet/sipariş yan etkileri `ConnectionCancelledHandler` kancalarıyla aynı işlemde (F4.5).

Bir iptal edilmiş bağlantı **hiçbir zaman** yeniden `active` olmaz. Yeniden bağlantı = yeni istek + yeni `connections` satırı (K6).

## 3. Sipariş (`orders.status`)

```mermaid
stateDiagram-v2
    [*] --> submitted: sepet onaylandı ve bölündü
    submitted --> approved: toptancı onaylar (tam / kısmi)
    submitted --> rejected: toptancı reddeder
    submitted --> cancelled: perakendeci iptal eder / bağlantı iptal edildi
    approved --> preparing: depo hazırlamaya başlar
    approved --> cancelled: toptancı iptal eder
    preparing --> ready_to_ship: kargocu atandı
    preparing --> cancelled: toptancı iptal eder
    ready_to_ship --> shipped: kargocu yola çıktı / dış kargoya verildi
    ready_to_ship --> cancelled: toptancı iptal eder
    preparing --> shipped: dış kargoya verildi
    shipped --> delivered_pending_confirmation: kargocu "teslim ettim"
    shipped --> cancelled: toptancı iptal eder (teslim edilemedi kaydı varsa)
    delivered_pending_confirmation --> delivered: perakendeci onaylar / otomatik onay
    delivered_pending_confirmation --> disputed: perakendeci itiraz eder
    disputed --> delivered: toptancı itirazı çözer
    delivered --> [*]
    rejected --> [*]
    cancelled --> [*]
```

| Geçiş | Kim | Koşul | Yan etki |
| --- | --- | --- | --- |
| → submitted | Sistem (`CartService.submit`) | Bağlantı aktif; VÖEN var; minimum tutar sağlanmış | Satır kopyaları; olay `order.submitted` |
| submitted → approved | Satıcı, `orders.approve` | Stok modu `quantity` ise satılabilir stok yeterli | `qty_approved` yazılır; değişiklikler `order_item_changes`; stok `reserve`; olay `order.approved` |
| submitted → rejected | Satıcı, `orders.approve` | Gerekçe zorunlu | Olay `order.rejected` |
| submitted → cancelled | Alıcı (`orders.cancel_own`) veya sistem (bağlantı iptali) | — | Olay `order.cancelled` |
| approved/preparing → cancelled | Satıcı, `orders.cancel` | Gerekçe zorunlu | Stok `release`; olay `order.cancelled` |
| ready_to_ship → cancelled | Satıcı, `orders.cancel` | Gerekçe zorunlu | Stok `release`; teslimat `assigned → cancelled`; olay `order.cancelled` (alıcıya) + `delivery.cancelled` (kargocuya) |
| shipped → cancelled | Satıcı, `orders.cancel` | Gerekçe zorunlu; kendi kargocuda teslimatın en az bir "teslim edilemedi" kaydı var (yoksa `409 ORDER_CANCEL_NOT_ALLOWED`); dış kargoda (`manual_carrier`) kayıt aranmaz (F5.5 K2 = A) | Stok `return` (miktarlı modda, siparişin `ship` hareketleri kadar ve aynı depoya); teslimat `in_transit → cancelled`; olaylar aynı |
| approved → preparing | Satıcı, `orders.prepare` | — | — |
| preparing → ready_to_ship | Satıcı, `delivery.assign` | Kargocu üyeliği aktif | `deliveries` (`own_courier`, `assigned`) |
| ready_to_ship → shipped | Kargocu, `delivery.update_own` | — | Stok `ship`; `deliveries.departed_at`; olay `order.shipped` |
| preparing → shipped | Satıcı, `delivery.assign` | Dış kargo firması ve takip no | `deliveries` (`manual_carrier`, `in_transit`); stok `ship` |
| shipped → delivered_pending_confirmation | Kargocu (`delivery.update_own`) veya satıcı (manuel kargoda) | Fotoğraf zorunluysa var | `delivery_proofs`; `auto_confirm_at`; konum uyuşmazlığı hesabı; olay `order.delivered_pending` (şube onaylayıcılarına) |
| delivered_pending_confirmation → delivered | Alıcı (`orders.confirm_delivery`) veya sistem (`auto_confirm_at < now()`) | — | `delivered_at`; `auto_confirmed`; **aynı işlemde** cari borç kaydı; olay `order.delivered` |
| delivered_pending_confirmation → disputed | Alıcı, `orders.confirm_delivery` | Tür ve açıklama | `disputes` (`open`); olay `order.disputed` |
| disputed → delivered | Satıcı, `orders.resolve_dispute` | Çözüm notu | Kabulde satır miktarları düzeltilir; `delivered_at`; cari borç düzeltilmiş tutarla; olay `order.delivered` |

**Not — F4.4a (`0051_order_approval.sql`):** `submitted → approved`, `submitted → rejected` ve `approved → preparing` hem `OrderStateMachine` hem veritabanı (`orders_guard`, `order_status_history_guard`) tarafından zorlanır; her geçiş aynı işlemde `order_status_history`'ye satıcı kullanıcısı adına yazılır. Onayda en az sipariş miktarı/tutarı denetlenmez (kullanıcı kararı K1 = A); yalnız "artırma yok" ve sipariş katı. Stok modu `quantity` değilse rezervasyon yapılmaz; mod sonradan değişse de `release`/`ship` siparişin kendi rezervasyonuna bakar (S6 = A). Salt-okunur abonelik yalnız onayı engeller (red ve hazırlık açık).

**Not — F4.5 (`0053_order_cancel.sql`):** iptal `POST /orders/{id}/cancel` ile; gerekçe iki tarafta zorunlu (1–500) ve durum geçmişinin `note` alanında karşı tarafa görünür. Alıcı yalnız `submitted` siparişi (`orders.cancel_own`, kapsam `branch` = kendi şubesinin tüm siparişleri), satıcı yalnız `approved` / `preparing` siparişi (`orders.cancel`; stok `release` aynı işlemde, siparişin kendi rezervasyonu). Bağlantı iptali (satıcı iptali, alıcı engeli, platform arşivi) aynı işlemde o bağlantının `submitted` siparişlerini `actor_type = system` ile `cancelled` yapar; `approved` ve sonrası dokunulmaz. Olay `order.cancelled` karşı tarafa (K1 = A); sistem iptaline ayrı bildirim yok. Veritabanı ikinci savunma: `orders_guard`, `order_status_history_guard` bu çiftleri ve aktörü zorlar; `stock_movements_order_guard` siparişli hareketi siparişin durumuna bağlar (`reserve` yalnız `submitted`, `release` yalnız `approved`/`preparing`, `ship` `approved`/`preparing`/`ready_to_ship`).

**Not — "Ödendi" durumu yok:** Analiz raporundaki taslak diyagramda yer alan "Ödendi · Kapandı" durumu bu modelde yoktur. Tahsilatlar sipariş bazında değil, satıcı–alıcı çiftinin carisinde tutulur (bir ödeme birden fazla siparişi kapatabilir). 📌 VARSAYIM: MVP'de tahsilatın siparişlere dağıtımı yapılmaz; vade ve yaşlandırma, cari hareketlerinden en eski borç ilk kapanır (FIFO) kuralıyla raporda hesaplanır. F5.6a ayrıntısı: çift + para birimi başına toplam alacak (ödeme, alacak düzeltmesi, borç ters kaydı) borçlara vade günü sırasıyla (en eski önce) düşülür; vadesi olmayan borç (düzeltme, alacağın ters kaydı, vadesiz açılış) kayıt günü vadeli sayılır; kalan borçta vade < bugün = `overdue`, bugün ≤ vade ≤ bugün + 7 = `dueNext7Days`; "bugün" toptancının saat diliminde. Alacak borcu aşarsa fazlası vadesizdir (bakiye eksi).

**Not — F5.1a (`0055_deliveries.sql`):** `preparing → ready_to_ship` `POST /orders/{id}/delivery` (`own_courier`) ile, teslimat `assigned` aynı işlemde oluşur; `ready_to_ship` iken aynı uç kargocuyu değiştirir (`assigned → assigned`). `ready_to_ship → shipped` `POST /deliveries/{id}/depart` ile: önce stok `ship` (sipariş hâlâ `ready_to_ship`), sonra teslimat `in_transit`, sonra sipariş `shipped` ve olay `order.shipped` (alıcıya). Kilit sırası sipariş → teslimat. Stok `ship` artık yalnız `preparing`/`ready_to_ship`. Salt-okunur abonelik atamayı ve yola çıkışı engellemez (E3). `manual_carrier` (`preparing → shipped`) F5.5'te; uç şimdilik 422 `DELIVERY_PROVIDER_NOT_AVAILABLE`.

**Not — F5.2a (`0056_delivery_proofs.sql`):** `shipped → delivered_pending_confirmation` `POST /deliveries/{id}/delivered` ile (kargocu); sıra: kanıt → teslimat `delivered_pending` → sipariş → geçmiş → `order.delivered_pending`. Toptancı iptali (S2 = B) `POST /orders/{id}/cancel` ile `ready_to_ship` ve (yalnız teslim edilemedi kaydı varsa) `shipped` siparişe genişler: önce stok (`release` / `return`, sipariş durumu değişmeden), sonra teslimat `cancelled`, sonra sipariş `cancelled`. Teslimat iptali `orders`'ın tanımladığı `OrderDeliveryCancelPort` ile `delivery` modülünde yapılır (c4 §3 madde 9, ADR-0025). `delivered_pending_confirmation` ve sonrası iptal edilemez (`409 INVALID_STATE_TRANSITION`).

**Not — F5.5 (`0057_manual_carrier.sql`):** `preparing → shipped` `POST /orders/{id}/delivery` (`manual_carrier`, firma + takip no) ile; sıra: teslimat `in_transit` INSERT (`departed_at` = şimdi) → stok `ship` (sipariş hâlâ `preparing`) → sipariş `shipped` → geçmiş → `order.shipped` (bildirim metni aynı; firma ve takip no sipariş detayında iki tarafa, K1 = A). Teslimatı olan sipariş (ör. `ready_to_ship`) dış kargoya çevrilemez (`409`, E2). Dış kargoda `shipped → delivered_pending_confirmation` toptancının `POST /deliveries/{id}/carrier-delivered` ucuyla (`delivery.assign`; teslim anı sunucu `Clock`'u, konum yok; kanıt `seller_delivered`). Dış kargodaki yoldaki sipariş toptancıca gerekçeyle iptal edilir, deneme kaydı gerekmez, stok `return` (K2 = A).

**Not — F5.3a (`0059_delivery_confirmation.sql`):** `delivered_pending_confirmation → delivered` `POST /orders/{id}/confirm-delivery` (perakendeci, `orders.confirm_delivery` `all`/`branch`) ile ya da `delivery.auto_confirm` işiyle (sistem; `auto_confirm_at < now()`, DB saatiyle denetlenir). İki yol **siparişin alıcı bağlamında** aynı koddan geçer; sıra: sipariş kilidi → teslimat kilidi → teslimat `confirmed` → sipariş `delivered` (+ `delivered_at`, otomatikte `auto_confirmed`) + geçmiş (otomatikte aktör boş) → **aynı işlemde** `order_delivered` borcu (tutar `orders.total`, vade bildirilen teslim günü + sipariş vadesi; toplamı 0 ise borç yok) → `order.delivered`. `delivered_pending_confirmation → disputed` `POST /orders/{id}/dispute` ile: süre dolduysa (`auto_confirm_at ≤ now`) `409`; sıra teslimat `disputed` → sipariş `disputed` + geçmiş → `disputes(open)` → `order.disputed`. Yarışı kaybeden (onay ∥ iş) `409` alır ya da iş sessizce atlar; tek borç. Bağlantı iptali akışı kesmez (R68); arşivli perakendeci elle onaylayamaz/itiraz edemez (`403`), otomatik onay yine çalışır. `disputed → delivered` F5.4'te.

**Not — F5.4 (`0060_dispute_resolution.sql`):** `disputed → delivered` `POST /orders/{id}/resolve-dispute` ile (satıcı, `orders.resolve_dispute`; `Idempotency-Key` zorunlu; not iki kararda zorunlu, K1 = A). Kabul: azalan satırlara `qty_delivered`, toplam satırlardan yeniden; ret: miktar ve toplam değişmez. Aynı işlemde teslimat `disputed → resolved`, itiraz `accepted`/`rejected`, sipariş `delivered` + geçmiş (aktör satıcı), tek `order_delivered` borcu (yeni toplam; 0 ise borç yok), olay `order.dispute_resolved`. Stok değişmez (S4 = A). İkinci çözüm ya da `disputed` olmayan sipariş `409`.

## 4. Teslimat (`deliveries.status`)

```mermaid
stateDiagram-v2
    [*] --> assigned: kargocu atandı
    [*] --> in_transit: dış kargoya verildi
    assigned --> in_transit: kargocu yola çıktı
    in_transit --> in_transit: teslim edilemedi (deneme kaydı)
    in_transit --> delivered_pending: teslim ettim
    assigned --> cancelled: sipariş iptal edildi (yola çıkmadan)
    in_transit --> cancelled: sipariş iptal edildi (teslim edilemedi sonrası)
    delivered_pending --> confirmed: perakendeci onayı / otomatik onay
    delivered_pending --> disputed: perakendeci itirazı
    disputed --> resolved: toptancı çözer
    confirmed --> [*]
    resolved --> [*]
    cancelled --> [*]
```

Teslimat durumu sipariş durumuyla aynı işlemde güncellenir. Eşleşme:

| `deliveries.status` | `orders.status` |
| --- | --- |
| assigned | ready_to_ship |
| in_transit | shipped |
| delivered_pending | delivered_pending_confirmation |
| confirmed | delivered |
| disputed | disputed |
| resolved | delivered |
| cancelled | cancelled |

F5.1a: `DeliveryStateMachine` geçişleri aktörle tanımlar: `assigned → assigned` (satıcı, yeniden atama), `assigned → in_transit` (kargocu), `in_transit → in_transit` (kargocu, deneme), `in_transit → delivered_pending` (kargocu / satıcı), `delivered_pending → confirmed` (alıcı / sistem), `delivered_pending → disputed` (alıcı), `disputed → resolved` (satıcı). F5.1a yalnız ilk ikisini kullanır; ilk durum `own_courier` → `assigned`, `manual_carrier` → `in_transit`. Ekipten çıkarılan kargocu yola çıkamaz; teslimat `assigned` iken yeniden atanabilir.

F5.2a: `in_transit → in_transit` ("teslim edilemedi", `delivery_attempts` satırı; teslimat satırı değişmez), `in_transit → delivered_pending` (kargocu), `assigned → cancelled` ve `in_transit → cancelled` (satıcı, sipariş iptaliyle aynı işlemde; `in_transit` iptali en az bir deneme ister) uygulanır. `cancelled` son durumdur.

F5.3a: `delivered_pending → confirmed` (alıcı / sistem) ve `delivered_pending → disputed` (alıcı) uygulanır; `auto_confirm_at` sunucu kayıt anı + `delivery.auto_confirm_hours` (çevrimdışı teslimde perakendeci tam süre alır). K1 = A: `delivery.confirm_reminder_hours` sonra şube onaylayıcılarına bir kez hatırlatma (`order.confirm_reminder`). `delivery_proofs`'a onay/itiraz satırı yazılmaz (E5).

F5.5: `[*] → in_transit` (`manual_carrier`, satıcı), `in_transit → delivered_pending` (satıcı, yalnız `manual_carrier`; kargocu dalı yalnız `own_courier`), `in_transit → cancelled` (`manual_carrier`'da deneme şartı yok). `manual_carrier` teslimatında `assigned` durumu ve "teslim edilemedi" denemesi yoktur.

## 5. İtiraz (`disputes.status`)

```mermaid
stateDiagram-v2
    [*] --> open
    open --> accepted: toptancı itirazı kabul eder (miktar düzeltir)
    open --> rejected: toptancı reddeder (teslim kanıtıyla)
    accepted --> [*]
    rejected --> [*]
```

F5.3a: `[*] → open` perakendecinin itirazıyla (tür `missing`/`damaged`/`not_received`, açıklama 1–1000, isteğe bağlı `dispute_photo`); sipariş başına tek açık itiraz. F5.4: `open → accepted` / `open → rejected` toptancının çözümüyle (bir kez; `resolution_note`, `resolved_by`, `resolved_at`); teslimat aynı işlemde `disputed → resolved`.

⚠️ AÇIK SORU: Toptancı itirazı reddederse perakendecinin başka bir itiraz yolu (platform admini hakemliği) olacak mı? 📌 VARSAYIM: MVP'de yok; anlaşmazlık taraflar arasında platform dışında çözülür.

## 6. Sepet (`carts.status`)

```mermaid
stateDiagram-v2
    [*] --> open
    open --> pending_approval: onaya gönder (kural gerektiriyorsa)
    pending_approval --> open: şube admini geri gönderir
    pending_approval --> open: şube admini onaylar ve gönderir (gönderilen gruplar sepetten çıkar)
    open --> open: onay gerekmiyorsa doğrudan gönder (gönderilen gruplar sepetten çıkar)
```

Bölünmede gönderilemeyen gruplar (minimum tutar altı, bağlantısı aktif olmayan) sepette kalır.

F4.3a (kullanıcı kararı K1 = A, 2026-12-06): gönderilen grubun sorunlu satırları (artık alınamaz, fiyatı yok, stokta yok) sepette kalır; grubun geri kalanı siparişe döner. Grupta sağlam satır kalmazsa grup gönderilemeyenlere düşer. Karışık para birimli sepet (kullanıcı kararı M3 = A, 2026-12-08): `none` her zaman doğrudan gönderilir, `every_order` onaya düşer, `above_amount`'ta toplam eşikle kıyaslanamadığı için onaya düşer.

F4.2a (`CartStateMachine`; olaylar `send` open → open, `request_approval` open → pending_approval, `approve` ve `return` pending_approval → open; başka geçiş `409 INVALID_STATE_TRANSITION`). Onay gereken sepet `POST /cart/submit` ile `pending_approval` olur (`202`), `carts.submitted_*` dolar, `cart_approvals(submitted)` yazılır, şubenin onaylayıcılarına `cart.approval_requested`. Kullanıcı kararı K1 = A (2026-12-08): gönderen o şubede `cart.approve` yetkiliyse onay adımı atlanır, sepet doğrudan bölünür ve `cart_approvals(approved, order_ids)` yazılır. Mimar K2: onay bekleyen sepete (`PUT /cart/items`) yalnız o şubenin onaylayıcısı yazar, diğerleri `409 CART_NOT_OPEN`. Onayda (`POST /cart/approve`) kural yeniden sorulmaz; bölünme doğrudan gönderimle aynı; sepet `open` olur, `submitted_*` silinir (K3: hiç sipariş çıkmasa da). Geri göndermede (`POST /cart/return`) not `carts.return_note`'a yazılır, `submitted_*` silinir, onaya gönderene `cart.returned`; not sepet yeniden gönderilince silinir. Onaylayıcı her zaman vardır: İşletme Admini rolü kilitli ve `cart.approve` `all` taşır, son admin çıkarılamaz (`LAST_ADMIN_PROTECTED`); onay bekleyen sepet takılı kalmaz.

F4.2b (kullanıcı kararı K1, 2026-12-08): onaylanan sepetten çıkan siparişlerin `submitted_by_user_id`'si onaya gönderen kullanıcıdır, onaylayan `branch_approved_by_user_id`'ye yazılır (durum geçmişinin aktörü onaylayan). Onaylayıcının kendi gönderiminde (F4.2a K1 = A) iki alan da gönderendir; onay gerekmeyen gönderimde `branch_approved_by_user_id` boştur. Teslim iletişimi (`delivery_snapshot`) siparişin gönderen kullanıcısınındır.

## 7. Ödeme (`payments.status`)

```mermaid
stateDiagram-v2
    [*] --> posted: muhasebe veya kargocu girer
    [*] --> pending_review: satış temsilcisi girer
    pending_review --> posted: muhasebe onaylar
    pending_review --> rejected: muhasebe reddeder
    posted --> [*]
    rejected --> [*]
```

`posted` olurken aynı işlemde `ledger_entries` alacak kaydı oluşur. Hatalı bir `posted` ödeme silinmez ve değiştirilmez; gerekçeli düzeltme kaydıyla (`POST /ledger/adjustments`, borç) düzeltilir. `reverseTx` ucu ileride açılabilir; şimdilik gerekçeli düzeltme.

**F5.7a (`0061_payments.sql`; US-051; S3 = A; Mimar M2, E1):** `[*] → posted` kapsamı `all` olan `ledger.payment.create` sahibi (muhasebe, işletme admini) ya da kendi kargocusunun kapıda tahsilatı (`/deliveries/{id}/delivered` + `cashCollected`; teslimatla aynı işlemde); `[*] → pending_review` kapsamı `assigned` olan temsilci (yalnız çiftin son bağlantısındaki temsilci); `pending_review → posted | rejected` yalnız `ledger.payment.review` sahibi ve girenden farklı kişi, bir kez (`FOR UPDATE`; ikinci karar `409`). `rejected` cariye hiçbir şey yazmaz. Bekçi `payments_update_guard` geri dönüşü ve ikinci kararı reddeder.

### 7a. Kargocu nakdi (`courier_cash.status`, F5.7a)

```mermaid
stateDiagram-v2
    [*] --> held: kargocu kapıda nakit alır (ödeme posted ile aynı işlemde)
    held --> handed_over: muhasebe nakdi teslim aldığını onaylar
    handed_over --> [*]
```

Tek yön ve bir kez (`ledger.courier_cash.manage`; `FOR UPDATE`, ikinci istek `409`). Cari değişmez (alacak kapıda tahsilatta yazıldı). Satır silinmez.

## 8. Abonelik (`subscriptions.status`)

```mermaid
stateDiagram-v2
    [*] --> active: admin aboneliği başlatır
    active --> active: ödeme işaretlendi (dönem uzar)
    active --> grace: dönem bitti, ödeme yok
    grace --> active: ödeme işaretlendi
    grace --> read_only: tolerans (7 gün) bitti
    read_only --> active: ödeme işaretlendi
    active --> cancelled: admin iptal eder
    read_only --> cancelled: admin iptal eder
```

`read_only`: yeni istek ve yeni sipariş onayı yok; teslimat, cari ve okuma devam eder (US-055 AC4).

## 9. İşletme (`businesses.status`) ve bağlantısız hesap aşamaları

```mermaid
stateDiagram-v2
    [*] --> active: kayıt / admin açılışı
    active --> suspended: platform admini askıya alır
    suspended --> active: platform admini kaldırır
    active --> dormant: 120. gün, hiç bağlantı yok
    dormant --> active: kullanıcı giriş yapar
    dormant --> archived: 180. gün (kişisel veri silinir)
    active --> archived: platform admini "sil" (geçmiş varsa)
    suspended --> archived: platform admini "sil"
    archived --> [*]
```

| Geçiş | Kim | Koşul | Yan etki |
| --- | --- | --- | --- |
| active → suspended, suspended → active | Platform admini (`super_admin`, `operations`), `POST /admin/businesses/{id}/status` | Gerekçe (yalnız audit) | Kullanıcılar işletme bağlamlı uçlarda `403 BUSINESS_SUSPENDED`; dizinden düşer / döner; bağlantı, istek, sipariş değişmez (US-016 AC1) |
| active → dormant | Sistem (gece işi `directory.dormant_accounts`, F2.17) | Aşama `warned` ve uyarıdan en az `deactivate_day − warning_day` gün geçti; sayaç ≥ `deactivate_day` | Aşama `deactivated`; dizinden düşer (US-027 AC3); audit `business.dormant_deactivated` |
| dormant → active | Sistem, işletmenin aktif üyesi giriş yapınca veya oturumunu yenileyince (`buyer_dormant_touch`, F2.17) | — | Aşama `none`, sayaç sıfır; dizine döner; audit `business.reactivated` |
| dormant → archived | Sistem (gece işi, F2.17) | Aşama `deactivated`, pasifleşmeden en az `delete_day − deactivate_day` gün geçti; sayaç ≥ `delete_day` | Kullanıcı kararı S1 = B (admin "sil" ile aynı): geçmiş (istek, engel) yoksa kayıt kalıcı silinir (audit `business.dormant_purged`), varsa `person_data` silinir, açık davetler kapanır (audit `business.dormant_archived`); dizinden düşer (US-027 AC4) |
| active/suspended/dormant → archived | Platform admini, `archive` (= "sil"), yalnız perakendeci | Gerekçe | Geçmiş yoksa kayıt kalıcı silinir (`business_purge`, AC3); varsa `person_data` silinir, açık davetler kapanır, aktif bağlantılar platformca kapanır (§2), istek kayıtları korunur (AC2). "Geçmiş" = bağlantı, bağlantı isteği, engel (sipariş/belge/cari F3–F5'te eklenir) |

Kodda `BusinessStateMachine` (F2.18); tablo dışı geçiş `409 INVALID_STATE_TRANSITION`. `archived` son durumdur.

`buyer_profiles.dormant_stage`: `none` → `reminded_7` → `reminded_30` → `warned` (90. gün) → `deactivated` (120. gün). Girişte `none`'a döner. Yalnızca hiç bağlantı, sipariş veya cari kaydı olmayan alıcılara uygulanır (US-027 AC5).

Ayrıntı (F2.17): sayaç `buyer_profiles.dormant_since`'tan sayılır (gün = geçen süre / 24 saat, saat dilimi yok); işletmenin herhangi bir aktif üyesi giriş yapınca veya oturumunu yenileyince aşama `none`'a döner ve sayaç yeniden başlar (bu yüzden düzenli giren hesap hatırlatma almaz ve pasifleşmez). Gece işi her perakendeciyi bir adım ilerletir: vadesi gelen en yüksek hatırlatma (`reminded_7` = `dormant.reminder_days[0]`, `reminded_30` = `[1]`; eskiler atlanır) veya sayaç `warning_day`'i geçtiyse doğrudan `warned`. `deactivated` ve arşiv yalnız bir önceki aşamadan, aradaki gün farkı kadar sonra (uyarıdaki "30 gün sonra" sözü ve AC4 "son bildirim gönderilmiş" koşulu). "Kayıt" = alıcının herhangi bir `connections` satırı (iptal dahil); bekleyen istek veya engel politikayı durdurmaz.

## 10. İşletme yeteneği (`business_capabilities.status`)

```mermaid
stateDiagram-v2
    [*] --> approved: perakendeci kaydı (buyer) / admin açılışı (seller)
    [*] --> pending: ileride: self-servis toptancı kaydı
    pending --> approved: platform admini onaylar
    approved --> suspended: platform admini
    suspended --> approved: platform admini
```

## 11. Excel içe aktarma (`import_jobs.status`)

```mermaid
stateDiagram-v2
    [*] --> uploaded
    uploaded --> validating: worker işi alır
    uploaded --> failed: zaman aşımı (TIMED_OUT)
    validating --> preview_ready: doğrulama bitti
    validating --> failed: dosya okunamadı
    preview_ready --> applying: kullanıcı onaylar
    preview_ready --> [*]: kullanıcı vazgeçer (24 saat sonra silinir)
    applying --> done
    applying --> failed
    done --> [*]
    failed --> [*]
```

F3.5a (US-031; kart `docs/tasks/F3.5a.md`), F3.5c (uygulama; kart `docs/tasks/F3.5c.md`). Kod: `ImportJobStateMachine` (`apps/api/src/modules/imports/import-job.state-machine.ts`).

| Geçiş | Kim | Koşul (guard) | Yan etki |
| --- | --- | --- | --- |
| → uploaded | `imports.run` izinli toptancı kullanıcısı (`POST /imports`) | Dosya bu işletmenin, `purpose = import`, `ready`, başka işe bağlı değil (aksi 404 / 422). F3.7a `customer_prices`: ayrıca `pricing.manage` (403) ve perakendeciyle aktif bağlantı (`422 buyerId: not_connected`). F3.11c `stock`: ayrıca `inventory.manage` ve depo kapsamı (403), aktif kendi deposu (`422 warehouseId: not_found`) | Outbox `import.uploaded` → `imports` kuyruğu |
| uploaded → validating | Worker (`ValidateImportJob`) | Durum hâlâ `uploaded` (koşullu güncelleme; değilse iş atlanır) | — |
| validating → preview_ready | Worker | Dosya okundu (satır hataları işi düşürmez) | `stats` (sayılar, ilk 100 sorun, notlar), hata raporu dosyası (`error_report_file_id`) |
| validating → failed | Worker | Dosya okunamadı, boyut/satır sınırı aşıldı, zorunlu sütun yok | `failure_code` |
| validating → failed | Worker, `customer_prices` işi (F3.7a) | Doğrulama anında perakendeciyle aktif bağlantı yok | `CONNECTION_INACTIVE` |
| validating → failed | Worker, `stock` işi (F3.11c) | Doğrulama anında depo aktif değil | `WAREHOUSE_INACTIVE` |
| preview_ready → applying | İşi açan kullanıcı, `POST /imports/{id}/apply` (F3.5c, S1 = A; başkası 403) | Önizleme süresi dolmamış (aksi 404); koşullu güncelleme (ikinci onay 409) | Outbox `import.apply_requested` → `imports` kuyruğu |
| preview_ready → (silinir) | Sistem işi `imports.expire_previews` (`import_jobs_expire`) | `updated_at` `imports.preview_ttl_hours` saatten eski | İş satırı, yüklenen dosya ve hata raporu silinir |
| applying → done | Worker (`ApplyImportJob`, F3.5c) | Dosya yeniden okundu ve yeniden doğrulandı; partiler bitti | `stats` gerçek sayılar, sonuç raporu (`result_report_file_id`), audit `import.applied` |
| applying → failed | Worker | Dosya okunamadı veya parti beklenmedik hatayla durdu | `APPLY_FAILED`; önceki partiler kalır, `applied_until_row` son parti |
| applying → failed | Worker, `customer_prices` işi (F3.7a) | Perakendeciyle bağlantı artık aktif değil (her parti bağlantıyı `FOR SHARE` ile yeniden denetler) | `CONNECTION_INACTIVE`; önceki partiler kalır |
| applying → failed | Worker, `stock` işi (F3.11c) | Depo artık aktif değil (her parti depoyu `FOR SHARE` ile yeniden denetler) | `WAREHOUSE_INACTIVE`; önceki partiler kalır |
| uploaded / validating / applying → failed | Sistem işi `imports.expire_previews` (`import_jobs_time_out`, F3.5c K10) | `updated_at` `imports.stuck_after_minutes` dakikadan eski | `TIMED_OUT` |
| done / failed → (silinir) | Sistem işi (`import_jobs_expire`, F3.5c S2 = A) | `updated_at` `imports.result_ttl_days` günden eski | İş satırı, yüklenen dosya, hata ve sonuç raporu silinir |

Başka geçiş `409 INVALID_STATE_TRANSITION`. Uygulama yarıda kalırsa devam ettirilmez: worker işi `applied_until_row = 0` ile alır; yinelenen teslim almaz; çöken iş zaman aşımıyla `failed` olur, kullanıcı dosyayı yeniden yükler (SKU ile güncelleme idempotent, SF-08).

## 12. Toptancı başvurusu (`seller_applications.status`)

```mermaid
stateDiagram-v2
    [*] --> pending: ziyaretçi başvurur
    pending --> approved: admin başvurudan toptancı açar
    pending --> rejected: admin reddeder
    approved --> [*]
    rejected --> [*]
```

| Geçiş | Kim | Koşul (guard) | Yan etki |
| --- | --- | --- | --- |
| → pending | Kimliksiz ziyaretçi (`POST /seller-applications`) | IP hız sınırı (`seller_application.ip_max_per_hour`); aynı VÖEN ile `pending` başvuru yok (yoksa `409 SELLER_APPLICATION_ALREADY_PENDING`) | Yok (başvuru admin listesinde görünür, US-008 AC1) |
| pending → approved | Platform rolü `super_admin`, `operations` (`POST /admin/sellers` + `applicationId`) | Toptancı açılışı aynı işlemde başarılı (US-009) | `business_id`, `reviewed_by` yazılır; audit `seller_application.approved` |
| pending → rejected | Platform rolü `super_admin`, `operations` | — | `reviewed_by` yazılır; audit `seller_application.rejected` |

`approved` ve `rejected` son durumlardır; başka geçiş `409 INVALID_STATE_TRANSITION`. Reddedilen başvurudan sonra aynı VÖEN ile yeni başvuru yapılabilir.

## 13. Marka (`brands.status`)

F3.2a (US-029 AC2, R37, V5). Kod: `BrandStateMachine` (`apps/api/src/modules/catalog/brand.state-machine.ts`).

```mermaid
stateDiagram-v2
    [*] --> requested: toptancı marka talebi gönderir
    [*] --> active: admin markayı doğrudan açar
    requested --> active: admin onaylar
    requested --> rejected: admin reddeder
    active --> [*]
    rejected --> [*]
```

| Geçiş | Kim | Koşul (guard) | Yan etki |
| --- | --- | --- | --- |
| → requested | `catalog.manage` izinli toptancı kullanıcısı (`POST /catalog/brands`) | Yalnız `brand_request_create` (SECURITY DEFINER); onaylı ve aktif toptancı; ad tekliği (K1, 422 `name: [taken]`); kayan 24 saatte `catalog.brand_request_daily_limit` (429 `RATE_LIMITED`) | Audit `brand.requested` (işletme = toptancı); yalnız talep eden görür (V5) |
| → active (doğrudan) | Platform rolü `super_admin`, `content` (`POST /admin/catalog/brands`) | Ad tekliği | Audit `brand.created` |
| requested → active | Platform rolü `super_admin`, `content` (`PATCH /admin/catalog/brands/{id}`) | — | `decided_at`, `decided_by_user_id`; audit `brand.approved`; talebi gönderen (aktif üyeyse) + toptancı adminlerine `brand_request_approved` |
| requested → rejected | Aynı | — | `decided_at`, `decided_by_user_id`; audit `brand.rejected`; bildirim `brand_request_rejected`; ad serbest kalır; talep eden toptancının o markalı ürünlerinin markası boşalır (F3.3a tetikleyicisi, V5) |

`active` ve `rejected` son durumlardır; başka geçiş `409 INVALID_STATE_TRANSITION`. Marka silinmez (R38); `active` marka `is_active = false` ile pasifleşir (yeni üründe seçilemez), aktiflik başka durumda değişmez (409).

## 14. Ürün (`products.status`)

F3.3a (US-030 AC6; kart K1, K2). Kod: `ProductStateMachine` (`apps/api/src/modules/catalog/product.state-machine.ts`).

```mermaid
stateDiagram-v2
    [*] --> draft: toptancı ürünü açar
    draft --> active: yayınla
    draft --> archived: arşivle
    active --> archived: arşivle (yayından kaldır)
    archived --> draft: geri al
```

| Geçiş | Kim | Koşul (guard) | Yan etki |
| --- | --- | --- | --- |
| → draft | `catalog.manage` izinli toptancı kullanıcısı (`POST /products`) | Ad en az bir dilde, görünür kategori, seçilebilir marka (aktif veya kendi bekleyen talebi, V5), aktif birimler, ambalaj kuralları (K4) | — |
| draft → active | Aynı (`PATCH /products/{id}`, `status: active`) | Marka boş veya `active` (aksi 422 `brandId: [not_approved]`); fiyat gerekmez (V7) | `published_at`; audit `product.published`; ürün bağlı perakendecilere görünür (liste F3.12a) |
| draft → archived, active → archived | Aynı | — | Audit `product.archived`; perakendecide görünmez |
| archived → draft | Aynı | — | Audit `product.restored` |

Başka geçiş `409 INVALID_STATE_TRANSITION`. `active → draft` yoktur (gizlemek için arşiv). Arşivdeki ürün düzenlenmez, yalnız geri alınır (409). Yayındaki ürün düzenlenebilir; markası onay bekleyen markaya çevrilemez (422 `brandId: [not_approved]`). Ürün silinmez. Varyant durumu (`active` / `archived`) yalnız ürün düzenlemesiyle değişir: listede olmayan varyant arşivlenir, listede `id`'si olan arşivli varyant yeniden `active` olur (K3). Marka reddedilince ürünün markası boşalır (§13, V5).

## 15. Fiyat listesi (`price_lists.status`)

F3.6a (US-034; kart K2 = A, K3). Kod: `PriceListStateMachine` (`apps/api/src/modules/pricing/price-list.state-machine.ts`).

```mermaid
stateDiagram-v2
    [*] --> active: toptancı listeyi açar
    active --> archived: arşivle
    archived --> active: geri al
```

| Geçiş | Kim | Koşul (guard) | Yan etki |
| --- | --- | --- | --- |
| → active | `pricing.manage` izinli toptancı kullanıcısı (`POST /price-lists`) | Para birimi satıcınınki (aksi `422 CURRENCY_MISMATCH`) | İlk liste varsayılan olur; audit `price_list.created` |
| active → archived | Aynı (`PATCH /price-lists/{id}`, `status: archived`) | Varsayılan değil (aksi `409 PRICE_LIST_DEFAULT_PROTECTED`); aktif bir bağlantıya atanmamış (aksi `409 PRICE_LIST_IN_USE`) | Audit `price_list.archived`; listeye fiyat yazılamaz |
| archived → active | Aynı (`status: active`) | — | Audit `price_list.restored` |

Başka geçiş `409 INVALID_STATE_TRANSITION`. Arşivli liste varsayılan yapılamaz, fiyat yazılamaz (409) ve bağlantıya atanamaz (422). Liste silinmez.

