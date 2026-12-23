// F4.5 (US-025 AC3–AC4, R51): bağlantı iptal edilince o bağlantının toptancı onayı bekleyen
// (`submitted`) siparişleri `cancelled` olur (aktör `system`, not yok: bağlantı gerekçesi karşı
// tarafa sızmaz). `approved` ve sonrası dokunulmaz; teslim ve cari süreci sürer. İptal eden işlemin
// İÇİNDE çalışır (toptancı, perakendeci / engel veya platformun arşiv işlemi); hata iptali geri alır.
// Yazım DEFINER `connection_cancel_submitted_orders` ile (çağıran bağlantının tarafı ya da arşivdeki
// platform). Bildirim yok (K1 = A: bağlantı bildirimi zaten gider).
import { Inject, Injectable } from '@nestjs/common';
import type { Tx } from '../../core/db';
import { IdGenerator } from '../../core/id-generator';
import type {
  ConnectionCancelledEffect,
  ConnectionCancelledEvent,
  ConnectionCancelledHandler,
} from '../connections';
import { OrdersRepository } from './orders.repository';

@Injectable()
export class OrdersConnectionCancelledHandler implements ConnectionCancelledHandler {
  constructor(
    @Inject(OrdersRepository) private readonly repository: OrdersRepository,
    @Inject(IdGenerator) private readonly ids: IdGenerator,
  ) {}

  async onConnectionCancelled(
    tx: Tx,
    event: ConnectionCancelledEvent,
  ): Promise<ConnectionCancelledEffect> {
    const orderIds = await this.repository.submittedOrderIdsTx(tx, event.connectionId);
    if (orderIds.length === 0) return { cancelledOrders: 0 };
    // Eşzamanlı onaylanan sipariş DEFINER'da yeniden kilitlenip atlanır (AC4).
    const cancelled = await this.repository.cancelSubmittedForConnectionTx(tx, {
      connectionId: event.connectionId,
      orderIds,
      historyIds: orderIds.map(() => this.ids.next()),
      now: event.endedAt,
    });
    return { cancelledOrders: cancelled.length };
  }
}
