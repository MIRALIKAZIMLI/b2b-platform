# ADR-0020: Cari: satıcı–alıcı çifti başına yalnızca eklenen kayıtlar

| Alan | Değer |
| --- | --- |
| Durum | Kabul edildi |
| Tarih | 2026-10-24 |
| Karar veren | Platform sahibi |
| İlgili | D1 · K5, K9 · US-050, US-051 · TM-17 |

## Bağlam

Borç teslimde oluşur, tahsilat elle girilir. Bağlantı iptal edilse de borç devam etmelidir. Kayıtların değiştirilmesi anlaşmazlıklarda kanıtı yok eder. Bir ödeme birden fazla siparişi kapatabilir.

## Karar

1. `ledger_entries` satıcı–alıcı çiftine ve para birimine bağlıdır, bağlantıya değil.
2. Kayıtlar yalnızca eklenir; düzeltme `reversal` veya `adjustment` kaydıyla yapılır.
3. Bakiye saklanmaz, sorguyla hesaplanır.
4. Siparişte "ödendi" durumu yoktur; vade ve yaşlandırma raporu FIFO varsayımıyla hesaplanır.

## Alternatifler

| Seçenek | Artı | Eksi | Neden seçilmedi |
| --- | --- | --- | --- |
| Çift başına eklenen kayıt (seçilen) | Kanıt korunur; iptalden etkilenmez | Sipariş bazında ödeme durumu yok | — |
| Sipariş başına ödeme durumu | Kullanıcı için tanıdık | Kısmi ve toplu ödemelerde dağıtım karmaşık | MVP kapsamı |
| Saklanan bakiye alanı | Hızlı okuma | Tutarsızlık riski | Doğruluk |

## Sonuçlar

- **Olumlu:** İptal ve yeniden bağlantıda cari kesintisiz.
- **Olumsuz / bedel:** Bakiye sorgusu hareket sayısıyla büyür; gerekirse aylık özet tablosu eklenir.
- **Takip:** Cari testleri; NFR-68 saklama süresi.

## Uyum notu (F5.6a, 2026-12-25)

- Uygulama `0058_ledger.sql`: `app_user`'a yalnız SELECT + INSERT; UPDATE/DELETE her zaman reddeden tetikleyici (ikinci savunma).
- Gerekçe kolonu `note` (açılış, düzeltme, ters kayıt için zorunlu); açılış bakiyesi çift + para birimi başına bir kez (S5 = A); bir kayıt en çok bir kez ters çevrilir (`reverses_entry_id` benzersiz).
- Çift şartı: kayıt için çiftin en az bir bağlantı kaydı olmalı (iptal edilmiş olabilir); bağlantıya FK yoktur (m.1).
- Elle düzeltme ayrı izinle (`ledger.adjust`, S6 = A). FIFO ayrıntısı state-machines §3 notunda.

## Uyum notu (F5.3a, 2026-12-25)

- `order_delivered` borcu siparişin **alıcı** bağlamında yazılır (perakendeci onayı ve otomatik onay aynı yol; `0059_delivery_confirmation.sql`). Alıcının INSERT politikası yalnız bu türe açıktır; bekçi tutarı `orders.total`'a, para birimini siparişe kilitler ve sipariş `delivered` olmalıdır. Kayıt yine yalnız eklenir (m.1–m.3 değişmez).
- Ertelenmiş kısıt: toplamı > 0 olan sipariş borçsuz `delivered` olamaz; toplamı 0 olan sipariş borçsuz kapanır (tutar > 0 kuralı).
