import type { DensityLevel, GridTheme, ConditionalFormattingColorTokens } from './types';

/**
 * Synthesized defaults for `theme.colors.cf.*` (conditional-formatting
 * tokens). Emitted by `applyThemeVariables` when a consumer custom theme
 * OMITS the `cf` block, so existing custom themes keep working without migration.
 */
const CF_SYNTHESIZED_DEFAULTS: Required<ConditionalFormattingColorTokens> = {
  warningBg: '#fff4e5',
  warningFg: '#d97706',
  warningEmphasis: '#f59e0b',
  errorBg: '#fee2e2',
  errorFg: '#991b1b',
  errorEmphasis: '#dc2626',
  successBg: '#d1fae5',
  successFg: '#065f46',
  successEmphasis: '#059669',
  infoBg: '#dbeafe',
  infoFg: '#1e40af',
  infoEmphasis: '#2563eb',
  neutralBg: '#f3f4f6',
  neutralFg: '#374151',
  neutralEmphasis: '#6b7280',
};

/**
 * Map a `cf` token field name (e.g. `warningBg`) to its CSS variable name
 * (e.g. `--gf-cf-bg-warning`). The naming scheme follows an axis
 * convention: `--gf-cf-<axis>-<token>` where `<axis>` is `bg | fg | emphasis`
 * and `<token>` is one of `warning | error | success | info | neutral`.
 */
function cfTokenCssVarName(field: string): string | null {
  // Field pattern: `<token><Axis>` (camelCase) where Axis is `Bg | Fg | Emphasis`.
  const match = /^([a-z]+)(Bg|Fg|Emphasis)$/.exec(field);
  if (!match) return null;
  const token = match[1];
  const axis = match[2].toLowerCase();
  return `--gf-cf-${axis}-${token}`;
}

/**
 * Consumer custom-token name validation: a name must match
 * `^[A-Za-z][A-Za-z0-9-]*$` (alphanumeric + hyphen, must start with a letter)
 * so the emitted variable is collision-safe and syntactically valid.
 */
const CUSTOM_TOKEN_NAME_PATTERN = /^[A-Za-z][A-Za-z0-9-]*$/;

/**
 * Map a consumer custom-token name (`theme.tokens` key) to its CSS variable
 * name (e.g. `brandAccent` → `--gf-token-brand-accent`). Returns `null` when
 * the name fails validation so the caller can skip it (never emitted). The
 * suffix is the camelCase→kebab-normalized name via the same transform the
 * colors / density walks use, so `brandAccent` and `brand-accent` both map to
 * `--gf-token-brand-accent`.
 *
 * Mirrors `cfTokenCssVarName` in shape (validate → derive suffix → return
 * variable name or `null`), but for the `--gf-token-*` namespace with NO
 * synthesized defaults.
 */
function tokenCssVarName(name: string): string | null {
  if (!CUSTOM_TOKEN_NAME_PATTERN.test(name)) return null;
  const kebab = name.replace(/([A-Z])/g, '-$1').toLowerCase();
  return `--gf-token-${kebab}`;
}

/**
 * Applies a `GridTheme`'s color tokens, plus its active-density spacing + typography tokens,
 * to the document `:root` as `--gf-*` CSS variables.
 *
 * Density resolution: `density ?? theme.defaultDensity`.
 *
 * Legacy `GridTheme` shapes (top-level `spacing` / `typography` instead of `densities`) are
 * rejected with an error pointing to the migration. Pre-launch hard cutover; no migration shim.
 */
export function applyThemeVariables(theme: GridTheme, density?: DensityLevel): void {
  const root = document.documentElement;

  if (theme.colors) {
    Object.entries(theme.colors).forEach(([key, value]) => {
      if (key === 'cf') return; // handled below via the cf-token branch
      if (value && typeof value === 'string') {
        root.style.setProperty(`--gf-${key.replace(/([A-Z])/g, '-$1').toLowerCase()}`, value);
      }
    });
  }

  // Conditional-formatting tokens.
  // When `theme.colors.cf` is set, emit the consumer-supplied values plus
  // synthesized fallbacks for any field the consumer left undefined. When
  // `theme.colors.cf` is absent entirely, emit all 15 synthesized defaults.
  const cfTokens = theme.colors?.cf;
  const cfEntries: Array<[keyof ConditionalFormattingColorTokens, string]> = (
    Object.keys(CF_SYNTHESIZED_DEFAULTS) as Array<keyof ConditionalFormattingColorTokens>
  ).map((field) => [field, cfTokens?.[field] ?? CF_SYNTHESIZED_DEFAULTS[field]]);
  for (const [field, value] of cfEntries) {
    const varName = cfTokenCssVarName(field);
    if (varName && value) {
      root.style.setProperty(varName, value);
    }
  }

  // Consumer custom tokens. Open record on `theme.tokens`; each valid `[name, value]`
  // emits `--gf-token-<kebab-name>`. UNLIKE the cf branch there are NO
  // synthesized defaults — an absent or empty `tokens` emits nothing. The
  // branch reads only `theme.tokens` and writes only into the `--gf-token-*`
  // namespace, so it cannot interfere with the colors walk, the cf defaults
  // merge, or the legacy-shape / missing-density throws below. Inserted AFTER
  // the cf branch and BEFORE the legacy-shape throw; existing four-branch
  // ordering is unchanged.
  if (theme.tokens) {
    for (const [name, value] of Object.entries(theme.tokens)) {
      if (!value || typeof value !== 'string') continue;
      const varName = tokenCssVarName(name);
      if (varName) {
        root.style.setProperty(varName, value);
      } else if (process.env.NODE_ENV !== 'production') {
        // Dev-only diagnostic; MUST NOT emit any CSS variable. Invalid names
        // are silently skipped in production.
        // eslint-disable-next-line no-console
        console.warn(
          `[gridforge] Skipping invalid custom theme token name "${name}". ` +
            'Token names must match ^[A-Za-z][A-Za-z0-9-]*$ (alphanumeric + hyphen, starting with a letter).'
        );
      }
    }
  }

  // Reject legacy shape with a clear migration message. Pre-launch hard cutover.
  if (!theme.densities || !theme.defaultDensity) {
    const legacyTheme = theme as unknown as { spacing?: unknown; typography?: unknown };
    const looksLegacy = legacyTheme.spacing != null || legacyTheme.typography != null;
    throw new Error(
      `[gridforge] GridTheme "${theme.name}" is missing required \`densities\` and/or \`defaultDensity\` fields. ` +
        (looksLegacy
          ? 'Detected legacy top-level `spacing` / `typography` shape. '
          : '') +
        'Wrap the existing values into `densities.standard` and set `defaultDensity: "standard"`.'
    );
  }

  const activeLevel: DensityLevel = density ?? theme.defaultDensity;
  const scale = theme.densities[activeLevel];
  if (!scale) {
    throw new Error(
      `[gridforge] GridTheme "${theme.name}" does not define density level "${activeLevel}". ` +
        'All 3 levels (compact / standard / comfortable) are required on every theme.'
    );
  }

  if (scale.spacing) {
    Object.entries(scale.spacing).forEach(([key, value]) => {
      if (value) {
        root.style.setProperty(`--gf-${key.replace(/([A-Z])/g, '-$1').toLowerCase()}`, value);
      }
    });
  }
  if (scale.typography) {
    Object.entries(scale.typography).forEach(([key, value]) => {
      if (value) {
        root.style.setProperty(`--gf-${key.replace(/([A-Z])/g, '-$1').toLowerCase()}`, value);
      }
    });
  }
}
