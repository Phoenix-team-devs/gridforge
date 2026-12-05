/**
 * Cell interaction orchestration: handlers route to engine commands and lastMouseDown get/set.
 *
 * The cell range gestures (Shift+mousedown / Shift+click extend,
 * their focus guards, the deferred start) are `@gridforge/react-pro`'s, reached through
 * `ctx.cellRangePointer`. Their logic is tested in
 * `@gridforge/react-pro`'s own tests; here the grid side: the
 * handler calls the pointer at the right point with the right arguments, honours its answer, and
 * without a pointer runs the `single` behaviour.
 */
import { describe, it, expect, vi } from 'vitest';
// Internal helpers — deep-imported for tests.
import {
  createCellMouseDownHandler,
  createCellClickHandler,
  createStartEditHandler,
} from '@gridforge/react-core/engine/cellInteractions';
import type { GridCellInteractionContext } from '@gridforge/react-core';

function createMockContext(
  overrides: Partial<GridCellInteractionContext> = {}
): GridCellInteractionContext {
  let lastMouseDown: { rowIndex: number; colIdx: number } | null = null;
  const state = {
    editingCell: null as { rowIndex: number; columnId: string; colIdx?: number } | null,
    isEditing: false,
    validationError: null as string | null,
    rangeSelection: null,
    // RAW-keyed.
    selectedRowKeys: new Set<number>(),
    isSelecting: false,
    getFocusedCell: vi.fn(() => ({ rowIndex: 0, columnId: 'a', colIdx: 0 })),
    getEditValue: () => '',
    getEditInitialBuffer: () => '',
    getRowSelectionAnchor: () => null,
    isCellChanged: () => false,
    getSelectedCells: () => [],
  };
  const commands = {
    startEdit: vi.fn(),
    cancelEdit: vi.fn(),
    commitEdit: vi.fn(),
    updateEditValue: vi.fn(),
    syncEditValueRef: vi.fn(),
    focusCell: vi.fn(),
    clearSelection: vi.fn(),
    selectRow: vi.fn(),
    toggleRow: vi.fn(),
    setRowRangeSelection: vi.fn(),
    clearRowSelection: vi.fn(),
    // Not engine commands (the range writers are Pro's own). Kept as spies so the
    // cases without a pointer prove the grid reaches no range writer.
    startRangeSelection: vi.fn(),
    updateRangeSelection: vi.fn(),
    setCellRangeRectangle: vi.fn(),
    endRangeSelection: vi.fn(),
    addChangedCell: vi.fn(),
    clearChangedCells: vi.fn(),
    removeChangedCell: vi.fn(),
    navigate: vi.fn(),
    isCellInRange: () => false,
    isRowSelected: () => false,
  };
  return {
    state,
    commands,
    getCellValue: vi.fn((rowIndex: number, columnId: string) => `val-${rowIndex}-${columnId}`),
    getRowRef: () => undefined,
    getLastMouseDown: () => lastMouseDown,
    setLastMouseDown: vi.fn((cell) => {
      lastMouseDown = cell;
    }),
    selection: { cell: 'multi', row: 'none' },
    ...overrides,
  };
}

type Pointer = NonNullable<GridCellInteractionContext['cellRangePointer']>;

/** A spy pointer that answers `handled` for mousedown and click. */
function spyPointer(handled = false): Pointer & {
  mouseDown: ReturnType<typeof vi.fn>;
  click: ReturnType<typeof vi.fn>;
} {
  return {
    mouseDown: vi.fn(() => handled),
    click: vi.fn(() => handled),
    focusAfterClick: vi.fn(() => false),
    cancelPendingStart: vi.fn(),
    resetShiftGesture: vi.fn(),
  };
}

const order = (f: unknown) => (f as ReturnType<typeof vi.fn>).mock.invocationCallOrder[0];

describe('createCellMouseDownHandler', () => {
  it('focuses cell, hands the range start to cellRangePointer.mouseDown first, and sets lastMouseDown', () => {
    const pointer = spyPointer(false);
    const ctx = createMockContext({ cellRangePointer: pointer });
    const handler = createCellMouseDownHandler(ctx);
    handler(2, 'col', 3);
    expect(ctx.commands.commitEdit).not.toHaveBeenCalled();
    expect(pointer.mouseDown).toHaveBeenCalledTimes(1);
    expect(pointer.mouseDown).toHaveBeenCalledWith(
      2,
      'col',
      3,
      undefined,
      undefined,
      undefined,
      { rowIndex: 0, columnId: 'a', colIdx: 0 },
      ctx
    );
    expect(order(pointer.mouseDown)).toBeLessThan(order(ctx.commands.focusCell));
    expect(ctx.commands.focusCell).toHaveBeenCalledWith(2, 'col', 3);
    expect(ctx.commands.startRangeSelection).not.toHaveBeenCalled();
    expect(ctx.setLastMouseDown).toHaveBeenCalledWith({ rowIndex: 2, colIdx: 3 });
  });

  it('without a pointer (single behaviour) a plain mousedown focuses the cell and starts no range', () => {
    const ctx = createMockContext();
    createCellMouseDownHandler(ctx)(2, 'col', 3);
    expect(ctx.commands.focusCell).toHaveBeenCalledWith(2, 'col', 3);
    expect(ctx.commands.startRangeSelection).not.toHaveBeenCalled();
    expect(ctx.setLastMouseDown).toHaveBeenCalledWith({ rowIndex: 2, colIdx: 3 });
  });

  it('the pointer runs after the click-away commit and sees the focused cell read after it', () => {
    const pointer = spyPointer(false);
    const ctx = createMockContext({
      cellRangePointer: pointer,
      state: {
        ...createMockContext().state,
        editingCell: { rowIndex: 0, columnId: 'a', colIdx: 0 },
      },
    });
    ctx.commands.commitEdit.mockReturnValue(true);
    createCellMouseDownHandler(ctx)(2, 'b', 1, 1, false);
    expect(order(ctx.commands.commitEdit)).toBeLessThan(order(pointer.mouseDown));
    expect(order(ctx.state.getFocusedCell)).toBeLessThan(order(pointer.mouseDown));
  });

  it('when another cell is editing, mousedown on different cell commits editing cell then focuses and sets lastMouseDown', () => {
    const ctx = createMockContext({
      state: {
        ...createMockContext().state,
        editingCell: { rowIndex: 0, columnId: 'a', colIdx: 0 },
      },
    });
    ctx.commands.commitEdit.mockReturnValue(true);
    const handler = createCellMouseDownHandler(ctx);
    handler(2, 'b', 1);
    expect(ctx.commands.commitEdit).toHaveBeenCalledWith(0, 'a', undefined);
    expect(ctx.commands.focusCell).toHaveBeenCalledWith(2, 'b', 1);
    expect(ctx.setLastMouseDown).toHaveBeenCalledWith({ rowIndex: 2, colIdx: 1 });
  });

  it('when mousedown on different cell and commit fails, cancels edit and still focuses clicked cell', () => {
    const onCommitFailed = vi.fn();
    const ctx = createMockContext({
      state: {
        ...createMockContext().state,
        editingCell: { rowIndex: 0, columnId: 'a', colIdx: 0 },
      },
      onCommitFailed,
    });
    ctx.commands.commitEdit.mockReturnValue(false);
    const handler = createCellMouseDownHandler(ctx);
    handler(2, 'b', 1);
    expect(ctx.commands.commitEdit).toHaveBeenCalledWith(0, 'a', undefined);
    expect(ctx.commands.cancelEdit).toHaveBeenCalledTimes(1);
    expect(onCommitFailed).not.toHaveBeenCalled();
    expect(ctx.commands.focusCell).toHaveBeenCalledWith(2, 'b', 1);
    expect(ctx.setLastMouseDown).toHaveBeenCalledWith({ rowIndex: 2, colIdx: 1 });
  });

  it('when detail is 2 (second mousedown of double-click), still focuses and sets lastMouseDown but does not start range selection', () => {
    const ctx = createMockContext();
    const handler = createCellMouseDownHandler(ctx);
    handler(1, 'b', 2, 2);
    expect(ctx.commands.focusCell).toHaveBeenCalledWith(1, 'b', 2);
    expect(ctx.setLastMouseDown).toHaveBeenCalledWith({ rowIndex: 1, colIdx: 2 });
    expect(ctx.commands.startRangeSelection).not.toHaveBeenCalled();
  });

  it('shift+mousedown on another cell: a pointer that handles it keeps the grid off the focus step, lastMouseDown is the target', () => {
    const pointer = spyPointer(true);
    const preventDefault = vi.fn();
    const nativeEvent = { preventDefault };
    const ctx = createMockContext({
      cellRangePointer: pointer,
      state: {
        ...createMockContext().state,
        getFocusedCell: () => ({ rowIndex: 0, columnId: 'a', colIdx: 0 }),
      },
    });
    const handler = createCellMouseDownHandler(ctx);
    handler(2, 'b', 1, 1, true, nativeEvent);
    expect(pointer.mouseDown).toHaveBeenCalledWith(
      2,
      'b',
      1,
      1,
      true,
      nativeEvent,
      { rowIndex: 0, columnId: 'a', colIdx: 0 },
      ctx
    );
    expect(ctx.commands.focusCell).not.toHaveBeenCalled();
    expect(ctx.setLastMouseDown).toHaveBeenCalledTimes(1);
    expect(ctx.setLastMouseDown).toHaveBeenCalledWith({ rowIndex: 2, colIdx: 1 });
  });

  it('mousedown without Shift forwards shiftKey false to the pointer (the module resets its guard)', () => {
    const pointer = spyPointer(false);
    const ctx = createMockContext({ cellRangePointer: pointer });
    const handler = createCellMouseDownHandler(ctx);
    handler(1, 'b', 2, 1, false);
    expect(pointer.mouseDown.mock.calls[0].slice(0, 5)).toEqual([1, 'b', 2, 1, false]);
    expect(order(pointer.mouseDown)).toBeLessThan(order(ctx.commands.focusCell));
    expect(ctx.commands.focusCell).toHaveBeenCalledWith(1, 'b', 2);
  });

  it('non-extend mousedown does not call preventDefault even when nativeEvent is passed', () => {
    const preventDefault = vi.fn();
    const ctx = createMockContext();
    const handler = createCellMouseDownHandler(ctx);
    handler(2, 'b', 1, 1, false, { preventDefault });
    expect(preventDefault).not.toHaveBeenCalled();
  });

  it('shift+mousedown same cell as anchor does not call preventDefault', () => {
    const preventDefault = vi.fn();
    const ctx = createMockContext({
      state: {
        ...createMockContext().state,
        getFocusedCell: () => ({ rowIndex: 0, columnId: 'a', colIdx: 0 }),
      },
    });
    const handler = createCellMouseDownHandler(ctx);
    handler(0, 'a', 0, 1, true, { preventDefault });
    expect(preventDefault).not.toHaveBeenCalled();
  });

  it('shift+mousedown with detail 2 does not call preventDefault', () => {
    const preventDefault = vi.fn();
    const ctx = createMockContext({
      state: {
        ...createMockContext().state,
        getFocusedCell: () => ({ rowIndex: 0, columnId: 'a', colIdx: 0 }),
      },
    });
    const handler = createCellMouseDownHandler(ctx);
    handler(2, 'b', 1, 2, true, { preventDefault });
    expect(preventDefault).not.toHaveBeenCalled();
  });

  it('shift+mousedown with detail 2 does not use shift-extend path (double-click safe)', () => {
    const ctx = createMockContext({
      state: {
        ...createMockContext().state,
        getFocusedCell: () => ({ rowIndex: 0, columnId: 'a', colIdx: 0 }),
      },
    });
    const handler = createCellMouseDownHandler(ctx);
    handler(2, 'b', 1, 2, true);
    expect(ctx.commands.updateRangeSelection).not.toHaveBeenCalled();
    expect(ctx.commands.setCellRangeRectangle).not.toHaveBeenCalled();
    expect(ctx.commands.focusCell).toHaveBeenCalledWith(2, 'b', 1);
  });
});

// The row-selection checkbox column is a cell-range target. The cases that expected NO range
// across the checkbox column were replaced by tests in
// `packages/react-core/src/engine/cellInteractions.test.ts`. The two data-cell assertions
// below are unchanged and still valid.
describe('data-cell range extension (data-cell rows untouched)', () => {
  const ctxWithAnchor = (anchorColumnId: string, overrides: any = {}) => {
    const base = createMockContext();
    return createMockContext({
      state: {
        ...base.state,
        getFocusedCell: () => ({ rowIndex: 0, columnId: anchorColumnId, colIdx: 0 }),
      },
      ...overrides,
    });
  };

  describe('mousedown', () => {
    it('data-cell range extension is untouched', () => {
      const pointer = spyPointer(true);
      const ctx = ctxWithAnchor('a', { cellRangePointer: pointer });
      createCellMouseDownHandler(ctx)(2, 'b', 1, 1, true, { preventDefault: vi.fn() });
      expect(pointer.mouseDown.mock.calls[0].slice(0, 5)).toEqual([2, 'b', 1, 1, true]);
      expect(pointer.mouseDown.mock.calls[0][6]).toEqual({ rowIndex: 0, columnId: 'a', colIdx: 0 });
    });
  });

  describe('click', () => {
    it('data-cell shift-click extension is untouched', () => {
      const pointer = spyPointer(true);
      const ctx = ctxWithAnchor('a', { cellRangePointer: pointer });
      createCellClickHandler(ctx)(5, 'b', 2, true);
      expect(pointer.click).toHaveBeenCalledWith(
        5,
        'b',
        2,
        true,
        { rowIndex: 0, columnId: 'a', colIdx: 0 },
        null,
        ctx
      );
    });
  });
});

describe('createCellClickHandler', () => {
  it('on shift-click a pointer that extends the range keeps the grid off the clear and the focus step', () => {
    const pointer = spyPointer(true);
    const ctx = createMockContext({
      cellRangePointer: pointer,
      state: {
        ...createMockContext().state,
        getFocusedCell: () => ({ rowIndex: 0, columnId: 'a', colIdx: 0 }),
      },
    });
    const handler = createCellClickHandler(ctx);
    handler(2, 'b', 1, true);
    expect(pointer.click).toHaveBeenCalledWith(
      2,
      'b',
      1,
      true,
      { rowIndex: 0, columnId: 'a', colIdx: 0 },
      null,
      ctx
    );
    expect(ctx.commands.focusCell).not.toHaveBeenCalled();
    expect(ctx.commands.clearSelection).not.toHaveBeenCalled();
  });

  it('shift-click skips range when mousedown already applied shift+cell range', () => {
    const ctx = createMockContext({
      state: {
        ...createMockContext().state,
        getFocusedCell: () => ({ rowIndex: 9, columnId: 'wrong', colIdx: 9 }),
      },
    });
    const handler = createCellClickHandler(ctx);
    handler(2, 'b', 1, true);
    expect(ctx.commands.startRangeSelection).not.toHaveBeenCalled();
    expect(ctx.commands.updateRangeSelection).not.toHaveBeenCalled();
    expect(ctx.commands.setCellRangeRectangle).not.toHaveBeenCalled();
  });

  it('when the pointer handles the click (shiftKey may be false), the same-cell shortcut and the clear are skipped', () => {
    const pointer = spyPointer(true);
    const ctx = createMockContext({
      cellRangePointer: pointer,
      state: {
        ...createMockContext().state,
        getFocusedCell: () => ({ rowIndex: 0, columnId: 'a', colIdx: 0 }),
      },
    });
    ctx.setLastMouseDown({ rowIndex: 2, colIdx: 1 });
    (ctx.setLastMouseDown as ReturnType<typeof vi.fn>).mockClear();
    const handler = createCellClickHandler(ctx);
    handler(2, 'b', 1, false);
    expect(pointer.click).toHaveBeenCalledTimes(1);
    expect(ctx.commands.clearSelection).not.toHaveBeenCalled();
    expect(ctx.commands.focusCell).not.toHaveBeenCalled();
    expect(ctx.setLastMouseDown).not.toHaveBeenCalled();
  });

  it('when click same cell as lastMouseDown only focuses and clears lastMouseDown', () => {
    const ctx = createMockContext();
    ctx.setLastMouseDown({ rowIndex: 1, colIdx: 2 });
    const handler = createCellClickHandler(ctx);
    handler(1, 'b', 2, false);
    expect(ctx.commands.focusCell).toHaveBeenCalledWith(1, 'b', 2);
    expect(ctx.setLastMouseDown).toHaveBeenCalledWith(null);
    expect(ctx.commands.clearSelection).not.toHaveBeenCalled();
  });

  it('focus re-entry on the endpoint passes the endpoint as last and the anchor as focused to the pointer; a handled answer does not steal', () => {
    const pointer = spyPointer(true);
    const ctx = createMockContext({
      cellRangePointer: pointer,
      state: {
        ...createMockContext().state,
        getFocusedCell: () => ({ rowIndex: 0, columnId: 'a', colIdx: 0 }),
      },
    });
    ctx.setLastMouseDown({ rowIndex: 2, colIdx: 1 });
    const handler = createCellClickHandler(ctx);
    // Simulate handleCellFocus: FocusEvent path without shiftKey
    handler(2, 'b', 1, undefined);
    expect(pointer.click).toHaveBeenCalledWith(
      2,
      'b',
      1,
      undefined,
      { rowIndex: 0, columnId: 'a', colIdx: 0 },
      { rowIndex: 2, colIdx: 1 },
      ctx
    );
    expect(ctx.commands.focusCell).not.toHaveBeenCalled();
  });

  it('repeated endpoint focus re-entry does not clearSelection (lastMouseDown not cleared on steal path)', () => {
    const pointer = spyPointer(true);
    const ctx = createMockContext({
      cellRangePointer: pointer,
      state: {
        ...createMockContext().state,
        getFocusedCell: () => ({ rowIndex: 0, columnId: 'a', colIdx: 0 }),
      },
    });
    ctx.setLastMouseDown({ rowIndex: 2, colIdx: 1 });
    const handler = createCellClickHandler(ctx);
    handler(2, 'b', 1, undefined);
    handler(2, 'b', 1, undefined);
    expect(pointer.click).toHaveBeenCalledTimes(2);
    expect(pointer.click.mock.calls[1][5]).toEqual({ rowIndex: 2, colIdx: 1 });
    expect(ctx.commands.clearSelection).not.toHaveBeenCalled();
    expect(ctx.commands.focusCell).not.toHaveBeenCalled();
  });

  it('a pointer that does not handle the click lets the grid run its own step after it', () => {
    const pointer = spyPointer(false);
    const ctx = createMockContext({ cellRangePointer: pointer });
    ctx.setLastMouseDown({ rowIndex: 0, colIdx: 0 });
    createCellClickHandler(ctx)(3, 'c', 2, false);
    expect(order(pointer.click)).toBeLessThan(order(ctx.commands.clearSelection));
    expect(ctx.commands.clearSelection).toHaveBeenCalledTimes(1);
    expect(ctx.commands.focusCell).toHaveBeenCalledWith(3, 'c', 2);
  });

  it('the click reads focused and last before the click-away commit and calls the pointer after it', () => {
    const pointer = spyPointer(false);
    const ctx = createMockContext({
      cellRangePointer: pointer,
      state: {
        ...createMockContext().state,
        editingCell: { rowIndex: 0, columnId: 'a', colIdx: 0 },
      },
    });
    ctx.commands.commitEdit.mockReturnValue(true);
    ctx.setLastMouseDown({ rowIndex: 5, colIdx: 1 });
    createCellClickHandler(ctx)(2, 'b', 1, false);
    expect(order(ctx.commands.commitEdit)).toBeLessThan(order(pointer.click));
    expect(pointer.click.mock.calls[0][5]).toEqual({ rowIndex: 5, colIdx: 1 });
  });

  it('when click different cell commits edit if other cell was editing, then clearSelection and focus', () => {
    const ctx = createMockContext({
      state: {
        ...createMockContext().state,
        editingCell: { rowIndex: 0, columnId: 'a', colIdx: 0 },
      },
    });
    ctx.commands.commitEdit.mockReturnValue(true);
    ctx.setLastMouseDown({ rowIndex: 5, colIdx: 1 });
    const handler = createCellClickHandler(ctx);
    handler(2, 'b', 1, false);
    expect(ctx.commands.commitEdit).toHaveBeenCalledWith(0, 'a', undefined);
    expect(ctx.commands.clearSelection).toHaveBeenCalledTimes(1);
    expect(ctx.commands.focusCell).toHaveBeenCalledWith(2, 'b', 1);
  });

  it('when click different cell and commit fails, cancels edit and completes focus/selection flow', () => {
    const onCommitFailed = vi.fn();
    const ctx = createMockContext({
      state: {
        ...createMockContext().state,
        editingCell: { rowIndex: 0, columnId: 'a', colIdx: 0 },
      },
      onCommitFailed,
    });
    ctx.commands.commitEdit.mockReturnValue(false);
    ctx.setLastMouseDown({ rowIndex: 5, colIdx: 1 });
    const handler = createCellClickHandler(ctx);
    handler(2, 'b', 1, false);
    expect(ctx.commands.commitEdit).toHaveBeenCalledWith(0, 'a', undefined);
    expect(ctx.commands.cancelEdit).toHaveBeenCalledTimes(1);
    expect(onCommitFailed).not.toHaveBeenCalled();
    expect(ctx.commands.clearSelection).toHaveBeenCalledTimes(1);
    expect(ctx.commands.focusCell).toHaveBeenCalledWith(2, 'b', 1);
  });

  it('when click different cell without editing clears selection and focuses', () => {
    const ctx = createMockContext();
    ctx.setLastMouseDown({ rowIndex: 0, colIdx: 0 });
    const handler = createCellClickHandler(ctx);
    handler(3, 'c', 2, false);
    expect(ctx.commands.commitEdit).not.toHaveBeenCalled();
    expect(ctx.commands.clearSelection).toHaveBeenCalledTimes(1);
    expect(ctx.commands.focusCell).toHaveBeenCalledWith(3, 'c', 2);
  });

  it('when click same cell as lastMouseDown but another cell was editing, commits editing cell then focuses clicked cell', () => {
    const ctx = createMockContext({
      state: {
        ...createMockContext().state,
        editingCell: { rowIndex: 0, columnId: 'a', colIdx: 0 },
      },
    });
    ctx.commands.commitEdit.mockReturnValue(true);
    ctx.setLastMouseDown({ rowIndex: 2, colIdx: 1 });
    const handler = createCellClickHandler(ctx);
    handler(2, 'b', 1, false);
    expect(ctx.commands.commitEdit).toHaveBeenCalledWith(0, 'a', undefined);
    expect(ctx.commands.focusCell).toHaveBeenCalledWith(2, 'b', 1);
    expect(ctx.setLastMouseDown).toHaveBeenCalledWith(null);
    expect(ctx.commands.clearSelection).not.toHaveBeenCalled();
  });

  // Row selection is checkbox-only in the new API; clicking cells never selects rows.
});

describe('createStartEditHandler', () => {
  it('calls startEdit with current cell value', () => {
    const ctx = createMockContext();
    const handler = createStartEditHandler(ctx);
    handler(1, 'x');
    expect(ctx.getCellValue).toHaveBeenCalledWith(1, 'x');
    expect(ctx.commands.startEdit).toHaveBeenCalledWith(1, 'x', 'val-1-x');
  });
});
