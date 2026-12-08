// Şube sepeti sorguları — mobil (F4.1c). `PUT` güncel sepeti döner: önbellek doğrudan onunla değişir.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { mobileApi } from '../../lib/session';
import { createIdempotencyKey } from '@b2b/shared';
import {
  approveCart,
  fetchCart,
  putCartItem,
  returnCart,
  type SetCartItemInput,
  submitCart,
} from './api';
import { cartErrorCode, withLineError, withPending } from './cart-state';

interface EditInput extends SetCartItemInput {
  readonly businessId: string;
  readonly branchId: string;
}

export const CART_KEY = ['cart'] as const;

const cartKey = (businessId: string | undefined, branchId: string | undefined) =>
  [...CART_KEY, businessId ?? null, branchId ?? null] as const;

export function useCart(businessId: string | undefined, branchId: string | undefined) {
  return useQuery({
    queryKey: cartKey(businessId, branchId),
    enabled: businessId !== undefined && branchId !== undefined,
    retry: false,
    queryFn: () => fetchCart(mobileApi().client, businessId ?? '', branchId ?? ''),
  });
}

/**
 * Satır ekle / miktar değiştir / sil. Bekleme ve hata ambalaj başınadır (Müfettiş #107 notu:
 * çoklu satırda gösterge satır bazlı): bir satırın isteği sürerken diğer satırlar kullanılabilir.
 * Aynı anda birden çok istek olduysa yanıtların sırası garanti olmadığından sonuncusu bitince sepet
 * sunucudan yeniden okunur. Şube değişince bekleme ve hatalar sıfırlanır.
 */
export function useCartEditor(businessId: string | undefined, branchId: string | undefined) {
  const client = useQueryClient();
  const [pending, setPending] = useState<ReadonlySet<string>>(() => new Set());
  const [errors, setErrors] = useState<ReadonlyMap<string, string>>(() => new Map());
  const inFlight = useRef(0);
  const overlapped = useRef(false);
  const current = useRef(branchId);

  useEffect(() => {
    current.current = branchId;
    setPending(new Set());
    setErrors(new Map());
  }, [businessId, branchId]);

  const { mutate } = useMutation({
    // Şube ve işletme değişkenlerde taşınır: geç gelen yanıt yeni şubenin önbelleğine yazılmaz.
    mutationFn: (input: EditInput) =>
      putCartItem(mobileApi().client, input.businessId, input.branchId, input),
    onMutate: (input) => {
      inFlight.current += 1;
      if (inFlight.current > 1) overlapped.current = true;
      setPending((set) => withPending(set, input.packagingId, true));
      setErrors((map) => withLineError(map, input.packagingId, null));
    },
    onSuccess: (cart, input) => {
      client.setQueryData(cartKey(input.businessId, input.branchId), cart);
    },
    onError: (error, input) => {
      if (input.branchId !== current.current) return;
      setErrors((map) => withLineError(map, input.packagingId, cartErrorCode(error)));
    },
    onSettled: async (_data, _error, input) => {
      const key = cartKey(input.businessId, input.branchId);
      setPending((set) => withPending(set, input.packagingId, false));
      inFlight.current -= 1;
      if (inFlight.current === 0 && overlapped.current) {
        overlapped.current = false;
        await client.invalidateQueries({ queryKey: key });
      }
    },
  });

  const change = useCallback(
    (packagingId: string, qty: string) => {
      if (businessId === undefined || branchId === undefined) return;
      mutate({ businessId, branchId, packagingId, qty });
    },
    [mutate, businessId, branchId],
  );

  return { change, pending, errors };
}

/**
 * F4.2b: gönder / onayla / geri gönder. `Idempotency-Key` her dokunuşta yeni (istek sürerken
 * düğmeler kilitli; R55). Sonuçta sepet sunucudan yeniden okunur.
 */
export function useCartSubmit(businessId: string | undefined, branchId: string | undefined) {
  const client = useQueryClient();
  const key = cartKey(businessId, branchId);
  const refresh = async () => {
    await client.invalidateQueries({ queryKey: key });
  };
  const submit = useMutation({
    mutationFn: () =>
      submitCart(
        mobileApi().client,
        businessId ?? '',
        branchId ?? '',
        createIdempotencyKey('cart'),
      ),
    onSettled: refresh,
  });
  const approve = useMutation({
    mutationFn: () =>
      approveCart(
        mobileApi().client,
        businessId ?? '',
        branchId ?? '',
        createIdempotencyKey('cart'),
      ),
    onSettled: refresh,
  });
  const giveBack = useMutation({
    mutationFn: (note: string) =>
      returnCart(mobileApi().client, businessId ?? '', branchId ?? '', note),
    onSuccess: (cart) => {
      client.setQueryData(key, cart);
    },
  });
  return { submit, approve, giveBack };
}
