// Meilisearch indeksi ortak işlemleri (F2.11a, F3.12a2; ADR-0011): indeksi ayarlarıyla açma, belge
// yazma/silme, kesintisiz yeniden kurma (geçici indeks + takas) ve yalnız kimlik dönen arama. Her
// yazma Meilisearch görevinin bitmesini bekler; görev başarısızsa hata fırlatır (iş yeniden denenir).
import {
  Meilisearch,
  MeilisearchApiError,
  type SearchParams,
  type Settings,
  type Task,
} from 'meilisearch';
import type { Clock } from '../../core/clock';

export interface MeiliOptions {
  readonly url: string;
  readonly apiKey?: string;
  /** İndeks adı öneki (testlerde rastgele); boşsa yalnız indeksin kendi adı. */
  readonly indexPrefix?: string;
}

/** Arama sonucu: yalnız kimlikler (alanlar veritabanından taze okunur). */
export interface MeiliIdHits {
  readonly ids: readonly string[];
  readonly hasMore: boolean;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Filtre değeri yalnız UUID; tırnaklı yazılır (filtre ifadesine kullanıcı metni girmez). */
export function quotedId(id: string): string {
  if (!UUID.test(id)) throw new Error('meilisearch filtre değeri UUID değil');
  return `"${id}"`;
}

function assertSucceeded(task: Task, action: string): void {
  if (task.status !== 'succeeded') {
    // Görev hatasının kodu yeterli; belge içeriği loga/hataya girmez.
    throw new Error(`meilisearch ${action} başarısız: ${task.error?.code ?? task.status}`);
  }
}

export class MeiliIndexStore<TDocument extends { readonly id: string }> {
  private readonly client: Meilisearch;
  readonly uid: string;
  private settingsApplied = false;

  constructor(
    options: MeiliOptions,
    indexUid: string,
    private readonly settings: Settings,
    private readonly clock: Clock,
  ) {
    this.client = new Meilisearch({
      host: options.url,
      ...(options.apiKey === undefined ? {} : { apiKey: options.apiKey }),
    });
    this.uid = `${options.indexPrefix ?? ''}${indexUid}`;
  }

  /**
   * `limit + 1` kayıt ister, `hasMore` buradan çıkar. İndeks henüz açılmadıysa boş sonuç.
   * `attributesToRetrieve` yalnız `id`.
   */
  async searchIds(
    q: string,
    params: Omit<SearchParams, 'limit' | 'attributesToRetrieve'> & { readonly limit: number },
  ): Promise<MeiliIdHits> {
    try {
      const result = await this.client
        .index<TDocument>(this.uid)
        .search(q, { ...params, limit: params.limit + 1, attributesToRetrieve: ['id'] });
      const ids = result.hits.map((hit) => hit.id);
      return { ids: ids.slice(0, params.limit), hasMore: ids.length > params.limit };
    } catch (error) {
      if (error instanceof MeilisearchApiError && error.cause?.code === 'index_not_found') {
        return { ids: [], hasMore: false };
      }
      throw error;
    }
  }

  async upsert(documents: readonly TDocument[]): Promise<void> {
    if (documents.length === 0) return;
    await this.ensureLiveIndex();
    await this.addTo(this.uid, documents);
  }

  async remove(ids: readonly string[]): Promise<void> {
    if (ids.length === 0) return;
    await this.ensureLiveIndex();
    const task = await this.client
      .index(this.uid)
      .deleteDocuments([...ids])
      .waitTask();
    assertSucceeded(task, 'deleteDocuments');
  }

  /**
   * Boş bir geçici indeks açar, `fill` ile doldurur ve canlı indeksle takas eder (kesintisiz).
   * `fill` hata verirse canlı indeks değişmez, geçici indeks silinir.
   */
  async rebuild(
    fill: (write: (documents: readonly TDocument[]) => Promise<void>) => Promise<void>,
  ): Promise<void> {
    await this.ensureLiveIndex();
    const tmp = `${this.uid}__rebuild_${String(this.clock.now().getTime())}`;
    await this.createWithSettings(tmp);
    try {
      await fill((documents) => this.addTo(tmp, documents));
      const swap = await this.client
        .swapIndexes([{ indexes: [this.uid, tmp], rename: false }])
        .waitTask();
      assertSucceeded(swap, 'swapIndexes');
    } finally {
      // Takastan sonra `tmp` eski canlı belgeleri taşır; hata olduysa yarım indekstir. İkisi de silinir.
      const drop = await this.client.deleteIndex(tmp).waitTask();
      assertSucceeded(drop, 'deleteIndex');
    }
  }

  private async addTo(uid: string, documents: readonly TDocument[]): Promise<void> {
    if (documents.length === 0) return;
    const task = await this.client
      .index<TDocument>(uid)
      .addDocuments([...documents], { primaryKey: 'id' })
      .waitTask();
    assertSucceeded(task, 'addDocuments');
  }

  /** Canlı indeks yoksa açılır; ayarlar süreç başına bir kez uygulanır (idempotent). */
  private async ensureLiveIndex(): Promise<void> {
    if (this.settingsApplied) return;
    await this.createWithSettings(this.uid);
    this.settingsApplied = true;
  }

  private async createWithSettings(uid: string): Promise<void> {
    const created = await this.client.createIndex(uid, { primaryKey: 'id' }).waitTask();
    if (created.status !== 'succeeded' && created.error?.code !== 'index_already_exists') {
      assertSucceeded(created, 'createIndex');
    }
    const settings = await this.client.index(uid).updateSettings(this.settings).waitTask();
    assertSucceeded(settings, 'updateSettings');
  }
}
