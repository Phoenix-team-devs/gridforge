import type {
  RangeSelection,
  CellPosition,
  GridColumn,
  GetCellValue,
  CellChangeHandler,
} from '@gridforge/react-core';

/** Copy-time flavor options, sourced from `config.clipboard.copy`. */
export interface ClipboardCopyOptions {
  /** Publish `text/html` alongside `text/plain`. Default `true`. */
  html?: boolean;
}

interface ClipboardData {
  data: string[][];
  range: RangeSelection;
}

export const ROW_SELECTION_CHECKBOX_COLUMN_ID = '__gf_row_select__';

/**
 * True when at least one row contributed a field. A selection covering only system
 * columns (e.g. a cell range painted across the row-select checkbox column)
 * skips every column, leaving one empty row per selected row. Joining that
 * produces bare newlines, which would overwrite whatever the user already had on the
 * clipboard with blank lines. Nothing to copy means the clipboard is left alone.
 */
const hasAnyField = (rows: readonly string[][]): boolean => rows.some((row) => row.length > 0);

/**
 * Clipboard payload builders.
 *
 * A cell value holding a tab or a line break cannot survive a plain-text TSV: on paste the
 * tab becomes an extra column and the newline an extra row, shifting every following column.
 * Quoting the field is not enough on its own — spreadsheets do **not** apply RFC-4180
 * un-quoting to pasted `text/plain`, so a quoted field arrives with its quotes showing
 * (measured in Google Sheets, 2026-09-01). The fix is therefore two payloads:
 *
 * - `text/html`, an HTML table, which is what Excel and Google Sheets actually read for cell
 *   structure. Boundaries are carried by markup, so no escaping convention is involved and a
 *   quote or a tab in a value is simply text.
 * - `text/plain`, the TSV, for plain-text targets and for GridForge's own paste. Here quoting
 *   is unavoidable, but it is applied only when the field genuinely needs it, so ordinary
 *   values — including quote-bearing ones — are byte-identical to what copy produced before.
 */

const escapeHtml = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const toHtmlTable = (rows: readonly string[][]): string =>
  `<table>${rows
    .map(
      (row) =>
        `<tr>${row
          .map((cell) => `<td>${escapeHtml(cell).replace(/\r\n|\r|\n/g, '<br>')}</td>`)
          .join('')}</tr>`
    )
    .join('')}</table>`;

/**
 * Quote only what the TSV grammar cannot carry: a delimiter, a line break, or a leading quote
 * (which the reader below would otherwise take as a field opener). A value such as
 * `He said "hi"` is left exactly as-is — quoting it would make it *worse* in every plain-text
 * target, since nothing un-quotes it there.
 */
const escapeTsvField = (field: string): string =>
  /[\t\n\r]/.test(field) || field.startsWith('"')
    ? `"${field.replace(/"/g, '""')}"`
    : field;

const toTsv = (rows: readonly string[][]): string =>
  rows.map((row) => row.map(escapeTsvField).join('\t')).join('\n');

/**
 * Writes both flavors when `html` is on and the browser supports it, plain text alone
 * otherwise (`config.clipboard.copy.html`). `write()` is
 * rejected outside a user gesture in Safari and absent in jsdom, so the fallback is not
 * optional — losing the HTML flavor degrades cell fidelity, losing the write loses the copy.
 */
const writeClipboard = async (rows: readonly string[][], html: boolean): Promise<void> => {
  const text = toTsv(rows);
  const ClipboardItemCtor = (globalThis as { ClipboardItem?: typeof ClipboardItem }).ClipboardItem;

  if (
    html &&
    typeof ClipboardItemCtor === 'function' &&
    typeof navigator.clipboard?.write === 'function'
  ) {
    try {
      await navigator.clipboard.write([
        new ClipboardItemCtor({
          'text/plain': new Blob([text], { type: 'text/plain' }),
          'text/html': new Blob([toHtmlTable(rows)], { type: 'text/html' }),
        }),
      ]);
      return;
    } catch {
      // Fall through to the plain-text write below.
    }
  }

  await navigator.clipboard.writeText(text);
};

/** What a successful `copy` put on the clipboard (drives the SR announce). */
export interface CopyResult {
  /** 'row' when the row-selection branch ran; 'cell' for range / focused-cell copies. */
  unit: 'row' | 'cell';
  count: number;
}

/**
 * The Pro clipboard actions (supplied by `@gridforge/react-pro`), as the Community side sees them.
 * Copy is Community and lives here; paste and cut are Pro. The grid's handlers
 * call these only when the Pro side supplied them.
 */
export interface ClipboardPasteCutActions {
  cut<TData = any>(
    getCellValue: GetCellValue<TData>,
    columns: GridColumn[],
    selection: RangeSelection | null,
    focusedCell: CellPosition | null,
    selectedRows: Set<number>,
    visibleColumnIdsInVisualOrder: string[],
    clearCell: (rowIndex: number, columnId: string) => void,
    getDisplayValue?: (rowIndex: number, columnId: string) => string,
    options?: ClipboardCopyOptions
  ): Promise<void>;
  paste<TData = any, TRow = any>(
    startRow: number,
    startCol: number,
    rowCount: number,
    columns: GridColumn[],
    onCellChange: CellChangeHandler<TData, TRow>,
    parsePastedValue?: (input: string, rowIndex: number, columnId: string, column: GridColumn) => unknown
  ): Promise<void>;
}

/** Copy (Community). Paste and cut: `ClipboardPasteCut` in `./pro/`. */
export class ClipboardManager {
  private clipboardData: ClipboardData | null = null;

  /**
   * Copy selected cells to clipboard using getCellValue (controlled API).
   * When getDisplayValue is provided, uses it for formatted output (e.g. date/datetime/time as formatted string).
   *
   * Precedence: selectedRows > rangeSelection > focusedCell.
   * Row-checkbox selection is the more deliberate gesture and wins over an incidental cell range.
   */
  async copy<TData = any>(
    getCellValue: GetCellValue<TData>,
    columns: GridColumn[],
    selection: RangeSelection | null,
    focusedCell: CellPosition | null,
    selectedRows: Set<number>,
    visibleColumnIdsInVisualOrder: string[],
    getDisplayValue?: (rowIndex: number, columnId: string) => string,
    options?: ClipboardCopyOptions
  ): Promise<CopyResult | null> {
    const html = options?.html !== false;
    const hasRowSelection = selectedRows.size > 0;
    if (!hasRowSelection && !selection && !focusedCell) {
      return null;
    }

    const toText = (rowIdx: number, colId: string, rawValue: unknown): string =>
      getDisplayValue ? getDisplayValue(rowIdx, colId) : (rawValue?.toString() ?? '');

    // Multi-row copy (highest precedence)
    if (hasRowSelection) {
      const rowIndices = Array.from(selectedRows).sort((a, b) => a - b);
      const dataColumnIds = visibleColumnIdsInVisualOrder.filter(
        (id) => id !== ROW_SELECTION_CHECKBOX_COLUMN_ID
      );

      const copiedData: string[][] = rowIndices.map((rowIdx) =>
        dataColumnIds.map((columnId) => {
          const value = getCellValue(rowIdx, columnId);
          return toText(rowIdx, columnId, value);
        })
      );

      if (!hasAnyField(copiedData)) return null;

      await writeClipboard(copiedData, html);

      // Multi-row selection may be non-contiguous; storing it as a single RangeSelection
      // would misrepresent the source shape. Paste consumes the OS clipboard text directly,
      // so clearing the internal store has no functional impact on paste.
      this.clipboardData = null;
      return { unit: 'row', count: rowIndices.length };
    }

    // Single cell copy
    if (!selection && focusedCell) {
      if (focusedCell.columnId === ROW_SELECTION_CHECKBOX_COLUMN_ID) return null;
      const value = getCellValue(focusedCell.rowIndex, focusedCell.columnId);
      const textToCopy = toText(focusedCell.rowIndex, focusedCell.columnId, value);
      await writeClipboard([[textToCopy]], html);
      return { unit: 'cell', count: 1 };
    }

    // Range copy. `selection.startCol/endCol` are visual indices into
    // `visibleColumnIdsInVisualOrder` (which includes any system column like the
    // row-selection checkbox when `selection.row !== 'none'`). The `columns` arg
    // is the raw consumer-facing column list (no system columns), so it cannot
    // be indexed directly with the range's colIdx — that would be off-by-one
    // whenever the row-checkbox column is present. Use the visual-order array
    // for index→id mapping; skip the checkbox column if it falls inside the range.
    if (selection) {
      const minRow = Math.min(selection.startRow, selection.endRow);
      const maxRow = Math.max(selection.startRow, selection.endRow);
      const minCol = Math.min(selection.startCol, selection.endCol);
      const maxCol = Math.max(selection.startCol, selection.endCol);

      const copiedData: string[][] = [];

      for (let rowIdx = minRow; rowIdx <= maxRow; rowIdx++) {
        const rowData: string[] = [];
        for (let colIdx = minCol; colIdx <= maxCol; colIdx++) {
          const columnId = visibleColumnIdsInVisualOrder[colIdx];
          if (!columnId || columnId === ROW_SELECTION_CHECKBOX_COLUMN_ID) continue;
          const value = getCellValue(rowIdx, columnId);
          rowData.push(toText(rowIdx, columnId, value));
        }
        copiedData.push(rowData);
      }

      if (!hasAnyField(copiedData)) return null;

      await writeClipboard(copiedData, html);

      this.clipboardData = {
        data: copiedData,
        range: selection,
      };
      // Count what actually landed (the checkbox column, if inside the range, was skipped).
      return { unit: 'cell', count: copiedData.reduce((n, row) => n + row.length, 0) };
    }
    return null;
  }

  /**
   * Get stored clipboard data
   */
  getStoredData(): ClipboardData | null {
    return this.clipboardData;
  }
}
