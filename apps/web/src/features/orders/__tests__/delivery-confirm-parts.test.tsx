// F5.3b teslim kanıtı, onay kartı ve itiraz kartı render testleri (US-048 AC5; F5.3b-AC3).
// Sayfa akışı E2E-07. Çeviri anahtarı metnin yerine basılır; kalan süre parametreleri görünür.
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Order } from '../api';
import {
  AutoConfirmedBadge,
  DeliveryConfirmCard,
  OrderDisputeCard,
  OrderProofCard,
} from '../delivery-confirm-parts';

const messages = {
  orders: {
    confirm: {
      title: 'Çatdırılma təsdiqi',
      time_left: 'Qalıb: {hours} saat {minutes} dəq',
      expired: 'Müddət bitib',
      auto_note: 'Cavab verməsəniz təsdiqlənmiş sayılır',
      conflict: 'Vəziyyət dəyişib',
      action: 'Qəbul etdim',
      auto_confirmed: 'Avtomatik təsdiqlənib',
    },
    dispute: { action: 'Etiraz et', type: { damaged: 'Zədəli' } },
    dispute_card: {
      title: 'Etiraz',
      status: { open: 'Açıq', accepted: 'Qəbul edilib', rejected: 'Rədd edilib' },
      opened_at: 'Açılıb',
    },
    resolve: {
      action: 'Etirazı həll et',
      title: 'Etirazı həll et',
      body: 'Qərarı seçin',
      decision_label: 'Qərar',
      decision: { accept: 'Qəbul et', reject: 'Rədd et' },
      decision_hint: { accept: 'Azaldın', reject: 'Dəyişmir' },
      note_label: 'Alıcıya qeyd',
      note_title: 'Satıcının cavabı',
      resolved_at: 'Həll edilib:',
      next: 'Davam et',
      cancel: 'İmtina',
    },
    proof: {
      title: 'Sübut',
      delivered_at: 'Vaxt',
      distance: 'Məsafə',
      meters: '{meters} m',
      location_mismatch: 'Məkan uyğun gəlmir',
      no_photo: 'Foto yoxdur',
      photo_alt: 'Foto',
    },
  },
};

function wrap(node: ReactNode): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider
      locale="az"
      messages={messages}
      timeZone="Asia/Baku"
      onError={() => undefined}
      getMessageFallback={({ namespace, key }) => `${namespace ?? ''}.${key}`}
    >
      {node}
    </NextIntlClientProvider>,
  );
}

const NOW = new Date('2026-12-25T10:00:00.000Z');

function order(overrides: Partial<Order> = {}): Order {
  return {
    id: 'o1',
    number: '2026-000001',
    status: 'delivered_pending_confirmation',
    autoConfirmAt: '2026-12-27T08:30:00.000Z',
    autoConfirmed: false,
    dispute: null,
    delivery: {
      id: 'd1',
      provider: 'own_courier',
      status: 'delivered_pending',
      courierName: 'Əli',
      carrierName: null,
      trackingNo: null,
      assignedAt: '2026-12-25T07:00:00Z',
      departedAt: '2026-12-25T08:00:00Z',
      deliveredAt: '2026-12-25T09:00:00Z',
      autoConfirmAt: '2026-12-27T08:30:00.000Z',
      attemptCount: 0,
      locationMismatch: true,
      distanceM: 842,
      photoUrl: 'https://files.example/p.jpg',
    },
    ...overrides,
  } as Order;
}

const noop = () => undefined;

describe('delivery-confirm-parts', () => {
  it('US-048-AC5 kart kalan süreyi ve otomatik onay bilgisini gösterir', () => {
    const html = wrap(
      <DeliveryConfirmCard
        order={order()}
        now={NOW}
        canAct
        busy={false}
        info={false}
        error={null}
        onConfirm={noop}
        onDispute={noop}
      />,
    );
    expect(html).toContain('Qalıb: 46 saat 30 dəq');
    expect(html).toContain('order-confirm-auto-note');
    expect(html).toContain('Qəbul etdim');
    expect(html).toContain('Etiraz et');
  });

  it('US-048-AC5 süre dolduysa "bitib"; izin yoksa düğme yok; 409 bilgisi görünür', () => {
    const html = wrap(
      <DeliveryConfirmCard
        order={order({ autoConfirmAt: '2026-12-25T09:00:00.000Z' })}
        now={NOW}
        canAct={false}
        busy={false}
        info
        error={null}
        onConfirm={noop}
        onDispute={noop}
      />,
    );
    expect(html).toContain('Müddət bitib');
    expect(html).not.toContain('order-confirm-actions');
    expect(html).toContain('order-confirm-conflict');
  });

  it('F5.3b-AC3 konum uyuşmazlığı ve mesafe yalnız toptancı görünümünde', () => {
    const seller = wrap(<OrderProofCard order={order()} side="seller" formatAt={(iso) => iso} />);
    expect(seller).toContain('order-proof-mismatch');
    expect(seller).toContain('842 m');
    expect(seller).toContain('order-proof-photo');
    const buyer = wrap(<OrderProofCard order={order()} side="buyer" formatAt={(iso) => iso} />);
    expect(buyer).not.toContain('order-proof-mismatch');
    expect(buyer).not.toContain('order-proof-distance');
    expect(buyer).not.toContain('842');
    // Fotoğraf iki tarafa görünür (V7).
    expect(buyer).toContain('order-proof-photo');
  });

  it('F5.3b-AC3 teslim anı yoksa kanıt kartı yok', () => {
    const base = order();
    const html = wrap(
      <OrderProofCard
        order={{ ...base, delivery: base.delivery && { ...base.delivery, deliveredAt: null } }}
        side="seller"
        formatAt={(iso) => iso}
      />,
    );
    expect(html).toBe('');
  });

  it('US-048-AC2 itiraz kartı tür, açıklama ve durumu gösterir; çözüm düğmesi yok', () => {
    const html = wrap(
      <OrderDisputeCard
        order={order({
          status: 'disputed',
          dispute: {
            id: 'x',
            type: 'damaged',
            description: '2 qutu əzilib',
            status: 'open',
            openedAt: '2026-12-25T09:30:00Z',
            photoUrl: null,
            resolutionNote: null,
            resolvedAt: null,
          },
        })}
        formatAt={(iso) => iso}
      />,
    );
    expect(html).toContain('Zədəli');
    expect(html).toContain('2 qutu əzilib');
    expect(html).toContain('Açıq');
    expect(html).not.toContain('<button');
  });

  it('F5.4-AC8 açık itirazda yalnız çözme yetkisi olan toptancıya "İtirazı çöz" düğmesi', () => {
    const disputed = order({
      status: 'disputed',
      dispute: {
        id: 'x',
        type: 'damaged',
        description: '2 qutu əzilib',
        status: 'open',
        openedAt: '2026-12-25T09:30:00Z',
        photoUrl: null,
        resolutionNote: null,
        resolvedAt: null,
      },
    });
    const html = wrap(
      <OrderDisputeCard
        order={disputed}
        formatAt={(iso) => iso}
        canResolve
        onResolve={() => undefined}
      />,
    );
    expect(html).toContain('data-testid="order-dispute-resolve"');
    expect(html).toContain('Etirazı həll et');
  });

  it('US-048-AC4 çözülen itiraz kararı ve toptancının notunu gösterir, düğme yok', () => {
    const html = wrap(
      <OrderDisputeCard
        order={order({
          status: 'delivered',
          dispute: {
            id: 'x',
            type: 'damaged',
            description: '2 qutu əzilib',
            status: 'accepted',
            openedAt: '2026-12-25T09:30:00Z',
            photoUrl: null,
            resolutionNote: '2 qutu çıxıldı',
            resolvedAt: '2026-12-25T11:00:00Z',
          },
        })}
        formatAt={(iso) => iso}
        canResolve
      />,
    );
    expect(html).toContain('Qəbul edilib');
    expect(html).toContain('2 qutu çıxıldı');
    expect(html).toContain('Həll edilib: 2026-12-25T11:00:00Z');
    expect(html).not.toContain('order-dispute-resolve');
  });

  it('otomatik onay rozeti', () => {
    expect(wrap(<AutoConfirmedBadge />)).toContain('Avtomatik təsdiqlənib');
  });
});
