import { describe, expect, it } from 'vitest';
import { parsePhoneE164 } from '../../src/modules/identity/phone';
import { randomTestPhone } from '../users';

describe('F4.9 test telefonu üreticisi', () => {
  it('F4.9-AC4 randomTestPhone 10.000 çağrıda tekrar yok', () => {
    const phones = Array.from({ length: 10_000 }, () => randomTestPhone());
    expect(new Set(phones).size).toBe(10_000);
  });

  it('F4.9-AC4 üretilen numara geçerli Azerbaycan mobil numarası (E.164)', () => {
    const phone = randomTestPhone();
    expect(phone).toMatch(/^\+99450\d{7}$/);
    expect(parsePhoneE164(phone)).toMatchObject({ e164: phone });
  });
});
