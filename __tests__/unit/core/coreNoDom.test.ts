/**
 * Core no-DOM: packages/core must not reference browser globals (window, document, navigator).
 * Recursively scans packages/core/src.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, existsSync } from 'fs';
import { join } from 'path';

const PACKAGES_CORE_SRC = join(__dirname, '../../../packages/core/src');
const GLOBALS = ['window', 'document', 'navigator'];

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

describe('Core no-DOM', () => {
  it('files under packages/core/src do not reference window, document, or navigator', () => {
    const files = getCoreFiles(PACKAGES_CORE_SRC);
    const violations: { file: string; global: string; line: number }[] = [];

    for (const file of files) {
      const content = readFileSync(file, 'utf-8');
      const lines = content.split('\n');

      lines.forEach((line, i) => {
        const trimmed = line.trim();
        if (trimmed.startsWith('//') || trimmed.startsWith('*')) return;
        for (const g of GLOBALS) {
          const re = new RegExp(`\\b${g}\\b`);
          if (re.test(line)) {
            violations.push({
              file: file.replace(PACKAGES_CORE_SRC, 'packages/core/src'),
              global: g,
              line: i + 1,
            });
            break;
          }
        }
      });
    }

    expect(
      violations,
      violations.length
        ? `Core should not use browser globals. Violations:\n${violations.map((v) => `  ${v.file}:${v.line} -> ${v.global}`).join('\n')}`
        : ''
    ).toHaveLength(0);
  });
});
