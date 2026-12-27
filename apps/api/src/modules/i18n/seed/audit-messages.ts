// Audit log ekranı çevirileri (F6.2, US-057 AC2): ekran metinleri `audit.*`, işlem adları
// `audit.action.<işlem>` ve hedef türleri `audit.target.<tür>`. İşlem ve hedef tabloları
// Record<AuditAction / AuditTargetType, …> olduğu için yeni işlem çevirisiz derlenmez. Taslak AI
// tarafından yazıldı; az/ru/tr onayı platform sahibinde (F6.6).
import type { AuditAction, AuditTargetType } from '@b2b/shared';
import type { ErrorMessageText } from './error-messages';

const ACTION_NAMES: Readonly<Record<AuditAction, ErrorMessageText>> = {
  'setting.updated': { az: 'Ayar dəyişdirildi', ru: 'Настройка изменена', tr: 'Ayar değiştirildi' },
  'otp.locked': { az: 'SMS kodu bloklandı', ru: 'SMS-код заблокирован', tr: 'SMS kodu kilitlendi' },
  'session.refresh_reused': {
    az: 'Sessiya açarı təkrar istifadə edildi',
    ru: 'Повторное использование ключа сессии',
    tr: 'Oturum anahtarı yeniden kullanıldı',
  },
  'membership.role_changed': {
    az: 'Üzvün rolu dəyişdirildi',
    ru: 'Роль участника изменена',
    tr: 'Üyenin rolü değiştirildi',
  },
  'membership.removed': {
    az: 'Üzv komandadan çıxarıldı',
    ru: 'Участник удалён из команды',
    tr: 'Üye ekipten çıkarıldı',
  },
  'membership.scope_changed': {
    az: 'Üzvün əhatəsi dəyişdirildi',
    ru: 'Область доступа участника изменена',
    tr: 'Üyenin kapsamı değiştirildi',
  },
  'role.created': { az: 'Rol yaradıldı', ru: 'Роль создана', tr: 'Rol oluşturuldu' },
  'role.updated': { az: 'Rol yeniləndi', ru: 'Роль обновлена', tr: 'Rol güncellendi' },
  'seller.created': { az: 'Topdançı açıldı', ru: 'Оптовик создан', tr: 'Toptancı açıldı' },
  'seller.activation_resent': {
    az: 'Aktivləşdirmə SMS-i yenidən göndərildi',
    ru: 'Повторно отправлено SMS активации',
    tr: "Aktivasyon SMS'i yeniden gönderildi",
  },
  'invitation.accepted': {
    az: 'Dəvət qəbul edildi',
    ru: 'Приглашение принято',
    tr: 'Davet kabul edildi',
  },
  'invitation.created': {
    az: 'Dəvət göndərildi',
    ru: 'Приглашение отправлено',
    tr: 'Davet gönderildi',
  },
  'invitation.revoked': {
    az: 'Dəvət geri çəkildi',
    ru: 'Приглашение отозвано',
    tr: 'Davet geri çekildi',
  },
  'seller_application.approved': {
    az: 'Topdançı müraciəti təsdiqləndi',
    ru: 'Заявка оптовика одобрена',
    tr: 'Toptancı başvurusu onaylandı',
  },
  'seller_application.rejected': {
    az: 'Topdançı müraciəti rədd edildi',
    ru: 'Заявка оптовика отклонена',
    tr: 'Toptancı başvurusu reddedildi',
  },
  'buyer.registered': {
    az: 'Pərakəndəçi qeydiyyatdan keçdi',
    ru: 'Розничный клиент зарегистрирован',
    tr: 'Perakendeci kaydoldu',
  },
  'business.voen_changed': {
    az: 'VÖEN dəyişdirildi',
    ru: 'ИНН (VÖEN) изменён',
    tr: 'VÖEN değiştirildi',
  },
  'business.profile_updated': {
    az: 'Şirkət profili yeniləndi',
    ru: 'Профиль компании обновлён',
    tr: 'İşletme profili güncellendi',
  },
  'business.privacy_updated': {
    az: 'Görünürlük ayarları yeniləndi',
    ru: 'Настройки видимости обновлены',
    tr: 'Görünürlük ayarları güncellendi',
  },
  'warehouse.created': { az: 'Anbar yaradıldı', ru: 'Склад создан', tr: 'Depo oluşturuldu' },
  'warehouse.updated': { az: 'Anbar yeniləndi', ru: 'Склад обновлён', tr: 'Depo güncellendi' },
  'branch.created': { az: 'Filial yaradıldı', ru: 'Филиал создан', tr: 'Şube oluşturuldu' },
  'branch.updated': { az: 'Filial yeniləndi', ru: 'Филиал обновлён', tr: 'Şube güncellendi' },
  'seller_profile.updated': {
    az: 'Topdançı profili yeniləndi',
    ru: 'Профиль оптовика обновлён',
    tr: 'Toptancı profili güncellendi',
  },
  'service_areas.updated': {
    az: 'Xidmət bölgələri yeniləndi',
    ru: 'Зоны обслуживания обновлены',
    tr: 'Hizmet bölgeleri güncellendi',
  },
  'role_template.created': {
    az: 'Rol şablonu yaradıldı',
    ru: 'Шаблон роли создан',
    tr: 'Rol şablonu oluşturuldu',
  },
  'role_template.updated': {
    az: 'Rol şablonu yeniləndi',
    ru: 'Шаблон роли обновлён',
    tr: 'Rol şablonu güncellendi',
  },
  'job_title.created': { az: 'Vəzifə yaradıldı', ru: 'Должность создана', tr: 'Unvan oluşturuldu' },
  'job_title.updated': {
    az: 'Vəzifə yeniləndi',
    ru: 'Должность обновлена',
    tr: 'Unvan güncellendi',
  },
  'job_title.deleted': { az: 'Vəzifə silindi', ru: 'Должность удалена', tr: 'Unvan silindi' },
  'connection.accepted': {
    az: 'Əlaqə qəbul edildi',
    ru: 'Связь принята',
    tr: 'Bağlantı kabul edildi',
  },
  'block.created': {
    az: 'Topdançı bloklandı',
    ru: 'Оптовик заблокирован',
    tr: 'Toptancı engellendi',
  },
  'block.deleted': { az: 'Blok götürüldü', ru: 'Блокировка снята', tr: 'Engel kaldırıldı' },
  'connection.terms_updated': {
    az: 'Əlaqə şərtləri dəyişdirildi',
    ru: 'Условия связи изменены',
    tr: 'Bağlantı koşulları değiştirildi',
  },
  'connection.cancelled': {
    az: 'Əlaqə ləğv edildi',
    ru: 'Связь отменена',
    tr: 'Bağlantı iptal edildi',
  },
  'business.voen_verified': {
    az: 'VÖEN təsdiqləndi',
    ru: 'ИНН (VÖEN) подтверждён',
    tr: 'VÖEN doğrulandı',
  },
  'business.voen_rejected': {
    az: 'VÖEN rədd edildi',
    ru: 'ИНН (VÖEN) отклонён',
    tr: 'VÖEN reddedildi',
  },
  'business.suspended': {
    az: 'Hesab dayandırıldı',
    ru: 'Аккаунт приостановлен',
    tr: 'Hesap askıya alındı',
  },
  'business.unsuspended': {
    az: 'Hesabın dayandırılması götürüldü',
    ru: 'Приостановка аккаунта снята',
    tr: 'Hesabın askısı kaldırıldı',
  },
  'business.archived': {
    az: 'Hesab arxivləşdirildi',
    ru: 'Аккаунт архивирован',
    tr: 'Hesap arşivlendi',
  },
  'business.purged': { az: 'Hesab silindi', ru: 'Аккаунт удалён', tr: 'Hesap silindi' },
  'business.dormant_deactivated': {
    az: 'Əlaqəsiz hesab passivləşdirildi',
    ru: 'Аккаунт без связей деактивирован',
    tr: 'Bağlantısız hesap pasifleştirildi',
  },
  'business.dormant_archived': {
    az: 'Əlaqəsiz hesab arxivləşdirildi',
    ru: 'Аккаунт без связей архивирован',
    tr: 'Bağlantısız hesap arşivlendi',
  },
  'business.dormant_purged': {
    az: 'Əlaqəsiz hesab silindi',
    ru: 'Аккаунт без связей удалён',
    tr: 'Bağlantısız hesap silindi',
  },
  'business.reactivated': {
    az: 'Hesab yenidən açıldı',
    ru: 'Аккаунт снова активен',
    tr: 'Hesap yeniden açıldı',
  },
  'unit.created': {
    az: 'Ölçü vahidi yaradıldı',
    ru: 'Единица измерения создана',
    tr: 'Birim oluşturuldu',
  },
  'unit.updated': {
    az: 'Ölçü vahidi yeniləndi',
    ru: 'Единица измерения обновлена',
    tr: 'Birim güncellendi',
  },
  'unit_conversion.saved': {
    az: 'Vahid çevirməsi saxlanıldı',
    ru: 'Пересчёт единиц сохранён',
    tr: 'Birim dönüşümü kaydedildi',
  },
  'unit_conversion.deleted': {
    az: 'Vahid çevirməsi silindi',
    ru: 'Пересчёт единиц удалён',
    tr: 'Birim dönüşümü silindi',
  },
  'category.created': {
    az: 'Kateqoriya yaradıldı',
    ru: 'Категория создана',
    tr: 'Kategori oluşturuldu',
  },
  'category.updated': {
    az: 'Kateqoriya yeniləndi',
    ru: 'Категория обновлена',
    tr: 'Kategori güncellendi',
  },
  'brand.created': { az: 'Brend yaradıldı', ru: 'Бренд создан', tr: 'Marka oluşturuldu' },
  'brand.updated': { az: 'Brend yeniləndi', ru: 'Бренд обновлён', tr: 'Marka güncellendi' },
  'brand.requested': {
    az: 'Brend sorğusu göndərildi',
    ru: 'Запрошен новый бренд',
    tr: 'Marka talebi gönderildi',
  },
  'brand.approved': {
    az: 'Brend sorğusu təsdiqləndi',
    ru: 'Запрос бренда одобрен',
    tr: 'Marka talebi onaylandı',
  },
  'brand.rejected': {
    az: 'Brend sorğusu rədd edildi',
    ru: 'Запрос бренда отклонён',
    tr: 'Marka talebi reddedildi',
  },
  'activity_type.created': {
    az: 'Fəaliyyət sahəsi yaradıldı',
    ru: 'Вид деятельности создан',
    tr: 'Faaliyet alanı oluşturuldu',
  },
  'activity_type.updated': {
    az: 'Fəaliyyət sahəsi yeniləndi',
    ru: 'Вид деятельности обновлён',
    tr: 'Faaliyet alanı güncellendi',
  },
  'product.published': { az: 'Məhsul dərc edildi', ru: 'Товар опубликован', tr: 'Ürün yayımlandı' },
  'product.archived': {
    az: 'Məhsul arxivləşdirildi',
    ru: 'Товар архивирован',
    tr: 'Ürün arşivlendi',
  },
  'product.restored': {
    az: 'Məhsul bərpa edildi',
    ru: 'Товар восстановлен',
    tr: 'Ürün geri alındı',
  },
  'price_list.created': {
    az: 'Qiymət siyahısı yaradıldı',
    ru: 'Прайс-лист создан',
    tr: 'Fiyat listesi oluşturuldu',
  },
  'price_list.updated': {
    az: 'Qiymət siyahısı yeniləndi',
    ru: 'Прайс-лист обновлён',
    tr: 'Fiyat listesi güncellendi',
  },
  'price_list.archived': {
    az: 'Qiymət siyahısı arxivləşdirildi',
    ru: 'Прайс-лист архивирован',
    tr: 'Fiyat listesi arşivlendi',
  },
  'price_list.restored': {
    az: 'Qiymət siyahısı bərpa edildi',
    ru: 'Прайс-лист восстановлен',
    tr: 'Fiyat listesi geri alındı',
  },
  'price_list.items_set': {
    az: 'Qiymət siyahısının qiymətləri yazıldı',
    ru: 'Цены прайс-листа записаны',
    tr: 'Fiyat listesi fiyatları yazıldı',
  },
  'import.applied': {
    az: 'Excel idxalı tətbiq edildi',
    ru: 'Импорт Excel применён',
    tr: 'Excel içe aktarma uygulandı',
  },
  'customer_price.set': {
    az: 'Müştəri qiyməti yazıldı',
    ru: 'Цена для клиента записана',
    tr: 'Müşteri fiyatı yazıldı',
  },
  'customer_price.removed': {
    az: 'Müştəri qiyməti silindi',
    ru: 'Цена для клиента удалена',
    tr: 'Müşteri fiyatı kaldırıldı',
  },
  'branch_price.set': {
    az: 'Filial qiyməti yazıldı',
    ru: 'Цена для филиала записана',
    tr: 'Şube fiyatı yazıldı',
  },
  'branch_price.removed': {
    az: 'Filial qiyməti silindi',
    ru: 'Цена для филиала удалена',
    tr: 'Şube fiyatı kaldırıldı',
  },
  'branch_discount.created': {
    az: 'Filial endirimi yaradıldı',
    ru: 'Скидка филиала создана',
    tr: 'Şube indirimi oluşturuldu',
  },
  'branch_discount.updated': {
    az: 'Filial endirimi yeniləndi',
    ru: 'Скидка филиала обновлена',
    tr: 'Şube indirimi güncellendi',
  },
  'branch_discount.removed': {
    az: 'Filial endirimi silindi',
    ru: 'Скидка филиала удалена',
    tr: 'Şube indirimi kaldırıldı',
  },
  'tier_price.set': {
    az: 'Pilləli endirim yazıldı',
    ru: 'Ступенчатая скидка записана',
    tr: 'Kademeli indirim yazıldı',
  },
  'variant.availability_set': {
    az: 'Variantın mövcudluğu dəyişdirildi',
    ru: 'Наличие варианта изменено',
    tr: 'Varyantın bulunurluğu değiştirildi',
  },
  'delivery.assigned': { az: 'Kuryer təyin edildi', ru: 'Курьер назначен', tr: 'Kargocu atandı' },
  'delivery.reassigned': {
    az: 'Kuryer dəyişdirildi',
    ru: 'Курьер заменён',
    tr: 'Kargocu değiştirildi',
  },
  'delivery.shipped_manual': {
    az: 'Xarici kargoya verildi',
    ru: 'Передано во внешнюю доставку',
    tr: 'Dış kargoya verildi',
  },
  'delivery.carrier_delivered': {
    az: 'Xarici kargo çatdırdı',
    ru: 'Внешняя доставка доставила',
    tr: 'Dış kargo teslim etti',
  },
  'delivery.confirmed': {
    az: 'Təhvil təsdiqləndi',
    ru: 'Получение подтверждено',
    tr: 'Teslim onaylandı',
  },
  'delivery.disputed': {
    az: 'Təhvilə etiraz edildi',
    ru: 'Получение оспорено',
    tr: 'Teslime itiraz edildi',
  },
  'delivery.dispute_resolved': { az: 'Etiraz həll edildi', ru: 'Спор решён', tr: 'İtiraz çözüldü' },
  'ledger.opening_balance_posted': {
    az: 'Açılış balansı yazıldı',
    ru: 'Записан начальный остаток',
    tr: 'Açılış bakiyesi yazıldı',
  },
  'ledger.adjustment_posted': {
    az: 'Cari düzəlişi yazıldı',
    ru: 'Записана корректировка',
    tr: 'Cari düzeltmesi yazıldı',
  },
  'payment.created': { az: 'Ödəniş daxil edildi', ru: 'Платёж внесён', tr: 'Tahsilat girildi' },
  'payment.reviewed': { az: 'Ödəniş yoxlanıldı', ru: 'Платёж проверен', tr: 'Tahsilat incelendi' },
  'courier_cash.handed_over': {
    az: 'Kuryerdən nağd pul qəbul edildi',
    ru: 'Наличные приняты от курьера',
    tr: 'Kargocudan nakit teslim alındı',
  },
};

const TARGET_NAMES: Readonly<Record<AuditTargetType, ErrorMessageText>> = {
  setting: { az: 'Ayar', ru: 'Настройка', tr: 'Ayar' },
  otp_challenge: { az: 'SMS kodu', ru: 'SMS-код', tr: 'SMS kodu' },
  session_family: { az: 'Sessiya', ru: 'Сессия', tr: 'Oturum' },
  membership: { az: 'Üzv', ru: 'Участник', tr: 'Üye' },
  business: { az: 'Şirkət', ru: 'Компания', tr: 'İşletme' },
  invitation: { az: 'Dəvət', ru: 'Приглашение', tr: 'Davet' },
  seller_application: { az: 'Topdançı müraciəti', ru: 'Заявка оптовика', tr: 'Toptancı başvurusu' },
  warehouse: { az: 'Anbar', ru: 'Склад', tr: 'Depo' },
  branch: { az: 'Filial', ru: 'Филиал', tr: 'Şube' },
  role: { az: 'Rol', ru: 'Роль', tr: 'Rol' },
  role_template: { az: 'Rol şablonu', ru: 'Шаблон роли', tr: 'Rol şablonu' },
  job_title: { az: 'Vəzifə', ru: 'Должность', tr: 'Unvan' },
  connection: { az: 'Əlaqə', ru: 'Связь', tr: 'Bağlantı' },
  block: { az: 'Blok', ru: 'Блокировка', tr: 'Engel' },
  unit: { az: 'Ölçü vahidi', ru: 'Единица измерения', tr: 'Birim' },
  unit_conversion: { az: 'Vahid çevirməsi', ru: 'Пересчёт единиц', tr: 'Birim dönüşümü' },
  category: { az: 'Kateqoriya', ru: 'Категория', tr: 'Kategori' },
  brand: { az: 'Brend', ru: 'Бренд', tr: 'Marka' },
  activity_type: { az: 'Fəaliyyət sahəsi', ru: 'Вид деятельности', tr: 'Faaliyet alanı' },
  product: { az: 'Məhsul', ru: 'Товар', tr: 'Ürün' },
  price_list: { az: 'Qiymət siyahısı', ru: 'Прайс-лист', tr: 'Fiyat listesi' },
  import_job: { az: 'Excel idxalı', ru: 'Импорт Excel', tr: 'Excel içe aktarma' },
  customer_price: { az: 'Müştəri qiyməti', ru: 'Цена для клиента', tr: 'Müşteri fiyatı' },
  branch_discount: { az: 'Filial endirimi', ru: 'Скидка филиала', tr: 'Şube indirimi' },
  tier_price: { az: 'Pilləli endirim', ru: 'Ступенчатая скидка', tr: 'Kademeli indirim' },
  product_variant: { az: 'Məhsul variantı', ru: 'Вариант товара', tr: 'Ürün varyantı' },
  delivery: { az: 'Təhvil', ru: 'Доставка', tr: 'Teslimat' },
  ledger_entry: { az: 'Cari qeydi', ru: 'Запись взаиморасчётов', tr: 'Cari kaydı' },
  payment: { az: 'Ödəniş', ru: 'Платёж', tr: 'Tahsilat' },
  courier_cash: { az: 'Kuryer nağdı', ru: 'Наличные курьера', tr: 'Kargocu nakdi' },
};

const SCREEN: Readonly<Record<string, ErrorMessageText>> = {
  'audit.eyebrow': { az: 'Təhlükəsizlik', ru: 'Безопасность', tr: 'Güvenlik' },
  'audit.title': { az: 'Audit jurnalı', ru: 'Журнал аудита', tr: 'Denetim kaydı' },
  'audit.description': {
    az: 'Biznesinizdə kimin nə vaxt nəyi dəyişdirdiyi. Qeydlər dəyişdirilə və silinə bilməz.',
    ru: 'Кто, когда и что изменил в вашей компании. Записи нельзя изменить или удалить.',
    tr: 'İşletmenizde kimin ne zaman neyi değiştirdiği. Kayıtlar değiştirilemez ve silinemez.',
  },
  'audit.description_admin': {
    az: 'Bütün şirkətlərin və platformanın audit qeydləri. Qeydlər dəyişdirilə və silinə bilməz.',
    ru: 'Записи аудита всех компаний и платформы. Записи нельзя изменить или удалить.',
    tr: 'Tüm işletmelerin ve platformun denetim kayıtları. Kayıtlar değiştirilemez ve silinemez.',
  },
  'audit.no_access': {
    az: 'Audit jurnalına baxmaq icazəniz yoxdur.',
    ru: 'У вас нет доступа к журналу аудита.',
    tr: 'Denetim kaydını görme izniniz yok.',
  },
  'audit.retry': { az: 'Yenidən cəhd et', ru: 'Повторить', tr: 'Tekrar dene' },
  'audit.empty_title': { az: 'Qeyd yoxdur', ru: 'Записей нет', tr: 'Kayıt yok' },
  'audit.empty': {
    az: 'Seçilmiş süzgəclərə uyğun qeyd tapılmadı. Süzgəcləri dəyişdirin və ya tarix aralığını genişləndirin.',
    ru: 'По выбранным фильтрам записей нет. Измените фильтры или расширьте период.',
    tr: 'Seçilen süzgeçlere uyan kayıt bulunamadı. Süzgeçleri değiştirin ya da tarih aralığını genişletin.',
  },
  'audit.loading': { az: 'Yüklənir…', ru: 'Загрузка…', tr: 'Yükleniyor…' },
  'audit.more': { az: 'Daha çox göstər', ru: 'Показать ещё', tr: 'Daha fazla göster' },
  'audit.impersonated': { az: 'dəstək sessiyası', ru: 'сеанс поддержки', tr: 'destek oturumu' },
  'audit.actor.user': { az: 'İstifadəçi', ru: 'Пользователь', tr: 'Kullanıcı' },
  'audit.actor.platform': {
    az: 'Platforma komandası',
    ru: 'Команда платформы',
    tr: 'Platform ekibi',
  },
  'audit.actor.system': { az: 'Sistem', ru: 'Система', tr: 'Sistem' },
  'audit.filter.actions': { az: 'Əməliyyat', ru: 'Действие', tr: 'İşlem' },
  'audit.filter.all_actions': { az: 'Bütün əməliyyatlar', ru: 'Все действия', tr: 'Tüm işlemler' },
  'audit.filter.selected': {
    az: '{count} əməliyyat seçilib',
    ru: 'Выбрано действий: {count}',
    tr: '{count} işlem seçildi',
  },
  'audit.filter.search': { az: 'Əməliyyat axtar', ru: 'Поиск действия', tr: 'İşlem ara' },
  'audit.filter.from': { az: 'Başlanğıc', ru: 'С', tr: 'Başlangıç' },
  'audit.filter.to': { az: 'Son', ru: 'По', tr: 'Bitiş' },
  'audit.filter.hint': {
    az: 'İstifadəçinin qeydlərini görmək üçün sətirdəki adına toxunun. Tarix seçilməsə son 366 gün göstərilir.',
    ru: 'Нажмите на имя в строке, чтобы увидеть записи этого пользователя. Без дат показываются последние 366 дней.',
    tr: 'Bir kullanıcının kayıtlarını görmek için satırdaki adına tıklayın. Tarih seçilmezse son 366 gün gösterilir.',
  },
  'audit.filter.active': { az: 'Aktiv süzgəclər', ru: 'Активные фильтры', tr: 'Etkin süzgeçler' },
  'audit.filter.remove': {
    az: 'Süzgəci götür: {name}',
    ru: 'Убрать фильтр: {name}',
    tr: 'Süzgeci kaldır: {name}',
  },
  'audit.filter.actor_chip': {
    az: 'İstifadəçi: {name}',
    ru: 'Пользователь: {name}',
    tr: 'Kullanıcı: {name}',
  },
  'audit.filter.business_chip': {
    az: 'Şirkət: {name}',
    ru: 'Компания: {name}',
    tr: 'İşletme: {name}',
  },
  'audit.filter.by_actor': {
    az: 'Bu istifadəçinin qeydləri',
    ru: 'Записи этого пользователя',
    tr: 'Bu kullanıcının kayıtları',
  },
  'audit.filter.by_business': {
    az: 'Bu şirkətin qeydləri',
    ru: 'Записи этой компании',
    tr: 'Bu işletmenin kayıtları',
  },
  'audit.diff.none': {
    az: 'Dəyişiklik təfərrüatı yoxdur.',
    ru: 'Подробностей изменения нет.',
    tr: 'Değişiklik ayrıntısı yok.',
  },
  'audit.diff.field': { az: 'Sahə', ru: 'Поле', tr: 'Alan' },
  'audit.diff.before': { az: 'Əvvəl', ru: 'До', tr: 'Önce' },
  'audit.diff.after': { az: 'Sonra', ru: 'После', tr: 'Sonra' },
  'adminSettings.key.audit.max_range_days': {
    az: 'Audit jurnalında ən uzun aralıq (gün)',
    ru: 'Максимальный период в журнале аудита (дни)',
    tr: 'Denetim kaydında en uzun aralık (gün)',
  },
};

export const AUDIT_MESSAGES: Readonly<Record<string, ErrorMessageText>> = {
  ...SCREEN,
  ...Object.fromEntries(
    Object.entries(ACTION_NAMES).map(([action, text]) => [`audit.action.${action}`, text]),
  ),
  ...Object.fromEntries(
    Object.entries(TARGET_NAMES).map(([type, text]) => [`audit.target.${type}`, text]),
  ),
};
