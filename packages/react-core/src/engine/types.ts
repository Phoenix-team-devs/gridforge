/**
 * Unified grid engine facade types.
 * State = canonical behavior state; commands = actions; view = rendering-friendly derived data.
 */
import type { CellPosition, RangeSelection, VirtualizationConfig, GridColumn } from '../types';
import type { PinnedColumnsResult } from '../hooks/usePinnedColumns';

/**
 * How `setRowRangeSelection` combines a display range with the existing row
 * selection.
 */
export type RowRangeSelectionMode = 'replace' | 'add' | 'remove';

/**
 * The cell range (`selection.cell: 'multi'`) as a module provides it. The engine holds no range
 * state of its own: it reads this slot, and forwards `clearSelection` / `endRangeSelection` to it.
 * The range writers and gestures are the module's own. Implemented by
 * `@gridforge/react-pro`; without a slot no range exists.
 */
export interface GridCellRangeSlot {
  /** This render's range; null when none. */
  rangeSelection: RangeSelection | null;
  /** True between a range start and its end (pointer drag, Shift extend, programmatic set). */
  isSelecting: boolean;
  /** Stable accessor of the latest range (render-written mirror). */
  getRangeSelection: () => RangeSelection | null;
  /** Clears the range and ends the selection. */
  clearRange: () => void;
  /** Ends the selection; keeps the range. */
  endRangeSelection: () => void;
}

/** Canonical behavior state exposed by the engine. */
export interface GridEngineState<TData = any> {
  editingCell: CellPosition | null;
  isEditing: boolean;
  /** Validation error message for the currently editing cell; null when valid or not editing. */
  validationError: string | null;
  /** From the module's range slot (`UseGridEngineOptions.cellRange`); `null` without one. */
  rangeSelection: RangeSelection | null;
  /**
   * Checkbox row selection, keyed by **RAW** row index (the row's position in
   * the consumer's `rows` array).
   *
   * RAW keys are what make the selection survive a filter / sort / quick-filter
   * gesture by *record* rather than by *position*. A key with no position in the current row model simply has no
   * display index, so it cannot paint, be counted, be copied or be cut.
   *
   * The entire command + query surface around it (`isRowSelected`, `selectRow`,
   * `toggleRow`, `setRowRangeSelection`, `getRowSelectionAnchor`) stays
   * **DISPLAY**-in / DISPLAY-out; translation happens inside `useGridSelection`.
   * Read this field directly only if you also translate — prefer
   * `isRowSelected(displayIdx)`.
   */
  selectedRowKeys: ReadonlySet<number>;
  /** From the module's range slot (`UseGridEngineOptions.cellRange`); `false` without one. */
  isSelecting: boolean;
  getFocusedCell: () => CellPosition | null;
  getEditValue: () => string;
  /** Buffer string captured when the current edit session started (see `useGridEditing`). */
  getEditInitialBuffer: () => string;
  /**
   * True when the current edit session was opened by an explicit clearing gesture
   * (Backspace/Delete with `clearBehavior = 'clear'`). The empty initial buffer represents
   * user intent ("clear this cell") rather than "no change yet" — commit-path no-op
   * suppression must skip when this is true so the cleared value persists.
   */
  getEditFromClear: () => boolean;
  /**
   * True when the current edit session was opened by a single-character typing gesture
   * ('typing' activation). The typed buffer equals the captured initial buffer by
   * construction, so the commit-path no-op suppression would otherwise revert the typed
   * character — must skip when this is true so the typed value persists.
   */
  getEditFromTyping: () => boolean;
  /**
   * DISPLAY index of the row-selection anchor (shift+click origin), or `null`
   * when there is no anchor OR when the anchored record is filtered out of the
   * current row model. The anchor is stored in RAW space and resolved to its
   * *current* display position at call time.
   */
  getRowSelectionAnchor: () => number | null;
  isCellChanged: (rowIndex: number, columnId: string) => boolean;
  getSelectedCells: () => CellPosition[];
}

/** Command surface for grid behavior (editing, selection, focus, navigation). */
export interface GridEngineCommands<TData = any> {
  startEdit: (
    rowIndex: number,
    columnId: string,
    initialValue: any,
    options?: { fromClear?: boolean; fromTyping?: boolean }
  ) => void;
  cancelEdit: () => void;
  commitEdit: (rowIndex: number, columnId: string, row: any, committedValue?: any) => boolean;
  /** Re-runs existing validators against current typed value; updates validationError only. */
  validateLiveEdit?: (rowIndex: number, columnId: string, row: any, currentValue: any) => boolean;
  updateEditValue: (value: string) => void;
  syncEditValueRef: (value: string) => void;
  focusCell: (rowIndex: number, columnId: string, colIdx?: number) => void;
  /**
   * Clear the focused-cell ref. Used by render-layer selection-clear paths
   * when a row-space mutation (sort / filter / server-side data swap)
   * invalidates the previously focused row index. The caller is responsible
   * for any focus-version bump or re-render seam — mirrors `focusCell`.
   */
  clearFocusedCell: () => void;
  clearSelection: () => void;
  /** DISPLAY-in. Replaces the row selection with the single record currently at
   *  `rowIndex`; no-op when that display index is out of range. */
  selectRow: (rowIndex: number) => void;
  /** DISPLAY-in. Toggles the record currently at `rowIndex`; no-op when that
   *  display index is out of range. */
  toggleRow: (rowIndex: number) => void;
  /**
   * DISPLAY-in. Applies `mode` to the inclusive display range
   * `[min(startRow, endRow), max(startRow, endRow)]`, storing the RAW key of
   * each visible position:
   *
   * - `'replace'` — the range becomes the whole selection (shift+click).
   * - `'add'`     — union with the existing selection (header select-all under
   *                 a filter, which must not discard preserved off-screen rows).
   * - `'remove'`  — subtract the range (header uncheck; deliberately NOT
   *                 `clearRowSelection`, which would destroy off-screen rows the
   *                 header never claimed to represent).
   */
  setRowRangeSelection: (
    startRow: number,
    endRow: number,
    mode: RowRangeSelectionMode
  ) => void;
  clearRowSelection: () => void;
  /** Forwarded to the module's range slot; no-op without one. */
  endRangeSelection: () => void;
  addChangedCell: (rowIndex: number, columnId: string) => void;
  clearChangedCells: () => void;
  removeChangedCell: (rowIndex: number, columnId: string) => void;
  navigate: (
    currentRow: number,
    currentCol: number,
    direction: 'up' | 'down' | 'left' | 'right',
    onNavigate: (rowIndex: number, columnId: string) => void
  ) => void;
  /** Enter-specific navigation (respects config.navigation.enterEdgeBehavior). Use for document-level Enter and post-commit Enter. */
  navigateByEnter: (
    currentRow: number,
    currentCol: number,
    options: { shift?: boolean },
    onNavigate: (rowIndex: number, columnId: string) => void
  ) => void;
  /** Tab-specific navigation (respects config.navigation.tabEdgeBehavior). Use for document-level Tab/Shift+Tab and post-commit Tab. */
  navigateByTab: (
    currentRow: number,
    currentCol: number,
    options: { shift?: boolean },
    onNavigate: (rowIndex: number, columnId: string) => void
  ) => void;
  isCellInRange: (rowIndex: number, colIdx: number) => boolean;
  /**
   * DISPLAY-in row-selection query. Translates `rowIndex` to its RAW key before
   * consulting `selectedRowKeys` and returns `false` for a display index that is
   * out of range — never falls back to a passthrough lookup.
   */
  isRowSelected: (rowIndex: number) => boolean;
}

/** Effective virtualization config derived from config + dimensions (for use by render layer). */
export interface EffectiveVirtualizationConfig extends VirtualizationConfig {
  enabled: boolean;
  rowHeight: number;
  headerHeight: number;
  overscan: number;
  rowCount: number;
}

/** Section column ids for left/center/right (render layer can use without re-deriving). */
export interface SectionColumnIds {
  left: string[];
  center: string[];
  right: string[];
}

/** Rendering-friendly derived data from the engine. */
export interface GridEngineView<TData = any> {
  pinnedColumns: PinnedColumnsResult<TData>;
  virtualizationConfig: EffectiveVirtualizationConfig;
  /** Ordered column ids per section; use when rendering pinned/scrollable regions. */
  sectionColumnIds: SectionColumnIds;
}

/** Full engine facade return type. */
export interface GridEngine<TData = any> {
  state: GridEngineState<TData>;
  commands: GridEngineCommands<TData>;
  view: GridEngineView<TData>;
  /**
   * Undo/redo middleware dispatcher. Owns
   * the per-grid-instance undo + redo stacks. Render-layer wiring (paste,
   * cut, imperative ref methods, keyboard handlers) calls `dispatch` /
   * `undo` / `redo` / `canUndo` / `canRedo` through this surface; cell-edit
   * commits dispatch through the engine's internal hook into the same
   * instance, so all gestures land on a single stack.
   */
  mutationDispatcher: import('./mutationDispatcher').MutationDispatcher;
}

export interface UseGridEngineOptions<TData = any> {
  columns: GridColumn<TData>[];
  rowCount: number;
  config?: import('../types').GridConfig<TData>;
  getCellValue: import('../types').GetCellValue<TData>;
  onCellChange?: import('../types').CellChangeHandler<TData>;
  isCellEditable?: (rowIndex: number, columnId: string) => boolean;
  /**
   * Returns false for columns that should NOT be Enter stops (but remain
   * Tab- and arrow-key navigable). Forwarded to useGridNavigation. Default: all
   * columns are Enter stops. Only Enter is gated; Tab still lands on these columns.
   */
  isEnterStop?: (columnId: string) => boolean;
  /**
   * Canonical DISPLAY row count getter.
   * Returns `table.getRowModel().rows.length` — the post-filter/sort visible
   * row count. When supplied, navigation arithmetic (ArrowUp/ArrowDown,
   * Enter/Tab edge logic) operates in DISPLAY space, closing Symptom A
   * (non-contiguous arrow jumping under sort).
   *
   * Passed as a getter (not a value) so navigation callbacks are not
   * recreated on every filter/sort gesture — the value is read at call time.
   * When absent (test fixtures without a TanStack table), navigation falls
   * back to the RAW `rowCount` — correct under no-filter/no-sort.
   */
  getDisplayRowCount?: () => number;
  /**
   * **Strict** DISPLAY → RAW row-index translation, forwarded to
   * `useGridSelection` so the row-selection boundary can store RAW keys while
   * keeping a DISPLAY-in command surface.
   *
   * Strict means: return `-1` when the display index has no row in the current
   * model. It must NOT fall back to returning the input — that lenient fallback
   * is what let out-of-domain display indices resolve onto unrelated raw rows
   * and produce duplicated clipboard rows.
   *
   * Passed as a function (not a map) so the selection callbacks stay
   * referentially stable across filter/sort gestures. When absent (test fixtures
   * with no TanStack table) translation degenerates to the identity, which is
   * correct under no-filter/no-sort.
   */
  displayRowIndexToRawStrict?: (displayIdx: number) => number;
  /**
   * Live RAW → DISPLAY map getter, forwarded to `useGridSelection` so
   * `getRowSelectionAnchor` can resolve the RAW-stored anchor to its current
   * display position. Same lifecycle and same absent-means-identity fallback as
   * `displayRowIndexToRawStrict`.
   */
  getRawToDisplay?: () => ReadonlyMap<number, number>;
  /** The module's range slot; absent, no range exists and the range commands are no-ops. */
  cellRange?: GridCellRangeSlot;
  /**
   * The row step of validation (`@gridforge/react-pro` supplies it): returns the
   * error message, or `null` when the row is valid. Absent, no row validation runs.
   */
  validateRow?: (row: any, context: import('../types').ValidationContext) => string | null;
}
