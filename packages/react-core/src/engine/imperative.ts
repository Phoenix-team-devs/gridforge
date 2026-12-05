/**
 * Imperative behavior orchestration: scroll/focus/reveal sequencing and ref API.
 * react-core owns the contract and sequencing; the render layer (Grid) provides
 * concrete scroll/focus callbacks and attaches the ref.
 */
import type { CellPosition, RangeSelection, ScrollOptions, FilterExpression } from '@gridforge/core';
import type { GridEngineState, GridEngineCommands } from './types';
import type { SortModelEntry } from '../types';

/** Callbacks the render layer provides to implement scroll and focus. */
export interface GridImperativeCallbacks {
  scrollToCell: (rowIndex: number, columnId: string, options?: ScrollOptions) => void;
  scrollToRow: (rowIndex: number, options?: ScrollOptions) => void;
  scrollToColumn: (columnId: string, options?: ScrollOptions) => void;
  focusRenderedCell: (rowIndex: number, columnId: string) => void;
  /** Resolve columnId from column index for getSelectedCells normalization. */
  getColumnIdByIndex?: (colIdx: number) => string;
  /**
   * Resolve UNIFIED VISUAL column index from columnId — used by the public
   * `focus(rowIndex, columnId)` API so the underlying `commands.focusCell`
   * receives a UNIFIED `colIdx` instead of relying on the load-bearing
   * fallback inside `getSourceRange` and the fill-handle position effects.
   * When omitted
   * (or returning `null`/`undefined` for an unknown columnId), `focusCell`
   * is invoked without `colIdx` and the canonical UNIFIED fallback in
   * `Grid.tsx` resolves it correctly.
   */
  getColumnIndexById?: (columnId: string) => number | null | undefined;
  /** Programmatic column autosize — fits the column to currently-rendered cells. */
  autoSizeColumn: (columnId: string) => void;
  /** Programmatic column autosize for many columns; omit to autosize every non-system column. */
  autoSizeColumns: (columnIds?: string[]) => void;
  /**
   * Write a new sort model. Unknown column ids and entries with invalid
   * `direction` values are silently filtered. `null` / `undefined` is a no-op.
   */
  setSortModel: (model: SortModelEntry[] | null | undefined) => void;
  /** Read the current sort model as a fresh array. */
  getSortModel: () => SortModelEntry[];
  /**
   * Write a new column order. Unknown ids and the system column
   * `__gf_row_select__` are silently filtered; omitted-but-extant ids are
   * appended in their natural array-order positions; structurally-equal
   * payloads (post-filter) are runtime no-ops. `null` / `undefined` is a
   * no-op. Empty array `[]` resets to the natural column-prop order.
   * When `config.columnReorder.enabled === false`, the call is a no-op.
   */
  setColumnOrder: (order: string[] | null | undefined) => void;
  /** Read the current visible column order as a fresh array. */
  getColumnOrder: () => string[];
  /**
   * Write a new filter model. Unknown column ids, invalid operators, and
   * operator-type mismatches are silently dropped, and so is a nested group
   * left with no children by those drops. `null` / `undefined` is a
   * no-op. The empty tree `{ type: 'and', children: [] }` clears all filters.
   * A bare-leaf root is silently wrapped in an `and` group.
   */
  setFilterModel: (model: FilterExpression | null | undefined) => void;
  /**
   * Read the current filter model as a fresh deeply-cloned tree. Returns the
   * empty tree `{ type: 'and', children: [] }` when no filters are active.
   * Never returns `null` / `undefined`.
   */
  getFilterModel: () => FilterExpression;
  /**
   * Set the quick-filter query (single global search). An empty string (`''`)
   * clears it. The raw string is stored verbatim (trimming + case-folding
   * happen at match time). No-op when `config.quickFilter.enabled === false`.
   * SEPARATE from the column-filter `FilterExpression` surface.
   */
  setQuickFilterText: (text: string) => void;
  /**
   * Read the current quick-filter query verbatim. Returns `''` when no query
   * is active or `config.quickFilter.enabled === false`.
   */
  getQuickFilterText: () => string;
  /**
   * Undo the most recent dispatched mutation (cell-edit, paste, cut, or any
   * future variant). Returns `true` if a mutation was undone; `false` when the
   * stack is empty or `config.undoRedo.enabled === false`.
   * The render layer's implementation also performs focus restoration on the
   * just-undone mutation's first tuple.
   */
  undo: () => boolean;
  /**
   * Redo the most recently undone mutation. Returns `true` if a mutation was
   * redone; `false` when the redo stack is empty or
   * `config.undoRedo.enabled === false`. The render layer's implementation
   * also performs focus restoration on the just-redone mutation's first
   * tuple.
   */
  redo: () => boolean;
  /**
   * Pure read of the undo stack non-emptiness. Returns `false` when
   * `config.undoRedo.enabled === false`. No side effects.
   */
  canUndo: () => boolean;
  /**
   * Pure read of the redo stack non-emptiness. Returns `false` when
   * `config.undoRedo.enabled === false`. No side effects.
   */
  canRedo: () => boolean;
}

/**
 * Creates the afterNavigate callback for the keyboard layer: reveal cell (scroll), then focus.
 * scrollToCell is always called so the render layer can keep the cell visible (horizontal reveal);
 * then focus is applied.
 *
 * Non-virtualized paths call focusRenderedCell synchronously: every row is already in the DOM
 * so there's no need to wait a frame for the cell to render. The rAF was masking a held-key
 * latency bug — under continuous keyboard input the rAFs queued faster than the browser drained
 * them, so the focus chrome (and the cell's internal rAF-deferred .focus()) lagged the engine.
 *
 * Virtualized paths still defer to rAF: a freshly scrolled-into-view cell may not exist in the
 * DOM yet on the same tick as scrollToCell. The pool renderer keeps focus chrome in sync via
 * its own imperative applyFocus path, independent of this rAF.
 */
export function createRevealAndFocusAfterNavigate(
  callbacks: Pick<GridImperativeCallbacks, 'scrollToCell' | 'focusRenderedCell'>,
  isVirtualized: boolean
): (newRow: number, newColId: string) => void {
  return (newRow: number, newColId: string) => {
    // Always use 'auto': scroll only when the cell is outside the visible area.
    // Previously non-virtualized passed `undefined` (which defaulted to 'start' in
    // handleScrollToRow), forcing every navigation target to the top of the viewport.
    callbacks.scrollToCell(newRow, newColId, { align: 'auto' });
    if (!isVirtualized) {
      callbacks.focusRenderedCell(newRow, newColId);
    } else if (typeof requestAnimationFrame !== 'undefined') {
      requestAnimationFrame(() => callbacks.focusRenderedCell(newRow, newColId));
    } else {
      callbacks.focusRenderedCell(newRow, newColId);
    }
  };
}

/**
 * Callbacks for the commit-navigate effect (after Enter/arrow from edit: scroll, start edit, focus).
 */
export interface AfterCommitNavigateCallbacks {
  scrollToCell: (rowIndex: number, columnId: string, options?: ScrollOptions) => void;
  focusRenderedCell: (rowIndex: number, columnId: string) => void;
}

/**
 * Creates the effect run after a successful commit-and-navigate: clear selection so the previous
 * cell is not left selected, focus the new cell in engine, scroll if virtualized, start edit (if
 * cell is editable), focus DOM.
 */
export function createAfterCommitNavigateEffect(
  commands: GridEngineCommands,
  getCellValue: (rowIndex: number, columnId: string) => any,
  callbacks: AfterCommitNavigateCallbacks,
  isVirtualized: boolean,
  getCanEditCell: (rowIndex: number, columnId: string) => boolean
): (newRow: number, newColId: string, newColIdx: number) => void {
  return (newRow: number, newColId: string, newColIdx: number) => {
    // Clear selection before focusing so the previous cell does not remain visually selected.
    commands.clearSelection();
    commands.focusCell(newRow, newColId, newColIdx >= 0 ? newColIdx : undefined);
    // startEdit is called synchronously so it batches with focusCell in the same React render.
    // Previously it ran inside an rAF (virtualized path), producing an intermediate render where
    // the destination cell had focused-but-not-editing styles — a visible flash on off-screen nav.
    if (getCanEditCell(newRow, newColId)) {
      commands.startEdit(newRow, newColId, getCellValue(newRow, newColId));
    }
    // Always use 'auto': scroll only if destination is outside the visible area.
    callbacks.scrollToCell(newRow, newColId, { align: 'auto' });
    // DOM focus must stay deferred: for virtualized paths the cell's DOM node doesn't exist
    // until after the scroll settles and TanStack Virtual includes the row in its render list.
    const scheduleFocus = () => callbacks.focusRenderedCell(newRow, newColId);
    if (isVirtualized) {
      if (typeof requestAnimationFrame !== 'undefined') {
        requestAnimationFrame(() => {
          if (typeof queueMicrotask === 'function') {
            queueMicrotask(scheduleFocus);
          } else {
            scheduleFocus();
          }
        });
      } else {
        scheduleFocus();
      }
    } else {
      // Defer past the current stack so React can commit the destination editor before DOM focus.
      if (typeof queueMicrotask === 'function') {
        queueMicrotask(scheduleFocus);
      } else if (typeof requestAnimationFrame !== 'undefined') {
        requestAnimationFrame(scheduleFocus);
      } else {
        scheduleFocus();
      }
    }
  };
}

/** Ref API surface (GridRef minus export). Used by Grid to build the public ref. */
export interface GridImperativeRefApi {
  /**
   * Programmatically focus a cell.
   *
   * @param rowIndex - RAW row index in `[0, rows.length)`. The engine
   *   translates RAW → DISPLAY internally for arithmetic; consumers pass the
   *   identity-stable array position.
   * @param columnId - The column's stable string identifier.
   */
  focus: (rowIndex: number, columnId: string) => void;
  /**
   * Programmatically open the editor on a cell.
   *
   * @param rowIndex - RAW row index in `[0, rows.length)`, identity-stable
   *   across filter/sort gestures.
   * @param columnId - The column's stable string identifier.
   */
  startEdit: (rowIndex: number, columnId: string) => void;
  cancelEdit: () => void;
  clearSelection: () => void;
  getSelectedCells: () => CellPosition[];
  getRangeSelection: () => RangeSelection | null;
  clearChangedCells: () => void;
  /**
   * Imperatively remove a cell from the "changed" set (clears the dirty marker).
   *
   * @param rowIndex - RAW row index in `[0, rows.length)`, identity-stable
   *   across filter/sort gestures.
   * @param columnId - The column's stable string identifier.
   */
  removeChangedCell: (rowIndex: number, columnId: string) => void;
  /**
   * Programmatically scroll a cell into view.
   *
   * @param rowIndex - RAW row index in `[0, rows.length)`, identity-stable
   *   across filter/sort gestures.
   * @param columnId - The column's stable string identifier.
   */
  scrollToCell: (rowIndex: number, columnId: string, options?: ScrollOptions) => void;
  /**
   * Programmatically scroll a row into view.
   *
   * @param rowIndex - RAW row index in `[0, rows.length)`, identity-stable
   *   across filter/sort gestures.
   */
  scrollToRow: (rowIndex: number, options?: ScrollOptions) => void;
  scrollToColumn: (columnId: string, options?: ScrollOptions) => void;
  autoSizeColumn: (columnId: string) => void;
  autoSizeColumns: (columnIds?: string[]) => void;
  /**
   * Programmatically replace the sort model. Unknown column ids and entries
   * with invalid `direction` values are silently filtered. `null` / `undefined`
   * is a no-op. Multi-entry models are applied regardless of
   * `config.sorting.multiColumn` (that flag gates user gestures only).
   */
  setSortModel: (model: SortModelEntry[] | null | undefined) => void;
  /** Read the current sort model as a fresh array (priority-ordered). */
  getSortModel: () => SortModelEntry[];
  /**
   * Programmatically replace the column order. Unknown ids and the system
   * column `__gf_row_select__` are silently filtered; omitted-but-extant ids
   * are appended in their natural array-order positions; structurally-equal
   * payloads (post-filter) are runtime no-ops. `null` / `undefined` is a
   * no-op. Empty array `[]` resets to the natural column-prop order. When
   * `config.columnReorder.enabled === false`, the call is a no-op. The
   * post-commit order is what `getColumnOrder` returns and what
   * `onColumnOrderChanged.newOrder` reports.
   */
  setColumnOrder: (order: string[] | null | undefined) => void;
  /**
   * Read the current visible column order as a fresh array. Includes
   * `__gf_row_select__` at its leftmost position when row selection is on.
   * Never returns `null` / `undefined`.
   */
  getColumnOrder: () => string[];
  /**
   * Programmatically replace the filter model. Unknown column ids, invalid
   * operators, and operator-type mismatches are silently dropped, and so is a
   * nested group left with no children by those drops. `null` /
   * `undefined` is a no-op. The empty tree `{ type: 'and', children: [] }`
   * clears all filters. A bare-leaf root is silently wrapped in an `and`
   * group. When `config.headerFilter.enabled === false`, the call is a no-op.
   */
  setFilterModel: (model: FilterExpression | null | undefined) => void;
  /**
   * Read the current filter model as a fresh deeply-cloned tree. Mutating the
   * return value does NOT mutate internal state. Returns the empty tree
   * `{ type: 'and', children: [] }` when no filters are active. When
   * `config.headerFilter.enabled === false`, returns the empty tree, which
   * matches the rows: turning the switch off clears the stored model.
   */
  getFilterModel: () => FilterExpression;
  /**
   * Set the quick-filter query (single global search). An empty string (`''`)
   * clears it (quick filter becomes inactive). Trimming + case-folding happen
   * at match time, not here — `getQuickFilterText` returns exactly what was
   * set. When `config.quickFilter.enabled === false`, this is a no-op.
   * SEPARATE from the column-filter ref surface; never touches `filterModel`.
   */
  setQuickFilterText: (text: string) => void;
  /**
   * Read the current quick-filter query verbatim (the last value set, or what
   * the `<QuickFilter />` component committed). Returns `''` when no query is
   * active or when `config.quickFilter.enabled === false`.
   */
  getQuickFilterText: () => string;
  /**
   * Imperative entry to the undo middleware.
   * Pops the most recent dispatched `GridMutation` (cell-edit, paste, cut, or
   * future variant) off the undo stack and replays it in the `prevValue`
   * direction — `onCellChange(rowIndex, columnId, prevValue, rowRef)` for each
   * tuple — then reverses the dirty marker and pushes the mutation
   * onto the redo stack. Returns `true` if a mutation was undone, `false` on
   * empty stack or when `config.undoRedo.enabled === false`. Never throws.
   */
  undo: () => boolean;
  /**
   * Imperative entry to the redo middleware. Pops the most
   * recently undone mutation off the redo stack and replays it in the
   * `nextValue` direction. Returns `true` if a mutation was redone, `false`
   * on empty stack or when `config.undoRedo.enabled === false`. Never throws.
   */
  redo: () => boolean;
  /**
   * Pure read of undo-stack non-emptiness. Returns `false` when
   * `config.undoRedo.enabled === false`. No side effects, no mutation of the
   * stacks.
   */
  canUndo: () => boolean;
  /**
   * Pure read of redo-stack non-emptiness. Returns `false` when
   * `config.undoRedo.enabled === false`. No side effects.
   */
  canRedo: () => boolean;
}

/**
 * Builds the imperative ref API from engine state/commands and render-layer callbacks.
 * Grid composes this with export and assigns to useImperativeHandle.
 */
export function createGridImperativeRefApi(
  state: GridEngineState,
  commands: GridEngineCommands,
  callbacks: GridImperativeCallbacks,
  startEditWithValue: (rowIndex: number, columnId: string) => void
): GridImperativeRefApi {
  return {
    focus(rowIndex: number, columnId: string) {
      // Resolve
      // and pass the canonical UNIFIED `colIdx` when the render layer
      // provided the lookup. This keeps the focused-cell branch of the
      // fill-handle source range (and the position-derivation effects) on
      // the canonical-index-space code path without depending on the
      // (now-correct) fallback.
      const resolved = callbacks.getColumnIndexById?.(columnId);
      const colIdx =
        typeof resolved === 'number' && resolved >= 0 ? resolved : undefined;
      commands.focusCell(rowIndex, columnId, colIdx);
      callbacks.focusRenderedCell(rowIndex, columnId);
    },
    startEdit: startEditWithValue,
    cancelEdit: () => commands.cancelEdit(),
    clearSelection: () => commands.clearSelection(),
    getSelectedCells() {
      const cells = state.getSelectedCells();
      const getColId = callbacks.getColumnIdByIndex;
      return cells.map((p) => ({
        ...p,
        columnId:
          p.colIdx != null && getColId ? getColId(p.colIdx) : (p.columnId ?? ''),
      }));
    },
    getRangeSelection: () => state.rangeSelection,
    clearChangedCells: () => commands.clearChangedCells(),
    removeChangedCell: (rowIndex: number, columnId: string) =>
      commands.removeChangedCell(rowIndex, columnId),
    scrollToCell: callbacks.scrollToCell,
    scrollToRow: callbacks.scrollToRow,
    scrollToColumn: callbacks.scrollToColumn,
    autoSizeColumn: callbacks.autoSizeColumn,
    autoSizeColumns: callbacks.autoSizeColumns,
    setSortModel: callbacks.setSortModel,
    getSortModel: callbacks.getSortModel,
    setColumnOrder: callbacks.setColumnOrder,
    getColumnOrder: callbacks.getColumnOrder,
    setFilterModel: callbacks.setFilterModel,
    getFilterModel: callbacks.getFilterModel,
    setQuickFilterText: callbacks.setQuickFilterText,
    getQuickFilterText: callbacks.getQuickFilterText,
    undo: callbacks.undo,
    redo: callbacks.redo,
    canUndo: callbacks.canUndo,
    canRedo: callbacks.canRedo,
  };
}
