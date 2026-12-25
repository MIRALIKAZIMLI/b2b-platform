// Çevrimdışı kuyruğun uygulamadaki bağlantısı (F5.2b): tek kuyruk örneği, gerçek taşıyıcı, kök
// yerleşimdeki görünmez çalıştırıcı ve ekran kancaları.
// Tetikler: oturum açılışı (kullanıcı belli olunca), uygulama öne gelişi (`AppState` `active`),
// teslimat ekranı odağı ve yeni kayıt (`kickDeliveryQueue`). Geçici hatadan sonra artan bekleme
// (`nextRetryDelay`, yalnız uygulama açıkken). Başarılı gönderimde teslimat ve sipariş listeleri
// sunucudan yenilenir.
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, AppState } from 'react-native';
import { mobileApi, useLogout, useMe, useSession } from '../../lib/session';
import { useActiveBusinessId } from '../shell/use-shell';
import { markDelivered, markFailed, uploadDeliveryPhoto } from './api';
import {
  DeliveryQueue,
  type DeliveryTransport,
  deliveredBodyOf,
  failedBodyOf,
  type FlushResult,
  nextRetryDelay,
  PhotoMissingError,
  type QueueRecord,
} from './offline-queue';
import { MY_DELIVERIES_KEY } from './queries';
import { fileQueueStorage, photoFileExists, putPhotoFile } from './queue-storage';

const liveTransport: DeliveryTransport = {
  async uploadPhoto(businessId, photo) {
    if (!photoFileExists(photo.path)) throw new PhotoMissingError();
    return await uploadDeliveryPhoto(mobileApi().client, businessId, photo, putPhotoFile);
  },
  async delivered(record, photoFileId) {
    await markDelivered(
      mobileApi().client,
      record.businessId,
      record.deliveryId,
      record.idempotencyKey,
      deliveredBodyOf(record, photoFileId),
    );
  },
  async failed(record) {
    await markFailed(
      mobileApi().client,
      record.businessId,
      record.deliveryId,
      record.idempotencyKey,
      failedBodyOf(record),
    );
  },
};

let instance: DeliveryQueue | undefined;

export function deliveryQueue(): DeliveryQueue {
  // Cihaz saati: kuyruğun "dokunma anı" istemci zamanıdır (sunucu V5 ile denetler).
  instance ??= new DeliveryQueue({
    storage: fileQueueStorage,
    transport: liveTransport,
    now: () => new Date(),
  });
  return instance;
}

/** Çıkış ve oturum düşmesi: cihazdaki tüm kayıtlar ve fotoğraflar silinir (F5.2b-AC5). */
export async function clearDeliveryQueue(): Promise<void> {
  await deliveryQueue().clear();
}

/**
 * Silme hatası çağırana gitmez (`false`): çıkış yine yapılır, klasör bir sonraki çıkışta yeniden
 * silinir. Ayrıntı loglanmaz.
 */
export function clearDeliveryQueueQuietly(): Promise<boolean> {
  return clearDeliveryQueue().then(
    () => true,
    () => false,
  );
}

const EMPTY_FLUSH: FlushResult = { sent: 0, sentRecords: [], waiting: false };
let kick: (() => Promise<FlushResult>) | undefined;

/** Hemen gönderimi dener (yeni kayıt, ekran odağı). Çalıştırıcı yoksa boş sonuç. */
export async function kickDeliveryQueue(): Promise<FlushResult> {
  return kick === undefined ? EMPTY_FLUSH : await kick();
}

/** Kök yerleşimde: oturum açık ve kullanıcı belliyken kuyruğu gönderir. */
export function DeliveryQueueRunner() {
  const session = useSession();
  const hasSession = session.data === true;
  const me = useMe(hasSession, useActiveBusinessId());
  const userId = hasSession ? me.data?.id : undefined;
  const queryClient = useQueryClient();

  useEffect(() => {
    if (userId === undefined) return undefined;
    let failures = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    const run = async (): Promise<FlushResult> => {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
      let result: FlushResult;
      try {
        result = await deliveryQueue().flush(userId);
      } catch {
        // Depo okunamadı vb.: bekleyen sayılır, artan aralıkla yeniden denenir (ayrıntı loglanmaz).
        result = { ...EMPTY_FLUSH, waiting: true };
      }
      if (stopped) return result;
      if (result.sent > 0) {
        await queryClient.invalidateQueries({ queryKey: MY_DELIVERIES_KEY });
        await queryClient.invalidateQueries({ queryKey: ['orders'] });
      }
      if (result.waiting) {
        failures += 1;
        timer = setTimeout(() => {
          void run();
        }, nextRetryDelay(failures));
      } else {
        failures = 0;
      }
      return result;
    };

    kick = run;
    void run();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void run();
    });
    return () => {
      stopped = true;
      if (timer !== undefined) clearTimeout(timer);
      if (kick === run) kick = undefined;
      subscription.remove();
    };
  }, [userId, queryClient]);

  return null;
}

/** Bu kullanıcının kuyruk kayıtları; kuyruk değişince yenilenir. */
export function useQueueRecords(userId: string | undefined): readonly QueueRecord[] {
  const [records, setRecords] = useState<readonly QueueRecord[]>([]);
  useEffect(() => {
    if (userId === undefined) {
      setRecords([]);
      return undefined;
    }
    let active = true;
    const load = () => {
      deliveryQueue()
        .records(userId)
        .then(
          (next) => {
            if (active) setRecords(next);
          },
          () => {
            // Okunamayan depo: liste boş görünür; gönderici ayrıca yeniden dener.
            if (active) setRecords([]);
          },
        );
    };
    load();
    const unsubscribe = deliveryQueue().subscribe(load);
    return () => {
      active = false;
      unsubscribe();
    };
  }, [userId]);
  return records;
}

/**
 * Çıkış (F5.2b-AC5; Mimar onayı): cihazda gönderilmemiş kayıt varsa önce uyarı ("N kayıt silinecek");
 * onaylanınca kuyruk ve fotoğraflar silinir, sonra oturum kapanır. Kayıt yoksa doğrudan çıkış.
 */
export function useLogoutClearingQueue(userId: string | undefined) {
  const { t } = useTranslation();
  const logout = useLogout();
  const run = () => {
    void clearDeliveryQueueQuietly().then(() => {
      logout.mutate();
    });
  };
  const start = async () => {
    let count: number;
    try {
      count =
        userId === undefined
          ? 0
          : (await deliveryQueue().records(userId)).filter((r) => r.state === 'pending').length;
    } catch {
      // Depo okunamadı: uyarısız çıkış (silme yine denenir).
      count = 0;
    }
    if (count === 0) {
      run();
      return;
    }
    Alert.alert(t('deliveries.logout.title'), t('deliveries.logout.body', { count }), [
      { text: t('deliveries.mobile.confirm_cancel'), style: 'cancel' },
      { text: t('deliveries.logout.confirm'), style: 'destructive', onPress: run },
    ]);
  };
  return {
    isPending: logout.isPending,
    start: () => {
      void start();
    },
  };
}
