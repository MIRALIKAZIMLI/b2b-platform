// F3.15-AC5 (#74, Müfettiş notu 1–2): birim dönüşümü eşzamanlılığı. Gerçek PostgreSQL, çok
// bağlantılı havuz. A→B ve B→A aynı anda kaydedilince birimler kod sırasıyla kilitlenir: kilitlenme
// (40P01 → 500) olmaz, ikinci istek `reverse_exists` (422) alır, tabloda tek yön kalır.
import { randomInt } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connectAsMigrator, connectAsSuperuser } from '../../../../test/db-clients';
import { createTestApp } from '../../../../test/http-app';
import { createTestRedis, type TestRedis } from '../../../../test/redis';
import { REDIS_CLIENT } from '../../../infrastructure/redis';
import { SEED_UNITS, seedCatalog } from '../../catalog';
import { runSeeds } from './buyer-fixtures';
import { AdminHttp, platformUser } from './fixtures';

// setup-env havuzu tek bağlantıya indirir; gerçek paralel işlem için açılır.
process.env.DB_POOL_MAX = '6';

interface ConversionJson {
  readonly fromCode: string;
  readonly toCode: string;
  readonly factor: string;
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const SEEDED = new Set(SEED_UNITS.map((unit) => unit.code));

describe('F3.15 birim dönüşümü eşzamanlılığı', () => {
  let app: NestFastifyApplication;
  let redis: TestRedis;
  let h: AdminHttp;
  let content: Record<string, string>;
  const created: string[] = [];

  /** Bu dosyaya özgü, seed'de olmayan 3 karakterlik kod (`Y..`). */
  function newCode(): string {
    for (;;) {
      const pick = () => ALPHABET.charAt(randomInt(ALPHABET.length));
      const code = `Y${pick()}${pick()}`;
      if (!SEEDED.has(code) && !created.includes(code)) {
        created.push(code);
        return code;
      }
    }
  }

  async function createWeightUnit(): Promise<string> {
    const code = newCode();
    const response = await h
      .http()
      .post('/api/v1/admin/catalog/units')
      .set(content)
      .send({
        code,
        kind: 'weight',
        name: { az: 'Test vahid', ru: 'Тестовая единица', tr: 'Test birimi' },
        abbreviation: { az: 'tv', ru: 'тв', tr: 'tb' },
        allowsDecimal: true,
      });
    expect(response.status).toBe(201);
    return code;
  }

  beforeAll(async () => {
    await runSeeds();
    const client = await connectAsMigrator();
    try {
      await seedCatalog(client);
    } finally {
      await client.end();
    }
    redis = createTestRedis();
    app = await createTestApp({
      env: { REDIS_URL: process.env.REDIS_URL ?? '' },
      overrides: [{ provide: REDIS_CLIENT, useValue: redis.client }],
    });
    h = new AdminHttp(app);
    content = await h.bearer(await platformUser('content'));
  });

  afterAll(async () => {
    const client = await connectAsSuperuser();
    try {
      await client.query(
        'delete from unit_conversions where from_code = any($1) or to_code = any($1)',
        [created],
      );
      await client.query('delete from units where code = any($1)', [created]);
    } finally {
      await client.end();
    }
    await redis.cleanup();
    await app.close();
  });

  it('F3.15-AC5 aynı çifte iki yönden eşzamanlı kayıt: 500 yok, tabloda tek yön kalır', async () => {
    const [low = '', high = ''] = [await createWeightUnit(), await createWeightUnit()].sort();
    const put = (body: Record<string, unknown>) =>
      h.http().put('/api/v1/admin/catalog/unit-conversions').set(content).send(body);

    // Sıra zorlanır: dışarıdan `low` kilitlenir; önce low→high (low'u bekler), sonra high→low
    // gönderilir. Eski kodda ikinci istek `high`'ı alıp `low`'u bekler; kilit bırakılınca birinci
    // `low`'u alıp `high`'ı bekler → kilitlenme (40P01) → 500. Sıralı kilitte ikisi de `low`'da
    // sıraya girer; ikinci istek birincinin bitmesini bekler.
    const holder = await connectAsSuperuser();
    const lockWaiters = async (count: number): Promise<void> => {
      for (let i = 0; i < 400; i++) {
        // pg_stat_activity işlem içinde anlık görüntüdür; her turda tazelenir.
        await holder.query('select pg_stat_clear_snapshot()');
        const { rows } = await holder.query<{ n: string }>(
          `select count(*) as n from pg_stat_activity
            where wait_event_type = 'Lock' and state = 'active' and datname = current_database()`,
        );
        if (Number(rows[0]?.n) >= count) return;
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      throw new Error(`kilit bekleyen ${String(count)} istek görülmedi`);
    };
    try {
      await holder.query('begin');
      await holder.query('select code from units where code = $1 for update', [low]);
      const forward = put({ fromCode: low, toCode: high, factor: '10' }).then((r) => r);
      await lockWaiters(1);
      const backward = put({ fromCode: high, toCode: low, factor: '0.1' }).then((r) => r);
      await lockWaiters(2);
      await holder.query('commit');
      const [first, second] = await Promise.all([forward, backward]);
      expect([first.status, second.status]).toEqual([200, 422]);
      expect(second.body).toMatchObject({ details: { toCode: ['reverse_exists'] } });
    } finally {
      await holder.end();
    }

    const list = await h.http().get('/api/v1/admin/catalog/units').set(content);
    const pair = (list.body as { conversions: ConversionJson[] }).conversions.filter(
      (row) => [row.fromCode, row.toCode].sort().join() === `${low},${high}`,
    );
    expect(pair).toEqual([{ fromCode: low, toCode: high, factor: '10' }]);
  });
});
