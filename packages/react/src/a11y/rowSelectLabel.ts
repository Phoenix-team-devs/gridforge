import type { Column, Row, Table } from '@tanstack/react-table';
import { getFormatterForColumn } from '@gridforge/react-core';
import { getRowCellById } from '../components/lazyCellLookup';
import { isFormulaText } from '../formatting/formulaText';
import { gridMessages } from './gridMessages';

/**
 * Accessible name of a row's selection checkbox.
 *
 * Identity = the display text of the row's first visible data cell: the first column, left to right
 * on screen (left-pinned, then scrolling, then right-pinned, after any column reorder), that is not
 * the checkbox column and is not hidden. `visualOrder` is the grid's own visual column order
 * (`globalColumnIndexById`, built in that order), so pinning and reorder are followed. The text is
 * formatted the way the cell is: `getFormatterForColumn` with the same `FormatContext` the cell passes
 * (`rowIndex` = the row's data index, `columnId`, `row` = `row.original`, `column`, and `locale` from `defaultLocale`), the helper
 * copy and export also use. Falls back to `Select row number <n>`, the 1-based displayed position (`rowIndex + 1`, so it follows
 * sort and filter) when that cell is empty, not text-like (boolean, object, array, NaN), a formula (any
 * string whose first non-space character is `=`; its result is not evaluated here: this runs once per
 * rendered row), its formatter throws, or its formatter returns neither a string nor a number. The text
 * is whitespace-collapsed and not truncated. The Pro-internal `getDisplayValue` (formula results) is
 * applied to the cell, not to this name.
 */
export function getRowSelectLabel(
  table: Table<any>,
  row: Row<any>,
  rowIndex: number,
  checkboxColumnId: string,
  defaultLocale: string | undefined,
  visualOrder: ReadonlyMap<string, number>
): string {
  let column: Column<any> | undefined;
  for (const id of visualOrder.keys()) {
    const c = id === checkboxColumnId ? undefined : table.getColumn(id);
    if (c?.getIsVisible()) {
      column = c;
      break;
    }
  }
  const fallback = gridMessages.selectRowNumber(rowIndex + 1);
  if (!column) return fallback;
  const value = getRowCellById(table, row, column.id)?.getValue();
  const textLike =
    typeof value === 'string' ||
    (typeof value === 'number' && !Number.isNaN(value)) ||
    value instanceof Date;
  if (!textLike || isFormulaText(value)) return fallback;
  let shown: unknown;
  try {
    // The same FormatContext the cell passes (useGridColumns): a `format.display` that reads
    // `ctx.row` / `ctx.rowIndex` / `ctx.columnId` must see what it sees on screen.
    const ctx = {
      rowIndex: row.index,
      columnId: column.id,
      row: row.original,
      column: column.columnDef as any,
    };
    // `locale` is not repeated here: getFormatterForColumn fills `ctx.locale` from `defaultLocale`.
    shown = getFormatterForColumn(column.columnDef as any, value, defaultLocale, ctx)(value);
  } catch {
    return fallback;
  }
  // A custom `format.display` can return a node or an object: never print "[object Object]".
  if (typeof shown !== 'string' && typeof shown !== 'number') return fallback;
  const text = String(shown).replace(/\s+/g, ' ').trim();
  return text ? gridMessages.selectRow(text) : fallback;
}
