import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// SWC emits decorator metadata, which NestJS dependency injection needs.
export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    root: './',
    testTimeout: 60_000,
    hookTimeout: 180_000,
    fileParallelism: false,
    coverage: { provider: 'v8', include: ['src/modules/**/*.service.ts', 'src/common/**/*.ts'] },
  },
});
