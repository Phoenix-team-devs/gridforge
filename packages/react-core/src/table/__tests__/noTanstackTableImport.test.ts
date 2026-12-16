/**
 * The packages no longer depend on `@tanstack/react-table`. A local install can still hold it, so a
 * forgotten import would resolve on a developer machine; this test reads the source instead.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'fs';
import { join, resolve } from 'path';

const PACKAGES = resolve(__dirname, '../../../..');
const IMPORT = /from\s+['"]@tanstack\/(react-table|table-core)['"]|import\(\s*['"]@tanstack\/(react-table|table-core)['"]|require\(\s*['"]@tanstack\/(react-table|table-core)['"]/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'node_modules' || name === 'dist' ? [] : sourceFiles(path);
    return /\.(ts|tsx|js|jsx|mjs)$/.test(name) ? [path] : [];
  });
}

describe('no TanStack Table import', () => {
  it('no package source imports @tanstack/react-table or @tanstack/table-core', () => {
    const files = readdirSync(PACKAGES)
      .map((pkg) => join(PACKAGES, pkg, 'src'))
      .filter((src) => statSync(src, { throwIfNoEntry: false })?.isDirectory())
      .flatMap(sourceFiles)
      .filter((file) => file !== __filename);
    expect(files.length).toBeGreaterThan(100);
    expect(files.filter((file) => IMPORT.test(readFileSync(file, 'utf8')))).toEqual([]);
  });
});
