# ADR-0025: Yoldaki siparişin iptali için `OrderDeliveryCancelPort` (delivery → orders)

| Alan | Değer |
| --- | --- |
| Durum | Kabul edildi |
| Tarih | 2026-12-25 |
| Karar veren | Mimar (F5.2a plan incelemesi E1; kullanıcı kararı S2 = B) |
| İlgili | US-047 AC4 · F5.2a · [c4-component.md](../03-architecture/c4-component.md) §3 kural 3 ve 9 · [state-machines.md](../03-architecture/state-machines.md) §3–§4 · ADR-0024 |

## Bağlam

S2 = B ile toptancı `ready_to_ship` ve (teslim edilemedi kaydı varsa) `shipped` siparişi `POST /orders/{id}/cancel` ile iptal edebilir. İptal `orders` modülündedir; aynı işlemde teslimat da `cancelled` olmalıdır (state-machines §4 eşleşmesi; `orders_guard` bunu arar). Teslimat yazımı `delivery` modülündedir ve bağımlılık yönü `delivery → orders`'tır; `orders → delivery` çağrısı döngü olur (c4 §3 kural 3). Olay (outbox) yetmez: sipariş ve teslimat aynı işlemde değişmelidir.

## Karar

1. `orders` modülü `OrderDeliveryCancelPort` arayüzünü ve `ORDER_DELIVERY_CANCEL_PORT` belirtecini tanımlar (`orders/order-delivery-cancel.port.ts`): `cancelForOrderTx(tx, input)` teslimatı (varsa) `cancelled` yapar, deneme sayısını ve kargocunun kullanıcı kimliğini döner.
2. `delivery` modülü arayüzü uygular ve global `OrderDeliveryCancelPortModule` ile sağlar (`ConnectionCancelledHandler` / `BusinessLogoPort` kalıbı). `OrdersModule`, `DeliveryModule`'ü içe aktarmaz.
3. Kod bağımlılığı `delivery → orders` yönünde kalır. "Teslim edilemedi" kaydının varlığı `orders` tarafında iptal kararına girer; bu yalnız port yanıtıyla öğrenilir (okuma istisnası genişlemez).
4. Durum geçişi iki tarafta da kendi durum makinesiyle denetlenir; veritabanı bekçileri ikinci savunmadır.

## Alternatifler

| Seçenek | Artı | Eksi | Neden seçilmedi |
| --- | --- | --- | --- |
| Port (seçilen) | Tek işlem; yön korunur; teslimat kuralı `delivery`'de | Global modül; bir port daha | — |
| DB tetikleyicisi sipariş iptalinde teslimatı iptal eder | Kod yok | Durum değişikliği `*StateMachine` dışında (AGENTS kural 5) | Kural ihlali |
| İptali `delivery` uç noktasına taşımak | Port yok | Sözleşmede iptal `/orders/{id}/cancel`; iki iptal yolu | Sözleşme ve tutarlılık |

## Sonuçlar

- **Olumlu:** Takılı sipariş kalmaz (R69); stok `release` / `return` sipariş tarafında, teslimat iptali teslimat tarafında.
- **Olumsuz / bedel:** `OrdersModule`'ü kullanan uygulama (api) `OrderDeliveryCancelPortModule`'ü de kaydetmelidir; aksi DI hatası açılışta görünür.
- **Takip:** `cart/__tests__/delivery-proofs.int.test.ts` F5.2a-AC7 iptal yollarını sınar.
