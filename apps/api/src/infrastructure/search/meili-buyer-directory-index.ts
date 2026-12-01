// Meilisearch `buyer_directory` indeksi (F2.11a, ADR-0011). Ortak işlemler `MeiliIndexStore`'da.
import type { Settings } from 'meilisearch';
import type { Clock } from '../../core/clock';
import {
  type BuyerDirectoryDocument,
  type BuyerDirectoryHits,
  BuyerDirectoryIndex,
  type BuyerDirectorySearch,
  type BuyerDirectoryWriter,
} from '../../core/ports/buyer-directory-index';
import { type MeiliOptions, MeiliIndexStore, quotedId } from './meili-index-store';

export type { MeiliOptions } from './meili-index-store';

export const BUYER_DIRECTORY_INDEX_UID = 'buyer_directory';

/**
 * Arama ve filtre ayarları. Aranabilir yalnızca ünvan (telefon/VÖEN tam eşleşmesi indeksten
 * değil, D fonksiyonundan yapılır; US-020 AC2 kısmi eşleşme yok). Filtre: şehir/rayon, faaliyet
 * alanı, doğrulanmış (US-019 AC1).
 */
export const BUYER_DIRECTORY_SETTINGS: Settings = {
  searchableAttributes: ['legalName'],
  filterableAttributes: ['regionId', 'cityId', 'activityTypeId', 'verified'],
  // F2.18 (US-015 AC2): doğrulanmış perakendeci üstte. `verifiedRank` (1/0) yalnız indekste.
  // Sorgusuz listede önce rozet, sonra ünvan; aramada metin uygunluğu önce gelir, eşit uygunlukta
  // rozet üstte (varsayılan sıralama kuralları; VARSAYIM, PR'da).
  sortableAttributes: ['verifiedRank', 'legalName'],
  displayedAttributes: ['*'],
};

/** İndekse yazılan belge: port belgesi + sıralama alanı (F2.18). */
type IndexedDocument = BuyerDirectoryDocument & { readonly verifiedRank: 0 | 1 };

function toIndexed(document: BuyerDirectoryDocument): IndexedDocument {
  return { ...document, verifiedRank: document.verified ? 1 : 0 };
}

/** US-015 AC2: doğrulanmışlar üstte; sorgusuz listede sonra ünvan sırası. */
export function buyerDirectorySort(q: string | undefined): string[] {
  return q === undefined ? ['verifiedRank:desc', 'legalName:asc'] : ['verifiedRank:desc'];
}

/** `BuyerDirectorySearch` → Meilisearch filtre ifadeleri (dizi elemanları VE ile bağlanır). */
export function buyerDirectoryFilter(query: BuyerDirectorySearch): string[] {
  const filters = query.regionGroups.map((group) => {
    const list = group.map(quotedId).join(', ');
    return `(regionId IN [${list}] OR cityId IN [${list}])`;
  });
  if (query.activityTypeId !== undefined) {
    filters.push(`activityTypeId = ${quotedId(query.activityTypeId)}`);
  }
  if (query.verified !== undefined) filters.push(`verified = ${String(query.verified)}`);
  return filters;
}

export class MeiliBuyerDirectoryIndex extends BuyerDirectoryIndex {
  private readonly store: MeiliIndexStore<IndexedDocument>;

  constructor(options: MeiliOptions, clock: Clock) {
    super();
    this.store = new MeiliIndexStore(
      options,
      BUYER_DIRECTORY_INDEX_UID,
      BUYER_DIRECTORY_SETTINGS,
      clock,
    );
  }

  get uid(): string {
    return this.store.uid;
  }

  async search(query: BuyerDirectorySearch): Promise<BuyerDirectoryHits> {
    if (query.regionGroups.some((group) => group.length === 0)) return { ids: [], hasMore: false };
    return await this.store.searchIds(query.q ?? '', {
      filter: buyerDirectoryFilter(query),
      offset: query.offset,
      limit: query.limit,
      sort: buyerDirectorySort(query.q),
    });
  }

  async upsert(documents: readonly BuyerDirectoryDocument[]): Promise<void> {
    await this.store.upsert(documents.map(toIndexed));
  }

  async remove(ids: readonly string[]): Promise<void> {
    await this.store.remove(ids);
  }

  async rebuild(fill: (write: BuyerDirectoryWriter) => Promise<void>): Promise<void> {
    await this.store.rebuild((write) => fill((documents) => write(documents.map(toIndexed))));
  }
}
