// Çift tıklamada tek istek (F5.6b-AC3). React'in `isPending`'i bir sonraki çizimde gelir; aynı karede
// iki tıklama ikinci isteği de başlatabilir. Bu kilit eşzamanlı: iş `release` çağırana kadar yeni
// çağrı yok sayılır. Sunucu tarafında aynı `Idempotency-Key` ikinci savunmadır. Hata, mutasyonun
// kendi durumunda kalır (burada yutulmaz): çağıran `onSettled: release` verir.
export interface SubmitOnce {
  /** İş başladıysa `true`; zaten koşan bir iş varsa `false` (başlatılmadı). */
  run(start: (release: () => void) => void): boolean;
  readonly busy: boolean;
}

export function createSubmitOnce(): SubmitOnce {
  let running = false;
  return {
    run(start) {
      if (running) return false;
      running = true;
      start(() => {
        running = false;
      });
      return true;
    },
    get busy() {
      return running;
    },
  };
}
