import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

// Regression coverage: at compact density the pinned header was taller than the
// centre header.
//
// A table row's `height` and a table cell's `min-height` are not exact, so the pinned `<table>`
// title and filter rows grew to their content while the centre div rows kept the token height.
// jsdom does not lay out or load external CSS, so — like `Grid.containerBorderBox.test.ts` —
// this asserts the rules in the stylesheet source.

function readCss(file: string): string {
  return readFileSync(resolve(__dirname, '../../packages/react/src/styles', file), 'utf8').replace(
    /\/\*[\s\S]*?\*\//g,
    ''
  );
}

/** Declaration bodies of every rule whose selector list satisfies `match`. */
function blocks(css: string, match: (selector: string) => boolean): string[] {
  const out: string[] = [];
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (match(m[1].trim())) out.push(m[2]);
  }
  return out;
}

describe('stylesheet: pinned header rows are exact-height', () => {
  const base = readCss('base.css');
  const headerFilter = readCss('headerFilter.css');

  it('makes the pinned title row a flex row', () => {
    const titleRow = blocks(base, (s) => s.includes('tr.gf-header-title-row'));
    expect(titleRow.some((b) => /(^|;|\s)display:\s*flex\s*(;|$)/.test(b))).toBe(true);
  });

  it('gives the `tr` filter row an exact token height', () => {
    const trFilter = blocks(headerFilter, (s) => s === 'tr.gf-floating-filter-row');
    expect(trFilter.some((b) => /(^|[;\s])height:\s*var\(--gf-header-height/.test(b))).toBe(true);
  });

  it('keeps the div filter row floor-only', () => {
    const divFilter = blocks(headerFilter, (s) => s === '.gf-floating-filter-row');
    expect(divFilter.length).toBeGreaterThan(0);
    for (const b of divFilter) {
      expect(b).not.toMatch(/(^|[;\s])height:/);
      expect(b).toMatch(/min-height:\s*var\(--gf-header-height/);
    }
  });
});
