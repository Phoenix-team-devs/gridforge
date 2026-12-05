/**
 * Conditional formatting types. Pure data shapes; no React, no DOM.
 *
 * Phase B (this file) ships:
 *   - `ConditionalFormattingRule`, `ConditionalFormattingStyle`,
 *     `ConditionalFormattingToken` — the declarative rule shape REUSING the
 *     `FilterOperator` vocabulary from `@gridforge/core/filtering`.
 *
 * Phase C extends this module with:
 *   - `ColorScaleSpec`, `ColorScaleStop` (D8.1)
 *   - `DataBarSpec` (D8.2)
 *   - `IconSetSpec`, `IconStep`, `BuiltinIconName` (D8.3)
 */
import type {
  FilterOperator,
  FilterLeafValue,
} from '../filtering/types';

/** Built-in semantic tokens. */
export type ConditionalFormattingToken =
  | 'warning'
  | 'error'
  | 'success'
  | 'info'
  | 'neutral';

/**
 * Conditional-formatting style payload. Three composable layers:
 * 1. Token-referenced semantic style (preferred). Maps to theme tokens.
 * 2. Utility-class escape hatch (`className`). Composes via class concat.
 * 3. Raw CSS escape hatch (`style`). Last-resort override.
 *
 * Precedence (low to high): tokens → className → style. All three are
 * optional; at least one should be set or the style is a no-op.
 */
export interface ConditionalFormattingStyle {
  /**
   * Semantic background token. PREFERRED. Maps to `--gf-cf-bg-<token>` CSS
   * variable. Built-in tokens: `'warning' | 'error' | 'success' |
   * 'info' | 'neutral'`. Consumer custom token names (forward-compat for
   * custom tokens) are accepted as `string`; the engine emits
   * `var(--gf-cf-bg-<custom-name>)` and trusts the consumer to define the
   * variable in their custom theme.
   */
  background?: ConditionalFormattingToken | string;

  /**
   * Semantic foreground (text) token. Same shape and forward-compat as
   * `background`. Maps to `--gf-cf-fg-<token>`.
   */
  color?: ConditionalFormattingToken | string;

  /**
   * Font-weight override. Limited shape (no arbitrary numeric weights at
   * v1 — defer to the `style` escape hatch).
   */
  weight?: 'normal' | 'bold';

  /**
   * Utility-class escape hatch (Tailwind, BEM modifiers, custom CSS).
   * Appended to the cell's class list AFTER the interaction-state classes
   * and the token-derived class.
   */
  className?: string | string[];

  /**
   * Raw CSS escape hatch — LAST-RESORT. Applied as inline `style` on the
   * cell DOM, OVERRIDING any token-derived style and any utility class.
   * Use sparingly; prefer `background` / `color` / `className`.
   *
   * Typed as a structural CSS-property record rather than React's
   * `CSSProperties` so this type stays in `@gridforge/core` without a
   * React dependency (per the core boundary invariant — `coreBoundary.test.ts`).
   * Property names follow the React inline-style convention (camelCase
   * keys like `backgroundColor`, `borderRadius`); the value is the CSS
   * value string or numeric pixel quantity.
   *
   * NOTE: inline `style` bypasses the interaction-state CSS precedence
   * chain. Setting `backgroundColor` here will override the focus-ring
   * background. The consumer accepts this responsibility.
   */
  style?: Record<string, string | number>;
}

/**
 * A single conditional-formatting rule. JSON-serializable when `when` is
 * omitted (the primary path); non-serializable when `when` is set (the
 * escape-hatch path for bespoke cross-row predicates).
 */
export interface ConditionalFormattingRule {
  /**
   * Stable rule identifier. Used for memoization, React key, and rule
   * editor UI (forward-compat). Required.
   */
  readonly id: string;

  /**
   * What the rule styles: a single cell in `columnId`, or every cell in
   * the matched row. Default: `'cell'`.
   */
  readonly target?: 'cell' | 'row';

  /**
   * The column whose value drives the match. Required for both `'cell'`
   * and `'row'` targets — for `'row'`, this is the column the operator
   * evaluates against (the resulting style applies to all cells in the
   * row regardless of column).
   */
  readonly columnId: string;

  /**
   * Operator key from `@gridforge/core` `operatorRegistry`. Both built-in
   * operators (the 26-operator vocabulary) AND consumer custom operators
   * (registered via `defineOperator(...)`) are accepted. Unknown keys
   * cause the rule to silently no-op (matching the operator-registry's
   * existing "unknown key returns undefined" semantics).
   */
  readonly operator: FilterOperator;

  /**
   * Value to evaluate against. Shape per the operator's `valueInputKind`.
   */
  readonly value: FilterLeafValue;

  /**
   * Case-sensitivity flag for text + string-coercible operators.
   * Defaults to the operator's `caseSensitive` field (per
   * `OperatorDefinition.caseSensitive`). Per-rule override.
   */
  readonly caseSensitive?: boolean;

  /** Style payload — what to apply when the rule matches. Per D5. */
  readonly style: ConditionalFormattingStyle;

  /**
   * Rule priority (higher wins). Ties broken by registration order
   * (later-registered wins). Default: `0`.
   */
  readonly priority?: number;

  /**
   * Escape-hatch consumer predicate. When set, the rule matches iff
   * `when(row, columnId, value)` returns truthy. The `operator` +
   * `value` fields are IGNORED when `when` is set.
   *
   * Setting `when` makes the rule NON-SERIALIZABLE (the callback is a
   * function). For consumer-defined operators that fit the registry's
   * shape, prefer `defineOperator(...)` which keeps the rule serializable.
   *
   * This is an ESCAPE HATCH, not the primary path. The primary path
   * is the declarative `operator + value` shape.
   */
  readonly when?: (
    row: unknown,
    columnId: string,
    value: unknown,
  ) => boolean;
}

/**
 * Color scale spec — per-cell background interpolation across a column's
 * min..max value domain. Pro (`'conditionalFormatting.excelParity'`).
 */
export interface ColorScaleSpec {
  readonly id: string;
  readonly columnId: string;
  readonly kind: 'two-color' | 'three-color';
  /** Endpoints. For 'two-color', `[min, max]`; for 'three-color', `[min, mid, max]`. */
  readonly stops: readonly ColorScaleStop[];
  /** Optional value-domain override. When omitted, scanned from the column. */
  readonly domain?: { min: number; max: number; mid?: number };
}

export interface ColorScaleStop {
  /** Position along the scale: 0 (min) → 0.5 (mid) → 1 (max). */
  readonly position: number;
  /** Endpoint color: theme token or raw CSS color. */
  readonly color: ConditionalFormattingToken | string;
}

/**
 * Data bar spec — per-cell inner `<div>` whose width is interpolated against
 * the column's min..max domain. Pro.
 */
export interface DataBarSpec {
  readonly id: string;
  readonly columnId: string;
  /** Bar color: theme token (defaults to `'info'` via `--gf-cf-emphasis-info`). */
  readonly color?: ConditionalFormattingToken | string;
  /** Optional value-domain override. When omitted, scanned from the column. */
  readonly domain?: { min: number; max: number };
  /** Whether to render the bar on negative values too (split-axis at zero).
   *  v1: typed as `false` only — negative-value data bars deferred. */
  readonly showNegative?: false;
}

/**
 * Icon set spec — per-cell prefix icon picked from breakpoint-ordered steps.
 * Pro.
 */
export interface IconSetSpec {
  readonly id: string;
  readonly columnId: string;
  /** Breakpoints + icons. Order: ascending by `threshold` (silently sorted). */
  readonly steps: readonly IconStep[];
}

export interface IconStep {
  /** Value threshold — cell value must be >= this to use this icon. */
  readonly threshold: number;
  /** Icon name from the built-in set, or a React node. */
  readonly icon: BuiltinIconName | unknown;
  /** Optional color override (theme token or raw). */
  readonly color?: ConditionalFormattingToken | string;
}

export type BuiltinIconName =
  | 'arrow-up' | 'arrow-down' | 'arrow-right'
  | 'circle-green' | 'circle-yellow' | 'circle-red'
  | 'check' | 'x' | 'dash';
