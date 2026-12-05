import { isFilterActive, type FilterExpression } from '@gridforge/react-core';

/**
 * OR across columns:
 * true when the tree holds an `or` group, at any depth, with at least two active children whose
 * active leaves reference more than one column. Inactive leaves (empty value) are not counted, so
 * `or[and[A, B]]` and an `or` on one column are Community. Without a module that accepts the shape
 * the grid refuses such a model; the Pro licence gate uses the same predicate
 * through `@gridforge/react/internal`.
 */
export function hasOrAcrossColumns(node: FilterExpression): boolean {
  if (node.type === 'filter') return false;
  if (node.type === 'or') {
    const active = node.children.filter(isFilterActive);
    if (active.length >= 2) {
      const columns = new Set<string>();
      for (const child of active) collectActiveColumns(child, columns);
      if (columns.size > 1) return true;
    }
  }
  return node.children.some(hasOrAcrossColumns);
}

function collectActiveColumns(node: FilterExpression, out: Set<string>): void {
  if (node.type === 'filter') {
    if (isFilterActive(node)) out.add(node.columnId);
    return;
  }
  for (const child of node.children) collectActiveColumns(child, out);
}
