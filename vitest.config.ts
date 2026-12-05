import { defineConfig, configDefaults } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';
import { readFileSync } from 'fs';

// The same two build-time constants the package build bakes in (see vite.config.ts).
const reactPackage = JSON.parse(
  readFileSync(resolve(__dirname, 'packages/react/package.json'), 'utf-8'),
);

export default defineConfig({
  define: {
    __GRIDFORGE_VERSION__: JSON.stringify(reactPackage.version),
    __GRIDFORGE_RELEASE_DATE__: JSON.stringify(reactPackage.gridforge?.lineReleaseDate),
  },
  plugins: [react()],
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.ts'],
    // Performance budgets are CPU benchmarks; they run on their own, not inside the main suite,
    // so parallel workers do not skew them.
    exclude: [...configDefaults.exclude, '**/*.perf.test.{ts,tsx}'],
  },
  resolve: {
    alias: {
      '@gridforge/core': resolve(__dirname, './packages/core/src'),
      '@gridforge/react-core': resolve(__dirname, './packages/react-core/src'),
      '@gridforge/react/internal': resolve(__dirname, './packages/react/src/internal.ts'),
      '@gridforge/react': resolve(__dirname, './packages/react/src'),
    },
  },
});
