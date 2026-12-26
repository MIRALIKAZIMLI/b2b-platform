// Web arayüzü başlangıç çevirileri (`ui_translations`, F1.13a: giriş ekranı ve dil seçici;
// F1.13b: kabuk, işletme seçici, menü; F1.14b: mobil güncelleme, bağlantı yok, platform bilgisi;
// F2.1b: admin toptancı ekranları, aktivasyon sayfası; F2.3b: perakendeci kaydı, veri paylaşım metni;
// F2.6: toptancı ayarları — satıcı profili, depolar, hizmet bölgeleri; F2.7b: ekip ekranı, ekip
// daveti kabulü; F2.11b: perakendeci dizini; F2.12b: bağlantı isteği gönderme; F2.13b: gelen istekler ve engel;
// F2.14b: toptancı müşterileri ve bağlantı koşulları; F2.15b: bağlantı iptali, toptancılarım;
// F2.5b: şubeler ve onay kuralı; F3.1: birim kataloğu; F3.2b: kategori, marka, faaliyet alanı;
// F3.3b: toptancı ürün listesi ve formu; F3.6b: fiyat ekranları; F3.5b: Excel içe aktarma sihirbazı;
// F3.11c: Excel stok sayımı; F3.11d: mobil depo ekranı; F3.12b: perakendeci ürün ekranı; F4.1b:
// şube sepeti; F4.6b: sipariş listesi ve detay; F5.4: itiraz çözümü `orders.resolve.*`; F5.6b: cari `ledger.*`).
// Taslak AI tarafından yazıldı; platform sahibi PR'da gözden geçirir (az/ru/tr onayı bekliyor).
// Yer tutucular next-intl (ICU) biçiminde: {phone}.
import type { ErrorMessageText } from './error-messages';

export const UI_MESSAGES: Readonly<Record<string, ErrorMessageText>> = {
  'auth.login.title': { az: 'Daxil ol', ru: 'Вход', tr: 'Giriş yap' },
  'auth.login.phone_label': { az: 'Telefon nömrəsi', ru: 'Номер телефона', tr: 'Telefon numarası' },
  'auth.login.send_code': { az: 'Kod göndər', ru: 'Получить код', tr: 'Kod gönder' },
  'auth.login.code_sent': {
    az: '{phone} nömrəsinə SMS kod göndərildi.',
    ru: 'SMS-код отправлен на номер {phone}.',
    tr: '{phone} numarasına SMS kodu gönderildi.',
  },
  'auth.login.code_label': { az: 'SMS kod', ru: 'Код из SMS', tr: 'SMS kodu' },
  'auth.login.verify': { az: 'Təsdiqlə', ru: 'Подтвердить', tr: 'Doğrula' },
  'auth.login.change_phone': {
    az: 'Nömrəni dəyiş',
    ru: 'Изменить номер',
    tr: 'Numarayı değiştir',
  },
  'auth.login.totp_label': {
    az: 'Autentifikator kodu və ya bərpa kodu',
    ru: 'Код аутентификатора или код восстановления',
    tr: 'Doğrulayıcı kodu veya kurtarma kodu',
  },
  'auth.login.totp_setup_hint': {
    az: 'Bu açarı autentifikator tətbiqinə əlavə edin, sonra tətbiqdəki kodu daxil edin.',
    ru: 'Добавьте этот ключ в приложение-аутентификатор и введите код из приложения.',
    tr: 'Bu anahtarı doğrulayıcı uygulamasına ekleyin, sonra uygulamadaki kodu girin.',
  },
  'auth.login.recovery_codes_title': {
    az: 'Bərpa kodları (yalnız bir dəfə göstərilir, təhlükəsiz yerdə saxlayın)',
    ru: 'Коды восстановления (показываются один раз, сохраните их в надёжном месте)',
    tr: 'Kurtarma kodları (yalnızca bir kez gösterilir, güvenli bir yerde saklayın)',
  },
  'auth.login.continue': { az: 'Davam et', ru: 'Продолжить', tr: 'Devam et' },
  'common.loading': { az: 'Yüklənir…', ru: 'Загрузка…', tr: 'Yükleniyor…' },
  'common.language': { az: 'Dil', ru: 'Язык', tr: 'Dil' },
  'common.logout': { az: 'Çıxış', ru: 'Выйти', tr: 'Çıkış' },
  'shell.business_label': { az: 'Biznes', ru: 'Компания', tr: 'İşletme' },
  'shell.menu_label': { az: 'Menyu', ru: 'Меню', tr: 'Menü' },
  'shell.no_business': {
    az: 'Hesabınız hələ heç bir biznesə bağlı deyil.',
    ru: 'Ваш аккаунт пока не привязан ни к одной компании.',
    tr: 'Hesabınız henüz bir işletmeye bağlı değil.',
  },
  'shell.platform_on_web': {
    az: 'Platform paneli yalnız veb versiyada açılır.',
    ru: 'Панель платформы доступна только в веб-версии.',
    tr: 'Platform paneli yalnızca web sürümünde açılır.',
  },
  'shell.update.required_title': {
    az: 'Zəhmət olmasa, tətbiqi yeniləyin',
    ru: 'Пожалуйста, обновите приложение',
    tr: 'Lütfen uygulamayı güncelleyin',
  },
  'shell.update.required_body': {
    az: 'Bu versiya artıq dəstəklənmir. Davam etmək üçün yeni versiyanı yükləyin.',
    ru: 'Эта версия больше не поддерживается. Установите новую версию, чтобы продолжить.',
    tr: 'Bu sürüm artık desteklenmiyor. Devam etmek için yeni sürümü yükleyin.',
  },
  'shell.update.recommended_body': {
    az: 'Tətbiqin yeni versiyası var.',
    ru: 'Доступна новая версия приложения.',
    tr: 'Uygulamanın yeni bir sürümü var.',
  },
  'shell.update.open_store': { az: 'Yenilə', ru: 'Обновить', tr: 'Güncelle' },
  'shell.update.dismiss': { az: 'Sonra', ru: 'Позже', tr: 'Sonra' },
  'shell.offline.title': {
    az: 'Serverə qoşulmaq mümkün olmadı',
    ru: 'Не удалось подключиться к серверу',
    tr: 'Sunucuya bağlanılamadı',
  },
  'shell.offline.body': {
    az: 'İnternet bağlantısını yoxlayın və yenidən cəhd edin.',
    ru: 'Проверьте подключение к интернету и попробуйте снова.',
    tr: 'İnternet bağlantınızı kontrol edip yeniden deneyin.',
  },
  'shell.offline.retry': { az: 'Yenidən cəhd et', ru: 'Повторить', tr: 'Yeniden dene' },
  'shell.dashboard_soon': {
    az: 'İdarə paneli kartları tezliklə əlavə olunacaq.',
    ru: 'Карточки панели скоро появятся.',
    tr: 'Panel kartları yakında eklenecek.',
  },
  'shell.menu.dashboard': { az: 'İdarə paneli', ru: 'Панель', tr: 'Panel' },
  'shell.menu.directory': { az: 'Pərakəndəçi tap', ru: 'Найти розницу', tr: 'Perakendeci bul' },
  'shell.menu.customers': { az: 'Müştərilərim', ru: 'Мои клиенты', tr: 'Müşterilerim' },
  'shell.menu.requests': { az: 'Sorğular', ru: 'Запросы', tr: 'İstekler' },
  'shell.menu.incoming_requests': {
    az: 'Gələn sorğular',
    ru: 'Входящие запросы',
    tr: 'Gelen istekler',
  },
  'shell.menu.products': { az: 'Məhsullar', ru: 'Товары', tr: 'Ürünler' },
  'shell.menu.prices': { az: 'Qiymətlər', ru: 'Цены', tr: 'Fiyatlar' },
  'shell.menu.stock': { az: 'Anbar qalığı', ru: 'Остатки', tr: 'Stok' },
  'shell.menu.cart': { az: 'Səbət', ru: 'Корзина', tr: 'Sepet' },
  'shell.menu.approvals': { az: 'Təsdiqlər', ru: 'Согласования', tr: 'Onaylar' },
  'shell.menu.orders': { az: 'Sifarişlər', ru: 'Заказы', tr: 'Siparişler' },
  'shell.menu.delivery': { az: 'Çatdırılma', ru: 'Доставка', tr: 'Teslimat' },
  'shell.menu.my_deliveries': { az: 'Bu gün', ru: 'Сегодня', tr: 'Bugün' },
  'shell.menu.suppliers': { az: 'Topdançılarım', ru: 'Мои поставщики', tr: 'Toptancılarım' },
  'shell.menu.ledger': { az: 'Cari hesab', ru: 'Взаиморасчёты', tr: 'Cari' },
  'shell.menu.reports': { az: 'Hesabatlar', ru: 'Отчёты', tr: 'Raporlar' },
  'shell.menu.team': { az: 'Komanda', ru: 'Команда', tr: 'Ekip' },
  'shell.menu.audit': { az: 'Audit jurnalı', ru: 'Журнал аудита', tr: 'Denetim kaydı' },
  'shell.menu.settings': { az: 'Parametrlər', ru: 'Настройки', tr: 'Ayarlar' },
  'shell.menu.sellers': { az: 'Topdançılar', ru: 'Оптовики', tr: 'Toptancılar' },
  'shell.menu.profile': {
    az: 'Profil və məxfilik',
    ru: 'Профиль и приватность',
    tr: 'Profil ve gizlilik',
  },
  'adminSellers.title': { az: 'Topdançılar', ru: 'Оптовики', tr: 'Toptancılar' },
  'adminSellers.new': { az: 'Yeni topdançı', ru: 'Новый оптовик', tr: 'Yeni toptancı' },
  'adminSellers.empty': {
    az: 'Hələ topdançı yoxdur.',
    ru: 'Оптовиков пока нет.',
    tr: 'Henüz toptancı yok.',
  },
  'adminSellers.load_more': { az: 'Daha çox göstər', ru: 'Показать ещё', tr: 'Daha fazla göster' },
  'adminSellers.column.legal_name': { az: 'Hüquqi ad', ru: 'Наименование', tr: 'Unvan' },
  'adminSellers.column.voen': { az: 'VÖEN', ru: 'VÖEN', tr: 'VÖEN' },
  'adminSellers.column.status': { az: 'Status', ru: 'Статус', tr: 'Durum' },
  'adminSellers.column.activation': { az: 'Aktivləşmə', ru: 'Активация', tr: 'Aktivasyon' },
  'adminSellers.column.actions': { az: 'Əməliyyat', ru: 'Действия', tr: 'İşlem' },
  'adminSellers.status.active': { az: 'Aktiv', ru: 'Активен', tr: 'Aktif' },
  'adminSellers.status.suspended': { az: 'Dayandırılıb', ru: 'Приостановлен', tr: 'Askıda' },
  'adminSellers.status.dormant': { az: 'Passiv', ru: 'Неактивен', tr: 'Pasif' },
  'adminSellers.status.archived': { az: 'Arxivdə', ru: 'В архиве', tr: 'Arşivde' },
  'adminSellers.activation.pending': { az: 'Gözləyir', ru: 'Ожидает', tr: 'Bekliyor' },
  'adminSellers.activation.accepted': { az: 'Aktivləşib', ru: 'Активирован', tr: 'Aktifleşti' },
  'adminSellers.activation.expired': { az: 'Vaxtı keçib', ru: 'Срок истёк', tr: 'Süresi doldu' },
  'adminSellers.resend': { az: 'Yenidən göndər', ru: 'Отправить повторно', tr: 'Yeniden gönder' },
  'adminSellers.resend_done': {
    az: 'Yeni aktivləşmə linki göndərildi.',
    ru: 'Новая ссылка активации отправлена.',
    tr: 'Yeni aktivasyon bağlantısı gönderildi.',
  },
  'adminSellers.sms_not_sent': {
    az: 'Aktivləşmə SMS-i göndərilmədi. «Yenidən göndər» ilə təkrar cəhd edin.',
    ru: 'SMS активации не отправлено. Повторите через «Отправить повторно».',
    tr: "Aktivasyon SMS'i gönderilemedi. «Yeniden gönder» ile tekrar deneyin.",
  },
  'adminSellers.form.title': { az: 'Yeni topdançı', ru: 'Новый оптовик', tr: 'Yeni toptancı' },
  'adminSellers.form.legal_name': { az: 'Hüquqi ad', ru: 'Наименование', tr: 'Unvan' },
  'adminSellers.form.voen': { az: 'VÖEN', ru: 'VÖEN', tr: 'VÖEN' },
  'adminSellers.form.region': { az: 'Region', ru: 'Регион', tr: 'Bölge' },
  'adminSellers.form.address': { az: 'Ünvan', ru: 'Адрес', tr: 'Adres' },
  'adminSellers.form.owner_name': {
    az: 'Səlahiyyətli şəxsin adı',
    ru: 'Имя уполномоченного лица',
    tr: 'Yetkili adı',
  },
  'adminSellers.form.owner_phone': {
    az: 'Səlahiyyətli şəxsin telefonu',
    ru: 'Телефон уполномоченного лица',
    tr: 'Yetkili telefonu',
  },
  'adminSellers.form.plan': { az: 'Plan', ru: 'Тариф', tr: 'Plan' },
  'adminSellers.form.service_areas': {
    az: 'Xidmət regionları',
    ru: 'Регионы обслуживания',
    tr: 'Hizmet bölgeleri',
  },
  'adminSellers.form.currency': { az: 'Valyuta', ru: 'Валюта', tr: 'Para birimi' },
  'adminSellers.form.timezone': { az: 'Saat qurşağı', ru: 'Часовой пояс', tr: 'Saat dilimi' },
  'adminSellers.form.choose': { az: 'Seçin', ru: 'Выберите', tr: 'Seçin' },
  'adminSellers.form.submit': { az: 'Yarat', ru: 'Создать', tr: 'Oluştur' },
  'adminSellers.form.created': {
    az: 'Topdançı yaradıldı.',
    ru: 'Оптовик создан.',
    tr: 'Toptancı oluşturuldu.',
  },
  'adminSellers.form.back_to_list': { az: 'Siyahıya qayıt', ru: 'К списку', tr: 'Listeye dön' },
  'adminSellers.form.error.required': {
    az: 'Bu sahə mütləqdir.',
    ru: 'Обязательное поле.',
    tr: 'Bu alan zorunlu.',
  },
  'adminSellers.form.error.too_long': {
    az: 'Dəyər çox uzundur.',
    ru: 'Слишком длинное значение.',
    tr: 'Değer çok uzun.',
  },
  'adminSellers.form.error.VOEN_INVALID': {
    az: 'VÖEN 10 rəqəmdir, sonuncu rəqəm 1 və ya 2.',
    ru: 'VÖEN — 10 цифр, последняя 1 или 2.',
    tr: 'VÖEN 10 hanedir, son hane 1 veya 2.',
  },
  'adminSellers.form.error.VOEN_ALREADY_REGISTERED': {
    az: 'Bu VÖEN ilə biznes artıq qeydiyyatdadır.',
    ru: 'Компания с этим VÖEN уже зарегистрирована.',
    tr: 'Bu VÖEN ile kayıtlı bir işletme zaten var.',
  },
  'adminSellers.form.error.invalid_phone': {
    az: 'Telefon nömrəsi yanlışdır (+994…).',
    ru: 'Неверный номер телефона (+994…).',
    tr: 'Telefon numarası geçersiz (+994…).',
  },
  'adminSellers.form.error.invalid_plan': {
    az: 'Plan seçimi yanlışdır.',
    ru: 'Неверный тариф.',
    tr: 'Plan seçimi geçersiz.',
  },
  'adminSellers.form.error.not_found': {
    az: 'Seçilmiş region tapılmadı.',
    ru: 'Выбранный регион не найден.',
    tr: 'Seçilen bölge bulunamadı.',
  },
  'adminSellers.form.error.inactive_currency': {
    az: 'Bu valyuta aktiv deyil.',
    ru: 'Эта валюта не активна.',
    tr: 'Bu para birimi etkin değil.',
  },
  'adminSellers.form.error.invalid_currency': {
    az: 'Valyuta kodu 3 böyük hərfdir (AZN).',
    ru: 'Код валюты — 3 заглавные буквы (AZN).',
    tr: 'Para birimi kodu 3 büyük harftir (AZN).',
  },
  'adminSellers.form.error.invalid_timezone': {
    az: 'Saat qurşağı yanlışdır.',
    ru: 'Неверный часовой пояс.',
    tr: 'Saat dilimi geçersiz.',
  },
  'adminSellers.form.error.invalid': {
    az: 'Dəyər yanlışdır.',
    ru: 'Неверное значение.',
    tr: 'Değer geçersiz.',
  },
  // F2.2b: toptancı başvurusu (US-008).
  'shell.menu.seller_applications': { az: 'Müraciətlər', ru: 'Заявки', tr: 'Başvurular' },
  'adminSellers.form.from_application': {
    az: 'Forma müraciətdəki məlumatlarla dolduruldu. Plan və xidmət bölgələrini seçin.',
    ru: 'Форма заполнена данными заявки. Выберите тариф и зоны обслуживания.',
    tr: 'Form başvurudaki bilgilerle dolduruldu. Planı ve hizmet bölgelerini seçin.',
  },
  'sellerApplication.entry_title': {
    az: 'Topdançı olmaq istəyirəm',
    ru: 'Хочу стать оптовиком',
    tr: 'Toptancı olmak istiyorum',
  },
  'sellerApplication.entry_body': {
    az: 'Müraciət edin, komandamız sizinlə əlaqə saxlasın.',
    ru: 'Оставьте заявку, и наша команда свяжется с вами.',
    tr: 'Başvurun, ekibimiz sizinle iletişime geçsin.',
  },
  'sellerApplication.eyebrow': {
    az: 'Topdançılar üçün',
    ru: 'Для оптовиков',
    tr: 'Toptancılar için',
  },
  'sellerApplication.title': {
    az: 'Platformaya qoşulun',
    ru: 'Подключитесь к платформе',
    tr: 'Platforma katılın',
  },
  'sellerApplication.subtitle': {
    az: 'Məlumatlarınızı göndərin. Hesabınızı yoxladıqdan sonra açırıq və sizə SMS ilə xəbər veririk.',
    ru: 'Отправьте данные. Мы проверим их, откроем аккаунт и сообщим вам по SMS.',
    tr: 'Bilgilerinizi gönderin. İnceledikten sonra hesabınızı açar, size SMS ile haber veririz.',
  },
  'sellerApplication.section_business': { az: 'Müəssisə', ru: 'Предприятие', tr: 'İşletme' },
  'sellerApplication.section_contact': {
    az: 'Əlaqə şəxsi',
    ru: 'Контактное лицо',
    tr: 'Yetkili kişi',
  },
  'sellerApplication.field.legalName': { az: 'Hüquqi ad', ru: 'Наименование', tr: 'Unvan' },
  'sellerApplication.field.voen': { az: 'VÖEN', ru: 'VÖEN', tr: 'VÖEN' },
  'sellerApplication.field.regionId': {
    az: 'Şəhər / rayon',
    ru: 'Город / район',
    tr: 'Şehir / rayon',
  },
  'sellerApplication.field.contactName': { az: 'Ad və soyad', ru: 'Имя и фамилия', tr: 'Ad soyad' },
  'sellerApplication.field.phone': {
    az: 'Telefon (+994…)',
    ru: 'Телефон (+994…)',
    tr: 'Telefon (+994…)',
  },
  'sellerApplication.field.categoryNote': {
    az: 'Nə satırsınız? (istəyə bağlı)',
    ru: 'Что вы продаёте? (необязательно)',
    tr: 'Ne satıyorsunuz? (isteğe bağlı)',
  },
  'sellerApplication.category_hint': {
    az: 'Məs.: ərzaq, içkilər, təsərrüfat malları',
    ru: 'Напр.: продукты, напитки, хозтовары',
    tr: 'Ör.: gıda, içecek, temizlik ürünleri',
  },
  'sellerApplication.choose': { az: 'Seçin', ru: 'Выберите', tr: 'Seçin' },
  'sellerApplication.submit': {
    az: 'Müraciət göndər',
    ru: 'Отправить заявку',
    tr: 'Başvuruyu gönder',
  },
  'sellerApplication.submitting': { az: 'Göndərilir…', ru: 'Отправка…', tr: 'Gönderiliyor…' },
  'sellerApplication.done_title': {
    az: 'Müraciətiniz qəbul edildi',
    ru: 'Заявка принята',
    tr: 'Başvurunuz alındı',
  },
  'sellerApplication.done_body': {
    az: 'Komandamız müraciətinizə baxıb sizinlə əlaqə saxlayacaq.',
    ru: 'Наша команда рассмотрит заявку и свяжется с вами.',
    tr: 'Ekibimiz başvurunuzu inceleyip sizinle iletişime geçecek.',
  },
  'sellerApplication.back_to_login': {
    az: 'Girişə qayıt',
    ru: 'Вернуться ко входу',
    tr: 'Girişe dön',
  },
  'sellerApplication.have_account': {
    az: 'Hesabınız var?',
    ru: 'Уже есть аккаунт?',
    tr: 'Hesabınız var mı?',
  },
  'sellerApplication.login': { az: 'Daxil olun', ru: 'Войти', tr: 'Giriş yapın' },
  'sellerApplication.error.required': {
    az: 'Bu sahə mütləqdir.',
    ru: 'Обязательное поле.',
    tr: 'Bu alan zorunlu.',
  },
  'sellerApplication.error.too_long': {
    az: 'Mətn çox uzundur.',
    ru: 'Слишком длинный текст.',
    tr: 'Metin çok uzun.',
  },
  'sellerApplication.error.VOEN_INVALID': {
    az: 'VÖEN 10 rəqəmdən ibarət olmalı və 1 və ya 2 ilə bitməlidir.',
    ru: 'VÖEN должен состоять из 10 цифр и оканчиваться на 1 или 2.',
    tr: 'VÖEN 10 haneli olmalı ve 1 ya da 2 ile bitmelidir.',
  },
  'sellerApplication.error.SELLER_APPLICATION_ALREADY_PENDING': {
    az: 'Bu VÖEN ilə baxılmaqda olan müraciət artıq var.',
    ru: 'Заявка с этим VÖEN уже на рассмотрении.',
    tr: 'Bu VÖEN ile incelenmekte olan bir başvuru zaten var.',
  },
  'sellerApplication.error.invalid_phone': {
    az: 'Telefonu +994501234567 formatında yazın.',
    ru: 'Введите телефон в формате +994501234567.',
    tr: 'Telefonu +994501234567 biçiminde yazın.',
  },
  'sellerApplication.error.not_found': {
    az: 'Seçim tapılmadı.',
    ru: 'Выбор не найден.',
    tr: 'Seçim bulunamadı.',
  },
  'sellerApplication.error.invalid': {
    az: 'Dəyər yanlışdır.',
    ru: 'Неверное значение.',
    tr: 'Değer geçersiz.',
  },
  'adminApplications.eyebrow': { az: 'Moderasiya', ru: 'Модерация', tr: 'Moderasyon' },
  'adminApplications.title': {
    az: 'Topdançı müraciətləri',
    ru: 'Заявки оптовиков',
    tr: 'Toptancı başvuruları',
  },
  'adminApplications.description': {
    az: 'Müraciətə baxın: uyğundursa topdançı hesabı açın, deyilsə rədd edin.',
    ru: 'Рассмотрите заявку: если подходит, откройте аккаунт оптовика, иначе отклоните.',
    tr: 'Başvuruyu inceleyin: uygunsa toptancı hesabı açın, değilse reddedin.',
  },
  'adminApplications.status_filter': { az: 'Status', ru: 'Статус', tr: 'Durum' },
  'adminApplications.status.pending': { az: 'Gözləyən', ru: 'Ожидают', tr: 'Bekleyen' },
  'adminApplications.status.approved': { az: 'Təsdiqlənmiş', ru: 'Одобрены', tr: 'Onaylanan' },
  'adminApplications.status.rejected': { az: 'Rədd edilmiş', ru: 'Отклонены', tr: 'Reddedilen' },
  'adminApplications.voen': { az: 'VÖEN', ru: 'VÖEN', tr: 'VÖEN' },
  'adminApplications.region': { az: 'Region', ru: 'Регион', tr: 'Bölge' },
  'adminApplications.contact': { az: 'Əlaqə', ru: 'Контакт', tr: 'Yetkili' },
  'adminApplications.phone': { az: 'Telefon', ru: 'Телефон', tr: 'Telefon' },
  'adminApplications.created_at': { az: 'Tarix', ru: 'Дата', tr: 'Tarih' },
  'adminApplications.open_seller': { az: 'Topdançı aç', ru: 'Открыть оптовика', tr: 'Toptancı aç' },
  'adminApplications.reject': { az: 'Rədd et', ru: 'Отклонить', tr: 'Reddet' },
  'adminApplications.reject_confirm': {
    az: 'Müraciət rədd ediləcək. Bu geri qaytarılmır.',
    ru: 'Заявка будет отклонена. Это нельзя отменить.',
    tr: 'Başvuru reddedilecek. Bu geri alınamaz.',
  },
  'adminApplications.reject_yes': { az: 'Bəli, rədd et', ru: 'Да, отклонить', tr: 'Evet, reddet' },
  'adminApplications.reject_cancel': { az: 'İmtina', ru: 'Отмена', tr: 'Vazgeç' },
  'adminApplications.empty_title': { az: 'Müraciət yoxdur', ru: 'Заявок нет', tr: 'Başvuru yok' },
  'adminApplications.empty_body': {
    az: 'Yeni müraciət gələndə burada görünəcək.',
    ru: 'Новые заявки появятся здесь.',
    tr: 'Yeni başvurular burada görünecek.',
  },
  'adminApplications.load_more': {
    az: 'Daha çox göstər',
    ru: 'Показать ещё',
    tr: 'Daha fazla göster',
  },
  'activate.title': {
    az: 'Hesabın aktivləşdirilməsi',
    ru: 'Активация аккаунта',
    tr: 'Hesap aktivasyonu',
  },
  'activate.intro': {
    az: 'Davam etmək üçün səlahiyyətli şəxsin telefon nömrəsi ilə daxil olun.',
    ru: 'Чтобы продолжить, войдите по номеру телефона уполномоченного лица.',
    tr: 'Devam etmek için yetkilinin telefon numarasıyla giriş yapın.',
  },
  'activate.accepting': { az: 'Aktivləşdirilir…', ru: 'Активация…', tr: 'Aktifleştiriliyor…' },
  'activate.invalid': {
    az: 'Link etibarsızdır və ya vaxtı keçib; platforma administratorundan yenisini istəyin.',
    ru: 'Ссылка недействительна или устарела; запросите новую у администратора платформы.',
    tr: 'Bağlantı geçersiz veya süresi dolmuş; platform yöneticisinden yenisini isteyin.',
  },
  'activate.retry': { az: 'Yenidən cəhd et', ru: 'Повторить', tr: 'Yeniden dene' },
  'activate.team_intro': {
    az: 'Komandaya dəvət olunmusunuzsa, dəvət göndərilən telefon nömrəsi ilə daxil olun.',
    ru: 'Если вас пригласили в команду, войдите по номеру телефона, на который пришло приглашение.',
    tr: 'Ekibe davet edildiyseniz, davetin gönderildiği telefon numarasıyla giriş yapın.',
  },
  'activate.team_invalid_hint': {
    az: 'Komanda dəvəti üçün sizi dəvət edən şəxsdən yeni dəvət istəyin.',
    ru: 'Для приглашения в команду попросите пригласившего отправить новое.',
    tr: 'Ekip daveti için sizi davet eden kişiden yeni bir davet isteyin.',
  },
  'activate.open_in_app': {
    az: 'Tətbiqdə aç',
    ru: 'Открыть в приложении',
    tr: 'Uygulamada aç',
  },
  'activate.sign_in': {
    az: 'Daxil ol',
    ru: 'Войти',
    tr: 'Giriş yap',
  },
  'activate.go_home': {
    az: 'Ana səhifəyə qayıt',
    ru: 'На главную',
    tr: 'Ana sayfaya dön',
  },
  'languages.az': { az: 'Azərbaycanca', ru: 'Azərbaycanca', tr: 'Azərbaycanca' },
  'languages.ru': { az: 'Русский', ru: 'Русский', tr: 'Русский' },
  'languages.tr': { az: 'Türkçe', ru: 'Türkçe', tr: 'Türkçe' },
  'languages.en': { az: 'English', ru: 'English', tr: 'English' },
  // F2.3a: perakendeci kaydında açılan varsayılan şubenin adı (kullanıcının dilinde yazılır).
  'branch.default_name': { az: 'Əsas filial', ru: 'Основной филиал', tr: 'Ana şube' },
  // F2.3b: perakendeci kayıt ekranları (web + mobil), profil kartı (US-005).
  'register.entry_title': {
    az: 'Mağazanız var? Pulsuz qeydiyyatdan keçin',
    ru: 'У вас магазин? Зарегистрируйтесь бесплатно',
    tr: 'Mağazanız mı var? Ücretsiz kaydolun',
  },
  'register.entry_body': {
    az: 'Telefonunuzla başlayın; topdansatışçılar sizi tapsın və sifarişləri bir yerdən verin.',
    ru: 'Начните с номера телефона: оптовики найдут вас, а заказы будут в одном месте.',
    tr: 'Telefonunuzla başlayın; toptancılar sizi bulsun, siparişleri tek yerden verin.',
  },
  'register.title': { az: 'Qeydiyyat', ru: 'Регистрация', tr: 'Kayıt ol' },
  'register.intro': {
    az: 'Əvvəlcə telefon nömrənizi SMS kodla təsdiqləyin.',
    ru: 'Сначала подтвердите номер телефона кодом из SMS.',
    tr: 'Önce telefon numaranızı SMS koduyla doğrulayın.',
  },
  'register.eyebrow': { az: 'Son addım', ru: 'Последний шаг', tr: 'Son adım' },
  'register.form_title': {
    az: 'Müəssisənizi tanıdın',
    ru: 'Расскажите о своём бизнесе',
    tr: 'İşletmenizi tanıtın',
  },
  'register.form_subtitle': {
    az: '{phone} təsdiqləndi. Bu məlumatlarla hesabınız açılır.',
    ru: 'Номер {phone} подтверждён. По этим данным будет создан аккаунт.',
    tr: '{phone} doğrulandı. Hesabınız bu bilgilerle açılır.',
  },
  'register.section_you': { az: 'Siz', ru: 'Вы', tr: 'Siz' },
  'register.section_business': { az: 'Müəssisə', ru: 'Бизнес', tr: 'İşletme' },
  'register.field.fullName': { az: 'Ad və soyad', ru: 'Имя и фамилия', tr: 'Ad soyad' },
  'register.field.legalName': {
    az: 'Müəssisənin adı',
    ru: 'Название бизнеса',
    tr: 'İşletme ünvanı',
  },
  'register.field.activityTypeId': {
    az: 'Fəaliyyət sahəsi',
    ru: 'Сфера деятельности',
    tr: 'Faaliyet alanı',
  },
  'register.field.regionId': { az: 'Şəhər / rayon', ru: 'Город / район', tr: 'Şehir / rayon' },
  'register.choose': { az: 'Seçin', ru: 'Выберите', tr: 'Seçin' },
  'register.consent_read': {
    az: 'Məlumat paylaşımı mətnini oxuyun',
    ru: 'Прочитать текст о передаче данных',
    tr: 'Veri paylaşım metnini okuyun',
  },
  'register.consent_hide': { az: 'Mətni gizlət', ru: 'Скрыть текст', tr: 'Metni gizle' },
  'register.consent_version': {
    az: 'Mətn versiyası: {version}',
    ru: 'Версия текста: {version}',
    tr: 'Metin sürümü: {version}',
  },
  'register.submit': { az: 'Hesabı yarat', ru: 'Создать аккаунт', tr: 'Hesabı oluştur' },
  'register.submitting': { az: 'Yaradılır…', ru: 'Создаём…', tr: 'Oluşturuluyor…' },
  'register.error.required': {
    az: 'Bu sahə məcburidir.',
    ru: 'Обязательное поле.',
    tr: 'Bu alan zorunlu.',
  },
  'register.error.too_long': { az: 'Çox uzundur.', ru: 'Слишком длинно.', tr: 'Çok uzun.' },
  'register.error.consent_required': {
    az: 'Davam etmək üçün mətni təsdiqləyin.',
    ru: 'Чтобы продолжить, подтвердите согласие.',
    tr: 'Devam etmek için metni onaylayın.',
  },
  'register.error.not_found': {
    az: 'Bu seçim artıq keçərli deyil; yenidən seçin.',
    ru: 'Этот вариант больше недоступен; выберите снова.',
    tr: 'Bu seçim artık geçerli değil; yeniden seçin.',
  },
  'register.error.outdated': {
    az: 'Mətn yenilənib; səhifəni yeniləyin və yenidən təsdiqləyin.',
    ru: 'Текст обновлён; обновите страницу и подтвердите снова.',
    tr: 'Metin güncellendi; sayfayı yenileyip yeniden onaylayın.',
  },
  'register.error.invalid': {
    az: 'Yanlış dəyər.',
    ru: 'Неверное значение.',
    tr: 'Geçersiz değer.',
  },
  'register.already_title': {
    az: 'Bu nömrə artıq qeydiyyatdadır',
    ru: 'Этот номер уже зарегистрирован',
    tr: 'Bu numara zaten kayıtlı',
  },
  'register.already_body': {
    az: 'Daxil olun; mövcud müəssisələriniz göstəriləcək.',
    ru: 'Войдите — мы покажем ваши компании.',
    tr: 'Giriş yapın; mevcut işletmeleriniz gösterilir.',
  },
  'register.expired': {
    az: 'Təsdiqin vaxtı keçib. Nömrənizi yenidən təsdiqləyin.',
    ru: 'Время подтверждения истекло. Подтвердите номер ещё раз.',
    tr: 'Doğrulamanın süresi doldu. Numaranızı yeniden doğrulayın.',
  },
  'register.done_title': {
    az: 'Qeydiyyat tamamlandı',
    ru: 'Регистрация завершена',
    tr: 'Kaydınız tamamlandı',
  },
  'register.done_body': {
    az: 'Bağlantı kəsildiyi üçün sessiya açılmadı. Eyni nömrə ilə daxil olun.',
    ru: 'Из-за обрыва связи сессия не открылась. Войдите с тем же номером.',
    tr: 'Bağlantı kesildiği için oturum açılamadı. Aynı numarayla giriş yapın.',
  },
  'register.go_login': { az: 'Daxil ol', ru: 'Войти', tr: 'Giriş yap' },
  'register.restart': { az: 'Yenidən başla', ru: 'Начать заново', tr: 'Yeniden başla' },
  'register.have_account': {
    az: 'Hesabınız var?',
    ru: 'Уже есть аккаунт?',
    tr: 'Hesabınız var mı?',
  },
  'profile.complete_title': {
    az: 'Profilinizi tamamlayın',
    ru: 'Заполните профиль',
    tr: 'Profilinizi tamamlayın',
  },
  'profile.complete_body': {
    az: 'VÖEN, ünvan və loqo əlavə edin ki, topdansatışçılar sizi asan tapsın.',
    ru: 'Добавьте VÖEN, адрес и логотип, чтобы оптовикам было проще вас найти.',
    tr: 'VÖEN, adres ve logo ekleyin; toptancılar sizi daha kolay bulsun.',
  },
  'profile.complete_percent': {
    az: '{percent}% tamamlanıb',
    ru: 'Заполнено на {percent}%',
    tr: '%{percent} tamamlandı',
  },
  // F2.4: işletme profili ve VÖEN (US-006). Çeviriler taslak; toplu onay platform sahibinde.
  'businessProfile.title': {
    az: 'Müəssisə profili',
    ru: 'Профиль предприятия',
    tr: 'İşletme profili',
  },
  'businessProfile.description': {
    az: 'VÖEN və müəssisə məlumatları sifariş və çatdırılma üçün istifadə olunur.',
    ru: 'VÖEN и данные предприятия используются для заказов и доставки.',
    tr: 'VÖEN ve işletme bilgileri sipariş ve teslimat için kullanılır.',
  },
  'businessProfile.section.voen': {
    az: 'VÖEN',
    ru: 'VÖEN',
    tr: 'VÖEN',
  },
  'businessProfile.section.business': {
    az: 'Müəssisə',
    ru: 'Предприятие',
    tr: 'İşletme',
  },
  'businessProfile.field.voen': {
    az: 'VÖEN',
    ru: 'VÖEN (ИНН)',
    tr: 'VÖEN',
  },
  'businessProfile.field.legalName': {
    az: 'Müəssisənin adı',
    ru: 'Название предприятия',
    tr: 'İşletme ünvanı',
  },
  'businessProfile.field.regionId': {
    az: 'Şəhər / rayon',
    ru: 'Город / район',
    tr: 'Şehir / rayon',
  },
  'businessProfile.field.addressLine': {
    az: 'Ünvan',
    ru: 'Адрес',
    tr: 'Adres',
  },
  'businessProfile.field.businessPhone': {
    az: 'Müəssisə telefonu',
    ru: 'Телефон предприятия',
    tr: 'İşletme telefonu',
  },
  'businessProfile.voen_hint': {
    az: '10 rəqəm; sonuncu rəqəm 1 (hüquqi şəxs) və ya 2 (fərdi sahibkar).',
    ru: '10 цифр; последняя 1 (юридическое лицо) или 2 (индивидуальный предприниматель).',
    tr: '10 rakam; son hane 1 (tüzel kişi) veya 2 (fərdi sahibkar).',
  },
  'businessProfile.voen_change_warning': {
    az: 'VÖEN dəyişsə, təsdiq yenidən aparılır.',
    ru: 'При изменении VÖEN проверка проводится заново.',
    tr: 'VÖEN değişirse doğrulama yeniden yapılır.',
  },
  'businessProfile.voen_needed': {
    az: 'Sifariş göndərmək üçün VÖEN lazımdır.',
    ru: 'VÖEN нужен для отправки заказов.',
    tr: 'Sipariş göndermek için VÖEN gerekir.',
  },
  'businessProfile.status.missing': {
    az: 'VÖEN daxil edilməyib',
    ru: 'VÖEN не указан',
    tr: 'VÖEN girilmedi',
  },
  'businessProfile.status.pending': {
    az: 'Təsdiq gözləyir',
    ru: 'Ожидает проверки',
    tr: 'Doğrulama bekliyor',
  },
  'businessProfile.status.verified': {
    az: 'Təsdiqlənib',
    ru: 'Проверен',
    tr: 'Doğrulandı',
  },
  'businessProfile.legal_type.legal_entity': {
    az: 'Hüquqi şəxs',
    ru: 'Юридическое лицо',
    tr: 'Tüzel kişi',
  },
  'businessProfile.legal_type.individual_entrepreneur': {
    az: 'Fərdi sahibkar',
    ru: 'Индивидуальный предприниматель',
    tr: 'Fərdi sahibkar (şahıs)',
  },
  'businessProfile.choose': {
    az: 'Seçin',
    ru: 'Выберите',
    tr: 'Seçin',
  },
  'businessProfile.save': {
    az: 'Yadda saxla',
    ru: 'Сохранить',
    tr: 'Kaydet',
  },
  'businessProfile.saved': {
    az: 'Yadda saxlanıldı',
    ru: 'Сохранено',
    tr: 'Kaydedildi',
  },
  'businessProfile.open': {
    az: 'Profili tamamla',
    ru: 'Заполнить профиль',
    tr: 'Profili tamamla',
  },
  'businessProfile.back': {
    az: 'Geri',
    ru: 'Назад',
    tr: 'Geri',
  },
  'businessProfile.load_failed': {
    az: 'Profil yüklənmədi. Yenidən cəhd edin.',
    ru: 'Не удалось загрузить профиль. Попробуйте ещё раз.',
    tr: 'Profil yüklenemedi. Tekrar deneyin.',
  },
  'businessProfile.retry': {
    az: 'Yenidən cəhd et',
    ru: 'Повторить',
    tr: 'Tekrar dene',
  },
  'businessProfile.error.required': {
    az: 'Bu sahəni doldurun.',
    ru: 'Заполните это поле.',
    tr: 'Bu alanı doldurun.',
  },
  'businessProfile.error.too_long': {
    az: 'Mətn çox uzundur.',
    ru: 'Слишком длинный текст.',
    tr: 'Metin çok uzun.',
  },
  'businessProfile.error.voen_invalid': {
    az: 'VÖEN yanlışdır.',
    ru: 'Неверный VÖEN (ИНН).',
    tr: 'VÖEN geçersiz.',
  },
  'businessProfile.error.voen_taken': {
    az: 'Bu VÖEN ilə qeydiyyatdan keçmiş müəssisə var; onun rəhbərindən dəvət istəyin.',
    ru: 'Предприятие с этим VÖEN уже зарегистрировано; попросите приглашение у его руководителя.',
    tr: 'Bu VÖEN ile kayıtlı bir işletme var; yöneticisinden davet isteyin.',
  },
  'businessProfile.error.voen_locked': {
    az: 'Topdansatışçının VÖEN nömrəsini yalnız platforma dəyişir.',
    ru: 'VÖEN оптовика меняет только платформа.',
    tr: 'Toptancı VÖEN numarasını yalnızca platform değiştirir.',
  },
  'businessProfile.error.phone_invalid': {
    az: 'Telefon nömrəsi yanlışdır.',
    ru: 'Неверный номер телефона.',
    tr: 'Telefon numarası geçersiz.',
  },
  'businessProfile.error.not_found': {
    az: 'Seçim tapılmadı; yenidən seçin.',
    ru: 'Значение не найдено; выберите снова.',
    tr: 'Seçim bulunamadı; yeniden seçin.',
  },
  'businessProfile.error.invalid': {
    az: 'Dəyər yanlışdır.',
    ru: 'Неверное значение.',
    tr: 'Değer geçersiz.',
  },
  // F2.10b: yetkili, kişisel iletişim ve logo. Çeviriler taslak; onay platform sahibinde.
  'businessProfile.section.contact': {
    az: 'Səlahiyyətli şəxs və əlaqə',
    ru: 'Ответственное лицо и контакты',
    tr: 'Yetkili ve iletişim',
  },
  'businessProfile.contact_hint': {
    az: 'Bu məlumatlar topdansatışçılara yalnız görünmə ayarlarında açdıqda görünür.',
    ru: 'Эти данные видны оптовикам, только если вы откроете их в настройках видимости.',
    tr: 'Bu bilgiler toptancılara yalnızca görünürlük ayarlarında açarsanız görünür.',
  },
  'businessProfile.field.contactName': {
    az: 'Səlahiyyətli şəxsin adı',
    ru: 'Имя ответственного лица',
    tr: 'Yetkili adı',
  },
  'businessProfile.field.personalPhone': {
    az: 'Şəxsi telefon',
    ru: 'Личный телефон',
    tr: 'Kişisel telefon',
  },
  'businessProfile.personal_phone_hint': {
    az: 'Beynəlxalq formatda: +994501234567',
    ru: 'В международном формате: +994501234567',
    tr: 'Uluslararası biçimde: +994501234567',
  },
  'businessProfile.field.email': {
    az: 'E-poçt',
    ru: 'E-mail',
    tr: 'E-posta',
  },
  'businessProfile.error.email_invalid': {
    az: 'E-poçt ünvanı yanlışdır.',
    ru: 'Неверный адрес e-mail.',
    tr: 'E-posta adresi geçersiz.',
  },
  'businessProfile.logo.title': {
    az: 'Loqo',
    ru: 'Логотип',
    tr: 'Logo',
  },
  'businessProfile.logo.description': {
    az: 'PNG, JPEG və ya WebP. Kvadrat şəkil daha yaxşı görünür.',
    ru: 'PNG, JPEG или WebP. Квадратное изображение смотрится лучше.',
    tr: 'PNG, JPEG veya WebP. Kare görsel daha iyi görünür.',
  },
  'businessProfile.logo.empty': {
    az: 'Loqo yoxdur',
    ru: 'Логотипа нет',
    tr: 'Logo yok',
  },
  'businessProfile.logo.alt': {
    az: 'Müəssisə loqosu',
    ru: 'Логотип предприятия',
    tr: 'İşletme logosu',
  },
  'businessProfile.logo.upload': {
    az: 'Loqo yüklə',
    ru: 'Загрузить логотип',
    tr: 'Logo yükle',
  },
  'businessProfile.logo.replace': {
    az: 'Dəyiş',
    ru: 'Заменить',
    tr: 'Değiştir',
  },
  'businessProfile.logo.remove': {
    az: 'Sil',
    ru: 'Удалить',
    tr: 'Kaldır',
  },
  'businessProfile.logo.uploading': {
    az: 'Yüklənir…',
    ru: 'Загрузка…',
    tr: 'Yükleniyor…',
  },
  'businessProfile.logo.saved': {
    az: 'Loqo yeniləndi.',
    ru: 'Логотип обновлён.',
    tr: 'Logo güncellendi.',
  },
  'businessProfile.logo.removed': {
    az: 'Loqo silindi.',
    ru: 'Логотип удалён.',
    tr: 'Logo kaldırıldı.',
  },
  'businessProfile.logo.invalid_type': {
    az: 'Yalnız PNG, JPEG və ya WebP faylı seçin.',
    ru: 'Выберите файл PNG, JPEG или WebP.',
    tr: 'Yalnızca PNG, JPEG veya WebP dosyası seçin.',
  },
  'businessProfile.logo.failed': {
    az: 'Loqo yüklənmədi. Faylı yoxlayıb yenidən cəhd edin.',
    ru: 'Не удалось загрузить логотип. Проверьте файл и повторите.',
    tr: 'Logo yüklenemedi. Dosyayı kontrol edip yeniden deneyin.',
  },
  'businessProfile.logo.mobile_hint': {
    az: 'Loqonu veb versiyadan yükləyə bilərsiniz.',
    ru: 'Логотип можно загрузить в веб-версии.',
    tr: 'Logoyu web sürümünden yükleyebilirsiniz.',
  },
  // F2.10a: görünürlük ayarları (US-007, ADR-0014). Çeviriler taslak; onay platform sahibinde.
  'businessPrivacy.title': {
    az: 'Görünmə ayarları',
    ru: 'Настройки видимости',
    tr: 'Görünürlük ayarları',
  },
  'businessPrivacy.description': {
    az: 'Əlaqə qurmadığınız topdansatışçıların kataloqda sizin haqqınızda nə görəcəyini seçin.',
    ru: 'Выберите, что о вас увидят в каталоге оптовики, с которыми у вас нет связи.',
    tr: 'Bağlantı kurmadığınız toptancıların dizinde sizinle ilgili ne göreceğini seçin.',
  },
  'businessPrivacy.field.listedInDirectory': {
    az: 'Kataloqda görün',
    ru: 'Показывать в каталоге',
    tr: 'Dizinde görün',
  },
  'businessPrivacy.listed_on_hint': {
    az: 'Topdansatışçılar sizi bölgə və fəaliyyət sahəsinə görə tapa bilər.',
    ru: 'Оптовики могут найти вас по региону и виду деятельности.',
    tr: 'Toptancılar sizi bölge ve faaliyet alanına göre bulabilir.',
  },
  'businessPrivacy.listed_off_hint': {
    az: 'Axtarışda görünmürsünüz; sizi yalnız tam telefon və ya VÖEN ilə tapmaq olar.',
    ru: 'Вы не видны в поиске; найти вас можно только по полному номеру телефона или VÖEN.',
    tr: 'Aramada görünmezsiniz; yalnızca tam telefon veya VÖEN ile bulunabilirsiniz.',
  },
  'businessPrivacy.always_title': {
    az: 'Həmişə görünür',
    ru: 'Видно всегда',
    tr: 'Her zaman görünür',
  },
  'businessPrivacy.always_badge': {
    az: 'Həmişə açıq',
    ru: 'Всегда открыто',
    tr: 'Her zaman açık',
  },
  'businessPrivacy.always.legalName': {
    az: 'Ünvan',
    ru: 'Название',
    tr: 'Ünvan',
  },
  'businessPrivacy.always.activityType': {
    az: 'Fəaliyyət sahəsi',
    ru: 'Вид деятельности',
    tr: 'Faaliyet alanı',
  },
  'businessPrivacy.always.region': {
    az: 'Şəhər / rayon',
    ru: 'Город / район',
    tr: 'Şehir / rayon',
  },
  'businessPrivacy.optional_title': {
    az: 'İstəyə görə açın',
    ru: 'Открыть по желанию',
    tr: 'İsteğe bağlı açın',
  },
  'businessPrivacy.field.showLogo': {
    az: 'Loqo',
    ru: 'Логотип',
    tr: 'Logo',
  },
  'businessPrivacy.field.showAddress': {
    az: 'Tam ünvan',
    ru: 'Полный адрес',
    tr: 'Tam adres',
  },
  'businessPrivacy.field.showBusinessPhone': {
    az: 'Müəssisə telefonu',
    ru: 'Телефон предприятия',
    tr: 'İşletme telefonu',
  },
  'businessPrivacy.field.showVoen': {
    az: 'VÖEN',
    ru: 'VÖEN',
    tr: 'VÖEN',
  },
  'businessPrivacy.field.showContactName': {
    az: 'Səlahiyyətli şəxsin adı',
    ru: 'Имя ответственного лица',
    tr: 'Yetkili adı',
  },
  'businessPrivacy.field.showPersonalContact': {
    az: 'Şəxsi telefon və e-poçt',
    ru: 'Личный телефон и e-mail',
    tr: 'Kişisel telefon ve e-posta',
  },
  'businessPrivacy.personal_contact_hint': {
    az: 'Hər ikisi birlikdə açılır.',
    ru: 'Открываются вместе.',
    tr: 'İkisi birlikte açılır.',
  },
  'businessPrivacy.save': {
    az: 'Ayarları saxla',
    ru: 'Сохранить настройки',
    tr: 'Ayarları kaydet',
  },
  'businessPrivacy.saved': {
    az: 'Görünmə ayarları saxlanıldı.',
    ru: 'Настройки видимости применены.',
    tr: 'Görünürlük ayarları güncellendi.',
  },
  'businessPrivacy.load_failed': {
    az: 'Ayarlar yüklənmədi.',
    ru: 'Не удалось загрузить настройки.',
    tr: 'Ayarlar yüklenemedi.',
  },
  'businessPrivacy.retry': {
    az: 'Yenidən cəhd et',
    ru: 'Повторить',
    tr: 'Yeniden dene',
  },
  'buyer.home.empty_title': {
    az: 'Hələ bağlı topdansatışçınız yoxdur',
    ru: 'Пока нет связанных оптовиков',
    tr: 'Henüz bağlı toptancınız yok',
  },
  'buyer.home.empty_body': {
    az: 'Topdansatışçı sizə bağlantı sorğusu göndərib siz qəbul etdikdə məhsulları burada görünəcək.',
    ru: 'Когда оптовик отправит запрос на связь и вы его примете, его товары появятся здесь.',
    tr: 'Bir toptancı bağlantı isteği gönderip siz kabul ettiğinizde ürünleri burada görünür.',
  },
  // F2.3b: veri paylaşım metni v1 (docs/legal/data-sharing-v1.md; NFR-63). Değişirse yeni sürüm anahtarı.
  'dataSharing.v1.title': {
    az: 'Məlumatlarınızın paylaşılması haqqında',
    ru: 'О передаче ваших данных',
    tr: 'Verilerinizin paylaşımı hakkında',
  },
  'dataSharing.v1.item1_title': {
    az: 'Hansı məlumatları toplayırıq?',
    ru: 'Какие данные мы собираем?',
    tr: 'Hangi verileri topluyoruz?',
  },
  'dataSharing.v1.item1_body': {
    az: 'Telefon nömrəniz, ad və soyadınız, müəssisənin adı, fəaliyyət növü, şəhər/rayon. Sonradan: VÖEN, filial və çatdırılma ünvanı; könüllü olaraq e-poçt, loqo, iş saatları.',
    ru: 'Номер телефона, имя и фамилия, название бизнеса, вид деятельности, город/район. Позже: VÖEN, филиал и адрес доставки; по желанию — e-mail, логотип, часы работы.',
    tr: 'Telefon numaranız, adınız soyadınız, işletme ünvanı, faaliyet türü, şehir/rayon. Sonradan: VÖEN, şube ve teslimat adresi; isteğe bağlı e-posta, logo, çalışma saatleri.',
  },
  'dataSharing.v1.item2_title': {
    az: 'Əlaqəsiz topdansatışçılar nəyi görür?',
    ru: 'Что видят оптовики без связи с вами?',
    tr: 'Bağlantısız toptancılar ne görür?',
  },
  'dataSharing.v1.item2_body': {
    az: 'Susmaya görə yalnız müəssisənin adı, fəaliyyət növü və şəhər/rayon. Loqo, tam ünvan, müəssisənin telefonu, VÖEN, səlahiyyətli şəxsin adı, şəxsi telefon və e-poçt bağlıdır; Məxfilik ayarlarından tək-tək aça bilərsiniz. "Kataloqda görünmə"ni tamamilə söndürə bilərsiniz; bu halda yalnız tam telefon və ya tam VÖEN ilə tapılırsınız və nəticədə yalnız açıq sahələr görünür.',
    ru: 'По умолчанию только название бизнеса, вид деятельности и город/район. Логотип, полный адрес, рабочий телефон, VÖEN, имя уполномоченного лица, личный телефон и e-mail скрыты; вы можете открыть их по одному в настройках конфиденциальности. Можно полностью отключить «показ в каталоге»: тогда вас найдут только по точному телефону или точному VÖEN, и в результате будут видны только открытые поля.',
    tr: 'Varsayılan olarak yalnızca işletme ünvanı, faaliyet türü ve şehir/rayon. Logo, tam adres, işletme telefonu, VÖEN, yetkili adı, kişisel telefon ve e-posta kapalıdır; Gizlilik ayarlarından tek tek açabilirsiniz. "Dizinde görünme"yi tamamen kapatabilirsiniz; bu durumda yalnızca tam telefon veya tam VÖEN ile bulunursunuz ve sonuçta yalnızca açık alanlar görünür.',
  },
  'dataSharing.v1.item3_title': {
    az: 'Bağlı topdansatışçılar nəyi görür?',
    ru: 'Что видят связанные оптовики?',
    tr: 'Bağlı toptancılar ne görür?',
  },
  'dataSharing.v1.item3_body': {
    az: 'Əlaqəni qəbul etdiyiniz topdansatışçı sifariş və çatdırılma üçün lazım olan çatdırılma və əlaqə məlumatlarınızı görür.',
    ru: 'Оптовик, чью связь вы приняли, видит ваши данные доставки и контакты, необходимые для заказов и доставки.',
    tr: 'Bağlantıyı kabul ettiğiniz toptancı, sipariş ve teslimat için gereken teslimat ve iletişim bilgilerinizi görür.',
  },
  'dataSharing.v1.item4_title': {
    az: 'Heç kim görmür:',
    ru: 'Не видит никто:',
    tr: 'Kimse göremez:',
  },
  'dataSharing.v1.item4_body': {
    az: 'Digər topdansatışçılarla əlaqələriniz və alış həcminiz heç bir topdansatışçıya göstərilmir.',
    ru: 'ваши связи с другими оптовиками и объём закупок не показываются ни одному оптовику.',
    tr: 'Başka toptancılarla bağlantılarınız ve alım hacminiz hiçbir toptancıya gösterilmez.',
  },
  'dataSharing.v1.item5_title': {
    az: 'Məqsəd:',
    ru: 'Цель:',
    tr: 'Amaç:',
  },
  'dataSharing.v1.item5_body': {
    az: 'Topdansatışçıların sizi tapması, əlaqə qurulması, sifariş, çatdırılma və cari hesab izlənməsi. [Başqa məqsəd varsa yazılacaq.]',
    ru: 'чтобы оптовики могли вас найти, установить связь, оформлять заказы, доставку и вести учёт взаиморасчётов. [Другие цели, если есть.]',
    tr: 'Toptancıların sizi bulması, bağlantı kurması, sipariş, teslimat ve cari takibi. [Başka amaç varsa yazılacak.]',
  },
  'dataSharing.v1.item6_title': {
    az: 'Saxlama və silmə:',
    ru: 'Хранение и удаление:',
    tr: 'Saklama ve silme:',
  },
  'dataSharing.v1.item6_body': {
    az: 'Silmə sorğunuz 30 gün ərzində icra olunur. Sifariş və cari qeydlər qanuni saxlama üçün anonimləşdirilərək qorunur [saxlama müddəti: hüquqşünas təsdiqi]. Heç bir əlaqəsi olmayan hesablar passiv olduqda xəbərdarlıq edilir, deaktiv edilir və [180-ci gündə] şəxsi məlumatlar silinir və ya anonimləşdirilir.',
    ru: 'запрос на удаление выполняется в течение 30 дней. Записи заказов и взаиморасчётов сохраняются в обезличенном виде для законного хранения [срок хранения: подтверждение юриста]. Неактивные аккаунты без связей предупреждаются, деактивируются, а на [180-й день] персональные данные удаляются или обезличиваются.',
    tr: 'Silme talebiniz 30 gün içinde uygulanır. Sipariş ve cari kayıtları yasal saklama için anonimleştirilerek korunur [saklama süresi: hukukçu onayı]. Hiç bağlantısı olmayan hesaplar hareketsizse uyarılır, pasifleştirilir ve [180. günde] kişisel veriler silinir veya anonimleştirilir.',
  },
  'dataSharing.v1.item7_title': {
    az: 'Hüquqlarınız:',
    ru: 'Ваши права:',
    tr: 'Haklarınız:',
  },
  'dataSharing.v1.item7_body': {
    az: 'Məxfilik ayarlarını istədiyiniz vaxt dəyişə, məlumatlarınıza çıxış və silmə tələb edə bilərsiniz. [Qanuni hüquqlar siyahısı: hüquqşünas təsdiqi]',
    ru: 'вы можете в любой момент менять настройки конфиденциальности, запрашивать доступ к данным и их удаление. [Перечень прав по закону: подтверждение юриста]',
    tr: 'Gizlilik ayarlarını istediğiniz zaman değiştirebilir, verilerinize erişim ve silme talep edebilirsiniz. [Yasal haklar listesi: hukukçu onayı]',
  },
  'dataSharing.v1.item8_title': {
    az: 'Əlaqə:',
    ru: 'Контакты:',
    tr: 'İletişim:',
  },
  'dataSharing.v1.item8_body': {
    az: '[məlumat operatorunun adı, e-poçt, ünvan]',
    ru: '[наименование оператора данных, e-mail, адрес]',
    tr: '[veri sorumlusu unvanı, e-posta, adres]',
  },
  'dataSharing.v1.accept': {
    az: 'Yuxarıdakı mətni oxudum və məlumatlarımın bu şəkildə paylaşılmasına razıyam.',
    ru: 'Я прочитал(а) текст выше и согласен(на) на передачу моих данных в указанном порядке.',
    tr: 'Yukarıdaki metni okudum ve verilerimin bu şekilde paylaşılmasını kabul ediyorum.',
  },
  'sellerSettings.title': {
    az: 'Parametrlər',
    ru: 'Настройки',
    tr: 'Ayarlar',
  },
  'sellerSettings.description': {
    az: 'Satıcı profili, anbarlar və xidmət bölgələri.',
    ru: 'Профиль продавца, склады и регионы обслуживания.',
    tr: 'Satıcı profili, depolar ve hizmet bölgeleri.',
  },
  'sellerSettings.tab.profile': {
    az: 'Satıcı profili',
    ru: 'Профиль продавца',
    tr: 'Satıcı profili',
  },
  'sellerSettings.tab.warehouses': {
    az: 'Anbarlar',
    ru: 'Склады',
    tr: 'Depolar',
  },
  'sellerSettings.tab.areas': {
    az: 'Xidmət bölgələri',
    ru: 'Регионы обслуживания',
    tr: 'Hizmet bölgeleri',
  },
  'sellerSettings.load_failed': {
    az: 'Məlumat yüklənmədi.',
    ru: 'Не удалось загрузить данные.',
    tr: 'Bilgiler yüklenemedi.',
  },
  'sellerSettings.retry': {
    az: 'Yenidən cəhd et',
    ru: 'Повторить',
    tr: 'Tekrar dene',
  },
  'sellerSettings.saved': {
    az: 'Yadda saxlanıldı',
    ru: 'Сохранено',
    tr: 'Kaydedildi',
  },
  'sellerSettings.save': {
    az: 'Yadda saxla',
    ru: 'Сохранить',
    tr: 'Kaydet',
  },
  'sellerSettings.cancel': {
    az: 'Ləğv et',
    ru: 'Отмена',
    tr: 'Vazgeç',
  },
  'sellerSettings.loading': {
    az: 'Yüklənir…',
    ru: 'Загрузка…',
    tr: 'Yükleniyor…',
  },
  'sellerSettings.error.required': {
    az: 'Bu sahə məcburidir.',
    ru: 'Обязательное поле.',
    tr: 'Bu alan zorunludur.',
  },
  'sellerSettings.error.too_long': {
    az: 'Mətn çox uzundur.',
    ru: 'Слишком длинный текст.',
    tr: 'Metin çok uzun.',
  },
  'sellerSettings.error.invalid_amount': {
    az: 'Məbləği düzgün yazın (məs. 150 və ya 150.50).',
    ru: 'Введите сумму правильно (напр. 150 или 150.50).',
    tr: 'Tutarı doğru yazın (ör. 150 veya 150.50).',
  },
  'sellerSettings.error.not_found': {
    az: 'Seçim tapılmadı.',
    ru: 'Выбранное значение не найдено.',
    tr: 'Seçim bulunamadı.',
  },
  'sellerSettings.error.plan_limit': {
    az: 'Planınızın anbar limitinə çatdınız. Daha çox anbar üçün planınızı yüksəldin.',
    ru: 'Достигнут лимит складов по вашему тарифу. Чтобы добавить склад, повысьте тариф.',
    tr: 'Planınızın depo sınırına ulaştınız. Daha fazla depo için planınızı yükseltin.',
  },
  'sellerSettings.error.default_rule': {
    az: 'Əsas anbar deaktiv edilə bilməz; əvvəlcə başqa anbarı əsas edin.',
    ru: 'Основной склад нельзя деактивировать; сначала сделайте основным другой склад.',
    tr: 'Varsayılan depo pasifleştirilemez; önce başka bir depoyu varsayılan yapın.',
  },
  'sellerSettings.profile.title': {
    az: 'Satıcı profili',
    ru: 'Профиль продавца',
    tr: 'Satıcı profili',
  },
  'sellerSettings.profile.description': {
    az: 'Pərakəndəçilərin bağlantı sorğusunda gördüyü məlumatlar və sifariş qaydaları.',
    ru: 'Информация, которую видят розничные клиенты в запросе на связь, и правила заказа.',
    tr: 'Perakendecilerin bağlantı isteğinde gördüğü bilgiler ve sipariş kuralları.',
  },
  'sellerSettings.profile.about': {
    az: 'Tanıtım mətni',
    ru: 'Описание компании',
    tr: 'Tanıtım metni',
  },
  'sellerSettings.profile.about_placeholder': {
    az: 'Məhsullarınız, çatdırılma və iş qaydanız haqqında qısa məlumat',
    ru: 'Кратко о товарах, доставке и условиях работы',
    tr: 'Ürünleriniz, teslimat ve çalışma şekliniz hakkında kısa bilgi',
  },
  'sellerSettings.profile.about_hint': {
    az: 'Hər dil üçün ayrıca yazın; boş dil göstərilmir.',
    ru: 'Заполните для каждого языка; пустой язык не показывается.',
    tr: 'Her dil için ayrı yazın; boş dil gösterilmez.',
  },
  'sellerSettings.profile.min_order': {
    az: 'Minimum sifariş məbləği',
    ru: 'Минимальная сумма заказа',
    tr: 'Minimum sipariş tutarı',
  },
  'sellerSettings.profile.min_order_hint': {
    az: 'Boş buraxsanız limit olmur.',
    ru: 'Оставьте пустым, чтобы не ограничивать.',
    tr: 'Boş bırakırsanız sınır olmaz.',
  },
  'sellerSettings.profile.delivery_photo': {
    az: 'Təhvil fotosu məcburidir',
    ru: 'Фото при доставке обязательно',
    tr: 'Teslim fotoğrafı zorunlu',
  },
  'sellerSettings.profile.delivery_photo_hint': {
    az: 'Kuryer sifarişi fotosuz təhvil verə bilməz.',
    ru: 'Курьер не сможет завершить доставку без фото.',
    tr: 'Kargocu siparişi fotoğrafsız teslim edemez.',
  },
  'sellerSettings.warehouses.title': {
    az: 'Anbarlar',
    ru: 'Склады',
    tr: 'Depolar',
  },
  'sellerSettings.warehouses.count': {
    az: '{count} anbar',
    ru: 'Складов: {count}',
    tr: '{count} depo',
  },
  'sellerSettings.warehouses.new_title': {
    az: 'Yeni anbar',
    ru: 'Новый склад',
    tr: 'Yeni depo',
  },
  'sellerSettings.warehouses.first_hint': {
    az: 'İlk anbarınız əsas anbar olacaq; stok anbar üzrə saxlanılır.',
    ru: 'Первый склад станет основным; остатки ведутся по складам.',
    tr: 'İlk deponuz varsayılan depo olur; stok depo bazında tutulur.',
  },
  'sellerSettings.warehouses.new_hint': {
    az: 'Anbar sayı planınızın limitindən asılıdır.',
    ru: 'Количество складов зависит от тарифа.',
    tr: 'Depo sayısı planınızın sınırına bağlıdır.',
  },
  'sellerSettings.warehouses.name': {
    az: 'Anbarın adı',
    ru: 'Название склада',
    tr: 'Depo adı',
  },
  'sellerSettings.warehouses.address': {
    az: 'Ünvan',
    ru: 'Адрес',
    tr: 'Adres',
  },
  'sellerSettings.warehouses.address_hint': {
    az: 'İstəyə bağlı',
    ru: 'Необязательно',
    tr: 'İsteğe bağlı',
  },
  'sellerSettings.warehouses.add': {
    az: 'Anbar əlavə et',
    ru: 'Добавить склад',
    tr: 'Depo ekle',
  },
  'sellerSettings.warehouses.empty': {
    az: 'Hələ anbar yoxdur',
    ru: 'Складов пока нет',
    tr: 'Henüz depo yok',
  },
  'sellerSettings.warehouses.empty_hint': {
    az: 'Yuxarıdakı formdan ilk anbarınızı əlavə edin.',
    ru: 'Добавьте первый склад с помощью формы выше.',
    tr: 'Yukarıdaki formdan ilk deponuzu ekleyin.',
  },
  'sellerSettings.warehouses.default': {
    az: 'Əsas',
    ru: 'Основной',
    tr: 'Varsayılan',
  },
  'sellerSettings.warehouses.inactive': {
    az: 'Deaktiv',
    ru: 'Неактивен',
    tr: 'Pasif',
  },
  'sellerSettings.warehouses.no_address': {
    az: 'Ünvan yoxdur',
    ru: 'Адрес не указан',
    tr: 'Adres yok',
  },
  'sellerSettings.warehouses.edit': {
    az: 'Düzəlt',
    ru: 'Изменить',
    tr: 'Düzenle',
  },
  'sellerSettings.warehouses.make_default': {
    az: 'Əsas et',
    ru: 'Сделать основным',
    tr: 'Varsayılan yap',
  },
  'sellerSettings.warehouses.activate': {
    az: 'Aktivləşdir',
    ru: 'Активировать',
    tr: 'Etkinleştir',
  },
  'sellerSettings.warehouses.deactivate': {
    az: 'Deaktiv et',
    ru: 'Деактивировать',
    tr: 'Pasifleştir',
  },
  'sellerSettings.warehouses.no_delete_note': {
    az: 'Anbarlar silinmir, yalnız deaktiv edilir; keçmiş stok və sifariş qeydləri qorunur.',
    ru: 'Склады не удаляются, только деактивируются; история остатков и заказов сохраняется.',
    tr: 'Depolar silinmez, yalnızca pasifleştirilir; geçmiş stok ve sipariş kayıtları korunur.',
  },
  'sellerSettings.areas.title': {
    az: 'Xidmət bölgələri',
    ru: 'Регионы обслуживания',
    tr: 'Hizmet bölgeleri',
  },
  'sellerSettings.areas.description': {
    az: 'Mal çatdırdığınız bölgələri seçin; pərakəndəçi kataloqu bu bölgələrə görə süzülür.',
    ru: 'Выберите регионы, куда вы доставляете; каталог розничных клиентов фильтруется по ним.',
    tr: 'Mal teslim ettiğiniz bölgeleri seçin; perakendeci dizini bu bölgelere göre süzülür.',
  },
  'sellerSettings.areas.selected': {
    az: '{count} seçilib',
    ru: 'Выбрано: {count}',
    tr: '{count} seçili',
  },
  'sellerSettings.areas.selected_list': {
    az: 'Seçilmiş bölgələr',
    ru: 'Выбранные регионы',
    tr: 'Seçili bölgeler',
  },
  'sellerSettings.areas.remove': {
    az: '{name} çıxar',
    ru: 'Убрать {name}',
    tr: '{name} kaldır',
  },
  'sellerSettings.areas.search': {
    az: 'Bölgə axtar',
    ru: 'Поиск региона',
    tr: 'Bölge ara',
  },
  'sellerSettings.areas.no_match': {
    az: 'Uyğun bölgə tapılmadı.',
    ru: 'Регион не найден.',
    tr: 'Eşleşen bölge yok.',
  },
  'team.title': {
    az: 'Komanda',
    ru: 'Команда',
    tr: 'Ekip',
  },
  'team.description': {
    az: 'İşçiləri dəvət edin, rollarını və iş sahələrini təyin edin.',
    ru: 'Приглашайте сотрудников, назначайте им роли и зоны работы.',
    tr: 'Çalışanları davet edin, rollerini ve çalışma alanlarını belirleyin.',
  },
  'team.no_access': {
    az: 'Komandanı idarə etmək üçün icazəniz yoxdur.',
    ru: 'У вас нет прав на управление командой.',
    tr: 'Ekibi yönetme yetkiniz yok.',
  },
  'team.invite_open': {
    az: 'Dəvət et',
    ru: 'Пригласить',
    tr: 'Davet et',
  },
  'team.invite_title': {
    az: 'Yeni işçi dəvəti',
    ru: 'Пригласить сотрудника',
    tr: 'Yeni çalışan daveti',
  },
  'team.invite_hint': {
    az: 'İşçiyə SMS ilə link gedəcək; daxil olub qəbul edəndə komandaya qoşulacaq.',
    ru: 'Сотрудник получит ссылку по SMS и войдёт в команду после входа и подтверждения.',
    tr: 'Çalışana SMS ile bağlantı gider; giriş yapıp kabul edince ekibe katılır.',
  },
  'team.field.phone': {
    az: 'Telefon nömrəsi',
    ru: 'Номер телефона',
    tr: 'Telefon numarası',
  },
  'team.field.fullName': {
    az: 'Ad və soyad',
    ru: 'Имя и фамилия',
    tr: 'Ad soyad',
  },
  'team.field.jobTitleId': {
    az: 'Vəzifə',
    ru: 'Должность',
    tr: 'Unvan',
  },
  'team.field.roleId': {
    az: 'Rol',
    ru: 'Роль',
    tr: 'Rol',
  },
  'team.field.branchId': {
    az: 'Filial',
    ru: 'Филиал',
    tr: 'Şube',
  },
  'team.field.warehouseId': {
    az: 'Anbar',
    ru: 'Склад',
    tr: 'Depo',
  },
  'team.field.regionIds': {
    az: 'Bölgələr',
    ru: 'Регионы',
    tr: 'Bölgeler',
  },
  'team.phone_hint': {
    az: 'Beynəlxalq formatda, məsələn +994501234567',
    ru: 'В международном формате, например +994501234567',
    tr: 'Uluslararası biçimde, ör. +994501234567',
  },
  'team.role_hint': {
    az: 'Vəzifəyə görə təklif olunur; dəyişə bilərsiniz.',
    ru: 'Предлагается по должности; можно изменить.',
    tr: 'Unvana göre önerilir; değiştirebilirsiniz.',
  },
  'team.no_role_for_title': {
    az: 'Bu vəzifə üçün biznesdə hazır rol yoxdur; siyahıdan rol seçin.',
    ru: 'Для этой должности в бизнесе нет готовой роли; выберите роль из списка.',
    tr: 'Bu unvan için işletmede hazır rol yok; listeden bir rol seçin.',
  },
  'team.regions_after_accept': {
    az: 'Bölgələr işçi dəvəti qəbul etdikdən sonra siyahıda təyin edilir.',
    ru: 'Регионы назначаются в списке после того, как сотрудник примет приглашение.',
    tr: 'Bölgeler, çalışan daveti kabul ettikten sonra listede atanır.',
  },
  'team.branch_unavailable': {
    az: 'Seçə biləcəyiniz aktiv filial yoxdur.',
    ru: 'Нет активных филиалов, которые вы можете выбрать.',
    tr: 'Seçebileceğiniz aktif şube yok.',
  },
  'team.warehouse_unavailable': {
    az: 'Seçə biləcəyiniz aktiv anbar yoxdur.',
    ru: 'Нет активных складов, которые вы можете выбрать.',
    tr: 'Seçebileceğiniz aktif depo yok.',
  },
  'team.choose': {
    az: 'Seçin',
    ru: 'Выберите',
    tr: 'Seçin',
  },
  'team.send': {
    az: 'Dəvət göndər',
    ru: 'Отправить приглашение',
    tr: 'Davet gönder',
  },
  'team.sent': {
    az: 'Dəvət göndərildi.',
    ru: 'Приглашение отправлено.',
    tr: 'Davet gönderildi.',
  },
  'team.sent_no_sms': {
    az: 'Dəvət yaradıldı, amma SMS göndərilmədi. Bir az sonra yenidən dəvət edin.',
    ru: 'Приглашение создано, но SMS не отправлено. Повторите приглашение чуть позже.',
    tr: 'Davet oluşturuldu ama SMS gönderilemedi. Biraz sonra yeniden davet edin.',
  },
  'team.cancel': {
    az: 'Ləğv et',
    ru: 'Отмена',
    tr: 'Vazgeç',
  },
  'team.save': {
    az: 'Yadda saxla',
    ru: 'Сохранить',
    tr: 'Kaydet',
  },
  'team.saved': {
    az: 'Yadda saxlanıldı',
    ru: 'Сохранено',
    tr: 'Kaydedildi',
  },
  'team.edit': {
    az: 'Düzəliş et',
    ru: 'Изменить',
    tr: 'Düzenle',
  },
  'team.remove': {
    az: 'Komandadan çıxar',
    ru: 'Удалить из команды',
    tr: 'Ekipten çıkar',
  },
  'team.remove_confirm': {
    az: '{name} komandadan çıxarılsın? Giriş icazəsi dərhal bağlanacaq.',
    ru: 'Удалить {name} из команды? Доступ закроется сразу.',
    tr: '{name} ekipten çıkarılsın mı? Erişimi hemen kapanır.',
  },
  'team.remove_yes': {
    az: 'Bəli, çıxar',
    ru: 'Да, удалить',
    tr: 'Evet, çıkar',
  },
  'team.removed': {
    az: '{name} komandadan çıxarıldı.',
    ru: '{name} удалён(а) из команды.',
    tr: '{name} ekipten çıkarıldı.',
  },
  'team.you': {
    az: 'Siz',
    ru: 'Вы',
    tr: 'Siz',
  },
  'team.admin': {
    az: 'Admin',
    ru: 'Админ',
    tr: 'Yönetici',
  },
  'team.no_regions': {
    az: 'Bölgə təyin edilməyib',
    ru: 'Регионы не назначены',
    tr: 'Bölge atanmadı',
  },
  'team.regions_selected': {
    az: '{count} bölgə',
    ru: 'Регионов: {count}',
    tr: '{count} bölge',
  },
  'team.region_search': {
    az: 'Bölgə axtar',
    ru: 'Поиск региона',
    tr: 'Bölge ara',
  },
  'team.members.title': {
    az: 'Üzvlər',
    ru: 'Участники',
    tr: 'Üyeler',
  },
  'team.members.count': {
    az: '{count} nəfər',
    ru: '{count} чел.',
    tr: '{count} kişi',
  },
  'team.invitations.title': {
    az: 'Açıq dəvətlər',
    ru: 'Открытые приглашения',
    tr: 'Açık davetler',
  },
  'team.invitations.count': {
    az: '{count} dəvət',
    ru: 'Приглашений: {count}',
    tr: '{count} davet',
  },
  'team.invitations.empty': {
    az: 'Açıq dəvət yoxdur',
    ru: 'Открытых приглашений нет',
    tr: 'Açık davet yok',
  },
  'team.invitations.empty_hint': {
    az: 'Göndərdiyiniz və hələ qəbul edilməmiş dəvətlər burada görünəcək.',
    ru: 'Здесь появятся отправленные и ещё не принятые приглашения.',
    tr: 'Gönderdiğiniz ve henüz kabul edilmemiş davetler burada görünür.',
  },
  'team.invitations.expires': {
    az: 'Bitmə tarixi: {date}',
    ru: 'Действует до: {date}',
    tr: 'Son gün: {date}',
  },
  'team.revoke': {
    az: 'Geri çək',
    ru: 'Отозвать',
    tr: 'Geri çek',
  },
  'team.revoke_confirm': {
    az: 'Dəvət geri çəkilsin?',
    ru: 'Отозвать приглашение?',
    tr: 'Davet geri çekilsin mi?',
  },
  'team.revoke_yes': {
    az: 'Bəli, geri çək',
    ru: 'Да, отозвать',
    tr: 'Evet, geri çek',
  },
  'team.revoked': {
    az: 'Dəvət geri çəkildi.',
    ru: 'Приглашение отозвано.',
    tr: 'Davet geri çekildi.',
  },
  'team.loading': {
    az: 'Yüklənir…',
    ru: 'Загрузка…',
    tr: 'Yükleniyor…',
  },
  'team.error.required': {
    az: 'Bu sahə mütləqdir.',
    ru: 'Обязательное поле.',
    tr: 'Bu alan zorunlu.',
  },
  'team.error.phone_invalid': {
    az: 'Nömrəni +994501234567 formatında yazın.',
    ru: 'Введите номер в формате +994501234567.',
    tr: 'Numarayı +994501234567 biçiminde yazın.',
  },
  'team.error.too_long': {
    az: 'Mətn çox uzundur.',
    ru: 'Слишком длинный текст.',
    tr: 'Metin çok uzun.',
  },
  'team.error.not_found': {
    az: 'Seçim tapılmadı; siyahını yeniləyin.',
    ru: 'Значение не найдено; обновите список.',
    tr: 'Seçim bulunamadı; listeyi yenileyin.',
  },
  'team.error.inactive': {
    az: 'Bu seçim aktiv deyil.',
    ru: 'Этот вариант неактивен.',
    tr: 'Bu seçim etkin değil.',
  },
  'team.error.not_allowed': {
    az: 'Bu rol üçün bu sahə lazım deyil.',
    ru: 'Для этой роли это поле не нужно.',
    tr: 'Bu rol için bu alan gerekmiyor.',
  },
  'team.error.beyond_actor': {
    az: 'Yalnız öz filialınıza bağlaya bilərsiniz.',
    ru: 'Можно привязать только к своему филиалу.',
    tr: 'Yalnızca kendi şubenize bağlayabilirsiniz.',
  },
  'team.branch_own_only': {
    az: 'Biznes admini olmadığınız üçün yalnız öz filialınızı seçə bilərsiniz.',
    ru: 'Вы не администратор бизнеса, поэтому можно выбрать только свой филиал.',
    tr: 'İşletme admini olmadığınız için yalnızca kendi şubenizi seçebilirsiniz.',
  },
  'team.warehouse_own_only': {
    az: 'Biznes admini olmadığınız üçün yalnız öz anbarınızı seçə bilərsiniz.',
    ru: 'Вы не администратор бизнеса, поэтому можно выбрать только свой склад.',
    tr: 'İşletme admini olmadığınız için yalnızca kendi deponuzu seçebilirsiniz.',
  },
  'team.error.invalid': {
    az: 'Dəyər yanlışdır.',
    ru: 'Неверное значение.',
    tr: 'Değer geçersiz.',
  },
  'team.error.plan_limit': {
    az: 'Planınızdakı istifadəçi limiti dolub. Yer açmaq üçün dəvəti geri çəkin və ya planı yüksəldin.',
    ru: 'Лимит пользователей по тарифу исчерпан. Отзовите приглашение или повысьте тариф.',
    tr: 'Planınızdaki kullanıcı sınırı doldu. Yer açmak için bir daveti geri çekin veya planı yükseltin.',
  },
  // F2.8: özel rol düzenleyici (US-014). Taslak; az/ru/tr onayı platform sahibinde.
  'team.role.title': {
    az: 'Rollar',
    ru: 'Роли',
    tr: 'Roller',
  },
  'team.role.count': {
    az: '{count} rol',
    ru: '{count} ролей',
    tr: '{count} rol',
  },
  'team.role.create_open': {
    az: 'Şablondan yeni rol',
    ru: 'Новая роль из шаблона',
    tr: 'Şablondan yeni rol',
  },
  'team.role.badge_admin': {
    az: 'Admin',
    ru: 'Админ',
    tr: 'Admin',
  },
  'team.role.badge_custom': {
    az: 'Xüsusi',
    ru: 'Своя',
    tr: 'Özel',
  },
  'team.role.all_permissions': {
    az: 'Bütün icazələr',
    ru: 'Все права',
    tr: 'Tüm izinler',
  },
  'team.role.permission_count': {
    az: '{count} icazə',
    ru: 'Прав: {count}',
    tr: '{count} izin',
  },
  'team.role.edit': {
    az: 'Redaktə et',
    ru: 'Изменить',
    tr: 'Düzenle',
  },
  'team.role.create_title': {
    az: 'Şablondan yeni rol',
    ru: 'Новая роль из шаблона',
    tr: 'Şablondan yeni rol',
  },
  'team.role.edit_title': {
    az: 'Rolu redaktə et',
    ru: 'Изменить роль',
    tr: 'Rolü düzenle',
  },
  'team.role.editor_hint': {
    az: 'Rol yalnız bu şirkətdə istifadə olunur. İcazələri açıb-bağlayın.',
    ru: 'Роль действует только в этой компании. Включайте и отключайте права.',
    tr: 'Rol yalnızca bu işletmede kullanılır. İzinleri açıp kapatın.',
  },
  'team.role.field.template': {
    az: 'Şablon',
    ru: 'Шаблон',
    tr: 'Şablon',
  },
  'team.role.template_hint': {
    az: 'Ad və icazələr şablondan doldurulur.',
    ru: 'Название и права заполнятся из шаблона.',
    tr: 'Ad ve izinler şablondan doldurulur.',
  },
  'team.role.field.name': {
    az: 'Rolun adı',
    ru: 'Название роли',
    tr: 'Rol adı',
  },
  'team.role.name_hint': {
    az: 'Ad seçilmiş dildə saxlanılır.',
    ru: 'Название сохраняется на выбранном языке.',
    tr: 'Ad seçili dilde kaydedilir.',
  },
  'team.role.field.permissions': {
    az: 'İcazələr',
    ru: 'Права',
    tr: 'İzinler',
  },
  'team.role.permissions_hint': {
    az: 'Yalnız şirkətinizin növünə uyğun icazələr göstərilir.',
    ru: 'Показаны только права, подходящие вашему типу компании.',
    tr: 'Yalnızca işletme türünüze uygun izinler gösterilir.',
  },
  'team.role.not_grantable': {
    az: 'Bu icazə sizdə olmadığı üçün verə bilməzsiniz.',
    ru: 'Вы не можете выдать право, которого нет у вас.',
    tr: 'Sizde olmayan bir izni veremezsiniz.',
  },
  'team.role.scope.all': {
    az: 'Hamısı',
    ru: 'Все',
    tr: 'Tümü',
  },
  'team.role.scope.branch': {
    az: 'Öz filialı',
    ru: 'Свой филиал',
    tr: 'Kendi şubesi',
  },
  'team.role.scope.warehouse': {
    az: 'Öz anbarı',
    ru: 'Свой склад',
    tr: 'Kendi deposu',
  },
  'team.role.scope.assigned': {
    az: 'Təyin olunanlar',
    ru: 'Назначенные',
    tr: 'Atananlar',
  },
  'team.role.save': {
    az: 'Yadda saxla',
    ru: 'Сохранить',
    tr: 'Kaydet',
  },
  'team.role.created': {
    az: 'Rol yaradıldı.',
    ru: 'Роль создана.',
    tr: 'Rol oluşturuldu.',
  },
  'team.role.updated': {
    az: 'Rol yeniləndi.',
    ru: 'Роль обновлена.',
    tr: 'Rol güncellendi.',
  },
  'team.role.error.no_permissions': {
    az: 'Ən azı bir icazə seçin.',
    ru: 'Выберите хотя бы одно право.',
    tr: 'En az bir izin seçin.',
  },
  'team.role.error.scope_change_in_use': {
    az: 'Bu rol istifadədədir: filial, anbar və ya bölgə tələb edən icazələri dəyişmək olmaz. Yeni rol yaradın.',
    ru: 'Роль используется: нельзя менять права, требующие филиал, склад или регион. Создайте новую роль.',
    tr: 'Bu rol kullanımda: şube, depo veya bölge gerektiren izinler değiştirilemez. Yeni bir rol oluşturun.',
  },
  'team.role.error.beyond_actor': {
    az: 'Sizdə olmayan icazəni rola əlavə edə və ya belə rolu təyin edə bilməzsiniz.',
    ru: 'Нельзя добавить в роль право, которого нет у вас, или назначить такую роль.',
    tr: 'Sizde olmayan bir izni role ekleyemez veya böyle bir rolü atayamazsınız.',
  },
  'team.role.error.invalid': {
    az: 'İcazələrdən biri bu rol üçün uyğun deyil.',
    ru: 'Одно из прав не подходит для этой роли.',
    tr: 'İzinlerden biri bu rol için uygun değil.',
  },
  // F2.9b admin unvan ve rol şablonu ekranları (taslak çeviri, onay bekliyor).
  'shell.menu.role_templates': {
    az: 'Rol şablonları',
    ru: 'Шаблоны ролей',
    tr: 'Rol şablonları',
  },
  'shell.menu.job_titles': {
    az: 'Vəzifələr',
    ru: 'Должности',
    tr: 'Unvanlar',
  },
  'adminCatalog.eyebrow': {
    az: 'Ümumi kataloq',
    ru: 'Общий каталог',
    tr: 'Ortak katalog',
  },
  'adminCatalog.loading': {
    az: 'Yüklənir…',
    ru: 'Загрузка…',
    tr: 'Yükleniyor…',
  },
  'adminCatalog.cancel': {
    az: 'Ləğv et',
    ru: 'Отмена',
    tr: 'Vazgeç',
  },
  'adminCatalog.save': {
    az: 'Yadda saxla',
    ru: 'Сохранить',
    tr: 'Kaydet',
  },
  'adminCatalog.edit': {
    az: 'Düzəlt',
    ru: 'Изменить',
    tr: 'Düzenle',
  },
  'adminCatalog.choose': {
    az: 'Seçin',
    ru: 'Выберите',
    tr: 'Seçin',
  },
  'adminCatalog.count': {
    az: '{count} qeyd',
    ru: 'Записей: {count}',
    tr: '{count} kayıt',
  },
  'adminCatalog.permission_count': {
    az: '{count} icazə',
    ru: 'Прав: {count}',
    tr: '{count} izin',
  },
  'adminCatalog.code_hint': {
    az: 'Kiçik latın hərfləri, rəqəm və _ (məs. seller_cashier). Sonradan dəyişmir.',
    ru: 'Строчные латинские буквы, цифры и _ (напр. seller_cashier). Потом не меняется.',
    tr: 'Küçük Latin harfleri, rakam ve _ (ör. seller_cashier). Sonradan değişmez.',
  },
  'adminCatalog.code_locked': {
    az: 'Kod və istiqamət dəyişmir.',
    ru: 'Код и направление не меняются.',
    tr: 'Kod ve yetenek değişmez.',
  },
  'adminCatalog.name_hint': {
    az: 'Azərbaycan, rus və türk dilləri məcburidir; ingilis dili istəyə bağlıdır.',
    ru: 'Азербайджанский, русский и турецкий обязательны; английский — по желанию.',
    tr: 'Azerbaycanca, Rusça ve Türkçe zorunlu; İngilizce isteğe bağlı.',
  },
  'adminCatalog.field.name': {
    az: 'Ad',
    ru: 'Название',
    tr: 'Ad',
  },
  'adminCatalog.field.code': {
    az: 'Kod',
    ru: 'Код',
    tr: 'Kod',
  },
  'adminCatalog.field.capability': {
    az: 'İstiqamət',
    ru: 'Направление',
    tr: 'Yetenek',
  },
  'adminCatalog.field.permissions': {
    az: 'İcazələr',
    ru: 'Права',
    tr: 'İzinler',
  },
  'adminCatalog.field.template': {
    az: 'Rol şablonu',
    ru: 'Шаблон роли',
    tr: 'Rol şablonu',
  },
  'adminCatalog.lang.az': {
    az: 'Azərbaycanca',
    ru: 'Азербайджанский',
    tr: 'Azerbaycanca',
  },
  'adminCatalog.lang.ru': {
    az: 'Rusca',
    ru: 'Русский',
    tr: 'Rusça',
  },
  'adminCatalog.lang.tr': {
    az: 'Türkcə',
    ru: 'Турецкий',
    tr: 'Türkçe',
  },
  'adminCatalog.lang.en': {
    az: 'İngiliscə (istəyə bağlı)',
    ru: 'Английский (по желанию)',
    tr: 'İngilizce (isteğe bağlı)',
  },
  'adminCatalog.error.required': {
    az: 'Məcburi sahə.',
    ru: 'Обязательное поле.',
    tr: 'Zorunlu alan.',
  },
  'adminCatalog.error.too_long': {
    az: 'Çox uzundur.',
    ru: 'Слишком длинно.',
    tr: 'Çok uzun.',
  },
  'adminCatalog.error.invalid': {
    az: 'Yanlış dəyər.',
    ru: 'Неверное значение.',
    tr: 'Geçersiz değer.',
  },
  'adminCatalog.error.code_required': {
    az: 'Kodu daxil edin.',
    ru: 'Введите код.',
    tr: 'Kodu girin.',
  },
  'adminCatalog.error.code_invalid': {
    az: 'Kod yalnız kiçik latın hərfi ilə başlamalı, 3–63 simvol olmalıdır (a–z, 0–9, _).',
    ru: 'Код должен начинаться со строчной латинской буквы, 3–63 символа (a–z, 0–9, _).',
    tr: 'Kod küçük Latin harfiyle başlamalı, 3–63 karakter olmalı (a–z, 0–9, _).',
  },
  'adminCatalog.error.code_too_long': {
    az: 'Kod çox uzundur.',
    ru: 'Код слишком длинный.',
    tr: 'Kod çok uzun.',
  },
  'adminCatalog.error.no_permissions': {
    az: 'Ən azı bir icazə seçin.',
    ru: 'Выберите хотя бы одно право.',
    tr: 'En az bir izin seçin.',
  },
  'adminCatalog.capability.seller': {
    az: 'Topdançı',
    ru: 'Оптовик',
    tr: 'Toptancı',
  },
  'adminCatalog.capability.buyer': {
    az: 'Pərakəndəçi',
    ru: 'Розница',
    tr: 'Perakendeci',
  },
  'adminCatalog.scope.all': {
    az: 'Hamısı',
    ru: 'Все',
    tr: 'Tümü',
  },
  'adminCatalog.scope.branch': {
    az: 'Filial',
    ru: 'Филиал',
    tr: 'Şube',
  },
  'adminCatalog.scope.warehouse': {
    az: 'Anbar',
    ru: 'Склад',
    tr: 'Depo',
  },
  'adminCatalog.scope.assigned': {
    az: 'Təyin edilmiş',
    ru: 'Назначенные',
    tr: 'Atanmış',
  },
  'adminCatalog.failure.code_taken': {
    az: 'Bu kod artıq istifadə olunur.',
    ru: 'Этот код уже используется.',
    tr: 'Bu kod zaten kullanılıyor.',
  },
  'adminCatalog.failure.admin_template_locked': {
    az: 'Biznes admini şablonunun icazələri dəyişdirilə bilməz.',
    ru: 'Права шаблона администратора компании изменить нельзя.',
    tr: 'İşletme admini şablonunun izinleri değiştirilemez.',
  },
  'adminCatalog.failure.capability': {
    az: 'Seçim bu istiqamətə uyğun deyil.',
    ru: 'Выбор не подходит для этого направления.',
    tr: 'Seçim bu yeteneğe uygun değil.',
  },
  'adminCatalog.failure.in_use': {
    az: 'Bu vəzifə istifadədədir; silinə bilməz, yalnız deaktiv edilə bilər.',
    ru: 'Эта должность используется: удалить нельзя, можно только деактивировать.',
    tr: 'Bu unvan kullanımda; silinemez, yalnızca pasifleştirilebilir.',
  },
  'adminCatalog.failure.invalid': {
    az: 'Məlumatlardan biri yanlışdır.',
    ru: 'Одно из значений неверно.',
    tr: 'Bilgilerden biri geçersiz.',
  },
  'adminCatalog.template.title': {
    az: 'Rol şablonları',
    ru: 'Шаблоны ролей',
    tr: 'Rol şablonları',
  },
  'adminCatalog.template.description': {
    az: 'Yeni bizneslər rollarını bu şablonlardan alır. Şablonu dəyişmək mövcud rolları dəyişmir; adminlərə yeni versiya bildirişi gedir.',
    ru: 'Новые компании получают роли из этих шаблонов. Изменение шаблона не меняет существующие роли; администраторы получают уведомление о новой версии.',
    tr: 'Yeni işletmeler rollerini bu şablonlardan alır. Şablonu değiştirmek mevcut rolleri değiştirmez; adminlere yeni sürüm bildirimi gider.',
  },
  'adminCatalog.template.create_open': {
    az: 'Yeni şablon',
    ru: 'Новый шаблон',
    tr: 'Yeni şablon',
  },
  'adminCatalog.template.create_title': {
    az: 'Yeni rol şablonu',
    ru: 'Новый шаблон роли',
    tr: 'Yeni rol şablonu',
  },
  'adminCatalog.template.edit_title': {
    az: 'Şablonu düzəlt',
    ru: 'Изменить шаблон',
    tr: 'Şablonu düzenle',
  },
  'adminCatalog.template.editor_hint': {
    az: 'Yeni şablon bu istiqamətdəki bütün bizneslərə rol kimi əlavə olunur.',
    ru: 'Новый шаблон добавляется как роль всем компаниям этого направления.',
    tr: 'Yeni şablon bu yetenekteki tüm işletmelere rol olarak eklenir.',
  },
  'adminCatalog.template.permissions_hint': {
    az: 'Yalnız bu istiqamətə aid icazələr göstərilir.',
    ru: 'Показаны только права этого направления.',
    tr: 'Yalnızca bu yeteneğe ait izinler gösterilir.',
  },
  'adminCatalog.template.locked_badge': {
    az: 'Kilidli',
    ru: 'Заблокировано',
    tr: 'Kilitli',
  },
  'adminCatalog.template.locked_hint': {
    az: 'Biznes admini şablonunun icazələri dəyişmir; yalnız adı dəyişə bilərsiniz.',
    ru: 'Права шаблона администратора не меняются; можно изменить только название.',
    tr: 'İşletme admini şablonunun izinleri değişmez; yalnızca adını değiştirebilirsiniz.',
  },
  'adminCatalog.template.created': {
    az: 'Şablon yaradıldı və bizneslərə əlavə olundu.',
    ru: 'Шаблон создан и добавлен компаниям.',
    tr: 'Şablon oluşturuldu ve işletmelere eklendi.',
  },
  'adminCatalog.template.updated': {
    az: 'Şablon yadda saxlanıldı.',
    ru: 'Шаблон сохранён.',
    tr: 'Şablon kaydedildi.',
  },
  'adminCatalog.template.new_version': {
    az: 'Yeni versiya: v{version}. Bizneslərin rolları dəyişmədi; adminlərə bildiriş göndərilir.',
    ru: 'Новая версия: v{version}. Роли компаний не изменились; администраторам отправляется уведомление.',
    tr: 'Yeni sürüm: v{version}. İşletmelerin rolleri değişmedi; adminlere bildirim gönderiliyor.',
  },
  'adminCatalog.template.empty': {
    az: 'Şablon yoxdur.',
    ru: 'Шаблонов нет.',
    tr: 'Şablon yok.',
  },
  'adminCatalog.template.admin_badge': {
    az: 'Biznes admini',
    ru: 'Администратор компании',
    tr: 'İşletme admini',
  },
  'adminCatalog.template.version': {
    az: 'v{version}',
    ru: 'v{version}',
    tr: 'v{version}',
  },
  'adminCatalog.title.title': {
    az: 'Vəzifələr',
    ru: 'Должности',
    tr: 'Unvanlar',
  },
  'adminCatalog.title.description': {
    az: 'Aktiv vəzifələr bizneslərin komanda dəvəti ekranında seçilir. İstifadədə olan vəzifə silinmir, yalnız deaktiv edilir.',
    ru: 'Активные должности выбираются в окне приглашения в команду. Используемую должность нельзя удалить, только деактивировать.',
    tr: 'Aktif unvanlar işletmelerin ekip daveti ekranında seçilir. Kullanımdaki unvan silinmez, yalnızca pasifleştirilir.',
  },
  'adminCatalog.title.create_open': {
    az: 'Yeni vəzifə',
    ru: 'Новая должность',
    tr: 'Yeni unvan',
  },
  'adminCatalog.title.create_title': {
    az: 'Yeni vəzifə',
    ru: 'Новая должность',
    tr: 'Yeni unvan',
  },
  'adminCatalog.title.edit_title': {
    az: 'Vəzifəni düzəlt',
    ru: 'Изменить должность',
    tr: 'Unvanı düzenle',
  },
  'adminCatalog.title.editor_hint': {
    az: 'Vəzifə dəvət olunan şəxsə təklif olunan rolu şablondan alır.',
    ru: 'Должность берёт предлагаемую роль из шаблона.',
    tr: 'Unvan, davet edilen kişiye önerilen rolü şablondan alır.',
  },
  'adminCatalog.title.template_hint': {
    az: 'Yalnız eyni istiqamətin şablonları.',
    ru: 'Только шаблоны того же направления.',
    tr: 'Yalnızca aynı yeteneğin şablonları.',
  },
  'adminCatalog.title.created': {
    az: 'Vəzifə yaradıldı; dəvət ekranında görünür.',
    ru: 'Должность создана и видна в окне приглашения.',
    tr: 'Unvan oluşturuldu; davet ekranında görünür.',
  },
  'adminCatalog.title.updated': {
    az: 'Vəzifə yadda saxlanıldı.',
    ru: 'Должность сохранена.',
    tr: 'Unvan kaydedildi.',
  },
  'adminCatalog.title.activated': {
    az: 'Vəzifə aktiv edildi.',
    ru: 'Должность активирована.',
    tr: 'Unvan aktifleştirildi.',
  },
  'adminCatalog.title.deactivated': {
    az: 'Vəzifə deaktiv edildi; dəvət ekranında görünmür.',
    ru: 'Должность деактивирована и скрыта в окне приглашения.',
    tr: 'Unvan pasifleştirildi; davet ekranında görünmez.',
  },
  'adminCatalog.title.deleted': {
    az: 'Vəzifə silindi.',
    ru: 'Должность удалена.',
    tr: 'Unvan silindi.',
  },
  'adminCatalog.title.list_title': {
    az: 'Bütün vəzifələr',
    ru: 'Все должности',
    tr: 'Tüm unvanlar',
  },
  'adminCatalog.title.empty': {
    az: 'Vəzifə yoxdur.',
    ru: 'Должностей нет.',
    tr: 'Unvan yok.',
  },
  'adminCatalog.title.active': {
    az: 'Aktiv',
    ru: 'Активна',
    tr: 'Aktif',
  },
  'adminCatalog.title.inactive': {
    az: 'Deaktiv',
    ru: 'Неактивна',
    tr: 'Pasif',
  },
  'adminCatalog.title.in_use': {
    az: 'İstifadədə',
    ru: 'Используется',
    tr: 'Kullanımda',
  },
  'adminCatalog.title.in_use_hint': {
    az: 'İstifadədədir, silinə bilməz.',
    ru: 'Используется, удалить нельзя.',
    tr: 'Kullanımda, silinemez.',
  },
  'adminCatalog.title.delete_confirm': {
    az: 'Silinsin?',
    ru: 'Удалить?',
    tr: 'Silinsin mi?',
  },
  'adminCatalog.title.delete_yes': {
    az: 'Bəli, sil',
    ru: 'Да, удалить',
    tr: 'Evet, sil',
  },
  'adminCatalog.title.deactivate': {
    az: 'Deaktiv et',
    ru: 'Деактивировать',
    tr: 'Pasifleştir',
  },
  'adminCatalog.title.activate': {
    az: 'Aktiv et',
    ru: 'Активировать',
    tr: 'Aktifleştir',
  },
  'adminCatalog.title.delete': {
    az: 'Sil',
    ru: 'Удалить',
    tr: 'Sil',
  },
  // F2.11b: perakendeci dizini (web + mobil).
  'directory.title': {
    az: 'Pərakəndəçi tap',
    ru: 'Поиск розничных точек',
    tr: 'Perakendeci bul',
  },
  'directory.description': {
    az: 'Bölgənizdəki pərakəndəçiləri tapın. Yalnız pərakəndəçinin açıq saxladığı məlumatlar görünür.',
    ru: 'Найдите розничные точки в вашем регионе. Видны только данные, которые розничная точка сделала открытыми.',
    tr: 'Bölgenizdeki perakendecileri bulun. Yalnızca perakendecinin açık bıraktığı bilgiler görünür.',
  },
  'directory.mode.filter': {
    az: 'Süzgəclə axtar',
    ru: 'Поиск с фильтрами',
    tr: 'Filtreyle ara',
  },
  'directory.mode.exact': {
    az: 'Telefon və ya VÖEN ilə tap',
    ru: 'Найти по телефону или VÖEN',
    tr: 'Telefon veya VÖEN ile bul',
  },
  'directory.filter.q': {
    az: 'Ad',
    ru: 'Название',
    tr: 'Ünvan',
  },
  'directory.filter.q_placeholder': {
    az: 'Məsələn, Market',
    ru: 'Например, Маркет',
    tr: 'Örneğin, Market',
  },
  'directory.filter.region': {
    az: 'Şəhər / rayon',
    ru: 'Город / район',
    tr: 'Şehir / ilçe',
  },
  'directory.filter.region_default': {
    az: 'Xidmət bölgələrim',
    ru: 'Мои регионы обслуживания',
    tr: 'Hizmet bölgelerim',
  },
  'directory.filter.activity': {
    az: 'Fəaliyyət sahəsi',
    ru: 'Вид деятельности',
    tr: 'Faaliyet alanı',
  },
  'directory.filter.activity_all': {
    az: 'Hamısı',
    ru: 'Все',
    tr: 'Tümü',
  },
  'directory.filter.verified': {
    az: 'Yalnız təsdiqlənmiş',
    ru: 'Только подтверждённые',
    tr: 'Yalnızca doğrulanmış',
  },
  'directory.verified': {
    az: 'Təsdiqlənib',
    ru: 'Подтверждено',
    tr: 'Doğrulandı',
  },
  'directory.field.businessPhone': {
    az: 'Biznes telefonu',
    ru: 'Рабочий телефон',
    tr: 'İşletme telefonu',
  },
  'directory.field.personalPhone': {
    az: 'Şəxsi telefon',
    ru: 'Личный телефон',
    tr: 'Kişisel telefon',
  },
  'directory.field.email': {
    az: 'E-poçt',
    ru: 'Эл. почта',
    tr: 'E-posta',
  },
  'directory.field.voen': {
    az: 'VÖEN',
    ru: 'VÖEN',
    tr: 'VÖEN',
  },
  'directory.field.contactName': {
    az: 'Səlahiyyətli şəxs',
    ru: 'Контактное лицо',
    tr: 'Yetkili',
  },
  'directory.field.addressLine': {
    az: 'Ünvan',
    ru: 'Адрес',
    tr: 'Adres',
  },
  'directory.hidden_fields': {
    az: 'Digər məlumatları pərakəndəçi gizli saxlayıb.',
    ru: 'Остальные данные розничная точка скрыла.',
    tr: 'Diğer bilgileri perakendeci gizli tutuyor.',
  },
  'directory.more': {
    az: 'Daha çox',
    ru: 'Показать ещё',
    tr: 'Daha fazla',
  },
  'directory.loading': {
    az: 'Yüklənir…',
    ru: 'Загрузка…',
    tr: 'Yükleniyor…',
  },
  'directory.retry': {
    az: 'Yenidən cəhd et',
    ru: 'Повторить',
    tr: 'Yeniden dene',
  },
  'directory.rate_limited': {
    az: 'Çox sayda axtarış etdiniz. {seconds} saniyə sonra yenidən cəhd edin.',
    ru: 'Слишком много запросов. Повторите через {seconds} сек.',
    tr: 'Çok fazla arama yaptınız. {seconds} saniye sonra yeniden deneyin.',
  },
  'directory.empty.no_service_areas_title': {
    az: 'Xidmət bölgəsi seçilməyib',
    ru: 'Регионы обслуживания не выбраны',
    tr: 'Hizmet bölgesi seçilmemiş',
  },
  'directory.empty.no_service_areas': {
    az: 'Süzgəcsiz axtarış xidmət bölgələrinizdə aparılır. Əvvəlcə parametrlərdə bölgə əlavə edin və ya yuxarıda şəhər seçin.',
    ru: 'Поиск без фильтров идёт по вашим регионам обслуживания. Добавьте регион в настройках или выберите город выше.',
    tr: 'Filtresiz arama hizmet bölgelerinizde yapılır. Önce ayarlardan bölge ekleyin veya yukarıdan şehir seçin.',
  },
  'directory.empty.go_settings': {
    az: 'Parametrlərə keç',
    ru: 'Перейти в настройки',
    tr: 'Ayarlara git',
  },
  'directory.empty.no_regions_title': {
    az: 'Sizə bölgə təyin edilməyib',
    ru: 'Вам не назначены регионы',
    tr: 'Size bölge atanmamış',
  },
  'directory.empty.no_assigned_regions': {
    az: 'Dizin yalnız sizə təyin edilmiş bölgələri göstərir. İşletmə adminindən bölgə təyin etməsini xahiş edin.',
    ru: 'Каталог показывает только назначенные вам регионы. Попросите администратора назначить регион.',
    tr: 'Dizin yalnızca size atanmış bölgeleri gösterir. İşletme admininden bölge atamasını isteyin.',
  },
  'directory.empty.none_title': {
    az: 'Nəticə yoxdur',
    ru: 'Ничего не найдено',
    tr: 'Sonuç yok',
  },
  'directory.empty.none': {
    az: 'Süzgəcləri dəyişib yenidən yoxlayın.',
    ru: 'Измените фильтры и попробуйте снова.',
    tr: 'Filtreleri değiştirip yeniden deneyin.',
  },
  'directory.exact.label': {
    az: 'Tam telefon nömrəsi və ya VÖEN',
    ru: 'Полный номер телефона или VÖEN',
    tr: 'Tam telefon numarası veya VÖEN',
  },
  'directory.exact.hint': {
    az: 'Telefon +994 ilə, VÖEN 10 rəqəmlə. Dizində görünməyən pərakəndəçi də tapılır.',
    ru: 'Телефон с +994, VÖEN из 10 цифр. Находит и скрытые из каталога точки.',
    tr: 'Telefon +994 ile, VÖEN 10 haneyle. Dizinde görünmeyen perakendeci de bulunur.',
  },
  'directory.exact.invalid': {
    az: 'Tam nömrə (+994…) və ya 10 rəqəmli VÖEN yazın.',
    ru: 'Введите полный номер (+994…) или VÖEN из 10 цифр.',
    tr: 'Tam numara (+994…) veya 10 haneli VÖEN yazın.',
  },
  'directory.exact.submit': {
    az: 'Tap',
    ru: 'Найти',
    tr: 'Bul',
  },
  'directory.exact.none': {
    az: 'Bu nömrə və ya VÖEN ilə pərakəndəçi tapılmadı.',
    ru: 'Розничная точка с таким номером или VÖEN не найдена.',
    tr: 'Bu numara veya VÖEN ile perakendeci bulunamadı.',
  },
  'directory.mobile.back': {
    az: 'Geri',
    ru: 'Назад',
    tr: 'Geri',
  },
  'directory.mobile.search_placeholder': {
    az: 'Ad ilə axtar',
    ru: 'Поиск по названию',
    tr: 'Ünvana göre ara',
  },
  'directory.mobile.filters': {
    az: 'Süzgəclər',
    ru: 'Фильтры',
    tr: 'Filtreler',
  },
  'directory.mobile.apply': {
    az: 'Tətbiq et',
    ru: 'Применить',
    tr: 'Uygula',
  },
  'directory.mobile.clear': {
    az: 'Təmizlə',
    ru: 'Сбросить',
    tr: 'Temizle',
  },
  'connections.relation.pending': {
    az: 'Sorğu göndərilib · cavab gözlənilir',
    ru: 'Запрос отправлен · ожидается ответ',
    tr: 'İstek gönderildi · yanıt bekleniyor',
  },
  'connections.relation.active': {
    az: 'Bağlantı aktivdir',
    ru: 'Связь активна',
    tr: 'Bağlantı aktif',
  },
  'connections.relation.blocked': {
    az: 'Bu müəssisə sorğu qəbul etmir',
    ru: 'Это предприятие не принимает запросы',
    tr: 'Bu işletme istek kabul etmiyor',
  },
  'connections.relation.cooldown': {
    az: 'Yeni sorğu {date} tarixindən sonra göndərilə bilər',
    ru: 'Новый запрос можно отправить после {date}',
    tr: 'Yeni istek {date} tarihinden sonra gönderilebilir',
  },
  'connections.relation.unavailable': {
    az: 'Hazırda sorğu göndərilə bilməz',
    ru: 'Сейчас запрос отправить нельзя',
    tr: 'Şu anda istek gönderilemez',
  },
  'connections.send.open': {
    az: 'Bağlantı sorğusu göndər',
    ru: 'Отправить запрос на связь',
    tr: 'Bağlantı isteği gönder',
  },
  'connections.send.title': {
    az: 'Bağlantı sorğusu',
    ru: 'Запрос на связь',
    tr: 'Bağlantı isteği',
  },
  'connections.send.description': {
    az: 'Sorğu {name} müəssisəsinin adminlərinə bildiriş kimi gedəcək.',
    ru: 'Запрос придёт администраторам предприятия {name} в виде уведомления.',
    tr: 'İstek, {name} işletmesinin yöneticilerine bildirim olarak gidecek.',
  },
  'connections.send.message': {
    az: 'Mesaj (istəyə bağlı)',
    ru: 'Сообщение (необязательно)',
    tr: 'Mesaj (isteğe bağlı)',
  },
  'connections.send.message_placeholder': {
    az: 'Şirkətinizi qısa təqdim edin',
    ru: 'Кратко представьте вашу компанию',
    tr: 'Şirketinizi kısaca tanıtın',
  },
  'connections.send.message_count': {
    az: '{count} / {max}',
    ru: '{count} / {max}',
    tr: '{count} / {max}',
  },
  'connections.send.term': {
    az: 'Təklif olunan ödəniş möhləti, gün (istəyə bağlı)',
    ru: 'Предлагаемая отсрочка платежа, дней (необязательно)',
    tr: 'Önerilen ödeme vadesi, gün (isteğe bağlı)',
  },
  'connections.send.term_hint': {
    az: '0 ilə {max} gün arasında',
    ru: 'От 0 до {max} дней',
    tr: '0 ile {max} gün arası',
  },
  'connections.send.term_invalid': {
    az: '0 ilə {max} arasında tam ədəd yazın.',
    ru: 'Введите целое число от 0 до {max}.',
    tr: '0 ile {max} arasında tam sayı girin.',
  },
  'connections.send.submit': {
    az: 'Sorğunu göndər',
    ru: 'Отправить запрос',
    tr: 'İsteği gönder',
  },
  'connections.send.sending': {
    az: 'Göndərilir…',
    ru: 'Отправка…',
    tr: 'Gönderiliyor…',
  },
  'connections.send.close': {
    az: 'Bağla',
    ru: 'Закрыть',
    tr: 'Kapat',
  },
  'connections.send.success_title': {
    az: 'Sorğu göndərildi',
    ru: 'Запрос отправлен',
    tr: 'İstek gönderildi',
  },
  'connections.send.success_body': {
    az: '{name} cavab verənədək sorğunun vəziyyətini «Göndərilən sorğular» bölməsində izləyə bilərsiniz.',
    ru: 'Пока {name} не ответит, статус запроса можно отслеживать в разделе «Отправленные запросы».',
    tr: '{name} yanıt verene kadar isteğin durumunu «Gönderilen istekler» bölümünden izleyebilirsiniz.',
  },
  'connections.send.go_requests': {
    az: 'Sorğulara bax',
    ru: 'К запросам',
    tr: 'İsteklere git',
  },
  'connections.error.CONNECTION_REQUEST_ALREADY_PENDING': {
    az: 'Bu müəssisəyə artıq sorğu göndərilib, cavab gözlənilir.',
    ru: 'Этому предприятию уже отправлен запрос, ожидается ответ.',
    tr: 'Bu işletmeye zaten istek gönderildi, yanıt bekleniyor.',
  },
  'connections.error.CONNECTION_ALREADY_ACTIVE': {
    az: 'Bu müəssisə ilə artıq bağlısınız.',
    ru: 'Вы уже связаны с этим предприятием.',
    tr: 'Bu işletmeyle zaten bağlısınız.',
  },
  'connections.error.CONNECTION_BLOCKED': {
    az: 'Bu müəssisə sorğu qəbul etmir.',
    ru: 'Это предприятие не принимает запросы.',
    tr: 'Bu işletme istek kabul etmiyor.',
  },
  'connections.error.CONNECTION_COOLDOWN_ACTIVE': {
    az: 'Bu müəssisəyə yeni sorğunu {date} tarixindən sonra göndərə bilərsiniz.',
    ru: 'Новый запрос этому предприятию можно отправить после {date}.',
    tr: 'Bu işletmeye yeni isteği {date} tarihinden sonra gönderebilirsiniz.',
  },
  'connections.error.quota_hours': {
    az: 'Bugünkü sorğu limitiniz doldu. Yeni sorğunu {hours} saat {minutes} dəqiqə sonra göndərə bilərsiniz.',
    ru: 'Дневной лимит запросов исчерпан. Новый запрос можно отправить через {hours} ч {minutes} мин.',
    tr: 'Bugünkü istek sınırınız doldu. Yeni isteği {hours} saat {minutes} dakika sonra gönderebilirsiniz.',
  },
  'connections.error.quota_minutes': {
    az: 'Bugünkü sorğu limitiniz doldu. Yeni sorğunu {minutes} dəqiqə sonra göndərə bilərsiniz.',
    ru: 'Дневной лимит запросов исчерпан. Новый запрос можно отправить через {minutes} мин.',
    tr: 'Bugünkü istek sınırınız doldu. Yeni isteği {minutes} dakika sonra gönderebilirsiniz.',
  },
  'connections.error.SUBSCRIPTION_READ_ONLY': {
    az: 'Abunəliyiniz yalnız oxuma rejimindədir. Sorğu göndərmək üçün abunəliyi yeniləyin.',
    ru: 'Подписка в режиме только для чтения. Чтобы отправлять запросы, продлите подписку.',
    tr: 'Aboneliğiniz yalnızca okuma modunda. İstek göndermek için aboneliği yenileyin.',
  },
  'connections.error.NOT_FOUND': {
    az: 'Bu müəssisə hazırda sorğu qəbul edə bilmir.',
    ru: 'Сейчас это предприятие не может принимать запросы.',
    tr: 'Bu işletme şu anda istek alamıyor.',
  },
  'connections.status.pending': {
    az: 'Gözləyir',
    ru: 'Ожидает',
    tr: 'Bekliyor',
  },
  'connections.status.accepted': {
    az: 'Qəbul edildi',
    ru: 'Принят',
    tr: 'Kabul edildi',
  },
  'connections.status.rejected': {
    az: 'Rədd edildi',
    ru: 'Отклонён',
    tr: 'Reddedildi',
  },
  'connections.status.expired': {
    az: 'Müddəti bitdi',
    ru: 'Истёк',
    tr: 'Süresi doldu',
  },
  'connections.status.withdrawn': {
    az: 'Geri çəkildi',
    ru: 'Отозван',
    tr: 'Geri çekildi',
  },
  'connections.outgoing.title': {
    az: 'Göndərilən sorğular',
    ru: 'Отправленные запросы',
    tr: 'Gönderilen istekler',
  },
  'connections.outgoing.description': {
    az: 'Pərakəndəçilərə göndərdiyiniz bağlantı sorğuları, yenidən köhnəyə.',
    ru: 'Запросы на связь, отправленные розничным точкам, от новых к старым.',
    tr: 'Perakendecilere gönderdiğiniz bağlantı istekleri, yeniden eskiye.',
  },
  'connections.outgoing.filter_label': {
    az: 'Vəziyyət',
    ru: 'Статус',
    tr: 'Durum',
  },
  'connections.outgoing.filter_all': {
    az: 'Hamısı',
    ru: 'Все',
    tr: 'Tümü',
  },
  'connections.outgoing.sent_at': {
    az: 'Göndərilib: {date}',
    ru: 'Отправлен: {date}',
    tr: 'Gönderildi: {date}',
  },
  'connections.outgoing.expires_at': {
    az: 'Cavab üçün son tarix: {date}',
    ru: 'Ответить до: {date}',
    tr: 'Son yanıt tarihi: {date}',
  },
  'connections.outgoing.term': {
    az: 'Təklif olunan möhlət: {days} gün',
    ru: 'Предложенная отсрочка: {days} дн.',
    tr: 'Önerilen vade: {days} gün',
  },
  'connections.outgoing.closed_business': {
    az: 'Müəssisə artıq sorğu qəbul etmir',
    ru: 'Предприятие больше не принимает запросы',
    tr: 'İşletme artık istek almıyor',
  },
  'connections.outgoing.empty_title': {
    az: 'Hələ sorğu yoxdur',
    ru: 'Запросов пока нет',
    tr: 'Henüz istek yok',
  },
  'connections.outgoing.empty': {
    az: 'Dizində pərakəndəçi tapın və bağlantı sorğusu göndərin.',
    ru: 'Найдите розничную точку в каталоге и отправьте запрос на связь.',
    tr: 'Dizinde perakendeci bulun ve bağlantı isteği gönderin.',
  },
  'connections.outgoing.empty_filtered': {
    az: 'Bu vəziyyətdə sorğu yoxdur.',
    ru: 'Запросов с таким статусом нет.',
    tr: 'Bu durumda istek yok.',
  },
  'connections.outgoing.go_directory': {
    az: 'Pərakəndəçi tap',
    ru: 'Найти розничную точку',
    tr: 'Perakendeci bul',
  },
  'connections.outgoing.more': {
    az: 'Daha çox',
    ru: 'Показать ещё',
    tr: 'Daha fazla',
  },
  'connections.outgoing.loading': {
    az: 'Yüklənir…',
    ru: 'Загрузка…',
    tr: 'Yükleniyor…',
  },
  'connections.outgoing.retry': {
    az: 'Yenidən cəhd et',
    ru: 'Повторить',
    tr: 'Yeniden dene',
  },
  'connections.outgoing.no_access': {
    az: 'Bu səhifəni görmək üçün icazəniz yoxdur.',
    ru: 'У вас нет доступа к этой странице.',
    tr: 'Bu sayfayı görme izniniz yok.',
  },
  'connections.mobile.back': {
    az: 'Geri',
    ru: 'Назад',
    tr: 'Geri',
  },
  // F2.13b: gelen istekler, bloklananlar, onay pencereleri, geri çekme.
  'connections.error.IDEMPOTENCY_CONFLICT': {
    az: 'Sorğu artıq göndərilmiş ola bilər. Sorğular siyahısını yoxlayın.',
    ru: 'Запрос, возможно, уже отправлен. Проверьте список запросов.',
    tr: 'İstek zaten gönderilmiş olabilir. İstekler listesini kontrol edin.',
  },
  'connections.respond_error.CONNECTION_REQUEST_EXPIRED': {
    az: 'Bu sorğunun müddəti bitib. Siyahı yeniləndi.',
    ru: 'Срок действия этого запроса истёк. Список обновлён.',
    tr: 'Bu isteğin süresi doldu. Liste yenilendi.',
  },
  'connections.respond_error.INVALID_STATE_TRANSITION': {
    az: 'Bu sorğu artıq cavablandırılıb və ya geri çəkilib. Siyahı yeniləndi.',
    ru: 'На этот запрос уже ответили или он отозван. Список обновлён.',
    tr: 'Bu istek zaten yanıtlandı ya da geri çekildi. Liste yenilendi.',
  },
  'connections.respond_error.CONNECTION_ALREADY_ACTIVE': {
    az: 'Bu topdançı ilə artıq aktiv bağlantınız var.',
    ru: 'С этим поставщиком уже есть активная связь.',
    tr: 'Bu toptancıyla zaten aktif bağlantınız var.',
  },
  'connections.respond_error.NOT_FOUND': {
    az: 'Sorğu tapılmadı və ya artıq sizə aid deyil. Siyahı yeniləndi.',
    ru: 'Запрос не найден или больше вам недоступен. Список обновлён.',
    tr: 'İstek bulunamadı ya da artık size ait değil. Liste yenilendi.',
  },
  'connections.incoming.title': {
    az: 'Gələn sorğular',
    ru: 'Входящие запросы',
    tr: 'Gelen istekler',
  },
  'connections.incoming.description': {
    az: 'Sizinlə işləmək istəyən topdançılar. Qəbul etdikdən sonra onların məhsullarını görəcəksiniz.',
    ru: 'Поставщики, которые хотят с вами работать. После принятия вы увидите их товары.',
    tr: 'Sizinle çalışmak isteyen toptancılar. Kabul ettikten sonra ürünlerini göreceksiniz.',
  },
  'connections.incoming.tabs_label': {
    az: 'Sorğu bölmələri',
    ru: 'Разделы запросов',
    tr: 'İstek bölümleri',
  },
  'connections.incoming.tab_incoming': {
    az: 'Gələn sorğular',
    ru: 'Входящие',
    tr: 'Gelen istekler',
  },
  'connections.incoming.tab_blocked': {
    az: 'Bloklananlar',
    ru: 'Заблокированные',
    tr: 'Engellenenler',
  },
  'connections.incoming.no_description': {
    az: 'Topdançı tanıtım mətni əlavə etməyib.',
    ru: 'Поставщик не добавил описание.',
    tr: 'Toptancı tanıtım metni eklememiş.',
  },
  'connections.incoming.message': {
    az: 'Mesaj',
    ru: 'Сообщение',
    tr: 'Mesaj',
  },
  'connections.incoming.term': {
    az: 'Təklif olunan ödəniş müddəti:',
    ru: 'Предложенная отсрочка:',
    tr: 'Önerilen vade:',
  },
  'connections.incoming.term_none': {
    az: 'göstərilməyib',
    ru: 'не указана',
    tr: 'belirtilmemiş',
  },
  'connections.incoming.term_days': {
    az: '{days} gün',
    ru: '{days} дн.',
    tr: '{days} gün',
  },
  'connections.incoming.expires': {
    az: 'Son cavab tarixi:',
    ru: 'Ответить до:',
    tr: 'Son yanıt tarihi:',
  },
  'connections.incoming.accept': {
    az: 'Qəbul et',
    ru: 'Принять',
    tr: 'Kabul et',
  },
  'connections.incoming.reject': {
    az: 'Rədd et',
    ru: 'Отклонить',
    tr: 'Reddet',
  },
  'connections.incoming.block': {
    az: 'Blokla',
    ru: 'Заблокировать',
    tr: 'Engelle',
  },
  'connections.incoming.empty_title': {
    az: 'Gözləyən sorğu yoxdur',
    ru: 'Нет ожидающих запросов',
    tr: 'Bekleyen istek yok',
  },
  'connections.incoming.empty': {
    az: 'Topdançı sizə bağlantı sorğusu göndərəndə burada görünəcək.',
    ru: 'Когда поставщик отправит вам запрос на связь, он появится здесь.',
    tr: 'Bir toptancı size bağlantı isteği gönderdiğinde burada görünür.',
  },
  'connections.blocked.empty_title': {
    az: 'Bloklanan topdançı yoxdur',
    ru: 'Нет заблокированных поставщиков',
    tr: 'Engellenen toptancı yok',
  },
  'connections.blocked.empty': {
    az: 'Blokladığınız topdançılar sizə sorğu göndərə bilmir və burada görünür.',
    ru: 'Заблокированные поставщики не могут отправлять вам запросы и отображаются здесь.',
    tr: 'Engellediğiniz toptancılar size istek gönderemez ve burada görünür.',
  },
  'connections.blocked.since': {
    az: '{date} tarixindən bloklanıb',
    ru: 'Заблокирован с {date}',
    tr: '{date} tarihinden beri engelli',
  },
  'connections.blocked.unblock': {
    az: 'Bloku götür',
    ru: 'Разблокировать',
    tr: 'Engeli kaldır',
  },
  'connections.outgoing.withdraw': {
    az: 'Geri çək',
    ru: 'Отозвать',
    tr: 'Geri çek',
  },
  'connections.confirm.cancel': {
    az: 'Bağla',
    ru: 'Закрыть',
    tr: 'Kapat',
  },
  'connections.confirm.working': {
    az: 'Göndərilir…',
    ru: 'Отправка…',
    tr: 'Gönderiliyor…',
  },
  'connections.confirm.accept.eyebrow': {
    az: 'Sorğunu qəbul et',
    ru: 'Принять запрос',
    tr: 'İsteği kabul et',
  },
  'connections.confirm.accept.title': {
    az: '{name} ilə bağlantı qurulsun?',
    ru: 'Установить связь с {name}?',
    tr: '{name} ile bağlantı kurulsun mu?',
  },
  'connections.confirm.accept.point_1': {
    az: 'Bu topdançı çatdırılma və əlaqə məlumatlarınızı görəcək.',
    ru: 'Этот поставщик увидит ваши данные доставки и контакты.',
    tr: 'Bu toptancı teslimat ve iletişim bilgilerinizi görecek.',
  },
  'connections.confirm.accept.point_2': {
    az: 'Siz onun məhsullarını və sizə təyin etdiyi qiymətləri görəcəksiniz.',
    ru: 'Вы увидите его товары и назначенные вам цены.',
    tr: 'Onun ürünlerini ve size atadığı fiyatları göreceksiniz.',
  },
  'connections.confirm.accept.point_3': {
    az: 'Bağlantını istənilən vaxt bitirə və ya topdançını bloklaya bilərsiniz.',
    ru: 'Вы можете в любой момент прекратить связь или заблокировать поставщика.',
    tr: 'Bağlantıyı istediğiniz zaman bitirebilir ya da toptancıyı engelleyebilirsiniz.',
  },
  'connections.confirm.accept.submit': {
    az: 'Razıyam, qəbul et',
    ru: 'Согласен, принять',
    tr: 'Onaylıyorum, kabul et',
  },
  'connections.confirm.reject.eyebrow': {
    az: 'Sorğunu rədd et',
    ru: 'Отклонить запрос',
    tr: 'İsteği reddet',
  },
  'connections.confirm.reject.title': {
    az: '{name} sorğusu rədd edilsin?',
    ru: 'Отклонить запрос от {name}?',
    tr: '{name} isteği reddedilsin mi?',
  },
  'connections.confirm.reject.point_1': {
    az: 'Sorğu siyahınızdan çıxacaq; topdançıya bildiriş gedəcək.',
    ru: 'Запрос исчезнет из списка; поставщик получит уведомление.',
    tr: 'İstek listenizden kalkar; toptancıya bildirim gider.',
  },
  'connections.confirm.reject.point_2': {
    az: 'Topdançı bir müddət sizə yeni sorğu göndərə bilməyəcək.',
    ru: 'Некоторое время поставщик не сможет отправить вам новый запрос.',
    tr: 'Toptancı bir süre size yeni istek gönderemez.',
  },
  'connections.confirm.reject.submit': {
    az: 'Rədd et',
    ru: 'Отклонить',
    tr: 'Reddet',
  },
  'connections.confirm.block.eyebrow': {
    az: 'Topdançını blokla',
    ru: 'Заблокировать поставщика',
    tr: 'Toptancıyı engelle',
  },
  'connections.confirm.block.title': {
    az: '{name} bloklansın?',
    ru: 'Заблокировать {name}?',
    tr: '{name} engellensin mi?',
  },
  'connections.confirm.block.point_1': {
    az: 'Gözləyən sorğusu rədd ediləcək.',
    ru: 'Ожидающий запрос будет отклонён.',
    tr: 'Bekleyen isteği reddedilir.',
  },
  'connections.confirm.block.point_2': {
    az: 'Aktiv bağlantı varsa bitəcək.',
    ru: 'Активная связь, если есть, будет завершена.',
    tr: 'Aktif bağlantı varsa sona erer.',
  },
  'connections.confirm.block.point_3': {
    az: 'Bloku götürənə qədər sizə sorğu göndərə bilməyəcək.',
    ru: 'Пока вы не снимете блокировку, он не сможет отправлять вам запросы.',
    tr: 'Engeli kaldırana kadar size istek gönderemez.',
  },
  'connections.confirm.block.submit': {
    az: 'Blokla',
    ru: 'Заблокировать',
    tr: 'Engelle',
  },
  'connections.confirm.unblock.eyebrow': {
    az: 'Bloku götür',
    ru: 'Снять блокировку',
    tr: 'Engeli kaldır',
  },
  'connections.confirm.unblock.title': {
    az: '{name} üçün blok götürülsün?',
    ru: 'Разблокировать {name}?',
    tr: '{name} için engel kaldırılsın mı?',
  },
  'connections.confirm.unblock.point_1': {
    az: 'Topdançı yenidən sizə sorğu göndərə biləcək (gözləmə müddəti qaydaları ilə).',
    ru: 'Поставщик снова сможет отправлять вам запросы (с учётом периода ожидания).',
    tr: 'Toptancı size yeniden istek gönderebilir (bekleme süresi kurallarıyla).',
  },
  'connections.confirm.unblock.submit': {
    az: 'Bloku götür',
    ru: 'Разблокировать',
    tr: 'Engeli kaldır',
  },
  'connections.confirm.withdraw.eyebrow': {
    az: 'Sorğunu geri çək',
    ru: 'Отозвать запрос',
    tr: 'İsteği geri çek',
  },
  'connections.confirm.withdraw.title': {
    az: '{name} üçün sorğu geri çəkilsin?',
    ru: 'Отозвать запрос для {name}?',
    tr: '{name} için istek geri çekilsin mi?',
  },
  'connections.confirm.withdraw.point_1': {
    az: 'Sorğu pərakəndəçinin siyahısından çıxacaq. İstəsəniz sonra yenidən göndərə bilərsiniz.',
    ru: 'Запрос исчезнет у розничной точки. При желании вы сможете отправить его снова.',
    tr: 'İstek perakendecinin listesinden kalkar. İsterseniz sonra yeniden gönderebilirsiniz.',
  },
  'connections.confirm.withdraw.submit': {
    az: 'Geri çək',
    ru: 'Отозвать',
    tr: 'Geri çek',
  },
  'customers.title': {
    az: 'Müştərilərim',
    ru: 'Мои клиенты',
    tr: 'Müşterilerim',
  },
  'customers.description': {
    az: 'Bağlı pərakəndəçilər və onların şərtləri: kredit limiti, ödəniş müddəti və təmsilçi.',
    ru: 'Подключённые розничные точки и их условия: кредитный лимит, отсрочка платежа и представитель.',
    tr: 'Bağlı perakendeciler ve koşulları: kredi limiti, ödeme vadesi ve temsilci.',
  },
  'customers.tabs_label': {
    az: 'Bağlantı vəziyyəti',
    ru: 'Статус связи',
    tr: 'Bağlantı durumu',
  },
  'customers.tab.active': {
    az: 'Aktiv',
    ru: 'Активные',
    tr: 'Aktif',
  },
  'customers.tab.cancelled': {
    az: 'Ləğv edilib',
    ru: 'Отменённые',
    tr: 'İptal edilmiş',
  },
  'customers.no_access': {
    az: 'Müştəriləri görmək üçün icazəniz yoxdur.',
    ru: 'У вас нет доступа к списку клиентов.',
    tr: 'Müşterileri görme izniniz yok.',
  },
  'customers.go_directory': {
    az: 'Pərakəndəçi tap',
    ru: 'Найти розничную точку',
    tr: 'Perakendeci bul',
  },
  'customers.retry': {
    az: 'Yenidən cəhd et',
    ru: 'Повторить',
    tr: 'Yeniden dene',
  },
  'customers.empty_title': {
    az: 'Hələ müştəri yoxdur',
    ru: 'Клиентов пока нет',
    tr: 'Henüz müşteri yok',
  },
  'customers.empty_active': {
    az: 'Pərakəndəçi sorğunuzu qəbul edəndə burada görünəcək.',
    ru: 'Розничная точка появится здесь, когда примет ваш запрос.',
    tr: 'Perakendeci isteğinizi kabul edince burada görünür.',
  },
  'customers.empty_cancelled': {
    az: 'Ləğv edilmiş bağlantı yoxdur.',
    ru: 'Отменённых связей нет.',
    tr: 'İptal edilmiş bağlantı yok.',
  },
  'customers.loading': {
    az: 'Yüklənir…',
    ru: 'Загрузка…',
    tr: 'Yükleniyor…',
  },
  'customers.more': {
    az: 'Daha çox göstər',
    ru: 'Показать ещё',
    tr: 'Daha fazla göster',
  },
  'customers.closed_business': {
    az: 'Bağlanmış müəssisə',
    ru: 'Закрытое предприятие',
    tr: 'Kapanmış işletme',
  },
  'customers.row.not_assigned': {
    az: 'Şərtlər təyin edilməyib',
    ru: 'Условия не назначены',
    tr: 'Koşul atanmadı',
  },
  'customers.row.cancelled': {
    az: 'Ləğv edilib',
    ru: 'Отменена',
    tr: 'İptal edildi',
  },
  'customers.row.since': {
    az: '{date} tarixindən bağlıdır',
    ru: 'Связь с {date}',
    tr: '{date} tarihinden beri bağlı',
  },
  'customers.row.ended': {
    az: 'ləğv: {date}',
    ru: 'отменена: {date}',
    tr: 'iptal: {date}',
  },
  'customers.row.price_list': {
    az: 'Qiymət siyahısı: {name}',
    ru: 'Прайс-лист: {name}',
    tr: 'Fiyat listesi: {name}',
  },
  'customers.row.default_price_list': {
    az: 'Standart qiymət siyahınız tətbiq olunur.',
    ru: 'Действует ваш стандартный прайс-лист.',
    tr: 'Varsayılan fiyat listeniz geçerli.',
  },
  'customers.row.credit_limit': {
    az: 'Kredit limiti',
    ru: 'Кредитный лимит',
    tr: 'Kredi limiti',
  },
  'customers.row.no_limit': {
    az: 'Limitsiz',
    ru: 'Без лимита',
    tr: 'Limitsiz',
  },
  'customers.row.payment_term': {
    az: 'Ödəniş müddəti',
    ru: 'Отсрочка',
    tr: 'Ödeme vadesi',
  },
  'customers.row.days': {
    az: '{days} gün',
    ru: '{days} дн.',
    tr: '{days} gün',
  },
  'customers.row.sales_rep': {
    az: 'Təmsilçi',
    ru: 'Представитель',
    tr: 'Temsilci',
  },
  'customers.row.no_rep': {
    az: 'Yoxdur',
    ru: 'Нет',
    tr: 'Yok',
  },
  'customers.row.rep_unknown': {
    az: 'Təyin edilib',
    ru: 'Назначен',
    tr: 'Atandı',
  },
  'customers.row.assign': {
    az: 'Şərtləri təyin et',
    ru: 'Назначить условия',
    tr: 'Koşulları ata',
  },
  'customers.row.edit': {
    az: 'Şərtləri dəyiş',
    ru: 'Изменить условия',
    tr: 'Koşulları değiştir',
  },
  'customers.terms.title': {
    az: 'Bağlantı şərtləri',
    ru: 'Условия связи',
    tr: 'Bağlantı koşulları',
  },
  'customers.terms.description': {
    az: 'Şərtləri yalnız siz dəyişə bilərsiniz; pərakəndəçi kredit limitini və ödəniş müddətini görür.',
    ru: 'Условия можете менять только вы; розничная точка видит кредитный лимит и отсрочку.',
    tr: 'Koşulları yalnız siz değiştirebilirsiniz; perakendeci kredi limitini ve ödeme vadesini görür.',
  },
  'customers.terms.suggested_previous_connection': {
    az: 'Əvvəlki bağlantının şərtləri təklif olunur. Yoxlayın və yadda saxlayın.',
    ru: 'Предложены условия прошлой связи. Проверьте и сохраните.',
    tr: 'Önceki bağlantının koşulları öneriliyor. Kontrol edip kaydedin.',
  },
  'customers.terms.suggested_request': {
    az: 'Sorğuda təklif etdiyiniz ödəniş müddəti doldurulub. Yoxlayın və yadda saxlayın.',
    ru: 'Подставлена отсрочка из вашего запроса. Проверьте и сохраните.',
    tr: 'İstekte önerdiğiniz ödeme vadesi dolduruldu. Kontrol edip kaydedin.',
  },
  'customers.terms.credit_limit': {
    az: 'Kredit limiti (AZN)',
    ru: 'Кредитный лимит (AZN)',
    tr: 'Kredi limiti (AZN)',
  },
  'customers.terms.credit_limit_hint': {
    az: 'Boş qalsa limitsiz. Hələlik yalnız xəbərdarlıq üçündür.',
    ru: 'Пусто — без лимита. Пока только для предупреждения.',
    tr: 'Boş bırakılırsa limitsiz. Şimdilik yalnız uyarı amaçlı.',
  },
  'customers.terms.credit_limit_invalid': {
    az: 'Məbləğ mənfi olmamalı, ən çox 2 onluq rəqəm.',
    ru: 'Сумма должна быть неотрицательной, не более 2 знаков после запятой.',
    tr: 'Tutar negatif olamaz, en çok 2 ondalık.',
  },
  'customers.terms.credit_limit_placeholder': {
    az: 'Məs. 5000',
    ru: 'Напр. 5000',
    tr: 'Ör. 5000',
  },
  'customers.terms.payment_term': {
    az: 'Ödəniş müddəti (gün)',
    ru: 'Отсрочка (дней)',
    tr: 'Ödeme vadesi (gün)',
  },
  'customers.terms.payment_term_hint': {
    az: '0–{max} gün',
    ru: '0–{max} дней',
    tr: '0–{max} gün',
  },
  'customers.terms.payment_term_invalid': {
    az: '0 ilə {max} arasında tam ədəd daxil edin.',
    ru: 'Введите целое число от 0 до {max}.',
    tr: '0 ile {max} arasında tam sayı girin.',
  },
  'customers.terms.sales_rep': {
    az: 'Məsul təmsilçi',
    ru: 'Ответственный представитель',
    tr: 'Sorumlu temsilci',
  },
  'customers.terms.sales_rep_hint': {
    az: 'Satış nümayəndəsi rolundakı aktiv üzvlər.',
    ru: 'Активные участники с ролью торгового представителя.',
    tr: 'Satış temsilcisi rolündeki aktif üyeler.',
  },
  'customers.terms.sales_rep_unavailable': {
    az: 'Komanda siyahısı yüklənmədi.',
    ru: 'Не удалось загрузить список команды.',
    tr: 'Ekip listesi yüklenemedi.',
  },
  'customers.terms.sales_rep_none': {
    az: 'Təyin edilməyib',
    ru: 'Не назначен',
    tr: 'Atanmadı',
  },
  'customers.terms.price_list': {
    az: 'Qiymət siyahısı',
    ru: 'Прайс-лист',
    tr: 'Fiyat listesi',
  },
  'customers.terms.price_list_hint': {
    az: 'Standart seçilsə, standart siyahı dəyişəndə müştəri də ona keçir.',
    ru: 'Если выбран основной, клиент переходит на новый основной при его смене.',
    tr: 'Varsayılan seçilirse, varsayılan liste değişince müşteri de ona geçer.',
  },
  'customers.terms.price_list_unavailable': {
    az: 'Qiymət siyahıları yüklənmədi; mövcud seçim saxlanılır.',
    ru: 'Прайс-листы не загрузились; текущий выбор сохранится.',
    tr: 'Fiyat listeleri yüklenemedi; mevcut seçim korunur.',
  },
  'customers.terms.price_list_default': {
    az: 'Standart siyahı',
    ru: 'Основной прайс-лист',
    tr: 'Varsayılan liste',
  },
  'customers.terms.price_list_default_named': {
    az: 'Standart siyahı ({name})',
    ru: 'Основной прайс-лист ({name})',
    tr: 'Varsayılan liste ({name})',
  },
  'customers.terms.cancel': {
    az: 'Bağla',
    ru: 'Закрыть',
    tr: 'Kapat',
  },
  'customers.terms.save': {
    az: 'Yadda saxla',
    ru: 'Сохранить',
    tr: 'Kaydet',
  },
  'customers.terms.saving': {
    az: 'Saxlanılır…',
    ru: 'Сохранение…',
    tr: 'Kaydediliyor…',
  },
  'customers.error.cancelled': {
    az: 'Bu bağlantı artıq ləğv edilib; şərtlər dəyişdirilə bilməz.',
    ru: 'Эта связь уже отменена; условия изменить нельзя.',
    tr: 'Bu bağlantı iptal edilmiş; koşullar değiştirilemez.',
  },
  'customers.error.not_found': {
    az: 'Bağlantı tapılmadı. Siyahını yeniləyin.',
    ru: 'Связь не найдена. Обновите список.',
    tr: 'Bağlantı bulunamadı. Listeyi yenileyin.',
  },
  'customers.error.invalid_sales_rep': {
    az: 'Seçilən təmsilçi artıq komandanızda deyil.',
    ru: 'Выбранный представитель больше не в вашей команде.',
    tr: 'Seçilen temsilci artık ekibinizde değil.',
  },
  'customers.error.invalid_price_list': {
    az: 'Seçilən qiymət siyahısı artıq aktiv deyil. Başqa siyahı seçin.',
    ru: 'Выбранный прайс-лист больше не активен. Выберите другой.',
    tr: 'Seçilen fiyat listesi artık aktif değil. Başka bir liste seçin.',
  },
  // F2.15b: bağlantı iptali penceresi, perakendeci toptancılarım ekranı.
  'customers.row.cancel': {
    az: 'Əlaqəni ləğv et',
    ru: 'Отменить связь',
    tr: 'Bağlantıyı iptal et',
  },
  'customers.row.ended_by_you': {
    az: 'Siz ləğv etmisiniz',
    ru: 'Отменено вами',
    tr: 'Siz iptal ettiniz',
  },
  'customers.row.ended_by_other': {
    az: 'Qarşı tərəf ləğv edib',
    ru: 'Отменено другой стороной',
    tr: 'Karşı taraf iptal etti',
  },
  // F2.18 (US-016 AC2): perakendecinin hesabı platformca kapatıldı (`endedBySide = platform`).
  'customers.row.ended_by_platform': {
    az: 'Pərakəndəçinin hesabı bağlandığı üçün əlaqə sona çatıb',
    ru: 'Связь завершена, так как аккаунт розничного покупателя закрыт',
    tr: 'Perakendecinin hesabı kapatıldığı için bağlantı sona erdi',
  },
  'suppliers.title': {
    az: 'Topdançılarım',
    ru: 'Мои поставщики',
    tr: 'Toptancılarım',
  },
  'suppliers.description': {
    az: 'Əlaqədə olduğunuz topdançılar, kredit limiti və ödəniş müddəti.',
    ru: 'Поставщики, с которыми у вас есть связь, кредитный лимит и срок оплаты.',
    tr: 'Bağlı olduğunuz toptancılar, kredi limiti ve ödeme vadesi.',
  },
  'suppliers.no_access': {
    az: 'Bu səhifəyə baxmaq üçün icazəniz yoxdur.',
    ru: 'У вас нет доступа к этой странице.',
    tr: 'Bu sayfayı görme izniniz yok.',
  },
  'suppliers.empty_title': {
    az: 'Hələ topdançı yoxdur',
    ru: 'Поставщиков пока нет',
    tr: 'Henüz toptancı yok',
  },
  'suppliers.empty_active': {
    az: 'Topdançının əlaqə sorğusunu qəbul etdikdə burada görünəcək.',
    ru: 'Поставщик появится здесь, когда вы примете его запрос на связь.',
    tr: 'Bir toptancının bağlantı isteğini kabul edince burada görünür.',
  },
  'suppliers.empty_cancelled': {
    az: 'Ləğv edilmiş əlaqə yoxdur.',
    ru: 'Отменённых связей нет.',
    tr: 'İptal edilmiş bağlantı yok.',
  },
  'connections.cancel.eyebrow': {
    az: 'Əlaqəni ləğv et',
    ru: 'Отмена связи',
    tr: 'Bağlantıyı iptal et',
  },
  'connections.cancel.title': {
    az: '{name} ilə əlaqə ləğv edilsin?',
    ru: 'Отменить связь с {name}?',
    tr: '{name} ile bağlantı iptal edilsin mi?',
  },
  'connections.cancel.point_1': {
    az: 'Əlaqə dərhal bağlanır və geri qaytarılmır. Yenidən işləmək üçün topdançı yeni sorğu göndərməlidir.',
    ru: 'Связь закрывается сразу и не восстанавливается. Для новой работы поставщик должен отправить новый запрос.',
    tr: 'Bağlantı hemen kapanır ve geri alınamaz. Yeniden çalışmak için toptancının yeni istek göndermesi gerekir.',
  },
  'connections.cancel.point_2_buyer': {
    az: 'Ləğvdən sonra {name} bir müddət sizə yeni sorğu göndərə bilməz.',
    ru: 'После отмены {name} некоторое время не сможет отправить вам новый запрос.',
    tr: 'İptalden sonra {name} bir süre size yeni istek gönderemez.',
  },
  'connections.cancel.point_2_seller': {
    az: 'Gözləmə müddəti yoxdur: istədiyiniz vaxt yeni sorğu göndərə bilərsiniz.',
    ru: 'Срока ожидания нет: вы можете отправить новый запрос в любое время.',
    tr: 'Bekleme süresi yok: istediğiniz zaman yeni istek gönderebilirsiniz.',
  },
  'connections.cancel.point_3': {
    az: '{name} adminlərinə bildiriş gedir. Səbəb və qeyd onlara göstərilmir.',
    ru: 'Администраторы {name} получат уведомление. Причина и комментарий им не показываются.',
    tr: '{name} adminlerine bildirim gider. Gerekçe ve not onlara gösterilmez.',
  },
  // F4.5 (US-025 AC2–AC4). Taslak çeviri (AI); kullanıcı onayı bekliyor.
  'connections.cancel.point_orders': {
    az: 'Bu topdançının məhsulları pərakəndəçinin səbətindən silinir, hələ təsdiqlənməmiş sifarişlər ləğv olunur. Təsdiqlənmiş sifarişlər adi qaydada davam edir.',
    ru: 'Товары этого поставщика удаляются из корзины покупателя, ещё не подтверждённые заказы отменяются. Подтверждённые заказы продолжаются как обычно.',
    tr: 'Bu toptancının ürünleri perakendecinin sepetinden silinir, henüz onaylanmamış siparişler iptal olur. Onaylanmış siparişler normal devam eder.',
  },
  'connections.cancel.reason_label': {
    az: 'Səbəb',
    ru: 'Причина',
    tr: 'Gerekçe',
  },
  'connections.cancel.reason.no_longer_working': {
    az: 'Artıq birlikdə işləmirik',
    ru: 'Больше не сотрудничаем',
    tr: 'Artık birlikte çalışmıyoruz',
  },
  'connections.cancel.reason.payment_issue': {
    az: 'Ödəniş problemi',
    ru: 'Проблема с оплатой',
    tr: 'Ödeme sorunu',
  },
  'connections.cancel.reason.quality_issue': {
    az: 'Keyfiyyət problemi',
    ru: 'Проблема с качеством',
    tr: 'Kalite sorunu',
  },
  'connections.cancel.reason.other': {
    az: 'Digər',
    ru: 'Другое',
    tr: 'Diğer',
  },
  'connections.cancel.note_label': {
    az: 'Qeyd (istəyə bağlı)',
    ru: 'Комментарий (необязательно)',
    tr: 'Not (isteğe bağlı)',
  },
  'connections.cancel.note_placeholder': {
    az: 'Daxili qeyd',
    ru: 'Внутренний комментарий',
    tr: 'İç not',
  },
  'connections.cancel.note_counter': {
    az: '{count} / {max}',
    ru: '{count} / {max}',
    tr: '{count} / {max}',
  },
  'connections.cancel.note_hint': {
    az: 'Qeyd yalnız biznesinizin audit jurnalında saxlanılır.',
    ru: 'Комментарий сохраняется только в журнале аудита вашей компании.',
    tr: 'Not yalnız işletmenizin denetim kaydında tutulur.',
  },
  'connections.cancel.confirm_label': {
    az: '{name} ilə əlaqənin ləğv edildiyini və bunun geri qaytarılmadığını təsdiq edirəm.',
    ru: 'Подтверждаю отмену связи с {name}; это действие необратимо.',
    tr: '{name} ile bağlantının iptal edildiğini ve bunun geri alınamadığını onaylıyorum.',
  },
  'connections.cancel.close': {
    az: 'Bağla',
    ru: 'Закрыть',
    tr: 'Kapat',
  },
  'connections.cancel.submit': {
    az: 'Ləğv et',
    ru: 'Отменить связь',
    tr: 'İptal et',
  },
  'connections.cancel.working': {
    az: 'Ləğv edilir…',
    ru: 'Отмена…',
    tr: 'İptal ediliyor…',
  },
  'connections.cancel.error.INVALID_STATE_TRANSITION': {
    az: 'Bu əlaqə artıq ləğv edilib. Siyahı yeniləndi.',
    ru: 'Эта связь уже отменена. Список обновлён.',
    tr: 'Bu bağlantı zaten iptal edilmiş. Liste yenilendi.',
  },
  'connections.cancel.error.NOT_FOUND': {
    az: 'Əlaqə tapılmadı. Siyahı yeniləndi.',
    ru: 'Связь не найдена. Список обновлён.',
    tr: 'Bağlantı bulunamadı. Liste yenilendi.',
  },
  'shell.menu.branches': {
    az: 'Filiallar',
    ru: 'Филиалы',
    tr: 'Şubeler',
  },
  'branches.title': {
    az: 'Filiallar',
    ru: 'Филиалы',
    tr: 'Şubeler',
  },
  'branches.description': {
    az: 'Filiallarınızı, ünvanlarını və hər filialın sifariş təsdiqi qaydasını idarə edin.',
    ru: 'Управляйте филиалами, их адресами и правилом согласования заказов для каждого филиала.',
    tr: 'Şubelerinizi, adreslerini ve her şubenin sipariş onay kuralını yönetin.',
  },
  'branches.new': {
    az: 'Yeni filial',
    ru: 'Новый филиал',
    tr: 'Yeni şube',
  },
  'branches.new_title': {
    az: 'Yeni filial',
    ru: 'Новый филиал',
    tr: 'Yeni şube',
  },
  'branches.new_hint': {
    az: 'Ad, region, ünvan və təsdiq qaydası mütləqdir; yer isteğe bağlıdır.',
    ru: 'Название, регион, адрес и правило согласования обязательны; координаты — по желанию.',
    tr: 'Ad, bölge, adres ve onay kuralı zorunlu; konum isteğe bağlı.',
  },
  'branches.add': {
    az: 'Filial əlavə et',
    ru: 'Добавить филиал',
    tr: 'Şube ekle',
  },
  'branches.save': {
    az: 'Yadda saxla',
    ru: 'Сохранить',
    tr: 'Kaydet',
  },
  'branches.cancel': {
    az: 'Ləğv et',
    ru: 'Отмена',
    tr: 'Vazgeç',
  },
  'branches.saved': {
    az: 'Yadda saxlanıldı.',
    ru: 'Сохранено.',
    tr: 'Kaydedildi.',
  },
  'branches.loading': {
    az: 'Yüklənir…',
    ru: 'Загрузка…',
    tr: 'Yükleniyor…',
  },
  'branches.load_failed': {
    az: 'Filiallar yüklənmədi.',
    ru: 'Не удалось загрузить филиалы.',
    tr: 'Şubeler yüklenemedi.',
  },
  'branches.retry': {
    az: 'Yenidən cəhd et',
    ru: 'Повторить',
    tr: 'Tekrar dene',
  },
  'branches.list_title': {
    az: 'Filiallarınız',
    ru: 'Ваши филиалы',
    tr: 'Şubeleriniz',
  },
  'branches.count': {
    az: '{count} filial',
    ru: 'Филиалов: {count}',
    tr: '{count} şube',
  },
  'branches.empty': {
    az: 'Hələ filial yoxdur',
    ru: 'Филиалов пока нет',
    tr: 'Henüz şube yok',
  },
  'branches.empty_hint': {
    az: 'İlk filialı "Yeni filial" ilə əlavə edin.',
    ru: 'Добавьте первый филиал кнопкой «Новый филиал».',
    tr: 'İlk şubeyi "Yeni şube" ile ekleyin.',
  },
  'branches.inactive': {
    az: 'Passiv',
    ru: 'Неактивен',
    tr: 'Pasif',
  },
  'branches.no_address': {
    az: 'Ünvan qeyd olunmayıb',
    ru: 'Адрес не указан',
    tr: 'Adres girilmedi',
  },
  'branches.no_location': {
    az: 'Yer qeyd olunmayıb',
    ru: 'Координаты не указаны',
    tr: 'Konum girilmedi',
  },
  'branches.edit': {
    az: 'Düzəliş et',
    ru: 'Изменить',
    tr: 'Düzenle',
  },
  'branches.activate': {
    az: 'Aktivləşdir',
    ru: 'Активировать',
    tr: 'Etkinleştir',
  },
  'branches.deactivate': {
    az: 'Passivləşdir',
    ru: 'Деактивировать',
    tr: 'Pasifleştir',
  },
  'branches.no_delete_note': {
    az: 'Filial silinmir, yalnız passivləşdirilir. Son aktiv filial və işçisi və ya açıq dəvəti olan filial passivləşdirilə bilməz.',
    ru: 'Филиал нельзя удалить, только деактивировать. Последний активный филиал и филиал с сотрудниками или открытыми приглашениями деактивировать нельзя.',
    tr: 'Şube silinmez, yalnız pasifleştirilir. Son aktif şube ve çalışanı veya açık daveti olan şube pasifleştirilemez.',
  },
  'branches.not_allowed': {
    az: 'Filialları yalnız biznes parametrləri icazəsi olan pərakəndəçi istifadəçisi idarə edə bilər.',
    ru: 'Филиалами может управлять только пользователь розничного бизнеса с правом на настройки бизнеса.',
    tr: 'Şubeleri yalnız işletme ayarları yetkisi olan perakendeci kullanıcısı yönetebilir.',
  },
  'branches.choose': {
    az: 'Seçin',
    ru: 'Выберите',
    tr: 'Seçin',
  },
  'branches.optional': {
    az: '(isteğe bağlı)',
    ru: '(необязательно)',
    tr: '(isteğe bağlı)',
  },
  'branches.field.name': {
    az: 'Filialın adı',
    ru: 'Название филиала',
    tr: 'Şube adı',
  },
  'branches.field.region': {
    az: 'Region',
    ru: 'Регион',
    tr: 'Bölge',
  },
  'branches.field.address': {
    az: 'Ünvan',
    ru: 'Адрес',
    tr: 'Adres',
  },
  'branches.field.rule': {
    az: 'Sifariş təsdiqi qaydası',
    ru: 'Правило согласования заказа',
    tr: 'Sipariş onay kuralı',
  },
  'branches.field.threshold': {
    az: 'Təsdiqsiz maksimum məbləğ',
    ru: 'Максимальная сумма без согласования',
    tr: 'Onaysız en yüksek tutar',
  },
  'branches.field.location': {
    az: 'Xəritə yeri',
    ru: 'Координаты',
    tr: 'Konum',
  },
  'branches.field.lat': {
    az: 'Enlik',
    ru: 'Широта',
    tr: 'Enlem',
  },
  'branches.field.lng': {
    az: 'Uzunluq',
    ru: 'Долгота',
    tr: 'Boylam',
  },
  'branches.threshold_hint': {
    az: 'Səbət bu məbləğdən çox olanda təsdiqə düşür; bərabər olanda birbaşa göndərilir.',
    ru: 'Корзина уходит на согласование, если сумма больше порога; при равенстве отправляется сразу.',
    tr: 'Sepet bu tutarın üstündeyse onaya düşer; eşitse doğrudan gönderilir.',
  },
  'branches.rule.every_order.title': {
    az: 'Hər sifariş',
    ru: 'Каждый заказ',
    tr: 'Her sipariş',
  },
  'branches.rule.every_order.hint': {
    az: 'Hər səbəti filial admini təsdiqləyir.',
    ru: 'Каждую корзину согласует администратор филиала.',
    tr: 'Her sepeti şube admini onaylar.',
  },
  'branches.rule.above_amount.title': {
    az: 'Məbləğdən yuxarı',
    ru: 'Выше суммы',
    tr: 'Tutarın üstü',
  },
  'branches.rule.above_amount.hint': {
    az: 'Yalnız həddən yuxarı səbətlər təsdiqə düşür.',
    ru: 'На согласование уходят только корзины выше порога.',
    tr: 'Yalnız eşiğin üstündeki sepetler onaya düşer.',
  },
  'branches.rule.none.title': {
    az: 'Təsdiqsiz',
    ru: 'Без согласования',
    tr: 'Onaysız',
  },
  'branches.rule.none.hint': {
    az: 'İşçilər səbəti birbaşa göndərir.',
    ru: 'Сотрудники отправляют корзину сразу.',
    tr: 'Çalışanlar sepeti doğrudan gönderir.',
  },
  'branches.rule_badge.every_order': {
    az: 'Hər sifariş təsdiqlənir',
    ru: 'Согласование каждого заказа',
    tr: 'Her sipariş onaylı',
  },
  'branches.rule_badge.above_amount': {
    az: '{amount} {currency} üstü təsdiq',
    ru: 'Согласование выше {amount} {currency}',
    tr: '{amount} {currency} üstü onaylı',
  },
  'branches.rule_badge.none': {
    az: 'Təsdiqsiz',
    ru: 'Без согласования',
    tr: 'Onaysız',
  },
  'branches.use_my_location': {
    az: 'Yerimi istifadə et',
    ru: 'Моё местоположение',
    tr: 'Konumumu kullan',
  },
  'branches.locating': {
    az: 'Yer təyin olunur…',
    ru: 'Определяем местоположение…',
    tr: 'Konum bulunuyor…',
  },
  'branches.location_denied': {
    az: 'Yerə icazə verilmədi. Koordinatları əl ilə daxil edin.',
    ru: 'Доступ к местоположению запрещён. Введите координаты вручную.',
    tr: 'Konum izni verilmedi. Koordinatları elle girin.',
  },
  'branches.location_unavailable': {
    az: 'Yer təyin oluna bilmədi. Koordinatları əl ilə daxil edin.',
    ru: 'Не удалось определить местоположение. Введите координаты вручную.',
    tr: 'Konum alınamadı. Koordinatları elle girin.',
  },
  'branches.location_hint': {
    az: 'Filialda olarkən "Yerimi istifadə et" düyməsinə basın və ya koordinatları daxil edin. Çatdırılma yerinin yoxlanması üçün lazımdır.',
    ru: 'Нажмите «Моё местоположение», находясь в филиале, или введите координаты. Нужны для проверки места доставки.',
    tr: 'Şubedeyken "Konumumu kullan"a basın veya koordinatları girin. Teslim yerinin kontrolü için kullanılır.',
  },
  'branches.error.required': {
    az: 'Bu sahə mütləqdir.',
    ru: 'Обязательное поле.',
    tr: 'Bu alan zorunlu.',
  },
  'branches.error.too_long': {
    az: 'Mətn çox uzundur.',
    ru: 'Слишком длинный текст.',
    tr: 'Metin çok uzun.',
  },
  'branches.error.invalid_amount': {
    az: 'Məbləği 150 və ya 150.50 kimi yazın.',
    ru: 'Укажите сумму как 150 или 150.50.',
    tr: 'Tutarı 150 veya 150.50 gibi yazın.',
  },
  'branches.error.positive': {
    az: 'Məbləğ sıfırdan böyük olmalıdır.',
    ru: 'Сумма должна быть больше нуля.',
    tr: 'Tutar sıfırdan büyük olmalı.',
  },
  'branches.error.invalid_coordinate': {
    az: 'Koordinat yanlışdır.',
    ru: 'Неверная координата.',
    tr: 'Koordinat geçersiz.',
  },
  'branches.error.geo_pair': {
    az: 'Enlik və uzunluğu birlikdə daxil edin.',
    ru: 'Укажите широту и долготу вместе.',
    tr: 'Enlem ve boylamı birlikte girin.',
  },
  'branches.error.last_active': {
    az: 'Son aktiv filial passivləşdirilə bilməz.',
    ru: 'Последний активный филиал нельзя деактивировать.',
    tr: 'Son aktif şube pasifleştirilemez.',
  },
  'branches.error.in_use': {
    az: 'Bu filialda {members} aktiv işçi və {invitations} açıq dəvət var. Əvvəlcə işçiləri başqa filiala keçirin və dəvətləri geri çəkin.',
    ru: 'В этом филиале активных сотрудников: {members}, открытых приглашений: {invitations}. Сначала переведите сотрудников в другой филиал и отзовите приглашения.',
    tr: 'Bu şubede {members} aktif çalışan ve {invitations} açık davet var. Önce çalışanları başka şubeye taşıyın ve davetleri geri çekin.',
  },
  // F2.18b: admin perakendeciler ekranı (US-015, US-016). Taslak çeviri (AI); kullanıcı onayı bekliyor.
  'shell.menu.buyers': {
    az: 'Pərakəndəçilər',
    ru: 'Розничные покупатели',
    tr: 'Perakendeciler',
  },
  'adminBuyers.eyebrow': {
    az: 'Platforma',
    ru: 'Платформа',
    tr: 'Platform',
  },
  'adminBuyers.title': {
    az: 'Pərakəndəçilər',
    ru: 'Розничные покупатели',
    tr: 'Perakendeciler',
  },
  'adminBuyers.description': {
    az: 'VÖEN-ləri yoxlayın, hesabları dayandırın və ya silin. Bütün dəyişikliklər audit jurnalına yazılır.',
    ru: 'Проверяйте VÖEN, приостанавливайте или удаляйте аккаунты. Все изменения записываются в журнал аудита.',
    tr: "VÖEN'leri kontrol edin, hesapları askıya alın veya silin. Tüm değişiklikler denetim kaydına yazılır.",
  },
  'adminBuyers.filters_label': {
    az: 'Süzgəc',
    ru: 'Фильтр',
    tr: 'Filtre',
  },
  'adminBuyers.filter.all': {
    az: 'Hamısı',
    ru: 'Все',
    tr: 'Tümü',
  },
  'adminBuyers.filter.voen_pending': {
    az: 'VÖEN yoxlaması',
    ru: 'Проверка VÖEN',
    tr: 'VÖEN kontrolü',
  },
  'adminBuyers.filter.dormant': {
    az: 'Passiv',
    ru: 'Неактивные',
    tr: 'Pasif',
  },
  'adminBuyers.filter.suspended': {
    az: 'Dayandırılıb',
    ru: 'Приостановлены',
    tr: 'Askıda',
  },
  'adminBuyers.retry': {
    az: 'Yenidən cəhd et',
    ru: 'Повторить',
    tr: 'Tekrar dene',
  },
  'adminBuyers.loading': {
    az: 'Yüklənir…',
    ru: 'Загрузка…',
    tr: 'Yükleniyor…',
  },
  'adminBuyers.more': {
    az: 'Daha çox göstər',
    ru: 'Показать ещё',
    tr: 'Daha fazla göster',
  },
  'adminBuyers.empty_title': {
    az: 'Burada heç kim yoxdur',
    ru: 'Здесь пока никого нет',
    tr: 'Burada kimse yok',
  },
  'adminBuyers.empty.all': {
    az: 'Hələ qeydiyyatdan keçmiş pərakəndəçi yoxdur.',
    ru: 'Зарегистрированных розничных покупателей пока нет.',
    tr: 'Henüz kayıtlı perakendeci yok.',
  },
  'adminBuyers.empty.voen_pending': {
    az: 'Yoxlama gözləyən VÖEN yoxdur. Növbə boşdur.',
    ru: 'Нет VÖEN, ожидающих проверки. Очередь пуста.',
    tr: 'Kontrol bekleyen VÖEN yok. Kuyruk boş.',
  },
  'adminBuyers.empty.dormant': {
    az: 'Passiv hesab yoxdur.',
    ru: 'Неактивных аккаунтов нет.',
    tr: 'Pasif hesap yok.',
  },
  'adminBuyers.empty.suspended': {
    az: 'Dayandırılmış hesab yoxdur.',
    ru: 'Приостановленных аккаунтов нет.',
    tr: 'Askıya alınmış hesap yok.',
  },
  'adminBuyers.voen_state.verified': {
    az: 'VÖEN təsdiqlənib',
    ru: 'VÖEN подтверждён',
    tr: 'VÖEN doğrulandı',
  },
  'adminBuyers.voen_state.pending': {
    az: 'VÖEN yoxlanılır',
    ru: 'VÖEN на проверке',
    tr: 'VÖEN kontrolde',
  },
  'adminBuyers.voen_state.missing': {
    az: 'VÖEN yoxdur',
    ru: 'Без VÖEN',
    tr: 'VÖEN yok',
  },
  'adminBuyers.status.active': {
    az: 'Aktiv',
    ru: 'Активен',
    tr: 'Aktif',
  },
  'adminBuyers.status.suspended': {
    az: 'Dayandırılıb',
    ru: 'Приостановлен',
    tr: 'Askıda',
  },
  'adminBuyers.status.dormant': {
    az: 'Passiv',
    ru: 'Неактивен',
    tr: 'Pasif',
  },
  'adminBuyers.legal_type.legal_entity': {
    az: 'Hüquqi şəxs',
    ru: 'Юридическое лицо',
    tr: 'Tüzel kişi',
  },
  'adminBuyers.legal_type.individual_entrepreneur': {
    az: 'Fərdi sahibkar',
    ru: 'Индивидуальный предприниматель',
    tr: 'Bireysel girişimci',
  },
  'adminBuyers.row.created': {
    az: 'Qeydiyyat: {date}',
    ru: 'Регистрация: {date}',
    tr: 'Kayıt: {date}',
  },
  'adminBuyers.row.profile': {
    az: 'Profil',
    ru: 'Профиль',
    tr: 'Profil',
  },
  'adminBuyers.row.completeness': {
    az: 'Profil {value}% doludur',
    ru: 'Профиль заполнен на {value}%',
    tr: 'Profil %{value} dolu',
  },
  'adminBuyers.row.open': {
    az: 'Aç',
    ru: 'Открыть',
    tr: 'Aç',
  },
  'adminBuyers.dialog.eyebrow': {
    az: 'Pərakəndəçi',
    ru: 'Розничный покупатель',
    tr: 'Perakendeci',
  },
  'adminBuyers.dialog.title': {
    az: 'Pərakəndəçi qeydi',
    ru: 'Карточка покупателя',
    tr: 'Perakendeci kaydı',
  },
  'adminBuyers.dialog.close': {
    az: 'Bağla',
    ru: 'Закрыть',
    tr: 'Kapat',
  },
  'adminBuyers.field.voen': {
    az: 'VÖEN',
    ru: 'VÖEN',
    tr: 'VÖEN',
  },
  'adminBuyers.field.none': {
    az: 'Daxil edilməyib',
    ru: 'Не указан',
    tr: 'Girilmedi',
  },
  'adminBuyers.field.e_taxes': {
    az: 'e-taxes.gov.az-da yoxla',
    ru: 'Проверить на e-taxes.gov.az',
    tr: "e-taxes.gov.az'da kontrol et",
  },
  'adminBuyers.field.legal_type': {
    az: 'Hüquqi forma',
    ru: 'Правовая форма',
    tr: 'Hukuki tip',
  },
  'adminBuyers.field.region': {
    az: 'Region',
    ru: 'Регион',
    tr: 'Bölge',
  },
  'adminBuyers.field.status': {
    az: 'Vəziyyət',
    ru: 'Статус',
    tr: 'Durum',
  },
  'adminBuyers.field.verified_at': {
    az: 'Təsdiq tarixi',
    ru: 'Дата подтверждения',
    tr: 'Doğrulama tarihi',
  },
  'adminBuyers.field.not_verified': {
    az: 'Təsdiqlənməyib',
    ru: 'Не подтверждён',
    tr: 'Doğrulanmadı',
  },
  'adminBuyers.field.created_at': {
    az: 'Qeydiyyat tarixi',
    ru: 'Дата регистрации',
    tr: 'Kayıt tarihi',
  },
  'adminBuyers.field.completeness': {
    az: 'Profilin doluluğu',
    ru: 'Заполненность профиля',
    tr: 'Profil doluluğu',
  },
  'adminBuyers.voen.title': {
    az: 'VÖEN qərarı',
    ru: 'Решение по VÖEN',
    tr: 'VÖEN kararı',
  },
  'adminBuyers.voen.hint': {
    az: 'VÖEN-i e-taxes.gov.az-da yoxlayın: ad və vəziyyət uyğun gəlirsə təsdiqləyin. Təsdiqlənmiş pərakəndəçi kataloqda nişanla və yuxarıda görünür.',
    ru: 'Проверьте VÖEN на e-taxes.gov.az: если название и статус совпадают, подтвердите. Подтверждённый покупатель отображается в каталоге со значком и выше остальных.',
    tr: "VÖEN'i e-taxes.gov.az'da kontrol edin: ünvan ve durum uyuyorsa doğrulayın. Doğrulanmış perakendeci dizinde rozetle ve üstte görünür.",
  },
  'adminBuyers.voen.verify': {
    az: 'Təsdiqlə',
    ru: 'Подтвердить',
    tr: 'Doğrula',
  },
  'adminBuyers.voen.reject': {
    az: 'Rədd et',
    ru: 'Отклонить',
    tr: 'Reddet',
  },
  'adminBuyers.voen.verified_done': {
    az: 'VÖEN təsdiqləndi.',
    ru: 'VÖEN подтверждён.',
    tr: 'VÖEN doğrulandı.',
  },
  'adminBuyers.working': {
    az: 'Göndərilir…',
    ru: 'Отправка…',
    tr: 'Gönderiliyor…',
  },
  'adminBuyers.manage.title': {
    az: 'Hesabın idarəsi',
    ru: 'Управление аккаунтом',
    tr: 'Hesap yönetimi',
  },
  'adminBuyers.read_only': {
    az: 'Sizin yalnız baxmaq hüququnuz var. Dəyişiklikləri əməliyyat komandası edir.',
    ru: 'У вас только право просмотра. Изменения вносит операционная команда.',
    tr: 'Yalnız görüntüleme yetkiniz var. Değişiklikleri operasyon ekibi yapar.',
  },
  'adminBuyers.back': {
    az: 'Geri',
    ru: 'Назад',
    tr: 'Geri',
  },
  'adminBuyers.optional': {
    az: '(istəyə bağlı)',
    ru: '(необязательно)',
    tr: '(isteğe bağlı)',
  },
  'adminBuyers.reason': {
    az: 'Səbəb',
    ru: 'Причина',
    tr: 'Gerekçe',
  },
  'adminBuyers.reason_hint': {
    az: 'Yalnız audit jurnalına yazılır, pərakəndəçi görmür.',
    ru: 'Записывается только в журнал аудита, покупатель её не видит.',
    tr: 'Yalnız denetim kaydına yazılır, perakendeci görmez.',
  },
  'adminBuyers.note_error.too_short': {
    az: 'Ən azı 3 simvol yazın.',
    ru: 'Введите не менее 3 символов.',
    tr: 'En az 3 karakter yazın.',
  },
  'adminBuyers.note_error.too_long': {
    az: 'Ən çox 500 simvol.',
    ru: 'Не более 500 символов.',
    tr: 'En fazla 500 karakter.',
  },
  'adminBuyers.reject.eyebrow': {
    az: 'VÖEN-i rədd et',
    ru: 'Отклонить VÖEN',
    tr: "VÖEN'i reddet",
  },
  'adminBuyers.reject.hint': {
    az: 'VÖEN silinəcək və pərakəndəçinin adminlərinə seçdiyiniz səbəblə bildiriş gedəcək. Onlar düzgün VÖEN-i yenidən daxil edə bilərlər.',
    ru: 'VÖEN будет удалён, администраторы покупателя получат уведомление с выбранной причиной. Они смогут ввести правильный VÖEN заново.',
    tr: "VÖEN silinir ve perakendecinin adminlerine seçtiğiniz gerekçeyle bildirim gider. Doğru VÖEN'i yeniden girebilirler.",
  },
  'adminBuyers.reject.reason': {
    az: 'Səbəb (pərakəndəçi görür)',
    ru: 'Причина (видит покупатель)',
    tr: 'Gerekçe (perakendeci görür)',
  },
  'adminBuyers.reject.reasons.voen_not_found': {
    az: 'VÖEN tapılmadı',
    ru: 'VÖEN не найден',
    tr: 'VÖEN bulunamadı',
  },
  'adminBuyers.reject.reasons.name_mismatch': {
    az: 'Ad uyğun gəlmir',
    ru: 'Название не совпадает',
    tr: 'Ünvan uyuşmuyor',
  },
  'adminBuyers.reject.reasons.voen_inactive': {
    az: 'VÖEN aktiv deyil',
    ru: 'VÖEN неактивен',
    tr: 'VÖEN aktif değil',
  },
  'adminBuyers.reject.reasons.other': {
    az: 'Digər səbəb',
    ru: 'Другая причина',
    tr: 'Diğer',
  },
  'adminBuyers.reject.note': {
    az: 'Daxili qeyd',
    ru: 'Внутренняя заметка',
    tr: 'İç not',
  },
  'adminBuyers.reject.note_hint': {
    az: 'Yalnız audit jurnalına yazılır, pərakəndəçi görmür.',
    ru: 'Записывается только в журнал аудита, покупатель её не видит.',
    tr: 'Yalnız denetim kaydına yazılır, perakendeci görmez.',
  },
  'adminBuyers.reject.submit': {
    az: 'VÖEN-i rədd et',
    ru: 'Отклонить VÖEN',
    tr: "VÖEN'i reddet",
  },
  'adminBuyers.action.suspend.open': {
    az: 'Dayandır',
    ru: 'Приостановить',
    tr: 'Askıya al',
  },
  'adminBuyers.action.suspend.eyebrow': {
    az: 'Hesabı dayandır',
    ru: 'Приостановить аккаунт',
    tr: 'Hesabı askıya al',
  },
  'adminBuyers.action.suspend.point_1': {
    az: 'İşçilər daxil ola bilər, amma heç bir əməliyyat edə bilməz; pərakəndəçi kataloqdan çıxır.',
    ru: 'Сотрудники смогут войти, но не смогут ничего делать; покупатель исчезнет из каталога.',
    tr: 'Çalışanlar giriş yapabilir ama hiçbir işlem yapamaz; perakendeci dizinden düşer.',
  },
  'adminBuyers.action.suspend.point_2': {
    az: 'Əlaqələr və sorğular olduğu kimi qalır. İstənilən vaxt geri qaytara bilərsiniz.',
    ru: 'Связи и запросы остаются без изменений. Вы сможете вернуть аккаунт в любой момент.',
    tr: 'Bağlantılar ve istekler olduğu gibi kalır. İstediğiniz zaman geri alabilirsiniz.',
  },
  'adminBuyers.action.suspend.confirm': {
    az: 'Bəli, «{name}» hesabını dayandırıram.',
    ru: 'Да, приостанавливаю аккаунт «{name}».',
    tr: 'Evet, «{name}» hesabını askıya alıyorum.',
  },
  'adminBuyers.action.suspend.submit': {
    az: 'Dayandır',
    ru: 'Приостановить',
    tr: 'Askıya al',
  },
  'adminBuyers.action.unsuspend.open': {
    az: 'Dayandırmanı götür',
    ru: 'Снять приостановку',
    tr: 'Askıdan kaldır',
  },
  'adminBuyers.action.unsuspend.eyebrow': {
    az: 'Hesabı bərpa et',
    ru: 'Восстановить аккаунт',
    tr: 'Hesabı geri aç',
  },
  'adminBuyers.action.unsuspend.point_1': {
    az: 'İşçilər yenidən işləyə bilər.',
    ru: 'Сотрудники снова смогут работать.',
    tr: 'Çalışanlar yeniden çalışabilir.',
  },
  'adminBuyers.action.unsuspend.point_2': {
    az: 'Pərakəndəçi kataloqa qayıdır.',
    ru: 'Покупатель вернётся в каталог.',
    tr: 'Perakendeci dizine geri döner.',
  },
  'adminBuyers.action.unsuspend.confirm': {
    az: 'Bəli, «{name}» hesabını bərpa edirəm.',
    ru: 'Да, восстанавливаю аккаунт «{name}».',
    tr: 'Evet, «{name}» hesabını geri açıyorum.',
  },
  'adminBuyers.action.unsuspend.submit': {
    az: 'Bərpa et',
    ru: 'Восстановить',
    tr: 'Geri aç',
  },
  'adminBuyers.action.archive.open': {
    az: 'Sil',
    ru: 'Удалить',
    tr: 'Sil',
  },
  'adminBuyers.action.archive.eyebrow': {
    az: 'Hesabı sil',
    ru: 'Удалить аккаунт',
    tr: 'Hesabı sil',
  },
  'adminBuyers.action.archive.point_1': {
    az: 'Əlaqə, sorğu, bloklama, sifariş və ya cari hesab tarixçəsi varsa hesab arxivlənir: şəxsi məlumatlar silinir, aktiv əlaqələr bağlanır, topdançılara bildiriş gedir.',
    ru: 'Если есть история связей, запросов, блокировок, заказов или взаиморасчётов, аккаунт архивируется: персональные данные удаляются, активные связи закрываются, оптовики получают уведомление.',
    tr: 'Bağlantı, istek, engel, sipariş veya cari geçmişi varsa hesap arşivlenir: kişisel veriler silinir, aktif bağlantılar kapanır, toptancılara bildirim gider.',
  },
  'adminBuyers.action.archive.point_2': {
    az: 'Tarixçə yoxdursa hesab və bütün məlumatları həmişəlik silinir. Bu addım geri qaytarılmır.',
    ru: 'Если истории нет, аккаунт и все его данные удаляются навсегда. Это действие необратимо.',
    tr: 'Geçmiş yoksa hesap ve tüm verileri kalıcı olarak silinir. Bu işlem geri alınamaz.',
  },
  'adminBuyers.action.archive.confirm': {
    az: 'Bəli, «{name}» hesabını silirəm və bunun geri qaytarılmadığını başa düşürəm.',
    ru: 'Да, удаляю аккаунт «{name}» и понимаю, что это необратимо.',
    tr: 'Evet, «{name}» hesabını siliyorum ve bunun geri alınamayacağını anlıyorum.',
  },
  'adminBuyers.action.archive.submit': {
    az: 'Hesabı sil',
    ru: 'Удалить аккаунт',
    tr: 'Hesabı sil',
  },
  'adminBuyers.done.suspended': {
    az: '«{name}» dayandırıldı.',
    ru: '«{name}» приостановлен.',
    tr: '«{name}» askıya alındı.',
  },
  'adminBuyers.done.unsuspended': {
    az: '«{name}» bərpa edildi.',
    ru: '«{name}» восстановлен.',
    tr: '«{name}» geri açıldı.',
  },
  'adminBuyers.done.archived': {
    az: '«{name}» arxivləndi: şəxsi məlumatlar silindi, tarixçə saxlanıldı.',
    ru: '«{name}» архивирован: персональные данные удалены, история сохранена.',
    tr: '«{name}» arşivlendi: kişisel veriler silindi, geçmiş korundu.',
  },
  'adminBuyers.done.deleted': {
    az: '«{name}» həmişəlik silindi.',
    ru: '«{name}» удалён навсегда.',
    tr: '«{name}» kalıcı olarak silindi.',
  },
  // F2.19: admin ayarlar ekranı (US-017). Çeviriler taslak; kullanıcı onayı bekliyor.
  'adminSettings.eyebrow': {
    az: 'Platforma',
    ru: 'Платформа',
    tr: 'Platform',
  },
  'adminSettings.title': {
    az: 'Sistem ayarları',
    ru: 'Системные настройки',
    tr: 'Sistem ayarları',
  },
  'adminSettings.description': {
    az: 'Müddətləri, kvotaları və qaydaları kodu dəyişmədən idarə edin. Ən xüsusi səviyyə qüvvədədir: müəssisə → plan → platforma.',
    ru: 'Управляйте сроками, квотами и правилами без изменения кода. Действует самый частный уровень: предприятие → план → платформа.',
    tr: 'Süreleri, kotaları ve kuralları kod değiştirmeden yönetin. En özel düzey geçerlidir: işletme → plan → platform.',
  },
  'adminSettings.scope_label': {
    az: 'Səviyyə',
    ru: 'Уровень',
    tr: 'Kapsam',
  },
  'adminSettings.scope.platform': {
    az: 'Platforma',
    ru: 'Платформа',
    tr: 'Platform',
  },
  'adminSettings.scope.plan': {
    az: 'Plan',
    ru: 'План',
    tr: 'Plan',
  },
  'adminSettings.scope.business': {
    az: 'Müəssisə',
    ru: 'Предприятие',
    tr: 'İşletme',
  },
  'adminSettings.plan_label': {
    az: 'Plan',
    ru: 'План',
    tr: 'Plan',
  },
  'adminSettings.plan_placeholder': {
    az: 'Plan seçin',
    ru: 'Выберите план',
    tr: 'Plan seçin',
  },
  'adminSettings.business_label': {
    az: 'Müəssisə',
    ru: 'Предприятие',
    tr: 'İşletme',
  },
  'adminSettings.business_placeholder': {
    az: 'Müəssisə seçin',
    ru: 'Выберите предприятие',
    tr: 'İşletme seçin',
  },
  'adminSettings.business_group.sellers': {
    az: 'Topdançılar',
    ru: 'Оптовики',
    tr: 'Toptancılar',
  },
  'adminSettings.business_group.buyers': {
    az: 'Pərakəndəçilər',
    ru: 'Розничные покупатели',
    tr: 'Perakendeciler',
  },
  'adminSettings.load_more': {
    az: 'Daha çox yüklə',
    ru: 'Загрузить ещё',
    tr: 'Daha fazla yükle',
  },
  'adminSettings.pick_target': {
    az: 'Ayarları görmək üçün yuxarıdan seçim edin.',
    ru: 'Выберите вариант выше, чтобы увидеть настройки.',
    tr: 'Ayarları görmek için yukarıdan seçim yapın.',
  },
  'adminSettings.scoped_note': {
    az: 'Bu səviyyədə yalnız plana və ya müəssisəyə görə dəyişə bilən ayarlar göstərilir. Digərləri yalnız platforma səviyyəsindədir.',
    ru: 'На этом уровне показаны только настройки, которые могут различаться по плану или предприятию. Остальные задаются только на уровне платформы.',
    tr: 'Bu kapsamda yalnızca plana veya işletmeye göre değişebilen ayarlar gösterilir. Diğerleri yalnızca platform düzeyindedir.',
  },
  'adminSettings.search_label': {
    az: 'Ayar axtar',
    ru: 'Поиск настройки',
    tr: 'Ayar ara',
  },
  'adminSettings.search_placeholder': {
    az: 'Ad və ya açar',
    ru: 'Название или ключ',
    tr: 'Ad veya anahtar',
  },
  'adminSettings.empty_search': {
    az: 'Axtarışa uyğun ayar tapılmadı.',
    ru: 'Настройки по запросу не найдены.',
    tr: 'Aramaya uygun ayar bulunamadı.',
  },
  'adminSettings.source.here': {
    az: 'Bu səviyyədə',
    ru: 'На этом уровне',
    tr: 'Bu kapsamda',
  },
  'adminSettings.source.plan': {
    az: 'Plandan',
    ru: 'Из плана',
    tr: 'Plandan',
  },
  'adminSettings.source.platform': {
    az: 'Platformadan',
    ru: 'С платформы',
    tr: 'Platformdan',
  },
  'adminSettings.source.default': {
    az: 'Standart',
    ru: 'По умолчанию',
    tr: 'Varsayılan',
  },
  'adminSettings.inherited_hint': {
    az: 'Bu səviyyədə dəyər yoxdur; qüvvədə olan: {value}',
    ru: 'На этом уровне значения нет; действует: {value}',
    tr: 'Bu kapsamda değer yok; geçerli olan: {value}',
  },
  'adminSettings.overrides_hint': {
    az: 'Bu səviyyə olmasaydı: {value} ({source})',
    ru: 'Без этого уровня: {value} ({source})',
    tr: 'Bu kapsam olmasaydı: {value} ({source})',
  },
  'adminSettings.edit': {
    az: 'Dəyişdir',
    ru: 'Изменить',
    tr: 'Değiştir',
  },
  'adminSettings.save': {
    az: 'Yadda saxla',
    ru: 'Сохранить',
    tr: 'Kaydet',
  },
  'adminSettings.saving': {
    az: 'Yadda saxlanılır…',
    ru: 'Сохранение…',
    tr: 'Kaydediliyor…',
  },
  'adminSettings.cancel': {
    az: 'Ləğv et',
    ru: 'Отмена',
    tr: 'Vazgeç',
  },
  'adminSettings.saved': {
    az: 'Yadda saxlandı',
    ru: 'Сохранено',
    tr: 'Kaydedildi',
  },
  'adminSettings.value_label': {
    az: 'Yeni dəyər',
    ru: 'Новое значение',
    tr: 'Yeni değer',
  },
  'adminSettings.hint.int': {
    az: 'Tam ədəd, {min}–{max}',
    ru: 'Целое число, {min}–{max}',
    tr: 'Tam sayı, {min}–{max}',
  },
  'adminSettings.hint.int_list': {
    az: 'Artan sıra ilə, vergüllə: {min}–{max}',
    ru: 'По возрастанию, через запятую: {min}–{max}',
    tr: 'Artan sırada, virgülle: {min}–{max}',
  },
  'adminSettings.hint.version': {
    az: 'Format: 1.2.3',
    ru: 'Формат: 1.2.3',
    tr: 'Biçim: 1.2.3',
  },
  'adminSettings.hint.url': {
    az: 'Boş və ya https:// ünvanı',
    ru: 'Пусто или адрес https://',
    tr: 'Boş veya https:// adresi',
  },
  'adminSettings.hint.country_codes': {
    az: 'Vergüllə: +994, +90',
    ru: 'Через запятую: +994, +90',
    tr: 'Virgülle: +994, +90',
  },
  'adminSettings.invalid': {
    az: 'Dəyər icazə verilən hədlərdən kənardadır.',
    ru: 'Значение вне допустимых пределов.',
    tr: 'Değer izin verilen sınırların dışında.',
  },
  'adminSettings.bool.true': {
    az: 'Bəli',
    ru: 'Да',
    tr: 'Evet',
  },
  'adminSettings.bool.false': {
    az: 'Xeyr',
    ru: 'Нет',
    tr: 'Hayır',
  },
  'adminSettings.empty_value': {
    az: '(boş)',
    ru: '(пусто)',
    tr: '(boş)',
  },
  'adminSettings.updated_at': {
    az: 'Dəyişdirilib: {date}',
    ru: 'Изменено: {date}',
    tr: 'Değiştirildi: {date}',
  },
  // F3.2a: marka talebi sınırı (taslak çeviri).
  'adminSettings.group.documents': {
    az: 'Sənədlər',
    ru: 'Документы',
    tr: 'Belgeler',
  },
  'adminSettings.group.catalog': {
    az: 'Kataloq',
    ru: 'Каталог',
    tr: 'Katalog',
  },
  'adminSettings.group.connection': {
    az: 'Bağlantı sorğuları',
    ru: 'Запросы на связь',
    tr: 'Bağlantı istekleri',
  },
  'adminSettings.group.delivery': {
    az: 'Çatdırılma',
    ru: 'Доставка',
    tr: 'Teslimat',
  },
  'adminSettings.group.dormant': {
    az: 'Bağlantısız hesablar',
    ru: 'Аккаунты без связей',
    tr: 'Bağlantısız hesaplar',
  },
  'adminSettings.group.invitation': {
    az: 'Dəvətlər',
    ru: 'Приглашения',
    tr: 'Davetler',
  },
  'adminSettings.group.onboarding': {
    az: 'Qeydiyyat',
    ru: 'Регистрация',
    tr: 'Kayıt',
  },
  'adminSettings.group.seller_application': {
    az: 'Topdançı müraciəti',
    ru: 'Заявка оптовика',
    tr: 'Toptancı başvurusu',
  },
  'adminSettings.group.buyer_registration': {
    az: 'Pərakəndəçi qeydiyyatı',
    ru: 'Регистрация розничного покупателя',
    tr: 'Perakendeci kaydı',
  },
  'adminSettings.group.legal': {
    az: 'Hüquqi mətnlər',
    ru: 'Юридические тексты',
    tr: 'Hukuki metinler',
  },
  'adminSettings.group.sms': {
    az: 'SMS',
    ru: 'SMS',
    tr: 'SMS',
  },
  'adminSettings.group.otp': {
    az: 'Təsdiq kodu (OTP)',
    ru: 'Код подтверждения (OTP)',
    tr: 'Doğrulama kodu (OTP)',
  },
  'adminSettings.group.auth': {
    az: 'Sessiyalar',
    ru: 'Сессии',
    tr: 'Oturumlar',
  },
  'adminSettings.group.access': {
    az: 'İcazələr',
    ru: 'Права доступа',
    tr: 'İzinler',
  },
  'adminSettings.group.security': {
    az: 'Təhlükəsizlik',
    ru: 'Безопасность',
    tr: 'Güvenlik',
  },
  'adminSettings.group.mobile': {
    az: 'Mobil tətbiq',
    ru: 'Мобильное приложение',
    tr: 'Mobil uygulama',
  },
  'adminSettings.group.system': {
    az: 'Sistem',
    ru: 'Система',
    tr: 'Sistem',
  },
  'adminSettings.group.idempotency': {
    az: 'Təkrar sorğudan qoruma',
    ru: 'Защита от повторных запросов',
    tr: 'Tekrar istek koruması',
  },
  'adminSettings.group.outbox': {
    az: 'Hadisə növbəsi',
    ru: 'Очередь событий',
    tr: 'Olay kuyruğu',
  },
  'adminSettings.group.push': {
    az: 'Push bildirişləri',
    ru: 'Push-уведомления',
    tr: 'Push bildirimleri',
  },
  'adminSettings.group.files': {
    az: 'Fayllar',
    ru: 'Файлы',
    tr: 'Dosyalar',
  },
  'adminSettings.group.settings': {
    az: 'Ayarlar keşi',
    ru: 'Кэш настроек',
    tr: 'Ayar önbelleği',
  },
  'adminSettings.group.i18n': {
    az: 'Tərcümələr',
    ru: 'Переводы',
    tr: 'Çeviriler',
  },
  'adminSettings.group.directory': {
    az: 'Pərakəndəçi kataloqu',
    ru: 'Каталог розничных покупателей',
    tr: 'Perakendeci dizini',
  },
  'adminSettings.key.catalog.brand_request_daily_limit': {
    az: 'Gündəlik brend sorğusu limiti (24 saat)',
    ru: 'Лимит запросов бренда в сутки (24 часа)',
    tr: 'Günlük marka talebi sınırı (24 saat)',
  },
  'adminSettings.key.catalog.product_images_max': {
    az: 'Məhsul başına maksimum şəkil sayı',
    ru: 'Макс. число изображений товара',
    tr: 'Ürün başına en çok görsel',
  },
  'adminSettings.key.connection.request_ttl_days': {
    az: 'Sorğunun etibarlılıq müddəti (gün)',
    ru: 'Срок действия запроса (дни)',
    tr: 'İsteğin geçerlilik süresi (gün)',
  },
  'adminSettings.key.connection.cooldown_after_reject_days': {
    az: 'Rəddən sonra gözləmə (gün)',
    ru: 'Ожидание после отказа (дни)',
    tr: 'Ret sonrası bekleme (gün)',
  },
  'adminSettings.key.connection.cooldown_after_buyer_cancel_days': {
    az: 'Pərakəndəçi ləğvindən sonra gözləmə (gün)',
    ru: 'Ожидание после отмены покупателем (дни)',
    tr: 'Perakendeci iptali sonrası bekleme (gün)',
  },
  'adminSettings.key.connection.daily_request_quota': {
    az: 'Gündəlik sorğu kvotası',
    ru: 'Дневная квота запросов',
    tr: 'Günlük istek kotası',
  },
  'adminSettings.key.connection.block_rate_alert_pct': {
    az: 'Bloklanma faizi xəbərdarlıq həddi (%)',
    ru: 'Порог оповещения о блокировках (%)',
    tr: 'Engellenme oranı uyarı eşiği (%)',
  },
  'adminSettings.key.connection.request_expiry_interval_minutes': {
    az: 'Vaxtı keçən sorğuların yoxlanma aralığı (dəq)',
    ru: 'Интервал проверки просроченных запросов (мин)',
    tr: 'Süresi dolan istek kontrol aralığı (dk)',
  },
  'adminSettings.key.connection.request_expiry_batch_size': {
    az: 'Vaxtı keçən sorğular: bir dəfəyə say',
    ru: 'Просроченные запросы: за один проход',
    tr: 'Süresi dolan istekler: tek seferde sayı',
  },
  'adminSettings.key.connection.request_expiry_lock_seconds': {
    az: 'Vaxtı keçən sorğular: kilid müddəti (san)',
    ru: 'Просроченные запросы: время блокировки (с)',
    tr: 'Süresi dolan istekler: kilit süresi (sn)',
  },
  'adminSettings.key.delivery.auto_confirm_hours': {
    az: 'Avtomatik təsdiq (saat)',
    ru: 'Автоподтверждение (часы)',
    tr: 'Otomatik onay (saat)',
  },
  'adminSettings.key.delivery.location_mismatch_meters': {
    az: 'Ünvan uyğunsuzluğu həddi (metr)',
    ru: 'Порог несовпадения адреса (м)',
    tr: 'Konum uyuşmazlığı eşiği (metre)',
  },
  'adminSettings.key.delivery.client_clock_skew_minutes': {
    az: 'Çatdırılma vaxtı: icazəli saat fərqi (dəq)',
    ru: 'Время доставки: допустимое расхождение часов (мин)',
    tr: 'Teslim zamanı: izinli saat kayması (dk)',
  },
  'adminSettings.key.delivery.offline_max_age_hours': {
    az: 'Oflayn çatdırılma: ən çox gecikmə (saat)',
    ru: 'Офлайн-доставка: максимальная давность (часы)',
    tr: 'Çevrimdışı teslim: en çok gecikme (saat)',
  },
  'adminSettings.key.delivery.auto_confirm_interval_minutes': {
    az: 'Avtomatik təsdiq işinin intervalı (dəq)',
    ru: 'Интервал задачи автоподтверждения (мин)',
    tr: 'Otomatik onay işinin aralığı (dk)',
  },
  'adminSettings.key.delivery.auto_confirm_batch_size': {
    az: 'Avtomatik təsdiq: bir dövrdə sifariş sayı',
    ru: 'Автоподтверждение: заказов за один проход',
    tr: 'Otomatik onay: bir turdaki sipariş sayısı',
  },
  'adminSettings.key.delivery.auto_confirm_lock_seconds': {
    az: 'Avtomatik təsdiq işinin kilid müddəti (san)',
    ru: 'Блокировка задачи автоподтверждения (сек)',
    tr: 'Otomatik onay işinin kilit süresi (sn)',
  },
  'adminSettings.key.delivery.confirm_reminder_hours': {
    az: 'Təsdiq xatırlatması (təhvildən sonra, saat)',
    ru: 'Напоминание о подтверждении (через, ч)',
    tr: 'Onay hatırlatması (teslimden sonra, saat)',
  },
  'adminSettings.key.dormant.reminder_days': {
    az: 'Xatırlatma günləri',
    ru: 'Дни напоминаний',
    tr: 'Hatırlatma günleri',
  },
  'adminSettings.key.dormant.warning_day': {
    az: 'Xəbərdarlıq günü',
    ru: 'День предупреждения',
    tr: 'Uyarı günü',
  },
  'adminSettings.key.dormant.deactivate_day': {
    az: 'Passivləşdirmə günü',
    ru: 'День деактивации',
    tr: 'Pasifleştirme günü',
  },
  'adminSettings.key.dormant.delete_day': {
    az: 'Silinmə günü',
    ru: 'День удаления',
    tr: 'Silme günü',
  },
  'adminSettings.key.dormant.job_hour_utc': {
    az: 'Gecə işinin saatı (UTC)',
    ru: 'Час ночной задачи (UTC)',
    tr: 'Gece işinin saati (UTC)',
  },
  'adminSettings.key.dormant.batch_size': {
    az: 'Gecə işi: bir dəfəyə say',
    ru: 'Ночная задача: за один проход',
    tr: 'Gece işi: tek seferde sayı',
  },
  'adminSettings.key.dormant.lock_seconds': {
    az: 'Gecə işi: kilid müddəti (san)',
    ru: 'Ночная задача: время блокировки (с)',
    tr: 'Gece işi: kilit süresi (sn)',
  },
  'adminSettings.key.dormant.touch_min_interval_minutes': {
    az: 'Fəaliyyət qeydinin minimum aralığı (dəq)',
    ru: 'Мин. интервал записи активности (мин)',
    tr: 'Etkinlik kaydının en kısa aralığı (dk)',
  },
  'adminSettings.key.invitation.seller_activation_days': {
    az: 'Topdançı aktivləşdirmə dəvəti (gün)',
    ru: 'Приглашение на активацию оптовика (дни)',
    tr: 'Toptancı aktivasyon daveti (gün)',
  },
  'adminSettings.key.invitation.team_days': {
    az: 'Komanda dəvəti (gün)',
    ru: 'Приглашение в команду (дни)',
    tr: 'Ekip daveti (gün)',
  },
  'adminSettings.key.onboarding.seller_mode': {
    az: 'Topdançı qeydiyyat rejimi',
    ru: 'Режим регистрации оптовика',
    tr: 'Toptancı kayıt modu',
  },
  'adminSettings.key.seller_application.ip_max_per_hour': {
    az: 'IP üzrə saatlıq müraciət limiti',
    ru: 'Лимит заявок с IP в час',
    tr: 'IP başına saatlik başvuru sınırı',
  },
  'adminSettings.key.buyer_registration.ip_max_per_hour': {
    az: 'IP üzrə saatlıq qeydiyyat limiti',
    ru: 'Лимит регистраций с IP в час',
    tr: 'IP başına saatlik kayıt sınırı',
  },
  'adminSettings.key.onboarding.buyer_plan_code': {
    az: 'Yeni pərakəndəçinin planı',
    ru: 'План нового розничного покупателя',
    tr: 'Yeni perakendecinin planı',
  },
  'adminSettings.key.legal.data_sharing_version': {
    az: 'Məlumat paylaşımı mətninin versiyası',
    ru: 'Версия текста об обмене данными',
    tr: 'Veri paylaşım metninin sürümü',
  },
  'adminSettings.key.sms.daily_cap': {
    az: 'Gündəlik SMS limiti',
    ru: 'Дневной лимит SMS',
    tr: 'Günlük SMS sınırı',
  },
  'adminSettings.key.sms.allowed_country_codes': {
    az: 'İcazəli ölkə kodları',
    ru: 'Разрешённые коды стран',
    tr: 'İzinli ülke kodları',
  },
  'adminSettings.key.otp.code_ttl_minutes': {
    az: 'Kodun etibarlılıq müddəti (dəq)',
    ru: 'Срок действия кода (мин)',
    tr: 'Kodun geçerlilik süresi (dk)',
  },
  'adminSettings.key.otp.resend_interval_seconds': {
    az: 'Təkrar göndərmə aralığı (san)',
    ru: 'Интервал повторной отправки (с)',
    tr: 'Yeniden gönderme aralığı (sn)',
  },
  'adminSettings.key.otp.max_per_hour': {
    az: 'Nömrə üzrə saatlıq kod limiti',
    ru: 'Лимит кодов на номер в час',
    tr: 'Numara başına saatlik kod sınırı',
  },
  'adminSettings.key.otp.max_attempts': {
    az: 'Səhv cəhd limiti',
    ru: 'Лимит неверных попыток',
    tr: 'Yanlış deneme sınırı',
  },
  'adminSettings.key.otp.lock_minutes': {
    az: 'Kilid müddəti (dəq)',
    ru: 'Время блокировки (мин)',
    tr: 'Kilit süresi (dk)',
  },
  'adminSettings.key.otp.ip_max_per_hour': {
    az: 'IP üzrə saatlıq kod limiti',
    ru: 'Лимит кодов с IP в час',
    tr: 'IP başına saatlik kod sınırı',
  },
  'adminSettings.key.otp.fail_window_minutes': {
    az: 'Səhv cəhdlərin sayılma pəncərəsi (dəq)',
    ru: 'Окно подсчёта неверных попыток (мин)',
    tr: 'Yanlış deneme sayım penceresi (dk)',
  },
  'adminSettings.key.auth.access_token_minutes': {
    az: 'Giriş açarının ömrü (dəq)',
    ru: 'Срок жизни токена доступа (мин)',
    tr: 'Erişim anahtarı ömrü (dk)',
  },
  'adminSettings.key.auth.refresh_token_days': {
    az: 'Yeniləmə açarının ömrü (gün)',
    ru: 'Срок жизни токена обновления (дни)',
    tr: 'Yenileme anahtarı ömrü (gün)',
  },
  'adminSettings.key.access.permission_cache_seconds': {
    az: 'İcazə keşinin ömrü (san)',
    ru: 'Срок кэша прав (с)',
    tr: 'İzin önbelleği ömrü (sn)',
  },
  'adminSettings.key.security.require_admin_2fa': {
    az: 'Admin üçün iki mərhələli giriş məcburidir',
    ru: 'Двухфакторный вход для админа обязателен',
    tr: 'Admin için iki adımlı giriş zorunlu',
  },
  'adminSettings.key.mobile.min_version.ios': {
    az: 'Minimum versiya: iOS',
    ru: 'Минимальная версия: iOS',
    tr: 'En düşük sürüm: iOS',
  },
  'adminSettings.key.mobile.min_version.android': {
    az: 'Minimum versiya: Android',
    ru: 'Минимальная версия: Android',
    tr: 'En düşük sürüm: Android',
  },
  'adminSettings.key.mobile.recommended_version.ios': {
    az: 'Tövsiyə olunan versiya: iOS',
    ru: 'Рекомендуемая версия: iOS',
    tr: 'Önerilen sürüm: iOS',
  },
  'adminSettings.key.mobile.recommended_version.android': {
    az: 'Tövsiyə olunan versiya: Android',
    ru: 'Рекомендуемая версия: Android',
    tr: 'Önerilen sürüm: Android',
  },
  'adminSettings.key.mobile.store_url.ios': {
    az: 'Mağaza ünvanı: iOS',
    ru: 'Ссылка на магазин: iOS',
    tr: 'Mağaza adresi: iOS',
  },
  'adminSettings.key.mobile.store_url.android': {
    az: 'Mağaza ünvanı: Android',
    ru: 'Ссылка на магазин: Android',
    tr: 'Mağaza adresi: Android',
  },
  'adminSettings.key.system.maintenance': {
    az: 'Texniki xidmət rejimi',
    ru: 'Режим обслуживания',
    tr: 'Bakım modu',
  },
  'adminSettings.key.idempotency.ttl_hours': {
    az: 'Cavabın saxlanma müddəti (saat)',
    ru: 'Срок хранения ответа (часы)',
    tr: 'Yanıt saklama süresi (saat)',
  },
  'adminSettings.key.idempotency.lock_seconds': {
    az: 'Kilid müddəti (san)',
    ru: 'Время блокировки (с)',
    tr: 'Kilit süresi (sn)',
  },
  'adminSettings.key.outbox.max_attempts': {
    az: 'Maksimum cəhd sayı',
    ru: 'Максимум попыток',
    tr: 'En fazla deneme',
  },
  'adminSettings.key.outbox.poll_interval_ms': {
    az: 'Yoxlama aralığı (ms)',
    ru: 'Интервал опроса (мс)',
    tr: 'Yoklama aralığı (ms)',
  },
  'adminSettings.key.outbox.batch_size': {
    az: 'Bir dəfəyə hadisə sayı',
    ru: 'Событий за один проход',
    tr: 'Tek seferde olay sayısı',
  },
  'adminSettings.key.push.retry_delays_minutes': {
    az: 'Təkrar cəhd gözləmələri (dəq)',
    ru: 'Задержки повторных попыток (мин)',
    tr: 'Yeniden deneme beklemeleri (dk)',
  },
  'adminSettings.key.push.receipt_check_minutes': {
    az: 'Çatdırılma yoxlaması (dəq)',
    ru: 'Проверка доставки (мин)',
    tr: 'Teslim kontrolü (dk)',
  },
  'adminSettings.key.push.batch_size': {
    az: 'Bir sorğuda mesaj sayı',
    ru: 'Сообщений в одном запросе',
    tr: 'Tek istekte mesaj sayısı',
  },
  'adminSettings.key.files.upload_url_ttl_minutes': {
    az: 'Yükləmə linkinin ömrü (dəq)',
    ru: 'Срок ссылки загрузки (мин)',
    tr: 'Yükleme bağlantısı ömrü (dk)',
  },
  'adminSettings.key.files.download_url_ttl_minutes': {
    az: 'Endirmə linkinin ömrü (dəq)',
    ru: 'Срок ссылки скачивания (мин)',
    tr: 'İndirme bağlantısı ömrü (dk)',
  },
  'adminSettings.key.files.image_max_mb': {
    az: 'Şəkil üçün maksimum ölçü (MB)',
    ru: 'Макс. размер изображения (МБ)',
    tr: 'Görsel için en büyük boyut (MB)',
  },
  'adminSettings.key.catalog.new_product_days': {
    az: '"Yeni məhsullar" süzgəci (gün)',
    ru: 'Фильтр «Новинки» (дней)',
    tr: '"Yeni eklenenler" süzgeci (gün)',
  },
  'adminSettings.key.catalog.search_max_hits': {
    az: 'Məhsul axtarışı: maksimum nəticə',
    ru: 'Поиск товаров: макс. результатов',
    tr: 'Ürün araması: en çok sonuç',
  },
  'adminSettings.key.catalog.search_reindex_hour_utc': {
    az: 'Məhsul axtarışı: gecə indeksləmə saatı (UTC)',
    ru: 'Поиск товаров: час ночной индексации (UTC)',
    tr: 'Ürün araması: gece indeksleme saati (UTC)',
  },
  'adminSettings.key.catalog.search_reindex_batch_size': {
    az: 'Məhsul axtarışı: bir dəfəyə say',
    ru: 'Поиск товаров: за один проход',
    tr: 'Ürün araması: tek seferde sayı',
  },
  'adminSettings.key.catalog.search_reindex_lock_seconds': {
    az: 'Məhsul axtarışı: kilid müddəti (san)',
    ru: 'Поиск товаров: время блокировки (с)',
    tr: 'Ürün araması: kilit süresi (sn)',
  },
  'adminSettings.key.cart.max_items': {
    az: 'Səbət: maksimum sətir sayı',
    ru: 'Корзина: макс. число позиций',
    tr: 'Sepet: en çok satır',
  },
  'adminSettings.key.catalog.image_retry_delays_minutes': {
    az: 'Şəkil emalı üçün təkrar cəhd gözləmələri (dəq)',
    ru: 'Задержки повторной обработки изображения (мин)',
    tr: 'Görsel işleme yeniden deneme beklemeleri (dk)',
  },
  'adminSettings.key.documents.render_retry_delays_seconds': {
    az: 'Sənəd hazırlanması üçün təkrar cəhd gözləmələri (san)',
    ru: 'Задержки повторного формирования документа (сек)',
    tr: 'Belge üretimi yeniden deneme beklemeleri (sn)',
  },
  'adminSettings.key.files.image_max_megapixels': {
    az: 'Şəkil üçün maksimum piksel (milyon)',
    ru: 'Макс. число пикселей изображения (млн)',
    tr: 'Görsel için en çok piksel (milyon)',
  },
  'adminSettings.key.files.xlsx_max_mb': {
    az: 'Excel faylı üçün maksimum ölçü (MB)',
    ru: 'Макс. размер файла Excel (МБ)',
    tr: 'Excel dosyası için en büyük boyut (MB)',
  },
  'adminSettings.key.settings.cache_ttl_seconds': {
    az: 'Ayarlar keşinin ömrü (san)',
    ru: 'Срок кэша настроек (с)',
    tr: 'Ayar önbelleği ömrü (sn)',
  },
  'adminSettings.key.i18n.cache_ttl_seconds': {
    az: 'Tərcümə keşinin ömrü (san)',
    ru: 'Срок кэша переводов (с)',
    tr: 'Çeviri önbelleği ömrü (sn)',
  },
  'adminSettings.key.directory.reindex_hour_utc': {
    az: 'Gecə indeksləmə saatı (UTC)',
    ru: 'Час ночной индексации (UTC)',
    tr: 'Gece yeniden indeksleme saati (UTC)',
  },
  'adminSettings.key.directory.reindex_batch_size': {
    az: 'İndeksləmə: bir dəfəyə say',
    ru: 'Индексация: за один проход',
    tr: 'İndeksleme: tek seferde sayı',
  },
  'adminSettings.key.directory.reindex_lock_seconds': {
    az: 'İndeksləmə: kilid müddəti (san)',
    ru: 'Индексация: время блокировки (с)',
    tr: 'İndeksleme: kilit süresi (sn)',
  },
  'adminSettings.key.directory.search_max_per_minute': {
    az: 'İstifadəçi üzrə dəqiqəlik axtarış limiti',
    ru: 'Лимит поиска на пользователя в минуту',
    tr: 'Kullanıcı başına dakikalık arama sınırı',
  },
  // F3.1: admin birim kataloğu (US-028).
  'shell.menu.units': {
    az: 'Ölçü vahidləri',
    ru: 'Единицы измерения',
    tr: 'Birimler',
  },
  'adminUnits.title': {
    az: 'Ölçü vahidləri',
    ru: 'Единицы измерения',
    tr: 'Birimler',
  },
  'adminUnits.description': {
    az: 'Topdançılar məhsul formunda yalnız aktiv vahidləri seçə bilir. Kodlar UN/ECE Rec 20 standartına uyğundur.',
    ru: 'Оптовики выбирают в форме товара только активные единицы. Коды соответствуют стандарту UN/ECE Rec 20.',
    tr: 'Toptancılar ürün formunda yalnızca aktif birimleri seçebilir. Kodlar UN/ECE Rec 20 standardına uygundur.',
  },
  'adminUnits.create_open': {
    az: 'Yeni vahid',
    ru: 'Новая единица',
    tr: 'Yeni birim',
  },
  'adminUnits.loading': {
    az: 'Yüklənir…',
    ru: 'Загрузка…',
    tr: 'Yükleniyor…',
  },
  'adminUnits.list_title': {
    az: 'Vahidlər',
    ru: 'Единицы',
    tr: 'Birimler',
  },
  'adminUnits.empty': {
    az: 'Hələ vahid yoxdur.',
    ru: 'Единиц пока нет.',
    tr: 'Henüz birim yok.',
  },
  'adminUnits.kind.count': {
    az: 'Ədəd',
    ru: 'Штучные',
    tr: 'Adet',
  },
  'adminUnits.kind.weight': {
    az: 'Çəki',
    ru: 'Вес',
    tr: 'Ağırlık',
  },
  'adminUnits.kind.volume': {
    az: 'Həcm',
    ru: 'Объём',
    tr: 'Hacim',
  },
  'adminUnits.kind.length': {
    az: 'Uzunluq',
    ru: 'Длина',
    tr: 'Uzunluk',
  },
  'adminUnits.kind.area': {
    az: 'Sahə',
    ru: 'Площадь',
    tr: 'Alan',
  },
  'adminUnits.kind.package': {
    az: 'Qablaşdırma',
    ru: 'Упаковка',
    tr: 'Ambalaj',
  },
  'adminUnits.active': {
    az: 'Aktiv',
    ru: 'Активна',
    tr: 'Aktif',
  },
  'adminUnits.inactive': {
    az: 'Passiv',
    ru: 'Неактивна',
    tr: 'Pasif',
  },
  'adminUnits.decimal': {
    az: 'Onluq miqdar',
    ru: 'Дробное количество',
    tr: 'Ondalıklı miktar',
  },
  'adminUnits.edit': {
    az: 'Redaktə et',
    ru: 'Изменить',
    tr: 'Düzenle',
  },
  'adminUnits.activate': {
    az: 'Aktivləşdir',
    ru: 'Активировать',
    tr: 'Aktifleştir',
  },
  'adminUnits.deactivate': {
    az: 'Deaktiv et',
    ru: 'Деактивировать',
    tr: 'Pasifleştir',
  },
  'adminUnits.activated': {
    az: 'Vahid aktivləşdirildi.',
    ru: 'Единица активирована.',
    tr: 'Birim aktifleştirildi.',
  },
  'adminUnits.deactivated': {
    az: 'Vahid deaktiv edildi; yeni məhsullarda seçilə bilməz.',
    ru: 'Единица деактивирована; в новых товарах её выбрать нельзя.',
    tr: 'Birim pasifleştirildi; yeni ürünlerde seçilemez.',
  },
  'adminUnits.no_delete_hint': {
    az: 'Vahidlər silinmir: istifadədə ola bilərlər. Lazım olmayan vahidi deaktiv edin.',
    ru: 'Единицы не удаляются: они могут использоваться. Ненужную единицу деактивируйте.',
    tr: 'Birimler silinmez: kullanımda olabilirler. Gerekmeyen birimi pasifleştirin.',
  },
  'adminUnits.create_title': {
    az: 'Yeni vahid',
    ru: 'Новая единица',
    tr: 'Yeni birim',
  },
  'adminUnits.edit_title': {
    az: 'Vahidi redaktə et',
    ru: 'Изменить единицу',
    tr: 'Birimi düzenle',
  },
  'adminUnits.editor_hint': {
    az: 'Aktiv vahid topdançıların məhsul formunda dərhal görünür.',
    ru: 'Активная единица сразу появляется в форме товара у оптовиков.',
    tr: 'Aktif birim toptancıların ürün formunda hemen görünür.',
  },
  'adminUnits.cancel': {
    az: 'Ləğv et',
    ru: 'Отмена',
    tr: 'Vazgeç',
  },
  'adminUnits.save': {
    az: 'Yadda saxla',
    ru: 'Сохранить',
    tr: 'Kaydet',
  },
  'adminUnits.created': {
    az: 'Vahid yaradıldı.',
    ru: 'Единица создана.',
    tr: 'Birim oluşturuldu.',
  },
  'adminUnits.updated': {
    az: 'Vahid yeniləndi.',
    ru: 'Единица обновлена.',
    tr: 'Birim güncellendi.',
  },
  'adminUnits.field.code': {
    az: 'UN/ECE kodu',
    ru: 'Код UN/ECE',
    tr: 'UN/ECE kodu',
  },
  'adminUnits.field.kind': {
    az: 'Növ',
    ru: 'Тип',
    tr: 'Tür',
  },
  'adminUnits.field.decimal': {
    az: 'Miqdar',
    ru: 'Количество',
    tr: 'Miktar',
  },
  'adminUnits.field.name': {
    az: 'Ad',
    ru: 'Название',
    tr: 'Ad',
  },
  'adminUnits.field.abbreviation': {
    az: 'Qısaltma',
    ru: 'Сокращение',
    tr: 'Kısaltma',
  },
  'adminUnits.code_hint': {
    az: '2–3 böyük hərf və ya rəqəm, məsələn KGM. Sonradan dəyişmir.',
    ru: '2–3 заглавные буквы или цифры, например KGM. Позже не меняется.',
    tr: '2–3 büyük harf veya rakam, örneğin KGM. Sonradan değişmez.',
  },
  'adminUnits.code_locked': {
    az: 'Kod və növ dəyişdirilə bilməz.',
    ru: 'Код и тип изменить нельзя.',
    tr: 'Kod ve tür değiştirilemez.',
  },
  'adminUnits.decimal_label': {
    az: 'Onluq miqdara icazə ver (1,5 kq)',
    ru: 'Разрешить дробное количество (1,5 кг)',
    tr: 'Ondalıklı miktara izin ver (1,5 kg)',
  },
  'adminUnits.error.required': {
    az: 'Bu sahə mütləqdir.',
    ru: 'Обязательное поле.',
    tr: 'Bu alan zorunludur.',
  },
  'adminUnits.error.too_long': {
    az: 'Mətn çox uzundur.',
    ru: 'Слишком длинный текст.',
    tr: 'Metin çok uzun.',
  },
  'adminUnits.error.invalid': {
    az: 'Seçim yanlışdır.',
    ru: 'Неверный выбор.',
    tr: 'Seçim geçersiz.',
  },
  'adminUnits.error.code_required': {
    az: 'Kodu daxil edin.',
    ru: 'Введите код.',
    tr: 'Kodu girin.',
  },
  'adminUnits.error.code_invalid': {
    az: 'Kod 2–3 böyük hərf və ya rəqəmdən ibarət olmalıdır.',
    ru: 'Код должен состоять из 2–3 заглавных букв или цифр.',
    tr: 'Kod 2–3 büyük harf veya rakamdan oluşmalı.',
  },
  'adminUnits.error.factor_required': {
    az: 'Nisbəti daxil edin.',
    ru: 'Введите коэффициент.',
    tr: 'Oranı girin.',
  },
  'adminUnits.error.factor_invalid': {
    az: 'Nisbət 0-dan böyük, ən çox 6 onluq rəqəmli olmalıdır.',
    ru: 'Коэффициент должен быть больше 0, не более 6 знаков после запятой.',
    tr: "Oran 0'dan büyük, en çok 6 ondalık haneli olmalı.",
  },
  'adminUnits.failure.code_taken': {
    az: 'Bu kod artıq istifadə olunur.',
    ru: 'Этот код уже используется.',
    tr: 'Bu kod zaten kullanılıyor.',
  },
  'adminUnits.failure.kind_mismatch': {
    az: 'Yalnız eyni növ vahidlər arasında nisbət yazıla bilər.',
    ru: 'Коэффициент можно задать только между единицами одного типа.',
    tr: 'Oran yalnızca aynı türdeki birimler arasında girilebilir.',
  },
  'adminUnits.failure.same_unit': {
    az: 'Vahid özünə çevrilə bilməz.',
    ru: 'Единицу нельзя пересчитать в саму себя.',
    tr: 'Birim kendisine dönüştürülemez.',
  },
  'adminUnits.failure.reverse_exists': {
    az: 'Bu cüt üçün əks istiqamətdə nisbət artıq var.',
    ru: 'Для этой пары уже задан обратный коэффициент.',
    tr: 'Bu çift için ters yönde oran zaten var.',
  },
  'adminUnits.failure.not_found': {
    az: 'Vahid tapılmadı.',
    ru: 'Единица не найдена.',
    tr: 'Birim bulunamadı.',
  },
  'adminUnits.failure.invalid': {
    az: 'Məlumatlardan biri yanlışdır.',
    ru: 'Одно из значений неверно.',
    tr: 'Bilgilerden biri geçersiz.',
  },
  'adminUnits.choose': {
    az: 'Seçin',
    ru: 'Выберите',
    tr: 'Seçin',
  },
  'adminUnits.conversion.title': {
    az: 'Çevirmə nisbətləri',
    ru: 'Коэффициенты пересчёта',
    tr: 'Dönüşüm oranları',
  },
  'adminUnits.conversion.description': {
    az: 'Eyni növ vahidlər arasında: 1 kq = 1000 q.',
    ru: 'Между единицами одного типа: 1 кг = 1000 г.',
    tr: 'Aynı türdeki birimler arasında: 1 kg = 1000 g.',
  },
  'adminUnits.conversion.empty': {
    az: 'Hələ nisbət yoxdur.',
    ru: 'Коэффициентов пока нет.',
    tr: 'Henüz oran yok.',
  },
  'adminUnits.conversion.from': {
    az: '1 vahid',
    ru: '1 единица',
    tr: '1 birim',
  },
  'adminUnits.conversion.to': {
    az: 'Bərabərdir',
    ru: 'Равно',
    tr: 'Eşittir',
  },
  'adminUnits.conversion.factor': {
    az: 'Nisbət',
    ru: 'Коэффициент',
    tr: 'Oran',
  },
  'adminUnits.conversion.save': {
    az: 'Yadda saxla',
    ru: 'Сохранить',
    tr: 'Kaydet',
  },
  'adminUnits.conversion.saved': {
    az: 'Nisbət yadda saxlandı.',
    ru: 'Коэффициент сохранён.',
    tr: 'Oran kaydedildi.',
  },
  'adminUnits.conversion.deleted': {
    az: 'Nisbət silindi.',
    ru: 'Коэффициент удалён.',
    tr: 'Oran silindi.',
  },
  'adminUnits.conversion.delete': {
    az: 'Sil',
    ru: 'Удалить',
    tr: 'Sil',
  },
  // F3.2b: admin kategori, marka, faaliyet alanı ekranları (US-029).
  'shell.menu.categories': {
    az: 'Kateqoriyalar',
    ru: 'Категории',
    tr: 'Kategoriler',
  },
  'shell.menu.brands': {
    az: 'Brendlər',
    ru: 'Бренды',
    tr: 'Markalar',
  },
  'shell.menu.activity_types': {
    az: 'Fəaliyyət sahələri',
    ru: 'Сферы деятельности',
    tr: 'Faaliyet alanları',
  },
  'adminTaxonomy.cancel': {
    az: 'Ləğv et',
    ru: 'Отмена',
    tr: 'Vazgeç',
  },
  'adminTaxonomy.save': {
    az: 'Yadda saxla',
    ru: 'Сохранить',
    tr: 'Kaydet',
  },
  'adminTaxonomy.edit': {
    az: 'Düzəlt',
    ru: 'Изменить',
    tr: 'Düzenle',
  },
  'adminTaxonomy.active': {
    az: 'Aktiv',
    ru: 'Активна',
    tr: 'Aktif',
  },
  'adminTaxonomy.inactive': {
    az: 'Deaktiv',
    ru: 'Неактивна',
    tr: 'Pasif',
  },
  'adminTaxonomy.activate': {
    az: 'Aktiv et',
    ru: 'Активировать',
    tr: 'Aktifleştir',
  },
  'adminTaxonomy.deactivate': {
    az: 'Deaktiv et',
    ru: 'Деактивировать',
    tr: 'Pasifleştir',
  },
  'adminTaxonomy.activated': {
    az: 'Aktiv edildi.',
    ru: 'Активировано.',
    tr: 'Aktifleştirildi.',
  },
  'adminTaxonomy.deactivated': {
    az: 'Deaktiv edildi.',
    ru: 'Деактивировано.',
    tr: 'Pasifleştirildi.',
  },
  'adminTaxonomy.created': {
    az: 'Yaradıldı.',
    ru: 'Создано.',
    tr: 'Oluşturuldu.',
  },
  'adminTaxonomy.updated': {
    az: 'Dəyişikliklər yadda saxlanıldı.',
    ru: 'Изменения сохранены.',
    tr: 'Değişiklikler kaydedildi.',
  },
  'adminTaxonomy.sort_value': {
    az: 'Sıra: {value}',
    ru: 'Порядок: {value}',
    tr: 'Sıra: {value}',
  },
  'adminTaxonomy.sort_hint': {
    az: 'Kiçik nömrə siyahıda yuxarıda görünür (0–10000).',
    ru: 'Меньший номер выше в списке (0–10000).',
    tr: 'Küçük numara listede üstte görünür (0–10000).',
  },
  'adminTaxonomy.field.sort_order': {
    az: 'Sıra nömrəsi',
    ru: 'Порядковый номер',
    tr: 'Sıra numarası',
  },
  'adminTaxonomy.field.parent': {
    az: 'Üst kateqoriya',
    ru: 'Родительская категория',
    tr: 'Üst kategori',
  },
  'adminTaxonomy.error.sort_order': {
    az: '0 ilə 10000 arasında tam ədəd yazın.',
    ru: 'Введите целое число от 0 до 10000.',
    tr: '0 ile 10000 arasında tam sayı girin.',
  },
  'adminTaxonomy.failure.name_taken': {
    az: 'Bu ad artıq var.',
    ru: 'Такое название уже есть.',
    tr: 'Bu ad zaten var.',
  },
  'adminTaxonomy.failure.parent_not_found': {
    az: 'Üst kateqoriya tapılmadı. Səhifəni yeniləyin.',
    ru: 'Родительская категория не найдена. Обновите страницу.',
    tr: 'Üst kategori bulunamadı. Sayfayı yenileyin.',
  },
  'adminTaxonomy.failure.parent_inactive': {
    az: 'Deaktiv kateqoriyaya alt kateqoriya əlavə etmək olmaz.',
    ru: 'Нельзя добавить подкатегорию в неактивную категорию.',
    tr: 'Pasif kategoriye alt kategori eklenemez.',
  },
  'adminTaxonomy.failure.max_depth': {
    az: 'Kateqoriya ağacı ən çox 3 səviyyəlidir.',
    ru: 'Дерево категорий — не более 3 уровней.',
    tr: 'Kategori ağacı en çok 3 seviyelidir.',
  },
  'adminTaxonomy.failure.invalid_transition': {
    az: 'Bu əməliyyat bu statusda mümkün deyil. Səhifəni yeniləyin.',
    ru: 'Это действие недоступно в текущем статусе. Обновите страницу.',
    tr: 'Bu işlem bu durumda yapılamaz. Sayfayı yenileyin.',
  },
  'adminTaxonomy.failure.not_found': {
    az: 'Qeyd tapılmadı. Səhifəni yeniləyin.',
    ru: 'Запись не найдена. Обновите страницу.',
    tr: 'Kayıt bulunamadı. Sayfayı yenileyin.',
  },
  'adminTaxonomy.failure.invalid': {
    az: 'Məlumatı yoxlayın.',
    ru: 'Проверьте данные.',
    tr: 'Bilgileri kontrol edin.',
  },
  'adminTaxonomy.category.title': {
    az: 'Kateqoriyalar',
    ru: 'Категории',
    tr: 'Kategoriler',
  },
  'adminTaxonomy.category.description': {
    az: 'Məhsul kateqoriyalarının ağacı (ən çox 3 səviyyə). Topdançılar məhsul formunda yalnız aktiv kateqoriyaları seçə bilir.',
    ru: 'Дерево категорий товаров (не более 3 уровней). Оптовики выбирают в форме товара только активные категории.',
    tr: 'Ürün kategorisi ağacı (en çok 3 seviye). Toptancılar ürün formunda yalnızca aktif kategorileri seçebilir.',
  },
  'adminTaxonomy.category.create_open': {
    az: 'Yeni üst kateqoriya',
    ru: 'Новая категория верхнего уровня',
    tr: 'Yeni üst kategori',
  },
  'adminTaxonomy.category.create_root_title': {
    az: 'Yeni üst kateqoriya',
    ru: 'Новая категория верхнего уровня',
    tr: 'Yeni üst kategori',
  },
  'adminTaxonomy.category.create_child_title': {
    az: 'Yeni alt kateqoriya',
    ru: 'Новая подкатегория',
    tr: 'Yeni alt kategori',
  },
  'adminTaxonomy.category.edit_title': {
    az: 'Kateqoriyanı düzəlt',
    ru: 'Изменить категорию',
    tr: 'Kategoriyi düzenle',
  },
  'adminTaxonomy.category.editor_hint': {
    az: 'Ad az, ru, tr dillərində məcburidir. Üst kateqoriya sonradan dəyişmir.',
    ru: 'Название на az, ru, tr обязательно. Родительская категория потом не меняется.',
    tr: 'Ad az, ru, tr dillerinde zorunludur. Üst kategori sonradan değişmez.',
  },
  'adminTaxonomy.category.list_title': {
    az: 'Kateqoriya ağacı',
    ru: 'Дерево категорий',
    tr: 'Kategori ağacı',
  },
  'adminTaxonomy.category.summary': {
    az: '{total} kateqoriya · {active} görünür',
    ru: 'Категорий: {total} · видимых: {active}',
    tr: '{total} kategori · {active} görünür',
  },
  'adminTaxonomy.category.empty': {
    az: 'Hələ kateqoriya yoxdur.',
    ru: 'Категорий пока нет.',
    tr: 'Henüz kategori yok.',
  },
  'adminTaxonomy.category.level': {
    az: '{depth}. səviyyə',
    ru: 'Уровень {depth}',
    tr: '{depth}. seviye',
  },
  'adminTaxonomy.category.children': {
    az: '{count} alt kateqoriya',
    ru: 'Подкатегорий: {count}',
    tr: '{count} alt kategori',
  },
  'adminTaxonomy.category.add_child': {
    az: 'Alt kateqoriya',
    ru: 'Подкатегория',
    tr: 'Alt kategori',
  },
  'adminTaxonomy.category.parent_inactive': {
    az: 'Üst kateqoriya deaktivdir',
    ru: 'Родитель неактивен',
    tr: 'Üst kategori pasif',
  },
  'adminTaxonomy.category.no_delete_hint': {
    az: 'Kateqoriyalar silinmir, yalnız deaktiv edilir. Deaktiv kateqoriya və onun altındakılar məhsul formunda görünmür; mövcud məhsullar dəyişmir.',
    ru: 'Категории не удаляются, только деактивируются. Неактивная категория и её подкатегории не видны в форме товара; существующие товары не меняются.',
    tr: 'Kategoriler silinmez, yalnızca pasifleştirilir. Pasif kategori ve altındakiler ürün formunda görünmez; mevcut ürünler değişmez.',
  },
  'adminTaxonomy.activity.title': {
    az: 'Fəaliyyət sahələri',
    ru: 'Сферы деятельности',
    tr: 'Faaliyet alanları',
  },
  'adminTaxonomy.activity.description': {
    az: 'Pərakəndəçi qeydiyyat formundakı fəaliyyət sahələri siyahısı.',
    ru: 'Список сфер деятельности в форме регистрации розничного покупателя.',
    tr: 'Perakendeci kayıt formundaki faaliyet alanları listesi.',
  },
  'adminTaxonomy.activity.create_open': {
    az: 'Yeni fəaliyyət sahəsi',
    ru: 'Новая сфера деятельности',
    tr: 'Yeni faaliyet alanı',
  },
  'adminTaxonomy.activity.create_title': {
    az: 'Yeni fəaliyyət sahəsi',
    ru: 'Новая сфера деятельности',
    tr: 'Yeni faaliyet alanı',
  },
  'adminTaxonomy.activity.edit_title': {
    az: 'Fəaliyyət sahəsini düzəlt',
    ru: 'Изменить сферу деятельности',
    tr: 'Faaliyet alanını düzenle',
  },
  'adminTaxonomy.activity.editor_hint': {
    az: 'Ad az, ru, tr dillərində məcburidir; heç bir dildə təkrarlana bilməz.',
    ru: 'Название на az, ru, tr обязательно и не может повторяться ни на одном языке.',
    tr: 'Ad az, ru, tr dillerinde zorunludur; hiçbir dilde tekrarlanamaz.',
  },
  'adminTaxonomy.activity.list_title': {
    az: 'Siyahı',
    ru: 'Список',
    tr: 'Liste',
  },
  'adminTaxonomy.activity.empty': {
    az: 'Hələ fəaliyyət sahəsi yoxdur.',
    ru: 'Сфер деятельности пока нет.',
    tr: 'Henüz faaliyet alanı yok.',
  },
  'adminTaxonomy.activity.no_delete_hint': {
    az: 'Fəaliyyət sahələri silinmir. Deaktiv sahə qeydiyyat formunda görünmür; onu seçmiş pərakəndəçilər dəyişmir.',
    ru: 'Сферы деятельности не удаляются. Неактивная сфера не видна в форме регистрации; выбравшие её покупатели не затрагиваются.',
    tr: 'Faaliyet alanları silinmez. Pasif alan kayıt formunda görünmez; onu seçmiş perakendeciler etkilenmez.',
  },
  'adminTaxonomy.brand.title': {
    az: 'Brendlər',
    ru: 'Бренды',
    tr: 'Markalar',
  },
  'adminTaxonomy.brand.description': {
    az: 'Topdançıların brend sorğularını təsdiqləyin və ya rədd edin, brendləri idarə edin.',
    ru: 'Одобряйте или отклоняйте запросы оптовиков на бренды и управляйте брендами.',
    tr: 'Toptancıların marka taleplerini onaylayın veya reddedin, markaları yönetin.',
  },
  'adminTaxonomy.brand.create_open': {
    az: 'Yeni brend',
    ru: 'Новый бренд',
    tr: 'Yeni marka',
  },
  'adminTaxonomy.brand.create_title': {
    az: 'Yeni brend',
    ru: 'Новый бренд',
    tr: 'Yeni marka',
  },
  'adminTaxonomy.brand.edit_title': {
    az: 'Brend adını düzəlt',
    ru: 'Изменить название бренда',
    tr: 'Marka adını düzenle',
  },
  'adminTaxonomy.brand.editor_hint': {
    az: 'Brend adı bütün dillərdə eynidir. Böyük-kiçik hərf fərqi nəzərə alınmır; eyni ad təkrarlana bilməz.',
    ru: 'Название бренда одинаково на всех языках. Регистр не учитывается; повторять название нельзя.',
    tr: 'Marka adı tüm dillerde aynıdır. Büyük/küçük harf fark etmez; aynı ad tekrarlanamaz.',
  },
  'adminTaxonomy.brand.field_name': {
    az: 'Brend adı',
    ru: 'Название бренда',
    tr: 'Marka adı',
  },
  'adminTaxonomy.brand.created': {
    az: 'Brend yaradıldı və aktivdir.',
    ru: 'Бренд создан и активен.',
    tr: 'Marka oluşturuldu ve aktif.',
  },
  'adminTaxonomy.brand.tabs_label': {
    az: 'Brend statusu',
    ru: 'Статус бренда',
    tr: 'Marka durumu',
  },
  'adminTaxonomy.brand.tab.requested': {
    az: 'Sorğular',
    ru: 'Запросы',
    tr: 'Talepler',
  },
  'adminTaxonomy.brand.tab.active': {
    az: 'Təsdiqlənmiş',
    ru: 'Одобренные',
    tr: 'Onaylı',
  },
  'adminTaxonomy.brand.tab.rejected': {
    az: 'Rədd edilmiş',
    ru: 'Отклонённые',
    tr: 'Reddedilen',
  },
  'adminTaxonomy.brand.search_label': {
    az: 'Brend axtar',
    ru: 'Поиск бренда',
    tr: 'Marka ara',
  },
  'adminTaxonomy.brand.search_placeholder': {
    az: 'Ada görə axtar…',
    ru: 'Поиск по названию…',
    tr: 'Ada göre ara…',
  },
  'adminTaxonomy.brand.empty.requested': {
    az: 'Gözləyən sorğu yoxdur.',
    ru: 'Нет ожидающих запросов.',
    tr: 'Bekleyen talep yok.',
  },
  'adminTaxonomy.brand.empty.active': {
    az: 'Hələ təsdiqlənmiş brend yoxdur.',
    ru: 'Одобренных брендов пока нет.',
    tr: 'Henüz onaylı marka yok.',
  },
  'adminTaxonomy.brand.empty.rejected': {
    az: 'Rədd edilmiş brend yoxdur.',
    ru: 'Отклонённых брендов нет.',
    tr: 'Reddedilen marka yok.',
  },
  'adminTaxonomy.brand.no_match': {
    az: 'Axtarışa uyğun brend tapılmadı.',
    ru: 'Бренды по запросу не найдены.',
    tr: 'Aramaya uyan marka bulunamadı.',
  },
  'adminTaxonomy.brand.badge.requested': {
    az: 'Gözləyir',
    ru: 'Ожидает',
    tr: 'Bekliyor',
  },
  'adminTaxonomy.brand.badge.rejected': {
    az: 'Rədd edilib',
    ru: 'Отклонён',
    tr: 'Reddedildi',
  },
  'adminTaxonomy.brand.by_platform': {
    az: 'Platforma tərəfindən',
    ru: 'Добавлен платформой',
    tr: 'Platform ekledi',
  },
  'adminTaxonomy.brand.by_seller': {
    az: 'Sorğu: {name}',
    ru: 'Запрос: {name}',
    tr: 'Talep eden: {name}',
  },
  'adminTaxonomy.brand.unknown_seller': {
    az: 'Topdançı',
    ru: 'Оптовик',
    tr: 'Toptancı',
  },
  'adminTaxonomy.brand.created_on': {
    az: '{date}',
    ru: '{date}',
    tr: '{date}',
  },
  'adminTaxonomy.brand.decided_on': {
    az: 'Qərar: {date}',
    ru: 'Решение: {date}',
    tr: 'Karar: {date}',
  },
  'adminTaxonomy.brand.approve': {
    az: 'Təsdiqlə',
    ru: 'Одобрить',
    tr: 'Onayla',
  },
  'adminTaxonomy.brand.reject': {
    az: 'Rədd et',
    ru: 'Отклонить',
    tr: 'Reddet',
  },
  'adminTaxonomy.brand.approved': {
    az: 'Brend təsdiqləndi; topdançıya bildiriş göndərildi.',
    ru: 'Бренд одобрен; оптовику отправлено уведомление.',
    tr: 'Marka onaylandı; toptancıya bildirim gönderildi.',
  },
  'adminTaxonomy.brand.rejected': {
    az: 'Sorğu rədd edildi; topdançıya bildiriş göndərildi.',
    ru: 'Запрос отклонён; оптовику отправлено уведомление.',
    tr: 'Talep reddedildi; toptancıya bildirim gönderildi.',
  },
  'adminTaxonomy.brand.reject_eyebrow': {
    az: 'Brend sorğusu',
    ru: 'Запрос бренда',
    tr: 'Marka talebi',
  },
  'adminTaxonomy.brand.reject_title': {
    az: '«{name}» sorğusu rədd edilsin?',
    ru: 'Отклонить запрос «{name}»?',
    tr: '«{name}» talebi reddedilsin mi?',
  },
  'adminTaxonomy.brand.reject_body': {
    az: 'Bu qərar geri alınmır. Topdançıya bildiriş gedəcək; eyni ad sonra yenidən sorğu edilə bilər.',
    ru: 'Это решение нельзя отменить. Оптовик получит уведомление; то же название можно будет запросить снова.',
    tr: 'Bu karar geri alınamaz. Toptancıya bildirim gider; aynı ad sonra yeniden talep edilebilir.',
  },
  'adminTaxonomy.brand.reject_confirm': {
    az: 'Bəli, rədd et',
    ru: 'Да, отклонить',
    tr: 'Evet, reddet',
  },
  'adminTaxonomy.brand.no_delete_hint': {
    az: 'Brendlər silinmir. Deaktiv brend məhsul formunda seçilmir; mövcud məhsullar dəyişmir.',
    ru: 'Бренды не удаляются. Неактивный бренд нельзя выбрать в форме товара; существующие товары не меняются.',
    tr: 'Markalar silinmez. Pasif marka ürün formunda seçilemez; mevcut ürünler değişmez.',
  },
  // F3.3b: toptancı ürün listesi ve formu (US-030).
  'products.eyebrow': {
    az: 'Kataloq',
    ru: 'Каталог',
    tr: 'Katalog',
  },
  'products.title': {
    az: 'Məhsullar',
    ru: 'Товары',
    tr: 'Ürünler',
  },
  'products.description': {
    az: 'Məhsul kartları, variantlar və qablaşdırma səviyyələri. Dərc edilən məhsulu bağlı pərakəndəçilər görür.',
    ru: 'Карточки товаров, варианты и уровни упаковки. Опубликованный товар видят подключённые розничные покупатели.',
    tr: 'Ürün kartları, varyantlar ve ambalaj seviyeleri. Yayımlanan ürünü bağlı perakendeciler görür.',
  },
  'products.create_open': {
    az: 'Yeni məhsul',
    ru: 'Новый товар',
    tr: 'Yeni ürün',
  },
  'products.tabs_label': {
    az: 'Məhsul statusu',
    ru: 'Статус товара',
    tr: 'Ürün durumu',
  },
  'products.tab.all': {
    az: 'Hamısı',
    ru: 'Все',
    tr: 'Tümü',
  },
  'products.tab.draft': {
    az: 'Qaralama',
    ru: 'Черновики',
    tr: 'Taslak',
  },
  'products.tab.active': {
    az: 'Satışda',
    ru: 'В продаже',
    tr: 'Satışta',
  },
  'products.tab.archived': {
    az: 'Arxiv',
    ru: 'Архив',
    tr: 'Arşiv',
  },
  'products.status.draft': {
    az: 'Qaralama',
    ru: 'Черновик',
    tr: 'Taslak',
  },
  'products.status.active': {
    az: 'Satışda',
    ru: 'В продаже',
    tr: 'Satışta',
  },
  'products.status.archived': {
    az: 'Arxivdə',
    ru: 'В архиве',
    tr: 'Arşivde',
  },
  'products.search_label': {
    az: 'Məhsul axtar',
    ru: 'Поиск товара',
    tr: 'Ürün ara',
  },
  'products.search_placeholder': {
    az: 'Ad və ya SKU',
    ru: 'Название или SKU',
    tr: 'Ad veya SKU',
  },
  'products.empty.all': {
    az: 'Hələ məhsul yoxdur.',
    ru: 'Товаров пока нет.',
    tr: 'Henüz ürün yok.',
  },
  'products.empty.draft': {
    az: 'Qaralama yoxdur.',
    ru: 'Черновиков нет.',
    tr: 'Taslak yok.',
  },
  'products.empty.active': {
    az: 'Satışda olan məhsul yoxdur.',
    ru: 'Товаров в продаже нет.',
    tr: 'Satışta ürün yok.',
  },
  'products.empty.archived': {
    az: 'Arxivdə məhsul yoxdur.',
    ru: 'В архиве нет товаров.',
    tr: 'Arşivde ürün yok.',
  },
  'products.empty_hint': {
    az: 'İlk məhsulu "Yeni məhsul" ilə əlavə edin.',
    ru: 'Добавьте первый товар кнопкой «Новый товар».',
    tr: 'İlk ürünü "Yeni ürün" ile ekleyin.',
  },
  'products.no_match': {
    az: 'Axtarışa uyğun məhsul tapılmadı.',
    ru: 'По запросу товары не найдены.',
    tr: 'Aramaya uygun ürün bulunamadı.',
  },
  'products.load_more': {
    az: 'Daha çox',
    ru: 'Показать ещё',
    tr: 'Daha fazla',
  },
  'products.variant_count': {
    az: '{count} variant',
    ru: '{count, plural, one {# вариант} few {# варианта} many {# вариантов} other {# варианта}}',
    tr: '{count} varyant',
  },
  'products.updated_on': {
    az: 'Yeniləndi: {date}',
    ru: 'Обновлено: {date}',
    tr: 'Güncellendi: {date}',
  },
  'products.back': {
    az: 'Məhsullar',
    ru: 'Товары',
    tr: 'Ürünler',
  },
  'products.create_title': {
    az: 'Yeni məhsul',
    ru: 'Новый товар',
    tr: 'Yeni ürün',
  },
  'products.create_description': {
    az: 'Məhsul qaralama kimi yaradılır; yoxladıqdan sonra dərc edin.',
    ru: 'Товар создаётся как черновик; опубликуйте после проверки.',
    tr: 'Ürün taslak olarak oluşturulur; kontrol ettikten sonra yayımlayın.',
  },
  'products.edit_description': {
    az: 'Dəyişikliklər "Yadda saxla" ilə qeyd olunur.',
    ru: 'Изменения сохраняются кнопкой «Сохранить».',
    tr: 'Değişiklikler "Kaydet" ile kaydedilir.',
  },
  'products.archived_notice': {
    az: 'Məhsul arxivdədir və redaktə olunmur. Dəyişmək üçün qaralamaya qaytarın.',
    ru: 'Товар в архиве и не редактируется. Чтобы изменить, верните его в черновики.',
    tr: 'Ürün arşivde ve düzenlenemez. Değiştirmek için taslağa geri alın.',
  },
  'products.read_only_notice': {
    az: 'Məhsulları yalnız görmək icazəniz var.',
    ru: 'У вас есть право только на просмотр товаров.',
    tr: 'Ürünleri yalnızca görme izniniz var.',
  },
  'products.fix_errors': {
    az: 'Qeyd olunan sahələri düzəldin.',
    ru: 'Исправьте отмеченные поля.',
    tr: 'İşaretli alanları düzeltin.',
  },
  'products.error_state': {
    az: 'Məhsulun statusu dəyişib. Səhifəni yeniləyin.',
    ru: 'Статус товара изменился. Обновите страницу.',
    tr: 'Ürünün durumu değişti. Sayfayı yenileyin.',
  },
  'products.created': {
    az: 'Qaralama yaradıldı.',
    ru: 'Черновик создан.',
    tr: 'Taslak oluşturuldu.',
  },
  'products.saved': {
    az: 'Yadda saxlanıldı.',
    ru: 'Сохранено.',
    tr: 'Kaydedildi.',
  },
  'products.published': {
    az: 'Məhsul dərc edildi.',
    ru: 'Товар опубликован.',
    tr: 'Ürün yayımlandı.',
  },
  'products.archived': {
    az: 'Məhsul arxivləndi.',
    ru: 'Товар перенесён в архив.',
    tr: 'Ürün arşivlendi.',
  },
  'products.restored': {
    az: 'Məhsul qaralamaya qaytarıldı.',
    ru: 'Товар возвращён в черновики.',
    tr: 'Ürün taslağa geri alındı.',
  },
  'products.section.basic': {
    az: 'Əsas məlumat',
    ru: 'Основные данные',
    tr: 'Temel bilgiler',
  },
  'products.section.classification': {
    az: 'Təsnifat',
    ru: 'Классификация',
    tr: 'Sınıflandırma',
  },
  'products.section.variants': {
    az: 'Variantlar',
    ru: 'Варианты',
    tr: 'Varyantlar',
  },
  'products.section.variants_hint': {
    az: 'Hər variantın öz SKU-su və qablaşdırma səviyyələri var.',
    ru: 'У каждого варианта свой SKU и уровни упаковки.',
    tr: "Her varyantın kendi SKU'su ve ambalaj seviyeleri vardır.",
  },
  'products.section.visibility': {
    az: 'Görünürlük',
    ru: 'Видимость',
    tr: 'Görünürlük',
  },
  'products.section.visibility_hint': {
    az: 'Məhsulu hansı pərakəndəçilərin görəcəyi.',
    ru: 'Какие розничные покупатели увидят товар.',
    tr: 'Ürünü hangi perakendecilerin göreceği.',
  },
  'products.language_tabs': {
    az: 'Dil',
    ru: 'Язык',
    tr: 'Dil',
  },
  'products.field.sku': {
    az: 'Məhsul SKU',
    ru: 'SKU товара',
    tr: 'Ürün SKU',
  },
  'products.field.sku_hint': {
    az: 'Hərf, rəqəm, . _ - /; boşluqsuz.',
    ru: 'Буквы, цифры, . _ - /; без пробелов.',
    tr: 'Harf, rakam, . _ - /; boşluksuz.',
  },
  'products.field.name': {
    az: 'Ad ({lang})',
    ru: 'Название ({lang})',
    tr: 'Ad ({lang})',
  },
  'products.field.name_hint': {
    az: 'Ən azı bir dildə doldurun; boş dildə başqa dildəki ad göstərilir.',
    ru: 'Заполните хотя бы на одном языке; для пустого языка показывается название на другом.',
    tr: 'En az bir dilde doldurun; boş dilde başka dildeki ad gösterilir.',
  },
  'products.field.description': {
    az: 'Təsvir ({lang})',
    ru: 'Описание ({lang})',
    tr: 'Açıklama ({lang})',
  },
  'products.field.category': {
    az: 'Kateqoriya',
    ru: 'Категория',
    tr: 'Kategori',
  },
  'products.field.category_placeholder': {
    az: 'Kateqoriya seçin',
    ru: 'Выберите категорию',
    tr: 'Kategori seçin',
  },
  'products.category_unavailable_option': {
    az: 'Hazırkı kateqoriya (deaktiv)',
    ru: 'Текущая категория (неактивна)',
    tr: 'Mevcut kategori (pasif)',
  },
  'products.category_unavailable': {
    az: 'Bu kateqoriya artıq aktiv deyil. Pərakəndəçilər üçün aktiv kateqoriya seçin.',
    ru: 'Эта категория больше не активна. Выберите активную категорию для покупателей.',
    tr: 'Bu kategori artık aktif değil. Perakendeciler için aktif bir kategori seçin.',
  },
  'products.field.brand': {
    az: 'Brend',
    ru: 'Бренд',
    tr: 'Marka',
  },
  'products.field.base_unit': {
    az: 'Əsas ölçü vahidi',
    ru: 'Базовая единица',
    tr: 'Temel birim',
  },
  'products.field.base_unit_hint': {
    az: 'Qalıq və miqdarlar bu vahidlə hesablanır.',
    ru: 'Остатки и количества считаются в этой единице.',
    tr: 'Stok ve miktarlar bu birimle hesaplanır.',
  },
  'products.field.has_expiry': {
    az: 'Son istifadə tarixi var',
    ru: 'Есть срок годности',
    tr: 'Son kullanma tarihi var',
  },
  'products.field.shelf_life': {
    az: 'Saxlama müddəti (ay)',
    ru: 'Срок хранения (мес.)',
    tr: 'Raf ömrü (ay)',
  },
  'products.field.variant_sku': {
    az: 'Variant SKU',
    ru: 'SKU варианта',
    tr: 'Varyant SKU',
  },
  'products.field.gtin': {
    az: 'Barkod (GTIN)',
    ru: 'Штрихкод (GTIN)',
    tr: 'Barkod (GTIN)',
  },
  'products.field.gtin_hint': {
    az: '8, 12, 13 və ya 14 rəqəm; məcburi deyil.',
    ru: '8, 12, 13 или 14 цифр; необязательно.',
    tr: '8, 12, 13 veya 14 hane; zorunlu değil.',
  },
  'products.brand.none': {
    az: 'Brendsiz',
    ru: 'Без бренда',
    tr: 'Markasız',
  },
  'products.brand.pending': {
    az: 'Təsdiq gözləyir',
    ru: 'Ожидает одобрения',
    tr: 'Onay bekliyor',
  },
  'products.brand.choose': {
    az: 'Brend seç',
    ru: 'Выбрать бренд',
    tr: 'Marka seç',
  },
  'products.brand.change': {
    az: 'Dəyiş',
    ru: 'Изменить',
    tr: 'Değiştir',
  },
  'products.brand.clear': {
    az: 'Brendi sil',
    ru: 'Убрать бренд',
    tr: 'Markayı kaldır',
  },
  'products.brand.search_label': {
    az: 'Brend axtar',
    ru: 'Поиск бренда',
    tr: 'Marka ara',
  },
  'products.brand.search_placeholder': {
    az: 'Brend adı',
    ru: 'Название бренда',
    tr: 'Marka adı',
  },
  'products.brand.results': {
    az: 'Brendlər',
    ru: 'Бренды',
    tr: 'Markalar',
  },
  'products.brand.no_match': {
    az: 'Uyğun brend yoxdur.',
    ru: 'Подходящих брендов нет.',
    tr: 'Uygun marka yok.',
  },
  'products.brand.request_hint': {
    az: 'Siyahıda yoxdursa, platformaya sorğu göndərin. Təsdiqə qədər məhsul qaralama kimi saxlanılır.',
    ru: 'Если бренда нет в списке, отправьте запрос платформе. До одобрения товар сохраняется как черновик.',
    tr: 'Listede yoksa platforma talep gönderin. Onaya kadar ürün taslak olarak kaydedilir.',
  },
  'products.brand.request': {
    az: '«{name}» üçün sorğu göndər',
    ru: 'Запросить «{name}»',
    tr: '«{name}» için talep gönder',
  },
  'products.brand.request_taken': {
    az: 'Bu adda brend və ya sorğu artıq var; siyahıdan seçin.',
    ru: 'Бренд или запрос с таким названием уже есть; выберите из списка.',
    tr: 'Bu adda marka veya talep zaten var; listeden seçin.',
  },
  'products.brand.pending_hint': {
    az: 'Brend təsdiqlənənə qədər məhsul dərc edilə bilməz.',
    ru: 'Пока бренд не одобрен, товар нельзя опубликовать.',
    tr: 'Marka onaylanana kadar ürün yayımlanamaz.',
  },
  'products.cancel': {
    az: 'Ləğv et',
    ru: 'Отмена',
    tr: 'İptal',
  },
  'products.publish_blocked_brand': {
    az: 'Dərc üçün brendin təsdiqi gözlənilir.',
    ru: 'Для публикации нужно одобрение бренда.',
    tr: 'Yayın için markanın onayı bekleniyor.',
  },
  'products.action.save_draft': {
    az: 'Qaralama kimi saxla',
    ru: 'Сохранить черновик',
    tr: 'Taslak olarak kaydet',
  },
  'products.action.save': {
    az: 'Yadda saxla',
    ru: 'Сохранить',
    tr: 'Kaydet',
  },
  'products.action.publish': {
    az: 'Dərc et',
    ru: 'Опубликовать',
    tr: 'Yayımla',
  },
  'products.action.archive': {
    az: 'Arxivlə',
    ru: 'В архив',
    tr: 'Arşivle',
  },
  'products.action.restore': {
    az: 'Qaralamaya qaytar',
    ru: 'Вернуть в черновики',
    tr: 'Taslağa geri al',
  },
  'products.visibility.all': {
    az: 'Bütün bağlı pərakəndəçilər',
    ru: 'Все подключённые покупатели',
    tr: 'Tüm bağlı perakendeciler',
  },
  'products.visibility.all_hint': {
    az: 'Məhdudiyyət yoxdur.',
    ru: 'Без ограничений.',
    tr: 'Kısıt yok.',
  },
  'products.visibility.selected': {
    az: 'Yalnız seçilənlər',
    ru: 'Только выбранные',
    tr: 'Yalnız seçilenler',
  },
  'products.visibility.selected_hint': {
    az: 'Bölgəsi və ya qiymət siyahısı uyğun gələn pərakəndəçi görür.',
    ru: 'Видит покупатель, у которого подходит регион или прайс-лист.',
    tr: 'Bölgesi veya fiyat listesi uyan perakendeci görür.',
  },
  'products.visibility.selected_list': {
    az: 'Seçilən bölgələr',
    ru: 'Выбранные регионы',
    tr: 'Seçilen bölgeler',
  },
  'products.visibility.search_label': {
    az: 'Bölgə axtar',
    ru: 'Поиск региона',
    tr: 'Bölge ara',
  },
  'products.visibility.search_placeholder': {
    az: 'Şəhər və ya rayon',
    ru: 'Город или район',
    tr: 'Şehir veya ilçe',
  },
  'products.variant.add': {
    az: 'Variant əlavə et',
    ru: 'Добавить вариант',
    tr: 'Varyant ekle',
  },
  'products.variant.title_new': {
    az: 'Yeni variant',
    ru: 'Новый вариант',
    tr: 'Yeni varyant',
  },
  'products.variant.new': {
    az: 'yeni',
    ru: 'новый',
    tr: 'yeni',
  },
  'products.variant.remove': {
    az: 'Variantı çıxar',
    ru: 'Убрать вариант',
    tr: 'Varyantı kaldır',
  },
  'products.variant.archived': {
    az: 'Arxivdəki variantlar ({count})',
    ru: 'Варианты в архиве ({count})',
    tr: 'Arşivdeki varyantlar ({count})',
  },
  'products.variant.archived_hint': {
    az: 'Çıxarılan variant yadda saxlayanda arxivlənir; SKU-su yenidən istifadə olunmur.',
    ru: 'Убранный вариант при сохранении уходит в архив; его SKU нельзя использовать снова.',
    tr: "Kaldırılan varyant kaydedince arşivlenir; SKU'su yeniden kullanılamaz.",
  },
  'products.variant.restore': {
    az: 'Bərpa et',
    ru: 'Восстановить',
    tr: 'Geri al',
  },
  'products.attribute.title': {
    az: 'Xüsusiyyətlər',
    ru: 'Характеристики',
    tr: 'Özellikler',
  },
  'products.attribute.add': {
    az: 'Xüsusiyyət əlavə et',
    ru: 'Добавить характеристику',
    tr: 'Özellik ekle',
  },
  'products.attribute.empty': {
    az: 'Məsələn: həcm → 400 ml, rəng → qırmızı.',
    ru: 'Например: объём → 400 мл, цвет → красный.',
    tr: 'Örneğin: hacim → 400 ml, renk → kırmızı.',
  },
  'products.attribute.key': {
    az: 'Xüsusiyyət adı',
    ru: 'Название характеристики',
    tr: 'Özellik adı',
  },
  'products.attribute.key_placeholder': {
    az: 'həcm',
    ru: 'объём',
    tr: 'hacim',
  },
  'products.attribute.value': {
    az: 'Dəyər',
    ru: 'Значение',
    tr: 'Değer',
  },
  'products.attribute.value_placeholder': {
    az: '400 ml',
    ru: '400 мл',
    tr: '400 ml',
  },
  'products.attribute.remove': {
    az: 'Xüsusiyyəti sil',
    ru: 'Удалить характеристику',
    tr: 'Özelliği sil',
  },
  'products.packaging.title': {
    az: 'Qablaşdırma səviyyələri',
    ru: 'Уровни упаковки',
    tr: 'Ambalaj seviyeleri',
  },
  'products.packaging.hint': {
    az: 'Ədəd → daxili paket → qutu → palet; pərakəndəçi yalnız satış vahidində sifariş verir.',
    ru: 'Штука → внутренняя упаковка → коробка → паллета; покупатель заказывает только в единицах продажи.',
    tr: 'Adet → iç paket → koli → palet; perakendeci yalnız satış biriminde sipariş verir.',
  },
  'products.packaging.add': {
    az: '{level} əlavə et',
    ru: 'Добавить: {level}',
    tr: '{level} ekle',
  },
  'products.packaging.remove': {
    az: 'Səviyyəni sil',
    ru: 'Удалить уровень',
    tr: 'Seviyeyi sil',
  },
  'products.packaging.unit': {
    az: 'Vahid',
    ru: 'Единица',
    tr: 'Birim',
  },
  'products.packaging.baseQty': {
    az: 'İçindəki əsas vahid',
    ru: 'Базовых единиц внутри',
    tr: 'İçindeki temel birim',
  },
  'products.packaging.isSalesUnit': {
    az: 'Satış vahidi',
    ru: 'Единица продажи',
    tr: 'Satış birimi',
  },
  'products.packaging.sales_unit_badge': {
    az: 'Satış vahidi',
    ru: 'Единица продажи',
    tr: 'Satış birimi',
  },
  'products.packaging.minOrderQty': {
    az: 'Minimum sifariş',
    ru: 'Минимальный заказ',
    tr: 'En az sipariş',
  },
  'products.packaging.orderMultiple': {
    az: 'Sifariş addımı',
    ru: 'Кратность заказа',
    tr: 'Sipariş katı',
  },
  'products.level.unit': {
    az: 'Ədəd',
    ru: 'Штука',
    tr: 'Adet',
  },
  'products.level.inner': {
    az: 'Daxili paket',
    ru: 'Внутренняя упаковка',
    tr: 'İç paket',
  },
  'products.level.case': {
    az: 'Qutu',
    ru: 'Коробка',
    tr: 'Koli',
  },
  'products.level.pallet': {
    az: 'Palet',
    ru: 'Паллета',
    tr: 'Palet',
  },
  'products.error.required': {
    az: 'Bu sahə məcburidir.',
    ru: 'Обязательное поле.',
    tr: 'Bu alan zorunludur.',
  },
  'products.error.invalid': {
    az: 'Dəyər yanlışdır.',
    ru: 'Неверное значение.',
    tr: 'Değer geçersiz.',
  },
  'products.error.too_long': {
    az: 'Çox uzundur.',
    ru: 'Слишком длинно.',
    tr: 'Çok uzun.',
  },
  'products.error.taken': {
    az: 'Bu SKU artıq istifadə olunur.',
    ru: 'Этот SKU уже используется.',
    tr: 'Bu SKU zaten kullanılıyor.',
  },
  'products.error.duplicate': {
    az: 'Təkrarlanır.',
    ru: 'Повторяется.',
    tr: 'Tekrarlanıyor.',
  },
  'products.error.invalid_gtin': {
    az: 'Barkod yanlışdır (nəzarət rəqəmi uyğun gəlmir).',
    ru: 'Неверный штрихкод (не сходится контрольная цифра).',
    tr: 'Barkod geçersiz (kontrol hanesi tutmuyor).',
  },
  'products.error.positive': {
    az: 'Sıfırdan böyük olmalıdır.',
    ru: 'Должно быть больше нуля.',
    tr: 'Sıfırdan büyük olmalı.',
  },
  'products.error.inactive': {
    az: 'Bu qeyd artıq aktiv deyil; başqasını seçin.',
    ru: 'Эта запись больше не активна; выберите другую.',
    tr: 'Bu kayıt artık aktif değil; başka birini seçin.',
  },
  'products.error.not_found': {
    az: 'Tapılmadı.',
    ru: 'Не найдено.',
    tr: 'Bulunamadı.',
  },
  'products.error.not_approved': {
    az: 'Brend hələ təsdiqlənməyib; məhsul dərc edilə bilməz.',
    ru: 'Бренд ещё не одобрен; товар нельзя опубликовать.',
    tr: 'Marka henüz onaylanmadı; ürün yayımlanamaz.',
  },
  'products.error.must_be_one': {
    az: 'Ədəd səviyyəsində miqdar 1 olmalıdır.',
    ru: 'Для уровня «штука» количество должно быть 1.',
    tr: 'Adet seviyesinde miktar 1 olmalı.',
  },
  'products.error.must_match_base_unit': {
    az: 'Ədəd səviyyəsinin vahidi əsas vahid olmalıdır.',
    ru: 'Единица уровня «штука» должна совпадать с базовой.',
    tr: 'Adet seviyesinin birimi temel birim olmalı.',
  },
  'products.error.integer_required': {
    az: 'Bu vahiddə tam ədəd olmalıdır.',
    ru: 'Для этой единицы нужно целое число.',
    tr: 'Bu birimde tam sayı olmalı.',
  },
  'products.error.not_multiple_of_order_multiple': {
    az: 'Minimum sifariş sifariş addımının qatı olmalıdır.',
    ru: 'Минимальный заказ должен быть кратен шагу заказа.',
    tr: 'En az sipariş, sipariş katının katı olmalı.',
  },
  'products.error.not_increasing': {
    az: 'Böyük səviyyə əvvəlkindən çox əsas vahid saxlamalıdır.',
    ru: 'Больший уровень должен содержать больше базовых единиц, чем предыдущий.',
    tr: 'Büyük seviye öncekinden fazla temel birim içermeli.',
  },
  'products.error.sales_unit_required': {
    az: 'Ən azı bir satış vahidi seçin.',
    ru: 'Выберите хотя бы одну единицу продажи.',
    tr: 'En az bir satış birimi seçin.',
  },
  'products.error.must_be_empty': {
    az: 'Son istifadə tarixi olmayan məhsulda boş qalmalıdır.',
    ru: 'Для товара без срока годности поле должно быть пустым.',
    tr: 'Son kullanma tarihi olmayan üründe boş kalmalı.',
  },
  'products.error.too_many': {
    az: 'Çox sayda dəyər.',
    ru: 'Слишком много значений.',
    tr: 'Çok fazla değer.',
  },
  'products.images.title': {
    az: 'Şəkillər',
    ru: 'Изображения',
    tr: 'Görseller',
  },
  'products.images.description': {
    az: 'JPEG, PNG və ya WebP. İlk şəkil örtük şəklidir; sıranı oxlarla dəyişin.',
    ru: 'JPEG, PNG или WebP. Первое изображение — обложка; порядок меняется стрелками.',
    tr: 'JPEG, PNG veya WebP. İlk görsel kapak görselidir; sırayı oklarla değiştirin.',
  },
  'products.images.save_first': {
    az: 'Şəkil əlavə etmək üçün əvvəlcə məhsulu qaralama kimi saxlayın.',
    ru: 'Чтобы добавить изображения, сначала сохраните товар как черновик.',
    tr: 'Görsel eklemek için önce ürünü taslak olarak kaydedin.',
  },
  'products.images.add': {
    az: 'Şəkil əlavə et',
    ru: 'Добавить изображение',
    tr: 'Görsel ekle',
  },
  'products.images.uploading': {
    az: 'Yüklənir…',
    ru: 'Загрузка…',
    tr: 'Yükleniyor…',
  },
  'products.images.processing': {
    az: 'Hazırlanır…',
    ru: 'Обрабатывается…',
    tr: 'Hazırlanıyor…',
  },
  'products.images.failed': {
    az: 'Şəkil emal olunmadı. Silib yenidən yükləyin.',
    ru: 'Не удалось обработать. Удалите и загрузите снова.',
    tr: 'Görsel işlenemedi. Silip yeniden yükleyin.',
  },
  'products.images.cover': {
    az: 'Örtük',
    ru: 'Обложка',
    tr: 'Kapak',
  },
  'products.images.make_cover': {
    az: 'Örtük et',
    ru: 'Сделать обложкой',
    tr: 'Kapak yap',
  },
  'products.images.move_left': {
    az: 'Şəkil {position}: sola köçür',
    ru: 'Переместить изображение {position} влево',
    tr: 'Görsel {position}: sola taşı',
  },
  'products.images.move_right': {
    az: 'Şəkil {position}: sağa köçür',
    ru: 'Переместить изображение {position} вправо',
    tr: 'Görsel {position}: sağa taşı',
  },
  'products.images.remove': {
    az: 'Sil',
    ru: 'Удалить',
    tr: 'Sil',
  },
  'products.images.remove_label': {
    az: 'Şəkil {position}: sil',
    ru: 'Удалить изображение {position}',
    tr: 'Görsel {position}: sil',
  },
  'products.images.alt': {
    az: 'Məhsul şəkli {position}',
    ru: 'Изображение товара {position}',
    tr: 'Ürün görseli {position}',
  },
  'products.images.empty': {
    az: 'Şəkil yoxdur.',
    ru: 'Изображений нет.',
    tr: 'Görsel yok.',
  },
  'products.images.notice.uploaded': {
    az: 'Şəkil yükləndi.',
    ru: 'Изображение загружено.',
    tr: 'Görsel yüklendi.',
  },
  'products.images.notice.removed': {
    az: 'Şəkil silindi.',
    ru: 'Изображение удалено.',
    tr: 'Görsel silindi.',
  },
  'products.images.notice.reordered': {
    az: 'Sıra yadda saxlanıldı.',
    ru: 'Порядок сохранён.',
    tr: 'Sıra kaydedildi.',
  },
  'products.images.error.type': {
    az: 'Yalnız JPEG, PNG və ya WebP faylı seçin.',
    ru: 'Выберите файл JPEG, PNG или WebP.',
    tr: 'Yalnız JPEG, PNG veya WebP dosyası seçin.',
  },
  'products.images.error.size': {
    az: 'Fayl çox böyükdür.',
    ru: 'Файл слишком большой.',
    tr: 'Dosya çok büyük.',
  },
  'products.images.error.limit': {
    az: 'Bu məhsul üçün şəkil limitinə çatdınız.',
    ru: 'Достигнут лимит изображений для товара.',
    tr: 'Bu ürün için görsel sınırına ulaştınız.',
  },
  'products.images.error.failed': {
    az: 'Əməliyyat alınmadı. Yenidən cəhd edin.',
    ru: 'Не удалось выполнить. Попробуйте снова.',
    tr: 'İşlem yapılamadı. Tekrar deneyin.',
  },
  'products.discard.title': {
    az: 'Saxlanmamış dəyişikliklər var',
    ru: 'Есть несохранённые изменения',
    tr: 'Kaydedilmemiş değişiklikler var',
  },
  'products.discard.body': {
    az: 'Məhsulu arxivləsəniz, saxlanmamış dəyişikliklər itəcək.',
    ru: 'Если архивировать товар, несохранённые изменения пропадут.',
    tr: 'Ürünü arşivlerseniz kaydedilmemiş değişiklikler kaybolur.',
  },
  'products.discard.cancel': {
    az: 'Geri qayıt',
    ru: 'Вернуться',
    tr: 'Geri dön',
  },
  'products.discard.confirm': {
    az: 'Yenə də arxivlə',
    ru: 'Всё равно архивировать',
    tr: 'Yine de arşivle',
  },
  'products.error.regions_required': {
    az: 'Ən azı bir bölgə və ya qiymət siyahısı seçin.',
    ru: 'Выберите хотя бы один регион или прайс-лист.',
    tr: 'En az bir bölge veya fiyat listesi seçin.',
  },
  // F3.6b: fiyat listeleri sayfası, ürün formundaki fiyat kartı, fiyat kaynağı (taslak, onay bekliyor).
  'prices.eyebrow': {
    az: 'Qiymətlər',
    ru: 'Цены',
    tr: 'Fiyatlar',
  },
  'prices.title': {
    az: 'Qiymət siyahıları',
    ru: 'Прайс-листы',
    tr: 'Fiyat listeleri',
  },
  'prices.description': {
    az: 'Müştərilərinizə tətbiq olunan qiymət siyahıları. İlk siyahı standart olur; standart siyahı təyin olunmamış bütün müştərilərə tətbiq edilir.',
    ru: 'Прайс-листы для ваших клиентов. Первый список становится основным; основной действует для всех клиентов без назначенного списка.',
    tr: 'Müşterilerinize uygulanan fiyat listeleri. İlk liste varsayılan olur; varsayılan liste, liste atanmamış tüm müşterilere uygulanır.',
  },
  'prices.create_open': {
    az: 'Yeni siyahı',
    ru: 'Новый прайс-лист',
    tr: 'Yeni liste',
  },
  'prices.items_hint': {
    az: 'Qiymətlər hər məhsulun səhifəsində, qablaşdırma səviyyəsinə görə daxil edilir.',
    ru: 'Цены вводятся на странице каждого товара, по уровню упаковки.',
    tr: 'Fiyatlar her ürünün sayfasında, ambalaj seviyesine göre girilir.',
  },
  'prices.items_hint_link': {
    az: 'Məhsullara keç',
    ru: 'Перейти к товарам',
    tr: 'Ürünlere git',
  },
  'prices.empty': {
    az: 'Hələ qiymət siyahısı yoxdur.',
    ru: 'Прайс-листов пока нет.',
    tr: 'Henüz fiyat listesi yok.',
  },
  'prices.empty_hint': {
    az: 'Yaratdığınız ilk siyahı standart siyahı olacaq.',
    ru: 'Первый созданный прайс-лист станет основным.',
    tr: 'Oluşturduğunuz ilk liste varsayılan liste olur.',
  },
  'prices.done.default': {
    az: '«{name}» indi standart siyahıdır.',
    ru: '«{name}» теперь основной прайс-лист.',
    tr: '«{name}» artık varsayılan liste.',
  },
  'prices.done.archived': {
    az: '«{name}» arxivləndi.',
    ru: '«{name}» перемещён в архив.',
    tr: '«{name}» arşivlendi.',
  },
  'prices.done.restored': {
    az: '«{name}» bərpa edildi.',
    ru: '«{name}» восстановлен.',
    tr: '«{name}» geri alındı.',
  },
  'prices.done.saved': {
    az: '«{name}» yadda saxlanıldı.',
    ru: '«{name}» сохранён.',
    tr: '«{name}» kaydedildi.',
  },
  'prices.badge.default': {
    az: 'Standart',
    ru: 'Основной',
    tr: 'Varsayılan',
  },
  'prices.badge.archived': {
    az: 'Arxiv',
    ru: 'Архив',
    tr: 'Arşiv',
  },
  'prices.vat_included': {
    az: 'ƏDV daxil',
    ru: 'С НДС',
    tr: 'KDV dahil',
  },
  'prices.vat_excluded': {
    az: 'ƏDV xaric',
    ru: 'Без НДС',
    tr: 'KDV hariç',
  },
  'prices.vat_included_rate': {
    az: 'ƏDV daxil, {rate}%',
    ru: 'С НДС, {rate}%',
    tr: 'KDV dahil, %{rate}',
  },
  'prices.vat_excluded_rate': {
    az: 'ƏDV xaric, {rate}%',
    ru: 'Без НДС, {rate}%',
    tr: 'KDV hariç, %{rate}',
  },
  'prices.item_count': {
    az: '{count} qiymət',
    ru: '{count, plural, one {# цена} few {# цены} many {# цен} other {# цены}}',
    tr: '{count} fiyat',
  },
  'prices.action.edit': {
    az: 'Düzəliş et',
    ru: 'Изменить',
    tr: 'Düzenle',
  },
  'prices.action.make_default': {
    az: 'Standart et',
    ru: 'Сделать основным',
    tr: 'Varsayılan yap',
  },
  'prices.action.archive': {
    az: 'Arxivlə',
    ru: 'В архив',
    tr: 'Arşivle',
  },
  'prices.action.restore': {
    az: 'Bərpa et',
    ru: 'Восстановить',
    tr: 'Geri al',
  },
  'prices.dialog.create_title': {
    az: 'Yeni qiymət siyahısı',
    ru: 'Новый прайс-лист',
    tr: 'Yeni fiyat listesi',
  },
  'prices.dialog.edit_title': {
    az: 'Qiymət siyahısını düzəlt',
    ru: 'Изменить прайс-лист',
    tr: 'Fiyat listesini düzenle',
  },
  'prices.dialog.first_default': {
    az: 'Bu ilk siyahınızdır, standart siyahı olacaq.',
    ru: 'Это ваш первый прайс-лист, он станет основным.',
    tr: 'Bu ilk listeniz, varsayılan liste olacak.',
  },
  'prices.dialog.make_default': {
    az: 'Standart siyahı et',
    ru: 'Сделать основным',
    tr: 'Varsayılan liste yap',
  },
  'prices.dialog.cancel': {
    az: 'Bağla',
    ru: 'Закрыть',
    tr: 'Kapat',
  },
  'prices.dialog.saving': {
    az: 'Saxlanılır…',
    ru: 'Сохранение…',
    tr: 'Kaydediliyor…',
  },
  'prices.dialog.save': {
    az: 'Yadda saxla',
    ru: 'Сохранить',
    tr: 'Kaydet',
  },
  'prices.field.name': {
    az: 'Ad',
    ru: 'Название',
    tr: 'Ad',
  },
  'prices.field.name_placeholder': {
    az: 'Məs. Əsas, Topdan, VIP',
    ru: 'Напр. Основной, Оптовый, VIP',
    tr: 'Örn. Temel, Toptan, VIP',
  },
  'prices.field.currency': {
    az: 'Valyuta',
    ru: 'Валюта',
    tr: 'Para birimi',
  },
  'prices.field.currency_hint': {
    az: 'Hesabınızın valyutası.',
    ru: 'Валюта вашего аккаунта.',
    tr: 'Hesabınızın para birimi.',
  },
  'prices.field.currency_locked': {
    az: 'Valyuta sonradan dəyişmir.',
    ru: 'Валюту нельзя изменить.',
    tr: 'Para birimi sonradan değişmez.',
  },
  'prices.field.vat_rate': {
    az: 'ƏDV dərəcəsi, %',
    ru: 'Ставка НДС, %',
    tr: 'KDV oranı, %',
  },
  'prices.field.vat_rate_hint': {
    az: '0–100, ən çox 2 onluq.',
    ru: '0–100, не более 2 знаков после запятой.',
    tr: '0–100, en çok 2 ondalık.',
  },
  'prices.field.vat_mode': {
    az: 'Qiymətlər',
    ru: 'Цены',
    tr: 'Fiyatlar',
  },
  'prices.invalid.name': {
    az: 'Ad 1–{max} simvol olmalıdır.',
    ru: 'Название: от 1 до {max} символов.',
    tr: 'Ad 1–{max} karakter olmalı.',
  },
  'prices.invalid.currency': {
    az: 'Valyuta 3 hərfli kod olmalıdır (məs. AZN).',
    ru: 'Валюта: трёхбуквенный код (напр. AZN).',
    tr: 'Para birimi 3 harfli kod olmalı (örn. AZN).',
  },
  'prices.invalid.vatRate': {
    az: '0 ilə 100 arasında, ən çox 2 onluqlu ədəd daxil edin.',
    ru: 'Введите число от 0 до 100, не более 2 знаков после запятой.',
    tr: '0 ile 100 arasında, en çok 2 ondalıklı bir sayı girin.',
  },
  'prices.error.currency_mismatch': {
    az: 'Siyahının valyutası hesabınızın valyutası ilə eyni olmalıdır: {currency}.',
    ru: 'Валюта прайс-листа должна совпадать с валютой аккаунта: {currency}.',
    tr: 'Listenin para birimi hesabınızınkiyle aynı olmalı: {currency}.',
  },
  'prices.card.title': {
    az: 'Qiymətlər',
    ru: 'Цены',
    tr: 'Fiyatlar',
  },
  'prices.card.description': {
    az: 'Satış vahidi başına qiymət. Yeni qiyməti daxil edin; boş qalan sətir dəyişmir.',
    ru: 'Цена за единицу продажи. Введите новую цену; пустые строки не меняются.',
    tr: 'Satış birimi başına fiyat. Yeni fiyatı girin; boş bırakılan satır değişmez.',
  },
  'prices.card.list': {
    az: 'Qiymət siyahısı',
    ru: 'Прайс-лист',
    tr: 'Fiyat listesi',
  },
  'prices.card.list_default': {
    az: '{name} (standart)',
    ru: '{name} (основной)',
    tr: '{name} (varsayılan)',
  },
  'prices.card.no_lists': {
    az: 'Qiymət daxil etmək üçün əvvəlcə qiymət siyahısı yaradın.',
    ru: 'Чтобы ввести цены, сначала создайте прайс-лист.',
    tr: 'Fiyat girmek için önce bir fiyat listesi oluşturun.',
  },
  'prices.card.no_lists_link': {
    az: 'Qiymət siyahıları',
    ru: 'Прайс-листы',
    tr: 'Fiyat listeleri',
  },
  'prices.card.no_sales_units': {
    az: 'Aktiv variantlarda satış vahidi olan qablaşdırma yoxdur. Variantlar bölməsində satış vahidini seçin.',
    ru: 'У активных вариантов нет упаковки, отмеченной как единица продажи. Отметьте её в разделе вариантов.',
    tr: 'Aktif varyantlarda satış birimi olan ambalaj yok. Varyantlar bölümünde satış birimini seçin.',
  },
  'prices.card.no_price': {
    az: 'Qiymət yoxdur',
    ru: 'Цены нет',
    tr: 'Fiyat yok',
  },
  'prices.card.current': {
    az: 'İndi: {price} {currency}',
    ru: 'Сейчас: {price} {currency}',
    tr: 'Şu an: {price} {currency}',
  },
  'prices.card.scheduled': {
    az: '{date} tarixindən: {price} {currency}',
    ru: 'С {date}: {price} {currency}',
    tr: '{date} tarihinden: {price} {currency}',
  },
  'prices.card.new_price': {
    az: 'Yeni qiymət',
    ru: 'Новая цена',
    tr: 'Yeni fiyat',
  },
  'prices.card.new_price_for': {
    az: 'Yeni qiymət: {label}',
    ru: 'Новая цена: {label}',
    tr: 'Yeni fiyat: {label}',
  },
  'prices.card.invalid_price': {
    az: 'Məs. 12.50 (ən çox 4 onluq).',
    ru: 'Напр. 12.50 (не более 4 знаков).',
    tr: 'Örn. 12.50 (en çok 4 ondalık).',
  },
  'prices.card.starts': {
    az: 'Qüvvəyə minir',
    ru: 'Действует',
    tr: 'Geçerlilik',
  },
  'prices.card.mode_now': {
    az: 'Dərhal',
    ru: 'Сразу',
    tr: 'Hemen',
  },
  'prices.card.mode_scheduled': {
    az: 'Tarixdən',
    ru: 'С даты',
    tr: 'Tarihten',
  },
  'prices.card.day': {
    az: 'Qüvvəyə minmə tarixi',
    ru: 'Дата начала действия',
    tr: 'Geçerlilik tarihi',
  },
  'prices.card.day_hint': {
    az: 'Qiymət həmin gün saat 00:00-da (sizin saat qurşağınızda) qüvvəyə minir.',
    ru: 'Цена начнёт действовать в 00:00 этого дня (в вашем часовом поясе).',
    tr: "Fiyat o gün saat 00:00'da (sizin saat diliminizde) geçerli olur.",
  },
  'prices.card.invalid_day': {
    az: 'Sabah və ya daha sonrakı bir gün seçin.',
    ru: 'Выберите завтрашний или более поздний день.',
    tr: 'Yarın veya daha sonraki bir gün seçin.',
  },
  'prices.card.saving': {
    az: 'Saxlanılır…',
    ru: 'Сохранение…',
    tr: 'Kaydediliyor…',
  },
  'prices.card.save': {
    az: 'Qiymətləri yadda saxla',
    ru: 'Сохранить цены',
    tr: 'Fiyatları kaydet',
  },
  'prices.card.nothing_to_save': {
    az: 'Ən azı bir yeni qiymət daxil edin.',
    ru: 'Введите хотя бы одну новую цену.',
    tr: 'En az bir yeni fiyat girin.',
  },
  'prices.card.saved_now': {
    az: '{count} qiymət yadda saxlanıldı və dərhal qüvvəyə mindi.',
    ru: 'Сохранено цен: {count}, действуют сразу.',
    tr: '{count} fiyat kaydedildi ve hemen geçerli oldu.',
  },
  'prices.card.saved_scheduled': {
    az: '{count} qiymət yadda saxlanıldı; {date} tarixindən qüvvəyə minəcək.',
    ru: 'Сохранено цен: {count}; начнут действовать с {date}.',
    tr: '{count} fiyat kaydedildi; {date} tarihinden geçerli olacak.',
  },
  'prices.explain.title': {
    az: 'Müştəri üçün yoxla',
    ru: 'Проверить для клиента',
    tr: 'Müşteri için kontrol et',
  },
  'prices.explain.description': {
    az: 'Müştərini seçin: hər sətirdə onun görəcəyi qiymət və qiymətin mənbəyi göstərilir.',
    ru: 'Выберите клиента: в каждой строке появится его цена и её источник.',
    tr: 'Müşteriyi seçin: her satırda göreceği fiyat ve fiyatın kaynağı görünür.',
  },
  'prices.explain.customer': {
    az: 'Müştəri',
    ru: 'Клиент',
    tr: 'Müşteri',
  },
  'prices.explain.choose': {
    az: 'Müştəri seçin',
    ru: 'Выберите клиента',
    tr: 'Müşteri seçin',
  },
  'prices.explain.unnamed': {
    az: 'Adı görünməyən müştəri',
    ru: 'Клиент без названия',
    tr: 'Adı görünmeyen müşteri',
  },
  'prices.explain.more': {
    az: 'Daha çox müştəri',
    ru: 'Больше клиентов',
    tr: 'Daha fazla müşteri',
  },
  'prices.explain.no_customers': {
    az: 'Aktiv müştəriniz yoxdur.',
    ru: 'Нет активных клиентов.',
    tr: 'Aktif müşteriniz yok.',
  },
  'prices.explain.none': {
    az: 'Bu müştəri üçün qiymət yoxdur (səbətə əlavə edilə bilməz)',
    ru: 'Для этого клиента цены нет (нельзя добавить в корзину)',
    tr: 'Bu müşteri için fiyat yok (sepete eklenemez)',
  },
  'prices.explain.price': {
    az: 'Müştəri üçün: {price} {currency}',
    ru: 'Для клиента: {price} {currency}',
    tr: 'Müşteri için: {price} {currency}',
  },
  'prices.explain.source_with_list': {
    az: '{source}: {name}',
    ru: '{source}: {name}',
    tr: '{source}: {name}',
  },
  'prices.source.branch_price': {
    az: 'Filial qiyməti',
    ru: 'Цена филиала',
    tr: 'Şube fiyatı',
  },
  'prices.source.customer_price': {
    az: 'Müştəri qiyməti',
    ru: 'Цена клиента',
    tr: 'Müşteri fiyatı',
  },
  'prices.source.price_list': {
    az: 'Təyin olunmuş siyahı',
    ru: 'Назначенный прайс-лист',
    tr: 'Atanmış liste',
  },
  'prices.source.default_list': {
    az: 'Standart siyahı',
    ru: 'Основной прайс-лист',
    tr: 'Varsayılan liste',
  },
  'prices.source.none': {
    az: 'Qiymət yoxdur',
    ru: 'Цены нет',
    tr: 'Fiyat yok',
  },
  // F3.5b: Excel içe aktarma sihirbazı (taslak, onay bekliyor).
  'products.import_open': {
    az: 'Excel ilə idxal',
    ru: 'Импорт из Excel',
    tr: 'Excel ile içe aktar',
  },
  'imports.wizard.eyebrow': {
    az: 'Məhsullar',
    ru: 'Товары',
    tr: 'Ürünler',
  },
  'imports.wizard.title': {
    az: 'Excel ilə idxal',
    ru: 'Импорт из Excel',
    tr: 'Excel ile içe aktarma',
  },
  'imports.wizard.description': {
    az: 'Məhsul siyahınızı şablonla yükləyin: əvvəlcə yoxlanılır, nəticəni görüb təsdiqlədikdən sonra tətbiq olunur.',
    ru: 'Загрузите список товаров по шаблону: сначала он проверяется, а применяется только после вашего подтверждения.',
    tr: 'Ürün listenizi şablonla yükleyin: önce kontrol edilir, sonucu görüp onayladıktan sonra uygulanır.',
  },
  'imports.wizard.back_to_products': {
    az: 'Məhsullara qayıt',
    ru: 'К товарам',
    tr: 'Ürünlere dön',
  },
  'imports.wizard.no_access': {
    az: 'Excel idxalı üçün icazəniz yoxdur.',
    ru: 'У вас нет права на импорт из Excel.',
    tr: 'Excel içe aktarma yetkiniz yok.',
  },
  'imports.wizard.loading': {
    az: 'Yüklənir…',
    ru: 'Загрузка…',
    tr: 'Yükleniyor…',
  },
  'imports.wizard.steps_label': {
    az: 'İdxal mərhələləri',
    ru: 'Этапы импорта',
    tr: 'İçe aktarma adımları',
  },
  'imports.wizard.step.upload': {
    az: 'Fayl',
    ru: 'Файл',
    tr: 'Dosya',
  },
  'imports.wizard.step.check': {
    az: 'Yoxlama',
    ru: 'Проверка',
    tr: 'Kontrol',
  },
  'imports.wizard.step.confirm': {
    az: 'Təsdiq',
    ru: 'Подтверждение',
    tr: 'Onay',
  },
  'imports.wizard.step.result': {
    az: 'Nəticə',
    ru: 'Результат',
    tr: 'Sonuç',
  },
  'imports.wizard.template_title': {
    az: '1. Şablonu endirin',
    ru: '1. Скачайте шаблон',
    tr: '1. Şablonu indirin',
  },
  'imports.wizard.template_hint': {
    az: 'Sütun adlarını dəyişməyin; izahlar "Təlimat" səhifəsindədir. Eyni SKU olan məhsul yenilənir.',
    ru: 'Не меняйте названия столбцов; пояснения — на листе «Инструкция». Товар с тем же SKU обновляется.',
    tr: 'Sütun adlarını değiştirmeyin; açıklamalar "Açıklama" sayfasında. Aynı SKU’lu ürün güncellenir.',
  },
  'imports.wizard.template_download': {
    az: 'Şablonu endir',
    ru: 'Скачать шаблон',
    tr: 'Şablonu indir',
  },
  'imports.wizard.template_loading': {
    az: 'Hazırlanır…',
    ru: 'Готовится…',
    tr: 'Hazırlanıyor…',
  },
  'imports.wizard.drop_title': {
    az: '2. Doldurulmuş faylı seçin və ya bura atın',
    ru: '2. Выберите заполненный файл или перетащите его сюда',
    tr: '2. Doldurulmuş dosyayı seçin veya buraya bırakın',
  },
  'imports.wizard.drop_hint': {
    az: 'Yalnız .xlsx faylı',
    ru: 'Только файл .xlsx',
    tr: 'Yalnız .xlsx dosyası',
  },
  'imports.wizard.uploading': {
    az: 'Fayl yüklənir…',
    ru: 'Файл загружается…',
    tr: 'Dosya yükleniyor…',
  },
  'imports.wizard.upload_error.type': {
    az: 'Yalnız .xlsx faylı seçin.',
    ru: 'Выберите файл .xlsx.',
    tr: 'Yalnız .xlsx dosyası seçin.',
  },
  'imports.wizard.upload_error.size': {
    az: 'Fayl çox böyükdür.',
    ru: 'Файл слишком большой.',
    tr: 'Dosya çok büyük.',
  },
  'imports.wizard.upload_error.forbidden': {
    az: 'Excel idxalı üçün icazəniz yoxdur.',
    ru: 'У вас нет права на импорт из Excel.',
    tr: 'Excel içe aktarma yetkiniz yok.',
  },
  'imports.wizard.upload_error.failed': {
    az: 'Fayl yüklənmədi. Yenidən cəhd edin.',
    ru: 'Не удалось загрузить файл. Попробуйте ещё раз.',
    tr: 'Dosya yüklenemedi. Tekrar deneyin.',
  },
  'imports.wizard.upload_error.template': {
    az: 'Şablon hazırlanmadı. Yenidən cəhd edin.',
    ru: 'Не удалось подготовить шаблон. Попробуйте ещё раз.',
    tr: 'Şablon hazırlanamadı. Tekrar deneyin.',
  },
  'imports.wizard.checking_title': {
    az: 'Fayl yoxlanılır…',
    ru: 'Файл проверяется…',
    tr: 'Dosya kontrol ediliyor…',
  },
  'imports.wizard.checking_body': {
    az: 'Bu bir neçə dəqiqə çəkə bilər. Səhifəni bağlasanız da yoxlama davam edir.',
    ru: 'Это может занять несколько минут. Проверка продолжится, даже если закрыть страницу.',
    tr: 'Bu birkaç dakika sürebilir. Sayfayı kapatsanız da kontrol sürer.',
  },
  'imports.wizard.preview_title': {
    az: 'Yoxlamanın nəticəsi',
    ru: 'Результат проверки',
    tr: 'Kontrol sonucu',
  },
  'imports.wizard.preview_body': {
    az: 'Təsdiqlədikdə yalnız xətasız sətirlər tətbiq olunur. Yeni məhsullar qaralama kimi yaranır.',
    ru: 'После подтверждения применяются только строки без ошибок. Новые товары создаются как черновики.',
    tr: 'Onayladığınızda yalnız hatasız satırlar uygulanır. Yeni ürünler taslak olarak açılır.',
  },
  'imports.wizard.preview_nothing': {
    az: 'Tətbiq olunacaq sətir yoxdur. Xətaları düzəldib faylı yenidən yükləyin.',
    ru: 'Нет строк для применения. Исправьте ошибки и загрузите файл снова.',
    tr: 'Uygulanacak satır yok. Hataları düzeltip dosyayı yeniden yükleyin.',
  },
  'imports.wizard.stat.insert': {
    az: 'Əlavə olunacaq',
    ru: 'Будет добавлено',
    tr: 'Eklenecek',
  },
  'imports.wizard.stat.update': {
    az: 'Yenilənəcək',
    ru: 'Будет обновлено',
    tr: 'Güncellenecek',
  },
  'imports.wizard.stat.error': {
    az: 'Xətalı',
    ru: 'С ошибками',
    tr: 'Hatalı',
  },
  'imports.wizard.stat.warning': {
    az: 'Xəbərdarlıqla',
    ru: 'С предупреждением',
    tr: 'Uyarılı',
  },
  'imports.wizard.problems_title': {
    az: 'Problemli sətirlər',
    ru: 'Строки с проблемами',
    tr: 'Sorunlu satırlar',
  },
  'imports.wizard.problems_more': {
    az: 'İlk {shown} sətir göstərilir ({total} sətirdən); tam siyahı hesabatdadır.',
    ru: 'Показаны первые {shown} из {total} строк; полный список — в отчёте.',
    tr: '{total} satırdan ilk {shown} satır gösteriliyor; tam liste raporda.',
  },
  'imports.wizard.col_row': {
    az: 'Sətir',
    ru: 'Строка',
    tr: 'Satır',
  },
  'imports.wizard.col_problem': {
    az: 'Problem',
    ru: 'Проблема',
    tr: 'Sorun',
  },
  'imports.wizard.future_price_hint': {
    az: 'Məhsulun gələcək tarixli qiyməti varsa, idxal olunan qiymət o tarixə qədər qüvvədə olur.',
    ru: 'Если у товара есть цена с будущей датой, импортированная цена действует до этой даты.',
    tr: 'Ürünün ileri tarihli fiyatı varsa, içe aktarılan fiyat o tarihe kadar geçerli olur.',
  },
  'imports.wizard.expires_at': {
    az: 'Təsdiqlənməzsə, bu nəticə {at} silinəcək.',
    ru: 'Если не подтвердить, результат будет удалён {at}.',
    tr: 'Onaylanmazsa bu sonuç {at} tarihinde silinir.',
  },
  'imports.wizard.new_file': {
    az: 'Başqa fayl',
    ru: 'Другой файл',
    tr: 'Başka dosya',
  },
  'imports.wizard.download_problems': {
    az: 'Problemlər hesabatını endir',
    ru: 'Скачать отчёт о проблемах',
    tr: 'Sorun raporunu indir',
  },
  'imports.wizard.confirm': {
    az: 'Təsdiqlə və tətbiq et ({count})',
    ru: 'Подтвердить и применить ({count})',
    tr: 'Onayla ve uygula ({count})',
  },
  'imports.wizard.applying_short': {
    az: 'Göndərilir…',
    ru: 'Отправка…',
    tr: 'Gönderiliyor…',
  },
  'imports.wizard.apply_error.not_allowed': {
    az: 'Bu nəticəni yalnız faylı yükləyən, qiymət icazəsi olan istifadəçi təsdiqləyə bilər.',
    ru: 'Подтвердить результат может только загрузивший файл пользователь с правом на цены.',
    tr: 'Bu sonucu yalnız dosyayı yükleyen ve fiyat yetkisi olan kullanıcı onaylayabilir.',
  },
  'imports.wizard.apply_error.expired': {
    az: 'Nəticənin müddəti bitib. Faylı yenidən yükləyin.',
    ru: 'Срок результата истёк. Загрузите файл снова.',
    tr: 'Sonucun süresi doldu. Dosyayı yeniden yükleyin.',
  },
  'imports.wizard.apply_error.moved': {
    az: 'İdxal artıq başladılıb; vəziyyəti yeniləyirik.',
    ru: 'Импорт уже запущен; обновляем состояние.',
    tr: 'İçe aktarma zaten başlatıldı; durum yenileniyor.',
  },
  'imports.wizard.apply_error.failed': {
    az: 'Təsdiq göndərilmədi. Yenidən cəhd edin.',
    ru: 'Не удалось отправить подтверждение. Попробуйте ещё раз.',
    tr: 'Onay gönderilemedi. Tekrar deneyin.',
  },
  'imports.wizard.applying_title': {
    az: 'Tətbiq olunur…',
    ru: 'Применяется…',
    tr: 'Uygulanıyor…',
  },
  'imports.wizard.applying_body': {
    az: 'Sətirlər hissə-hissə yazılır. Səhifəni bağlasanız da proses davam edir.',
    ru: 'Строки записываются частями. Процесс продолжится, даже если закрыть страницу.',
    tr: 'Satırlar parça parça yazılıyor. Sayfayı kapatsanız da işlem sürer.',
  },
  'imports.wizard.applying_rows': {
    az: '{done} / {total} sətir',
    ru: '{done} / {total} строк',
    tr: '{done} / {total} satır',
  },
  'imports.wizard.done_title': {
    az: 'İdxal tamamlandı',
    ru: 'Импорт завершён',
    tr: 'İçe aktarma tamamlandı',
  },
  'imports.wizard.done_body': {
    az: '{applied} sətir tətbiq olundu, {skipped} sətir tətbiq olunmadı.',
    ru: 'Применено строк: {applied}, не применено: {skipped}.',
    tr: '{applied} satır uygulandı, {skipped} satır uygulanmadı.',
  },
  'imports.wizard.download_result': {
    az: 'Nəticə hesabatını endir',
    ru: 'Скачать отчёт о результате',
    tr: 'Sonuç raporunu indir',
  },
  'imports.wizard.to_products': {
    az: 'Məhsullara bax',
    ru: 'Перейти к товарам',
    tr: 'Ürünlere git',
  },
  'imports.wizard.new_import': {
    az: 'Yeni idxal',
    ru: 'Новый импорт',
    tr: 'Yeni içe aktarma',
  },
  'imports.wizard.done_draft_hint': {
    az: 'Yeni məhsullar qaralamadadır; satışa çıxarmaq üçün məhsul səhifəsində dərc edin.',
    ru: 'Новые товары в черновиках; чтобы начать продажу, опубликуйте их на странице товара.',
    tr: 'Yeni ürünler taslakta; satışa açmak için ürün sayfasında yayınlayın.',
  },
  'imports.wizard.failure.FILE_INVALID': {
    az: 'Fayl oxunmadı',
    ru: 'Файл не прочитан',
    tr: 'Dosya okunamadı',
  },
  'imports.wizard.failure.IMPORT_TOO_MANY_ROWS': {
    az: 'Faylda çox sətir var',
    ru: 'В файле слишком много строк',
    tr: 'Dosyada çok fazla satır var',
  },
  'imports.wizard.failure.APPLY_FAILED': {
    az: 'Tətbiq yarımçıq dayandı',
    ru: 'Применение прервано',
    tr: 'Uygulama yarıda kaldı',
  },
  'imports.wizard.failure.TIMED_OUT': {
    az: 'Tətbiq vaxtında bitmədi',
    ru: 'Применение не завершилось вовремя',
    tr: 'Uygulama zamanında bitmedi',
  },
  'imports.wizard.failure.CONNECTION_INACTIVE': {
    az: 'Müştəri ilə əlaqə bitib',
    ru: 'Связь с клиентом завершена',
    tr: 'Müşteriyle bağlantı bitti',
  },
  'imports.wizard.failed_none': {
    az: 'Heç bir sətir tətbiq olunmadı. Faylı və şablonu yoxlayıb yenidən yükləyin.',
    ru: 'Ни одна строка не применена. Проверьте файл по шаблону и загрузите снова.',
    tr: 'Hiçbir satır uygulanmadı. Dosyayı şablona göre kontrol edip yeniden yükleyin.',
  },
  'imports.wizard.failed_partial': {
    az: 'Faylın ilk {applied} sətri tətbiq olundu, qalanları tətbiq olunmadı. Eyni faylı yenidən yükləyə bilərsiniz: mövcud SKU-lar sadəcə yenilənir.',
    ru: 'Первые {applied} строк файла применены, остальные — нет. Можно загрузить тот же файл снова: существующие SKU просто обновятся.',
    tr: 'Dosyanın ilk {applied} satırı uygulandı, kalanlar uygulanmadı. Aynı dosyayı yeniden yükleyebilirsiniz: var olan SKU’lar yalnız güncellenir.',
  },
  'imports.wizard.missing_title': {
    az: 'İdxal tapılmadı',
    ru: 'Импорт не найден',
    tr: 'İçe aktarma bulunamadı',
  },
  'imports.wizard.missing_body': {
    az: 'Nəticənin müddəti bitmiş və ya başqa müəssisəyə aid ola bilər. Faylı yenidən yükləyin.',
    ru: 'Срок результата мог истечь, или он относится к другой компании. Загрузите файл снова.',
    tr: 'Sonucun süresi dolmuş ya da başka bir işletmeye ait olabilir. Dosyayı yeniden yükleyin.',
  },
  'imports.wizard.start_over': {
    az: 'Yenidən başla',
    ru: 'Начать заново',
    tr: 'Baştan başla',
  },
  'customers.row.prices': {
    az: 'Xüsusi qiymətlər',
    ru: 'Особые цены',
    tr: 'Özel fiyatlar',
  },
  'customerPrices.title': {
    az: 'Xüsusi qiymətlər',
    ru: 'Особые цены',
    tr: 'Özel fiyatlar',
  },
  'customerPrices.description': {
    az: 'Bu müştəri üçün qiymət siyahısının əvəzinə tətbiq olunan qiymətlər. Qiymət sifarişə köçürülür; dəyişiklik köhnə sifarişlərə təsir etmir.',
    ru: 'Цены, которые для этого клиента применяются вместо прайс-листа. Цена копируется в заказ; изменение не влияет на старые заказы.',
    tr: 'Bu müşteri için fiyat listesi yerine uygulanan fiyatlar. Fiyat siparişe kopyalanır; değişiklik eski siparişleri etkilemez.',
  },
  'customerPrices.back': {
    az: 'Müştərilər',
    ru: 'Клиенты',
    tr: 'Müşteriler',
  },
  'customerPrices.import': {
    az: 'Excel ilə yüklə',
    ru: 'Загрузить из Excel',
    tr: 'Excel ile yükle',
  },
  'customerPrices.no_access': {
    az: 'Qiymətlərə baxmaq icazəniz yoxdur.',
    ru: 'У вас нет доступа к ценам.',
    tr: 'Fiyatları görme izniniz yok.',
  },
  'customerPrices.retry': {
    az: 'Yenidən cəhd et',
    ru: 'Повторить',
    tr: 'Yeniden dene',
  },
  'customerPrices.loading': {
    az: 'Yüklənir…',
    ru: 'Загрузка…',
    tr: 'Yükleniyor…',
  },
  'customerPrices.more': {
    az: 'Daha çox',
    ru: 'Показать ещё',
    tr: 'Daha fazla',
  },
  'customerPrices.empty_title': {
    az: 'Xüsusi qiymət yoxdur',
    ru: 'Особых цен нет',
    tr: 'Özel fiyat yok',
  },
  'customerPrices.empty_body': {
    az: 'Bu müştəri hələ qiymət siyahısının qiymətlərini görür. Tək qiyməti məhsulun "Qiymətlər" kartında müştərini seçərək, çox qiyməti Excel ilə yazın.',
    ru: 'Этот клиент пока видит цены из прайс-листа. Одну цену задайте в карточке «Цены» товара, выбрав клиента, много цен — через Excel.',
    tr: 'Bu müşteri henüz fiyat listesi fiyatlarını görüyor. Tek fiyatı ürünün "Fiyatlar" kartında müşteriyi seçerek, çok fiyatı Excel ile girin.',
  },
  'customerPrices.no_current': {
    az: 'Hələ qüvvədə deyil',
    ru: 'Ещё не действует',
    tr: 'Henüz geçerli değil',
  },
  'customerPrices.current': {
    az: 'İndiki qiymət: {price} · {date} tarixindən',
    ru: 'Текущая цена: {price} · с {date}',
    tr: 'Şu anki fiyat: {price} · {date} tarihinden',
  },
  'customerPrices.scheduled': {
    az: '{date} tarixindən: {price}',
    ru: 'С {date}: {price}',
    tr: '{date} tarihinden: {price}',
  },
  'customerPrices.edit': {
    az: 'Dəyiş',
    ru: 'Изменить',
    tr: 'Değiştir',
  },
  'customerPrices.remove': {
    az: 'Sil',
    ru: 'Удалить',
    tr: 'Kaldır',
  },
  'customerPrices.remove_confirm': {
    az: 'Müştəri yenidən siyahı qiymətini görəcək.',
    ru: 'Клиент снова увидит цену из прайс-листа.',
    tr: 'Müşteri yeniden liste fiyatını görecek.',
  },
  'customerPrices.remove_yes': {
    az: 'Bəli, sil',
    ru: 'Да, удалить',
    tr: 'Evet, kaldır',
  },
  'customerPrices.removing': {
    az: 'Silinir…',
    ru: 'Удаление…',
    tr: 'Kaldırılıyor…',
  },
  'customerPrices.cancel': {
    az: 'Ləğv et',
    ru: 'Отмена',
    tr: 'Vazgeç',
  },
  'customerPrices.new_price': {
    az: 'Yeni qiymət',
    ru: 'Новая цена',
    tr: 'Yeni fiyat',
  },
  'customerPrices.invalid_price': {
    az: 'Düzgün qiymət yazın (məs. 12,50).',
    ru: 'Введите корректную цену (напр. 12,50).',
    tr: 'Geçerli bir fiyat yazın (ör. 12,50).',
  },
  'customerPrices.starts': {
    az: 'Qüvvəyə minir',
    ru: 'Вступает в силу',
    tr: 'Geçerlilik',
  },
  'customerPrices.mode_now': {
    az: 'Dərhal',
    ru: 'Сразу',
    tr: 'Hemen',
  },
  'customerPrices.mode_scheduled': {
    az: 'Tarixdən',
    ru: 'С даты',
    tr: 'Tarihten',
  },
  'customerPrices.day': {
    az: 'Başlama günü',
    ru: 'День начала',
    tr: 'Başlangıç günü',
  },
  'customerPrices.invalid_day': {
    az: 'Ən tezi sabahkı günü seçin.',
    ru: 'Выберите день не раньше завтрашнего.',
    tr: 'En erken yarını seçin.',
  },
  'customerPrices.save': {
    az: 'Yadda saxla',
    ru: 'Сохранить',
    tr: 'Kaydet',
  },
  'customerPrices.saving': {
    az: 'Saxlanılır…',
    ru: 'Сохранение…',
    tr: 'Kaydediliyor…',
  },
  'customerPrices.not_connected': {
    az: 'Bu müştəri ilə aktiv əlaqə yoxdur; qiymət yazmaq olmur.',
    ru: 'С этим клиентом нет активной связи; задать цену нельзя.',
    tr: 'Bu müşteriyle aktif bağlantı yok; fiyat yazılamaz.',
  },
  'prices.customer.saved': {
    az: 'Müştəri qiyməti saxlanıldı',
    ru: 'Цена клиента сохранена',
    tr: 'Müşteri fiyatı kaydedildi',
  },
  'prices.customer.price_for': {
    az: '{label} üçün müştəri qiyməti',
    ru: 'Цена клиента для {label}',
    tr: '{label} için müşteri fiyatı',
  },
  'prices.customer.placeholder': {
    az: 'Müştəri qiyməti',
    ru: 'Цена клиента',
    tr: 'Müşteri fiyatı',
  },
  'prices.customer.save': {
    az: 'Müştəriyə saxla',
    ru: 'Сохранить для клиента',
    tr: 'Müşteriye kaydet',
  },
  'imports.wizard.load_failed_title': {
    az: 'İdxal yüklənmədi',
    ru: 'Не удалось загрузить импорт',
    tr: 'İçe aktarma yüklenemedi',
  },
  'imports.wizard.load_failed_body': {
    az: 'Bağlantı və ya server xətası. Bir az sonra yenidən cəhd edin; önizləmə itməyib.',
    ru: 'Ошибка сети или сервера. Повторите чуть позже; предпросмотр не потерян.',
    tr: 'Ağ veya sunucu hatası. Biraz sonra yeniden deneyin; önizleme kaybolmadı.',
  },
  'imports.wizard.retry': {
    az: 'Yenidən cəhd et',
    ru: 'Повторить',
    tr: 'Yeniden dene',
  },
  'imports.wizard.template_hint_customer': {
    az: 'Şablon seçilmiş müştəri üçün SKU, ad və indiki qiymətlə dolu gəlir; yalnız "Müştəri qiyməti" sütununu doldurun.',
    ru: 'Шаблон приходит заполненным для выбранного клиента: SKU, название и текущая цена; заполните только столбец «Цена клиента».',
    tr: 'Şablon seçilen müşteri için SKU, ad ve şu anki fiyatla dolu gelir; yalnız "Müşteri fiyatı" sütununu doldurun.',
  },
  'imports.wizard.kind_label': {
    az: 'İdxal növü',
    ru: 'Тип импорта',
    tr: 'İçe aktarma türü',
  },
  'imports.wizard.kind.products': {
    az: 'Məhsullar',
    ru: 'Товары',
    tr: 'Ürünler',
  },
  'imports.wizard.kind.customer_prices': {
    az: 'Müştəri qiymətləri',
    ru: 'Цены клиента',
    tr: 'Müşteri fiyatları',
  },
  'imports.wizard.buyer_label': {
    az: 'Müştəri',
    ru: 'Клиент',
    tr: 'Müşteri',
  },
  'imports.wizard.buyer_choose': {
    az: 'Müştərini seçin',
    ru: 'Выберите клиента',
    tr: 'Müşteriyi seçin',
  },
  'imports.wizard.buyer_selected': {
    az: 'Seçilmiş müştəri',
    ru: 'Выбранный клиент',
    tr: 'Seçili müşteri',
  },
  'imports.wizard.buyer_unnamed': {
    az: 'Adsız müştəri',
    ru: 'Клиент без названия',
    tr: 'Adsız müşteri',
  },
  'imports.wizard.buyer_more': {
    az: 'Daha çox müştəri',
    ru: 'Ещё клиенты',
    tr: 'Daha fazla müşteri',
  },
  'imports.wizard.buyer_none': {
    az: 'Aktiv müştəri yoxdur.',
    ru: 'Нет активных клиентов.',
    tr: 'Aktif müşteri yok.',
  },
  'imports.wizard.buyer_hint': {
    az: 'Bir fayl bir müştəri üçündür.',
    ru: 'Один файл — один клиент.',
    tr: 'Bir dosya bir müşteri içindir.',
  },
  'imports.wizard.stat_customer.insert': {
    az: 'Yeni qiymət',
    ru: 'Новая цена',
    tr: 'Yeni fiyat',
  },
  'imports.wizard.stat_customer.update': {
    az: 'Dəyişəcək',
    ru: 'Изменится',
    tr: 'Değişecek',
  },
  'imports.wizard.stat_customer.error': {
    az: 'Xətalı',
    ru: 'С ошибками',
    tr: 'Hatalı',
  },
  'imports.wizard.stat_customer.warning': {
    az: 'Dəyişməyən',
    ru: 'Без изменений',
    tr: 'Değişmeyen',
  },
  'imports.wizard.customer_price_hint': {
    az: 'Qiymətlər təsdiqdən dərhal sonra qüvvəyə minir; boş qiymət xanası olan sətirlərə toxunulmur.',
    ru: 'Цены вступают в силу сразу после подтверждения; строки с пустой ценой не меняются.',
    tr: 'Fiyatlar onaydan hemen sonra geçerli olur; fiyat hücresi boş satırlara dokunulmaz.',
  },
  'imports.wizard.to_customer_prices': {
    az: 'Müştərinin qiymətlərinə keç',
    ru: 'К ценам клиента',
    tr: 'Müşterinin fiyatlarına git',
  },
  // F3.11c: Excel ile stok sayımı (sihirbaz + stok ekranı düğmesi).
  'imports.wizard.kind.stock': { az: 'Anbar qalığı', ru: 'Остатки склада', tr: 'Depo stoğu' },
  'imports.wizard.template_hint_stock': {
    az: 'Şablon seçilmiş anbarın məhsulları və bugünkü qalığı ilə dolu gəlir. "stock" sütununa rəfdə saydığınız ümumi miqdarı yazın.',
    ru: 'Шаблон заполнен товарами выбранного склада и текущими остатками. Впишите в столбец «stock» общее количество, посчитанное на полке.',
    tr: 'Şablon seçilen deponun ürünleri ve bugünkü stoğuyla dolu iner. "stock" sütununa rafta saydığınız toplamı yazın.',
  },
  // F3.15: dolu şablon `imports.max_rows` satırda kesildi.
  'imports.wizard.template_truncated': {
    az: 'Şablona yalnız ilk {count} sətir daxil edildi, qalanları şablonda yoxdur. Qalan sətirlər üçün dəstək xidmətinə yazın.',
    ru: 'В шаблон вошли только первые {count} строк, остальных в нём нет. По остальным строкам напишите в поддержку.',
    tr: 'Şablona yalnız ilk {count} satır girdi, kalanlar şablonda yok. Kalan satırlar için destek ekibine yazın.',
  },
  'imports.wizard.warehouse_label': { az: 'Anbar', ru: 'Склад', tr: 'Depo' },
  'imports.wizard.warehouse_choose': {
    az: 'Anbar seçin',
    ru: 'Выберите склад',
    tr: 'Depo seçin',
  },
  'imports.wizard.warehouse_hint': {
    az: 'Bir fayl yalnız bir anbar üçündür.',
    ru: 'Один файл — только для одного склада.',
    tr: 'Bir dosya yalnız bir depo içindir.',
  },
  'imports.wizard.warehouse_none': {
    az: 'Aktiv anbar yoxdur.',
    ru: 'Нет активных складов.',
    tr: 'Aktif depo yok.',
  },
  'imports.wizard.stat_stock.insert': { az: 'İlk sayım', ru: 'Первый подсчёт', tr: 'İlk sayım' },
  'imports.wizard.stat_stock.update': { az: 'Dəyişən', ru: 'Изменится', tr: 'Değişen' },
  'imports.wizard.stat_stock.error': { az: 'Xətalı', ru: 'С ошибкой', tr: 'Hatalı' },
  'imports.wizard.stat_stock.warning': { az: 'Dəyişməyən', ru: 'Без изменений', tr: 'Değişmeyen' },
  'imports.wizard.stock_hint': {
    az: 'Qalıq sayılan ümumi miqdara bərabər olur, fərqi sistem hesablayır. Şablondan sonra qalığı dəyişən sətirlər tətbiq edilmir.',
    ru: 'Остаток станет равен посчитанному количеству, разницу считает система. Строки, остаток которых изменился после шаблона, не применяются.',
    tr: 'Stok sayılan toplama eşitlenir, farkı sistem hesaplar. Şablondan sonra stoğu değişen satırlar uygulanmaz.',
  },
  'imports.wizard.to_stock': {
    az: 'Anbar qalığına keç',
    ru: 'К остаткам склада',
    tr: 'Depo stoğuna git',
  },
  'imports.wizard.failure.WAREHOUSE_INACTIVE': {
    az: 'Anbar aktiv deyil',
    ru: 'Склад неактивен',
    tr: 'Depo aktif değil',
  },
  'stock.excel_upload': { az: 'Excel ilə yüklə', ru: 'Загрузить из Excel', tr: 'Excel ile yükle' },
  'prices.explain.qty': {
    az: 'Miqdar',
    ru: 'Количество',
    tr: 'Miktar',
  },
  'prices.explain.qty_placeholder': {
    az: 'Miqdar (1)',
    ru: 'Количество (1)',
    tr: 'Miktar (1)',
  },
  'prices.explain.qty_hint': {
    az: 'Miqdar yazsanız, çatdığı pilləli endirim də hesablanır. Boş = 1 ədəd.',
    ru: 'Укажите количество, чтобы учесть ступенчатую скидку. Пусто = 1.',
    tr: 'Miktar yazarsanız ulaşılan kademe indirimi de hesaplanır. Boş = 1.',
  },
  'prices.explain.qty_invalid': {
    az: 'Miqdar 0-dan böyük olmalı, ən çox 3 onluq rəqəm.',
    ru: 'Количество должно быть больше 0, не более 3 знаков после запятой.',
    tr: "Miktar 0'dan büyük olmalı, en çok 3 ondalık hane.",
  },
  'prices.explain.tier': {
    az: 'pilləli endirim −{percent}%',
    ru: 'ступенчатая скидка −{percent}%',
    tr: 'kademe indirimi −{percent}%',
  },
  'prices.tiers.title': {
    az: 'Pilləli endirim',
    ru: 'Ступенчатая скидка',
    tr: 'Kademeli indirim',
  },
  'prices.tiers.description': {
    az: 'Sifariş miqdarı həddə çatanda qiymət faizlə azalır. Bütün müştərilərə aiddir və seçilmiş qiymətin (siyahı və ya müştəri qiyməti) üzərinə gəlir.',
    ru: 'Когда количество в заказе достигает порога, цена снижается на процент. Действует для всех клиентов и применяется поверх выбранной цены (прайс-лист или цена клиента).',
    tr: 'Sipariş miktarı eşiğe ulaşınca fiyat yüzde olarak düşer. Bütün müşterilere uygulanır ve seçilen fiyatın (liste veya müşteri fiyatı) üzerine gelir.',
  },
  'prices.tiers.no_sales_units': {
    az: 'Satış vahidi olan qablaşdırma yoxdur.',
    ru: 'Нет упаковок, являющихся единицей продажи.',
    tr: 'Satış birimi olan ambalaj yok.',
  },
  'prices.tiers.none': {
    az: 'Pilləli endirim yoxdur.',
    ru: 'Ступенчатой скидки нет.',
    tr: 'Kademeli indirim yok.',
  },
  'prices.tiers.chip': {
    az: '{qty}+ → −{percent}%',
    ru: '{qty}+ → −{percent}%',
    tr: '{qty}+ → −{percent}%',
  },
  'prices.tiers.min_qty_for': {
    az: '{label} üçün hədd miqdarı',
    ru: 'Пороговое количество для {label}',
    tr: '{label} için eşik miktarı',
  },
  'prices.tiers.percent_for': {
    az: '{label} üçün endirim faizi',
    ru: 'Процент скидки для {label}',
    tr: '{label} için indirim yüzdesi',
  },
  'prices.tiers.and_more': {
    az: 'və çox',
    ru: 'и больше',
    tr: 've üstü',
  },
  'prices.tiers.remove_row': {
    az: 'Pilləni sil',
    ru: 'Удалить ступень',
    tr: 'Kademeyi sil',
  },
  'prices.tiers.add': {
    az: 'Pillə əlavə et',
    ru: 'Добавить ступень',
    tr: 'Kademe ekle',
  },
  'prices.tiers.limit_hint': {
    az: 'Ən çox {max} pillə',
    ru: 'Не более {max} ступеней',
    tr: 'En çok {max} kademe',
  },
  'prices.tiers.save': {
    az: 'Yadda saxla',
    ru: 'Сохранить',
    tr: 'Kaydet',
  },
  'prices.tiers.saving': {
    az: 'Saxlanılır…',
    ru: 'Сохранение…',
    tr: 'Kaydediliyor…',
  },
  'prices.tiers.saved': {
    az: '{count} pillə yadda saxlanıldı və dərhal qüvvəyə mindi.',
    ru: 'Сохранено ступеней: {count}, действуют сразу.',
    tr: '{count} kademe kaydedildi ve hemen geçerli oldu.',
  },
  'prices.tiers.removed': {
    az: 'Pilləli endirim silindi.',
    ru: 'Ступенчатая скидка удалена.',
    tr: 'Kademeli indirim kaldırıldı.',
  },
  'prices.tiers.too_many': {
    az: 'Ən çox {max} pillə əlavə etmək olar.',
    ru: 'Можно добавить не более {max} ступеней.',
    tr: 'En çok {max} kademe eklenebilir.',
  },
  'prices.tiers.error.required': {
    az: 'Doldurun.',
    ru: 'Заполните.',
    tr: 'Doldurun.',
  },
  'prices.tiers.error.invalid': {
    az: 'Rəqəm yazın (məs. 10 və ya 2,5).',
    ru: 'Введите число (напр. 10 или 2,5).',
    tr: 'Sayı yazın (ör. 10 veya 2,5).',
  },
  'prices.tiers.error.min_qty_too_small': {
    az: 'Hədd 1-dən böyük olmalıdır.',
    ru: 'Порог должен быть больше 1.',
    tr: "Eşik 1'den büyük olmalı.",
  },
  'prices.tiers.error.duplicate_min_qty': {
    az: 'Bu hədd artıq var.',
    ru: 'Такой порог уже есть.',
    tr: 'Bu eşik zaten var.',
  },
  'prices.tiers.error.percent_out_of_range': {
    az: 'Endirim 0 ilə 100 arasında olmalıdır.',
    ru: 'Скидка должна быть от 0 до 100.',
    tr: 'İndirim 0 ile 100 arasında olmalı.',
  },
  'prices.tiers.error.percent_not_increasing': {
    az: 'Böyük həddin endirimi kiçik həddinkindən çox olmalıdır.',
    ru: 'Скидка на больший порог должна быть больше, чем на меньший.',
    tr: 'Büyük eşiğin indirimi küçük eşiğinkinden fazla olmalı.',
  },
  // F3.10 (US-038): stok rejimi ve var/yok kartı; çeviriler taslak, kullanıcı onayı bekliyor.
  'sellerSettings.tab.stock': {
    az: 'Stok',
    ru: 'Остатки',
    tr: 'Stok',
  },
  'sellerSettings.stock.title': {
    az: 'Stok rejimi',
    ru: 'Режим учёта остатков',
    tr: 'Stok modu',
  },
  'sellerSettings.stock.description': {
    az: 'Pərakəndəçilərin məhsullarınızı necə sifariş edə biləcəyini seçin.',
    ru: 'Выберите, как розничные покупатели смогут заказывать ваши товары.',
    tr: 'Perakendecilerin ürünlerinizi nasıl sipariş edebileceğini seçin.',
  },
  'sellerSettings.stock.mode.none.title': {
    az: 'İzlənmir',
    ru: 'Не ведётся',
    tr: 'Takip edilmez',
  },
  'sellerSettings.stock.mode.none.hint': {
    az: 'Stok izlənmir; bütün aktiv məhsullar sifariş edilə bilər.',
    ru: 'Остатки не ведутся; все активные товары доступны для заказа.',
    tr: 'Stok tutulmaz; tüm aktif ürünler sipariş edilebilir.',
  },
  'sellerSettings.stock.mode.availability.title': {
    az: 'Var / yoxdur',
    ru: 'Есть / нет',
    tr: 'Var / yok',
  },
  'sellerSettings.stock.mode.availability.hint': {
    az: 'Hər variantı "var" və ya "yoxdur" kimi işarələyirsiniz.',
    ru: 'Вы отмечаете каждый вариант как «есть» или «нет».',
    tr: 'Her varyantı "var" veya "yok" olarak işaretlersiniz.',
  },
  'sellerSettings.stock.mode.quantity.title': {
    az: 'Miqdar',
    ru: 'Количество',
    tr: 'Miktar',
  },
  'sellerSettings.stock.mode.quantity.hint': {
    az: 'Anbar üzrə dəqiq miqdar; mal qəbulu və sayımla dəyişir.',
    ru: 'Точное количество по складам; меняется приёмкой и инвентаризацией.',
    tr: 'Depo bazında tam miktar; mal girişi ve sayımla değişir.',
  },
  'sellerSettings.stock.effect.none': {
    az: 'Bütün aktiv məhsullar sifariş edilə bilər. Variantların "yoxdur" işarələri saxlanılır və "Var / yoxdur" rejiminə qayıtdıqda yenidən qüvvəyə minir.',
    ru: 'Все активные товары доступны для заказа. Отметки «нет» у вариантов сохраняются и снова действуют при возврате в режим «Есть / нет».',
    tr: 'Tüm aktif ürünler sipariş edilebilir. Varyantların "yok" işaretleri saklanır ve "Var / yok" moduna dönünce yeniden geçerli olur.',
  },
  'sellerSettings.stock.effect.availability': {
    az: '"Yoxdur" işarələnmiş variant pərakəndəçidə "Stokda yoxdur" görünür və səbətə əlavə edilə bilməz. İşarəni məhsul kartında dəyişin.',
    ru: 'Вариант с отметкой «нет» показывается покупателю как «Нет в наличии» и не добавляется в корзину. Отметку меняйте в карточке товара.',
    tr: '"Yok" işaretli varyant perakendecide "Stokta yok" görünür ve sepete eklenemez. İşareti ürün kartında değiştirin.',
  },
  'inventory.availability.title': {
    az: 'Stok vəziyyəti',
    ru: 'Наличие',
    tr: 'Stok durumu',
  },
  'inventory.availability.description': {
    az: 'Variantı "yoxdur" etdikdə dərhal qüvvəyə minir.',
    ru: 'Изменение вступает в силу сразу.',
    tr: 'Varyantı "yok" yaptığınızda hemen geçerli olur.',
  },
  'inventory.availability.in_stock': {
    az: 'Var',
    ru: 'Есть',
    tr: 'Var',
  },
  'inventory.availability.out_of_stock': {
    az: 'Yoxdur',
    ru: 'Нет',
    tr: 'Yok',
  },
  'inventory.availability.switch_label': {
    az: '{sku} stokda var',
    ru: '{sku} в наличии',
    tr: '{sku} stokta var',
  },
  'inventory.availability.buyer_hint': {
    az: '"Yoxdur" variant pərakəndəçidə "Stokda yoxdur" görünür və səbətə əlavə edilə bilməz.',
    ru: 'Вариант «нет» показывается покупателю как «Нет в наличии» и не добавляется в корзину.',
    tr: '"Yok" varyant perakendecide "Stokta yok" görünür ve sepete eklenemez.',
  },
  // F3.11b: çeviriler taslak, kullanıcı onayı bekliyor.
  'sellerSettings.stock.effect.quantity': {
    az: 'Pərakəndəçi qalığı görür: az qaldıqda "Son X qutu", bitəndə "Stokda yoxdur". Sayılmamış məhsul "Stokda yoxdur" görünür. Əvvəlcə anbar ekranında qalığı daxil edin.',
    ru: 'Покупатель видит остаток: при малом количестве «Осталось X кор.», при нуле «Нет в наличии». Непосчитанный товар показывается как «Нет в наличии». Сначала введите остатки на экране склада.',
    tr: 'Perakendeci stoğu görür: az kalınca "Son X koli", bitince "Stokta yok". Sayılmamış ürün "Stokta yok" görünür. Önce depo ekranında stoğu girin.',
  },
  'sellerSettings.stock.open_stock': {
    az: 'Anbar ekranına keçin',
    ru: 'Перейти к складу',
    tr: 'Depo ekranına git',
  },
  'sellerSettings.stock.threshold.label': {
    az: '"Az qalıb" həddi (satış vahidi)',
    ru: 'Порог «мало» (в единицах продажи)',
    tr: '"Az kaldı" eşiği (satış birimi)',
  },
  'sellerSettings.stock.threshold.hint': {
    az: 'Satıla bilən qalıq bu saydan az və ya bərabər olduqda "Son X qutu" göstərilir. Bütün məhsullar və anbarlar üçün eynidir.',
    ru: 'Если доступный остаток меньше или равен этому числу, показывается «Осталось X кор.». Одинаково для всех товаров и складов.',
    tr: 'Satılabilir stok bu sayıya eşit veya altındaysa "Son X koli" gösterilir. Tüm ürün ve depolar için aynıdır.',
  },
  'sellerSettings.stock.threshold.invalid': {
    az: '0 ilə 9999 arasında tam ədəd yazın.',
    ru: 'Введите целое число от 0 до 9999.',
    tr: '0 ile 9999 arasında tam sayı yazın.',
  },
  'sellerSettings.stock.confirm.title': {
    az: 'Miqdar rejimi açılsın?',
    ru: 'Включить учёт по количеству?',
    tr: 'Miktarlı stok açılsın mı?',
  },
  'sellerSettings.stock.confirm.body': {
    az: '{count} məhsulun qalığı hələ daxil edilməyib. Onlar pərakəndəçidə "Stokda yoxdur" görünəcək və sifariş edilə bilməyəcək.',
    ru: 'Остатки {count} товаров ещё не введены. У покупателей они будут «Нет в наличии» и не будут доступны для заказа.',
    tr: '{count} ürünün stoğu henüz girilmedi. Bu ürünler perakendecide "Stokta yok" görünecek ve sipariş edilemeyecek.',
  },
  'sellerSettings.stock.confirm.count_first': {
    az: 'Əvvəlcə sayım edim',
    ru: 'Сначала посчитаю',
    tr: 'Önce sayım yapayım',
  },
  'sellerSettings.stock.confirm.submit': {
    az: 'Yenə də aç',
    ru: 'Всё равно включить',
    tr: 'Yine de aç',
  },
  'stock.eyebrow': {
    az: 'Anbar',
    ru: 'Склад',
    tr: 'Depo',
  },
  'stock.title': {
    az: 'Anbar qalığı',
    ru: 'Остатки на складе',
    tr: 'Depo stoğu',
  },
  'stock.description': {
    az: 'Mal qəbulu və sayımla anbardakı qalığı idarə edin. Qalıq yalnız bu əməliyyatlarla dəyişir.',
    ru: 'Управляйте остатками через приёмку и инвентаризацию. Остаток меняется только этими операциями.',
    tr: 'Mal girişi ve sayımla depodaki stoğu yönetin. Stok yalnız bu işlemlerle değişir.',
  },
  'stock.mode_banner': {
    az: 'Miqdar rejimi hələ açılmayıb: qalığı indi daxil edə bilərsiniz, pərakəndəçi isə rejim açılanda görəcək.',
    ru: 'Учёт по количеству ещё не включён: можно вводить остатки сейчас, покупатели увидят их после включения.',
    tr: 'Miktarlı stok henüz açık değil: stoğu şimdi girebilirsiniz, perakendeci açtığınızda görür.',
  },
  'stock.mode_banner_link': {
    az: 'Ayarlar › Stok',
    ru: 'Настройки › Остатки',
    tr: 'Ayarlar › Stok',
  },
  'stock.warehouse': {
    az: 'Anbar',
    ru: 'Склад',
    tr: 'Depo',
  },
  'stock.search': {
    az: 'Ad və ya SKU ilə axtarın',
    ru: 'Поиск по названию или SKU',
    tr: 'Ad veya SKU ile arayın',
  },
  'stock.filter_label': {
    az: 'Süzgəc',
    ru: 'Фильтр',
    tr: 'Süzgeç',
  },
  'stock.filter.all': {
    az: 'Hamısı',
    ru: 'Все',
    tr: 'Hepsi',
  },
  'stock.filter.low': {
    az: 'Az qalan',
    ru: 'Заканчивается',
    tr: 'Az kalan',
  },
  'stock.filter.uncounted': {
    az: 'Sayılmayıb',
    ru: 'Не посчитано',
    tr: 'Sayılmadı',
  },
  'stock.col.product': {
    az: 'Məhsul',
    ru: 'Товар',
    tr: 'Ürün',
  },
  'stock.col.on_hand': {
    az: 'Mövcud',
    ru: 'В наличии',
    tr: 'Mevcut',
  },
  'stock.col.reserved': {
    az: 'Rezerv',
    ru: 'Резерв',
    tr: 'Rezerve',
  },
  'stock.col.available': {
    az: 'Satıla bilən',
    ru: 'Доступно',
    tr: 'Satılabilir',
  },
  'stock.col.status': {
    az: 'Vəziyyət',
    ru: 'Статус',
    tr: 'Durum',
  },
  'stock.col.actions': {
    az: 'Əməliyyatlar',
    ru: 'Действия',
    tr: 'İşlemler',
  },
  'stock.status.uncounted': {
    az: 'Sayılmayıb',
    ru: 'Не посчитано',
    tr: 'Sayılmadı',
  },
  'stock.status.out': {
    az: 'Bitib',
    ru: 'Нет в наличии',
    tr: 'Bitti',
  },
  'stock.status.low': {
    az: 'Az qalıb',
    ru: 'Заканчивается',
    tr: 'Az kaldı',
  },
  'stock.status.in': {
    az: 'Stokda',
    ru: 'В наличии',
    tr: 'Stokta',
  },
  'stock.action.receipt': {
    az: 'Mal qəbulu',
    ru: 'Приёмка',
    tr: 'Mal girişi',
  },
  'stock.action.count': {
    az: 'Sayım',
    ru: 'Инвентаризация',
    tr: 'Sayım',
  },
  'stock.action.history': {
    az: 'Tarixçə',
    ru: 'История',
    tr: 'Geçmiş',
  },
  'stock.qty.amount': {
    az: '{qty} {unit}',
    ru: '{qty} {unit}',
    tr: '{qty} {unit}',
  },
  'stock.qty.with_rest': {
    az: '{units} + {rest}',
    ru: '{units} + {rest}',
    tr: '{units} + {rest}',
  },
  'stock.loading': {
    az: 'Yüklənir…',
    ru: 'Загрузка…',
    tr: 'Yükleniyor…',
  },
  'stock.more': {
    az: 'Daha çox',
    ru: 'Показать ещё',
    tr: 'Daha fazla',
  },
  'stock.no_warehouse': {
    az: 'Sizə görünən aktiv anbar yoxdur. Anbarı Ayarlar › Anbarlar bölməsində əlavə edin və ya admininizdən anbar təyin etməsini istəyin.',
    ru: 'Нет доступных активных складов. Добавьте склад в Настройки › Склады или попросите администратора назначить вам склад.',
    tr: 'Size görünen aktif depo yok. Depoyu Ayarlar › Depolar bölümünde ekleyin veya yöneticinizden depo atamasını isteyin.',
  },
  'stock.empty.all': {
    az: 'Bu anbarda göstəriləcək məhsul yoxdur.',
    ru: 'На этом складе нет товаров для отображения.',
    tr: 'Bu depoda gösterilecek ürün yok.',
  },
  'stock.empty.low': {
    az: 'Az qalan məhsul yoxdur.',
    ru: 'Заканчивающихся товаров нет.',
    tr: 'Az kalan ürün yok.',
  },
  'stock.empty.uncounted': {
    az: 'Bütün məhsullar sayılıb.',
    ru: 'Все товары посчитаны.',
    tr: 'Tüm ürünler sayıldı.',
  },
  'stock.empty.products_link': {
    az: 'Məhsul əlavə edin',
    ru: 'Добавить товар',
    tr: 'Ürün ekleyin',
  },
  'stock.dialog.receipt.title': {
    az: 'Mal qəbulu',
    ru: 'Приёмка товара',
    tr: 'Mal girişi',
  },
  'stock.dialog.receipt.qty': {
    az: 'Gələn miqdar',
    ru: 'Поступившее количество',
    tr: 'Gelen miktar',
  },
  'stock.dialog.receipt.qty_hint': {
    az: 'Anbara daxil olan miqdar; qalığa əlavə olunur.',
    ru: 'Количество, поступившее на склад; прибавляется к остатку.',
    tr: 'Depoya giren miktar; stoğa eklenir.',
  },
  'stock.dialog.receipt.submit': {
    az: 'Qəbul et',
    ru: 'Принять',
    tr: 'Girişi kaydet',
  },
  'stock.dialog.adjustment.title': {
    az: 'Sayım',
    ru: 'Инвентаризация',
    tr: 'Sayım',
  },
  'stock.dialog.adjustment.qty': {
    az: 'Rəfdə saydığınız ümumi miqdar',
    ru: 'Общее количество, посчитанное на полке',
    tr: 'Rafta saydığınız toplam',
  },
  'stock.dialog.adjustment.qty_hint': {
    az: 'Fərqi deyil, ümumi miqdarı yazın; fərqi sistem hesablayır.',
    ru: 'Введите общее количество, а не разницу; разницу посчитает система.',
    tr: 'Farkı değil, toplamı yazın; farkı sistem hesaplar.',
  },
  'stock.dialog.adjustment.submit': {
    az: 'Sayımı yadda saxla',
    ru: 'Сохранить инвентаризацию',
    tr: 'Sayımı kaydet',
  },
  'stock.dialog.adjustment.current': {
    az: 'İndiki qalıq: {qty}',
    ru: 'Текущий остаток: {qty}',
    tr: 'Şimdiki stok: {qty}',
  },
  'stock.dialog.adjustment.first': {
    az: 'Bu məhsul bu anbarda ilk dəfə sayılır.',
    ru: 'Этот товар считается на этом складе впервые.',
    tr: 'Bu ürün bu depoda ilk kez sayılıyor.',
  },
  'stock.dialog.adjustment.same': {
    az: 'Qalıq dəyişməyəcək.',
    ru: 'Остаток не изменится.',
    tr: 'Stok değişmeyecek.',
  },
  'stock.dialog.adjustment.delta': {
    az: 'Fərq: {delta}',
    ru: 'Разница: {delta}',
    tr: 'Fark: {delta}',
  },
  'stock.dialog.unit': {
    az: 'Vahid',
    ru: 'Единица',
    tr: 'Birim',
  },
  'stock.dialog.unit_option': {
    az: '{unit} ({qty} {base})',
    ru: '{unit} ({qty} {base})',
    tr: '{unit} ({qty} {base})',
  },
  'stock.dialog.equals': {
    az: '= {qty}',
    ru: '= {qty}',
    tr: '= {qty}',
  },
  'stock.dialog.lot': {
    az: 'Partiya nömrəsi',
    ru: 'Номер партии',
    tr: 'Parti no',
  },
  'stock.dialog.expiry': {
    az: 'Son istifadə tarixi',
    ru: 'Срок годности',
    tr: 'Son kullanma tarihi',
  },
  'stock.dialog.note': {
    az: 'Qeyd',
    ru: 'Примечание',
    tr: 'Not',
  },
  'stock.dialog.cancel': {
    az: 'Ləğv et',
    ru: 'Отмена',
    tr: 'Vazgeç',
  },
  'stock.error.qty_positive': {
    az: '0-dan böyük miqdar yazın.',
    ru: 'Введите количество больше 0.',
    tr: "0'dan büyük miktar yazın.",
  },
  'stock.error.qty_invalid': {
    az: 'Düzgün miqdar yazın (ən çox 3 onluq rəqəm).',
    ru: 'Введите корректное количество (не более 3 знаков после запятой).',
    tr: 'Geçerli bir miktar yazın (en çok 3 ondalık).',
  },
  // F3.11d: mobil depo ekranı.
  'stock.error.expiry_invalid': {
    az: 'Tarixi il-ay-gün şəklində yazın, məsələn 2027-03-31.',
    ru: 'Введите дату в формате год-месяц-день, например 2027-03-31.',
    tr: 'Tarihi yıl-ay-gün biçiminde yazın, örneğin 2027-03-31.',
  },
  'stock.dialog.expiry_hint': {
    az: 'İstəyə bağlı · il-ay-gün',
    ru: 'Необязательно · год-месяц-день',
    tr: 'İsteğe bağlı · yıl-ay-gün',
  },
  'stock.mobile.back': { az: 'Geri', ru: 'Назад', tr: 'Geri' },
  'stock.mobile.retry': { az: 'Yenidən cəhd et', ru: 'Повторить', tr: 'Tekrar dene' },
  'stock.mobile.web_hint': {
    az: 'Rejimi veb versiyada Ayarlar › Stok bölməsindən açın.',
    ru: 'Включите режим в веб-версии: Настройки › Остатки.',
    tr: 'Modu web sürümünde Ayarlar › Stok bölümünden açın.',
  },
  'stock.done.receipt': {
    az: '{product}: qəbul yazıldı, yeni qalıq: {qty}',
    ru: '{product}: приёмка записана, новый остаток: {qty}',
    tr: '{product}: giriş kaydedildi, yeni stok: {qty}',
  },
  'stock.done.adjustment': {
    az: '{product}: sayım yazıldı, yeni qalıq: {qty}',
    ru: '{product}: инвентаризация записана, новый остаток: {qty}',
    tr: '{product}: sayım kaydedildi, yeni stok: {qty}',
  },
  'stock.done.unchanged': {
    az: '{product}: qalıq eynidir, dəyişiklik yazılmadı.',
    ru: '{product}: остаток тот же, изменений нет.',
    tr: '{product}: stok aynı, değişiklik yazılmadı.',
  },
  'stock.history.title': {
    az: 'Hərəkət tarixçəsi',
    ru: 'История движений',
    tr: 'Hareket geçmişi',
  },
  'stock.history.empty': {
    az: 'Hələ hərəkət yoxdur.',
    ru: 'Движений пока нет.',
    tr: 'Henüz hareket yok.',
  },
  'stock.history.failed': {
    az: 'Tarixçə yüklənmədi. Yenidən cəhd edin.',
    ru: 'Не удалось загрузить историю. Попробуйте ещё раз.',
    tr: 'Geçmiş yüklenemedi. Yeniden deneyin.',
  },
  'stock.history.counted': {
    az: 'Sayıldı, fərq yoxdur',
    ru: 'Посчитано, без разницы',
    tr: 'Sayıldı, fark yok',
  },
  'stock.history.lot': {
    az: 'partiya {lot}',
    ru: 'партия {lot}',
    tr: 'parti {lot}',
  },
  'stock.history.expiry': {
    az: 'son istifadə {date}',
    ru: 'годен до {date}',
    tr: 'son kullanma {date}',
  },
  'stock.history.close': {
    az: 'Bağla',
    ru: 'Закрыть',
    tr: 'Kapat',
  },
  'stock.type.receipt': {
    az: 'Mal qəbulu',
    ru: 'Приёмка',
    tr: 'Mal girişi',
  },
  'stock.type.adjustment': {
    az: 'Sayım',
    ru: 'Инвентаризация',
    tr: 'Sayım',
  },
  'stock.type.reserve': {
    az: 'Rezerv',
    ru: 'Резерв',
    tr: 'Rezerve',
  },
  'stock.type.release': {
    az: 'Rezervin buraxılması',
    ru: 'Снятие резерва',
    tr: 'Rezerve bırakma',
  },
  'stock.type.ship': {
    az: 'Göndəriş',
    ru: 'Отгрузка',
    tr: 'Sevk',
  },
  'stock.type.return': {
    az: 'Qaytarma',
    ru: 'Возврат',
    tr: 'İade',
  },
  'products.visibility.regions_title': {
    az: 'Bölgələr',
    ru: 'Регионы',
    tr: 'Bölgeler',
  },
  'products.visibility.regions_hint': {
    az: 'Pərakəndəçinin bölgəsi bu siyahıdadırsa, məhsulu görür.',
    ru: 'Покупатель видит товар, если его регион в этом списке.',
    tr: 'Perakendecinin bölgesi bu listedeyse ürünü görür.',
  },
  'products.visibility.price_lists_title': {
    az: 'Qiymət siyahıları',
    ru: 'Прайс-листы',
    tr: 'Fiyat listeleri',
  },
  'products.visibility.price_lists_hint': {
    az: 'Pərakəndəçiyə təyin olunmuş siyahı (yoxdursa, əsas siyahı) seçilənlərdədirsə, məhsulu görür.',
    ru: 'Покупатель видит товар, если назначенный ему прайс-лист (или основной, если не назначен) среди выбранных.',
    tr: 'Perakendeciye atanmış liste (yoksa varsayılan liste) seçilenlerdeyse ürünü görür.',
  },
  'products.visibility.price_lists_no_access': {
    az: 'Qiymət siyahılarını görmək icazəniz yoxdur.',
    ru: 'У вас нет доступа к прайс-листам.',
    tr: 'Fiyat listelerini görme izniniz yok.',
  },
  'products.visibility.price_lists_no_access_count': {
    az: '{count} qiymət siyahısı seçilib. Dəyişmək üçün qiymət icazəsi lazımdır.',
    ru: 'Выбрано прайс-листов: {count}. Для изменения нужен доступ к ценам.',
    tr: '{count} fiyat listesi seçili. Değiştirmek için fiyat izni gerekir.',
  },
  'products.visibility.price_lists_failed': {
    az: 'Qiymət siyahıları yüklənmədi.',
    ru: 'Не удалось загрузить прайс-листы.',
    tr: 'Fiyat listeleri yüklenemedi.',
  },
  'products.visibility.price_lists_empty': {
    az: 'Aktiv qiymət siyahısı yoxdur.',
    ru: 'Нет активных прайс-листов.',
    tr: 'Aktif fiyat listesi yok.',
  },
  'products.visibility.price_list_default': {
    az: 'Əsas',
    ru: 'Основной',
    tr: 'Varsayılan',
  },
  'products.visibility.price_list_archived': {
    az: 'Arxivdə',
    ru: 'В архиве',
    tr: 'Arşivde',
  },
  'products.visibility.price_list_unknown': {
    az: 'Naməlum siyahı',
    ru: 'Неизвестный прайс-лист',
    tr: 'Bilinmeyen liste',
  },
  'products.visibility.price_list_remove': {
    az: 'Çıxar',
    ru: 'Убрать',
    tr: 'Kaldır',
  },
  'browse.eyebrow': {
    az: 'Kataloq',
    ru: 'Каталог',
    tr: 'Katalog',
  },
  'browse.title': {
    az: 'Məhsullar',
    ru: 'Товары',
    tr: 'Ürünler',
  },
  'browse.description': {
    az: 'Bağlı olduğunuz topdançıların məhsulları sizin qiymətinizlə.',
    ru: 'Товары подключённых оптовиков по вашим ценам.',
    tr: 'Bağlı olduğunuz toptancıların ürünleri sizin fiyatınızla.',
  },
  'browse.branch': {
    az: 'Filial',
    ru: 'Филиал',
    tr: 'Şube',
  },
  'browse.search_label': {
    az: 'Məhsul axtar',
    ru: 'Поиск товара',
    tr: 'Ürün ara',
  },
  'browse.search_placeholder': {
    az: 'Ad, brend və ya SKU ilə axtarın',
    ru: 'Название, бренд или SKU',
    tr: 'Ad, marka veya SKU ile arayın',
  },
  'browse.search_unavailable': {
    az: 'Axtarış müvəqqəti işləmir. Süzgəclərlə baxmağa davam edə bilərsiniz.',
    ru: 'Поиск временно недоступен. Можно пользоваться фильтрами.',
    tr: 'Arama geçici olarak çalışmıyor. Süzgeçlerle bakmaya devam edebilirsiniz.',
  },
  'browse.filters': {
    az: 'Süzgəclər',
    ru: 'Фильтры',
    tr: 'Süzgeçler',
  },
  'browse.filters_count': {
    az: 'Süzgəclər ({count})',
    ru: 'Фильтры ({count})',
    tr: 'Süzgeçler ({count})',
  },
  'browse.clear': {
    az: 'Təmizlə',
    ru: 'Сбросить',
    tr: 'Temizle',
  },
  'browse.clear_all': {
    az: 'Axtarışı və süzgəcləri təmizlə',
    ru: 'Сбросить поиск и фильтры',
    tr: 'Aramayı ve süzgeçleri temizle',
  },
  'browse.results': {
    az: 'Nəticələr',
    ru: 'Результаты',
    tr: 'Sonuçlar',
  },
  'browse.load_more': {
    az: 'Daha çox',
    ru: 'Показать ещё',
    tr: 'Daha fazla',
  },
  'browse.loading_more': {
    az: 'Yüklənir…',
    ru: 'Загрузка…',
    tr: 'Yükleniyor…',
  },
  'browse.search_further': {
    az: 'Davam edib axtar',
    ru: 'Искать дальше',
    tr: 'Aramaya devam et',
  },
  'browse.empty.no_branch': {
    az: 'Aktiv filial yoxdur',
    ru: 'Нет активного филиала',
    tr: 'Aktif şube yok',
  },
  'browse.empty.no_branch_hint': {
    az: 'Məhsullara baxmaq üçün aktiv filial lazımdır. Admininizə müraciət edin.',
    ru: 'Для просмотра товаров нужен активный филиал. Обратитесь к администратору.',
    tr: 'Ürünlere bakmak için aktif şube gerekir. Yöneticinize başvurun.',
  },
  'browse.empty.no_sellers': {
    az: 'Hələ bağlı topdançınız yoxdur',
    ru: 'Пока нет подключённых оптовиков',
    tr: 'Henüz bağlı toptancınız yok',
  },
  'browse.empty.no_sellers_hint': {
    az: 'Topdançı sizə bağlantı sorğusu göndərib, siz qəbul etdikdən sonra məhsulları burada görünəcək.',
    ru: 'Товары появятся здесь, когда оптовик отправит запрос на подключение и вы его примете.',
    tr: 'Toptancı size bağlantı isteği gönderip siz kabul ettikten sonra ürünleri burada görünür.',
  },
  'browse.empty.no_results': {
    az: 'Məhsul tapılmadı',
    ru: 'Товары не найдены',
    tr: 'Ürün bulunamadı',
  },
  'browse.empty.no_results_hint': {
    az: 'Axtarışı və ya süzgəcləri dəyişib yenidən yoxlayın.',
    ru: 'Измените поиск или фильтры и попробуйте снова.',
    tr: 'Aramayı veya süzgeçleri değiştirip yeniden deneyin.',
  },
  'browse.filter.sellers': {
    az: 'Topdançı',
    ru: 'Оптовик',
    tr: 'Toptancı',
  },
  'browse.filter.category': {
    az: 'Kateqoriya',
    ru: 'Категория',
    tr: 'Kategori',
  },
  'browse.filter.category_all': {
    az: 'Bütün kateqoriyalar',
    ru: 'Все категории',
    tr: 'Tüm kategoriler',
  },
  'browse.filter.brand': {
    az: 'Brend',
    ru: 'Бренд',
    tr: 'Marka',
  },
  'browse.filter.brand_search': {
    az: 'Brend axtar',
    ru: 'Поиск бренда',
    tr: 'Marka ara',
  },
  'browse.filter.brand_none': {
    az: 'Brend tapılmadı',
    ru: 'Бренд не найден',
    tr: 'Marka bulunamadı',
  },
  'browse.filter.brand_remove': {
    az: '{name} brendini çıxar',
    ru: 'Убрать бренд {name}',
    tr: '{name} markasını kaldır',
  },
  'browse.filter.price': {
    az: 'Qiymət',
    ru: 'Цена',
    tr: 'Fiyat',
  },
  'browse.filter.price_min': {
    az: 'Ən az',
    ru: 'От',
    tr: 'En az',
  },
  'browse.filter.price_max': {
    az: 'Ən çox',
    ru: 'До',
    tr: 'En çok',
  },
  'browse.filter.price_error.invalid': {
    az: 'Qiyməti rəqəmlə yazın (məs. 12.50).',
    ru: 'Введите цену числом (например, 12.50).',
    tr: 'Fiyatı rakamla yazın (ör. 12.50).',
  },
  'browse.filter.price_error.less_than_min': {
    az: '"Ən çox" "Ən az"-dan kiçik ola bilməz.',
    ru: '«До» не может быть меньше «От».',
    tr: '"En çok", "En az"dan küçük olamaz.',
  },
  'browse.filter.more': {
    az: 'Digər',
    ru: 'Другое',
    tr: 'Diğer',
  },
  'browse.filter.in_stock': {
    az: 'Yalnız stokda olanlar',
    ru: 'Только в наличии',
    tr: 'Yalnız stokta olanlar',
  },
  'browse.filter.is_new': {
    az: 'Yeni əlavə olunanlar',
    ru: 'Новинки',
    tr: 'Yeni eklenenler',
  },
  'browse.price.none': {
    az: 'Qiymət yoxdur',
    ru: 'Цена не указана',
    tr: 'Fiyat yok',
  },
  'browse.price.vat_included': {
    az: 'ƏDV daxil',
    ru: 'С НДС',
    tr: 'KDV dahil',
  },
  'browse.price.vat_excluded': {
    az: 'ƏDV xaric',
    ru: 'Без НДС',
    tr: 'KDV hariç',
  },
  'browse.min_order': {
    az: 'Min. {qty} {unit}',
    ru: 'Мин. {qty} {unit}',
    tr: 'En az {qty} {unit}',
  },
  'browse.barcode.scan': { az: 'Skan', ru: 'Скан', tr: 'Tara' },
  'browse.barcode.scan_label': {
    az: 'Barkodu kamera ilə oxut',
    ru: 'Сканировать штрихкод камерой',
    tr: 'Barkodu kamerayla tara',
  },
  'browse.barcode.title': { az: 'Barkod skanı', ru: 'Сканирование штрихкода', tr: 'Barkod tarama' },
  'browse.barcode.hint': {
    az: 'Barkodu çərçivəyə tutun',
    ru: 'Наведите рамку на штрихкод',
    tr: 'Barkodu çerçeveye tutun',
  },
  'browse.barcode.invalid': {
    az: 'Bu barkod tanınmadı. Məhsulun barkodunu oxudun.',
    ru: 'Штрихкод не распознан. Отсканируйте штрихкод товара.',
    tr: 'Bu barkod tanınmadı. Ürünün barkodunu tarayın.',
  },
  'browse.barcode.torch_on': { az: 'Fənəri yandır', ru: 'Включить фонарик', tr: 'Feneri aç' },
  'browse.barcode.torch_off': { az: 'Fənəri söndür', ru: 'Выключить фонарик', tr: 'Feneri kapat' },
  'browse.barcode.permission_title': {
    az: 'Kameraya icazə lazımdır',
    ru: 'Нужен доступ к камере',
    tr: 'Kamera izni gerekli',
  },
  'browse.barcode.permission_body': {
    az: 'Barkodu oxumaq üçün kameraya icazə verin. Kamera yalnız bu pəncərə açıq olanda işləyir.',
    ru: 'Разрешите доступ к камере, чтобы сканировать штрихкод. Камера работает только в этом окне.',
    tr: 'Barkodu taramak için kameraya izin verin. Kamera yalnızca bu pencere açıkken çalışır.',
  },
  'browse.barcode.permission_blocked': {
    az: 'Kamera icazəsi bağlıdır. Telefonun ayarlarında bu tətbiq üçün kameranı açın.',
    ru: 'Доступ к камере запрещён. Включите камеру для этого приложения в настройках телефона.',
    tr: 'Kamera izni kapalı. Telefonun ayarlarında bu uygulama için kamerayı açın.',
  },
  'browse.barcode.allow': { az: 'İcazə ver', ru: 'Разрешить', tr: 'İzin ver' },
  'browse.barcode.open_settings': {
    az: 'Ayarları aç',
    ru: 'Открыть настройки',
    tr: 'Ayarları aç',
  },
  'browse.barcode.active': { az: 'Barkod: {gtin}', ru: 'Штрихкод: {gtin}', tr: 'Barkod: {gtin}' },
  'browse.barcode.rescan': {
    az: 'Yenidən skan et',
    ru: 'Сканировать снова',
    tr: 'Yeniden tara',
  },
  'browse.barcode.not_found': {
    az: 'Məhsul tapılmadı',
    ru: 'Товар не найден',
    tr: 'Ürün bulunamadı',
  },
  'browse.barcode.not_found_hint': {
    az: 'Bu barkodla bağlı olduğunuz topdançılarda məhsul yoxdur.',
    ru: 'У связанных с вами поставщиков нет товара с этим штрихкодом.',
    tr: 'Bağlı olduğunuz toptancılarda bu barkodla ürün yok.',
  },
  'browse.mobile.back': { az: 'Geri', ru: 'Назад', tr: 'Geri' },
  'browse.mobile.retry': { az: 'Yenidən cəhd et', ru: 'Повторить', tr: 'Tekrar dene' },
  'browse.mobile.apply': {
    az: 'Nəticələri göstər',
    ru: 'Показать результаты',
    tr: 'Sonuçları göster',
  },
  'browse.mobile.close': { az: 'Bağla', ru: 'Закрыть', tr: 'Kapat' },
  // F3.14 favoriler (US-045 AC2); çeviriler onay bekliyor.
  'browse.favorites.filter': { az: 'Favorilərim', ru: 'Избранное', tr: 'Favorilerim' },
  'browse.favorites.add': {
    az: 'Favorilərə əlavə et',
    ru: 'Добавить в избранное',
    tr: 'Favorilere ekle',
  },
  'browse.favorites.remove': {
    az: 'Favorilərdən çıxar',
    ru: 'Убрать из избранного',
    tr: 'Favorilerden çıkar',
  },
  'browse.favorites.empty': {
    az: 'Favori məhsul yoxdur',
    ru: 'В избранном пока пусто',
    tr: 'Favori ürün yok',
  },
  'browse.favorites.empty_hint': {
    az: 'Məhsul kartındakı ürək düyməsi ilə favorilərə əlavə edin.',
    ru: 'Добавляйте товары в избранное кнопкой с сердечком на карточке.',
    tr: 'Ürün kartındaki kalp düğmesiyle favorilere ekleyin.',
  },
  'browse.favorites.error': {
    az: 'Favorilər yenilənmədi. Yenidən cəhd edin.',
    ru: 'Не удалось обновить избранное. Попробуйте ещё раз.',
    tr: 'Favoriler güncellenemedi. Tekrar deneyin.',
  },
  'browse.stock.in_stock': {
    az: 'Stokda var',
    ru: 'В наличии',
    tr: 'Stokta var',
  },
  'browse.stock.low': {
    az: 'Son {qty} {unit}',
    ru: 'Осталось {qty} {unit}',
    tr: 'Son {qty} {unit}',
  },
  'browse.stock.out_of_stock': {
    az: 'Stokda yoxdur',
    ru: 'Нет в наличии',
    tr: 'Stokta yok',
  },
  'customers.row.branches': {
    az: 'Filiallar',
    ru: 'Филиалы',
    tr: 'Şubeler',
  },
  'prices.explain.branch': {
    az: 'Filial',
    ru: 'Филиал',
    tr: 'Şube',
  },
  'prices.explain.branch_none': {
    az: 'Filialsız (ümumi)',
    ru: 'Без филиала (общая)',
    tr: 'Şubesiz (genel)',
  },
  'prices.explain.branch_inactive': {
    az: '{name} (passiv)',
    ru: '{name} (неактивен)',
    tr: '{name} (pasif)',
  },
  'prices.explain.branch_discount': {
    az: 'filial endirimi −{percent}%',
    ru: 'скидка филиала −{percent}%',
    tr: 'şube indirimi −{percent}%',
  },
  'prices.customer.branch_saved': {
    az: 'Filial qiyməti saxlanıldı',
    ru: 'Цена филиала сохранена',
    tr: 'Şube fiyatı kaydedildi',
  },
  'prices.customer.branch_price_for': {
    az: '{label} üçün filial qiyməti',
    ru: 'Цена филиала для {label}',
    tr: '{label} için şube fiyatı',
  },
  'prices.customer.branch_placeholder': {
    az: 'Filial qiyməti',
    ru: 'Цена филиала',
    tr: 'Şube fiyatı',
  },
  'prices.customer.branch_save': {
    az: 'Filiala saxla',
    ru: 'Сохранить для филиала',
    tr: 'Şubeye kaydet',
  },
  'branchPricing.title': {
    az: 'Filial qiymətləri və endirimləri',
    ru: 'Цены и скидки филиалов',
    tr: 'Şube fiyatları ve indirimleri',
  },
  'branchPricing.description': {
    az: 'Müştərinin ayrı-ayrı filialları üçün xüsusi qiymət və faiz endirimi. Qiymət sifarişə köçürülür; dəyişiklik köhnə sifarişlərə təsir etmir.',
    ru: 'Особые цены и процентные скидки для отдельных филиалов клиента. Цена копируется в заказ; изменение не влияет на старые заказы.',
    tr: 'Müşterinin şubelerine özel fiyat ve yüzde indirim. Fiyat siparişe kopyalanır; değişiklik eski siparişleri etkilemez.',
  },
  'branchPricing.back': {
    az: 'Müştərilər',
    ru: 'Клиенты',
    tr: 'Müşteriler',
  },
  'branchPricing.customer_prices': {
    az: 'Xüsusi qiymətlər',
    ru: 'Особые цены',
    tr: 'Özel fiyatlar',
  },
  'branchPricing.no_access': {
    az: 'Qiymətlərə baxmaq icazəniz yoxdur.',
    ru: 'У вас нет доступа к ценам.',
    tr: 'Fiyatları görme izniniz yok.',
  },
  'branchPricing.not_connected': {
    az: 'Bu müştəri ilə aktiv əlaqə yoxdur.',
    ru: 'С этим клиентом нет активной связи.',
    tr: 'Bu müşteriyle aktif bağlantı yok.',
  },
  'branchPricing.retry': {
    az: 'Yenidən cəhd edin',
    ru: 'Повторить',
    tr: 'Tekrar dene',
  },
  'branchPricing.loading': {
    az: 'Yüklənir…',
    ru: 'Загрузка…',
    tr: 'Yükleniyor…',
  },
  'branchPricing.more': {
    az: 'Daha çox',
    ru: 'Ещё',
    tr: 'Daha fazla',
  },
  'branchPricing.not_entitled_banner': {
    az: 'Planınızda filial qiyməti yoxdur. Mövcud qiymət və endirimlər işləməyə davam edir, amma yenisini əlavə etmək və dəyişmək olmur.',
    ru: 'В вашем тарифе нет цен филиалов. Существующие цены и скидки продолжают действовать, но добавлять и менять их нельзя.',
    tr: 'Planınızda şube fiyatı yok. Mevcut fiyat ve indirimler çalışmaya devam eder, ancak yenisi eklenemez ve değiştirilemez.',
  },
  'branchPricing.not_entitled': {
    az: 'Filial qiyməti planınıza daxil deyil.',
    ru: 'Цены филиалов не входят в ваш тариф.',
    tr: 'Şube fiyatı planınıza dahil değil.',
  },
  'branchPricing.branch_unavailable': {
    az: 'Filial aktiv deyil və ya tapılmadı.',
    ru: 'Филиал неактивен или не найден.',
    tr: 'Şube aktif değil veya bulunamadı.',
  },
  'branchPricing.branch_inactive': {
    az: 'Passiv',
    ru: 'Неактивен',
    tr: 'Pasif',
  },
  'branchPricing.branch_inactive_note': {
    az: 'Bu filial passivdir: mövcud qaydalar saxlanılır, yenisi yazılmır.',
    ru: 'Филиал неактивен: существующие правила сохраняются, новые не добавляются.',
    tr: 'Bu şube pasif: mevcut kurallar saklanır, yenisi yazılamaz.',
  },
  'branchPricing.branches': {
    az: 'Filiallar',
    ru: 'Филиалы',
    tr: 'Şubeler',
  },
  'branchPricing.no_branches_title': {
    az: 'Müştərinin filialı yoxdur',
    ru: 'У клиента нет филиалов',
    tr: 'Müşterinin şubesi yok',
  },
  'branchPricing.no_branches_body': {
    az: 'Müştəri filial əlavə etdikdə burada görünəcək.',
    ru: 'Филиалы появятся здесь, когда клиент их добавит.',
    tr: 'Müşteri şube ekleyince burada görünecek.',
  },
  'branchPricing.switch.title': {
    az: 'Filial qiyməti',
    ru: 'Цена филиала',
    tr: 'Şube fiyatı',
  },
  'branchPricing.switch.on_hint': {
    az: 'Açıqdır: filial qiyməti olan məhsulda həmin filial bu qiyməti görür.',
    ru: 'Включено: для товаров с ценой филиала этот филиал видит её.',
    tr: 'Açık: şube fiyatı olan üründe o şube bu fiyatı görür.',
  },
  'branchPricing.switch.off_hint': {
    az: 'Bağlıdır: filial qiymətləri saxlanılır, amma tətbiq olunmur.',
    ru: 'Выключено: цены филиалов сохраняются, но не применяются.',
    tr: 'Kapalı: şube fiyatları saklanır ama uygulanmaz.',
  },
  'branchPricing.switch.discount_independent': {
    az: 'Filial endirimləri bu açardan asılı deyil.',
    ru: 'Скидки филиалов не зависят от этого переключателя.',
    tr: 'Şube indirimleri bu anahtara bağlı değildir.',
  },
  'branchPricing.switch.no_permission': {
    az: 'Açarı dəyişmək üçün əlaqə şərtlərini idarə etmək icazəsi lazımdır.',
    ru: 'Чтобы менять переключатель, нужно право управлять условиями связи.',
    tr: 'Anahtarı değiştirmek için bağlantı koşullarını yönetme izni gerekir.',
  },
  'branchPricing.switch.no_connections_view': {
    az: 'Açarı dəyişmək üçün müştərilərə baxmaq icazəsi də lazımdır.',
    ru: 'Чтобы менять переключатель, нужно также право просматривать клиентов.',
    tr: 'Anahtarı değiştirmek için müşterileri görme izni de gerekir.',
  },
  'branchPricing.switch.connection_unavailable': {
    az: 'Müştəri ilə əlaqə tapılmadı; səhifəni yeniləyin.',
    ru: 'Связь с клиентом не найдена; обновите страницу.',
    tr: 'Müşteriyle bağlantı bulunamadı; sayfayı yenileyin.',
  },
  'branchPricing.discount.title': {
    az: 'Filial endirimləri',
    ru: 'Скидки филиала',
    tr: 'Şube indirimleri',
  },
  'branchPricing.discount.hint': {
    az: 'Endirim qiymətə pilləli endirimdən sonra tətbiq olunur. Bir məhsula bir neçə qayda uyğun gəlsə, ən böyüyü tətbiq olunur.',
    ru: 'Скидка применяется после ступенчатой скидки. Если к товару подходит несколько правил, действует наибольшее.',
    tr: 'İndirim, kademe indiriminden sonra uygulanır. Bir ürüne birden çok kural uyarsa en büyüğü uygulanır.',
  },
  'branchPricing.discount.add': {
    az: 'Endirim əlavə et',
    ru: 'Добавить скидку',
    tr: 'İndirim ekle',
  },
  'branchPricing.discount.empty': {
    az: 'Bu filial üçün endirim yoxdur.',
    ru: 'Для этого филиала скидок нет.',
    tr: 'Bu şube için indirim yok.',
  },
  'branchPricing.discount.state.active': {
    az: 'Aktiv',
    ru: 'Действует',
    tr: 'Aktif',
  },
  'branchPricing.discount.state.scheduled': {
    az: 'Planlaşdırılıb',
    ru: 'Запланирована',
    tr: 'Planlandı',
  },
  'branchPricing.discount.state.expired': {
    az: 'Bitib',
    ru: 'Завершена',
    tr: 'Bitti',
  },
  'branchPricing.discount.target': {
    az: 'Nəyə tətbiq olunur',
    ru: 'К чему применяется',
    tr: 'Neye uygulanır',
  },
  'branchPricing.discount.target_all': {
    az: 'Bütün məhsullar',
    ru: 'Все товары',
    tr: 'Tüm ürünler',
  },
  'branchPricing.discount.target_brand': {
    az: 'Brend',
    ru: 'Бренд',
    tr: 'Marka',
  },
  'branchPricing.discount.target_category': {
    az: 'Kateqoriya',
    ru: 'Категория',
    tr: 'Kategori',
  },
  'branchPricing.discount.target_brand_named': {
    az: 'Brend: {name}',
    ru: 'Бренд: {name}',
    tr: 'Marka: {name}',
  },
  'branchPricing.discount.target_category_named': {
    az: 'Kateqoriya: {name} (alt kateqoriyalar daxil)',
    ru: 'Категория: {name} (включая подкатегории)',
    tr: 'Kategori: {name} (alt kategoriler dahil)',
  },
  'branchPricing.discount.period': {
    az: '{from} – {to}',
    ru: '{from} – {to}',
    tr: '{from} – {to}',
  },
  'branchPricing.discount.period_open': {
    az: '{from} tarixindən, müddətsiz',
    ru: 'С {from}, бессрочно',
    tr: '{from} tarihinden, süresiz',
  },
  'branchPricing.discount.remove_confirm': {
    az: 'Endirim silinsin?',
    ru: 'Удалить скидку?',
    tr: 'İndirim silinsin mi?',
  },
  'branchPricing.discount.percent': {
    az: 'Endirim',
    ru: 'Скидка',
    tr: 'İndirim',
  },
  'branchPricing.discount.starts': {
    az: 'Başlayır',
    ru: 'Начало',
    tr: 'Başlangıç',
  },
  'branchPricing.discount.mode_now': {
    az: 'Dərhal',
    ru: 'Сразу',
    tr: 'Hemen',
  },
  'branchPricing.discount.mode_scheduled': {
    az: 'Tarixdən',
    ru: 'С даты',
    tr: 'Tarihten',
  },
  'branchPricing.discount.start_day': {
    az: 'Başlama günü',
    ru: 'День начала',
    tr: 'Başlangıç günü',
  },
  'branchPricing.discount.end_day': {
    az: 'Son gün (daxil)',
    ru: 'Последний день (включительно)',
    tr: 'Son gün (dahil)',
  },
  'branchPricing.discount.end_day_hint': {
    az: 'Boş qalsa müddətsizdir.',
    ru: 'Если пусто — бессрочно.',
    tr: 'Boş bırakılırsa süresizdir.',
  },
  'branchPricing.discount.brand_search': {
    az: 'Brend axtar',
    ru: 'Поиск бренда',
    tr: 'Marka ara',
  },
  'branchPricing.discount.brand_search_placeholder': {
    az: 'Brend adı',
    ru: 'Название бренда',
    tr: 'Marka adı',
  },
  'branchPricing.discount.brand': {
    az: 'Brend',
    ru: 'Бренд',
    tr: 'Marka',
  },
  'branchPricing.discount.brand_choose': {
    az: 'Brend seçin',
    ru: 'Выберите бренд',
    tr: 'Marka seçin',
  },
  'branchPricing.discount.category': {
    az: 'Kateqoriya',
    ru: 'Категория',
    tr: 'Kategori',
  },
  'branchPricing.discount.category_choose': {
    az: 'Kateqoriya seçin',
    ru: 'Выберите категорию',
    tr: 'Kategori seçin',
  },
  'branchPricing.discount.category_hint': {
    az: 'Alt kateqoriyalar da daxildir.',
    ru: 'Включая подкатегории.',
    tr: 'Alt kategoriler de dahildir.',
  },
  'branchPricing.discount.create': {
    az: 'Endirimi saxla',
    ru: 'Сохранить скидку',
    tr: 'İndirimi kaydet',
  },
  'branchPricing.discount.duplicate': {
    az: 'Bu filialda eyni hədəf üçün endirim artıq var; onu dəyişin.',
    ru: 'В этом филиале уже есть скидка на эту цель; измените её.',
    tr: 'Bu şubede aynı hedef için indirim zaten var; onu değiştirin.',
  },
  'branchPricing.field.percent_invalid': {
    az: '0-dan böyük, ən çox 100, ən çox 2 onluq rəqəm.',
    ru: 'Больше 0, не более 100, до 2 знаков после запятой.',
    tr: "0'dan büyük, en çok 100, en çok 2 ondalık hane.",
  },
  'branchPricing.field.valid_from_invalid': {
    az: 'Günü seçin.',
    ru: 'Выберите день.',
    tr: 'Günü seçin.',
  },
  'branchPricing.field.valid_from_future': {
    az: 'Başlama günü sabah və ya sonra olmalıdır.',
    ru: 'День начала — завтра или позже.',
    tr: 'Başlangıç günü yarın veya sonrası olmalı.',
  },
  'branchPricing.field.valid_to_invalid': {
    az: 'Son gün başlama günündən əvvəl ola bilməz.',
    ru: 'Последний день не может быть раньше начала.',
    tr: 'Son gün başlangıçtan önce olamaz.',
  },
  'branchPricing.field.valid_to_before': {
    az: 'Son gün başlama günündən əvvəl ola bilməz.',
    ru: 'Последний день не может быть раньше начала.',
    tr: 'Son gün başlangıçtan önce olamaz.',
  },
  'branchPricing.field.brand_invalid': {
    az: 'Brend seçin.',
    ru: 'Выберите бренд.',
    tr: 'Marka seçin.',
  },
  'branchPricing.field.brand_not_found': {
    az: 'Brend tapılmadı və ya aktiv deyil.',
    ru: 'Бренд не найден или неактивен.',
    tr: 'Marka bulunamadı veya aktif değil.',
  },
  'branchPricing.field.category_invalid': {
    az: 'Kateqoriya seçin.',
    ru: 'Выберите категорию.',
    tr: 'Kategori seçin.',
  },
  'branchPricing.field.category_not_found': {
    az: 'Kateqoriya tapılmadı və ya aktiv deyil.',
    ru: 'Категория не найдена или неактивна.',
    tr: 'Kategori bulunamadı veya aktif değil.',
  },
  'branchPricing.prices.title': {
    az: 'Filial qiymətləri',
    ru: 'Цены филиала',
    tr: 'Şube fiyatları',
  },
  'branchPricing.prices.hint': {
    az: 'Bu filialda müştəri qiymətinin əvəzinə tətbiq olunur. Yeni qiyməti məhsul kartındakı "Müştəri üçün yoxla" bölməsində müştəri və filial seçib yazın.',
    ru: 'Применяются в этом филиале вместо цены клиента. Новую цену задайте на карточке товара в разделе проверки для клиента, выбрав клиента и филиал.',
    tr: 'Bu şubede müşteri fiyatı yerine uygulanır. Yeni fiyatı ürün kartındaki müşteri kontrol bölümünde müşteri ve şube seçerek yazın.',
  },
  'branchPricing.prices.disabled_note': {
    az: 'Filial qiyməti bağlıdır: bu qiymətlər saxlanılır, amma tətbiq olunmur.',
    ru: 'Цены филиалов выключены: эти цены сохраняются, но не применяются.',
    tr: 'Şube fiyatı kapalı: bu fiyatlar saklanır ama uygulanmaz.',
  },
  'branchPricing.prices.disabled': {
    az: 'Bu müştəri üçün filial qiyməti bağlıdır. Müştərinin "Filiallar" səhifəsində açın.',
    ru: 'Для этого клиента цены филиалов выключены. Включите их на странице «Филиалы» клиента.',
    tr: 'Bu müşteri için şube fiyatı kapalı. Müşterinin "Şubeler" sayfasında açın.',
  },
  'branchPricing.prices.empty': {
    az: 'Bu filial üçün xüsusi qiymət yoxdur.',
    ru: 'Для этого филиала особых цен нет.',
    tr: 'Bu şube için özel fiyat yok.',
  },
  'branchPricing.prices.go_products': {
    az: 'Məhsullara keç',
    ru: 'К товарам',
    tr: 'Ürünlere git',
  },
  'branchPricing.prices.remove_confirm': {
    az: 'Filial yenidən müştəri qiymətini görəcək.',
    ru: 'Филиал снова будет видеть цену клиента.',
    tr: 'Şube yeniden müşteri fiyatını görecek.',
  },
  'branchPricing.edit': {
    az: 'Dəyiş',
    ru: 'Изменить',
    tr: 'Değiştir',
  },
  'branchPricing.remove': {
    az: 'Sil',
    ru: 'Удалить',
    tr: 'Sil',
  },
  'branchPricing.remove_yes': {
    az: 'Bəli, sil',
    ru: 'Да, удалить',
    tr: 'Evet, sil',
  },
  'branchPricing.removing': {
    az: 'Silinir…',
    ru: 'Удаление…',
    tr: 'Siliniyor…',
  },
  'branchPricing.cancel': {
    az: 'Ləğv et',
    ru: 'Отмена',
    tr: 'Vazgeç',
  },
  'branchPricing.save': {
    az: 'Yadda saxla',
    ru: 'Сохранить',
    tr: 'Kaydet',
  },
  'branchPricing.saving': {
    az: 'Saxlanılır…',
    ru: 'Сохранение…',
    tr: 'Kaydediliyor…',
  },
  // F4.1b: perakendeci şube sepeti (web; mobil F4.1c aynı anahtarları kullanabilir).
  'cart.eyebrow': {
    az: 'Sifariş',
    ru: 'Заказ',
    tr: 'Sipariş',
  },
  'cart.title': {
    az: 'Səbət',
    ru: 'Корзина',
    tr: 'Sepet',
  },
  'cart.description': {
    az: 'Şöbənin ortaq səbəti. Məhsullar topdançıya görə qruplanır; hər topdançı ayrıca sifariş olacaq.',
    ru: 'Общая корзина филиала. Товары сгруппированы по поставщикам; каждый поставщик станет отдельным заказом.',
    tr: 'Şubenin ortak sepeti. Ürünler toptancıya göre gruplanır; her toptancı ayrı sipariş olur.',
  },
  'cart.branch': {
    az: 'Filial',
    ru: 'Филиал',
    tr: 'Şube',
  },
  'cart.back_to_products': {
    az: 'Məhsullara qayıt',
    ru: 'К товарам',
    tr: 'Ürünlere dön',
  },
  'cart.empty.title': {
    az: 'Səbət boşdur',
    ru: 'Корзина пуста',
    tr: 'Sepet boş',
  },
  'cart.empty.body': {
    az: 'Məhsullar səhifəsində “Səbətə at” düyməsi ilə məhsul əlavə edin.',
    ru: 'Добавьте товары кнопкой «В корзину» на странице товаров.',
    tr: 'Ürünler sayfasında “Sepete ekle” düğmesiyle ürün ekleyin.',
  },
  'cart.empty.action': {
    az: 'Məhsullara bax',
    ru: 'Перейти к товарам',
    tr: 'Ürünlere göz at',
  },
  'cart.empty.no_branch': {
    az: 'Aktiv filial yoxdur',
    ru: 'Нет активного филиала',
    tr: 'Aktif şube yok',
  },
  'cart.empty.no_branch_hint': {
    az: 'Səbət filiala bağlıdır. Filial əlavə edin və ya aktivləşdirin.',
    ru: 'Корзина привязана к филиалу. Добавьте или активируйте филиал.',
    tr: 'Sepet şubeye bağlıdır. Şube ekleyin veya etkinleştirin.',
  },
  'cart.pending_approval': {
    az: 'Səbət filial təsdiqini gözləyir; bu müddətdə dəyişdirilə bilməz.',
    ru: 'Корзина ожидает подтверждения филиала; пока её нельзя изменить.',
    tr: 'Sepet şube onayını bekliyor; bu sürede değiştirilemez.',
  },
  'cart.qty.decrease': {
    az: 'Azalt',
    ru: 'Уменьшить',
    tr: 'Azalt',
  },
  'cart.qty.increase': {
    az: 'Artır',
    ru: 'Увеличить',
    tr: 'Artır',
  },
  'cart.qty.label': {
    az: 'Miqdar ({unit})',
    ru: 'Количество ({unit})',
    tr: 'Miktar ({unit})',
  },
  'cart.add.button': {
    az: 'Səbətə at',
    ru: 'В корзину',
    tr: 'Sepete ekle',
  },
  'cart.add.adding': {
    az: 'Əlavə edilir…',
    ru: 'Добавляется…',
    tr: 'Ekleniyor…',
  },
  'cart.add.in_cart': {
    az: 'Səbətdə',
    ru: 'В корзине',
    tr: 'Sepette',
  },
  'cart.add.no_price': {
    az: 'Qiymət olmadığı üçün əlavə edilə bilməz',
    ru: 'Нельзя добавить: нет цены',
    tr: 'Fiyatı olmadığı için eklenemez',
  },
  'cart.add.out_of_stock': {
    az: 'Stokda olmadığı üçün əlavə edilə bilməz',
    ru: 'Нельзя добавить: нет в наличии',
    tr: 'Stokta olmadığı için eklenemez',
  },
  'cart.status.unavailable': {
    az: 'Artıq alına bilməz',
    ru: 'Больше недоступен',
    tr: 'Artık alınamaz',
  },
  'cart.status.no_price': {
    az: 'Qiymət yoxdur',
    ru: 'Нет цены',
    tr: 'Fiyat yok',
  },
  'cart.status.blocked_by_stock': {
    az: 'Stokda yoxdur',
    ru: 'Нет в наличии',
    tr: 'Stokta yok',
  },
  'cart.price_changed': {
    az: 'Qiymət dəyişib',
    ru: 'Цена изменилась',
    tr: 'Fiyat değişti',
  },
  'cart.tier_applied': {
    az: 'Pilləli endirim',
    ru: 'Скидка за объём',
    tr: 'Kademe indirimi',
  },
  'cart.added_by': {
    az: 'Əlavə etdi: {name}',
    ru: 'Добавил(а): {name}',
    tr: 'Ekleyen: {name}',
  },
  'cart.stock_warning': {
    az: 'Stokda {qty} {unit} var. Artıq miqdarı topdançı təsdiqdə azalda bilər.',
    ru: 'В наличии {qty} {unit}. Поставщик может уменьшить количество при подтверждении.',
    tr: 'Stokta {qty} {unit} var. Fazlasını toptancı onayda azaltabilir.',
  },
  'cart.rounded': {
    az: '{requested} {unit} sifariş misilinə görə {qty} {unit} edildi.',
    ru: '{requested} {unit} округлено до {qty} {unit} по кратности заказа.',
    tr: '{requested} {unit}, sipariş katına göre {qty} {unit} yapıldı.',
  },
  'cart.remove': {
    az: 'Səbətdən sil: {name}',
    ru: 'Удалить из корзины: {name}',
    tr: 'Sepetten çıkar: {name}',
  },
  'cart.line_count': {
    az: '{count} məhsul',
    ru: '{count, plural, one {# товар} few {# товара} many {# товаров} other {# товара}}',
    tr: '{count} ürün',
  },
  'cart.connection_inactive': {
    az: 'Bu topdançı ilə əlaqə aktiv deyil; bu qrup sifarişə çevrilməyəcək.',
    ru: 'Связь с этим поставщиком неактивна; эта группа не станет заказом.',
    tr: 'Bu toptancıyla bağlantı aktif değil; bu grup siparişe dönüşmez.',
  },
  'cart.below_minimum': {
    az: 'Minimum sifariş məbləği {amount} (ƏDV daxil). Bu qrup hələ minimuma çatmayıb.',
    ru: 'Минимальная сумма заказа {amount} (с НДС). Эта группа ещё не достигла минимума.',
    tr: 'En az sipariş tutarı {amount} (KDV dahil). Bu grup henüz en az tutara ulaşmadı.',
  },
  'cart.credit_limit_warning': {
    az: 'Kredit limiti ({amount}) aşılır. Bu yalnız xəbərdarlıqdır.',
    ru: 'Кредитный лимит ({amount}) превышен. Это только предупреждение.',
    tr: 'Kredi limiti ({amount}) aşılıyor. Bu yalnız bir uyarıdır.',
  },
  'cart.subtotal': {
    az: 'Ara cəm (ƏDV xaric)',
    ru: 'Подытог (без НДС)',
    tr: 'Ara toplam (KDV hariç)',
  },
  'cart.vat': {
    az: 'ƏDV',
    ru: 'НДС',
    tr: 'KDV',
  },
  'cart.total': {
    az: 'Ödəniləcək',
    ru: 'К оплате',
    tr: 'Ödenecek',
  },
  'cart.summary.title': {
    az: 'Xülasə',
    ru: 'Итог',
    tr: 'Özet',
  },
  'cart.summary.counts': {
    az: '{sellers} topdançı · {lines} məhsul',
    ru: 'Поставщиков: {sellers} · товаров: {lines}',
    tr: '{sellers} toptancı · {lines} ürün',
  },
  'cart.summary.warnings': {
    az: '{count} qrupda xəbərdarlıq var',
    ru: 'Предупреждения в группах: {count}',
    tr: '{count} grupta uyarı var',
  },
  'cart.summary.note': {
    az: 'Qiymətlər səbət hər açılanda yenilənir. Səbət filialın bütün işçiləri üçün ortaqdır.',
    ru: 'Цены обновляются при каждом открытии корзины. Корзина общая для всех сотрудников филиала.',
    tr: 'Fiyatlar sepet her açıldığında yenilenir. Sepet şubenin tüm çalışanları için ortaktır.',
  },
  // F4.1c: mobil sepet (onay bekliyor).
  'cart.add.pending_approval': {
    az: 'Səbət filial təsdiqini gözləyir; indi əlavə etmək olmaz',
    ru: 'Корзина ожидает подтверждения филиала; добавить сейчас нельзя',
    tr: 'Sepet şube onayını bekliyor; şimdi eklenemez',
  },
  'cart.no_access': {
    az: 'Bu səbətə girişiniz yoxdur',
    ru: 'Нет доступа к этой корзине',
    tr: 'Bu sepete erişiminiz yok',
  },
  'cart.no_access_hint': {
    az: 'Səbət yalnız səbət icazəsi olan və bu filiala bağlı işçilərə açıqdır. İcazə üçün müəssisə adminə müraciət edin.',
    ru: 'Корзина доступна только сотрудникам этого филиала с правом на корзину. Обратитесь к администратору компании.',
    tr: 'Sepet yalnız sepet izni olan ve bu şubeye bağlı çalışanlara açıktır. İzin için işletme yöneticisine başvurun.',
  },
  // F4.2b: gönderim ve şube onayı. Taslak çeviri (AI); kullanıcı onayı bekliyor.
  'cart.submit.send': {
    az: 'Sifarişi göndər',
    ru: 'Отправить заказ',
    tr: 'Siparişi gönder',
  },
  'cart.submit.request_approval': {
    az: 'Təsdiqə göndər',
    ru: 'Отправить на подтверждение',
    tr: 'Onaya gönder',
  },
  'cart.submit.sending': {
    az: 'Göndərilir…',
    ru: 'Отправляется…',
    tr: 'Gönderiliyor…',
  },
  'cart.submit.hint_send': {
    az: 'Hər topdançıya ayrıca sifariş gedəcək.',
    ru: 'Каждому поставщику уйдёт отдельный заказ.',
    tr: 'Her toptancıya ayrı sipariş gider.',
  },
  'cart.submit.hint_approval': {
    az: 'Bu filialda sifarişi filial admini təsdiqləyir. Təsdiqə göndərdikdən sonra səbət dəyişdirilə bilməz.',
    ru: 'В этом филиале заказ подтверждает администратор филиала. После отправки на подтверждение корзину нельзя изменить.',
    tr: 'Bu şubede siparişi şube yöneticisi onaylar. Onaya gönderdikten sonra sepet değiştirilemez.',
  },
  'cart.submit.held': {
    az: 'Göndərilməyəcək qrup sayı: {count}. Onlar səbətdə qalacaq.',
    ru: 'Групп, которые не будут отправлены: {count}. Они останутся в корзине.',
    tr: 'Gönderilmeyecek grup sayısı: {count}. Sepette kalırlar.',
  },
  'cart.submit.fix.business_profile': {
    az: 'VÖEN-i daxil edin',
    ru: 'Укажите VÖEN',
    tr: 'VÖEN girin',
  },
  'cart.submit.fix.branches': {
    az: 'Filialın ünvanını daxil edin',
    ru: 'Укажите адрес филиала',
    tr: 'Şube adresini girin',
  },
  'cart.approval.waiting': {
    az: '{name} səbəti {at} tarixində təsdiqə göndərib. Filial admini cavab verənə qədər səbət dəyişdirilə bilməz.',
    ru: '{name} отправил(а) корзину на подтверждение {at}. До ответа администратора филиала корзину нельзя изменить.',
    tr: '{name} sepeti {at} tarihinde onaya gönderdi. Şube yöneticisi yanıtlayana kadar sepet değiştirilemez.',
  },
  'cart.approval.review': {
    az: '{name} səbəti {at} tarixində təsdiqə göndərib. Miqdarları düzəldib təsdiqləyə və ya qeydlə geri göndərə bilərsiniz.',
    ru: '{name} отправил(а) корзину на подтверждение {at}. Можно исправить количества и подтвердить или вернуть с комментарием.',
    tr: '{name} sepeti {at} tarihinde onaya gönderdi. Miktarları düzeltip onaylayabilir ya da notla geri gönderebilirsiniz.',
  },
  'cart.approval.hint': {
    az: 'Təsdiqlədikdə hər topdançıya ayrıca sifariş gedəcək.',
    ru: 'После подтверждения каждому поставщику уйдёт отдельный заказ.',
    tr: 'Onaylayınca her toptancıya ayrı sipariş gider.',
  },
  'cart.approval.approve': {
    az: 'Təsdiqlə və göndər',
    ru: 'Подтвердить и отправить',
    tr: 'Onayla ve gönder',
  },
  'cart.approval.return': {
    az: 'Geri göndər',
    ru: 'Вернуть',
    tr: 'Geri gönder',
  },
  'cart.approval.return_title': {
    az: 'Səbəti geri göndər',
    ru: 'Вернуть корзину',
    tr: 'Sepeti geri gönder',
  },
  'cart.approval.return_body': {
    az: 'Göndərənə nəyi dəyişməli olduğunu yazın. Səbət yenidən dəyişdirilə bilən olacaq.',
    ru: 'Напишите отправителю, что нужно изменить. Корзину снова можно будет редактировать.',
    tr: 'Gönderene neyi değiştirmesi gerektiğini yazın. Sepet yeniden düzenlenebilir olur.',
  },
  'cart.approval.note_label': {
    az: 'Qeyd',
    ru: 'Комментарий',
    tr: 'Not',
  },
  'cart.approval.cancel': {
    az: 'İmtina',
    ru: 'Отмена',
    tr: 'Vazgeç',
  },
  'cart.returned.title': {
    az: 'Səbət filial admini tərəfindən geri qaytarılıb',
    ru: 'Администратор филиала вернул корзину',
    tr: 'Sepet şube yöneticisi tarafından geri gönderildi',
  },
  'cart.result.title': {
    az: 'Sifarişlər göndərildi',
    ru: 'Заказы отправлены',
    tr: 'Siparişler gönderildi',
  },
  'cart.result.none_title': {
    az: 'Sifariş yaranmadı',
    ru: 'Заказы не созданы',
    tr: 'Sipariş oluşmadı',
  },
  'cart.result.none_body': {
    az: 'Heç bir qrup göndərilmədi; məhsullar səbətdə qalıb.',
    ru: 'Ни одна группа не отправлена; товары остались в корзине.',
    tr: 'Hiçbir grup gönderilmedi; ürünler sepette kaldı.',
  },
  'cart.result.order': {
    az: 'Sifariş № {number}',
    ru: 'Заказ № {number}',
    tr: 'Sipariş No {number}',
  },
  'cart.result.skipped_groups': {
    az: 'Göndərilməyən qruplar (səbətdə qalıb)',
    ru: 'Неотправленные группы (остались в корзине)',
    tr: 'Gönderilmeyen gruplar (sepette kaldı)',
  },
  'cart.result.skipped_items': {
    az: 'Səbətdə qalan məhsullar',
    ru: 'Товары, оставшиеся в корзине',
    tr: 'Sepette kalan ürünler',
  },
  'cart.result.price_changed': {
    az: 'Qiyməti dəyişən məhsullar (yeni qiymətlə göndərildi)',
    ru: 'Товары с изменённой ценой (отправлены по новой цене)',
    tr: 'Fiyatı değişen ürünler (yeni fiyatla gönderildi)',
  },
  'cart.result.close': {
    az: 'Bağla',
    ru: 'Закрыть',
    tr: 'Kapat',
  },
  // F4.6b: sipariş listesi ve detay (toptancı + perakendeci).
  'orders.seller.eyebrow': {
    az: 'Sifarişlər',
    ru: 'Заказы',
    tr: 'Siparişler',
  },
  'orders.seller.title': {
    az: 'Gələn sifarişlər',
    ru: 'Входящие заказы',
    tr: 'Gelen siparişler',
  },
  'orders.seller.description': {
    az: 'Müştərilərinizin sifarişlərini təsdiqləyin, dəyişin və ya rədd edin.',
    ru: 'Подтверждайте, изменяйте или отклоняйте заказы ваших клиентов.',
    tr: 'Müşterilerinizin siparişlerini onaylayın, değiştirin veya reddedin.',
  },
  'orders.seller.counterparty': {
    az: 'Müştəri',
    ru: 'Клиент',
    tr: 'Müşteri',
  },
  'orders.seller.empty_hint': {
    az: 'Müştəriləriniz sifariş göndərəndə burada görünəcək.',
    ru: 'Заказы клиентов появятся здесь.',
    tr: 'Müşterileriniz sipariş gönderince burada görünecek.',
  },
  'orders.buyer.eyebrow': {
    az: 'Sifarişlər',
    ru: 'Заказы',
    tr: 'Siparişler',
  },
  'orders.buyer.title': {
    az: 'Sifarişlərim',
    ru: 'Мои заказы',
    tr: 'Siparişlerim',
  },
  'orders.buyer.description': {
    az: 'Topdançılara göndərdiyiniz sifarişlər və onların vəziyyəti.',
    ru: 'Заказы, отправленные поставщикам, и их статус.',
    tr: 'Toptancılara gönderdiğiniz siparişler ve durumları.',
  },
  'orders.buyer.counterparty': {
    az: 'Topdançı',
    ru: 'Поставщик',
    tr: 'Toptancı',
  },
  'orders.buyer.empty_hint': {
    az: 'Səbətdən sifariş göndərəndə burada görünəcək.',
    ru: 'Заказы из корзины появятся здесь.',
    tr: 'Sepetten sipariş gönderince burada görünecek.',
  },
  'orders.tabs_label': {
    az: 'Sifariş vəziyyəti',
    ru: 'Статус заказа',
    tr: 'Sipariş durumu',
  },
  'orders.tab.new': {
    az: 'Yeni',
    ru: 'Новые',
    tr: 'Yeni',
  },
  'orders.tab.in_progress': {
    az: 'İcrada',
    ru: 'В работе',
    tr: 'Süreçte',
  },
  'orders.tab.delivered': {
    az: 'Çatdırılıb',
    ru: 'Доставлены',
    tr: 'Teslim edildi',
  },
  'orders.tab.closed': {
    az: 'Bağlanıb',
    ru: 'Закрыты',
    tr: 'Kapandı',
  },
  'orders.tab.all': {
    az: 'Hamısı',
    ru: 'Все',
    tr: 'Tümü',
  },
  'orders.filter.any': {
    az: 'Hamısı',
    ru: 'Все',
    tr: 'Tümü',
  },
  'orders.filter.branch': {
    az: 'Filial',
    ru: 'Филиал',
    tr: 'Şube',
  },
  'orders.filter.from': {
    az: 'Tarixdən',
    ru: 'С даты',
    tr: 'Başlangıç',
  },
  'orders.filter.to': {
    az: 'Tarixədək',
    ru: 'По дату',
    tr: 'Bitiş',
  },
  'orders.filter.range_invalid': {
    az: 'Son tarix başlanğıcdan əvvəl ola bilməz.',
    ru: 'Конечная дата не может быть раньше начальной.',
    tr: 'Bitiş tarihi başlangıçtan önce olamaz.',
  },
  'orders.filter.mine': {
    az: 'Yalnız mənim sifarişlərim',
    ru: 'Только мои заказы',
    tr: 'Yalnız benim siparişlerim',
  },
  'orders.empty.filtered_title': {
    az: 'Seçimə uyğun sifariş yoxdur',
    ru: 'Нет заказов по фильтру',
    tr: 'Seçime uygun sipariş yok',
  },
  'orders.empty.new': {
    az: 'Yeni sifariş yoxdur',
    ru: 'Новых заказов нет',
    tr: 'Yeni sipariş yok',
  },
  'orders.empty.in_progress': {
    az: 'İcrada olan sifariş yoxdur',
    ru: 'Заказов в работе нет',
    tr: 'Süreçte sipariş yok',
  },
  'orders.empty.delivered': {
    az: 'Çatdırılmış sifariş yoxdur',
    ru: 'Доставленных заказов нет',
    tr: 'Teslim edilmiş sipariş yok',
  },
  'orders.empty.closed': {
    az: 'Bağlanmış sifariş yoxdur',
    ru: 'Закрытых заказов нет',
    tr: 'Kapanmış sipariş yok',
  },
  'orders.empty.all': {
    az: 'Hələ sifariş yoxdur',
    ru: 'Заказов пока нет',
    tr: 'Henüz sipariş yok',
  },
  'orders.loading': {
    az: 'Yüklənir…',
    ru: 'Загрузка…',
    tr: 'Yükleniyor…',
  },
  'orders.load_more': {
    az: 'Daha çox göstər',
    ru: 'Показать ещё',
    tr: 'Daha fazla göster',
  },
  'orders.number': {
    az: 'Sifariş № {number}',
    ru: 'Заказ № {number}',
    tr: 'Sipariş No {number}',
  },
  'orders.closed_business': {
    az: 'Bağlanmış müəssisə',
    ru: 'Закрытая организация',
    tr: 'Kapanmış işletme',
  },
  'orders.item_count': {
    az: 'Məhsul: {count}',
    ru: 'Позиций: {count}',
    tr: 'Ürün: {count}',
  },
  'orders.busy': {
    az: 'Göndərilir…',
    ru: 'Отправка…',
    tr: 'Gönderiliyor…',
  },
  'orders.status.submitted': {
    az: 'Təsdiq gözləyir',
    ru: 'Ожидает подтверждения',
    tr: 'Onay bekliyor',
  },
  'orders.status.approved': {
    az: 'Təsdiqlənib',
    ru: 'Подтверждён',
    tr: 'Onaylandı',
  },
  'orders.status.rejected': {
    az: 'Rədd edilib',
    ru: 'Отклонён',
    tr: 'Reddedildi',
  },
  'orders.status.cancelled': {
    az: 'Ləğv edilib',
    ru: 'Отменён',
    tr: 'İptal edildi',
  },
  'orders.status.preparing': {
    az: 'Hazırlanır',
    ru: 'Готовится',
    tr: 'Hazırlanıyor',
  },
  'orders.status.ready_to_ship': {
    az: 'Göndərişə hazırdır',
    ru: 'Готов к отправке',
    tr: 'Sevkiyata hazır',
  },
  'orders.status.shipped': {
    az: 'Yoldadır',
    ru: 'В пути',
    tr: 'Yolda',
  },
  'orders.status.delivered_pending_confirmation': {
    az: 'Qəbul təsdiqi gözləyir',
    ru: 'Ожидает подтверждения получения',
    tr: 'Teslim onayı bekliyor',
  },
  'orders.status.disputed': {
    az: 'Etiraz edilib',
    ru: 'Оспорен',
    tr: 'İtiraz edildi',
  },
  'orders.status.delivered': {
    az: 'Çatdırılıb',
    ru: 'Доставлен',
    tr: 'Teslim edildi',
  },
  'orders.detail.items': {
    az: 'Məhsullar ({count})',
    ru: 'Позиции ({count})',
    tr: 'Ürünler ({count})',
  },
  'orders.detail.back': {
    az: 'Sifarişlər',
    ru: 'Заказы',
    tr: 'Siparişler',
  },
  'orders.detail.not_found': {
    az: 'Sifariş tapılmadı',
    ru: 'Заказ не найден',
    tr: 'Sipariş bulunamadı',
  },
  'orders.detail.not_found_hint': {
    az: 'Sifariş silinib və ya ona baxmaq icazəniz yoxdur.',
    ru: 'Заказ не существует или у вас нет доступа.',
    tr: 'Sipariş yok veya görme yetkiniz yok.',
  },
  'orders.line.tier_discount': {
    az: 'Pillə endirimi {percent}',
    ru: 'Скидка за объём {percent}',
    tr: 'Kademe indirimi {percent}',
  },
  'orders.line.branch_discount': {
    az: 'Filial endirimi {percent}',
    ru: 'Скидка филиала {percent}',
    tr: 'Şube indirimi {percent}',
  },
  'orders.line.vat': {
    az: 'ƏDV {rate}%',
    ru: 'НДС {rate}%',
    tr: 'KDV %{rate}',
  },
  'orders.line.reason': {
    az: 'Dəyişiklik səbəbi: {reason}',
    ru: 'Причина изменения: {reason}',
    tr: 'Değişiklik nedeni: {reason}',
  },
  'orders.line.lot': {
    az: 'Partiya: {lot}',
    ru: 'Партия: {lot}',
    tr: 'Parti: {lot}',
  },
  'orders.line.expiry': {
    az: 'Son istifadə: {date}',
    ru: 'Годен до: {date}',
    tr: 'Son kullanma: {date}',
  },
  'orders.line.removed': {
    az: 'Çıxarılıb',
    ru: 'Удалено',
    tr: 'Çıkarıldı',
  },
  'orders.actions.approve': {
    az: 'Təsdiqlə',
    ru: 'Подтвердить',
    tr: 'Onayla',
  },
  'orders.actions.approve_with_changes': {
    az: 'Dəyişərək təsdiqlə',
    ru: 'Подтвердить с изменениями',
    tr: 'Değiştirerek onayla',
  },
  'orders.actions.reject': {
    az: 'Rədd et',
    ru: 'Отклонить',
    tr: 'Reddet',
  },
  'orders.actions.prepare': {
    az: 'Hazırlanır',
    ru: 'Начать сборку',
    tr: 'Hazırlanıyor',
  },
  'orders.approve.edit_hint': {
    az: 'Miqdarı yalnız azalda bilərsiniz; 0 məhsulu çıxarır.',
    ru: 'Количество можно только уменьшить; 0 удаляет позицию.',
    tr: 'Miktarı yalnız azaltabilirsiniz; 0 ürünü çıkarır.',
  },
  'orders.approve.qty': {
    az: 'Təsdiqlənən miqdar (istənən {ordered} {unit})',
    ru: 'Подтверждаемое кол-во (заказано {ordered} {unit})',
    tr: 'Onaylanan miktar (istenen {ordered} {unit})',
  },
  'orders.approve.reason': {
    az: 'Dəyişiklik səbəbi',
    ru: 'Причина изменения',
    tr: 'Değişiklik nedeni',
  },
  'orders.approve.reason_placeholder': {
    az: 'Məs.: stokda azdır',
    ru: 'Напр.: мало на складе',
    tr: 'Örn.: stokta az',
  },
  'orders.approve.lot': {
    az: 'Partiya nömrəsi',
    ru: 'Номер партии',
    tr: 'Parti numarası',
  },
  'orders.approve.expiry': {
    az: 'Son istifadə tarixi',
    ru: 'Срок годности',
    tr: 'Son kullanma tarihi',
  },
  'orders.approve.all_removed': {
    az: 'Bütün məhsullar çıxarılıb. Sifarişi təsdiqləmək əvəzinə rədd edin.',
    ru: 'Все позиции удалены. Вместо подтверждения отклоните заказ.',
    tr: 'Tüm ürünler çıkarıldı. Onaylamak yerine siparişi reddedin.',
  },
  'orders.approve.changed': {
    az: 'Dəyişən məhsul: {count}',
    ru: 'Изменено позиций: {count}',
    tr: 'Değişen ürün: {count}',
  },
  'orders.approve.cancel': {
    az: 'İmtina',
    ru: 'Отмена',
    tr: 'Vazgeç',
  },
  'orders.approve.submit': {
    az: 'Dəyişikliklərlə təsdiqlə',
    ru: 'Подтвердить с изменениями',
    tr: 'Değişikliklerle onayla',
  },
  'orders.approve.error.invalid_qty': {
    az: 'Düzgün miqdar daxil edin (məs. 3 və ya 2.5).',
    ru: 'Введите корректное количество (напр. 3 или 2.5).',
    tr: 'Geçerli bir miktar girin (örn. 3 veya 2.5).',
  },
  'orders.approve.error.qty_increase': {
    az: 'Miqdarı artırmaq olmaz.',
    ru: 'Нельзя увеличивать количество.',
    tr: 'Miktar artırılamaz.',
  },
  'orders.approve.error.invalid_date': {
    az: 'Tarix düzgün deyil.',
    ru: 'Неверная дата.',
    tr: 'Tarih geçersiz.',
  },
  'orders.approve.error.too_long': {
    az: 'Mətn çox uzundur.',
    ru: 'Слишком длинный текст.',
    tr: 'Metin çok uzun.',
  },
  'orders.approve.error.stock': {
    az: 'Stokda yalnız {qty} {unit} var.',
    ru: 'На складе только {qty} {unit}.',
    tr: 'Stokta yalnız {qty} {unit} var.',
  },
  'orders.approve.error.multiple': {
    az: 'Miqdar {multiple} {unit} qatı olmalıdır.',
    ru: 'Количество должно быть кратно {multiple} {unit}.',
    tr: 'Miktar {multiple} {unit} katı olmalı.',
  },
  'orders.approve.error.lines': {
    az: 'Bəzi məhsullarda xəta var: qırmızı işarələnmiş sətirlərə baxın.',
    ru: 'В некоторых позициях ошибки: см. строки, отмеченные красным.',
    tr: 'Bazı ürünlerde hata var: kırmızı işaretli satırlara bakın.',
  },
  'orders.totals.title': {
    az: 'Məbləğ',
    ru: 'Сумма',
    tr: 'Tutar',
  },
  'orders.totals.subtotal': {
    az: 'Ara cəm',
    ru: 'Промежуточный итог',
    tr: 'Ara toplam',
  },
  'orders.totals.discount': {
    az: 'Endirim',
    ru: 'Скидка',
    tr: 'İndirim',
  },
  'orders.totals.vat': {
    az: 'ƏDV',
    ru: 'НДС',
    tr: 'KDV',
  },
  'orders.totals.total': {
    az: 'Cəmi',
    ru: 'Итого',
    tr: 'Toplam',
  },
  'orders.totals.vat_included': {
    az: 'Qiymətlərə ƏDV daxildir',
    ru: 'Цены с НДС',
    tr: 'Fiyatlara KDV dahil',
  },
  'orders.totals.vat_excluded': {
    az: 'Qiymətlərə ƏDV daxil deyil',
    ru: 'Цены без НДС',
    tr: 'Fiyatlara KDV hariç',
  },
  'orders.totals.payment_term': {
    az: 'Ödəniş müddəti {days} gün',
    ru: 'Отсрочка {days} дн.',
    tr: 'Vade {days} gün',
  },
  'orders.delivery.title': {
    az: 'Çatdırılma',
    ru: 'Доставка',
    tr: 'Teslimat',
  },
  'orders.delivery.courier': { az: 'Kuryer', ru: 'Курьер', tr: 'Kargocu' },
  'orders.delivery.no_courier': { az: 'Təyin edilməyib', ru: 'Не назначен', tr: 'Atanmadı' },
  'deliveries.mobile.eyebrow': { az: 'Kuryer', ru: 'Курьер', tr: 'Kargocu' },
  'deliveries.mobile.title': { az: 'Bu gün', ru: 'Сегодня', tr: 'Bugün' },
  'deliveries.mobile.description': {
    az: 'Sizə təyin edilmiş çatdırılmalar.',
    ru: 'Доставки, назначенные вам.',
    tr: 'Size atanan teslimatlar.',
  },
  'deliveries.mobile.section.to_depart': {
    az: 'Yola çıxılacaq',
    ru: 'К отправке',
    tr: 'Yola çıkılacak',
  },
  'deliveries.mobile.section.in_transit': { az: 'Yoldadır', ru: 'В пути', tr: 'Yolda' },
  'deliveries.mobile.order_number': {
    az: 'Sifariş № {number}',
    ru: 'Заказ № {number}',
    tr: 'Sipariş No {number}',
  },
  'deliveries.mobile.closed_business': {
    az: 'Bağlanmış müəssisə',
    ru: 'Закрытое предприятие',
    tr: 'Kapatılmış işletme',
  },
  'deliveries.mobile.contact': { az: 'Əlaqə', ru: 'Контакт', tr: 'İletişim' },
  'deliveries.mobile.amount_to_collect': {
    az: 'Yığılacaq məbləğ',
    ru: 'Сумма к получению',
    tr: 'Tahsil edilecek tutar',
  },
  'deliveries.mobile.call': { az: 'Zəng et', ru: 'Позвонить', tr: 'Ara' },
  'deliveries.mobile.map': { az: 'Xəritə', ru: 'Карта', tr: 'Harita' },
  'deliveries.mobile.depart': { az: 'Yola çıxdım', ru: 'Выехал', tr: 'Yola çıktım' },
  'deliveries.mobile.confirm_title': {
    az: 'Yola çıxırsınız?',
    ru: 'Вы выезжаете?',
    tr: 'Yola çıkıyor musunuz?',
  },
  'deliveries.mobile.confirm_body': {
    az: 'Sifariş № {number} “Yoldadır” vəziyyətinə keçəcək və alıcıya bildiriş gedəcək.',
    ru: 'Заказ № {number} перейдёт в статус «В пути», покупателю придёт уведомление.',
    tr: 'Sipariş No {number} “Yolda” durumuna geçecek ve perakendeciye bildirim gidecek.',
  },
  'deliveries.mobile.confirm_ok': {
    az: 'Bəli, yola çıxdım',
    ru: 'Да, выехал',
    tr: 'Evet, yola çıktım',
  },
  'deliveries.mobile.confirm_cancel': { az: 'Vaz keç', ru: 'Отмена', tr: 'Vazgeç' },
  'deliveries.mobile.departed': {
    az: 'Yola çıxdığınız qeyd edildi.',
    ru: 'Выезд отмечен.',
    tr: 'Yola çıkışınız kaydedildi.',
  },
  'deliveries.mobile.changed': {
    az: 'Vəziyyət dəyişib. Siyahı yeniləndi.',
    ru: 'Статус изменился. Список обновлён.',
    tr: 'Durum değişti. Liste yenilendi.',
  },
  'deliveries.mobile.gone': {
    az: 'Bu çatdırılma artıq sizə aid deyil.',
    ru: 'Эта доставка больше не назначена вам.',
    tr: 'Bu teslimat artık size ait değil.',
  },
  'deliveries.mobile.no_access': {
    az: 'Bu əməliyyat üçün icazəniz yoxdur.',
    ru: 'У вас нет разрешения на это действие.',
    tr: 'Bu işlem için izniniz yok.',
  },
  'deliveries.mobile.offline_action': {
    az: 'Bağlantı yoxdur. İnterneti yoxlayıb yenidən cəhd edin.',
    ru: 'Нет соединения. Проверьте интернет и повторите.',
    tr: 'Bağlantı yok. İnterneti kontrol edip tekrar deneyin.',
  },
  'deliveries.mobile.no_access_title': {
    az: 'Giriş yoxdur',
    ru: 'Нет доступа',
    tr: 'Erişim yok',
  },
  'deliveries.mobile.no_access_body': {
    az: 'Bu ekranı görmək icazəniz yoxdur.',
    ru: 'У вас нет доступа к этому экрану.',
    tr: 'Bu ekranı görme izniniz yok.',
  },
  'deliveries.mobile.empty_title': {
    az: 'Bu gün çatdırılma yoxdur',
    ru: 'Сегодня доставок нет',
    tr: 'Bugün teslimat yok',
  },
  'deliveries.mobile.empty_hint': {
    az: 'Sizə sifariş təyin edildikdə burada görünəcək.',
    ru: 'Появятся здесь, когда вам назначат заказ.',
    tr: 'Size sipariş atandığında burada görünür.',
  },
  'deliveries.mobile.load_more': { az: 'Daha çox', ru: 'Ещё', tr: 'Daha fazla' },
  'deliveries.mobile.loading': { az: 'Yüklənir…', ru: 'Загрузка…', tr: 'Yükleniyor…' },
  // F5.2b kargocu teslim ekranı ve çevrimdışı kuyruk.
  'deliveries.mobile.deliver': {
    az: 'Təhvil et',
    ru: 'Отметить доставку',
    tr: 'Teslim et',
  },
  'deliveries.mobile.queued_badge': {
    az: 'Göndərilməyi gözləyir',
    ru: 'Ожидает отправки',
    tr: 'Gönderilmeyi bekliyor',
  },
  'deliveries.mobile.pending_count': {
    az: 'Telefonda göndərilməmiş qeyd: {count}. İnternet gələndə avtomatik göndəriləcək.',
    ru: 'Неотправленных записей на телефоне: {count}. Они отправятся автоматически при появлении интернета.',
    tr: 'Telefonda gönderilmemiş kayıt: {count}. İnternet gelince kendiliğinden gönderilecek.',
  },
  'deliveries.mobile.send_now': {
    az: 'İndi göndər',
    ru: 'Отправить сейчас',
    tr: 'Şimdi gönder',
  },
  'deliveries.mobile.link_failed': {
    az: 'Bu əlaqəni açmaq mümkün olmadı.',
    ru: 'Не удалось открыть ссылку.',
    tr: 'Bu bağlantı açılamadı.',
  },
  'deliveries.mobile.rejected_delivered': {
    az: 'Sifariş № {number}: "Təhvil verdim" göndərilmədi',
    ru: 'Заказ № {number}: «Доставлено» не отправлено',
    tr: 'Sipariş No {number}: "Teslim ettim" gönderilemedi',
  },
  'deliveries.mobile.rejected_failed': {
    az: 'Sifariş № {number}: "Təhvil verilə bilmədi" göndərilmədi',
    ru: 'Заказ № {number}: «Не удалось доставить» не отправлено',
    tr: 'Sipariş No {number}: "Teslim edilemedi" gönderilemedi',
  },
  'deliveries.mobile.rejected_expired': {
    az: 'Qeyd 24 saatdan köhnədir və göndərilə bilməz. Topdançı ilə əlaqə saxlayın.',
    ru: 'Запись старше 24 часов и не может быть отправлена. Свяжитесь с поставщиком.',
    tr: 'Kayıt 24 saatten eski, gönderilemez. Toptancıyla iletişime geçin.',
  },
  'deliveries.mobile.rejected_remove': {
    az: 'Sil',
    ru: 'Удалить',
    tr: 'Sil',
  },
  'deliveries.action.title': {
    az: 'Təhvil',
    ru: 'Доставка',
    tr: 'Teslim',
  },
  'deliveries.action.location_title': {
    az: 'Məkan',
    ru: 'Местоположение',
    tr: 'Konum',
  },
  'deliveries.action.location_reading': {
    az: 'Məkan müəyyən edilir…',
    ru: 'Определяем местоположение…',
    tr: 'Konum alınıyor…',
  },
  'deliveries.action.location_ok': {
    az: 'Məkan alındı.',
    ru: 'Местоположение получено.',
    tr: 'Konum alındı.',
  },
  'deliveries.action.location_none': {
    az: 'Məkan alınmadı. Qeyd məkansız göndəriləcək.',
    ru: 'Местоположение не получено. Запись будет отправлена без него.',
    tr: 'Konum alınamadı. Kayıt konumsuz gönderilecek.',
  },
  'deliveries.action.location_denied': {
    az: 'Məkan icazəsi verilməyib. Qeyd məkansız göndəriləcək.',
    ru: 'Нет доступа к местоположению. Запись будет отправлена без него.',
    tr: 'Konum izni yok. Kayıt konumsuz gönderilecek.',
  },
  'deliveries.action.location_retry': {
    az: 'Yenidən yoxla',
    ru: 'Повторить',
    tr: 'Yeniden dene',
  },
  'deliveries.action.photo_label': {
    az: 'Təhvil fotosu',
    ru: 'Фото доставки',
    tr: 'Teslim fotoğrafı',
  },
  'deliveries.action.photo_required': {
    az: 'Məcburi',
    ru: 'Обязательно',
    tr: 'Zorunlu',
  },
  'deliveries.action.photo_optional': {
    az: 'İstəyə bağlı',
    ru: 'Необязательно',
    tr: 'İsteğe bağlı',
  },
  'deliveries.action.photo_required_hint': {
    az: 'Topdançı təhvil fotosu tələb edir. Əvvəlcə foto çəkin.',
    ru: 'Поставщик требует фото доставки. Сначала сделайте фото.',
    tr: 'Toptancı teslim fotoğrafı istiyor. Önce fotoğraf çekin.',
  },
  'deliveries.action.photo_take': {
    az: 'Foto çək',
    ru: 'Сделать фото',
    tr: 'Fotoğraf çek',
  },
  'deliveries.action.photo_retake': {
    az: 'Yenidən çək',
    ru: 'Переснять',
    tr: 'Yeniden çek',
  },
  'deliveries.action.photo_remove': {
    az: 'Sil',
    ru: 'Удалить',
    tr: 'Kaldır',
  },
  'deliveries.action.photo_title': {
    az: 'Təhvil fotosu',
    ru: 'Фото доставки',
    tr: 'Teslim fotoğrafı',
  },
  'deliveries.action.photo_shoot': {
    az: 'Çək',
    ru: 'Снять',
    tr: 'Çek',
  },
  'deliveries.action.photo_failed': {
    az: 'Foto çəkilmədi. Yenidən cəhd edin.',
    ru: 'Не удалось сделать фото. Попробуйте ещё раз.',
    tr: 'Fotoğraf çekilemedi. Yeniden deneyin.',
  },
  'deliveries.action.camera_permission_title': {
    az: 'Kamera icazəsi',
    ru: 'Доступ к камере',
    tr: 'Kamera izni',
  },
  'deliveries.action.camera_permission_body': {
    az: 'Təhvil fotosu çəkmək üçün kameraya icazə verin.',
    ru: 'Разрешите доступ к камере, чтобы сделать фото доставки.',
    tr: 'Teslim fotoğrafı çekmek için kameraya izin verin.',
  },
  'deliveries.action.delivered': {
    az: 'Təhvil verdim',
    ru: 'Доставлено',
    tr: 'Teslim ettim',
  },
  'deliveries.action.failed': {
    az: 'Təhvil verilə bilmədi',
    ru: 'Не удалось доставить',
    tr: 'Teslim edilemedi',
  },
  'deliveries.action.failed_title': {
    az: 'Niyə təhvil verilə bilmədi?',
    ru: 'Почему не удалось доставить?',
    tr: 'Neden teslim edilemedi?',
  },
  'deliveries.action.failed_submit': {
    az: 'Qeyd et',
    ru: 'Сохранить',
    tr: 'Kaydet',
  },
  'deliveries.action.reason.closed': {
    az: 'Bağlıdır',
    ru: 'Закрыто',
    tr: 'Kapalı',
  },
  'deliveries.action.reason.not_reachable': {
    az: 'Əlaqə yoxdur',
    ru: 'Нет связи',
    tr: 'Ulaşılamadı',
  },
  'deliveries.action.reason.refused': {
    az: 'Qəbul etmədi',
    ru: 'Отказ от приёма',
    tr: 'Teslim almadı',
  },
  'deliveries.action.reason.address_wrong': {
    az: 'Ünvan səhvdir',
    ru: 'Неверный адрес',
    tr: 'Adres yanlış',
  },
  'deliveries.action.reason.other': {
    az: 'Digər',
    ru: 'Другое',
    tr: 'Diğer',
  },
  'deliveries.action.note_label': {
    az: 'Qeyd',
    ru: 'Комментарий',
    tr: 'Not',
  },
  'deliveries.action.note_placeholder': {
    az: 'Qeyd (istəyə bağlı)',
    ru: 'Комментарий (необязательно)',
    tr: 'Not (isteğe bağlı)',
  },
  'deliveries.action.note_placeholder_required': {
    az: 'Səbəbi yazın (məcburi)',
    ru: 'Опишите причину (обязательно)',
    tr: 'Nedeni yazın (zorunlu)',
  },
  'deliveries.action.reason_required': {
    az: 'Səbəb seçin.',
    ru: 'Выберите причину.',
    tr: 'Bir neden seçin.',
  },
  'deliveries.action.note_required': {
    az: '"Digər" seçildikdə qeyd məcburidir.',
    ru: 'При выборе «Другое» комментарий обязателен.',
    tr: '"Diğer" seçildiğinde not zorunlu.',
  },
  'deliveries.action.note_too_long': {
    az: 'Qeyd ən çox {max} simvol ola bilər.',
    ru: 'Комментарий — не более {max} символов.',
    tr: 'Not en çok {max} karakter olabilir.',
  },
  'deliveries.action.sent_delivered': {
    az: 'Təhvil qeyd edildi. Pərakəndəçinin təsdiqi gözlənilir.',
    ru: 'Доставка отмечена. Ожидается подтверждение покупателя.',
    tr: 'Teslim kaydedildi. Perakendecinin onayı bekleniyor.',
  },
  'deliveries.action.sent_failed': {
    az: '"Təhvil verilə bilmədi" qeyd edildi. Topdançıya bildiriş göndərildi.',
    ru: '«Не удалось доставить» сохранено. Поставщик уведомлён.',
    tr: '"Teslim edilemedi" kaydedildi. Toptancıya bildirim gitti.',
  },
  'deliveries.action.queued_title': {
    az: 'Telefonda saxlanıldı',
    ru: 'Сохранено на телефоне',
    tr: 'Telefonda saklandı',
  },
  'deliveries.action.queued_body': {
    az: 'İnternet yoxdur. Qeyd internet gələndə avtomatik və bir dəfə göndəriləcək. Tətbiqdən çıxmayın.',
    ru: 'Нет интернета. Запись отправится автоматически и один раз, когда появится связь. Не выходите из приложения.',
    tr: 'İnternet yok. Kayıt bağlantı gelince kendiliğinden ve bir kez gönderilecek. Uygulamadan çıkış yapmayın.',
  },
  'deliveries.action.rejected_title': {
    az: 'Göndərilmədi',
    ru: 'Не отправлено',
    tr: 'Gönderilemedi',
  },
  'deliveries.action.back_to_list': {
    az: 'Siyahıya qayıt',
    ru: 'К списку',
    tr: 'Listeye dön',
  },
  'deliveries.action.unavailable_title': {
    az: 'Bu çatdırılma artıq yolda deyil',
    ru: 'Эта доставка больше не в пути',
    tr: 'Bu teslimat artık yolda değil',
  },
  'deliveries.action.unavailable_body': {
    az: 'Siyahını yeniləyin.',
    ru: 'Обновите список.',
    tr: 'Listeyi yenileyin.',
  },
  'deliveries.logout.title': {
    az: 'Göndərilməmiş qeydlər var',
    ru: 'Есть неотправленные записи',
    tr: 'Gönderilmemiş kayıtlar var',
  },
  'deliveries.logout.body': {
    az: 'Telefonda göndərilməmiş {count} qeyd var. Çıxsanız, silinəcək.',
    ru: 'На телефоне {count} неотправленных записей. При выходе они будут удалены.',
    tr: 'Telefonda gönderilmemiş {count} kayıt var. Çıkış yaparsanız silinecek.',
  },
  'deliveries.logout.confirm': {
    az: 'Yenə də çıx',
    ru: 'Всё равно выйти',
    tr: 'Yine de çık',
  },
  'orders.history.title': {
    az: 'Tarixçə',
    ru: 'История',
    tr: 'Geçmiş',
  },
  'orders.history.actor.buyer': {
    az: 'Pərakəndəçi',
    ru: 'Покупатель',
    tr: 'Perakendeci',
  },
  'orders.history.actor.seller': {
    az: 'Topdançı',
    ru: 'Поставщик',
    tr: 'Toptancı',
  },
  'orders.history.actor.system': {
    az: 'Sistem',
    ru: 'Система',
    tr: 'Sistem',
  },
  'orders.rejected.title': {
    az: 'Sifariş rədd edilib',
    ru: 'Заказ отклонён',
    tr: 'Sipariş reddedildi',
  },
  'orders.changed.title': {
    az: 'Topdançı {count} məhsulu dəyişib',
    ru: 'Поставщик изменил позиций: {count}',
    tr: 'Toptancı {count} ürünü değiştirdi',
  },
  'orders.changed.body': {
    az: 'Məbləğ təsdiqlənən miqdarla yenidən hesablanıb.',
    ru: 'Сумма пересчитана по подтверждённому количеству.',
    tr: 'Tutar onaylanan miktarla yeniden hesaplandı.',
  },
  'orders.reject.title': {
    az: 'Sifarişi rədd et',
    ru: 'Отклонить заказ',
    tr: 'Siparişi reddet',
  },
  'orders.reject.body': {
    az: 'Səbəbi pərakəndəçi görəcək.',
    ru: 'Причину увидит покупатель.',
    tr: 'Nedeni perakendeci görecek.',
  },
  'orders.reject.reason': {
    az: 'Rədd səbəbi',
    ru: 'Причина отклонения',
    tr: 'Ret nedeni',
  },
  'orders.reject.cancel': {
    az: 'İmtina',
    ru: 'Отмена',
    tr: 'Vazgeç',
  },
  'orders.reject.confirm': {
    az: 'Rədd et',
    ru: 'Отклонить',
    tr: 'Reddet',
  },
  // F4.5 sipariş iptali. Taslak çeviri (AI); kullanıcı onayı bekliyor.
  'orders.actions.cancel': {
    az: 'Ləğv et',
    ru: 'Отменить',
    tr: 'İptal et',
  },
  // F4.7 sipariş belgesi (US-044).
  // F4.8 tekrar sipariş (US-045 AC1). Mobil ICU çoğulu çözmez: yalnız `{count}`.
  'orders.reorder.button': {
    az: 'Yenidən sifariş et',
    ru: 'Повторить заказ',
    tr: 'Tekrar sipariş ver',
  },
  'orders.reorder.busy': {
    az: 'Səbətə əlavə olunur…',
    ru: 'Добавляем в корзину…',
    tr: 'Sepete ekleniyor…',
  },
  'orders.reorder.title': {
    az: 'Yenidən sifariş',
    ru: 'Повторный заказ',
    tr: 'Tekrar sipariş',
  },
  'orders.reorder.added': {
    az: 'Səbətə əlavə olunan məhsul: {count}. Qiymətlər bugünkü qiymətlərdir.',
    ru: 'Добавлено в корзину товаров: {count}. Цены — сегодняшние.',
    tr: 'Sepete eklenen ürün: {count}. Fiyatlar bugünkü fiyatlardır.',
  },
  'orders.reorder.none_added': {
    az: 'Heç bir məhsul səbətə əlavə olunmadı.',
    ru: 'Ни один товар не добавлен в корзину.',
    tr: 'Sepete hiçbir ürün eklenmedi.',
  },
  'orders.reorder.rounded': {
    az: 'Miqdarı bugünkü sifariş qaydasına uyğunlaşdırılan məhsul: {count}.',
    ru: 'Товаров с количеством, приведённым к текущим правилам заказа: {count}.',
    tr: 'Miktarı bugünkü sipariş kuralına uyarlanan ürün: {count}.',
  },
  'orders.reorder.skipped_title': {
    az: 'Əlavə olunmayanlar',
    ru: 'Не добавлены',
    tr: 'Eklenemeyenler',
  },
  'orders.reorder.reason.not_available': {
    az: 'Artıq satışda deyil',
    ru: 'Больше не продаётся',
    tr: 'Artık satışta değil',
  },
  'orders.reorder.reason.out_of_stock': {
    az: 'Stokda yoxdur',
    ru: 'Нет в наличии',
    tr: 'Stokta yok',
  },
  'orders.reorder.reason.no_price': {
    az: 'Qiyməti yoxdur',
    ru: 'Нет цены',
    tr: 'Fiyatı yok',
  },
  'orders.reorder.reason.cart_limit': {
    az: 'Səbət doludur',
    ru: 'Корзина заполнена',
    tr: 'Sepet dolu',
  },
  'orders.reorder.go_to_cart': {
    az: 'Səbətə keç',
    ru: 'Перейти в корзину',
    tr: 'Sepete git',
  },
  'orders.reorder.close': {
    az: 'Bağla',
    ru: 'Закрыть',
    tr: 'Kapat',
  },
  'orders.document.button': {
    az: 'Sənəd (PDF)',
    ru: 'Документ (PDF)',
    tr: 'Belge (PDF)',
  },
  'orders.document.preparing': {
    az: 'Sənəd hazırlanır…',
    ru: 'Документ готовится…',
    tr: 'Belge hazırlanıyor…',
  },
  'orders.document.error.not_available': {
    az: 'Sənəd yalnız təsdiqlənmiş sifariş üçün hazırlanır.',
    ru: 'Документ формируется только для подтверждённого заказа.',
    tr: 'Belge yalnız onaylanmış sipariş için hazırlanır.',
  },
  'orders.document.error.no_access': {
    az: 'Sənədi yükləmək üçün icazəniz yoxdur.',
    ru: 'У вас нет права скачивать документ.',
    tr: 'Belgeyi indirme izniniz yok.',
  },
  'orders.document.error.not_found': {
    az: 'Sifariş tapılmadı.',
    ru: 'Заказ не найден.',
    tr: 'Sipariş bulunamadı.',
  },
  'orders.document.error.failed': {
    az: 'Sənəd hazırlanmadı. Bir az sonra yenidən cəhd edin.',
    ru: 'Не удалось сформировать документ. Повторите попытку чуть позже.',
    tr: 'Belge hazırlanamadı. Biraz sonra yeniden deneyin.',
  },
  'orders.cancel.title': {
    az: 'Sifarişi ləğv et',
    ru: 'Отменить заказ',
    tr: 'Siparişi iptal et',
  },
  'orders.cancel.body_buyer': {
    az: 'Topdançı sifarişi hələ təsdiqləməyib. Səbəbi topdançı görəcək.',
    ru: 'Поставщик ещё не подтвердил заказ. Причину увидит поставщик.',
    tr: 'Toptancı siparişi henüz onaylamadı. Nedeni toptancı görecek.',
  },
  'orders.cancel.body_seller': {
    az: 'Bu sifariş üçün ayrılmış stok geri qaytarılır. Səbəbi pərakəndəçi görəcək.',
    ru: 'Зарезервированный под заказ остаток вернётся. Причину увидит покупатель.',
    tr: 'Bu sipariş için ayrılan stok geri bırakılır. Nedeni perakendeci görecek.',
  },
  'orders.cancel.reason': {
    az: 'Ləğv səbəbi',
    ru: 'Причина отмены',
    tr: 'İptal nedeni',
  },
  'orders.cancel.close': {
    az: 'İmtina',
    ru: 'Назад',
    tr: 'Vazgeç',
  },
  'orders.cancel.confirm': {
    az: 'Sifarişi ləğv et',
    ru: 'Отменить заказ',
    tr: 'Siparişi iptal et',
  },
  'orders.approve_confirm.title': {
    az: 'Sifarişi təsdiqləyirsiniz?',
    ru: 'Подтвердить заказ?',
    tr: 'Sipariş onaylansın mı?',
  },
  'orders.approve_confirm.body': {
    az: 'Bütün məhsullar istənən miqdarda təsdiqlənəcək, stok ayrılacaq və pərakəndəçiyə bildiriş gedəcək. Bu addım geri alınmır.',
    ru: 'Все позиции будут подтверждены в заказанном количестве, товар будет зарезервирован, покупатель получит уведомление. Это действие нельзя отменить.',
    tr: 'Tüm ürünler istenen miktarda onaylanacak, stok ayrılacak ve perakendeciye bildirim gidecek. Bu adım geri alınamaz.',
  },
  'orders.approve_confirm.cancel': { az: 'İmtina', ru: 'Отмена', tr: 'Vazgeç' },
  'orders.approve_confirm.confirm': {
    az: 'Bəli, təsdiqlə',
    ru: 'Да, подтвердить',
    tr: 'Evet, onayla',
  },
  // F5.1b: toptancı teslimat ekranları, kargocu atama (çeviri onayı bekliyor).
  'orders.delivery.courier_title': { az: 'Kuryer', ru: 'Курьер', tr: 'Kargocu' },
  'orders.delivery.courier_none': {
    az: 'Kuryer təyin edilməyib',
    ru: 'Курьер не назначен',
    tr: 'Kargocu atanmadı',
  },
  'orders.delivery.assigned_at': { az: 'Təyin edilib', ru: 'Назначено', tr: 'Atanma' },
  'orders.delivery.departed_at': { az: 'Yola düşüb', ru: 'Выехал', tr: 'Yola çıkış' },
  'orders.delivery.assign': { az: 'Kuryer təyin et', ru: 'Назначить курьера', tr: 'Kargocu ata' },
  'orders.delivery.change': {
    az: 'Kuryeri dəyiş',
    ru: 'Сменить курьера',
    tr: 'Kargocuyu değiştir',
  },
  'deliveries.status.assigned': { az: 'Təyin edilib', ru: 'Назначена', tr: 'Atandı' },
  'deliveries.status.in_transit': { az: 'Yoldadır', ru: 'В пути', tr: 'Yolda' },
  'deliveries.status.delivered_pending': {
    az: 'Təsdiq gözləyir',
    ru: 'Ожидает подтверждения',
    tr: 'Onay bekliyor',
  },
  'deliveries.status.confirmed': { az: 'Təsdiqlənib', ru: 'Подтверждена', tr: 'Onaylandı' },
  'deliveries.status.disputed': { az: 'Mübahisəlidir', ru: 'Спорная', tr: 'İtirazlı' },
  'deliveries.status.resolved': { az: 'Həll edilib', ru: 'Урегулирована', tr: 'Çözüldü' },
  'deliveries.status.cancelled': { az: 'Ləğv edilib', ru: 'Отменена', tr: 'İptal edildi' },
  'deliveries.page.eyebrow': { az: 'Topdançı', ru: 'Поставщик', tr: 'Toptancı' },
  'deliveries.page.title': { az: 'Çatdırılmalar', ru: 'Доставки', tr: 'Teslimatlar' },
  'deliveries.page.description': {
    az: 'Sifarişlərin kuryerlərə təyinatı və çatdırılma vəziyyəti.',
    ru: 'Назначение заказов курьерам и статус доставки.',
    tr: 'Siparişlerin kargocu atamaları ve teslimat durumu.',
  },
  'deliveries.page.no_access': {
    az: 'Bu səhifəyə baxmaq icazəniz yoxdur.',
    ru: 'У вас нет доступа к этой странице.',
    tr: 'Bu sayfayı görme izniniz yok.',
  },
  'deliveries.filter.status': { az: 'Vəziyyət', ru: 'Статус', tr: 'Durum' },
  'deliveries.filter.courier': { az: 'Kuryer', ru: 'Курьер', tr: 'Kargocu' },
  'deliveries.filter.all': { az: 'Hamısı', ru: 'Все', tr: 'Hepsi' },
  'deliveries.empty.title': {
    az: 'Hələ çatdırılma yoxdur',
    ru: 'Доставок пока нет',
    tr: 'Henüz teslimat yok',
  },
  'deliveries.empty.filtered': {
    az: 'Bu süzgərə uyğun çatdırılma yoxdur',
    ru: 'Нет доставок по этому фильтру',
    tr: 'Bu süzgece uyan teslimat yok',
  },
  'deliveries.empty.hint': {
    az: 'Sifarişə kuryer təyin etdikdə burada görünəcək.',
    ru: 'Появятся здесь после назначения курьера на заказ.',
    tr: 'Siparişe kargocu atadığınızda burada görünür.',
  },
  'deliveries.courier_none': { az: 'Kuryer yoxdur', ru: 'Нет курьера', tr: 'Kargocu yok' },
  'deliveries.load_more': { az: 'Daha çox', ru: 'Ещё', tr: 'Daha fazla' },
  'deliveries.loading': { az: 'Yüklənir…', ru: 'Загрузка…', tr: 'Yükleniyor…' },
  'deliveries.busy': { az: 'Gözləyin…', ru: 'Подождите…', tr: 'Bekleyin…' },
  'deliveries.assign.title_assign': {
    az: 'Kuryer təyin et',
    ru: 'Назначить курьера',
    tr: 'Kargocu ata',
  },
  'deliveries.assign.title_change': {
    az: 'Kuryeri dəyiş',
    ru: 'Сменить курьера',
    tr: 'Kargocuyu değiştir',
  },
  'deliveries.assign.body': {
    az: 'Sifarişi çatdıracaq komanda üzvünü seçin.',
    ru: 'Выберите сотрудника команды, который доставит заказ.',
    tr: 'Siparişi teslim edecek ekip üyesini seçin.',
  },
  'deliveries.assign.courier': { az: 'Kuryer', ru: 'Курьер', tr: 'Kargocu' },
  'deliveries.assign.choose': { az: 'Seçin', ru: 'Выберите', tr: 'Seçin' },
  'deliveries.assign.none': {
    az: 'Komandada kuryer yoxdur',
    ru: 'В команде нет курьеров',
    tr: 'Ekipte kargocu yok',
  },
  'deliveries.assign.none_link': {
    az: 'Komanda səhifəsinə keç',
    ru: 'Перейти к команде',
    tr: 'Ekip sayfasına git',
  },
  'deliveries.assign.load_failed': {
    az: 'Kuryer siyahısı yüklənmədi.',
    ru: 'Не удалось загрузить список курьеров.',
    tr: 'Kargocu listesi yüklenemedi.',
  },
  'deliveries.assign.state_changed': {
    az: 'Sifarişin vəziyyəti dəyişib. Səhifəni yeniləyin.',
    ru: 'Статус заказа изменился. Обновите страницу.',
    tr: 'Sipariş durumu değişti, sayfayı yenileyin.',
  },
  'deliveries.assign.reload': { az: 'Yenilə', ru: 'Обновить', tr: 'Yenile' },
  'deliveries.assign.close': { az: 'Bağla', ru: 'Закрыть', tr: 'Kapat' },
  'deliveries.assign.submit_assign': { az: 'Təyin et', ru: 'Назначить', tr: 'Ata' },
  'deliveries.assign.submit_change': { az: 'Dəyiş', ru: 'Сменить', tr: 'Değiştir' },
  // F4.6c: mobil son kullanma tarihi alanı (tarih seçici yok; biçim ipucu).
  'orders.mobile.date_placeholder': {
    az: 'İİİİ-AA-GG',
    ru: 'ГГГГ-ММ-ДД',
    tr: 'YYYY-AA-GG',
  },
  // F5.5: dış kargo (firma + takip no) ve toptancının "Teslim edildi"si (çeviri onayı bekliyor).
  'deliveries.assign.method': { az: 'Göndərmə üsulu', ru: 'Способ отправки', tr: 'Gönderim yolu' },
  'deliveries.assign.method_own': { az: 'Öz kuryerim', ru: 'Свой курьер', tr: 'Kendi kargocum' },
  'deliveries.assign.method_carrier': {
    az: 'Kargo şirkəti',
    ru: 'Транспортная компания',
    tr: 'Kargo firması',
  },
  'deliveries.assign.carrier_name': {
    az: 'Şirkətin adı',
    ru: 'Название компании',
    tr: 'Firma adı',
  },
  'deliveries.assign.tracking_no': { az: 'İzləmə nömrəsi', ru: 'Трек-номер', tr: 'Takip numarası' },
  'deliveries.assign.carrier_hint': {
    az: 'Göndərdikdə sifariş dərhal "yolda" olur və stok azalır.',
    ru: 'После отправки заказ сразу будет «в пути», остаток уменьшится.',
    tr: 'Gönderince sipariş hemen "yolda" olur ve stok düşer.',
  },
  'deliveries.assign.submit_carrier': {
    az: 'Kargoya ver',
    ru: 'Передать в доставку',
    tr: 'Kargoya ver',
  },
  'deliveries.provider.manual_carrier': { az: 'Kargo', ru: 'Доставка', tr: 'Kargo' },
  'orders.delivery.carrier_title': {
    az: 'Kargo şirkəti',
    ru: 'Транспортная компания',
    tr: 'Kargo firması',
  },
  'orders.delivery.tracking_no': { az: 'İzləmə nömrəsi:', ru: 'Трек-номер:', tr: 'Takip no:' },
  'orders.carrier_delivered.action': {
    az: 'Təhvil verildi',
    ru: 'Доставлено',
    tr: 'Teslim edildi',
  },
  'orders.carrier_delivered.title': {
    az: 'Kargo təhvil verildi?',
    ru: 'Груз доставлен?',
    tr: 'Kargo teslim edildi mi?',
  },
  'orders.carrier_delivered.body': {
    az: 'Pərakəndə satıcının təsdiq müddəti indidən başlayır. Bu addım geri qaytarılmır.',
    ru: 'Срок подтверждения для розничного покупателя начнётся сейчас. Это действие нельзя отменить.',
    tr: 'Perakendecinin onay süresi şimdi başlar. Bu adım geri alınmaz.',
  },
  'orders.carrier_delivered.confirm': {
    az: 'Bəli, təhvil verildi',
    ru: 'Да, доставлено',
    tr: 'Evet, teslim edildi',
  },
  'orders.carrier_delivered.cancel': { az: 'İmtina', ru: 'Отмена', tr: 'Vazgeç' },
  'orders.confirm.title': {
    az: 'Çatdırılma təsdiqi',
    ru: 'Подтверждение доставки',
    tr: 'Teslimat onayı',
  },
  'orders.confirm.time_left': {
    az: 'Qalan vaxt: {hours} saat {minutes} dəq',
    ru: 'Осталось: {hours} ч {minutes} мин',
    tr: 'Kalan süre: {hours} sa {minutes} dk',
  },
  'orders.confirm.expired': {
    az: 'Təsdiq müddəti bitib. Çatdırılma avtomatik təsdiqlənir.',
    ru: 'Срок подтверждения истёк. Доставка подтверждается автоматически.',
    tr: 'Onay süresi doldu. Teslimat otomatik onaylanıyor.',
  },
  'orders.confirm.auto_note': {
    az: 'Bu müddət ərzində cavab verməsəniz çatdırılma təsdiqlənmiş sayılır.',
    ru: 'Если вы не ответите в этот срок, доставка считается подтверждённой.',
    tr: 'Bu süre içinde yanıt vermezseniz teslimat onaylanmış sayılır.',
  },
  'orders.confirm.conflict': {
    az: 'Sifarişin vəziyyəti dəyişib (müddət bitib və ya sifariş artıq təsdiqlənib). Səhifə yenilənir.',
    ru: 'Статус заказа изменился (срок истёк или заказ уже подтверждён). Страница обновляется.',
    tr: 'Siparişin durumu değişti (süre doldu ya da sipariş zaten onaylandı). Sayfa yenileniyor.',
  },
  'orders.confirm.action': {
    az: 'Qəbul etdim',
    ru: 'Принял',
    tr: 'Teslim aldım',
  },
  'orders.confirm.dialog_title': {
    az: 'Çatdırılma qəbul edilsin?',
    ru: 'Подтвердить получение?',
    tr: 'Teslimat onaylansın mı?',
  },
  'orders.confirm.dialog_body': {
    az: 'Təsdiqdən sonra sifariş "çatdırılıb" olur və məbləğ cari hesaba borc kimi yazılır. Bu addım geri qaytarılmır.',
    ru: 'После подтверждения заказ станет «доставлен», а сумма будет записана в долг по текущему счёту. Это действие нельзя отменить.',
    tr: 'Onaydan sonra sipariş "teslim edildi" olur ve tutar cariye borç olarak yazılır. Bu adım geri alınmaz.',
  },
  'orders.confirm.confirm': {
    az: 'Bəli, qəbul etdim',
    ru: 'Да, принял',
    tr: 'Evet, teslim aldım',
  },
  'orders.confirm.cancel': {
    az: 'İmtina',
    ru: 'Отмена',
    tr: 'Vazgeç',
  },
  'orders.confirm.auto_confirmed': {
    az: 'Avtomatik təsdiqlənib',
    ru: 'Подтверждён автоматически',
    tr: 'Otomatik onaylandı',
  },
  'orders.confirm.offline': {
    az: 'Bağlantı yoxdur. Təsdiq və etiraz üçün internetə qoşulun.',
    ru: 'Нет соединения. Для подтверждения и претензии подключитесь к интернету.',
    tr: 'Bağlantı yok. Onay ve itiraz için internete bağlanın.',
  },
  'orders.dispute.action': {
    az: 'Etiraz et',
    ru: 'Оспорить',
    tr: 'İtiraz et',
  },
  'orders.dispute.title': {
    az: 'Çatdırılmaya etiraz',
    ru: 'Претензия по доставке',
    tr: 'Teslimata itiraz',
  },
  'orders.dispute.body': {
    az: 'Problemi seçin və qısa izah yazın. Topdançı etirazı görəcək.',
    ru: 'Выберите проблему и кратко опишите её. Поставщик увидит претензию.',
    tr: 'Sorunu seçin ve kısaca anlatın. Toptancı itirazı görecek.',
  },
  'orders.dispute.type_label': {
    az: 'Problem',
    ru: 'Проблема',
    tr: 'Sorun',
  },
  'orders.dispute.type.missing': {
    az: 'Əskik məhsul',
    ru: 'Недостача',
    tr: 'Eksik ürün',
  },
  'orders.dispute.type.damaged': {
    az: 'Zədəli məhsul',
    ru: 'Повреждённый товар',
    tr: 'Hasarlı ürün',
  },
  'orders.dispute.type.not_received': {
    az: 'Çatdırılma almadım',
    ru: 'Доставку не получил',
    tr: 'Teslimatı almadım',
  },
  'orders.dispute.description_label': {
    az: 'İzah',
    ru: 'Описание',
    tr: 'Açıklama',
  },
  'orders.dispute.photo_label': {
    az: 'Şəkil (istəyə bağlı)',
    ru: 'Фото (необязательно)',
    tr: 'Fotoğraf (isteğe bağlı)',
  },
  'orders.dispute.photo_add': {
    az: 'Şəkil əlavə et',
    ru: 'Добавить фото',
    tr: 'Fotoğraf ekle',
  },
  'orders.dispute.photo_take': {
    az: 'Şəkil çək',
    ru: 'Сделать фото',
    tr: 'Fotoğraf çek',
  },
  'orders.dispute.photo_replace': {
    az: 'Şəkli dəyiş',
    ru: 'Заменить фото',
    tr: 'Fotoğrafı değiştir',
  },
  'orders.dispute.photo_remove': {
    az: 'Sil',
    ru: 'Удалить',
    tr: 'Kaldır',
  },
  'orders.dispute.photo_hint': {
    az: 'JPG, PNG və ya WebP.',
    ru: 'JPG, PNG или WebP.',
    tr: 'JPG, PNG veya WebP.',
  },
  'orders.dispute.photo_invalid': {
    az: 'Yalnız JPG, PNG və ya WebP şəkli yüklənə bilər.',
    ru: 'Можно загрузить только JPG, PNG или WebP.',
    tr: 'Yalnızca JPG, PNG veya WebP yüklenebilir.',
  },
  'orders.dispute.error.type_required': {
    az: 'Problemi seçin.',
    ru: 'Выберите проблему.',
    tr: 'Sorunu seçin.',
  },
  'orders.dispute.error.description_required': {
    az: 'İzah yazın.',
    ru: 'Опишите проблему.',
    tr: 'Açıklama yazın.',
  },
  'orders.dispute.error.description_too_long': {
    az: 'İzah ən çox 1000 simvol ola bilər.',
    ru: 'Описание не длиннее 1000 символов.',
    tr: 'Açıklama en fazla 1000 karakter olabilir.',
  },
  'orders.dispute.cancel': {
    az: 'İmtina',
    ru: 'Отмена',
    tr: 'Vazgeç',
  },
  'orders.dispute.submit': {
    az: 'Etirazı göndər',
    ru: 'Отправить претензию',
    tr: 'İtirazı gönder',
  },
  'orders.dispute_card.title': {
    az: 'Etiraz',
    ru: 'Претензия',
    tr: 'İtiraz',
  },
  'orders.dispute_card.status.open': {
    az: 'Açıq',
    ru: 'Открыта',
    tr: 'Açık',
  },
  'orders.dispute_card.status.accepted': {
    az: 'Qəbul edilib',
    ru: 'Принята',
    tr: 'Kabul edildi',
  },
  'orders.dispute_card.status.rejected': {
    az: 'Rədd edilib',
    ru: 'Отклонена',
    tr: 'Reddedildi',
  },
  'orders.dispute_card.opened_at': {
    az: 'Açılıb:',
    ru: 'Открыта:',
    tr: 'Açıldı:',
  },
  'orders.dispute_card.photo_alt': {
    az: 'Etiraz şəkli',
    ru: 'Фото к претензии',
    tr: 'İtiraz fotoğrafı',
  },
  'orders.proof.title': {
    az: 'Çatdırılma sübutu',
    ru: 'Подтверждение доставки',
    tr: 'Teslim kanıtı',
  },
  'orders.proof.photo_alt': {
    az: 'Çatdırılma şəkli',
    ru: 'Фото доставки',
    tr: 'Teslimat fotoğrafı',
  },
  'orders.proof.no_photo': {
    az: 'Şəkil əlavə edilməyib.',
    ru: 'Фото не приложено.',
    tr: 'Fotoğraf eklenmemiş.',
  },
  'orders.proof.delivered_at': {
    az: 'Çatdırılma vaxtı',
    ru: 'Время доставки',
    tr: 'Teslim zamanı',
  },
  'orders.proof.distance': {
    az: 'Filialdan məsafə',
    ru: 'Расстояние до филиала',
    tr: 'Şubeye uzaklık',
  },
  'orders.proof.meters': {
    az: '{meters} m',
    ru: '{meters} м',
    tr: '{meters} m',
  },
  'orders.proof.location_mismatch': {
    az: 'Məkan uyğun gəlmir',
    ru: 'Местоположение не совпадает',
    tr: 'Konum uyuşmuyor',
  },
  'orders.line.delivered': {
    az: 'Təhvil verilən: {qty}',
    ru: 'Доставлено: {qty}',
    tr: 'Teslim edilen: {qty}',
  },
  'orders.resolve.action': {
    az: 'Etirazı həll et',
    ru: 'Рассмотреть претензию',
    tr: 'İtirazı çöz',
  },
  'orders.resolve.title': {
    az: 'Etirazı həll et',
    ru: 'Рассмотрение претензии',
    tr: 'İtirazı çöz',
  },
  'orders.resolve.body': {
    az: 'Qərarı seçin və alıcıya qeyd yazın. Qeyd hər iki qərarda məcburidir.',
    ru: 'Выберите решение и напишите комментарий покупателю. Комментарий обязателен при любом решении.',
    tr: 'Kararı seçin ve alıcıya not yazın. Not iki kararda da zorunludur.',
  },
  'orders.resolve.decision_label': {
    az: 'Qərar',
    ru: 'Решение',
    tr: 'Karar',
  },
  'orders.resolve.decision.accept': {
    az: 'Qəbul et',
    ru: 'Принять',
    tr: 'Kabul et',
  },
  'orders.resolve.decision.reject': {
    az: 'Rədd et',
    ru: 'Отклонить',
    tr: 'Reddet',
  },
  'orders.resolve.decision_hint.accept': {
    az: 'Təhvil verilən miqdarı azaldın; borc yeni məbləğlə yazılır.',
    ru: 'Уменьшите доставленное количество; долг запишется по новой сумме.',
    tr: 'Teslim edilen miktarı azaltın; borç yeni tutarla yazılır.',
  },
  'orders.resolve.decision_hint.reject': {
    az: 'Sifariş dəyişmir; borc tam məbləğlə yazılır.',
    ru: 'Заказ не меняется; долг запишется на полную сумму.',
    tr: 'Sipariş değişmez; borç tam tutarla yazılır.',
  },
  'orders.resolve.lines_label': {
    az: 'Təhvil verilən miqdar',
    ru: 'Доставленное количество',
    tr: 'Teslim edilen miktar',
  },
  'orders.resolve.approved_qty': {
    az: 'Təsdiqlənən: {qty} {unit}',
    ru: 'Подтверждено: {qty} {unit}',
    tr: 'Onaylanan: {qty} {unit}',
  },
  'orders.resolve.delivered_label': {
    az: 'Təhvil verilən miqdar',
    ru: 'Доставленное количество',
    tr: 'Teslim edilen miktar',
  },
  'orders.resolve.new_total': {
    az: 'Yeni məbləğ',
    ru: 'Новая сумма',
    tr: 'Yeni tutar',
  },
  'orders.resolve.old_total': {
    az: 'Əvvəlki məbləğ',
    ru: 'Прежняя сумма',
    tr: 'Önceki tutar',
  },
  'orders.resolve.note_label': {
    az: 'Alıcıya qeyd',
    ru: 'Комментарий покупателю',
    tr: 'Alıcıya not',
  },
  'orders.resolve.note_title': {
    az: 'Satıcının cavabı',
    ru: 'Ответ продавца',
    tr: 'Satıcının yanıtı',
  },
  'orders.resolve.resolved_at': {
    az: 'Həll edilib:',
    ru: 'Рассмотрена:',
    tr: 'Çözüldü:',
  },
  'orders.resolve.next': {
    az: 'Davam et',
    ru: 'Далее',
    tr: 'Devam et',
  },
  'orders.resolve.back': {
    az: 'Geri',
    ru: 'Назад',
    tr: 'Geri',
  },
  'orders.resolve.cancel': {
    az: 'İmtina',
    ru: 'Отмена',
    tr: 'Vazgeç',
  },
  'orders.resolve.review_title': {
    az: 'Qərarı təsdiqləyin',
    ru: 'Подтвердите решение',
    tr: 'Kararı onaylayın',
  },
  'orders.resolve.review_body': {
    az: 'Göstərilən məbləğ alıcının cari hesabına borc kimi yazılacaq. Bu addım geri qaytarılmır.',
    ru: 'Указанная сумма будет записана в долг покупателя. Это действие нельзя отменить.',
    tr: 'Gösterilen tutar alıcının carisine borç olarak yazılacak. Bu adım geri alınamaz.',
  },
  'orders.resolve.debt': {
    az: 'Cariyə yazılacaq borc',
    ru: 'Долг к записи',
    tr: 'Cariye yazılacak borç',
  },
  'orders.resolve.submit': {
    az: 'Təsdiqlə və göndər',
    ru: 'Подтвердить и отправить',
    tr: 'Onayla ve gönder',
  },
  'orders.resolve.conflict': {
    az: 'Etiraz artıq həll edilib və ya vəziyyət dəyişib. Səhifə yeniləndi.',
    ru: 'Претензия уже рассмотрена или статус изменился. Страница обновлена.',
    tr: 'İtiraz zaten çözülmüş ya da durum değişmiş. Sayfa yenilendi.',
  },
  'orders.resolve.error.decision_required': {
    az: 'Qərarı seçin.',
    ru: 'Выберите решение.',
    tr: 'Kararı seçin.',
  },
  'orders.resolve.error.note_required': {
    az: 'Qeyd yazın.',
    ru: 'Напишите комментарий.',
    tr: 'Not yazın.',
  },
  'orders.resolve.error.note_too_long': {
    az: 'Qeyd çox uzundur (ən çox 1000 simvol).',
    ru: 'Комментарий слишком длинный (не более 1000 символов).',
    tr: 'Not çok uzun (en çok 1000 karakter).',
  },
  'orders.resolve.error.no_reduction': {
    az: 'Ən azı bir sətrin miqdarını azaldın və ya rədd edin.',
    ru: 'Уменьшите количество хотя бы в одной строке или отклоните претензию.',
    tr: 'En az bir satırın miktarını azaltın ya da reddedin.',
  },
  'orders.resolve.error.line_invalid': {
    az: 'Düzgün miqdar yazın.',
    ru: 'Введите корректное количество.',
    tr: 'Geçerli bir miktar yazın.',
  },
  'orders.resolve.error.line_exceeds': {
    az: 'Təsdiqlənən miqdardan çox ola bilməz.',
    ru: 'Не может превышать подтверждённое количество.',
    tr: 'Onaylanan miktardan fazla olamaz.',
  },
  // F5.6b: web cari ekranları (toptancı "Cari hesab", perakendeci "Borcum").
  'shell.menu.my_debt': { az: 'Borcum', ru: 'Мой долг', tr: 'Borcum' },
  'customers.row.ledger': { az: 'Cari hesab', ru: 'Взаиморасчёты', tr: 'Cari hesap' },
  'ledger.page.eyebrow': { az: 'Cari hesab', ru: 'Взаиморасчёты', tr: 'Cari hesap' },
  'ledger.page.title_seller': {
    az: 'Müştərilərin carisi',
    ru: 'Расчёты с клиентами',
    tr: 'Müşteri carisi',
  },
  'ledger.page.title_buyer': { az: 'Borcum', ru: 'Мой долг', tr: 'Borcum' },
  'ledger.page.description_seller': {
    az: 'Hər müştərinin qalığı, vaxtı keçmiş və 7 gün ərzində ödənməli məbləğ.',
    ru: 'Остаток каждого клиента, просроченная сумма и сумма к оплате в ближайшие 7 дней.',
    tr: 'Her müşterinin bakiyesi, vadesi geçmiş ve 7 gün içinde vadesi gelecek tutarı.',
  },
  'ledger.page.description_buyer': {
    az: 'Hər topdançı üzrə borcunuz və yaxınlaşan ödəniş tarixləri.',
    ru: 'Ваш долг по каждому оптовику и ближайшие сроки оплаты.',
    tr: 'Her toptancıya borcunuz ve yaklaşan vadeler.',
  },
  'ledger.page.no_access': {
    az: 'Cari hesaba baxmaq üçün icazəniz yoxdur.',
    ru: 'У вас нет доступа к взаиморасчётам.',
    tr: 'Cari hesabı görme yetkiniz yok.',
  },
  'ledger.balance_label.receivable': { az: 'Alacağımız', ru: 'Нам должны', tr: 'Alacağımız' },
  'ledger.balance_label.advance_received': {
    az: 'Müştərinin avansı',
    ru: 'Аванс клиента',
    tr: 'Müşterinin avansı',
  },
  'ledger.balance_label.debt': { az: 'Borcum', ru: 'Мой долг', tr: 'Borcum' },
  'ledger.balance_label.advance_paid': { az: 'Avansım', ru: 'Мой аванс', tr: 'Avansım' },
  'ledger.balance_label.settled': { az: 'Hesab bağlıdır', ru: 'Долга нет', tr: 'Hesap kapalı' },
  'ledger.overdue': { az: 'Vaxtı keçib', ru: 'Просрочено', tr: 'Vadesi geçmiş' },
  'ledger.due_next_7_days': { az: '7 gün ərzində', ru: 'В течение 7 дней', tr: '7 gün içinde' },
  'ledger.connection_cancelled': {
    az: 'Əlaqə ləğv edilib',
    ru: 'Связь отменена',
    tr: 'Bağlantı iptal edildi',
  },
  'ledger.summary.label': { az: 'Ümumi vəziyyət', ru: 'Итог', tr: 'Özet' },
  'ledger.filter.search_seller': { az: 'Müştəri axtar', ru: 'Найти клиента', tr: 'Müşteri ara' },
  'ledger.filter.search_buyer': { az: 'Topdançı axtar', ru: 'Найти оптовика', tr: 'Toptancı ara' },
  'ledger.filter.only_overdue': {
    az: 'Yalnız vaxtı keçənlər',
    ru: 'Только просроченные',
    tr: 'Yalnız vadesi geçenler',
  },
  'ledger.empty.title_seller': {
    az: 'Hələ cari hərəkəti yoxdur',
    ru: 'Движений пока нет',
    tr: 'Henüz cari hareket yok',
  },
  'ledger.empty.title_buyer': { az: 'Borcunuz yoxdur', ru: 'У вас нет долгов', tr: 'Borcunuz yok' },
  'ledger.empty.hint_seller': {
    az: 'Çatdırılmış sifarişlər buraya düşür. Köhnə borcu müştəri səhifəsindən "Cari hesab" ilə açılış qalığı kimi daxil edin.',
    ru: 'Сюда попадают доставленные заказы. Старый долг введите как начальный остаток через «Взаиморасчёты» на странице клиента.',
    tr: 'Teslim edilen siparişler buraya düşer. Eski borcu müşteri sayfasındaki "Cari hesap" ile açılış bakiyesi olarak girin.',
  },
  'ledger.empty.hint_buyer': {
    az: 'Çatdırılması təsdiqlənən sifarişlər buraya düşür.',
    ru: 'Сюда попадают заказы с подтверждённой доставкой.',
    tr: 'Teslimi onaylanan siparişler buraya düşer.',
  },
  'ledger.empty.filtered': {
    az: 'Axtarışa uyğun nəticə yoxdur',
    ru: 'Ничего не найдено',
    tr: 'Aramaya uygun sonuç yok',
  },
  'ledger.load_more': { az: 'Daha çox', ru: 'Ещё', tr: 'Daha fazla' },
  'ledger.loading': { az: 'Yüklənir…', ru: 'Загрузка…', tr: 'Yükleniyor…' },
  'ledger.busy': { az: 'Gözləyin…', ru: 'Подождите…', tr: 'Bekleyin…' },
  'ledger.type.order_delivered': { az: 'Sifariş', ru: 'Заказ', tr: 'Sipariş' },
  'ledger.type.payment': { az: 'Ödəniş', ru: 'Оплата', tr: 'Ödeme' },
  'ledger.type.adjustment': { az: 'Düzəliş', ru: 'Корректировка', tr: 'Düzeltme' },
  'ledger.type.reversal': { az: 'Ləğv qeydi', ru: 'Сторно', tr: 'Ters kayıt' },
  'ledger.type.opening_balance': {
    az: 'Açılış qalığı',
    ru: 'Начальный остаток',
    tr: 'Açılış bakiyesi',
  },
  'ledger.col.date': { az: 'Tarix', ru: 'Дата', tr: 'Tarih' },
  'ledger.col.type': { az: 'Növ', ru: 'Тип', tr: 'Tür' },
  'ledger.col.document': { az: 'Sənəd', ru: 'Документ', tr: 'Belge' },
  'ledger.col.debit': { az: 'Borc', ru: 'Дебет', tr: 'Borç' },
  'ledger.col.credit': { az: 'Alacaq', ru: 'Кредит', tr: 'Alacak' },
  'ledger.col.balance': { az: 'Qalıq', ru: 'Остаток', tr: 'Bakiye' },
  'ledger.col.note': { az: 'Səbəb', ru: 'Причина', tr: 'Gerekçe' },
  'ledger.detail.title_unknown_seller': {
    az: 'Müştəri carisi',
    ru: 'Расчёты с клиентом',
    tr: 'Müşteri carisi',
  },
  'ledger.detail.title_unknown_buyer': {
    az: 'Topdançı carisi',
    ru: 'Расчёты с оптовиком',
    tr: 'Toptancı carisi',
  },
  'ledger.detail.description_seller': {
    az: 'Hərəkətlər, devir və cari qalıq. Qeydlər dəyişdirilmir; səhv düzəliş qeydi ilə düzəldilir.',
    ru: 'Движения, перенос и текущий остаток. Записи не изменяются; ошибка исправляется корректировкой.',
    tr: 'Hareketler, devir ve güncel bakiye. Kayıtlar değiştirilmez; hata düzeltme kaydıyla giderilir.',
  },
  'ledger.detail.description_buyer': {
    az: 'Bu topdançı ilə hərəkətləriniz və cari qalıq.',
    ru: 'Ваши движения с этим оптовиком и текущий остаток.',
    tr: 'Bu toptancıyla hareketleriniz ve güncel bakiye.',
  },
  'ledger.detail.add_opening': {
    az: 'Açılış qalığı',
    ru: 'Начальный остаток',
    tr: 'Açılış bakiyesi',
  },
  'ledger.detail.add_adjustment': { az: 'Düzəliş', ru: 'Корректировка', tr: 'Düzeltme' },
  'ledger.detail.currency': { az: 'Valyuta', ru: 'Валюта', tr: 'Para birimi' },
  'ledger.detail.from': { az: 'Başlanğıc', ru: 'С', tr: 'Başlangıç' },
  'ledger.detail.to': { az: 'Son', ru: 'По', tr: 'Bitiş' },
  'ledger.detail.all_time': { az: 'Bütün dövr', ru: 'За всё время', tr: 'Tüm dönem' },
  'ledger.detail.carry': {
    az: 'Devir (əvvəlki qalıq)',
    ru: 'Перенос (остаток на начало)',
    tr: 'Devir (önceki bakiye)',
  },
  'ledger.detail.empty': {
    az: 'Bu dövrdə hərəkət yoxdur.',
    ru: 'За этот период движений нет.',
    tr: 'Bu dönemde hareket yok.',
  },
  'ledger.detail.not_found': {
    az: 'Bu işletmə ilə cari hesab tapılmadı.',
    ru: 'Расчётный счёт с этим предприятием не найден.',
    tr: 'Bu işletmeyle cari hesap bulunamadı.',
  },
  'ledger.detail.order_link': { az: 'Sifarişə bax', ru: 'Открыть заказ', tr: 'Siparişe git' },
  'ledger.detail.due': {
    az: 'Ödəmə tarixi: {date}',
    ru: 'Срок оплаты: {date}',
    tr: 'Vade: {date}',
  },
  'ledger.form.title_opening': {
    az: 'Açılış qalığı',
    ru: 'Начальный остаток',
    tr: 'Açılış bakiyesi',
  },
  'ledger.form.title_adjustment': {
    az: 'Cari düzəlişi',
    ru: 'Корректировка',
    tr: 'Cari düzeltmesi',
  },
  'ledger.form.body_opening': {
    az: 'Platformadan əvvəlki qalığı bir dəfə daxil edin (hər valyuta üçün bir dəfə).',
    ru: 'Введите остаток до начала работы на платформе (один раз на валюту).',
    tr: 'Platform öncesi bakiyeyi bir kez girin (her para birimi için bir kez).',
  },
  'ledger.form.body_opening_named': {
    az: '{name} üçün platformadan əvvəlki qalığı bir dəfə daxil edin (hər valyuta üçün bir dəfə).',
    ru: 'Введите остаток {name} до начала работы на платформе (один раз на валюту).',
    tr: '{name} için platform öncesi bakiyeyi bir kez girin (her para birimi için bir kez).',
  },
  'ledger.form.body_adjustment': {
    az: 'Səhvi yeni qeydlə düzəldin. Səbəb müştəriyə də görünür.',
    ru: 'Исправьте ошибку новой записью. Причину увидит и клиент.',
    tr: 'Hatayı yeni bir kayıtla düzeltin. Gerekçeyi müşteri de görür.',
  },
  'ledger.form.body_adjustment_named': {
    az: '{name} carisindəki səhvi yeni qeydlə düzəldin. Səbəb müştəriyə də görünür.',
    ru: 'Исправьте ошибку в расчётах с {name} новой записью. Причину увидит и клиент.',
    tr: '{name} carisindeki hatayı yeni bir kayıtla düzeltin. Gerekçeyi müşteri de görür.',
  },
  'ledger.form.side': { az: 'Növ', ru: 'Тип', tr: 'Tür' },
  'ledger.form.side_debit': { az: 'Müştərinin borcu', ru: 'Долг клиента', tr: 'Müşterinin borcu' },
  'ledger.form.side_credit': {
    az: 'Müştərinin alacağı',
    ru: 'В пользу клиента',
    tr: 'Müşterinin alacağı',
  },
  'ledger.form.side_debit_hint': {
    az: 'Müştərinin borcu bu məbləğ qədər artır.',
    ru: 'Долг клиента увеличится на эту сумму.',
    tr: 'Müşterinin borcu bu tutar kadar artar.',
  },
  'ledger.form.side_credit_hint': {
    az: 'Müştərinin borcu bu məbləğ qədər azalır (və ya avansı artır).',
    ru: 'Долг клиента уменьшится на эту сумму (или вырастет аванс).',
    tr: 'Müşterinin borcu bu tutar kadar azalır (ya da avansı artar).',
  },
  'ledger.form.amount': { az: 'Məbləğ', ru: 'Сумма', tr: 'Tutar' },
  'ledger.form.currency': { az: 'Valyuta', ru: 'Валюта', tr: 'Para birimi' },
  'ledger.form.due_date': { az: 'Ödəmə tarixi', ru: 'Срок оплаты', tr: 'Vade tarihi' },
  'ledger.form.due_date_hint': {
    az: 'İstəyə bağlı. Boş qalsa, məbləğ artıq ödənməli sayılır.',
    ru: 'Необязательно. Если пусто, сумма считается подлежащей оплате.',
    tr: 'İsteğe bağlı. Boş kalırsa tutarın vadesi gelmiş sayılır.',
  },
  'ledger.form.due_date_none': {
    az: 'Yoxdur (ödənməlidir)',
    ru: 'Нет (к оплате)',
    tr: 'Yok (vadesi gelmiş)',
  },
  'ledger.form.note': { az: 'Səbəb', ru: 'Причина', tr: 'Gerekçe' },
  'ledger.form.note_hint': {
    az: 'Məcburidir, 500 simvola qədər. Müştəri öz ekranında görür.',
    ru: 'Обязательно, до 500 символов. Клиент видит её у себя.',
    tr: 'Zorunlu, en çok 500 karakter. Müşteri kendi ekranında görür.',
  },
  'ledger.form.irreversible': {
    az: 'Qeyd yadda saxlanandan sonra dəyişdirilmir. Səhv olarsa yeni düzəliş qeydi əlavə edin.',
    ru: 'После сохранения запись не изменяется. При ошибке добавьте новую корректировку.',
    tr: 'Kayıt kaydedildikten sonra değiştirilmez. Hata olursa yeni bir düzeltme kaydı ekleyin.',
  },
  'ledger.form.next': { az: 'Davam et', ru: 'Далее', tr: 'Devam et' },
  'ledger.form.back': { az: 'Geri', ru: 'Назад', tr: 'Geri' },
  'ledger.form.cancel': { az: 'İmtina', ru: 'Отмена', tr: 'Vazgeç' },
  'ledger.form.submit_opening': {
    az: 'Açılış qalığını yaz',
    ru: 'Записать остаток',
    tr: 'Açılış bakiyesini kaydet',
  },
  'ledger.form.submit_adjustment': {
    az: 'Düzəlişi yaz',
    ru: 'Записать корректировку',
    tr: 'Düzeltmeyi kaydet',
  },
  'ledger.form.to_adjustment': {
    az: 'Düzəliş əlavə et',
    ru: 'Добавить корректировку',
    tr: 'Düzeltme ekle',
  },
  'ledger.form.error.side_required': { az: 'Növü seçin.', ru: 'Выберите тип.', tr: 'Türü seçin.' },
  'ledger.form.error.amount_required': {
    az: 'Məbləği yazın.',
    ru: 'Введите сумму.',
    tr: 'Tutarı yazın.',
  },
  'ledger.form.error.amount_format': {
    az: 'Məbləği rəqəmlə yazın, ən çox 2 onluq (məs. 125,50).',
    ru: 'Введите сумму цифрами, не более 2 знаков после запятой (напр. 125,50).',
    tr: 'Tutarı rakamla yazın, en çok 2 ondalık (ör. 125,50).',
  },
  'ledger.form.error.amount_positive': {
    az: 'Məbləğ sıfırdan böyük olmalıdır.',
    ru: 'Сумма должна быть больше нуля.',
    tr: 'Tutar sıfırdan büyük olmalı.',
  },
  'ledger.form.error.amount_too_large': {
    az: 'Məbləğ çox böyükdür.',
    ru: 'Слишком большая сумма.',
    tr: 'Tutar çok büyük.',
  },
  'ledger.form.error.note_required': {
    az: 'Səbəbi yazın.',
    ru: 'Укажите причину.',
    tr: 'Gerekçeyi yazın.',
  },
  'ledger.form.error.note_too_long': {
    az: 'Səbəb ən çox 500 simvol ola bilər.',
    ru: 'Причина — не более 500 символов.',
    tr: 'Gerekçe en çok 500 karakter olabilir.',
  },
  'ledger.form.error.due_date_invalid': {
    az: 'Tarix düzgün deyil.',
    ru: 'Неверная дата.',
    tr: 'Tarih geçersiz.',
  },
};
