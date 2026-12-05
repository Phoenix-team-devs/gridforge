import type { ComponentType, CSSProperties, MouseEvent, ReactNode, RefObject } from 'react';
import type { Row, SortingState } from '@tanstack/react-table';
import type {
  CellPosition,
  FilterExpression,
  GridColumn,
  GridCellInteractionContext,
  GridCellRangeSlot,
  GridConfig,
  GridForgeProps,
  GridKeyboardContext,
  GridMutation,
  GridTheme,
  RangeSelection,
  UseGridEngineOptions,
  UseGridLayoutResult,
} from '@gridforge/react-core';
import type { ExportContext, ExportOptions, ExportResult } from '../features/export/types';
import type {
  ClipboardManager,
  ClipboardPasteCutActions,
} from '../features/clipboard/ClipboardManager';
import type { AnnounceOptions } from '../a11y/useGridStatus';

/**
 * The seam between the Community grid and the Pro package.
 *
 * `@gridforge/react` is complete on its own. The Pro package calls `registerGridModule` once, on
 * import, and the grid consults the module at the few points below. With nothing registered the
 * grid takes the Community path at each of them. The module has two render hooks: `useGridModule`
 * early in the grid's render, and `useGridInteractions` late, once the engine, layout and panes
 * exist. The early hook also carries the
 * cell range state (`GridModuleResult.cellRange`)
 * and the row step of validation (`GridModuleResult.validateRow`). The late hook carries the range gestures
 * (`GridInteractionResult.onExtendCellRange`, `cellRangePointer`, `onCellDragEnter`) and the
 * conditional-formatting cell decoration (`GridInteractionResult.decorateCell`); the status bar
 * renders the module's `AggregationPanels`. Two static
 * members carry the Pro part of the header filter: `acceptsOrAcrossColumns` lifts the grid's
 * refusal of filter models that combine different columns with OR, and `resolveFilterCommitMode`
 * supplies a column's own commit cadence.
 */

export interface GridModuleProviderProps {
  config: GridConfig<any>;
  theme?: GridTheme | string;
  children: ReactNode;
}

/** What the grid hands the module's hook on every render. */
export interface GridModuleContext {
  /** Config inside the provider (theme already resolved). */
  config: GridConfig<any>;
  /** Columns as the consumer passed them. */
  columns: GridColumn<any>[];
  /** Columns after `transformColumns`. */
  resolvedColumns: GridColumn<any>[];
  /** `normalizeSelectionConfig(config.selection)`, as configured (before the no-slot fallback). */
  selection: { cell: string; row: string };
  /**
   * The current filter tree, as stored (a model the grid refused, from the API, the header UI or
   * TanStack's `table.setGlobalFilter`, never reaches it). The Pro module's licence gate reads it.
   */
  filterModel: FilterExpression;
  announce: (message: string, options?: AnnounceOptions) => void;
  clipboardManager: ClipboardManager;
}

/** What the module's hook gives back to the grid. Every field is optional. */
export interface GridModuleResult {
  /** Rendered over the grid body (the Pro licence watermark). */
  overlay?: ReactNode;
  /** Replaces the Community export (CSV only) behind `ref.export`. */
  createExport?: (context: ExportContext) => (options: ExportOptions) => Promise<ExportResult>;
  /** Paste and cut. Absent, Ctrl+V / Ctrl+X do nothing. */
  clipboardPasteCut?: ClipboardPasteCutActions;
  /** Whether formula strings are evaluated (with `GridModule.evaluateFormula`). */
  formulasEnabled?: boolean;
  /**
   * Present: the module owns the cell range (`selection.cell: 'multi'`). Absent: the grid treats
   * `'multi'` as `'single'` and, in development builds, logs one console warning.
   */
  cellRange?: GridCellRangeSlot;
  /**
   * Present: the module runs the configured row validators (`ValidationConfig`) after the column
   * and editing validators, on every live check and commit; the grid passes it to the engine in
   * the same render. Absent: row validators are ignored.
   */
  validateRow?: UseGridEngineOptions['validateRow'];
}

/**
 * What the grid hands `useGridInteractions` on every render. Built late in the grid's render
 * (after the engine, layout, panes and geometry exist), so a module can drive pointer and
 * keyboard interactions that need them.
 *
 * Plain values are this render's values. Accessors, callbacks and refs are stable unless their
 * inputs change. A module that keeps long-lived listeners mirrors the context into a ref once
 * per render and reads it from there.
 */
export interface GridInteractionContext {
  config: GridConfig<any>;
  /** The `onCellsFilled` prop. */
  onCellsFilled?: GridForgeProps['onCellsFilled'];
  /** The `isCellEditable` prop. */
  isCellEditable?: GridForgeProps['isCellEditable'];
  /**
   * `normalizeSelectionConfig(config.selection)`, after the no-slot fallback (`'multi'` reads
   * `'single'` when the module returned no `cellRange`).
   */
  selection: { cell: string; row: string };
  rangeSelection: RangeSelection | null;
  editingCell: CellPosition | null;
  /** Bumped whenever the focused cell changes (the focused cell itself lives in a ref). */
  focusVersion: number;
  /** The current scroll container element (state mirror of `scrollableRef.current`). */
  cvScrollEl: HTMLElement | null;
  sorting: SortingState;
  filterModel: FilterExpression;
  /** The effective quick-filter text (`''` while the quick filter is off). */
  quickFilterText: string;
  rows: number | readonly any[];
  /** Columns in visual order, including the row-selection column when present. */
  columnsWithSelection: GridColumn<any>[];
  /** Column ids in unified visual order (left-pinned, center, right-pinned). */
  unifiedNavColumnIds: ReadonlyArray<string>;
  /** Inverse of `unifiedNavColumnIds`. */
  globalColumnIndexById: ReadonlyMap<string, number>;
  unifiedLayout: UseGridLayoutResult['unifiedLayout'];
  /** Cumulative column lefts over all columns, visual order. */
  cumulativeColumnLefts: ReadonlyArray<number>;
  /** Cumulative column lefts over the scrollable (center) columns, visual order. */
  cvCumulativeColumnLefts: ReadonlyArray<number>;
  /** The scrollable (center) columns in visual order. */
  cvVisualColumns: GridColumn<any>[];
  /** Number of rows after sort and filter. */
  displayRowCount: number;
  /** The row model after filter and sort (`table.getRowModel().rows`), this render's value. */
  displayRows: readonly Row<any>[];
  /** Whether rows grow to wrapped content (non-virtual paths only). */
  autoHeightActive: boolean;
  /** Measured height of a wrapped row; `undefined` means the configured row height. */
  getWrappedRowHeight: (rowIndex: number) => number | undefined;
  /** Header height as laid out (measured, or the title row's own height). */
  effectiveHeaderHeight: number;
  /** Configured row height (`config.virtualization.rowHeight`). */
  rowHeight: number | undefined;
  /** Configured header height (`config.virtualization.headerHeight`). */
  headerHeight: number | undefined;
  /** Measured height of the unified header; 0 when not measured. */
  unifiedHeaderHeight: number;
  getFocusedCell: () => CellPosition | null;
  getCellValue: GridForgeProps['getCellValue'];
  isCellChanged: (rowIndex: number, columnId: string) => boolean;
  getDisplayRowCount: () => number;
  /** Display row index to raw (data) row index. */
  displayRowIndexToRaw: (displayIdx: number) => number;
  getPaneForColumn: (columnId: string) => 'left' | 'center' | 'right';
  /** Commits the open editor at the given cell; `false` when validation keeps it open. */
  commitEditingCellFromInteraction: (rowIndex: number, columnId: string) => boolean;
  cancelEdit: () => void;
  focusCellDom: (
    rowIndex: number,
    columnId: string,
    opts?: { editCancelled?: boolean; exitCount?: number }
  ) => void;
  /**
   * How many times focus has left the grid. Read it when deferring a
   * `focusCellDom` call and pass it as `exitCount`, so a Tab out of the grid in between wins.
   */
  getFocusExitCount?: () => number;
  validateLiveEdit?: (rowIndex: number, columnId: string, row: any, currentValue: any) => boolean;
  scrollCellIntoViewIfHidden: (rowIndex: number, columnId: string) => void;
  /** Stable; scrolls the cell into view. */
  scrollToCell: (
    rowIndex: number,
    columnId: string,
    options?: { align?: 'auto' | 'start' | 'end' | 'center' }
  ) => void;
  /**
   * This render's slot from the early hook (`GridModuleResult.cellRange`); a module reads its own
   * members from it.
   */
  cellRange: GridCellRangeSlot | undefined;
  announce: (message: string, options?: AnnounceOptions) => void;
  /**
   * For a module that sets the range programmatically and announces its own message: the next
   * range change is not announced if it equals `range` (orientation ignored). One-shot: cleared
   * on the next range change, matching or not.
   */
  skipNextRangeAnnouncement: (range: RangeSelection) => void;
  /** Records a mutation as one undo step. */
  mutationDispatcher: { dispatch(mutation: GridMutation): void };
  containerRef: RefObject<HTMLDivElement | null>;
  scrollableRef: RefObject<HTMLDivElement | null>;
  leftPaneRef: RefObject<HTMLDivElement | null>;
  centerPaneRef: RefObject<HTMLDivElement | null>;
  rightPaneRef: RefObject<HTMLDivElement | null>;
  /**
   * The grid's right-click selection rule, for a module that opens a cell menu.
   *
   * - `suppressed` falsy (a menu is about to open): mirrors left-click focus and clears the
   *   range when the right-click lands outside any existing range; inside a range it keeps the
   *   range and returns DOM focus to the anchor (Excel rule).
   * - `suppressed === true` (no menu opens, the browser's own menu does): returns DOM focus to
   *   the engine-focused anchor so the right-clicked cell does not keep `:focus-within` chrome
   *   next to it. Engine state is kept.
   *
   * Both disarm the right-click focus guard.
   */
  onContextMenuTrigger: (rowIndex: number, columnId: string, suppressed?: boolean) => void;
  /** Copy of the cell or range, ignoring `selectedRows` precedence (the right-click target). */
  copyIgnoringRowSelection: () => void;
  /** Cut, as Ctrl/Cmd+X. */
  cut: () => void;
  /** Paste, as Ctrl/Cmd+V. */
  paste: () => void;
}

/** What `useGridInteractions` gives back to the grid. Every field is optional. */
export interface GridInteractionResult {
  /** `Ctrl/Cmd+D` on a body cell. */
  onFillDown?: () => void;
  /** `Ctrl/Cmd+Enter` outside editing; `false` lets the grid run plain Enter. */
  onFillSelection?: () => boolean;
  /**
   * `Ctrl/Cmd+Enter` while editing, called by the editors with their value; `false` lets the
   * editor run plain Enter. Must keep a stable identity.
   */
  commitToSelection?: (value: unknown) => boolean;
  /** Rendered as a direct child of the grid root, after the column-drag indicator. */
  overlay?: ReactNode;
  /**
   * A `contextmenu` on a built-in cell (`ReadOnlyCell`, `EditableCell`); `event.currentTarget`
   * is the cell's `.gf-cell` root. Present, the module owns the event (it decides
   * `preventDefault` and calls `context.onContextMenuTrigger`). Absent, the grid runs
   * `onContextMenuTrigger(rowIndex, columnId, true)` and the browser's menu opens.
   */
  onCellContextMenu?: (event: MouseEvent, rowIndex: number, columnId: string) => void;
  /**
   * Shift+F10 / the ContextMenu key on a focused cell, editing or not. Absent, the key is left
   * to the browser.
   */
  onOpenContextMenu?: (rowIndex: number, columnId: string) => void;
  /**
   * Shift+Arrow / Home / End / Page keys under `selection.cell: 'multi'`. Read at event time
   * (must keep a stable identity); absent, the grid's `single` path runs.
   */
  onExtendCellRange?: GridKeyboardContext['onExtendCellRange'];
  /**
   * Cell mousedown, click and after-click focus, edit start and right-click resets under
   * `'multi'`. Read at event time; absent, the grid's `single` path runs.
   */
  cellRangePointer?: NonNullable<GridCellInteractionContext['cellRangePointer']>;
  /**
   * The pointer enters a data or row-checkbox cell (the drag extend). Read at event time;
   * absent, the grid's `single` path runs.
   */
  onCellDragEnter?: (rowIndex: number, colIdx: number, event: MouseEvent) => void;
  /**
   * Per-cell decoration painted on the inner `.gf-cell` by `BaseCell`: `className` after the
   * interaction-state classes and before the `getCellClass` result, `style` after the cell's own
   * style, `underlay` first inside the cell, `iconPrefix` in the `.gf-cf-icon-prefix` slot. Must
   * keep a stable identity while its inputs are unchanged and be pure for a given row, column and
   * value; `null` when the cell gets nothing. Absent: no decoration (the Community `getCellClass`
   * still applies).
   */
  decorateCell?: (
    row: any,
    columnId: string,
    value: unknown
  ) => {
    className?: string;
    style?: CSSProperties;
    underlay?: ReactNode;
    iconPrefix?: ReactNode;
  } | null;
}

/** Shape of `evaluateFormula`'s context: what a formula can read from the grid. */
export interface GridFormulaContext {
  getCellValue: (rowIndex: number, columnId: string) => unknown;
  getColumnIdByIndex: (colIndex: number) => string;
  rowCount: number;
  columnCount: number;
  /**
   * Scratch store for one sort pass: the evaluator may keep results in it that
   * hold while the data does not change. Present only during a sort pass; absent for display,
   * copy and export.
   */
  cache?: Map<string, unknown>;
}

export interface GridModule {
  name: string;
  /** Wraps the grid. Must render a `GridProvider` (the Community default does). */
  Provider?: ComponentType<GridModuleProviderProps>;
  /** Pure column rewrite before anything else reads the columns (format presets). */
  transformColumns?: (columns: GridColumn<any>[], defaultLocale?: string) => GridColumn<any>[];
  /** Evaluates a formula string; `null` when the value is not a formula. */
  evaluateFormula?: (
    value: unknown,
    rowIndex: number,
    colIndex: number,
    context: GridFormulaContext
  ) => { value?: unknown; error?: string | null } | null;
  /**
   * Rendered inside the status bar's aggregation wrapper when `statusBar.aggregationPanels` is not
   * `false`. Absent: no panels.
   */
  AggregationPanels?: ComponentType<{
    columns: GridColumn<any>[];
    rows: readonly Row<any>[];
    defaultLocale?: string;
  }>;
  /**
   * `true`: the grid stores and applies filter models that combine different columns with OR.
   * Absent: such a model is refused (the previous filter stays, one development message) and
   * the header UI joins a new column with AND.
   */
  acceptsOrAcrossColumns?: boolean;
  /**
   * A column's own header-filter commit cadence, which wins over `config.headerFilter.commitMode`.
   * Absent: every column uses the grid-level cadence and the grid logs one development message
   * when a column sets its own.
   */
  resolveFilterCommitMode?: (column: GridColumn<any>) => 'live' | 'blur' | undefined;
  /** Called once per grid render, at a fixed point, so it may use hooks. */
  useGridModule?: (context: GridModuleContext) => GridModuleResult;
  /**
   * Called once per grid render at a second fixed point, late in the render (after layout and
   * panes, before the keyboard wiring), so it may use hooks. Independent of `useGridModule`: a
   * module may define either, both or neither.
   */
  useGridInteractions?: (context: GridInteractionContext) => GridInteractionResult;
}

let registered: GridModule | null = null;

/**
 * Registers the Pro module. Call before the first grid renders: the module's hooks
 * (`useGridModule`, `useGridInteractions`) join the grid's hook order, so swapping the module, or
 * a module that adds or drops either hook, under a mounted grid is not supported. Passing `null`
 * unregisters (tests use this to check the Community path).
 */
export function registerGridModule(module: GridModule | null): void {
  registered = module;
}

export function getGridModule(): GridModule | null {
  return registered;
}
