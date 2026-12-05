/**
 * Parse theme spacing strings (e.g. "32px") to a positive pixel integer for layout math.
 *
 * Only px (or a bare number, read as px; a leading `+` and an exponent as CSS allows) is converted. Any other unit (`rem`, `em`, `%`,
 * `calc(...)`) returns `undefined` so the caller uses its default: reading `'2.25rem'` as 2px
 * gave a 2px header row while the CSS token drew 36px.
 */
export function parseThemeSpacingPx(value: string | undefined): number | undefined {
  if (value == null || value === '') return undefined;
  const m = /^\+?(\d*\.?\d+(?:e[+-]?\d+)?)\s*(?:px)?$/i.exec(value.trim());
  if (!m) return undefined;
  const n = Number(m[1]);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : undefined;
}
