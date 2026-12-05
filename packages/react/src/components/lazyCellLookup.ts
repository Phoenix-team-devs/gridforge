import { createCell } from '@tanstack/react-table';
import type { Cell, Row, Table } from '@tanstack/react-table';

/**
 * Lazy per-(row, columnId) TanStack cell lookup.
 *
 * `row.getVisibleCells()` materialises a cell for EVERY leaf column — at
 * 10,000 columns that is 10,000 `createCell` calls per row per column-set
 * change, when a windowed renderer touches ~20 of them. This helper creates
 * only the cells actually rendered and caches them per row so cell identity
 * is stable across renders (`GridBodyCell`'s memo comparator relies on
 * `prev.cell === next.cell`).
 *
 * Invalidation: a cached cell is reused only while its `column` object is
 * the current one for that id — TanStack rebuilds column instances whenever
 * the column defs change, so a stale cell can never be served. GridForge
 * does not use TanStack `columnVisibility`, so "visible cells" ≡ "all
 * cells" and skipping the visibility filter is behaviour-preserving.
 */
const rowCellCache = new WeakMap<Row<any>, Map<string, Cell<any, unknown>>>();

export function getRowCellById(
  table: Table<any>,
  row: Row<any>,
  columnId: string
): Cell<any, unknown> | undefined {
  const column = table.getColumn(columnId);
  if (!column) return undefined;
  let byId = rowCellCache.get(row);
  if (!byId) {
    byId = new Map();
    rowCellCache.set(row, byId);
  }
  const cached = byId.get(columnId);
  if (cached && cached.column === column) return cached;
  const cell = createCell(table, row, column, columnId);
  byId.set(columnId, cell);
  return cell;
}
