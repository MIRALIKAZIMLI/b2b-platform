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
} as const satisfies Readonly<Record<string, ErrorMessageText>>;

export type DocumentMessageKey = keyof typeof DOCUMENT_MESSAGES;
