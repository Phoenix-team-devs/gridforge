/**
 * Unit tests for `applyThemeVariables`' consumer custom-token branch
 * (`theme.tokens` → `--gf-token-*`).
 *
 * Cases covered:
 *   - emits `--gf-token-*` for each valid token
 *   - skips names failing `^[A-Za-z][A-Za-z0-9-]*$`
 *   - camelCase → kebab normalization
 *   - camelCase + kebab forms collapse to one variable (last-writer-wins)
 *   - skips empty-string values
 *   - emits nothing when tokens is absent/empty (no synthesized defaults)
 *   - four-branch ordering preserved (cf + colors + density still emit)
 *   - legacy-shape throw still fires when densities missing even with tokens
 *
 * Token branch is inserted AFTER the cf branch / BEFORE the legacy-shape throw
 * in `themeApplier.ts`. jsdom reads back via `getPropertyValue`.
 */
// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { applyThemeVariables } from '../themeApplier';
import type { GridTheme, GridDensities } from '../types';

const baseDensities: GridDensities = {
  compact: {
    spacing: { rowHeight: '24px', cellPaddingX: '4px', cellPaddingY: '2px' },
    typography: { fontSize: '12px' },
  },
  standard: {
    spacing: { rowHeight: '32px', cellPaddingX: '8px', cellPaddingY: '4px' },
    typography: { fontSize: '14px' },
  },
  comfortable: {
    spacing: { rowHeight: '40px', cellPaddingX: '12px', cellPaddingY: '6px' },
    typography: { fontSize: '16px' },
  },
};

/**
 * jsdom carries `:root` inline styles across tests; wipe the whole style
 * attribute so each case starts from a clean slate (covers --gf-token-*,
 * --gf-*, --gf-cf-*).
 */
function clearRoot(): void {
  document.documentElement.removeAttribute('style');
}

beforeEach(clearRoot);
afterEach(clearRoot);

function baseTheme(tokens?: Record<string, string>): GridTheme {
  const theme: GridTheme = {
    name: 'qa-tokens',
    colors: {},
    densities: baseDensities,
    defaultDensity: 'standard',
  };
  if (tokens) theme.tokens = tokens;
  return theme;
}

const read = (varName: string): string =>
  document.documentElement.style.getPropertyValue(varName);

describe('applyThemeVariables — custom token emission', () => {
  it('emits --gf-token-* for each valid token in theme.tokens', () => {
    applyThemeVariables(
      baseTheme({ brandAccent: '#f06', 'card-radius': '8px' })
    );
    expect(read('--gf-token-brand-accent')).toBe('#f06');
    expect(read('--gf-token-card-radius')).toBe('8px');
  });

  it('skips token names failing ^[A-Za-z][A-Za-z0-9-]*$', () => {
    applyThemeVariables(
      baseTheme({
        '1abc': 'v',
        'has space': 'v',
        '-leading': 'v',
        a_b: 'v',
        '': 'v',
        // valid sibling still emits
        ok: 'green',
      })
    );
    // None of the invalid names produce a variable.
    expect(read('--gf-token-1abc')).toBe('');
    expect(read('--gf-token-has space')).toBe('');
    expect(read('--gf-token--leading')).toBe('');
    expect(read('--gf-token-a_b')).toBe('');
    expect(read('--gf-token-a-b')).toBe('');
    expect(read('--gf-token-')).toBe('');
    // Valid sibling unaffected.
    expect(read('--gf-token-ok')).toBe('green');
  });

  it('normalizes camelCase token names to kebab', () => {
    applyThemeVariables(baseTheme({ brandAccent: '#f06' }));
    expect(read('--gf-token-brand-accent')).toBe('#f06');
    // The un-normalized form is NOT emitted.
    expect(read('--gf-token-brandAccent')).toBe('');
  });

  it('camelCase and kebab forms of the same name collapse to one variable (last-writer-wins)', () => {
    // `brandAccent` declared first, `brand-accent` second; both normalize to
    // --gf-token-brand-accent. Last entry by Object.entries order wins.
    applyThemeVariables(
      baseTheme({ brandAccent: '#a', 'brand-accent': '#b' })
    );
    expect(read('--gf-token-brand-accent')).toBe('#b');
  });

  it('skips empty-string token values', () => {
    applyThemeVariables(baseTheme({ x: '', y: 'real' }));
    expect(read('--gf-token-x')).toBe('');
    expect(read('--gf-token-y')).toBe('real');
  });

  it('emits no --gf-token-* when tokens is absent or empty', () => {
    // Absent.
    applyThemeVariables(baseTheme());
    expect(read('--gf-token-anything')).toBe('');
    clearRoot();
    // Empty object — no synthesized defaults.
    applyThemeVariables(baseTheme({}));
    // Scan the whole style attribute: there must be zero --gf-token-* props.
    const style = document.documentElement.getAttribute('style') ?? '';
    expect(style).not.toContain('--gf-token-');
  });

  it('tokens branch preserves existing four-branch emission and ordering', () => {
    const theme: GridTheme = {
      name: 'qa-tokens-full',
      colors: {
        cellBackground: '#fff',
        headerBackground: '#eee',
        cf: { warningBg: '#custom-warn' },
      },
      densities: baseDensities,
      defaultDensity: 'standard',
      tokens: { brandAccent: '#f06' },
    };
    applyThemeVariables(theme);
    // Generic colors walk (camelCase → kebab).
    expect(read('--gf-cell-background')).toBe('#fff');
    expect(read('--gf-header-background')).toBe('#eee');
    // cf branch (consumer value + synthesized defaults).
    expect(read('--gf-cf-bg-warning')).toBe('#custom-warn');
    expect(read('--gf-cf-bg-error')).toBe('#fee2e2'); // synthesized default
    // density branch (standard level).
    expect(read('--gf-row-height')).toBe('32px');
    expect(read('--gf-font-size')).toBe('14px');
    // new tokens branch.
    expect(read('--gf-token-brand-accent')).toBe('#f06');
  });

  it('legacy-shape throw still fires when densities missing even with tokens present', () => {
    const legacy = {
      name: 'qa-legacy-with-tokens',
      colors: {},
      tokens: { brandAccent: '#f06' },
      // no densities / defaultDensity
    } as unknown as GridTheme;
    expect(() => applyThemeVariables(legacy)).toThrow(
      /missing required `densities`/
    );
  });
});
