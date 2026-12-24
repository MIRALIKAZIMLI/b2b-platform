import { defineConfig } from 'vitest/config';
import base from './vitest.coverage.config.mjs';

const coverage = { ...base.test?.coverage };
delete coverage.thresholds;

// F4.9: CI integration işinin bir parçası (`--shard=i/N --reporter=blob`). Testler ve kapsam
// toplama vitest.coverage.config.mts ile aynıdır; yalnız eşik parçada denetlenmez, çünkü tek parça
// kodun bir bölümünü ölçer. Eşik, parçaların blob raporları birleştirilince (`--merge-reports`)
// vitest.coverage.config.mts'deki blokla aynen uygulanır (integration işi). Eşik düşürülmez.
export default defineConfig({
  ...base,
  test: {
    ...base.test,
    coverage: { ...coverage, reporter: ['text-summary'] },
  },
});
