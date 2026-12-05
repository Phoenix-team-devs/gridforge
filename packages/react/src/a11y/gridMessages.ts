/**
 * Screen-reader message templates for the grid status region.
 *
 * English strings ship today;
 * a future `config.messages?: Partial<GridMessages>` consumer override (the i18n
 * hook point) merges over these defaults. The shape of this module
 * is the contract the override will conform to.
 */

import type { FilterLeafValue, FilterOperator } from '@gridforge/react-core';
import { getOperatorDefinition } from '@gridforge/react-core';

export type SortDirection = 'ascending' | 'descending';

const featureNames: Record<string, string> = {
  'selection.cell.multi': 'Cell range selection',
  headerFilter: 'Header filter',
  contextMenu: 'Right-click menu',
  'validation.row': 'Row validation',
  'clipboard.paste': 'Paste',
  'clipboard.cut': 'Cut',
  'format.preset': 'Format presets',
  'theme.excel': 'Excel theme',
  'theme.finance': 'Finance theme',
  'theme.minimalPro': 'Pro minimal theme',
  'export.xlsx': 'Excel export',
  'export.pdf': 'PDF export',
  plugins: 'Plugin extension API',
  formulas: 'Formulas',
  fillHandle: 'Fill handle',
  aggregation: 'Aggregation',
  conditionalFormatting: 'Conditional formatting',
  'conditionalFormatting.excelParity': 'Conditional formatting (Excel parity)',
};

export const describeFeature = (key: string): string => featureNames[key] ?? key;

export const gridMessages = {
  sortApplied: (columnName: string, direction: SortDirection): string =>
    `Sorted by ${columnName} ${direction}`,

  sortCleared: (): string => 'Sort cleared',

  /**
   * Operator-aware filter-applied announcement. The per-operator phrasing
   * table is encoded inline below.
   */
  filterApplied: (
    columnName: string,
    operator: FilterOperator,
    value: FilterLeafValue,
    rowCount: number
  ): string => {
    const rowSuffix = `, ${rowCount} ${rowCount === 1 ? 'row' : 'rows'}`;
    const formatValueScalar = (v: FilterLeafValue): string => {
      if (v == null) return '';
      if (v instanceof Date) return Number.isNaN(v.getTime()) ? '' : v.toISOString();
      if (typeof v === 'number') return Number.isNaN(v) ? '' : String(v);
      if (typeof v === 'boolean') return v ? 'true' : 'false';
      return String(v);
    };
    const isNumericLike =
      typeof value === 'number' || typeof value === 'boolean';
    const isDateLike =
      value instanceof Date ||
      (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value));
    const numericStr = formatValueScalar(value);
    const quotedStr = `'${formatValueScalar(value)}'`;
    switch (operator) {
      case 'contains':
        return `Filtered ${columnName} contains ${quotedStr}${rowSuffix}`;
      case 'not-contains':
        return `Filtered ${columnName} does not contain ${quotedStr}${rowSuffix}`;
      case 'equals': {
        if (isNumericLike || isDateLike) {
          return `Filtered ${columnName} equals ${numericStr}${rowSuffix}`;
        }
        return `Filtered ${columnName} equals ${quotedStr}${rowSuffix}`;
      }
      case 'not-equals': {
        if (isNumericLike || isDateLike) {
          return `Filtered ${columnName} does not equal ${numericStr}${rowSuffix}`;
        }
        return `Filtered ${columnName} does not equal ${quotedStr}${rowSuffix}`;
      }
      case 'starts-with':
        return `Filtered ${columnName} starts with ${quotedStr}${rowSuffix}`;
      case 'ends-with':
        return `Filtered ${columnName} ends with ${quotedStr}${rowSuffix}`;
      case 'gt':
        return `Filtered ${columnName} greater than ${numericStr}${rowSuffix}`;
      case 'gte':
        return `Filtered ${columnName} greater than or equal to ${numericStr}${rowSuffix}`;
      case 'lt':
        return `Filtered ${columnName} less than ${numericStr}${rowSuffix}`;
      case 'lte':
        return `Filtered ${columnName} less than or equal to ${numericStr}${rowSuffix}`;
      case 'before':
        return `Filtered ${columnName} before ${numericStr}${rowSuffix}`;
      case 'after':
        return `Filtered ${columnName} after ${numericStr}${rowSuffix}`;
      case 'between': {
        const pair = Array.isArray(value) ? value : null;
        const v1 = pair ? formatValueScalar(pair[0] as FilterLeafValue) : '';
        const v2 = pair ? formatValueScalar(pair[1] as FilterLeafValue) : '';
        return `Filtered ${columnName} between ${v1} and ${v2}${rowSuffix}`;
      }
      case 'is-empty':
        return `Filtered ${columnName} is empty${rowSuffix}`;
      case 'is-not-empty':
        return `Filtered ${columnName} is not empty${rowSuffix}`;
      default: {
        const def = getOperatorDefinition(operator as string);
        const label = def?.label ?? String(operator);
        if (isNumericLike || isDateLike) {
          return `Filtered ${columnName} ${label} ${numericStr}${rowSuffix}`;
        }
        return `Filtered ${columnName} ${label} ${quotedStr}${rowSuffix}`;
      }
    }
  },

  filterCleared: (columnName: string, rowCount: number): string =>
    `Cleared filter on ${columnName}, ${rowCount} ${rowCount === 1 ? 'row' : 'rows'}`,

  filterPopoverOpened: (columnName: string): string =>
    `Filter for ${columnName} opened`,

  filterPopoverClosed: (columnName: string): string =>
    `Filter for ${columnName} closed`,

  rowSelectionChanged: (count: number): string => {
    if (count === 0) return 'No rows selected';
    if (count === 1) return '1 row selected';
    return `${count} rows selected`;
  },

  cellRangeChanged: (rows: number, cols: number): string => {
    if (rows === 1 && cols === 1) return 'Single cell selected';
    return `Cell range ${rows} by ${cols}`;
  },

  editStarted: (columnName: string, rowIndex: number): string =>
    `Editing ${columnName}, row ${rowIndex + 1}`,

  editSaved: (value: unknown): string => {
    if (value == null || value === '') return 'Saved';
    return `Saved ${String(value)}`;
  },

  editCancelled: (): string => 'Edit cancelled',

  pasted: (count: number): string =>
    `Pasted ${count} ${count === 1 ? 'cell' : 'cells'}`,

  /** Copy announce, mirroring `cut`. Unit follows the active copy
   *  precedence: 'row' for the row-selection branch, 'cell' for range / focused. */
  copied: (count: number, unit: 'row' | 'cell'): string =>
    `Copied ${count} ${unit}${count === 1 ? '' : 's'}`,

  cut: (clearedCount: number, preservedCount: number): string => {
    const cleared = `Cut ${clearedCount} ${clearedCount === 1 ? 'cell' : 'cells'}`;
    if (preservedCount === 0) return cleared;
    const preserved = `${preservedCount} read-only ${preservedCount === 1 ? 'cell' : 'cells'} preserved`;
    return `${cleared}; ${preserved}`;
  },

  /**
   * Fill announce, for the drag and the keyboard fills alike.
   * Skipped cells are read-only or failed the column parser, as in the
   * `onCellsFilled` payload. A cross-pane no-op is silent and never reaches here.
   */
  filled: (filledCount: number, skippedCount: number): string => {
    const cells = (n: number) => `${n} ${n === 1 ? 'cell' : 'cells'}`;
    if (filledCount === 0) return `No cells filled; ${cells(skippedCount)} skipped`;
    if (skippedCount === 0) return `Filled ${cells(filledCount)}`;
    return `Filled ${cells(filledCount)}; ${cells(skippedCount)} skipped`;
  },

  featureViolation: (featureKey: string): string =>
    `${describeFeature(featureKey)} requires a Pro license`,

  rowRenderError: (rowIndex: number): string =>
    `Row ${rowIndex + 1} failed to render`,

  gridRenderError: (): string => 'Grid failed to render',

  /** Accessible name of the header select-all checkbox (WCAG 4.1.2). */
  selectAllRows: (): string => 'Select all rows',

  /**
   * Accessible name of a row's selection checkbox (WCAG 4.1.2). `rowId` is the display
   * text of the row's first data cell (see `getRowSelectLabel` in `rowSelectLabel.ts`).
   */
  selectRow: (rowId: string | number): string => `Select row ${rowId}`,

  /**
   * The row checkbox name when the first data cell gives no text (empty, not text-like, a formula):
   * the row's 1-based displayed position. Worded apart from `selectRow` so a row whose text is `3` and
   * row number 3 never sound the same.
   */
  selectRowNumber: (position: number): string => `Select row number ${position}`,

  /** Accessible names of the calendar's month and year dropdowns (WCAG 4.1.2). */
  calendarMonthSelect: (): string => 'Month',
  calendarYearSelect: (): string => 'Year',
};

export type GridMessages = typeof gridMessages;
