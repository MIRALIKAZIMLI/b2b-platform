// Ürün arama indeksi işleri (F3.12a2, ADR-0011). `catalog` kuyruğunda: outbox olayı ürünün
// belgelerini yeniler; `catalog.search_reindex` gece tam yeniden indekslemedir.
import { z } from 'zod';
import type { Tx } from '../../../core/db';
import type { OutboxWriter } from '../../../core/outbox';

export const PRODUCT_SEARCH_CHANGED_EVENT = 'product.search_changed';

/** Gece tam yeniden indeksleme işinin adı ve zamanlayıcı kimliği. */
export const PRODUCT_SEARCH_REINDEX_JOB = 'catalog.search_reindex';

/** Kilit: worker işi ve `search:reindex` komutu aynı anda çalışmaz (ADR-0011 §4). */
export const PRODUCT_SEARCH_REINDEX_LOCK_KEY = 'lock:catalog:search_reindex';

/** Kilit tutulurken yenilenen ürünlerin kimlikleri (Müfettiş 15 M1 kalıbı). */
export const PRODUCT_SEARCH_REINDEX_DIRTY_KEY = 'catalog:search_reindex:dirty';

export const productSearchChangedJobSchema = z.object({
  payload: z.object({ productId: z.uuid() }).loose(),
});

/** Ürünün arama belgesi yeniden okunacak (ürün işlemiyle aynı işlemde). */
export async function writeProductSearchChanged(
  outbox: Pick<OutboxWriter, 'write'>,
  tx: Tx,
  sellerId: string,
  productId: string,
): Promise<void> {
  await outbox.write(tx, {
    type: PRODUCT_SEARCH_CHANGED_EVENT,
    aggregateType: 'product',
    aggregateId: productId,
    businessIds: [sellerId],
    payload: { productId },
  });
}
