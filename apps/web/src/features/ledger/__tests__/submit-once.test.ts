// F5.6b-AC3: açılış / düzeltme penceresinde çift tıklama tek istek gönderir.
import { describe, expect, it } from 'vitest';
import { createSubmitOnce } from '../submit-once';

describe('F5.6b-AC3 çift tıklama', () => {
  it('F5.6b-AC3 aynı karede iki tıklama → tek istek; iş bitince yeniden gönderilebilir', () => {
    const lock = createSubmitOnce();
    let calls = 0;
    let release: () => void = () => undefined;
    const start = (done: () => void) => {
      calls += 1;
      release = done;
    };
    expect(lock.run(start)).toBe(true);
    expect(lock.run(start)).toBe(false);
    expect(lock.busy).toBe(true);
    expect(calls).toBe(1);
    // Hata ya da başarı: mutasyonun onSettled'ı kilidi açar.
    release();
    expect(lock.busy).toBe(false);
    expect(lock.run(start)).toBe(true);
    expect(calls).toBe(2);
  });
});
