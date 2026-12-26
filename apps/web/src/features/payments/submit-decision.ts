// Karar / teslim alma gönderimi (F5.7b-AC3): çift tıklamada tek istek (`createSubmitOnce`); `409`
// (`INVALID_STATE_TRANSITION`: başkası karar verdi / nakit zaten teslim alındı) → bilgi ve pencere
// kapanır. Liste yenilemesi mutasyonun `onSettled`'ında (hata dahil). Saf: React'e bağlı değil.
import { paymentSubmitErrorTarget } from '@b2b/shared';
import { ApiError } from '../admin-sellers/api';
import type { SubmitOnce } from '../ledger/submit-once';

export interface DecisionHandlers {
  readonly onSuccess: () => void;
  readonly onError: (failure: Error) => void;
  readonly onSettled: () => void;
}

export function submitDecision(
  lock: SubmitOnce,
  mutate: (handlers: DecisionHandlers) => void,
  callbacks: { readonly onDone: () => void; readonly onAlreadyDecided: () => void },
): boolean {
  return lock.run((release) => {
    mutate({
      onSuccess: callbacks.onDone,
      onError: (failure) => {
        if (
          failure instanceof ApiError &&
          paymentSubmitErrorTarget(failure.code) === 'already_decided'
        ) {
          callbacks.onAlreadyDecided();
        }
      },
      onSettled: release,
    });
  });
}
