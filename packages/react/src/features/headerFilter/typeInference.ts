/**
 * Per-column operator-axis inference + default-operator resolution.
 */
import type {
  FilterOperator,
  GridColumn,
  OperatorTypeAxis,
} from '@gridforge/react-core';
import {
  listOperators,
  getOperatorDefinition,
} from '@gridforge/react-core';

/**
 * Per-type default operator.
 *
 * Text → `contains`; number → `'starts-with'`; date / boolean → `equals`. Number
 * uses `'starts-with'` so that under `commitMode: 'live'` (the default) the
 * typed-input number axis narrows monotonically as the user types.
 *
 * Date stays `'equals'`: the calendar picker (`HeaderFilterDatePicker` → `react-datepicker`) swallows
 * mid-typing values; only complete parseable dates dispatch via `onChange`,
 * so `'starts-with'` could never narrow as the user types. `appliesToTypes`
 * retains `'date'` so consumers who provide a free-text typing input can opt
 * back into `'starts-with'` per column via `column.filter.defaultOperator`.
 *
 * Text and boolean defaults remain unchanged.
 */
const DEFAULT_OPERATOR_PER_AXIS: Record<OperatorTypeAxis, FilterOperator> = {
  text: 'contains',
  number: 'starts-with',
  date: 'equals',
  boolean: 'equals',
  universal: 'is-empty',
};

/**
 * Derive the operator type axis for a column from its `meta.format.type`.
 *
 * - `'number' | 'currency' | 'percent'` → `'number'`
 * - `'date' | 'datetime' | 'time'` → `'date'`
 * - `'boolean'` → `'boolean'`
 * - anything else (including unset / `'string'`) → `'text'`
 */
export function resolveColumnAxis(
  column: GridColumn<any>
): Exclude<OperatorTypeAxis, 'universal'> {
  const formatType = (column as any)?.meta?.format?.type as string | undefined;
  if (formatType === 'number' || formatType === 'currency' || formatType === 'percent') {
    return 'number';
  }
  if (formatType === 'date' || formatType === 'datetime' || formatType === 'time') {
    return 'date';
  }
  if (formatType === 'boolean') {
    return 'boolean';
  }
  return 'text';
}

/**
 * The set of operators applicable to this column at v1. Includes operators
 * whose `appliesToTypes` contains the column's axis OR the `'universal'`
 * axis. Restricted by `column.filter.allowOperators` when set.
 *
 * Custom operators registered via `defineOperator(...)` integrate
 * automatically.
 */
export function resolveOperatorSetForColumn(
  column: GridColumn<any>
): readonly FilterOperator[] {
  const axis = resolveColumnAxis(column);
  const all = listOperators();
  const applicable = all.filter((def) => {
    return def.appliesToTypes.includes(axis) || def.appliesToTypes.includes('universal');
  });
  const keys = applicable.map((def) => def.key as FilterOperator);
  const allow = (column as any)?.filter?.allowOperators as readonly FilterOperator[] | undefined;
  if (allow && allow.length > 0) {
    const allowSet = new Set(allow);
    const restricted = keys.filter((k) => allowSet.has(k));
    if (restricted.length > 0) return restricted;
    // Empty restriction → fall back to full type set (degenerate config).
    return keys;
  }
  return keys;
}

/**
 * Resolve the default operator for this column.
 *
 * Order of precedence:
 * 1. `column.filter.defaultOperator` (if valid for the column's type)
 * 2. The first operator in `column.filter.allowOperators` (if set)
 * 3. The type axis's default (`'contains'` for text, `'equals'` for others)
 */
export function resolveDefaultOperator(
  column: GridColumn<any>
): FilterOperator {
  const set = resolveOperatorSetForColumn(column);
  const setKeys = new Set(set);
  const override = (column as any)?.filter?.defaultOperator as FilterOperator | undefined;
  if (override && setKeys.has(override)) {
    const def = getOperatorDefinition(override as string);
    if (def) return override;
  }
  const axis = resolveColumnAxis(column);
  const axisDefault = DEFAULT_OPERATOR_PER_AXIS[axis];
  if (setKeys.has(axisDefault)) return axisDefault;
  // Fallback — return the first registered operator in the column's set.
  return set[0] ?? 'contains';
}

/**
 * Resolve the effective `caseSensitive` flag for a leaf, given the precedence
 * chain (per-leaf > per-column > global default).
 */
export function resolveLeafCaseSensitive(
  column: GridColumn<any>,
  leafCaseSensitive: boolean | undefined,
  globalDefault: boolean
): boolean {
  if (typeof leafCaseSensitive === 'boolean') return leafCaseSensitive;
  const perColumn = (column as any)?.filter?.defaultCaseSensitive as boolean | undefined;
  if (typeof perColumn === 'boolean') return perColumn;
  return globalDefault;
}

/**
 * Whether a column takes part in the inline header filter (`headerFilter: true`
 * or a `filter` set). Shared by `HeaderFilterInline`, the header rows'
 * `showInlineRow` rule and `PinnedPaneLayout`'s grid-level flag.
 */
export function columnIsActivated(column: GridColumn<any>): boolean {
  const c = column as any;
  return c.headerFilter === true || c.filter != null;
}
