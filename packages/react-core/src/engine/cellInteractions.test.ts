/**
 * The row-selection checkbox column participates in cell-range
 * selection. Unit tests for the engine handlers; the checkbox
 * column is a normal range target at both ends of a gesture.
 *
 * Location: alongside the source file.
 * The range logic is `@gridforge/react-pro`'s; this file keeps the
 * grid-side wiring for the checkbox column.
 * The superseded assertions that expected no range across the checkbox column
 * were removed from `__tests__/unit/engine/cellInteractions.test.ts` in place.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  createCellMouseDownHandler,
  createCellClickHandler,
  type GridCellInteractionContext,
} from './cellInteractions';

const CHECKBOX = '__gf_row_select__';

function createMockContext(
  anchorColumnId: string,
  overrides: Partial<GridCellInteractionContext> = {}
): GridCellInteractionContext {
  let lastMouseDown: { rowIndex: number; colIdx: number } | null = null;
  const state = {
    editingCell: null as { rowIndex: number; columnId: string; colIdx?: number } | null,
    isEditing: false,
    validationError: null as string | null,
    rangeSelection: null,
    selectedRowKeys: new Set<number>(),
    isSelecting: false,
    getFocusedCell: vi.fn(() => ({ rowIndex: 0, columnId: anchorColumnId, colIdx: 0 })),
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
  } as unknown as GridCellInteractionContext;
}

// Tests 1 to 6 moved to `@gridforge/react-pro`'s tests:
// the range gestures are `@gridforge/react-pro`'s. The grid side kept
// here: a gesture on the checkbox column reaches the module's pointer like any data cell, with
// the checkbox column's own index and the focused anchor.
describe('row-selection checkbox column is a cell-range target', () => {
  it('mousedown and Shift+click on a checkbox cell reach the cell range pointer like a data cell', () => {
    const pointer = {
      mouseDown: vi.fn(() => true),
      click: vi.fn(() => true),
      focusAfterClick: vi.fn(() => false),
      cancelPendingStart: vi.fn(),
      resetShiftGesture: vi.fn(),
    };
    const ctx = createMockContext('a', { cellRangePointer: pointer });
    const nativeEvent = { preventDefault: vi.fn() };
    createCellMouseDownHandler(ctx)(5, CHECKBOX, 0, 1, true, nativeEvent);
    expect(pointer.mouseDown).toHaveBeenCalledWith(
      5,
      CHECKBOX,
      0,
      1,
      true,
      nativeEvent,
      { rowIndex: 0, columnId: 'a', colIdx: 0 },
      ctx
    );
    expect(ctx.commands.focusCell).not.toHaveBeenCalled();
    expect(ctx.setLastMouseDown).toHaveBeenCalledWith({ rowIndex: 5, colIdx: 0 });

    const fromCheckbox = createMockContext(CHECKBOX, { cellRangePointer: pointer });
    createCellClickHandler(fromCheckbox)(5, 'b', 2, true);
    expect(pointer.click).toHaveBeenCalledWith(
      5,
      'b',
      2,
      true,
      { rowIndex: 0, columnId: CHECKBOX, colIdx: 0 },
      null,
      fromCheckbox
    );
    expect(fromCheckbox.commands.clearSelection).not.toHaveBeenCalled();
  });
});
