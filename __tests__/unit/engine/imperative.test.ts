/**
 * Imperative adapter: reveal/focus sequencing and ref API delegation.
 */
import { describe, it, expect, vi } from 'vitest';
// Internal helpers — deep-imported for tests.
import {
  createRevealAndFocusAfterNavigate,
  createAfterCommitNavigateEffect,
  createGridImperativeRefApi,
} from '@gridforge/react-core/engine/imperative';

describe('createRevealAndFocusAfterNavigate', () => {
  it('always calls scrollToCell then focusRenderedCell (so render layer can do horizontal reveal when not column-virtualized)', () => {
    const scrollToCell = vi.fn();
    const focusRenderedCell = vi.fn();
    const afterNavigate = createRevealAndFocusAfterNavigate(
      { scrollToCell, focusRenderedCell },
      false
    );
    afterNavigate(2, 'col');
    // align:'auto' for both virt and non-virt — scroll only if cell is outside the visible area
    expect(scrollToCell).toHaveBeenCalledWith(2, 'col', { align: 'auto' });
    expect(scrollToCell).toHaveBeenCalledTimes(1);
    // focusRenderedCell is scheduled in rAF
  });

  it('when virtualized calls scrollToCell and schedules focusRenderedCell via rAF', () => {
    const scrollToCell = vi.fn();
    const focusRenderedCell = vi.fn();
    const afterNavigate = createRevealAndFocusAfterNavigate(
      { scrollToCell, focusRenderedCell },
      true
    );
    afterNavigate(1, 'id');
    expect(scrollToCell).toHaveBeenCalledWith(1, 'id', { align: 'auto' });
    expect(scrollToCell).toHaveBeenCalledTimes(1);
    // focusRenderedCell is scheduled in rAF; sync assertion only for scroll
  });
});

describe('createAfterCommitNavigateEffect', () => {
  const getCanEditCell = vi.fn(() => true);

  it('when virtualized calls clearSelection, focusCell and scrollToCell; startEdit is in rAF when cell is editable', () => {
    const commands = {
      clearSelection: vi.fn(),
      focusCell: vi.fn(),
      startEdit: vi.fn(),
    };
    const getCellValue = vi.fn((r: number, c: string) => `val-${r}-${c}`);
    const scrollToCell = vi.fn();
    const focusRenderedCell = vi.fn();
    getCanEditCell.mockReturnValue(true);
    const effect = createAfterCommitNavigateEffect(
      commands as any,
      getCellValue,
      { scrollToCell, focusRenderedCell },
      true,
      getCanEditCell
    );
    effect(3, 'x', 1);
    expect(commands.clearSelection).toHaveBeenCalledTimes(1);
    expect(commands.focusCell).toHaveBeenCalledWith(3, 'x', 1);
    expect(scrollToCell).toHaveBeenCalledWith(3, 'x', { align: 'auto' });
    // startEdit and focus are scheduled in rAF (getCanEditCell is called inside rAF)
  });

  it('when not virtualized calls clearSelection, focusCell and scrollToCell; startEdit is synchronous and focusRenderedCell is scheduled on a microtask when cell is editable', async () => {
    const commands = {
      clearSelection: vi.fn(),
      focusCell: vi.fn(),
      startEdit: vi.fn(),
    };
    const getCellValue = vi.fn(() => 'v');
    const scrollToCell = vi.fn();
    const focusRenderedCell = vi.fn();
    getCanEditCell.mockReturnValue(true);
    const effect = createAfterCommitNavigateEffect(
      commands as any,
      getCellValue,
      { scrollToCell, focusRenderedCell },
      false,
      getCanEditCell
    );
    effect(0, 'a', 0);
    expect(commands.clearSelection).toHaveBeenCalledTimes(1);
    expect(commands.focusCell).toHaveBeenCalledWith(0, 'a', 0);
    // align:'auto' for both virt and non-virt — scroll only if cell is outside the visible area
    expect(scrollToCell).toHaveBeenCalledWith(0, 'a', { align: 'auto' });
    expect(commands.startEdit).toHaveBeenCalledWith(0, 'a', 'v');
    expect(focusRenderedCell).not.toHaveBeenCalled();
    await Promise.resolve();
    expect(focusRenderedCell).toHaveBeenCalledWith(0, 'a');
  });

  it('does not call startEdit when getCanEditCell returns false', () => {
    const commands = {
      clearSelection: vi.fn(),
      focusCell: vi.fn(),
      startEdit: vi.fn(),
    };
    const getCellValue = vi.fn(() => 'v');
    const scrollToCell = vi.fn();
    const focusRenderedCell = vi.fn();
    const getCanEditCellFalse = vi.fn(() => false);
    const effect = createAfterCommitNavigateEffect(
      commands as any,
      getCellValue,
      { scrollToCell, focusRenderedCell },
      false,
      getCanEditCellFalse
    );
    effect(0, 'a', 0);
    expect(commands.clearSelection).toHaveBeenCalledTimes(1);
    expect(commands.focusCell).toHaveBeenCalledWith(0, 'a', 0);
    expect(getCanEditCellFalse).toHaveBeenCalledWith(0, 'a');
    expect(commands.startEdit).not.toHaveBeenCalled();
  });
});

describe('createGridImperativeRefApi', () => {
  it('focus calls commands.focusCell and callbacks.focusRenderedCell', () => {
    const commands = { focusCell: vi.fn() };
    const callbacks = {
      scrollToCell: vi.fn(),
      scrollToRow: vi.fn(),
      scrollToColumn: vi.fn(),
      focusRenderedCell: vi.fn(),
    };
    const state = { getSelectedCells: () => [], rangeSelection: null } as any;
    const api = createGridImperativeRefApi(
      state,
      commands as any,
      callbacks,
      vi.fn()
    );
    api.focus(1, 'col');
    expect(commands.focusCell).toHaveBeenCalledWith(1, 'col', undefined);
    expect(callbacks.focusRenderedCell).toHaveBeenCalledWith(1, 'col');
  });

  it('scrollToCell delegates to callbacks.scrollToCell', () => {
    const callbacks = {
      scrollToCell: vi.fn(),
      scrollToRow: vi.fn(),
      scrollToColumn: vi.fn(),
      focusRenderedCell: vi.fn(),
    };
    const state = { getSelectedCells: () => [], rangeSelection: null } as any;
    const api = createGridImperativeRefApi(
      state,
      {} as any,
      callbacks,
      vi.fn()
    );
    api.scrollToCell(2, 'x', { align: 'center' });
    expect(callbacks.scrollToCell).toHaveBeenCalledWith(2, 'x', { align: 'center' });
  });

  it('getSelectedCells normalizes columnId via getColumnIdByIndex when provided', () => {
    const state = {
      getSelectedCells: () => [
        { rowIndex: 0, columnId: 'ignored', colIdx: 1 },
        { rowIndex: 1, columnId: 'fallback', colIdx: undefined },
      ],
      rangeSelection: null,
    } as any;
    const callbacks = {
      scrollToCell: vi.fn(),
      scrollToRow: vi.fn(),
      scrollToColumn: vi.fn(),
      focusRenderedCell: vi.fn(),
      getColumnIdByIndex: (i: number) => (i === 1 ? 'resolved' : ''),
    };
    const api = createGridImperativeRefApi(state, {} as any, callbacks, vi.fn());
    const cells = api.getSelectedCells();
    expect(cells[0].columnId).toBe('resolved');
    expect(cells[1].columnId).toBe('fallback');
  });

  it('cancelEdit and clearSelection delegate to commands', () => {
    const commands = { cancelEdit: vi.fn(), clearSelection: vi.fn() };
    const state = { getSelectedCells: () => [], rangeSelection: null } as any;
    const api = createGridImperativeRefApi(
      state,
      commands as any,
      { scrollToCell: vi.fn(), scrollToRow: vi.fn(), scrollToColumn: vi.fn(), focusRenderedCell: vi.fn() },
      vi.fn()
    );
    api.cancelEdit();
    api.clearSelection();
    expect(commands.cancelEdit).toHaveBeenCalledTimes(1);
    expect(commands.clearSelection).toHaveBeenCalledTimes(1);
  });
});
