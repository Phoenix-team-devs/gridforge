/**
 * Tree-manipulation helpers used by `HeaderFilterPopover` and
 * `HeaderFilterInline` to produce updated `FilterExpression` trees while
 * preserving the rest of the model (cross-column leaves).
 */
import type {
  FilterExpression,
  FilterGroup,
  FilterLeaf,
  FilterLeafValue,
  FilterOperator,
} from '@gridforge/react-core';
import { hasOrAcrossColumns } from './orAcrossColumns';

export const EMPTY_TREE: FilterExpression = { type: 'and', children: [] };

/**
 * Collect every leaf in the tree (depth-first) that targets the given column.
 */
export function collectLeavesForColumn(
  tree: FilterExpression,
  columnId: string
): readonly FilterLeaf[] {
  const out: FilterLeaf[] = [];
  walk(tree, (leaf) => {
    if (leaf.columnId === columnId) out.push(leaf);
  });
  return out;
}

function walk(node: FilterExpression, visit: (leaf: FilterLeaf) => void): void {
  if (node.type === 'and' || node.type === 'or') {
    for (const child of node.children) walk(child, visit);
    return;
  }
  if (node.type === 'filter') visit(node);
}

/**
 * Find the first leaf in the tree targeting the given column. Returns
 * `undefined` if none exists.
 */
export function findFirstLeafForColumn(
  tree: FilterExpression,
  columnId: string
): FilterLeaf | undefined {
  let found: FilterLeaf | undefined;
  walk(tree, (leaf) => {
    if (!found && leaf.columnId === columnId) found = leaf;
  });
  return found;
}

/**
 * Remove every leaf in the tree targeting the given column. Empty
 * non-root groups are pruned.
 */
export function removeLeavesForColumn(
  tree: FilterExpression,
  columnId: string
): FilterExpression {
  const pruned = prune(tree, columnId);
  if (pruned == null) {
    return { type: 'and', children: [] };
  }
  // Ensure root remains a group.
  if (pruned.type === 'filter') {
    return { type: 'and', children: [pruned] };
  }
  return pruned;
}

function prune(
  node: FilterExpression,
  columnId: string
): FilterExpression | null {
  if (node.type === 'and' || node.type === 'or') {
    const next: FilterExpression[] = [];
    for (const child of node.children) {
      const p = prune(child, columnId);
      // An emptied child group is dropped (an empty `or` would hide every row, an
      // empty `and` inside an `or` would pass every row); the node itself is still returned, so
      // the root keeps its type.
      if (p != null && !((p.type === 'and' || p.type === 'or') && p.children.length === 0)) {
        next.push(p);
      }
    }
    if (next.length === 0) {
      // An emptied group is returned to the caller, which drops it unless it is the root (the
      // root keeps its type).
      return { type: node.type, children: [] };
    }
    return { type: node.type, children: next };
  }
  if (node.type === 'filter' && node.columnId === columnId) return null;
  return node;
}

/**
 * Replace every leaf in the tree targeting the given column with `nextLeaves`
 * (placed at the root under an `'and'` sub-group if more than one). Cross-
 * column leaves preserved.
 *
 * If `nextLeaves` is empty, the column's leaves are removed entirely.
 *
 * `joinOrAcrossWithAnd` (set by the header UI when no module accepts OR across columns):
 * if appending under the root would combine different columns with OR,
 * the result is `and[<tree without the column>, <new part>]` instead, so the new column
 * narrows the existing group.
 */
export function replaceColumnLeaves(
  tree: FilterExpression,
  columnId: string,
  nextLeaves: readonly FilterLeaf[],
  joinOrAcrossWithAnd = false
): FilterExpression {
  const removed = removeLeavesForColumn(tree, columnId);
  if (nextLeaves.length === 0) return removed;
  // Append the new leaves at the root level (under the existing root group).
  const root: FilterGroup =
    removed.type === 'and' || removed.type === 'or'
      ? (removed as FilterGroup)
      : { type: 'and', children: [removed] };
  // Multi-leaf-per-column composes as an inner AND sub-group (the
  // popover's Add condition uses AND).
  const newPart: FilterExpression =
    nextLeaves.length === 1 ? nextLeaves[0] : { type: 'and', children: nextLeaves };
  const appended: FilterGroup = { type: root.type, children: [...root.children, newPart] };
  if (joinOrAcrossWithAnd && hasOrAcrossColumns(appended)) {
    return { type: 'and', children: [root, newPart] };
  }
  return appended;
}

/**
 * Build a new leaf for the column.
 */
export function makeLeaf(
  columnId: string,
  operator: FilterOperator,
  value: FilterLeafValue,
  caseSensitive: boolean | undefined
): FilterLeaf {
  const leaf: FilterLeaf =
    typeof caseSensitive === 'boolean'
      ? { type: 'filter', columnId, operator, value, caseSensitive }
      : { type: 'filter', columnId, operator, value };
  return leaf;
}

/**
 * Single-leaf-per-column upsert. Used by the inline floating row.
 * Replaces (or removes if `nextLeaf == null`) the column's leaf at the root
 * level. Cross-column leaves preserved. `joinOrAcrossWithAnd` is forwarded to
 * `replaceColumnLeaves`.
 */
export function upsertSingleLeafForColumn(
  tree: FilterExpression,
  columnId: string,
  nextLeaf: FilterLeaf | null,
  joinOrAcrossWithAnd = false
): FilterExpression {
  if (nextLeaf == null) return removeLeavesForColumn(tree, columnId);
  return replaceColumnLeaves(tree, columnId, [nextLeaf], joinOrAcrossWithAnd);
}

/**
 * Deep-clone the tree. Used by `getFilterModel` so consumers cannot mutate
 * internal state.
 */
export function cloneTree(tree: FilterExpression): FilterExpression {
  if (tree.type === 'and' || tree.type === 'or') {
    return {
      type: tree.type,
      children: tree.children.map(cloneTree),
    };
  }
  if (tree.type !== 'filter') {
    // Unreachable in well-formed trees.
    return { type: 'and', children: [] };
  }
  // Clone array values to break aliasing.
  const value: FilterLeafValue =
    Array.isArray(tree.value)
      ? ([...(tree.value as readonly unknown[])] as unknown as FilterLeafValue)
      : (tree.value as FilterLeafValue);
  return {
    type: 'filter',
    columnId: tree.columnId,
    operator: tree.operator,
    value,
    ...(typeof tree.caseSensitive === 'boolean' ? { caseSensitive: tree.caseSensitive } : {}),
  };
}
