import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// SWC is needed because esbuild/oxc do not emit decorator metadata, which Nest DI relies on.
export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    globals: true,
    root: './',
    include: ['src/**/*.spec.ts', 'evals/**/*.spec.ts', 'scripts/**/*.spec.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.spec.ts', 'src/main.ts'],
      reporter: ['text-summary', 'lcov'],
      thresholds: {
        'src/retrieval/**': { lines: 80 },
        'src/llm/**': { lines: 80 },
        'src/usage/**': { lines: 80 },
        'src/guardrails/**': { lines: 80 },
      },
    },
  },
});
