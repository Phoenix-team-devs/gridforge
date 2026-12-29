export type {
  GridColumn,
  GridConfig,
  PdfExportConfig,
  PdfOverflow,
  PdfPageOrder,
  GridAppearanceConfig,
  ContextMenuConfig,
  ContextMenuItemConfig,
  ContextMenuItemDescriptor,
  ContextMenuBuiltinId,
  GridForgeProps,
  GridRef,
  GridTheme,
  BuildThemeSeed,
  GridStyles,
  MinimalLicenseState,
  GridPlugin,
  GetCellValue,
  CellPosition,
  RangeSelection,
  EditingActivation,
  EditingConfig,
  SelectionConfig,
  NavigationConfig,
  VirtualizationConfig,
  ColumnVirtualizationConfig,
  FormattingConfig,
  ScrollOptions,
  PinnedColumnConfig,
  GridLayoutMode,
  GridLayoutConfig,
  ColumnResizeConfig,
  ColumnReorderConfig,
  Validator,
  ValidationContext,
  ValidationConfig,
  RowValidator,
  FormatContext,
  CellChangeHandler,
  CellRenderer,
  HeaderRenderer,
  CellRendererProps,
  CellEditRenderer,
  CellEditRendererProps,
  HeaderRendererProps,
  SelectionChangeHandler,
  CellFocusHandler,
  GridData,
  CellType,
  CellTypeMeta,
  GridTextOverflowMode,
  GridTextOverflowConfig,
  CellEditStartHandler,
  CellEditEndHandler,
  CellEditCancelHandler,
  VirtualItem,
  EditorBuiltinId,
  EditorConfig,
  EditorDescriptor,
  CheckboxEditorConfig,
  ClipboardConfig,
  ClipboardActionConfig,
  ClipboardCopyConfig,
  UndoRedoConfig,
  FillHandleConfig,
  StatusBarConfig,
  QuickFilterConfig,
  ExportConfig,
  ExportFormatConfig,
  ExportedRows,
  DensityLevel,
  GridSpacingTokens,
  GridTypographyTokens,
  GridDensityScale,
  GridDensities,
  InteractionStateClass,
  SortDirection,
  SortModelEntry,
  SortingConfig,
} from './types';
// The table model types (TanStack Table's shape, GridForge's own).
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
} from './table/types';
export type { GridDomRef } from './types';
export type { GridRowRef } from './types';
export { PLUGIN_HEADER_RENDERER } from './types';
export { DEFAULT_HEADER_HEIGHT } from '@gridforge/core';

export { GridProvider, useGridContext } from './GridContext';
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
} from './themeDefaults';
export type { BuiltInThemeId } from './themeDefaults';
export { applyThemeVariables } from './themeApplier';
export { buildTheme } from './buildTheme';
export { parseThemeSpacingPx } from './utils/parseThemeSpacingPx';
export {
  resolveEffectiveTextOverflow,
  type TextOverflowAxis,
} from './utils/resolveTextOverflow';
export { useGridColumns, DefaultCellContentContext } from './hooks/useGridColumns';
export { useGridEditing } from './hooks/useGridEditing';
export { useGridSelection } from './hooks/useGridSelection';
export { useGridNavigation } from './hooks/useGridNavigation';
export { useVirtualization } from './hooks/useVirtualization';
export {
  useVirtualRowPool,
  computePoolSize,
  computeSlotAssignments,
  type PoolWindow,
  type UseVirtualRowPoolOptions,
  type UseVirtualRowPoolResult,
} from './hooks/useVirtualRowPool';
export {
  useColumnWindow,
  computeColumnAssignments,
  computeColumnSlotAssignments,
  type UseColumnWindowOptions,
  type UseColumnWindowResult,
  type ColumnAssignments,
} from './hooks/useColumnWindow';
export { usePinnedColumns, type PinnedColumnsResult } from './hooks/usePinnedColumns';
export { useElementSize, type ElementSize } from './hooks/useElementSize';
export {
  useDynamicRowMeasure,
  type UseDynamicRowMeasureResult,
} from './hooks/useDynamicRowMeasure';
export { useGridLayout, type UseGridLayoutResult } from './hooks/useGridLayout';
export { useGridEngine } from './engine/useGridEngine';
export { useGridKeyboard } from './engine/useGridKeyboard';
export { useGridInteractions } from './engine/useGridInteractions';
export {
  getColumnId,
  getColumnIdsFromGroup,
  getSectionColumnIds,
  getCellRenderFlags,
  getRangeEdgeClasses,
} from './engine/descriptors';
export { canEditCell } from './engine/canEditCell';
export { normalizeSelectionConfig } from './engine/selectionConfig';
export type { NormalizedSelection } from './engine/selectionConfig';
export type {
  GridEngine,
  GridEngineState,
  GridEngineCommands,
  GridEngineView,
  EffectiveVirtualizationConfig,
  SectionColumnIds,
  UseGridEngineOptions,
  GridCellRangeSlot,
} from './engine/types';
export type { CellRenderFlags } from './engine/descriptors';
export type { GridKeyboardContext, NavigateDirection } from './engine/keyboard';
// `MutationDispatcher` and `MutationDispatcherCallbacks` are NOT re-exported
// from the top-level barrel — per QA Phase 2 Flag 2.A engineer adjudication
// 2026-05-15, the dispatcher implementation surface stays internal so
// consumers do not inadvertently couple to the dispatcher's hook/callback
// shape. They remain importable via the deep source path
// (`@gridforge/react-core/engine/mutationDispatcher`) for cross-package
// internal wiring (`useEditCallbacks`, `useKeyboardContext`) and tests.
// The data types `GridMutation` and
// `CellTuple` plus the `dispatchMutation` helper / depth constants stay
// public — they're the consumer-observable surface (e.g., a future `onUndo`
// hook would expose `GridMutation` to consumers).
export type {
  GridMutation,
  CellTuple,
} from './engine/mutationDispatcher';
export {
  dispatchMutation,
  DEFAULT_UNDO_REDO_DEPTH,
  UNDO_REDO_DEPTH_SOFT_CAP,
  resolveUndoRedoDepth,
} from './engine/mutationDispatcher';
export type {
  CellMouseDownNativeEvent,
  GridCellInteractionContext,
  LastMouseDownCell,
} from './engine/cellInteractions';

// The following engine helpers and types
// are internal cross-package contracts (used by `@gridforge/react`'s Grid.tsx, internal
// tests, and feature plugins). They remain importable via deep paths
// (`@gridforge/react-core/engine/...`) for cross-package wiring + tests, but are NOT
// re-exported from the top-level `@gridforge/react-core` boundary so consumers don't
// rely on them inadvertently:
//
//   - createGridKeyDownHandler, createCellMouseDownHandler, createCellClickHandler,
//     createStartEditHandler — engine interaction-handler creators
//   - createRevealAndFocusAfterNavigate, createAfterCommitNavigateEffect,
//     createGridImperativeRefApi — internal imperative-API builders
//   - composeState, composeCommands, composeView — engine composition primitives
//   - useChangedCellsFeature, CHANGED_CELLS_FEATURE_ID — internal feature module
//   - GridImperativeCallbacks, GridImperativeRefApi, AfterCommitNavigateCallbacks —
//     internal imperative-wiring types
//   - FeatureStateSlice, FeatureCommandsSlice, FeatureViewSlice, FeatureContribution,
//     EngineFeatureContext, GridEngineFeatureHook, GridEngineFeatureId —
//     internal feature-plugin infrastructure types
export {
  getNumericValue,
  safeNumber,
  formatNumberWithCommas,
  parseNumber,
  resolveColumnEditor,
  isChecked,
  isUnchecked,
} from '@gridforge/core';
export {
  valuesEqual,
  getCellTypeForColumn,
  getFormatterForColumn,
  getParserForColumn,
} from './utils/cellTypes';
export { warnConfigOnce, __resetConfigWarningForTests } from './diagnostics/warnConfigOnce';

// Aggregation types. Public surface
// here: the streaming `Aggregator<T, Acc, Result>` type and its key union. The built-in registry,
// its display names, the run helper and the status-bar panels are implemented in `@gridforge/react-pro`.
export type { Aggregator, AggregatorBuiltinKey } from './aggregation';

// Advanced filtering surface. The operator registry is a
// public `@gridforge/core` surface.
export type {
  FilterExpression,
  FilterGroup,
  FilterLeaf,
  FilterOperator,
  FilterLeafValue,
  ColumnFilterConfig,
  HeaderFilterConfig,
  OperatorDefinition,
  OperatorTypeAxis,
  ValueInputKind,
  ColumnFilterContext,
  EvaluateFilterExpressionOptions,
} from '@gridforge/core';
export {
  evaluateFilterExpression,
  isFilterActive,
  isFilterExpressionEqual,
  defineOperator,
  getOperatorDefinition,
  listOperators,
  operatorRegistry,
} from '@gridforge/core';

// Quick-filter (single global search) pure matcher. Basic, ungated.
// The `<QuickFilter />` reference component lives in `@gridforge/react`
// (React-DOM); only the pure predicate factory is part of the headless surface.
export { createQuickFilterPredicate } from './features/quickFilter/quickFilterMatcher';

// Conditional formatting (Pro: declarative rules and Excel parity). Types only, re-exported from
// `@gridforge/core`; the evaluators and the cell rendering
// are implemented in `@gridforge/react-pro`.
export type {
  ConditionalFormattingRule,
  ConditionalFormattingStyle,
  ConditionalFormattingToken,
  ColorScaleSpec,
  ColorScaleStop,
  DataBarSpec,
  IconSetSpec,
  IconStep,
  BuiltinIconName,
} from '@gridforge/core';
export type { ConditionalFormattingConfig, ConditionalFormattingColorTokens } from './types';
// Internal, read by `@gridforge/react`'s `BaseCell`. It is reachable through this entry and
// through `@gridforge/react/internal` (`export * from '@gridforge/react-core'`), which is the
// extension surface, not a consumer API; `@gridforge/react`'s main entry does not export it.
export { InsideGridcellContext } from './insideGridcellContext';
