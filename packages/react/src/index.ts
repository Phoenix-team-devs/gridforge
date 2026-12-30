export { GridForge } from './Grid';
export type { GridRef } from '@gridforge/react-core';

export type {
  GridData,
  GridColumn,
  GridConfig,
  PdfExportConfig,
  PdfOverflow,
  PdfPageOrder,
  GridAppearanceConfig,
  GridForgeProps,
  EditingActivation,
  GridTheme,
  BuildThemeSeed,
  GridPlugin,
  GetCellValue,
  GridRowRef,
  EditingConfig,
  SelectionConfig,
  NavigationConfig,
  VirtualizationConfig,
  ColumnVirtualizationConfig,
  FormattingConfig,
  ColumnResizeConfig,
  ColumnReorderConfig,
  CellChangeHandler,
  CellEditStartHandler,
  CellEditEndHandler,
  CellEditCancelHandler,
  CellRenderer,
  HeaderRenderer,
  CellRendererProps,
  CellEditRenderer,
  CellEditRendererProps,
  HeaderRendererProps,
  CellPosition,
  RangeSelection,
  Validator,
  ValidationContext,
  ValidationConfig,
  RowValidator,
  FormatContext,
  ClipboardConfig,
  ClipboardActionConfig,
  ClipboardCopyConfig,
  DensityLevel,
  GridSpacingTokens,
  GridTypographyTokens,
  GridDensityScale,
  GridDensities,
  CellType,
  CellTypeMeta,
  GridTextOverflowMode,
  GridTextOverflowConfig,
} from '@gridforge/react-core';

// The table model types a renderer, handler or comparator receives (TanStack Table's shape).
export type {
  ColumnDef,
  Row,
  Cell,
  Column,
  Header,
  HeaderGroup,
  Table,
  CellContext,
  HeaderContext,
  RowModel,
  SortingFn,
  BuiltInSortingFn,
  SortingState,
  ColumnSort,
  AccessorFn,
} from '@gridforge/react-core';

export { useGridContext } from '@gridforge/react-core';
export { useGridPremiumEngine } from './engine/useGridPremiumEngine';
export { useGridEditing, useGridSelection, useGridNavigation, useGridColumns, useVirtualization } from '@gridforge/react-core';

export { BaseCell } from './cells/BaseCell';
export { ReadOnlyCell } from './cells/ReadOnlyCell';
export { EditableCell } from './cells/EditableCell';
export type { EditableCellProps } from './cells/EditableCell';
// Quick filter (single global search) — Basic, ungated. The reference
// `<QuickFilter />` input is the first consumer-facing reference INPUT export. The
// `config.quickFilter` block + the `setQuickFilterText` / `getQuickFilterText`
// ref API + `onQuickFilterChanged` are the headless primitive it sits over.
export { QuickFilter } from './features/quickFilter/QuickFilter';
export type { QuickFilterProps } from './features/quickFilter/QuickFilter';
export type { QuickFilterConfig } from '@gridforge/react-core';
export type { ExportConfig, ExportFormatConfig, ExportedRows } from '@gridforge/react-core';

export { ThemeProvider, useTheme } from './theme/ThemeProvider';
export {
  basicTheme,
  basicDarkTheme,
  spreadsheetTheme,
  spreadsheetDarkTheme,
  compactTheme,
  compactDarkTheme,
  themeMap,
  builtInThemeIds,
  builtInDensities,
  resolveBuiltInTheme,
  buildTheme,
} from '@gridforge/react-core';
export type { BuiltInThemeId } from '@gridforge/react-core';

export {
  getNumericValue,
  safeNumber,
  formatNumberWithCommas,
  parseNumber,
} from '@gridforge/react-core';

export {
  numberValidator,
  requiredValidator,
  minValueValidator,
  maxValueValidator,
  rangeValidator,
  regexValidator,
  validateValue,
} from '@gridforge/core';


// The concrete `ExportManager`,
// `CsvExporter`, `ExcelExporter`, `PdfExporter`, `BaseExporter` classes are NOT public —
// the export feature is opaque, accessible only via the imperative ref method
// `gridRef.current.export({ format, ... })`. Locking down keeps the API surface small
// pre-launch; if a custom-export plugin API is needed post-launch, it can be designed
// deliberately rather than committed-to via accidental exports.
//
// The export configuration types ARE public — consumers passing options to the ref need them.
export type {
  ExportFormat,
  ExportPhase,
  ExportProgress,
  ExportOptions,
  ExportResult,
  CellAlignment,
  ExportCellType,
  CellExportStyle,
  ExportableColumn,
  ExportableCell,
  ExportableRow,
  ExportMetadata,
  ExportData,
  ExportContext,
  PdfPageSize,
  PdfOrientation,
} from './features/export';

export type {
  FormatType,
  ColumnFormat,
  FormatValueOptions,
  DateStyle,
  TimeStyle,
} from '@gridforge/core';
export { formatValue, parseValue } from '@gridforge/core';


// GRIDFORGE_VERSION is runtime metadata, not licensing; it stays Community.
export { GRIDFORGE_VERSION } from './runtime/version';

// The Pro seam (`registerGridModule`, `GridModule` and its types) is not app API; it is
// exported only from `@gridforge/react/internal`.

import './styles/index.css';
