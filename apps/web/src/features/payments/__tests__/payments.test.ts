// F5.7b-AC3: karar ve "Teslim aldım" pencerelerinde çift tıklama tek istek; 409 → bilgi.
import { describe, expect, it } from 'vitest';
import { ApiError } from '../../admin-sellers/api';
import { createSubmitOnce } from '../../ledger/submit-once';
import { type DecisionHandlers, submitDecision } from '../submit-decision';

function harness() {
  const lock = createSubmitOnce();
  const calls: DecisionHandlers[] = [];
  const events: string[] = [];
  const send = () =>
    submitDecision(
      lock,
      (handlers) => {
        calls.push(handlers);
      },
      {
        onDone: () => events.push('done'),
        onAlreadyDecided: () => events.push('already'),
      },
    );
  return { lock, calls, events, send };
}

describe('F5.7b-AC3 karar gönderimi', () => {
  it('F5.7b-AC3 aynı karede iki tıklama → tek istek; bitince kilit açılır', () => {
    const h = harness();
    expect(h.send()).toBe(true);
    expect(h.send()).toBe(false);
    expect(h.calls).toHaveLength(1);
    h.calls[0]?.onSuccess();
    h.calls[0]?.onSettled();
    expect(h.events).toEqual(['done']);
    expect(h.lock.busy).toBe(false);
  });

  it('F5.7b-AC3 409 INVALID_STATE_TRANSITION → "başkası karar verdi" bilgisi; diğer hata pencerede kalır', () => {
    const h = harness();
    h.send();
    h.calls[0]?.onError(new ApiError({ code: 'INVALID_STATE_TRANSITION' }, 409));
    h.calls[0]?.onSettled();
    expect(h.events).toEqual(['already']);
    h.send();
    h.calls[1]?.onError(new ApiError({ code: 'FORBIDDEN' }, 403));
    h.calls[1]?.onSettled();
    expect(h.events).toEqual(['already']);
    expect(h.calls).toHaveLength(2);
  });
});
