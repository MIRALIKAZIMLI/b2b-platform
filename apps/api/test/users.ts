// Entegrasyon testleri için kullanıcı satırları (F1.5a). `settings.updated_by`,
// `businesses.verified_by`, `business_capabilities.approved_by`, `entitlement_overrides.created_by`
// users FK'sı taşır; bu sütunlara yazan testler önce işlemi yapan kullanıcıyı ekler.
// Tablo sahibi `migrator` ile ve platform bağlamında yazar (users FORCE RLS).
import { randomInt } from 'node:crypto';
import { Client } from 'pg';

const PHONE_SUFFIX_SPACE = 10_000_000;

// F4.9: eskiden her çağrı 10 milyonluk aralıktan bağımsız rastgele sayı çekiyordu; bir koşuda
// binlerce kullanıcı açıldığı için (doğum günü olasılığı) `users_phone_e164_uq` ara sıra çakışıyordu.
// Şimdi her test dosyası (Vitest her dosyayı ayrı modül örneğiyle yükler) zamana bağlı bir
// başlangıçtan artan sayaçla üretir: süreç içinde 10 milyon çağrıya kadar tekrar yok. Entegrasyon
// dosyaları sırayla koştuğundan (fileParallelism: false) sonraki dosyanın başlangıcı (ms × 10)
// öncekinin kullandığı aralığın ötesindedir; aralık ~16 dakikada bir döner, bir CI parçası daha kısa.
let nextPhoneSuffix = (Date.now() * 10 + randomInt(0, 10)) % PHONE_SUFFIX_SPACE;

/** Test için geçerli, bu süreçte tekrar etmeyen bir Azerbaycan mobil numarası (+99450xxxxxxx). */
export function randomTestPhone(): string {
  const suffix = nextPhoneSuffix;
  nextPhoneSuffix = (nextPhoneSuffix + 1) % PHONE_SUFFIX_SPACE;
  return `+99450${suffix.toString().padStart(7, '0')}`;
}

/** Bilinen telefonla tek kullanıcı ekler (oturum testleri, F1.5b). */
export async function insertTestUser(input: {
  readonly id: string;
  readonly phone: string;
  readonly status?: 'active' | 'locked' | 'deleted';
}): Promise<void> {
  const client = new Client({ connectionString: process.env.DATABASE_MIGRATOR_URL });
  await client.connect();
  try {
    await client.query('begin');
    await client.query("select set_config('app.is_platform', 'true', true)");
    await client.query(
      `insert into users (id, phone_e164, full_name, preferred_language, status)
       values ($1, $2, 'Test Kullanıcı', null, $3)`,
      [input.id, input.phone, input.status ?? 'active'],
    );
    await client.query('commit');
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    await client.end();
  }
}

/** Verilen kimliklerle kullanıcı ekler; var olanlar atlanır. */
export async function insertTestUsers(...ids: string[]): Promise<void> {
  const client = new Client({ connectionString: process.env.DATABASE_MIGRATOR_URL });
  await client.connect();
  try {
    await client.query('begin');
    await client.query("select set_config('app.is_platform', 'true', true)");
    for (const id of ids) {
      await client.query(
        `insert into users (id, phone_e164, full_name) values ($1, $2, 'Test')
         on conflict (id) do nothing`,
        [id, randomTestPhone()],
      );
    }
    await client.query('commit');
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    await client.end();
  }
}
