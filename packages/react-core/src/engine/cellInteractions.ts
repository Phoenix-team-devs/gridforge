/**
 * Cell/pointer interaction orchestration for the grid. Decides what to do on
 * cell mousedown, click, and start-edit; runs engine commands. DOM attachment
 * (event listeners, refs, target checks) stays in the render layer (Grid).
 */
import type { GridEngineState, GridEngineCommands } from './types';
import type { NormalizedSelection } from './selectionConfig';
import type { CellPosition } from '../types';

export type LastMouseDownCell = { rowIndex: number; colIdx: number } | null;

/** Narrow surface passed from the render layer so Shift+extend can suppress native focus on the endpoint. */
export type CellMouseDownNativeEvent = { preventDefault(): void };

/** Context required to route cell pointer interactions. Render layer provides get/set for lastMouseDown. */
export interface GridCellInteractionContext {
  state: GridEngineState;
  commands: GridEngineCommands;
  getCellValue: (rowIndex: number, columnId: string) => any;
  getRowRef: (rowIndex: number) => any;
  /**
   * Optional render-layer commit wrapper for click-away commits from an active editor.
   * When provided, this should be the authoritative commit path for interaction-driven exits.
   */
  commitEditingCell?: (rowIndex: number, columnId: string) => boolean;
  getLastMouseDown: () => LastMouseDownCell;
  setLastMouseDown: (cell: LastMouseDownCell) => void;
  /** Called when commit was attempted on click-away but failed (e.g. validation). Use to refocus the editing cell. */
  onCommitFailed?: () => void;
  /**
   * The cell range gestures under `selection.cell: 'multi'`, implemented by the module that owns
   * the range (`@gridforge/react-pro`). Absent, the grid's `single` pointer behaviour runs.
   */
  cellRangePointer?: {
    /**
     * Cell mousedown, after the click-away commit; `anchor` is the focused cell before it.
     * `true` = the module handled the gesture; the grid skips its own focus step.
     */
    mouseDown(
      rowIndex: number,
      columnId: string,
      colIdx: number,
      detail: number | undefined,
      shiftKey: boolean | undefined,
      nativeEvent: CellMouseDownNativeEvent | undefined,
      anchor: CellPosition | null,
      ctx: GridCellInteractionContext
    ): boolean;
    /**
     * Cell click or focus re-entry, after the click-away commit; `focused` and `last` are read
     * before it. `true` = the module handled the gesture; the grid skips its own step.
     */
    click(
      rowIndex: number,
      columnId: string,
      colIdx: number,
      shiftKey: boolean | undefined,
      focused: CellPosition | null,
      last: LastMouseDownCell,
      ctx: GridCellInteractionContext
    ): boolean;
    /**
     * After a body cell click. `true` = the module handled the gesture (DOM focus stays on the
     * range anchor); the grid skips focusing the clicked cell.
     */
    focusAfterClick(shiftKey: boolean | undefined): boolean;
    /** An edit starts: drop a pending range start. */
    cancelPendingStart(): void;
    /** A right-click outside a range: the next click is a fresh gesture. */
    resetShiftGesture(): void;
  };
  selection: NormalizedSelection;
}

/**
 * Creates a cell mousedown handler that focuses the cell; the cell range gestures
 * (`ctx.cellRangePointer`) run first and may keep focus on the range anchor.
 * Call only after DOM checks (button === 0, not inside input in editing cell).
 * If another cell is currently editing, commits it first (click-away commit on mousedown).
 * @param detail - MouseEvent.detail: 1 = first mousedown, 2 = second mousedown (e.g. double-click). Forwarded to the range gestures, which start a range only on the first, so the second click of a double-click sees same-cell and does not clear selection (allowing dblclick to start edit).
 * @param nativeEvent - Forwarded to the range gestures: a Shift+cell+multi extension calls preventDefault() to avoid native focus on the endpoint (flicker with :focus-within).
 */
export function createCellMouseDownHandler(
  ctx: GridCellInteractionContext
): (
  rowIndex: number,
  columnId: string,
  globalColIdx: number,
  detail?: number,
  shiftKey?: boolean,
  nativeEvent?: CellMouseDownNativeEvent
) => void {
  return (
    rowIndex: number,
    columnId: string,
    globalColIdx: number,
    detail?: number,
    shiftKey?: boolean,
    nativeEvent?: CellMouseDownNativeEvent
  ) => {
    const editingCell = ctx.state.editingCell;
    if (
      editingCell != null &&
      (editingCell.rowIndex !== rowIndex || editingCell.columnId !== columnId)
    ) {
      const committed =
        ctx.commitEditingCell?.(editingCell.rowIndex, editingCell.columnId) ??
        ctx.commands.commitEdit(
          editingCell.rowIndex,
          editingCell.columnId,
          ctx.getRowRef(editingCell.rowIndex)
        );
      if (!committed) {
        // Launch rule: invalid click-away cancels the edit and allows focus to move.
        ctx.commands.cancelEdit();
      }
    }

    const anchor = ctx.state.getFocusedCell();
    if (
      ctx.cellRangePointer?.mouseDown(
        rowIndex,
        columnId,
        globalColIdx,
        detail,
        shiftKey,
        nativeEvent,
        anchor,
        ctx
      ) === true
    ) {
      ctx.setLastMouseDown({ rowIndex, colIdx: globalColIdx });
      return;
    }

    ctx.commands.focusCell(rowIndex, columnId, globalColIdx);
    ctx.setLastMouseDown({ rowIndex, colIdx: globalColIdx });
  };
}

/**
 * Creates a cell click handler: commit edit on other cell if needed; then the cell range gestures
 * (`ctx.cellRangePointer`: shift-click extend and its focus guards); otherwise clear selection, focus.
 */
export function createCellClickHandler(
  ctx: GridCellInteractionContext
): (
  rowIndex: number,
  columnId: string,
  colIdx: number,
  shiftKey?: boolean,
  ctrlOrMetaKey?: boolean
) => void {
  return (
    rowIndex: number,
    columnId: string,
    colIdx: number,
    shiftKey?: boolean,
    ctrlOrMetaKey?: boolean
  ) => {
    const focused = ctx.state.getFocusedCell();
    const last = ctx.getLastMouseDown();
    const editingCell = ctx.state.editingCell;

    // Commit editing cell first when clicking a different cell (click-away), so we don't return early below.
    if (
      editingCell != null &&
      (editingCell.rowIndex !== rowIndex || editingCell.columnId !== columnId)
    ) {
      const committed =
        ctx.commitEditingCell?.(editingCell.rowIndex, editingCell.columnId) ??
        ctx.commands.commitEdit(
          editingCell.rowIndex,
          editingCell.columnId,
          ctx.getRowRef(editingCell.rowIndex)
        );
      if (!committed) {
        // Launch rule: invalid click-away cancels the edit and allows focus to move.
        ctx.commands.cancelEdit();
      }
    }

    if (
      ctx.cellRangePointer?.click(rowIndex, columnId, colIdx, shiftKey, focused, last, ctx) === true
    ) {
      return;
    }
    if (last && last.rowIndex === rowIndex && last.colIdx === colIdx) {
      ctx.setLastMouseDown(null);
      ctx.commands.focusCell(rowIndex, columnId, colIdx);
      return;
    }
    ctx.commands.clearSelection();
    ctx.commands.focusCell(rowIndex, columnId, colIdx);
  };
}

/**
 * Creates a start-edit handler that starts edit with current cell value.
 */
export function createStartEditHandler(
  ctx: GridCellInteractionContext
): (rowIndex: number, columnId: string) => void {
  return (rowIndex: number, columnId: string) => {
    const value = ctx.getCellValue(rowIndex, columnId);
    ctx.commands.startEdit(rowIndex, columnId, value);
  };
}
