/**
 * Unit tests for the Basic, ungated `buildTheme(seed) → GridTheme` helper.
 *
 * Cases covered:
 *   - output satisfies `applyThemeVariables` guards (no throw; name/3 densities/
 *     valid defaultDensity)
 *   - seed defaults (`name='custom'`, `defaultDensity='standard'`, no tokens)
 *   - density → defaultDensity keeping all 3 levels
 *   - builder does NOT validate token names (verbatim pass-through)
 *   - pure / no marker (`{ ...buildTheme(seed) }` is a full clone)
 *
 * The EXACT derived `colors` hex/`color-mix` values
 * are intentionally UNASSERTED (color-derivation math is an Implementation
 * detail); only the structural guarantees are checked.
 */
// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { buildTheme } from '../buildTheme';
import { applyThemeVariables } from '../themeApplier';
import { builtInDensities } from '../themeDefaults';
import type { DensityLevel } from '../types';

function clearRoot(): void {
  document.documentElement.removeAttribute('style');
}
beforeEach(clearRoot);
afterEach(clearRoot);

const ALL_LEVELS: DensityLevel[] = ['compact', 'standard', 'comfortable'];

describe('buildTheme — output validity + defaults', () => {
  it('returns a GridTheme that satisfies applyThemeVariables guards', () => {
    const theme = buildTheme({ primary: '#2563eb' });
    // Structural guards the applier requires.
    expect(typeof theme.name).toBe('string');
    expect(theme.name.length).toBeGreaterThan(0);
    for (const level of ALL_LEVELS) {
      expect(theme.densities[level]).toBeDefined();
    }
    expect(ALL_LEVELS).toContain(theme.defaultDensity);
    // Applying it does NOT throw (the load-bearing guarantee).
    expect(() => applyThemeVariables(theme)).not.toThrow();
  });

  it('applies seed defaults: name=custom, defaultDensity=standard, no tokens', () => {
    const theme = buildTheme({ primary: '#2563eb' });
    expect(theme.name).toBe('custom');
    expect(theme.defaultDensity).toBe('standard');
    // densities is the built-in 3-level scale.
    expect(theme.densities).toEqual(builtInDensities);
    // A tokenless seed produces a theme with NO `tokens` field (the tokenless
    // theme stays clean).
    expect(theme.tokens).toBeUndefined();
    expect('tokens' in theme).toBe(false);
  });

  it('maps density to defaultDensity and keeps all 3 levels', () => {
    const theme = buildTheme({ primary: '#abc', density: 'compact' });
    expect(theme.defaultDensity).toBe('compact');
    for (const level of ALL_LEVELS) {
      expect(theme.densities[level]).toBeDefined();
    }
  });

  it('does not validate token names (validation is at emission)', () => {
    const theme = buildTheme({
      primary: '#abc',
      tokens: { 'bad name!': 'v', brandAccent: '#f06' },
    });
    // Builder passes seed.tokens through verbatim — the invalid key survives.
    expect(theme.tokens).toBeDefined();
    expect(theme.tokens!['bad name!']).toBe('v');
    expect(theme.tokens!.brandAccent).toBe('#f06');
    // It is `applyThemeVariables` that skips the invalid name at emission.
    applyThemeVariables(theme);
    expect(
      document.documentElement.style.getPropertyValue('--gf-token-brand-accent')
    ).toBe('#f06');
    // 'bad name!' never becomes a variable.
    const style = document.documentElement.getAttribute('style') ?? '';
    expect(style).not.toContain('bad name');
  });

  it('merges seed.tokens and is pure (no non-enumerable marker)', () => {
    const seed = { primary: '#abc', tokens: { brandAccent: '#f06' } };
    const theme = buildTheme(seed);
    // seed.tokens passes through into the output tokens.
    expect(theme.tokens).toEqual({ brandAccent: '#f06' });
    // A {...spread} fully clones the result — no marker is lost / required.
    const clone = { ...buildTheme(seed) };
    expect(clone).toEqual(theme);
    expect(Object.keys(clone).sort()).toEqual(Object.keys(theme).sort());
    // The cloned tokens record is a separate object (verbatim copy, not the
    // same seed reference).
    expect(theme.tokens).not.toBe(seed.tokens);
  });
});
