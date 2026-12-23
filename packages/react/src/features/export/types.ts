import type {
  GridColumn,
  GridConfig,
  GetCellValue,
  ExportedRows,
  PdfOverflow,
  PdfPageOrder,
} from '@gridforge/react-core';
import type { ColumnFormat } from '@gridforge/core';

/**
 * Export format types
 */
export type ExportFormat = 'excel' | 'csv' | 'pdf';

/**
 * Export progress phases
 */
export type ExportPhase = 'collecting' | 'formatting' | 'generating' | 'downloading';

/**
 * Progress callback information
 */
export interface ExportProgress {
  phase: ExportPhase;
  percent: number;
  currentRow?: number;
  totalRows?: number;
}

/**
 * PDF page size options
 */
export type PdfPageSize = 'a4' | 'a3' | 'letter' | 'legal';

/**
 * PDF orientation options
 */
export type PdfOrientation = 'portrait' | 'landscape';

/**
 * Export options configuration
 */
export interface ExportOptions {
  /** Export format: 'excel', 'csv', or 'pdf' */
  format: ExportFormat;

  /** Custom file name without extension */
  fileName?: string;

  /** Include column headers in export (default: true) */
  includeHeaders?: boolean;

  /**
   * Which rows this export writes: `'filteredAndSorted'` (the rows the grid shows, in displayed
   * order) or `'all'` (every row, in data order). Overrides the format's own setting
   * (`config.export.csv`, `xlsx` for `excel`, or `pdf`) and `config.export.exportedRows`; absent, those decide (default `'filteredAndSorted'`).
   */
  exportedRows?: ExportedRows;

  // Excel specific options
  /** Sheet name for Excel export (default: 'Sheet1') */
  sheetName?: string;

  // PDF specific options
  /** PDF page orientation (default: 'landscape') */
  orientation?: PdfOrientation;

  /** PDF page size (default: 'a4') */
  pageSize?: PdfPageSize;

  /**
   * What happens to columns that do not fit one page: `'fit'` (default) narrows them onto the
   * one page, `'paginate'` keeps their widths and continues them on the following pages.
   * Wins over `config.export.pdf.overflow`.
   */
  overflow?: PdfOverflow;

  /**
   * Page order with `overflow: 'paginate'` (default `'down-then-across'`). Wins over
   * `config.export.pdf.pageOrder`.
   */
  pageOrder?: PdfPageOrder;

  /**
   * Ids of columns repeated on every page of columns, with `overflow: 'paginate'` (default none).
   * Wins over `config.export.pdf.repeatColumns`. Only as many columns as fit in half the printable width are kept.
   */
  repeatColumns?: string[];

  /** Title to display at top of PDF */
  title?: string;

  // Styling options
  /** Preserve cell styles in export (default: true) */
  preserveStyles?: boolean;

  // Callbacks
  /** Progress callback for tracking export progress */
  onProgress?: (progress: ExportProgress) => void;

  /**
   * Notice stamped into the generated file when the export ran without an eligible
   * Pro license. Excel and PDF only — CSV is a Basic feature and carries no gate.
   *
   * **Library-set, not a consumer option.** `usePremiumExport` derives it from the verified
   * license and overwrites whatever the caller passed before the options reach an exporter,
   * so supplying it here cannot suppress or forge the marking. It is declared on this
   * interface only because it travels with the options object.
   *
   * The exporters deliberately take the finished string rather than a license object: they
   * stay license-agnostic, which keeps `features/export/` free of any dependency on
   * `licensing/` or `enforcement/`.
   */
  unlicensedNotice?: string;
}

/**
 * Export result information
 */
export interface ExportResult {
  /** Whether the export was successful */
  success: boolean;

  /** The file name that was generated */
  fileName: string;

  /** The format that was exported */
  format: ExportFormat;

  /** Number of rows exported */
  rowCount: number;

  /** Number of columns exported */
  columnCount: number;

  /** File size in bytes (if available) */
  fileSize?: number;

  /** Duration of export in milliseconds */
  duration?: number;

  /** Error message if export failed */
  error?: string;
}

/**
 * Cell alignment options
 */
export type CellAlignment = 'left' | 'center' | 'right';

/**
 * Cell type for formatting
 */
export type ExportCellType = 'text' | 'number' | 'currency';

/**
 * Style information for exported cells
 */
export interface CellExportStyle {
  backgroundColor?: string;
  textColor?: string;
  fontWeight?: 'normal' | 'bold';
  alignment?: CellAlignment;
  numberFormat?: string;
  fontSize?: number;
  borderColor?: string;
}

/**
 * Column information for export
 */
export interface ExportableColumn {
  id: string;
  header: string;
  width?: number;
  alignment?: CellAlignment;
  cellType?: ExportCellType;
  style?: CellExportStyle;
  /** Column format (used by Excel etc. for numberFormat) */
  format?: ColumnFormat;
}

/**
 * Cell information for export
 */
export interface ExportableCell {
  columnId: string;
  rawValue: any;
  formattedValue: string;
  style?: CellExportStyle;
}

/**
 * Row information for export
 */
export interface ExportableRow {
  rowIndex: number;
  cells: ExportableCell[];
}

/**
 * Metadata about the export
 */
export interface ExportMetadata {
  exportedAt: Date;
  totalRows: number;
  visibleRows: number;
  totalColumns: number;
  visibleColumns: number;
}

/**
 * Complete export data structure
 */
export interface ExportData {
  columns: ExportableColumn[];
  rows: ExportableRow[];
  metadata: ExportMetadata;
}

/**
 * Context passed to export manager from grid
 */
export interface ExportContext<TData = any, TRow = any> {
  /** Function to get cell value */
  getCellValue: GetCellValue<TData>;

  /** Visible columns in current order */
  columns: GridColumn<TData>[];

  /** Total row count */
  rowCount: number;

  /** Row data or count */
  rows: number | readonly TRow[];

  /** Grid configuration */
  config?: GridConfig<TData>;

  /**
   * Row indices to export, in export order. The grid passes the rows it shows: what is left
   * after filtering, in the displayed (sorted) order. Absent, every row is exported in data order.
   */
  filteredRowIndices?: number[];

  /**
   * When true, formulas are evaluated for export; when false or undefined,
   * formula strings are treated as plain values. This allows Basic to avoid
   * premium behavior while Pro can export evaluated formula values.
   * Read by the Pro side, which writes formula results into the export.
   */
  formulasEnabled?: boolean;
}

/**
 * Internal: an `ExportContext` plus what the Pro side adds for one export run.
 * Not exported from the package, so the public `ExportContext` is unchanged.
 */
export interface ExportRunContext<TData = any, TRow = any> extends ExportContext<TData, TRow> {
  /**
   * Resolves a cell's stored value to the value that is exported (Pro: formula results).
   * Absent, values are exported as stored. The Community collector only calls it.
   */
  evaluateCell?: (value: unknown, rowIndex: number, columnIndex: number) => unknown;
}
