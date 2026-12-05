import type { ColumnFormat } from '../formatting/types';

/**
 * GridForge filter model. A recursive expression tree of group nodes
 * (AND / OR composition) and filter-leaf nodes (per-column operator + value).
 *
 * Serializable JSON (no functions, no symbols) — consumers can round-trip via
 * `JSON.stringify` / `JSON.parse` for URL or storage persistence.
 *
 * The empty tree is the canonical "no filters active" form:
 *   `{ type: 'and', children: [] }`
 *
 * `setFilterModel(null)` and `setFilterModel(undefined)` are no-ops;
 * `setFilterModel({ type: 'and', children: [] })` clears all filters.
 */
export type FilterExpression = FilterGroup | FilterLeaf;

export interface FilterGroup {
  readonly type: 'and' | 'or';
  readonly children: readonly FilterExpression[];
}

export interface FilterLeaf {
  readonly type: 'filter';
  readonly columnId: string;
  readonly operator: FilterOperator;
  readonly value: FilterLeafValue;
  /**
   * Case-sensitivity flag for text + string-coercible operators. Default
   * `false` (case-insensitive — preserves the existing `headerFilter: true`
   * behavior). Ignored by operators that have no case axis (numeric
   * comparisons, the empty-axis operators).
   */
  readonly caseSensitive?: boolean;
}

/**
 * Operator string union. Held as a string union (not an enum) so JSON
 * round-trips are trivial and forward-compat additions are additive without
 * value-mapping work.
 */
export type FilterOperator =
  // text
  | 'contains' | 'not-contains' | 'equals' | 'not-equals'
  | 'starts-with' | 'ends-with'
  // number
  | 'gt' | 'gte' | 'lt' | 'lte' | 'between'
  // date / time
  | 'before' | 'after'
  // boolean — uses `'equals'` from the text/number axis
  // universal empty-axis
  | 'is-empty' | 'is-not-empty'
  // consumer-defined operators register additional string keys at runtime
  // (see `operatorRegistry`).
  // `Record<never, never>` rather than `{}`: same "keep the literal-union autocomplete
  // while still accepting any string" idiom, without the banned `{}` type.
  | (string & Record<never, never>);

/**
 * `FilterLeaf.value` varies by operator (D2 table):
 * - Text operators: `string`.
 * - Number `equals` / `not-equals` / `gt` / `gte` / `lt` / `lte`: `number`.
 *   `between`: `[number, number]` (inclusive on both ends).
 * - Date/time `equals` / `not-equals` / `before` / `after`: ISO-8601 string
 *   or `Date`. `between`: `[ISO-string-or-Date, ISO-string-or-Date]`.
 * - Boolean `equals`: `boolean`.
 * - `is-empty` / `is-not-empty`: ignored (canonical: `null`).
 */
export type FilterLeafValue =
  | string | number | boolean | Date | null
  | readonly [number, number]
  | readonly [string, string]
  | readonly [Date, Date]
  | readonly [string | Date, string | Date]
  | readonly [number | null, number | null]
  | readonly [string | Date | null, string | Date | null];

/**
 * Per-column refinement of header-filter behavior. All fields optional; each
 * overlays on the type-inferred default for the column's type.
 */
export interface ColumnFilterConfig {
  /**
   * Overrides the type-inferred default operator. Invalid operators for the
   * column's type silently fall back to the type default.
   */
  defaultOperator?: FilterOperator;
  /**
   * Restricts the operator dropdown to a subset of the type's operators.
   * Defaults to the full per-type set.
   */
  allowOperators?: readonly FilterOperator[];
  /**
   * Overrides the global default (`false`) for this column's text +
   * string-coercible operators.
   */
  defaultCaseSensitive?: boolean;
  /**
   * Overrides `config.headerFilter.commitMode` for this column only. When
   * set, this value wins over the grid-level default. When unset, the
   * grid-level default applies.
   *
   * Same value vocabulary as `config.headerFilter.commitMode`:
   * - `'live'` — debounced live commit (250 ms) + blur / Enter.
   * - `'blur'` — blur / Enter only.
   *
   * Implemented by `@gridforge/react-pro`; without it the grid-level value applies and a
   * development message is logged.
   */
  commitMode?: 'live' | 'blur';
}

/**
 * Header-filter config (Community; OR across columns and per-column `commitMode` fire the
 * existing `'headerFilter'` license-violation key).
 *
 * Per-column refinement: `column.filter: ColumnFilterConfig`.
 * Per-column activation: `column.headerFilter: boolean` (unchanged).
 */
export interface HeaderFilterConfig {
  /**
   * Master switch for the header-filter feature. Default: `true`. When
   * `false`, no header-filter UI renders (popover icon hidden, inline row
   * hidden), the imperative ref API (`setFilterModel` / `getFilterModel`)
   * is a no-op returning the empty tree, and the `'headerFilter'` violation
   * does NOT fire even on Basic + `column.headerFilter: true` (the master
   * switch suppresses opt-in activation; Code-of-Honor predicate is
   * `enabled !== false && (has-headerFilter-true || has-column-filter)`).
   * Turning it from `true` to `false` clears a non-empty stored model and fires
   * `onFilterChanged(emptyTree, previousTree)`; turning it back on starts with
   * no filter.
   */
  enabled?: boolean;
  /**
   * UI layout for the per-column filter affordance. Default: `'inline'`.
   * - `'popover'`: filter icon in each header cell opens a popover.
   * - `'inline'`: floating-filter row renders below each header row.
   * - `'both'`: both surfaces render; popover supports multi-leaf-per-column
   *   composition ("Add another condition" appends an AND leaf).
   */
  layout?: 'popover' | 'inline' | 'both';
  /**
   * Global default for the `caseSensitive` flag on text + string-coercible
   * operators. Per-leaf `caseSensitive?: boolean` and per-column
   * `column.filter.defaultCaseSensitive` overlay this. Default: `false`.
   */
  defaultCaseSensitive?: boolean;
  /**
   * Commit cadence for every header-filter value input (text, number, date,
   * datetime, time, range-number, range-date typing paths). Default: `'live'`.
   *
   * - `'live'` — the input commits after 250 ms of no keystroke AND
   *   immediately on blur / Enter. Recommended for text-heavy filters and
   *   for grids where the consumer wants the filter to refine as the user
   *   types.
   * - `'blur'` — the input commits on blur and Enter only. No mid-typing
   *   commit. Recommended for grids where partial intermediate values
   *   (e.g., `1` while typing `1234`, or `2026-05-2X` while typing a date)
   *   would produce disorienting mid-typing filter flashes.
   *
   * Calendar-pick paths on date / datetime / time columns are unaffected —
   * those commit immediately on selection per the existing
   * `HeaderFilterDatePicker` contract. Boolean `<select>` is also
   * unaffected (native change-event commit).
   *
   * Per-column override: `column.filter.commitMode` takes precedence over
   * this grid-level default. Implemented by `@gridforge/react-pro`; without it the grid-level
   * value applies and a development message is logged.
   */
  commitMode?: 'live' | 'blur';
}

/**
 * Per-type validity hint. The popover / inline operator dropdown filters
 * its list to operators whose `appliesToTypes` includes the column's
 * `meta.format.type`-derived axis (`'text' | 'number' | 'date' | 'boolean'`).
 * The `'universal'` axis means the operator applies to every type
 * (e.g., `is-empty`, `is-not-empty`).
 */
export type OperatorTypeAxis = 'text' | 'number' | 'date' | 'boolean' | 'universal';

/**
 * Hint used by the value-input dispatcher to pick the correct HTML control.
 */
export type ValueInputKind =
  | 'text'        // <input type="text">
  | 'number'      // <input type="number">
  | 'date'        // <input type="date">
  | 'datetime'    // <input type="datetime-local">
  | 'time'        // <input type="time">
  | 'boolean'     // <select> with true / false
  | 'range-number'    // two <input type="number"> for `between`-like operators
  | 'range-date'      // two date inputs for `between`-like date operators
  | 'none';       // no value input (empty-axis operators)

/**
 * Definition of a single operator. Consumers register custom operators via
 * `defineOperator(...)`; built-in operators are defined the same way and
 * registered at module load.
 */
export interface OperatorDefinition {
  /**
   * String key — must be unique across the registry. Public from first
   * registration; renaming is a breaking change for consumers using it.
   */
  key: string;
  /** Display label shown in the popover / inline operator dropdown. */
  label: string;
  /**
   * Per-type validity hint (controls which operator dropdowns show this
   * operator). One axis per definition; for cross-axis operators, register
   * multiple definitions or use `'universal'`.
   */
  appliesToTypes: readonly OperatorTypeAxis[];
  /**
   * Value-input kind hint. The UI dispatcher uses this to pick the HTML
   * control rendered next to the operator dropdown.
   */
  valueInputKind: ValueInputKind;
  /**
   * Whether case-sensitivity applies to this operator. `false` for numeric
   * / date / boolean / empty-axis operators. Drives whether the
   * `caseSensitive` flag on a leaf takes effect.
   */
  caseSensitive: boolean;
  /**
   * Whether this operator ignores its `value` field (the empty-axis
   * operators). Drives `isFilterActive` derivation.
   */
  ignoresValue: boolean;
  /**
   * Per-operator "is value empty" predicate. Drives `isFilterActive`.
   * For `ignoresValue: true` operators, this returns `false`
   * unconditionally (they always count as active).
   */
  isValueEmpty: (leafValue: FilterLeafValue) => boolean;
  /**
   * Per-operator predicate. Returns `true` iff the cell value matches the
   * leaf's value under this operator's semantics. `caseSensitive` is the
   * resolved flag (per-leaf > per-column > global default).
   *
   * `opts` carries the per-leaf column-format and grid-level default
   * locale so operators can coerce typed input against the column's display
   * format (e.g., the date-axis branches of `startsWithOp` / `equalsOp`).
   * Both fields are optional — existing operators that destructure only
   * `caseSensitive` continue to work unchanged; consumer-defined operators
   * may opt into format-aware behavior by reading the new fields directly.
   */
  applies: (
    cellValue: unknown,
    leafValue: FilterLeafValue,
    opts: {
      caseSensitive: boolean;
      /**
       * The column's display format (from `column.meta.format`).
       * Operators consume this to derive the locale-format token
       * used for typed-input coercion. `undefined` when the column has no
       * format declared.
       */
      columnFormat?: ColumnFormat;
      /**
       * The grid-level default locale (from `config.formatting.defaultLocale`).
       * Passed alongside `columnFormat` so the format token is resolved
       * with the same locale chain the cell formatter uses
       * (`column.meta.format.locale` overrides `defaultLocale`). `undefined`
       * when the grid has no locale configured (`Intl` default applies).
       */
      defaultLocale?: string;
    }
  ) => boolean;
}
