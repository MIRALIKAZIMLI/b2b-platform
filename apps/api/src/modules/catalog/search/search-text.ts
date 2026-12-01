// Arama metni katlama (F3.12a2, US-032 AC3): Kiril harfler Azerbaycan Latin karşılığına çevrilir.
// İndeks belgesi ve kullanıcının sorgusu aynı fonksiyondan geçer; böylece "шампунь" ile "şampun"
// aynı biçime iner ve eş anlamlı listesi gerekmez. Latin harfler (az, tr) olduğu gibi kalır; büyük
// küçük harf ve aksan farkını Meilisearch kendisi giderir.

/**
 * Rusça ve Azerbaycan Kiril harfleri → Azerbaycan Latin (küçük harf). Rusçadaki `г` = g, `х` = x
 * (Azerbaycan yazımı: "кофе" → "kofe", "хлеб" → "xleb"). Yumuşaklık/sertlik işaretleri düşer.
 */
const CYRILLIC_TO_LATIN: Readonly<Record<string, string>> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ё: 'yo',
  ж: 'j',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'x',
  ц: 'ts',
  ч: 'ç',
  ш: 'ş',
  щ: 'şç',
  ъ: '',
  ы: 'ı',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
  // Azerbaycan Kiril'ine özgü harfler.
  ә: 'ə',
  ғ: 'ğ',
  ҝ: 'g',
  ҹ: 'c',
  ј: 'y',
  ө: 'ö',
  ү: 'ü',
  һ: 'h',
};

const CYRILLIC = /[Ѐ-ӿ]/u;

/** Metindeki Kiril harfleri Latin'e çevirir; Kiril yoksa metni olduğu gibi döner. */
export function foldSearchText(text: string): string {
  if (!CYRILLIC.test(text)) return text;
  let out = '';
  for (const char of text) {
    const lower = char.toLowerCase();
    const mapped = CYRILLIC_TO_LATIN[lower];
    out += mapped ?? char;
  }
  return out;
}
