/**
 * Pure filter-expression evaluator + active-filter derivation +
 * structural-equality predicate.
 */
import type {
  FilterExpression,
  FilterGroup,
  FilterLeaf,
} from './types';
import type { ColumnFormat } from '../formatting/types';
import { getOperatorDefinition } from './operatorRegistry';

/**
 * Per-column context resolver. Returns the column's display format and the
 * grid-level default locale for the given `columnId`. Threaded from the
 * React-package layer (`useGridTable`) down to operators via `evalLeaf`.
 *
 * Backed by a `Map<columnId, ...>` in the consumer; optional everywhere
 * — `undefined` falls back to the no-format operator path (direct ISO matching).
 */
export interface ColumnFilterContext {
  columnFormat?: ColumnFormat;
  defaultLocale?: string;
}

export interface EvaluateFilterExpressionOptions {
  /**
   * Per-column context resolver. When omitted, operators receive
   * `columnFormat: undefined` and `defaultLocale: undefined` — equivalent to
   * the behavior before format-aware coercion.
   */
  columnContext?: ReadonlyMap<string, ColumnFilterContext>;
}

/**
 * Evaluate the tree against a single row. `getValue(columnId)` reads the
 * cell value for the leaf's column.
 *
 * Unknown operators evaluate to `true` (no constraint) — preserves
 * degradation if a tree references an operator that's been unregistered
 * post-load.
 */
export function evaluateFilterExpression(
  tree: FilterExpression,
  _row: unknown,
  getValue: (columnId: string) => unknown,
  options?: EvaluateFilterExpressionOptions,
): boolean {
  return evalNode(tree, getValue, options);
}

function evalNode(
  node: FilterExpression,
  getValue: (columnId: string) => unknown,
  options: EvaluateFilterExpressionOptions | undefined,
): boolean {
  if (node.type === 'and' || node.type === 'or') {
    const children = node.children;
    if (children.length === 0) {
      return node.type === 'and'; // vacuous AND = true, vacuous OR = false
    }
    if (node.type === 'and') {
      for (const child of children) {
        if (!evalNode(child, getValue, options)) return false; // short-circuit
      }
      return true;
    }
    // OR
    for (const child of children) {
      if (evalNode(child, getValue, options)) return true; // short-circuit
    }
    return false;
  }
  // Leaf node. Use a runtime type check to narrow to FilterLeaf so TS sees
  // the discriminated-union field set.
  if (node.type === 'filter') {
    return evalLeaf(node, getValue, options);
  }
  return true;
}

function evalLeaf(
  leaf: FilterLeaf,
  getValue: (columnId: string) => unknown,
  options: EvaluateFilterExpressionOptions | undefined,
): boolean {
  const def = getOperatorDefinition(leaf.operator);
  if (!def) return true; // unknown operator — no constraint
  const cellValue = getValue(leaf.columnId);
  const caseSensitive = def.caseSensitive ? (leaf.caseSensitive ?? false) : false;
  const ctx = options?.columnContext?.get(leaf.columnId);
  return def.applies(cellValue, leaf.value, {
    caseSensitive,
    columnFormat: ctx?.columnFormat,
    defaultLocale: ctx?.defaultLocale,
  });
}

/**
 * Tree-based filter-active derivation. The status-bar
 * `FilterActiveIndicator` consumes this; replaces today's
 * `columnFilters.length > 0` predicate.
 *
 * - Empty group (no children) → not active.
 * - Leaf with empty value (per operator's `isValueEmpty`) → not active.
 * - Leaf with `ignoresValue: true` (is-empty / is-not-empty) → always
 *   active.
 * - Unknown operator → not active.
 * - Group with at least one active descendant → active.
 */
export function isFilterActive(tree: FilterExpression): boolean {
  return isNodeActive(tree);
}

function isNodeActive(node: FilterExpression): boolean {
  if (node.type === 'and' || node.type === 'or') {
    for (const child of node.children) {
      if (isNodeActive(child)) return true;
    }
    return false;
  }
  // Leaf — narrow via discriminator check.
  if (node.type !== 'filter') return false;
  const def = getOperatorDefinition(node.operator);
  if (!def) return false;
  if (def.ignoresValue) return true;
  return !def.isValueEmpty(node.value);
}

/**
 * Structural equality on the tree. Used by `setFilterModel` to suppress
 * no-op `onFilterChanged` callbacks.
 *
 * - Group nodes compare equal iff `type` matches AND `children` are
 *   pair-wise equal in order.
 * - Leaf nodes compare equal iff `columnId`, `operator`, `caseSensitive`,
 *   and `value` all match. Arrays inside `value` compare element-wise.
 * - Date instances compare by `getTime()`.
 * - Mixed group/leaf shapes are unequal.
 */
export function isFilterExpressionEqual(
  a: FilterExpression,
  b: FilterExpression
): boolean {
  return nodesEqual(a, b);
}

function nodesEqual(a: FilterExpression, b: FilterExpression): boolean {
  if (a === b) return true;
  if (a.type !== b.type) return false;
  if (a.type === 'and' || a.type === 'or') {
    const bg = b as FilterGroup;
    if (a.children.length !== bg.children.length) return false;
    for (let i = 0; i < a.children.length; i++) {
      if (!nodesEqual(a.children[i], bg.children[i])) return false;
    }
    return true;
  }
  // Leaf branch — narrow both sides.
  const al: FilterLeaf = a as FilterLeaf;
  const bl: FilterLeaf = b as FilterLeaf;
  if (al.columnId !== bl.columnId) return false;
  if (al.operator !== bl.operator) return false;
  if ((al.caseSensitive ?? false) !== (bl.caseSensitive ?? false)) return false;
  return leafValuesEqual(al.value, bl.value);
}

function leafValuesEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a == null || b == null) return a === b;
  // Date pair-wise.
  if (a instanceof Date && b instanceof Date) {
    return a.getTime() === b.getTime();
  }
  // Array (range) pair-wise.
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!leafValuesEqual(a[i], b[i])) return false;
    }
    return true;
  }
  // NaN coalescing.
  if (typeof a === 'number' && typeof b === 'number') {
    if (Number.isNaN(a) && Number.isNaN(b)) return true;
    return a === b;
  }
  return false;
}
