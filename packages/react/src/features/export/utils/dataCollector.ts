import { getColumnId, getFormatterForColumn } from '@gridforge/react-core';
import type { GridColumn, GridConfig } from '@gridforge/react-core';
import type {
  ExportContext,
  ExportRunContext,
  ExportData,
  ExportableColumn,
  ExportableRow,
  ExportableCell,
  ExportOptions,
  ExportProgress,
} from '../types';
import { extractCellStyle, extractColumnStyle } from './styleExtractor';
import { isFormulaText } from '../../../formatting/formulaText';

/**
 * Chunk size for processing large datasets
 * This allows the main thread to remain responsive
 */
const CHUNK_SIZE = 1000;

/**
 * Collect all export data from the grid context
 * Uses chunking to avoid blocking the UI for large datasets
 *
 * @param context The export context from the grid
 * @param options Export options
 * @returns Promise resolving to complete export data
 */
export async function collectExportData<TData = any, TRow = any>(
  context: ExportRunContext<TData, TRow>,
  options: ExportOptions
): Promise<ExportData> {
  const { getCellValue, columns, rowCount, config, filteredRowIndices, evaluateCell } = context;

  // Collect column information
  const exportableColumns = collectColumns(columns, config);

  // Determine which rows to export
  const rowIndices = filteredRowIndices ?? Array.from({ length: rowCount }, (_, i) => i);
  const totalRows = rowIndices.length;

  // Collect rows in chunks
  const exportableRows: ExportableRow[] = [];

  for (let chunkStart = 0; chunkStart < totalRows; chunkStart += CHUNK_SIZE) {
    const chunkEnd = Math.min(chunkStart + CHUNK_SIZE, totalRows);

    // Process this chunk
      for (let i = chunkStart; i < chunkEnd; i++) {
        const rowIndex = rowIndices[i];
        const row = collectRow(
          rowIndex,
          columns,
          getCellValue,
          config,
          options,
          evaluateCell
        );
        exportableRows.push(row);
      }

    // Report progress
    if (options.onProgress) {
      const progress: ExportProgress = {
        phase: 'collecting',
        percent: Math.round((chunkEnd / totalRows) * 50), // 0-50% for collecting
        currentRow: chunkEnd,
        totalRows,
      };
      options.onProgress(progress);
    }

    // Yield to main thread between chunks
    if (chunkEnd < totalRows) {
      await yieldToMainThread();
    }
  }

  return {
    columns: exportableColumns,
    rows: exportableRows,
    metadata: {
      exportedAt: new Date(),
      totalRows: rowCount,
      visibleRows: totalRows,
      totalColumns: columns.length,
      visibleColumns: exportableColumns.length,
    },
  };
}

/**
 * Collect column information for export
 */
function collectColumns<TData>(
  columns: GridColumn<TData>[],
  config?: ExportContext<TData>['config']
): ExportableColumn[] {
  return columns.map((column, index) => {
    const columnId = getColumnId(column, index);
    const header = getColumnHeader(column, index);
    const width = getColumnWidth(column);
    const cellType = (column.meta as any)?.cellType;
    const format = (column.meta as any)?.format;
    const style = extractColumnStyle(column, config);

    return {
      id: columnId,
      header,
      width,
      cellType,
      alignment: style.alignment,
      style,
      format,
    };
  });
}

/**
 * Collect a single row's data for export
 */
function collectRow<TData>(
  rowIndex: number,
  columns: GridColumn<TData>[],
  getCellValue: ExportContext<TData>['getCellValue'],
  config: ExportContext<TData>['config'],
  options: ExportOptions,
  evaluateCell: ExportRunContext<TData>['evaluateCell']
): ExportableRow {
  const cells: ExportableCell[] = columns.map((column, index) => {
    const columnId = getColumnId(column, index);
    const rawValueOriginal = getCellValue(rowIndex, columnId);
    const rawValue = evaluateCell ? evaluateCell(rawValueOriginal, rowIndex, index) : rawValueOriginal;
    const formattedValue = formatCellValue(rawValue, column, config, rowIndex, index);
    const style = options.preserveStyles !== false ? extractCellStyle(column, config) : undefined;

    return {
      columnId,
      rawValue,
      formattedValue,
      style,
    };
  });

  return {
    rowIndex,
    cells,
  };
}

/**
 * Get column header text from column definition
 */
function getColumnHeader(column: GridColumn<any>, index: number): string {
  const header = (column as any).header;

  if (typeof header === 'string') {
    return header;
  }

  if (typeof header === 'function') {
    // For function headers, try to get a string representation
    // This is a fallback - ideally headers should be strings for export
    try {
      const result = header({ column });
      if (typeof result === 'string') {
        return result;
      }
    } catch {
      // Ignore errors from header functions
    }
  }

  // Fallback to column ID
  return getColumnId(column, index);
}

/**
 * Get column width from column definition
 */
function getColumnWidth(column: GridColumn<any>): number | undefined {
  const size = (column as any).size;
  if (typeof size === 'number') {
    return size;
  }

  const minSize = (column as any).minSize;
  if (typeof minSize === 'number') {
    return minSize;
  }

  return 100; // Default width
}

/**
 * Format a cell value for export — same resolution as on-screen display (`getFormatterForColumn`).
 */
function formatCellValue(
  value: any,
  column: GridColumn<any>,
  config?: GridConfig<any>,
  rowIndex?: number,
  colIndex?: number
): string {
  if (value === null || value === undefined) {
    return '';
  }

  // Preserve error markers as-is instead of applying number/date formatting.
  if (typeof value === 'string' && (value === '#ERROR' || value === '#CIRC')) {
    return value;
  }

  // Unevaluated formula text is exported as text.
  if (isFormulaText(value) && !(column.meta as any)?.format?.display) {
    return value;
  }

  const columnId = colIndex !== undefined ? getColumnId(column, colIndex) : undefined;
  try {
    const formatter = getFormatterForColumn(column, value, config?.formatting?.defaultLocale, {
      rowIndex,
      columnId,
      column,
      locale: config?.formatting?.defaultLocale,
    });
    return formatter(value);
  } catch {
    const meta = (column.meta as any) ?? undefined;
    const cellType = meta?.cellType;
    if (cellType === 'currency' || cellType === 'number') {
      const numValue = typeof value === 'number' ? value : parseFloat(String(value));
      if (!isNaN(numValue)) {
        if (cellType === 'currency') {
          return numValue.toLocaleString(undefined, {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          });
        }
        return numValue.toLocaleString();
      }
    }

    return String(value);
  }
}

/**
 * Yield control back to the main thread
 * This prevents UI blocking during large exports
 */
function yieldToMainThread(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}
