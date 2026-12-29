import dts from 'vite-plugin-dts';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  build: {
    lib: {
      entry: {
        'order-guard': 'src/order-guard/index.ts',
        'decorate-kit': 'src/decorate-kit/index.ts',
        'decorate-kit/abort': 'src/decorate-kit/abort/index.ts',
        'decorate-kit/retry': 'src/decorate-kit/retry/index.ts',
        'decorate-kit/memo': 'src/decorate-kit/memo/index.ts',
        'decorate-kit/single': 'src/decorate-kit/single/index.ts',
        'decorate-kit/debounce': 'src/decorate-kit/debounce/index.ts',
        'decorate-kit/throttle': 'src/decorate-kit/throttle/index.ts',
        'moving-average': 'src/moving-average/index.ts',
        'trigger-gate': 'src/trigger-gate/index.ts',
        'safe-catcher': 'src/safe-catcher/index.ts',
        watchdog: 'src/watchdog/index.ts',
        'ws-client': 'src/ws-client/index.ts',
        'pull-kit': 'src/pull-kit/index.ts',
        'pass-queue': 'src/pass-queue/index.ts',
        'optimistic-updater': 'src/optimistic-updater/index.ts',
        'data-routing': 'src/data-routing/index.ts',
        combinations: 'src/combinations/index.ts',
        'selection-limit': 'src/selection-limit/index.ts',
        roadmap: 'src/roadmap/index.ts',
        'number-format': 'src/number-format/index.ts',
        'decimal-math': 'src/decimal-math/index.ts',
        'ratio-dimensions': 'src/ratio-dimensions/index.ts',
      },
      formats: ['es'],
    },
    rolldownOptions: { external: ['mobx', 'big.js', 'pichu'] },
    sourcemap: true,
    minify: false,
  },
  plugins: [
    // One self-contained .d.ts per entry. Separate files would import each other without a file
    // extension, which TypeScript refuses under node16/nodenext resolution.
    dts({
      bundleTypes: true,
      tsconfigPath: './tsconfig.build.json',
      exclude: ['**/*.test.ts'],
    }),
  ],
  test: {
    include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'],
    // Some tests go through many cases, which can take a while on a busy machine.
    testTimeout: 20_000,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['**/*.test.ts'],
      // A little below the current figures, so a real drop fails the run.
      thresholds: { statements: 95, branches: 90, functions: 95, lines: 95 },
    },
  },
});
