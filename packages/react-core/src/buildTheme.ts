import type { BuildThemeSeed, GridTheme } from './types';
import { builtInDensities } from './themeDefaults';

/**
 * Build a complete `GridTheme` from a small seed.
 *
 * BASIC (free, ungated): no marker, no `theme.builder` gate, pure + synchronous. A `{ ...buildTheme(seed) }`
 * spread fully clones the result (no non-enumerable marker).
 *
 * Guarantees on the output (so `applyThemeVariables` never throws on it):
 *  - `name` is set (`seed.name ?? 'custom'`).
 *  - `densities` is the full 3-level `builtInDensities` (compact / standard /
 *    comfortable all present).
 *  - `defaultDensity` is `seed.density ?? 'standard'` (always a level present in
 *    `densities`).
 *  - `colors` is a complete derived color block (no renderer-required color
 *    field left undefined; unspecified optional colors fall back to CSS-variable
 *    resolution as today).
 *  - `tokens` is present ONLY when `seed.tokens` supplies at least one entry;
 *    otherwise the field is omitted entirely (a tokenless seed never trips the
 *    Team gate).
 *
 * Color derivation: the accent family is derived from `seed.primary` and the
 * neutral surface / border / text family from `seed.neutral` (or a `dark`-keyed
 * default). Lighter / darker variants are produced with CSS `color-mix(in srgb,
 * ...)`, which resolves any CSS color string the consumer passes and is itself
 * a valid CSS-variable value (the browser resolves it at paint). `buildTheme`
 * performs NO token-name validation — `seed.tokens` is passed through verbatim;
 * validation happens at emission in `applyThemeVariables`.
 */
export function buildTheme(seed: BuildThemeSeed): GridTheme {
  const dark = seed.dark === true;
  const primary = seed.primary;
  const neutral = seed.neutral ?? (dark ? '#1f2937' : '#ffffff');

  // Lighten/darken helpers via CSS color-mix. `amount` is the percentage of the
  // base color retained (so a smaller amount mixes in MORE white/black).
  const lighten = (color: string, pct: number): string =>
    `color-mix(in srgb, ${color} ${100 - pct}%, #ffffff)`;
  const darken = (color: string, pct: number): string =>
    `color-mix(in srgb, ${color} ${100 - pct}%, #000000)`;
  // Mix two colors (used for tinting neutral surfaces with the primary accent).
  const mix = (a: string, b: string, aPct: number): string =>
    `color-mix(in srgb, ${a} ${aPct}%, ${b})`;

  // Neutral family. In dark mode, "lighter" means closer to white text; in
  // light mode, "darker" means closer to ink text. The text/surface polarity
  // flips on `dark`.
  const surface = neutral;
  const surfaceAlt = dark ? lighten(neutral, 8) : darken(neutral, 3);
  const surfaceHover = dark ? lighten(neutral, 14) : darken(neutral, 5);
  const border = dark ? lighten(neutral, 22) : darken(neutral, 12);
  const text = dark ? '#f9fafb' : '#1f2937';
  const textSecondary = dark ? '#9ca3af' : '#4b5563';
  const headerBg = dark ? darken(neutral, 18) : darken(neutral, 5);

  const colors: GridTheme['colors'] = {
    cellBackground: surface,
    cellBackgroundZebraAlternate: surfaceAlt,
    cellBackgroundHover: surfaceHover,
    cellBackgroundSelected: mix(primary, surface, 22),
    cellBackgroundEditing: surface,
    cellBackgroundChanged: 'rgba(250, 204, 21, 0.3)',
    cellBorder: border,
    cellBorderFocus: primary,
    cellBorderRange: lighten(primary, 12),
    cellBorderEditing: dark ? '#34d399' : '#059669',
    cellReadonlyBg: surfaceAlt,
    cellRowHoverBand: border,
    cellPointerHover: dark ? lighten(neutral, 30) : darken(neutral, 20),
    rowBackgroundHover: surfaceHover,
    rowBackgroundSelected: mix(primary, surface, 22),
    rowBackgroundSelectedHover: mix(primary, surface, 32),
    selectionCheckboxAccent: primary,
    cellErrorBorder: dark ? '#ef4444' : '#dc2626',
    cellErrorText: dark ? '#f87171' : '#b91c1c',
    headerBackground: headerBg,
    headerText: text,
    text,
    textSecondary,
    focus: primary,
    edit: dark ? '#34d399' : '#059669',
    scrollbarTrack: surfaceAlt,
    scrollbarThumb: border,
    scrollbarThumbHover: dark ? lighten(neutral, 34) : darken(neutral, 24),
  };

  const theme: GridTheme = {
    name: seed.name ?? 'custom',
    colors,
    densities: builtInDensities,
    defaultDensity: seed.density ?? 'standard',
  };

  // Pass seed.tokens through verbatim, but omit the field entirely when empty so
  // a tokenless seed produces a theme with NO `tokens` field (and therefore
  // never trips the Team gate). No validation here — emission validates.
  if (seed.tokens && Object.keys(seed.tokens).length > 0) {
    theme.tokens = { ...seed.tokens };
  }

  return theme;
}
