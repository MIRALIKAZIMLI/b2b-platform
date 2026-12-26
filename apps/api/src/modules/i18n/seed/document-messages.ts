// Sipariş belgesi PDF metinleri (`ui_translations`, F4.7; US-044 AC1, AC3). Worker belgeyi
// isteyenin dilinde bu anahtarlarla yazar; satır yoksa (seed henüz çalışmadıysa) buradaki metin
// kullanılır. Taslak AI tarafından yazıldı; platform sahibi PR'da gözden geçirir (az/ru/tr onayı
// bekliyor).
import type { ErrorMessageText } from './error-messages';

const t = (az: string, ru: string, tr: string): ErrorMessageText => ({ az, ru, tr });

export const DOCUMENT_MESSAGES = {
  'documents.order.title': t('Sifariş sənədi', 'Документ заказа', 'Sipariş belgesi'),
  'documents.order.number': t('Sifariş №', 'Заказ №', 'Sipariş no'),
  'documents.order.date': t('Tarix', 'Дата', 'Tarih'),
  'documents.order.seller': t('Satıcı', 'Продавец', 'Satıcı'),
  'documents.order.buyer': t('Alıcı', 'Покупатель', 'Alıcı'),
  'documents.order.voen': t('VÖEN', 'ИНН (VÖEN)', 'VÖEN'),
  'documents.order.delivery_address': t('Çatdırılma ünvanı', 'Адрес доставки', 'Teslimat adresi'),
  'documents.order.branch': t('Filial', 'Филиал', 'Şube'),
  'documents.order.col.no': t('№', '№', 'No'),
  'documents.order.col.name': t('Məhsul', 'Товар', 'Ürün'),
  'documents.order.col.unit': t('Vahid', 'Ед.', 'Birim'),
  'documents.order.col.qty': t('Miqdar', 'Кол-во', 'Miktar'),
  'documents.order.col.unit_price': t('Vahid qiyməti', 'Цена за ед.', 'Birim fiyat'),
  'documents.order.col.discount': t('Endirim', 'Скидка', 'İndirim'),
  'documents.order.col.amount': t('Məbləğ', 'Сумма', 'Tutar'),
  'documents.order.lot': t('Partiya', 'Партия', 'Lot'),
  'documents.order.expiry': t('Son istifadə', 'Годен до', 'Son kullanma'),
  'documents.order.vat_included': t(
    'Qiymətlərə ƏDV daxildir',
    'Цены включают НДС',
    'Fiyatlara KDV dahildir',
  ),
  'documents.order.vat_excluded': t(
    'Qiymətlərə ƏDV daxil deyil',
    'Цены без НДС',
    'Fiyatlara KDV dahil değildir',
  ),
  'documents.order.subtotal': t('ƏDV-siz cəm', 'Итого без НДС', 'KDV hariç toplam'),
  'documents.order.discount_total': t('Endirim', 'Скидка', 'İndirim'),
  'documents.order.vat_total': t('ƏDV', 'НДС', 'KDV'),
  'documents.order.total': t('Yekun', 'Итого', 'Genel toplam'),
  // US-044 AC3.
  'documents.order.not_tax_invoice': t(
    'Bu sənəd vergi hesab-fakturası deyil.',
    'Данный документ не является налоговым счётом-фактурой.',
    'Bu belge vergi faturası değildir.',
  ),
  'documents.order.page': t('Səhifə', 'Страница', 'Sayfa'),
  // F5.8 (#119, Mimar E3): önce onaylanıp sonra iptal edilen siparişin belgesindeki bant.
  'documents.order.cancelled': t('LƏĞV EDİLİB', 'ОТМЕНЁН', 'İPTAL EDİLDİ'),
} as const satisfies Readonly<Record<string, ErrorMessageText>>;

export type DocumentMessageKey = keyof typeof DOCUMENT_MESSAGES;

/**
 * Ekstre PDF metinleri (F5.8, US-052 AC1; V15). Ayrı sözlük: ekstre modeli yalnız bu anahtarları
 * taşır (içerik özeti sipariş belgesi metinlerine bağlı değil). Taslak AI; az/ru/tr onayı bekliyor.
 */
export const STATEMENT_MESSAGES = {
  'documents.statement.title': t('Hesab ekstresi', 'Выписка по счёту', 'Hesap ekstresi'),
  'documents.statement.period': t('Dövr', 'Период', 'Dönem'),
  'documents.statement.seller': t('Satıcı', 'Продавец', 'Satıcı'),
  'documents.statement.buyer': t('Alıcı', 'Покупатель', 'Alıcı'),
  'documents.statement.voen': t('VÖEN', 'ИНН (VÖEN)', 'VÖEN'),
  'documents.statement.currency': t('Valyuta', 'Валюта', 'Para birimi'),
  'documents.statement.opening': t(
    'Dövrün əvvəlinə qalıq',
    'Остаток на начало периода',
    'Dönem başı devir',
  ),
  'documents.statement.closing': t(
    'Dövrün sonuna qalıq',
    'Остаток на конец периода',
    'Dönem sonu bakiye',
  ),
  'documents.statement.turnover': t('Dövriyyə', 'Обороты', 'Dönem toplamı'),
  'documents.statement.col.date': t('Tarix', 'Дата', 'Tarih'),
  'documents.statement.col.description': t('Əməliyyat', 'Операция', 'İşlem'),
  'documents.statement.col.debit': t('Borc', 'Дебет', 'Borç'),
  'documents.statement.col.credit': t('Ödəniş', 'Кредит', 'Alacak'),
  'documents.statement.col.balance': t('Qalıq', 'Остаток', 'Bakiye'),
  'documents.statement.type.order_delivered': t(
    'Çatdırılmış sifariş',
    'Доставленный заказ',
    'Teslim edilen sipariş',
  ),
  'documents.statement.type.payment': t('Ödəniş', 'Оплата', 'Tahsilat'),
  'documents.statement.type.adjustment': t('Düzəliş', 'Корректировка', 'Düzeltme'),
  'documents.statement.type.reversal': t('Ləğv qeydi', 'Сторно', 'Ters kayıt'),
  'documents.statement.type.opening_balance': t(
    'Açılış qalığı',
    'Начальный остаток',
    'Açılış bakiyesi',
  ),
  'documents.statement.order': t('Sifariş №', 'Заказ №', 'Sipariş no'),
  'documents.statement.no_entries': t(
    'Bu dövrdə əməliyyat yoxdur.',
    'За период операций нет.',
    'Bu dönemde hareket yok.',
  ),
  'documents.statement.balance_note': t(
    'Müsbət qalıq alıcının satıcıya borcunu, mənfi qalıq avansı göstərir.',
    'Положительный остаток означает долг покупателя продавцу, отрицательный — аванс.',
    'Artı bakiye alıcının satıcıya borcunu, eksi bakiye avansı gösterir.',
  ),
  // V15: bilgi amaçlıdır notu (ADR-0017 m.2 ibaresi gerekmez ama eklenir).
  'documents.statement.info_only': t(
    'Bu ekstre məlumat xarakterlidir və vergi hesab-fakturası deyil.',
    'Выписка носит информационный характер и не является налоговым счётом-фактурой.',
    'Bu ekstre bilgi amaçlıdır, vergi faturası değildir.',
  ),
  'documents.statement.page': t('Səhifə', 'Страница', 'Sayfa'),
} as const satisfies Readonly<Record<string, ErrorMessageText>>;

export type StatementMessageKey = keyof typeof STATEMENT_MESSAGES;
