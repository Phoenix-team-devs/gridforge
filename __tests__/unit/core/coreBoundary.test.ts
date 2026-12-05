/**
 * Core boundary test: packages/core must NOT import React or TanStack.
 * Recursively scans packages/core/src.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, existsSync } from 'fs';
import { join } from 'path';

const PACKAGES_CORE_SRC = join(__dirname, '../../../packages/core/src');
const FORBIDDEN = [
  'react',
  'react-dom',
  '@tanstack/react-table',
  '@tanstack/react-virtual',
];

function getCoreFiles(dir: string, acc: string[] = []): string[] {
  if (!existsSync(dir)) return acc;
  const entries = readdirSync(dir, { withFileTypes: true });
  for (const e of entries) {
    const full = join(dir, e.name);
    if (e.isDirectory()) {
      getCoreFiles(full, acc);
    } else if (e.isFile() && (e.name.endsWith('.ts') || e.name.endsWith('.tsx'))) {
      acc.push(full);
    }
  }
  return acc;
}

describe('Core boundary', () => {
  it('files under packages/core/src do not import React or TanStack', () => {
    const files = getCoreFiles(PACKAGES_CORE_SRC);
    const violations: { file: string; forbidden: string }[] = [];

    for (const file of files) {
      const content = readFileSync(file, 'utf-8');
      const lines = content.split('\n');

      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed.startsWith('import ') || trimmed.startsWith('require(')) {
          for (const pkg of FORBIDDEN) {
            const escaped = pkg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\//g, '\\/');
            const re = new RegExp(`(?:from|require)\\s*\\(?\\s*['"]${escaped}['"]`);
            if (re.test(trimmed)) {
              violations.push({ file: file.replace(PACKAGES_CORE_SRC, 'packages/core/src'), forbidden: pkg });
              break;
            }
          }
        }
      }
    }

    expect(
      violations,
      violations.length
        ? `Core must not import React or TanStack. Violations:\n${violations.map((v) => `  ${v.file} -> ${v.forbidden}`).join('\n')}`
        : ''
    ).toHaveLength(0);
  });
});
