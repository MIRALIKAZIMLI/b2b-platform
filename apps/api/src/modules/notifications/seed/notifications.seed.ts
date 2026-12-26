// Bildirim şablonları başlangıç verisi (F1.11). `pnpm db:seed` çalıştırır; idempotendir.
// Altyapı test olayı (`test`) ve gerçek olayların şablonları (kendi adımlarında eklenir).
// migrator rolüyle, tek işlemde ve platform bağlamında yazar (G tablosu FORCE RLS; F1.3 kalıbı).
// ON CONFLICT DO NOTHING: adminin sonradan yaptığı düzenlemeler ezilmez.

/** pg `Client` / `PoolClient` uyar (modüller pg'yi içe aktarmaz; bağlantıyı cli.ts açar). */
export interface SeedClient {
  query(text: string, params?: unknown[]): Promise<{ rowCount: number | null }>;
}

type Lang = 'az' | 'ru' | 'tr';

export const NOTIFICATION_TEMPLATES: Readonly<
  Record<string, Readonly<Record<Lang, { readonly title: string; readonly body: string }>>>
> = {
  test: {
    az: { title: 'Test bildirişi', body: 'Bildiriş sistemi işləyir.' },
    ru: { title: 'Тестовое уведомление', body: 'Система уведомлений работает.' },
    tr: { title: 'Test bildirimi', body: 'Bildirim sistemi çalışıyor.' },
  },
  // F2.9 (US-012 AC2). Taslak çeviri (AI); kullanıcı onayı bekliyor.
  role_template_version: {
    az: {
      title: 'Rol şablonunun yeni versiyası',
      body: 'Platform rol şablonunu yenilədi (versiya {version}). Mövcud rollarınız dəyişməyib; istəsəniz Komanda bölməsində yeni versiyadan rol yarada bilərsiniz.',
    },
    ru: {
      title: 'Новая версия шаблона роли',
      body: 'Платформа обновила шаблон роли (версия {version}). Ваши роли не изменились; при желании создайте роль из новой версии в разделе «Команда».',
    },
    tr: {
      title: 'Rol şablonunun yeni sürümü',
      body: 'Platform bir rol şablonunu güncelledi (sürüm {version}). Mevcut rolleriniz değişmedi; isterseniz Ekip bölümünde yeni sürümden rol açabilirsiniz.',
    },
  },
  // F2.12a (US-021 AC1). Taslak çeviri (AI); kullanıcı onayı bekliyor.
  connection_request: {
    az: {
      title: 'Yeni əlaqə sorğusu',
      body: 'Bir topdançı sizə əlaqə sorğusu göndərdi. Sorğuya baxıb cavab verə bilərsiniz.',
    },
    ru: {
      title: 'Новый запрос на связь',
      body: 'Оптовик отправил вам запрос на связь. Откройте запрос, чтобы ответить.',
    },
    tr: {
      title: 'Yeni bağlantı isteği',
      body: 'Bir toptancı size bağlantı isteği gönderdi. İsteği açıp yanıtlayabilirsiniz.',
    },
  },
  // F2.13a (US-023 AC2–AC4, US-054). Taslak çeviri (AI); kullanıcı onayı bekliyor.
  connection_accepted: {
    az: {
      title: 'Əlaqə sorğusu qəbul edildi',
      body: 'Pərakəndəçi əlaqə sorğunuzu qəbul etdi. İndi müştəri kimi əlaqəniz aktivdir.',
    },
    ru: {
      title: 'Запрос на связь принят',
      body: 'Розничный покупатель принял ваш запрос на связь. Связь с клиентом активна.',
    },
    tr: {
      title: 'Bağlantı isteği kabul edildi',
      body: 'Perakendeci bağlantı isteğinizi kabul etti. Müşteri bağlantınız artık aktif.',
    },
  },
  connection_rejected: {
    az: {
      title: 'Əlaqə sorğusu rədd edildi',
      body: 'Pərakəndəçi əlaqə sorğunuzu rədd etdi.',
    },
    ru: {
      title: 'Запрос на связь отклонён',
      body: 'Розничный покупатель отклонил ваш запрос на связь.',
    },
    tr: {
      title: 'Bağlantı isteği reddedildi',
      body: 'Perakendeci bağlantı isteğinizi reddetti.',
    },
  },
  // F2.16 (US-026 AC1). Taslak çeviri (AI); kullanıcı onayı bekliyor.
  connection_request_expired: {
    az: {
      title: 'Əlaqə sorğusunun müddəti bitdi',
      body: 'Pərakəndəçi əlaqə sorğunuza vaxtında cavab vermədi. İstəsəniz yeni sorğu göndərə bilərsiniz.',
    },
    ru: {
      title: 'Срок запроса на связь истёк',
      body: 'Розничный покупатель не ответил на ваш запрос вовремя. При желании отправьте новый запрос.',
    },
    tr: {
      title: 'Bağlantı isteğinin süresi doldu',
      body: 'Perakendeci bağlantı isteğinizi süresi içinde yanıtlamadı. İsterseniz yeni istek gönderebilirsiniz.',
    },
  },
  // F2.18 (US-016 AC2, D2 = A): perakendecinin hesabı platformca kapatıldı; toptancı adminlerine.
  // Taslak çeviri (AI); kullanıcı onayı bekliyor.
  connection_closed_by_platform: {
    az: {
      title: 'Əlaqə sona çatdı',
      body: 'Pərakəndəçinin hesabı bağlandığı üçün əlaqə sona çatdı. Ətraflı məlumat tətbiqdədir.',
    },
    ru: {
      title: 'Связь завершена',
      body: 'Связь завершена, так как аккаунт розничного покупателя закрыт. Подробности в приложении.',
    },
    tr: {
      title: 'Bağlantı sona erdi',
      body: 'Perakendecinin hesabı kapatıldığı için bağlantı sona erdi. Ayrıntılar uygulamada.',
    },
  },
  // F2.17 (US-027 AC1–AC2): bağlantısız hesap. Taslak çeviri (AI); kullanıcı onayı bekliyor.
  dormant_profile_reminder: {
    az: {
      title: 'Profilinizi tamamlayın',
      body: 'Hələ heç bir topdançı ilə əlaqəniz yoxdur. Profilinizi tamamlayın ki, bölgənizdəki topdançılar sizi tapsın.',
    },
    ru: {
      title: 'Заполните профиль',
      body: 'У вас пока нет связи ни с одним оптовиком. Заполните профиль, чтобы оптовики вашего региона могли вас найти.',
    },
    tr: {
      title: 'Profilinizi tamamlayın',
      body: 'Henüz hiçbir toptancıyla bağlantınız yok. Bölgenizdeki toptancılar sizi bulabilsin diye profilinizi tamamlayın.',
    },
  },
  new_buyer_in_region: {
    az: {
      title: 'Bölgənizdə yeni pərakəndəçi',
      body: 'Xidmət bölgənizdə hələ heç bir topdançı ilə əlaqəsi olmayan pərakəndəçi var. Kataloqda baxıb əlaqə sorğusu göndərə bilərsiniz.',
    },
    ru: {
      title: 'Новый розничный покупатель в вашем регионе',
      body: 'В вашем регионе обслуживания есть розничный покупатель без связей с оптовиками. Посмотрите каталог и отправьте запрос на связь.',
    },
    tr: {
      title: 'Bölgenizde yeni perakendeci',
      body: 'Hizmet bölgenizde henüz hiçbir toptancıyla bağlantısı olmayan bir perakendeci var. Dizine bakıp bağlantı isteği gönderebilirsiniz.',
    },
  },
  dormant_warning: {
    az: {
      title: 'Hesabınız passivləşəcək',
      body: 'Hesabınız {days} gün sonra passivləşəcək. Bunun qarşısını almaq üçün tətbiqə daxil olun.',
    },
    ru: {
      title: 'Аккаунт станет неактивным',
      body: 'Ваш аккаунт станет неактивным через {days} дн. Чтобы этого не произошло, войдите в приложение.',
    },
    tr: {
      title: 'Hesabınız pasifleşecek',
      body: 'Hesabınız {days} gün sonra pasifleşecek. Bunu önlemek için uygulamaya giriş yapın.',
    },
  },
  // F2.18 (US-015 AC2): VÖEN reddi. Metin gerekçe koduna göre `voen_rejected.<reason>`; kodsuz
  // eski kayıt veya bilinmeyen kodda genel metin. Taslak çeviri (AI); kullanıcı onayı bekliyor.
  voen_rejected: {
    az: {
      title: 'VÖEN təsdiqlənmədi',
      body: 'Daxil etdiyiniz VÖEN yoxlamadan keçmədi və profildən silindi. Profil bölməsində düzgün VÖEN daxil edin.',
    },
    ru: {
      title: 'ИНН (VÖEN) не подтверждён',
      body: 'Указанный VÖEN не прошёл проверку и удалён из профиля. Укажите правильный VÖEN в разделе «Профиль».',
    },
    tr: {
      title: 'VÖEN doğrulanmadı',
      body: 'Girdiğiniz VÖEN doğrulamadan geçmedi ve profilden silindi. Profil bölümünde doğru VÖEN girin.',
    },
  },
  'voen_rejected.voen_not_found': {
    az: {
      title: 'VÖEN təsdiqlənmədi',
      body: 'Daxil etdiyiniz VÖEN vergi sistemində tapılmadı və profildən silindi. Profil bölməsində düzgün VÖEN daxil edin.',
    },
    ru: {
      title: 'ИНН (VÖEN) не подтверждён',
      body: 'Указанный VÖEN не найден в налоговой системе и удалён из профиля. Укажите правильный VÖEN в разделе «Профиль».',
    },
    tr: {
      title: 'VÖEN doğrulanmadı',
      body: 'Girdiğiniz VÖEN vergi sisteminde bulunamadı ve profilden silindi. Profil bölümünde doğru VÖEN girin.',
    },
  },
  'voen_rejected.name_mismatch': {
    az: {
      title: 'VÖEN təsdiqlənmədi',
      body: 'VÖEN-ə aid ad profildəki adla uyğun gəlmir; VÖEN profildən silindi. Adı və VÖEN-i yoxlayıb yenidən daxil edin.',
    },
    ru: {
      title: 'ИНН (VÖEN) не подтверждён',
      body: 'Название по VÖEN не совпадает с названием в профиле; VÖEN удалён из профиля. Проверьте название и VÖEN и укажите их снова.',
    },
    tr: {
      title: 'VÖEN doğrulanmadı',
      body: "VÖEN'e kayıtlı ad profildeki ünvanla uyuşmuyor; VÖEN profilden silindi. Ünvanı ve VÖEN'i kontrol edip yeniden girin.",
    },
  },
  'voen_rejected.voen_inactive': {
    az: {
      title: 'VÖEN təsdiqlənmədi',
      body: 'Daxil etdiyiniz VÖEN aktiv deyil və profildən silindi. Aktiv VÖEN-i profil bölməsində daxil edin.',
    },
    ru: {
      title: 'ИНН (VÖEN) не подтверждён',
      body: 'Указанный VÖEN неактивен и удалён из профиля. Укажите действующий VÖEN в разделе «Профиль».',
    },
    tr: {
      title: 'VÖEN doğrulanmadı',
      body: 'Girdiğiniz VÖEN aktif değil ve profilden silindi. Profil bölümünde aktif VÖEN girin.',
    },
  },
  'voen_rejected.other': {
    az: {
      title: 'VÖEN təsdiqlənmədi',
      body: 'Daxil etdiyiniz VÖEN yoxlamadan keçmədi və profildən silindi. Profil bölməsində düzgün VÖEN daxil edin.',
    },
    ru: {
      title: 'ИНН (VÖEN) не подтверждён',
      body: 'Указанный VÖEN не прошёл проверку и удалён из профиля. Укажите правильный VÖEN в разделе «Профиль».',
    },
    tr: {
      title: 'VÖEN doğrulanmadı',
      body: 'Girdiğiniz VÖEN doğrulamadan geçmedi ve profilden silindi. Profil bölümünde doğru VÖEN girin.',
    },
  },
  // F2.15a: iptal eden işletmenin adı ve gerekçesi yok (engel de aynı metin; Mimar notu 3).
  connection_cancelled: {
    az: {
      title: 'Əlaqə ləğv edildi',
      body: 'Qarşı tərəf sizinlə əlaqəni ləğv etdi. Ətraflı məlumat tətbiqdədir.',
    },
    ru: {
      title: 'Связь отменена',
      body: 'Другая сторона отменила связь с вами. Подробности в приложении.',
    },
    tr: {
      title: 'Bağlantı iptal edildi',
      body: 'Karşı taraf sizinle bağlantıyı iptal etti. Ayrıntılar uygulamada.',
    },
  },
  // F3.2a (US-029 AC2, K5): marka talebi kararı; marka adı bildirime girmez (serbest metin).
  // Taslak çeviri (AI); kullanıcı onayı bekliyor.
  brand_request_approved: {
    az: {
      title: 'Brend sorğusu təsdiqləndi',
      body: 'Göndərdiyiniz brend sorğusu təsdiqləndi. Brendi artıq məhsullarda seçə bilərsiniz.',
    },
    ru: {
      title: 'Запрос бренда одобрен',
      body: 'Ваш запрос на добавление бренда одобрен. Теперь бренд можно выбрать в товарах.',
    },
    tr: {
      title: 'Marka talebi onaylandı',
      body: 'Gönderdiğiniz marka talebi onaylandı. Markayı artık ürünlerde seçebilirsiniz.',
    },
  },
  brand_request_rejected: {
    az: {
      title: 'Brend sorğusu rədd edildi',
      body: 'Göndərdiyiniz brend sorğusu rədd edildi. Ətraflı məlumat tətbiqdədir.',
    },
    ru: {
      title: 'Запрос бренда отклонён',
      body: 'Ваш запрос на добавление бренда отклонён. Подробности в приложении.',
    },
    tr: {
      title: 'Marka talebi reddedildi',
      body: 'Gönderdiğiniz marka talebi reddedildi. Ayrıntılar uygulamada.',
    },
  },
  // F4.3a (US-054 "Yeni sipariş"). Taslak çeviri (AI); kullanıcı onayı bekliyor.
  order_submitted: {
    az: {
      title: 'Yeni sifariş',
      body: 'Müştəridən yeni sifariş gəldi. Sifarişə baxıb təsdiq edə bilərsiniz.',
    },
    ru: {
      title: 'Новый заказ',
      body: 'Поступил новый заказ от клиента. Откройте заказ, чтобы подтвердить его.',
    },
    tr: {
      title: 'Yeni sipariş',
      body: 'Müşteriden yeni sipariş geldi. Siparişi açıp onaylayabilirsiniz.',
    },
  },
  // F4.2a (US-041 AC1, AC3; US-054). Taslak çeviri (AI); kullanıcı onayı bekliyor.
  cart_approval_requested: {
    az: {
      title: 'Səbət təsdiq gözləyir',
      body: 'Filialın səbəti təsdiqə göndərildi. Səbətə baxıb təsdiqləyə və ya geri qaytara bilərsiniz.',
    },
    ru: {
      title: 'Корзина ждёт подтверждения',
      body: 'Корзина филиала отправлена на подтверждение. Откройте её, чтобы подтвердить или вернуть.',
    },
    tr: {
      title: 'Sepet onay bekliyor',
      body: 'Şubenin sepeti onaya gönderildi. Sepeti açıp onaylayabilir veya geri gönderebilirsiniz.',
    },
  },
  cart_returned: {
    az: {
      title: 'Səbət geri qaytarıldı',
      body: 'Təsdiqə göndərdiyiniz səbət qeydlə geri qaytarıldı. Qeydi səbətdə görə bilərsiniz.',
    },
    ru: {
      title: 'Корзина возвращена',
      body: 'Корзина, отправленная вами на подтверждение, возвращена с комментарием. Он виден в корзине.',
    },
    tr: {
      title: 'Sepet geri gönderildi',
      body: 'Onaya gönderdiğiniz sepet notla geri gönderildi. Notu sepette görebilirsiniz.',
    },
  },
  // F4.4a (US-043, US-054). Taslak çeviri (AI); kullanıcı onayı bekliyor.
  order_approved: {
    az: {
      title: 'Sifariş təsdiqləndi',
      body: 'Topdançı sifarişinizi təsdiqlədi. Sifarişə baxa bilərsiniz.',
    },
    ru: {
      title: 'Заказ подтверждён',
      body: 'Поставщик подтвердил ваш заказ. Вы можете открыть заказ.',
    },
    tr: {
      title: 'Sipariş onaylandı',
      body: 'Toptancı siparişinizi onayladı. Siparişi açabilirsiniz.',
    },
  },
  order_approved_with_changes: {
    az: {
      title: 'Sifariş dəyişikliklə təsdiqləndi',
      body: 'Topdançı sifarişinizi bəzi sətirlərdə miqdarı azaldaraq təsdiqlədi. Dəyişiklikləri sifarişdə görə bilərsiniz.',
    },
    ru: {
      title: 'Заказ подтверждён с изменениями',
      body: 'Поставщик подтвердил заказ, уменьшив количество в некоторых строках. Изменения видны в заказе.',
    },
    tr: {
      title: 'Sipariş değişiklikle onaylandı',
      body: 'Toptancı siparişinizi bazı satırlarda miktarı azaltarak onayladı. Değişiklikleri siparişte görebilirsiniz.',
    },
  },
  order_rejected: {
    az: {
      title: 'Sifariş rədd edildi',
      body: 'Topdançı sifarişinizi rədd etdi. Səbəbi sifarişdə görə bilərsiniz.',
    },
    ru: {
      title: 'Заказ отклонён',
      body: 'Поставщик отклонил ваш заказ. Причина указана в заказе.',
    },
    tr: {
      title: 'Sipariş reddedildi',
      body: 'Toptancı siparişinizi reddetti. Nedenini siparişte görebilirsiniz.',
    },
  },
  // F4.5 (K1 = A). Taslak çeviri (AI); kullanıcı onayı bekliyor.
  order_cancelled_by_buyer: {
    az: {
      title: 'Sifariş ləğv edildi',
      body: 'Pərakəndəçi təsdiq gözləyən sifarişini ləğv etdi. Səbəbi sifarişdə görə bilərsiniz.',
    },
    ru: {
      title: 'Заказ отменён',
      body: 'Покупатель отменил заказ, ожидавший подтверждения. Причина указана в заказе.',
    },
    tr: {
      title: 'Sipariş iptal edildi',
      body: 'Perakendeci onay bekleyen siparişini iptal etti. Nedenini siparişte görebilirsiniz.',
    },
  },
  order_cancelled_by_seller: {
    az: {
      title: 'Sifariş ləğv edildi',
      body: 'Topdançı təsdiqlənmiş sifarişinizi ləğv etdi. Səbəbi sifarişdə görə bilərsiniz.',
    },
    ru: {
      title: 'Заказ отменён',
      body: 'Поставщик отменил ваш подтверждённый заказ. Причина указана в заказе.',
    },
    tr: {
      title: 'Sipariş iptal edildi',
      body: 'Toptancı onaylanmış siparişinizi iptal etti. Nedenini siparişte görebilirsiniz.',
    },
  },
  delivery_assigned: {
    az: {
      title: 'Yeni çatdırılma',
      body: 'Sizə yeni sifariş çatdırılması təyin edildi. Ünvanı «Bu gün» siyahısında görə bilərsiniz.',
    },
    ru: {
      title: 'Новая доставка',
      body: 'Вам назначена новая доставка заказа. Адрес — в списке «Сегодня».',
    },
    tr: {
      title: 'Yeni teslimat',
      body: 'Size yeni bir sipariş teslimatı atandı. Adresi "Bugün" listesinde görebilirsiniz.',
    },
  },
  order_shipped: {
    az: {
      title: 'Sifariş yola çıxdı',
      body: 'Sifarişiniz yola çıxdı. Təhvil aldıqda çatdırılmanı tətbiqdə təsdiqləyin.',
    },
    ru: {
      title: 'Заказ в пути',
      body: 'Ваш заказ в пути. После получения подтвердите доставку в приложении.',
    },
    tr: {
      title: 'Sipariş yola çıktı',
      body: 'Siparişiniz yola çıktı. Teslim aldığınızda teslimatı uygulamada onaylayın.',
    },
  },
  order_delivered_pending: {
    az: {
      title: 'Çatdırılmanı təsdiqləyin',
      body: 'Kuryer sifarişi təhvil verdiyini bildirdi. {hours} saat ərzində cavab verməsəniz, təhvil təsdiqlənmiş sayılacaq.',
    },
    ru: {
      title: 'Подтвердите доставку',
      body: 'Курьер отметил заказ как доставленный. Если вы не ответите в течение {hours} ч, доставка будет считаться подтверждённой.',
    },
    tr: {
      title: 'Teslimatı onaylayın',
      body: 'Kargocu siparişi teslim ettiğini bildirdi. {hours} saat içinde yanıt vermezseniz teslim onaylanmış sayılır.',
    },
  },
  delivery_failed: {
    az: {
      title: 'Təhvil verilə bilmədi',
      body: 'Kuryer sifarişi təhvil verə bilmədi. Səbəbi çatdırılma siyahısındadır.',
    },
    ru: {
      title: 'Не удалось доставить',
      body: 'Курьер не смог доставить заказ. Причина указана в списке доставок.',
    },
    tr: {
      title: 'Teslim edilemedi',
      body: 'Kargocu siparişi teslim edemedi. Nedeni teslimat listesinde.',
    },
  },
  delivery_unassigned: {
    az: {
      title: 'Çatdırılma başqasına verildi',
      body: 'Sizə təyin edilmiş çatdırılma başqa kuryerə verildi.',
    },
    ru: {
      title: 'Доставка передана другому',
      body: 'Назначенная вам доставка передана другому курьеру.',
    },
    tr: {
      title: 'Teslimat başkasına verildi',
      body: 'Size atanan teslimat başka bir kargocuya verildi.',
    },
  },
  delivery_cancelled: {
    az: {
      title: 'Çatdırılma ləğv edildi',
      body: 'Topdançı bu çatdırılmanın sifarişini ləğv etdi. Malı anbara qaytarın.',
    },
    ru: {
      title: 'Доставка отменена',
      body: 'Поставщик отменил заказ этой доставки. Верните товар на склад.',
    },
    tr: {
      title: 'Teslimat iptal edildi',
      body: 'Toptancı bu teslimatın siparişini iptal etti. Malı depoya geri getirin.',
    },
  },
  // F5.6a (K2 = A): açılış bakiyesi ya da düzeltme. Gerekçe bildirimde yok; cari ekranında.
  order_delivered: {
    az: {
      title: 'Təhvil təsdiqləndi',
      body: 'Sifarişin təhvili təsdiqləndi, məbləğ cari hesaba borc kimi yazıldı.',
    },
    ru: {
      title: 'Доставка подтверждена',
      body: 'Доставка заказа подтверждена, сумма записана в долг во взаиморасчётах.',
    },
    tr: {
      title: 'Teslim onaylandı',
      body: 'Siparişin teslimi onaylandı, tutar cari hesaba borç olarak yazıldı.',
    },
  },
  order_disputed: {
    az: {
      title: 'Təhvilə etiraz edildi',
      body: 'Pərakəndəçi sifarişin təhvilinə etiraz etdi. Təfərrüatlar sifarişdədir.',
    },
    ru: {
      title: 'Доставка оспорена',
      body: 'Покупатель оспорил доставку заказа. Подробности — в заказе.',
    },
    tr: {
      title: 'Teslime itiraz edildi',
      body: 'Perakendeci siparişin teslimine itiraz etti. Ayrıntılar siparişte.',
    },
  },
  // F5.4: itiraz sonucu perakendeciye; toptancının notu bildirimde yok (sipariş detayında).
  order_dispute_resolved: {
    az: {
      title: 'Etiraz cavablandırıldı',
      body: 'Topdançı təhvilə etirazınızı cavablandırdı. Nəticə və qeyd sifarişdədir.',
    },
    ru: {
      title: 'Ответ на возражение',
      body: 'Поставщик рассмотрел ваше возражение по доставке. Решение и комментарий — в заказе.',
    },
    tr: {
      title: 'İtiraz yanıtlandı',
      body: 'Toptancı teslim itirazınızı yanıtladı. Sonuç ve not siparişte.',
    },
  },
  order_confirm_reminder: {
    az: {
      title: 'Çatdırılmanı təsdiqləməyi unutmayın',
      body: 'Sifariş hələ təsdiqlənməyib. {hours} saat ərzində cavab verməsəniz, təhvil təsdiqlənmiş sayılacaq.',
    },
    ru: {
      title: 'Не забудьте подтвердить доставку',
      body: 'Заказ ещё не подтверждён. Если вы не ответите в течение {hours} ч, доставка будет считаться подтверждённой.',
    },
    tr: {
      title: 'Teslimatı onaylamayı unutmayın',
      body: 'Sipariş henüz onaylanmadı. {hours} saat içinde yanıt vermezseniz teslim onaylanmış sayılır.',
    },
  },
  ledger_entry_posted: {
    az: {
      title: 'Cari hesabda yeni qeyd',
      body: 'Topdançı cari hesabınıza {amount} {currency} məbləğində qeyd (açılış qalığı və ya düzəliş) əlavə etdi. Səbəbi cari hesab ekranındadır.',
    },
    ru: {
      title: 'Новая запись во взаиморасчётах',
      body: 'Поставщик добавил запись на {amount} {currency} (начальный остаток или корректировка). Причина указана на экране взаиморасчётов.',
    },
    tr: {
      title: 'Cari hesapta yeni kayıt',
      body: 'Toptancı cari hesabınıza {amount} {currency} tutarında bir kayıt (açılış bakiyesi ya da düzeltme) ekledi. Gerekçesi cari ekranında.',
    },
  },
  payment_posted: {
    az: {
      title: 'Ödənişiniz qeydə alındı',
      body: 'Topdançı {amount} {currency} məbləğində ödənişinizi cari hesabınıza yazdı.',
    },
    ru: {
      title: 'Ваш платёж зарегистрирован',
      body: 'Поставщик зачёл ваш платёж на {amount} {currency} во взаиморасчёты.',
    },
    tr: {
      title: 'Ödemeniz kaydedildi',
      body: 'Toptancı {amount} {currency} tutarındaki ödemenizi cari hesabınıza yazdı.',
    },
  },
  payment_pending_review: {
    az: {
      title: 'Təsdiq gözləyən ödəniş',
      body: 'Satış nümayəndəsi müştəridən ödəniş qeyd etdi. Cari hesaba yazılması üçün təsdiq edin və ya rədd edin.',
    },
    ru: {
      title: 'Платёж ожидает подтверждения',
      body: 'Торговый представитель зарегистрировал платёж клиента. Подтвердите или отклоните его, чтобы он попал во взаиморасчёты.',
    },
    tr: {
      title: 'Onay bekleyen tahsilat',
      body: 'Satış temsilcisi bir müşteriden tahsilat girdi. Cariye yazılması için onaylayın ya da reddedin.',
    },
  },
  payment_rejected: {
    az: {
      title: 'Ödəniş rədd edildi',
      body: 'Daxil etdiyiniz ödəniş mühasibat tərəfindən rədd edildi. Ətraflı məlumat tahsilat siyahısındadır.',
    },
    ru: {
      title: 'Платёж отклонён',
      body: 'Бухгалтерия отклонила введённый вами платёж. Подробности в списке платежей.',
    },
    tr: {
      title: 'Tahsilat reddedildi',
      body: 'Girdiğiniz tahsilat muhasebe tarafından reddedildi. Ayrıntı tahsilat listesinde.',
    },
  },
};

export interface NotificationsSeedResult {
  readonly inserted: number;
}

export async function seedNotifications(client: SeedClient): Promise<NotificationsSeedResult> {
  await client.query('begin');
  try {
    await client.query("select set_config('app.is_platform', 'true', true)");
    const types: string[] = [];
    const langs: string[] = [];
    const titles: string[] = [];
    const bodies: string[] = [];
    for (const [type, byLang] of Object.entries(NOTIFICATION_TEMPLATES)) {
      for (const [lang, text] of Object.entries(byLang)) {
        types.push(type);
        langs.push(lang);
        titles.push(text.title);
        bodies.push(text.body);
      }
    }
    const result = await client.query(
      `insert into notification_templates (type, lang, title, body)
       select * from unnest($1::text[], $2::text[], $3::text[], $4::text[])
       on conflict do nothing`,
      [types, langs, titles, bodies],
    );
    await client.query('commit');
    return { inserted: result.rowCount ?? 0 };
  } catch (error) {
    await client.query('rollback');
    throw error;
  }
}
