import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import dts from 'vite-plugin-dts';
import { resolve } from 'path';
import { readFileSync, writeFileSync, mkdirSync } from 'fs';

// Builds packages/react/dist: the `index` entry consumers import, and `internal`, the extension
// surface add-on packages build on. One build, so both entries share chunks.
const reactPackage = JSON.parse(
  readFileSync(resolve(__dirname, 'packages/react/package.json'), 'utf-8'),
);
const version = reactPackage.version as string;

// The first-release date of this minor line, baked into GRIDFORGE_RELEASE_DATE. The build
// stops when the field is missing or not YYYY-MM-DD (a time would make a same-day key ineligible).
// Same check as scripts/release-date.mjs in the private repo, which this repo does not receive.
const releaseDate = reactPackage.gridforge?.lineReleaseDate;
const releaseMs =
  typeof releaseDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(releaseDate)
    ? Date.parse(releaseDate)
    : NaN;
if (Number.isNaN(releaseMs) || new Date(releaseMs).toISOString().slice(0, 10) !== releaseDate) {
  throw new Error(
    'Missing or invalid release date "gridforge.lineReleaseDate" in ' +
      `packages/react/package.json (expected YYYY-MM-DD; got ${JSON.stringify(releaseDate)}).`,
  );
}

// react-datepicker loads its optional time-zone add-on with `require("date-fns-tz")`
// through a variable. Bundled into our ESM output, that require reaches the consumer's bundler,
// which cannot resolve it and warns. GridForge never passes react-datepicker's `timeZone` prop, so
// the add-on is never used. This replaces the require with `null`, the value the library's own
// `catch` already sets when the add-on is missing, so behaviour is unchanged. It fails the build if
// the line is gone, so a react-datepicker update cannot bring the warning back unnoticed.
// Adding time-zone support must remove this plugin.
function skipDateFnsTz(): Plugin {
  const target = 'require(dateFnsTzModuleName)';
  let seen = false;
  let replaced = false;
  return {
    name: 'gridforge:skip-date-fns-tz',
    apply: 'build',
    transform(code, id) {
      if (!/[\\/]node_modules[\\/]react-datepicker[\\/]dist[\\/]/.test(id)) return null;
      seen = true;
      if (!code.includes(target)) return null;
      replaced = true;
      return { code: code.split(target).join('null'), map: null };
    },
    buildEnd(error) {
      if (!error && seen && !replaced) {
        this.error(
          'react-datepicker no longer contains `' + target + '`. Update the ' +
            'gridforge:skip-date-fns-tz plugin so no unresolvable `date-fns-tz` require ships.',
        );
      }
    },
  };
}

export default defineConfig({
  define: {
    __GRIDFORGE_VERSION__: JSON.stringify(version),
    __GRIDFORGE_RELEASE_DATE__: JSON.stringify(releaseDate),
  },
  plugins: [
    react(),
    dts({
      insertTypesEntry: true,
      rollupTypes: true,
      outDir: resolve(__dirname, 'packages/react/dist/esm'),
    }),
    {
      name: 'gridforge:write-styles-dts-stub',
      apply: 'build',
      closeBundle() {
        const dir = resolve(__dirname, 'packages/react/dist/esm/styles');
        mkdirSync(dir, { recursive: true });
        writeFileSync(resolve(dir, 'index.d.ts'), 'export {};\n', 'utf-8');
      },
    },
    skipDateFnsTz(),
  ],
  resolve: {
    alias: {
      '@gridforge/core': resolve(__dirname, './packages/core/src'),
      '@gridforge/react-core': resolve(__dirname, './packages/react-core/src'),
      '@gridforge/react': resolve(__dirname, './packages/react/src'),
    },
  },
  build: {
    outDir: resolve(__dirname, 'packages/react/dist'),
    emptyOutDir: true,
    lib: {
      entry: {
        index: resolve(__dirname, 'packages/react/src/index.ts'),
        internal: resolve(__dirname, 'packages/react/src/internal.ts'),
      },
      formats: ['es'],
      fileName: (_format, entryName) => `esm/${entryName}.js`,
    },
    cssCodeSplit: false,
    rollupOptions: {
      external: ['react', 'react-dom', 'react/jsx-runtime', '@tanstack/react-table'],
      output: {
        // Every emitted chunk is a Client Component, so a Next.js App Router
        // Server Component can import the package. A banner, not a directive in `src/index.ts`: the
        // build code-splits and the split chunks need it too. The release workflow checks the built files.
        banner: "'use client';",
        assetFileNames: (assetInfo) =>
          assetInfo.name === 'style.css'
            ? 'esm/styles/index.css'
            : assetInfo.name || 'assets/[name][extname]',
      },
    },
    sourcemap: true,
    minify: false,
  },
});
