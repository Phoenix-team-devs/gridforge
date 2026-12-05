/**
 * Keyboard orchestration: createGridKeyDownHandler routes keys to engine commands and callbacks.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
// Internal helper — deep-imported for tests.
import { createGridKeyDownHandler } from '@gridforge/react-core/engine/keyboard';
import type { GridKeyboardContext } from '@gridforge/react-core';

function createMockContext(overrides: Partial<GridKeyboardContext> = {}): GridKeyboardContext {
  const state = {
    editingCell: null,
    isEditing: false,
    validationError: null,
    rangeSelection: null,
    // RAW-keyed; the keyboard handler never reads it directly (it queries `isRowSelected`).
    selectedRowKeys: new Set<number>(),
    isSelecting: false,
    isRowDragSelecting: false,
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
    startRowDragSelection: vi.fn(),
    updateRowDragSelection: vi.fn(),
    endRowDragSelection: vi.fn(),
    clearRowSelection: vi.fn(),
    startRangeSelection: vi.fn(),
    updateRangeSelection: vi.fn(),
    setCellRangeRectangle: vi.fn(),
    endRangeSelection: vi.fn(),
    addChangedCell: vi.fn(),
    clearChangedCells: vi.fn(),
    removeChangedCell: vi.fn(),
    navigate: vi.fn((_r: number, _c: number, _dir: string, onNavigate: (row: number, colId: string) => void) => {
      onNavigate(1, 'a');
    }),
    navigateByEnter: vi.fn((_r: number, _c: number, _opts: { shift?: boolean }, onNavigate: (row: number, colId: string) => void) => {
      onNavigate(1, 'a');
    }),
    navigateByTab: vi.fn((_r: number, _c: number, _opts: { shift?: boolean }, onNavigate: (row: number, colId: string) => void) => {
      onNavigate(1, 'a');
    }),
    isCellInRange: () => false,
    isRowSelected: () => false,
  };
  return {
    state,
    commands,
    getColumnIndex: (columnId: string) => (columnId === 'a' ? 0 : -1),
    getColumnIdByIndex: (colIdx: number) => (colIdx === 0 ? 'a' : 'b'),
    rowCount: 10,
    isCellEditable: () => true,
    getCellValue: () => 'value',
    onCellChange: vi.fn(),
    getRowRef: () => undefined,
    afterNavigate: vi.fn(),
    selection: { cell: 'multi', row: 'none' },
    ...overrides,
  };
}

describe('createGridKeyDownHandler', () => {
  it('does nothing when state.isEditing is true (except Escape)', () => {
    const ctx = createMockContext({
      state: { ...createMockContext().state, isEditing: true },
    });
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true });
    handler(e);
    expect(e.defaultPrevented).toBe(false);
    expect(ctx.commands.startEdit).not.toHaveBeenCalled();
  });

  // PR #93: an Enter whose target is an editor input the commit just unmounted (detached, still under
  // its old `.gf-cell`) must not re-open the editor on the cell it closed.
  it('ignores Enter from a detached input that is still under a .gf-cell', () => {
    const ctx = createMockContext({ editingActivation: ['enter'] } as Partial<GridKeyboardContext>);
    const handler = createGridKeyDownHandler(ctx);
    const cell = document.createElement('div');
    cell.className = 'gf-cell';
    const input = document.createElement('input');
    cell.appendChild(input);
    const e = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true });
    Object.defineProperty(e, 'target', { value: input });
    handler(e);
    expect(ctx.commands.startEdit).not.toHaveBeenCalled();
  });

  // In Chrome the built-in editor ends the edit and unmounts its input inside its own
  // Escape handler, before the engine's listener runs. The engine then sees `isEditing` false
  // and a detached target, and must still put DOM focus back on the cell.
  describe('Escape from an editor that already closed itself', () => {
    function dispatchFromSelfClosingEditor(
      ctx: GridKeyboardContext,
      inCell: boolean,
      { key = 'Escape', removes = true, tag = 'input' }: { key?: string; removes?: boolean; tag?: string } = {}
    ) {
      const handler = createGridKeyDownHandler(ctx);
      const host = document.createElement('div');
      if (inCell) host.className = 'gf-cell';
      const input = document.createElement(tag);
      if (tag === 'div') {
        input.contentEditable = 'true';
        // jsdom does not compute isContentEditable from the attribute.
        Object.defineProperty(input, 'isContentEditable', { value: true });
      }
      host.appendChild(input);
      document.body.appendChild(host);
      if (removes) input.addEventListener('keydown', () => input.remove());
      document.addEventListener('keydown', handler);
      input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      document.removeEventListener('keydown', handler);
      host.remove();
    }

    it('restores focus to the focused cell', () => {
      const afterCancelEdit = vi.fn();
      dispatchFromSelfClosingEditor(createMockContext({ afterCancelEdit }), true);
      expect(afterCancelEdit).toHaveBeenCalledWith(0, 'a');
    });

    it('does nothing when cancelOnEscape is false (the editor saved instead)', () => {
      const afterCancelEdit = vi.fn();
      dispatchFromSelfClosingEditor(createMockContext({ afterCancelEdit, cancelOnEscape: false }), true);
      expect(afterCancelEdit).not.toHaveBeenCalled();
    });

    it('does nothing for another key (Enter) from a closed editor', () => {
      const afterCancelEdit = vi.fn();
      dispatchFromSelfClosingEditor(createMockContext({ afterCancelEdit }), true, { key: 'Enter' });
      expect(afterCancelEdit).not.toHaveBeenCalled();
    });

    it('does nothing while the input is still in the document', () => {
      const afterCancelEdit = vi.fn();
      dispatchFromSelfClosingEditor(createMockContext({ afterCancelEdit }), true, { removes: false });
      expect(afterCancelEdit).not.toHaveBeenCalled();
    });

    it('leaves a live edit to the cancel branch (cancelEdit runs)', () => {
      const afterCancelEdit = vi.fn();
      const ctx = createMockContext({
        afterCancelEdit,
        state: {
          ...createMockContext().state,
          isEditing: true,
          editingCell: { rowIndex: 2, columnId: 'a' },
        } as GridKeyboardContext['state'],
      });
      dispatchFromSelfClosingEditor(ctx, true);
      expect(ctx.commands.cancelEdit).toHaveBeenCalledTimes(1);
      expect(afterCancelEdit).toHaveBeenCalledWith(2, 'a');
    });

    it.each(['textarea', 'select', 'div'])(
      'restores focus for a self-closing %s editor (div = contenteditable)',
      (tag) => {
        const afterCancelEdit = vi.fn();
        dispatchFromSelfClosingEditor(createMockContext({ afterCancelEdit }), true, { tag });
        expect(afterCancelEdit).toHaveBeenCalledWith(0, 'a');
      }
    );

    it('does nothing for a button in a cell that removes itself (no edit was cancelled)', () => {
      const afterCancelEdit = vi.fn();
      dispatchFromSelfClosingEditor(createMockContext({ afterCancelEdit }), true, { tag: 'button' });
      expect(afterCancelEdit).not.toHaveBeenCalled();
    });

    it('does nothing for an input that was not inside a cell', () => {
      const afterCancelEdit = vi.fn();
      dispatchFromSelfClosingEditor(createMockContext({ afterCancelEdit }), false);
      expect(afterCancelEdit).not.toHaveBeenCalled();
    });
  });

  it('calls cancelEdit on Escape when editing', () => {
    const ctx = createMockContext({
      state: { ...createMockContext().state, isEditing: true },
    });
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true });
    handler(e);
    expect(ctx.commands.cancelEdit).toHaveBeenCalledTimes(1);
  });

  it('does not cancel edit on Escape when cancelOnEscape is false (editor owns commit attempt)', () => {
    const ctx = createMockContext({
      state: { ...createMockContext().state, isEditing: true },
      cancelOnEscape: false,
    });
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true });
    handler(e);
    expect(ctx.commands.cancelEdit).not.toHaveBeenCalled();
  });

  it('calls onCopy when Ctrl+C', () => {
    const onCopy = vi.fn();
    const ctx = createMockContext({ onCopy });
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: 'c', ctrlKey: true, bubbles: true });
    handler(e);
    expect(onCopy).toHaveBeenCalledTimes(1);
  });

  it('calls onPaste when Ctrl+V', () => {
    const onPaste = vi.fn();
    const ctx = createMockContext({ onPaste });
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: 'v', ctrlKey: true, bubbles: true });
    handler(e);
    expect(onPaste).toHaveBeenCalledTimes(1);
  });

  it('does nothing when no focused cell and key is not Copy/Paste', () => {
    const ctx = createMockContext({
      state: { ...createMockContext().state, getFocusedCell: () => null },
    });
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true });
    handler(e);
    expect(ctx.commands.startEdit).not.toHaveBeenCalled();
  });

  it('does not start edit on Enter when activation is undefined', () => {
    const ctx = createMockContext();
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true });
    handler(e);
    expect(ctx.commands.startEdit).not.toHaveBeenCalled();
  });

  it('calls startEdit on Enter when cell is editable and activation includes enter', () => {
    const ctx = createMockContext({ editingActivation: ['enter'] });
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true });
    handler(e);
    expect(ctx.commands.startEdit).toHaveBeenCalledWith(0, 'a', 'value');
  });

  it('does not start edit on Enter when activation excludes enter', () => {
    const ctx = createMockContext({ editingActivation: ['double-click', 'typing'] });
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true });
    handler(e);
    expect(ctx.commands.startEdit).not.toHaveBeenCalled();
    expect(ctx.commands.navigateByEnter).not.toHaveBeenCalled();
  });

  it('calls navigateByEnter on Enter when cell is not editable (forward)', () => {
    const ctx = createMockContext({ editingActivation: ['enter'], isCellEditable: () => false });
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true });
    handler(e);
    expect(ctx.commands.navigateByEnter).toHaveBeenCalledWith(0, 0, { shift: false }, expect.any(Function));
    expect(ctx.commands.navigate).not.toHaveBeenCalled();
  });

  it('calls navigateByEnter with shift on Shift+Enter when cell is not editable (reverse)', () => {
    const ctx = createMockContext({ editingActivation: ['enter'], isCellEditable: () => false });
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true });
    handler(e);
    expect(ctx.commands.navigateByEnter).toHaveBeenCalledWith(0, 0, { shift: true }, expect.any(Function));
    expect(ctx.commands.navigate).not.toHaveBeenCalled();
  });

  it('Enter on non-editable cell invokes callback and clearSelection then afterNavigate', () => {
    const afterNavigate = vi.fn();
    const ctx = createMockContext({ editingActivation: ['enter'], isCellEditable: () => false, afterNavigate });
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true });
    handler(e);
    const onNavigate = (ctx.commands.navigateByEnter as ReturnType<typeof vi.fn>).mock.calls[0][3];
    onNavigate(1, 'a');
    expect(ctx.commands.clearSelection).toHaveBeenCalled();
    expect(ctx.commands.focusCell).toHaveBeenCalledWith(1, 'a', 0);
    expect(afterNavigate).toHaveBeenCalledWith(1, 'a');
  });

  it('calls navigate on ArrowDown and invokes afterNavigate', () => {
    const afterNavigate = vi.fn();
    const ctx = createMockContext({ afterNavigate });
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true });
    handler(e);
    expect(ctx.commands.navigate).toHaveBeenCalledWith(0, 0, 'down', expect.any(Function));
    const onNavigate = (ctx.commands.navigate as ReturnType<typeof vi.fn>).mock.calls[0][3];
    onNavigate(1, 'a');
    expect(afterNavigate).toHaveBeenCalledWith(1, 'a');
  });

  it('does not start edit on digit key when activation is undefined', () => {
    const ctx = createMockContext();
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: '5', bubbles: true });
    handler(e);
    expect(ctx.commands.startEdit).not.toHaveBeenCalled();
  });

  it('calls startEdit and updateEditValue on digit key when editable and activation includes typing', () => {
    // The typing branch passes `{ fromTyping: true }` so the commit-path
    // no-op suppression skips for 1-char typed values.
    const ctx = createMockContext({ editingActivation: ['typing'] });
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: '5', bubbles: true });
    handler(e);
    expect(ctx.commands.startEdit).toHaveBeenCalledWith(0, 'a', '5', { fromTyping: true });
    expect(ctx.commands.updateEditValue).toHaveBeenCalledWith('5');
  });

  it('does not start edit on digit key when activation excludes typing', () => {
    const ctx = createMockContext({ editingActivation: ['double-click', 'enter'] });
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: '5', bubbles: true });
    handler(e);
    expect(ctx.commands.startEdit).not.toHaveBeenCalled();
    expect(ctx.commands.updateEditValue).not.toHaveBeenCalled();
  });

  it('calls startEdit and updateEditValue on letter key when typing activation is enabled', () => {
    // The typing branch passes `{ fromTyping: true }`.
    const ctx = createMockContext({ editingActivation: ['double-click', 'enter', 'typing'] });
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: 'a', bubbles: true });
    handler(e);
    expect(ctx.commands.startEdit).toHaveBeenCalledWith(0, 'a', 'a', { fromTyping: true });
    expect(ctx.commands.updateEditValue).toHaveBeenCalledWith('a');
  });

  it('does not start edit on letter key when activation excludes typing', () => {
    const ctx = createMockContext({ editingActivation: ['double-click', 'enter'] });
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: 'a', bubbles: true });
    handler(e);
    expect(ctx.commands.startEdit).not.toHaveBeenCalled();
    expect(ctx.commands.updateEditValue).not.toHaveBeenCalled();
  });

  it('treats space as a typing key when typing activation is enabled', () => {
    // The typing branch passes `{ fromTyping: true }`.
    const ctx = createMockContext({ editingActivation: ['typing'] });
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: ' ', bubbles: true });
    handler(e);
    expect(ctx.commands.startEdit).toHaveBeenCalledWith(0, 'a', ' ', { fromTyping: true });
    expect(ctx.commands.updateEditValue).toHaveBeenCalledWith(' ');
  });

  it('does not start edit on Ctrl+C when typing activation is enabled (copy shortcut only)', () => {
    const onCopy = vi.fn();
    const ctx = createMockContext({ onCopy, editingActivation: ['double-click', 'enter', 'typing'] });
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: 'c', ctrlKey: true, bubbles: true });
    handler(e);
    expect(onCopy).toHaveBeenCalledTimes(1);
    expect(ctx.commands.startEdit).not.toHaveBeenCalled();
    expect(ctx.commands.updateEditValue).not.toHaveBeenCalled();
  });

  it('does not treat ArrowDown as typing even when typing activation is enabled', () => {
    const ctx = createMockContext({ editingActivation: ['double-click', 'enter', 'typing'] });
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true });
    handler(e);
    expect(ctx.commands.navigate).toHaveBeenCalledWith(0, 0, 'down', expect.any(Function));
    expect(ctx.commands.startEdit).not.toHaveBeenCalled();
    expect(ctx.commands.updateEditValue).not.toHaveBeenCalled();
  });

  it('calls navigateByTab on Tab (forward)', () => {
    const ctx = createMockContext();
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true });
    handler(e);
    expect(ctx.commands.navigateByTab).toHaveBeenCalledWith(0, 0, { shift: false }, expect.any(Function));
    expect(ctx.commands.navigate).not.toHaveBeenCalled();
  });

  it('calls navigateByTab on Shift+Tab with shift: true (reverse)', () => {
    const ctx = createMockContext();
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true });
    handler(e);
    expect(ctx.commands.navigateByTab).toHaveBeenCalledWith(0, 0, { shift: true }, expect.any(Function));
    expect(ctx.commands.navigate).not.toHaveBeenCalled();
  });

  it('Tab invokes callback: clearSelection, focusCell, afterNavigate', () => {
    const afterNavigate = vi.fn();
    const ctx = createMockContext({ afterNavigate });
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true });
    handler(e);
    const onNavigate = (ctx.commands.navigateByTab as ReturnType<typeof vi.fn>).mock.calls[0][3];
    onNavigate(1, 'a');
    expect(ctx.commands.clearSelection).toHaveBeenCalled();
    expect(ctx.commands.focusCell).toHaveBeenCalledWith(1, 'a', 0);
    expect(afterNavigate).toHaveBeenCalledWith(1, 'a');
  });

  it('Tab calls preventDefault (navigateByTab is used for grid-owned behavior)', () => {
    const ctx = createMockContext();
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true });
    const preventDefault = vi.spyOn(e, 'preventDefault');
    handler(e);
    expect(preventDefault).toHaveBeenCalled();
  });

  // Backspace and Delete are gated by `'typing'` in editing.activation. With typing
  // active: clearBehavior decides clear-vs-keep value. Without typing: full no-op.

  it('Backspace + typing in activation + clearBehavior.backspace=clear (default): enter edit + clear value with fromClear flag', () => {
    const onCellChange = vi.fn();
    const ctx = createMockContext({
      onCellChange,
      isCellEditable: () => true,
      editingActivation: ['typing'],
    });
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true });
    handler(e);
    // fromClear: true marks the session so the commit-path no-op suppression skips
    // (so the cleared value persists on commit instead of reverting to the original).
    expect(ctx.commands.startEdit).toHaveBeenCalledWith(0, 'a', '', { fromClear: true });
    expect(ctx.commands.updateEditValue).toHaveBeenCalledWith('');
    expect(onCellChange).not.toHaveBeenCalled();
    expect(ctx.commands.addChangedCell).not.toHaveBeenCalled();
  });

  it('Backspace + typing in activation + clearBehavior.backspace=none: enter edit + keep current value', () => {
    const onCellChange = vi.fn();
    const ctx = createMockContext({
      onCellChange,
      isCellEditable: () => true,
      editingActivation: ['typing'],
      editingClearBehavior: { backspace: 'none' },
      getCellValue: () => 'existing-value',
    });
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true });
    handler(e);
    expect(ctx.commands.startEdit).toHaveBeenCalledWith(0, 'a', 'existing-value');
    expect(ctx.commands.updateEditValue).not.toHaveBeenCalled();
    expect(onCellChange).not.toHaveBeenCalled();
    expect(ctx.commands.addChangedCell).not.toHaveBeenCalled();
  });

  it('Backspace + typing NOT in activation: full no-op regardless of clearBehavior', () => {
    const onCellChange = vi.fn();
    const ctx = createMockContext({
      onCellChange,
      isCellEditable: () => true,
      editingActivation: ['enter'],
    });
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true });
    handler(e);
    expect(ctx.commands.startEdit).not.toHaveBeenCalled();
    expect(ctx.commands.updateEditValue).not.toHaveBeenCalled();
    expect(onCellChange).not.toHaveBeenCalled();
    expect(ctx.commands.addChangedCell).not.toHaveBeenCalled();
  });

  it('Backspace with no activation configured: full no-op', () => {
    const onCellChange = vi.fn();
    const ctx = createMockContext({
      onCellChange,
      isCellEditable: () => true,
    });
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true });
    handler(e);
    expect(ctx.commands.startEdit).not.toHaveBeenCalled();
    expect(ctx.commands.updateEditValue).not.toHaveBeenCalled();
    expect(onCellChange).not.toHaveBeenCalled();
  });

  it('Backspace + typing active + non-editable cell: no-op', () => {
    const ctx = createMockContext({
      isCellEditable: () => false,
      editingActivation: ['typing'],
    });
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true });
    handler(e);
    expect(ctx.commands.startEdit).not.toHaveBeenCalled();
  });

  it('Delete + typing in activation + clearBehavior.delete=clear (default): enter edit + clear value with fromClear flag', () => {
    const onCellChange = vi.fn();
    const ctx = createMockContext({
      onCellChange,
      isCellEditable: () => true,
      editingActivation: ['typing'],
    });
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: 'Delete', bubbles: true });
    handler(e);
    expect(ctx.commands.startEdit).toHaveBeenCalledWith(0, 'a', '', { fromClear: true });
    expect(ctx.commands.updateEditValue).toHaveBeenCalledWith('');
    expect(onCellChange).not.toHaveBeenCalled();
    expect(ctx.commands.addChangedCell).not.toHaveBeenCalled();
  });

  it('Delete + typing in activation + clearBehavior.delete=none: enter edit + keep current value', () => {
    const onCellChange = vi.fn();
    const ctx = createMockContext({
      onCellChange,
      isCellEditable: () => true,
      editingActivation: ['typing'],
      editingClearBehavior: { delete: 'none' },
      getCellValue: () => 'existing-value',
    });
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: 'Delete', bubbles: true });
    handler(e);
    expect(ctx.commands.startEdit).toHaveBeenCalledWith(0, 'a', 'existing-value');
    expect(ctx.commands.updateEditValue).not.toHaveBeenCalled();
    expect(onCellChange).not.toHaveBeenCalled();
  });

  it('Delete + typing NOT in activation: full no-op', () => {
    const onCellChange = vi.fn();
    const ctx = createMockContext({
      onCellChange,
      isCellEditable: () => true,
      editingActivation: ['enter'],
    });
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: 'Delete', bubbles: true });
    handler(e);
    expect(ctx.commands.startEdit).not.toHaveBeenCalled();
    expect(ctx.commands.updateEditValue).not.toHaveBeenCalled();
    expect(onCellChange).not.toHaveBeenCalled();
    expect(ctx.commands.addChangedCell).not.toHaveBeenCalled();
  });

  it('Delete with no activation configured: full no-op', () => {
    const onCellChange = vi.fn();
    const ctx = createMockContext({
      onCellChange,
      isCellEditable: () => true,
    });
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: 'Delete', bubbles: true });
    handler(e);
    expect(ctx.commands.startEdit).not.toHaveBeenCalled();
    expect(onCellChange).not.toHaveBeenCalled();
  });

  it('calls navigate on ArrowUp with up', () => {
    const ctx = createMockContext();
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true });
    handler(e);
    expect(ctx.commands.navigate).toHaveBeenCalledWith(0, 0, 'up', expect.any(Function));
  });

  it('calls navigate on ArrowLeft with left', () => {
    const ctx = createMockContext();
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true });
    handler(e);
    expect(ctx.commands.navigate).toHaveBeenCalledWith(0, 0, 'left', expect.any(Function));
  });

  it('calls navigate on ArrowRight with right', () => {
    const ctx = createMockContext();
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true });
    handler(e);
    expect(ctx.commands.navigate).toHaveBeenCalledWith(0, 0, 'right', expect.any(Function));
  });

  // The Shift-extend logic is `@gridforge/react-pro`'s
  // (`extendCellRangeByKey`, tested in `@gridforge/react-pro`'s own tests).
  // Here the grid side: under `multi` the handler hands the key to `onExtendCellRange` and does not
  // navigate itself; without it, Shift+key is the plain key.
  it('Shift+ArrowDown under multi calls onExtendCellRange with the focused cell and the direction, not navigate', () => {
    const onExtendCellRange = vi.fn();
    const ctx = createMockContext({ onExtendCellRange });
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: 'ArrowDown', shiftKey: true, bubbles: true, cancelable: true });
    handler(e);
    expect(onExtendCellRange).toHaveBeenCalledTimes(1);
    expect(onExtendCellRange).toHaveBeenCalledWith(
      { rowIndex: 0, columnId: 'a', colIdx: 0 },
      { direction: 'down' },
      ctx
    );
    expect(ctx.commands.navigate).not.toHaveBeenCalled();
    expect(ctx.commands.clearSelection).not.toHaveBeenCalled();
    expect(e.defaultPrevented).toBe(true);
  });

  it('Shift+End under multi without a range passes the cell End lands on from the focused cell', () => {
    const onExtendCellRange = vi.fn();
    const ctx = createMockContext({
      onExtendCellRange,
      // Columns a, b, c (index 3 is the placeholder the End probe stops at).
      getColumnIdByIndex: (i: number) => ['a', 'b', 'c'][i] ?? `col-${i}`,
    });
    const handler = createGridKeyDownHandler(ctx);
    handler(new KeyboardEvent('keydown', { key: 'End', shiftKey: true, bubbles: true }));
    expect(onExtendCellRange).toHaveBeenCalledWith(
      { rowIndex: 0, columnId: 'a', colIdx: 0 },
      { rowIndex: 0, colIdx: 2, columnId: 'c' },
      ctx
    );
    expect(ctx.commands.clearSelection).not.toHaveBeenCalled();
    expect(ctx.commands.focusCell).not.toHaveBeenCalled();
  });

  it('without onExtendCellRange, Shift+ArrowDown under multi runs the plain branch', () => {
    const ctx = createMockContext();
    const handler = createGridKeyDownHandler(ctx);
    handler(new KeyboardEvent('keydown', { key: 'ArrowDown', shiftKey: true, bubbles: true }));
    expect(ctx.commands.navigate).toHaveBeenCalledWith(0, 0, 'down', expect.any(Function));
    expect(ctx.commands.clearSelection).toHaveBeenCalledTimes(1);
    expect(ctx.commands.focusCell).toHaveBeenCalledWith(1, 'a', 0);
    expect(ctx.afterNavigate).toHaveBeenCalledWith(1, 'a');
    expect(ctx.commands.startRangeSelection).not.toHaveBeenCalled();
  });

  it('onExtendCellRange is not called for a plain arrow, or for Shift+arrow under single', () => {
    const onExtendCellRange = vi.fn();
    const plain = createMockContext({ onExtendCellRange });
    createGridKeyDownHandler(plain)(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    const single = createMockContext({ onExtendCellRange, selection: { cell: 'single', row: 'none' } });
    createGridKeyDownHandler(single)(
      new KeyboardEvent('keydown', { key: 'ArrowDown', shiftKey: true, bubbles: true })
    );
    expect(onExtendCellRange).not.toHaveBeenCalled();
    expect(plain.commands.navigate).toHaveBeenCalledTimes(1);
    expect(single.commands.navigate).toHaveBeenCalledTimes(1);
  });

  // With a range, Shift+Home / End / PageUp / PageDown
  // compute the target from the range's moving end (`endRow/endCol`), not from the focused cell
  // (the anchor). `from` stays the focused cell; Ctrl variants stay absolute.
  describe('Shift+Home / End / Page extend from the range end', () => {
    const ABC = (i: number) => ['a', 'b', 'c'][i] ?? `col-${i}`;
    const FROM = { rowIndex: 0, columnId: 'a', colIdx: 0 };
    /** Range anchored at (0, 0) whose moving end is (endRow, endCol). */
    const range = (endRow: number, endCol: number) => ({
      startRow: 0,
      startCol: 0,
      endRow,
      endCol,
    });
    /** The cell target `onExtendCellRange` receives. */
    const to = (rowIndex: number, colIdx: number) => ({ rowIndex, colIdx, columnId: ABC(colIdx) });
    function rangeCtx(
      rangeSelection: ReturnType<typeof range> | null,
      overrides: Partial<GridKeyboardContext> = {}
    ) {
      const base = createMockContext();
      return createMockContext({
        state: { ...base.state, rangeSelection },
        getColumnIdByIndex: ABC,
        ...overrides,
      });
    }
    const press = (ctx: GridKeyboardContext, init: KeyboardEventInit) =>
      createGridKeyDownHandler(ctx)(
        new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
      );

    it('C1 Shift+End extends from the range end row', () => {
      const onExtendCellRange = vi.fn();
      const ctx = rangeCtx(range(2, 1), { onExtendCellRange });
      press(ctx, { key: 'End', shiftKey: true });
      expect(onExtendCellRange).toHaveBeenCalledTimes(1);
      expect(onExtendCellRange).toHaveBeenCalledWith(FROM, to(2, 2), ctx);
    });

    it('C2 Shift+Home extends from the range end row', () => {
      const onExtendCellRange = vi.fn();
      const ctx = rangeCtx(range(2, 1), { onExtendCellRange });
      press(ctx, { key: 'Home', shiftKey: true });
      expect(onExtendCellRange).toHaveBeenCalledWith(FROM, to(2, 0), ctx);
    });

    it('C3 Shift+PageDown steps from the range end (row and column)', () => {
      const onExtendCellRange = vi.fn();
      const ctx = rangeCtx(range(2, 1), { onExtendCellRange, rowCount: 20 });
      press(ctx, { key: 'PageDown', shiftKey: true });
      expect(onExtendCellRange).toHaveBeenCalledWith(FROM, to(12, 1), ctx);
    });

    it('C4 Shift+PageUp steps from the range end and clamps at 0', () => {
      const onExtendCellRange = vi.fn();
      const ctx = rangeCtx(range(15, 1), { onExtendCellRange, rowCount: 20 });
      press(ctx, { key: 'PageUp', shiftKey: true });
      expect(onExtendCellRange).toHaveBeenLastCalledWith(FROM, to(5, 1), ctx);
      const ctx2 = rangeCtx(range(3, 1), { onExtendCellRange, rowCount: 20 });
      press(ctx2, { key: 'PageUp', shiftKey: true });
      expect(onExtendCellRange).toHaveBeenLastCalledWith(FROM, to(0, 1), ctx2);
    });

    it('C5 Shift+PageDown from the range end clamps at the last row', () => {
      const onExtendCellRange = vi.fn();
      const ctx = rangeCtx(range(18, 1), { onExtendCellRange, rowCount: 20 });
      press(ctx, { key: 'PageDown', shiftKey: true });
      expect(onExtendCellRange).toHaveBeenCalledWith(FROM, to(19, 1), ctx);
    });

    it('C6 Ctrl+Shift+Home / End stay absolute with a range', () => {
      const onExtendCellRange = vi.fn();
      const ctx = rangeCtx(range(2, 1), { onExtendCellRange });
      press(ctx, { key: 'Home', shiftKey: true, ctrlKey: true });
      expect(onExtendCellRange).toHaveBeenLastCalledWith(FROM, to(0, 0), ctx);
      press(ctx, { key: 'End', shiftKey: true, ctrlKey: true });
      expect(onExtendCellRange).toHaveBeenLastCalledWith(FROM, to(9, 2), ctx);
    });

    it('C7 plain End / PageDown with a range move from the focused cell', () => {
      const onExtendCellRange = vi.fn();
      const ctx = rangeCtx(range(2, 1), { onExtendCellRange, rowCount: 20 });
      press(ctx, { key: 'End' });
      expect(ctx.commands.focusCell).toHaveBeenLastCalledWith(0, 'c', 2);
      press(ctx, { key: 'PageDown' });
      expect(ctx.commands.focusCell).toHaveBeenLastCalledWith(10, 'a', 0);
      expect(onExtendCellRange).not.toHaveBeenCalled();
    });

    it('C8 Shift+End without onExtendCellRange stays plain, from the focused cell', () => {
      // endRow 2 (not 0), so an origin taken from the range would land on row 2.
      const ctx = rangeCtx(range(2, 1));
      press(ctx, { key: 'End', shiftKey: true });
      expect(ctx.commands.clearSelection).toHaveBeenCalledTimes(1);
      expect(ctx.commands.focusCell).toHaveBeenCalledWith(0, 'c', 2);
    });

    it('C9 Shift+End under single with a surviving range stays plain', () => {
      const onExtendCellRange = vi.fn();
      const selection = { cell: 'single', row: 'none' } as const;
      const ctx = rangeCtx(range(2, 1), { onExtendCellRange, selection });
      press(ctx, { key: 'End', shiftKey: true });
      expect(ctx.commands.focusCell).toHaveBeenCalledWith(0, 'c', 2);
      expect(onExtendCellRange).not.toHaveBeenCalled();
    });

    it('C10 Shift+End without a range extends from the focused cell (not row 0)', () => {
      const onExtendCellRange = vi.fn();
      const ctx = rangeCtx(null, { onExtendCellRange });
      const focused = { rowIndex: 3, columnId: 'a', colIdx: 0 };
      vi.mocked(ctx.state.getFocusedCell).mockReturnValue(focused);
      press(ctx, { key: 'End', shiftKey: true });
      expect(onExtendCellRange).toHaveBeenCalledWith(focused, to(3, 2), ctx);
    });

    // A plain `rows` change does not clear the range, so its end can lie past the
    // last row or column; the origin is clamped into the grid before the key's target is computed.
    it('C11 the origin row is clamped to the last row when the range end lies past it', () => {
      const onExtendCellRange = vi.fn();
      const ctx = rangeCtx(range(30, 1), { onExtendCellRange, rowCount: 5 });
      press(ctx, { key: 'End', shiftKey: true });
      expect(onExtendCellRange).toHaveBeenLastCalledWith(FROM, to(4, 2), ctx);
      press(ctx, { key: 'Home', shiftKey: true });
      expect(onExtendCellRange).toHaveBeenLastCalledWith(FROM, to(4, 0), ctx);
      // From the clamped row 4: max(0, 4 - 10) = 0 (unclamped: 30 - 10 = 20).
      press(ctx, { key: 'PageUp', shiftKey: true });
      expect(onExtendCellRange).toHaveBeenLastCalledWith(FROM, to(0, 1), ctx);
    });

    it('C12 the origin column is clamped to the last column when the range end lies past it', () => {
      const onExtendCellRange = vi.fn();
      // Columns a, b, c (totalCols 3); the range end sits on column 7.
      const ctx = rangeCtx(range(2, 7), { onExtendCellRange, rowCount: 20 });
      press(ctx, { key: 'PageDown', shiftKey: true });
      expect(onExtendCellRange).toHaveBeenCalledWith(FROM, to(12, 2), ctx);
    });
  });

  // Row selection is checkbox-only in the new API; Shift+Arrow does not modify row selection.

  // -------------------------------------------------------------------------
  // afterStartEditWithKey — scroll-reveal hook for non-typing edit activations
  // -------------------------------------------------------------------------

  it('Enter activation calls afterStartEditWithKey with the focused cell coords', () => {
    const afterStartEditWithKey = vi.fn();
    const ctx = createMockContext({ editingActivation: ['enter'], afterStartEditWithKey });
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true });
    handler(e);
    expect(ctx.commands.startEdit).toHaveBeenCalledWith(0, 'a', 'value');
    expect(afterStartEditWithKey).toHaveBeenCalledWith(0, 'a', 'keyboard', 'Enter');
  });

  it('Enter on non-editable cell does NOT call afterStartEditWithKey (navigates instead)', () => {
    const afterStartEditWithKey = vi.fn();
    const ctx = createMockContext({
      editingActivation: ['enter'],
      isCellEditable: () => false,
      afterStartEditWithKey,
    });
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true });
    handler(e);
    expect(ctx.commands.startEdit).not.toHaveBeenCalled();
    expect(afterStartEditWithKey).not.toHaveBeenCalled();
  });

  it('Backspace (clear, typing in activation) calls afterStartEditWithKey with the focused cell coords', () => {
    const afterStartEditWithKey = vi.fn();
    const ctx = createMockContext({
      afterStartEditWithKey,
      isCellEditable: () => true,
      editingActivation: ['typing'],
    });
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true });
    handler(e);
    expect(ctx.commands.startEdit).toHaveBeenCalledWith(0, 'a', '', { fromClear: true });
    expect(afterStartEditWithKey).toHaveBeenCalledWith(0, 'a', 'keyboard', 'Backspace');
  });

  it('Backspace (none, typing in activation) calls afterStartEditWithKey — enters edit with kept value', () => {
    const afterStartEditWithKey = vi.fn();
    const ctx = createMockContext({
      afterStartEditWithKey,
      isCellEditable: () => true,
      editingActivation: ['typing'],
      editingClearBehavior: { backspace: 'none' },
      getCellValue: () => 'kept-value',
    });
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true });
    handler(e);
    expect(ctx.commands.startEdit).toHaveBeenCalledWith(0, 'a', 'kept-value');
    expect(afterStartEditWithKey).toHaveBeenCalledWith(0, 'a', 'keyboard', 'Backspace');
  });

  it('Backspace WITHOUT typing in activation does NOT call afterStartEditWithKey', () => {
    const afterStartEditWithKey = vi.fn();
    const ctx = createMockContext({
      afterStartEditWithKey,
      isCellEditable: () => true,
      editingActivation: ['enter'],
    });
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true });
    handler(e);
    expect(ctx.commands.startEdit).not.toHaveBeenCalled();
    expect(afterStartEditWithKey).not.toHaveBeenCalled();
  });

  it('typing key activation calls afterStartEditWithKey with the focused cell coords', () => {
    // The typing branch passes `{ fromTyping: true }`.
    const afterStartEditWithKey = vi.fn();
    const ctx = createMockContext({ editingActivation: ['typing'], afterStartEditWithKey });
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: 'a', bubbles: true });
    handler(e);
    expect(ctx.commands.startEdit).toHaveBeenCalledWith(0, 'a', 'a', { fromTyping: true });
    expect(afterStartEditWithKey).toHaveBeenCalledWith(0, 'a', 'typing', 'a');
  });

  // -------------------------------------------------------------------------
  // Assert `{ fromTyping: true }` is set ONLY on the typing branch.
  // Non-typing entry points (Enter, Backspace clear, Backspace keep) must NOT
  // set the flag, mirroring how the `fromClear` flag is exclusive to the
  // clear-path.
  // -------------------------------------------------------------------------

  it('Enter activation does NOT set fromTyping on startEdit', () => {
    const ctx = createMockContext({ editingActivation: ['enter'] });
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true });
    handler(e);
    expect(ctx.commands.startEdit).toHaveBeenCalledTimes(1);
    // Enter calls startEdit with 3 args (no options object).
    const call = (ctx.commands.startEdit as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(call).toEqual([0, 'a', 'value']);
  });

  it('Backspace clear-path sets fromClear, NOT fromTyping', () => {
    const ctx = createMockContext({
      isCellEditable: () => true,
      editingActivation: ['typing'],
    });
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true });
    handler(e);
    expect(ctx.commands.startEdit).toHaveBeenCalledWith(0, 'a', '', { fromClear: true });
    const call = (ctx.commands.startEdit as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(call[3]).not.toHaveProperty('fromTyping');
  });

  it('Backspace keep-value path does NOT set fromTyping', () => {
    const ctx = createMockContext({
      isCellEditable: () => true,
      editingActivation: ['typing'],
      editingClearBehavior: { backspace: 'none' },
      getCellValue: () => 'existing',
    });
    const handler = createGridKeyDownHandler(ctx);
    const e = new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true });
    handler(e);
    expect(ctx.commands.startEdit).toHaveBeenCalledTimes(1);
    const call = (ctx.commands.startEdit as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(call).toEqual([0, 'a', 'existing']);
  });

  // -------------------------------------------------------------------------
  // Row-selection checkbox column system behavior
  //
  // When `rowSelectionCheckboxColumnId` is set in the context AND the focused
  // cell is in that column, the engine handler treats it as a system column:
  // Enter does NOT start edit; Space toggles row selection.
  // -------------------------------------------------------------------------

  describe('row-selection checkbox column behavior', () => {
    function checkboxFocusedContext(overrides: Partial<GridKeyboardContext> = {}) {
      return createMockContext({
        rowSelectionCheckboxColumnId: '__gf_row_select__',
        // Focus is on the checkbox column.
        state: {
          ...createMockContext().state,
          getFocusedCell: () => ({ rowIndex: 2, columnId: '__gf_row_select__', colIdx: 0 }),
        },
        // The column ID needs to be resolvable by getColumnIndex for navigateByEnter.
        getColumnIndex: (columnId: string) => (columnId === '__gf_row_select__' ? 0 : -1),
        getColumnIdByIndex: () => '__gf_row_select__',
        ...overrides,
      });
    }

    it('Enter on checkbox column does NOT call startEdit (navigates instead)', () => {
      const afterStartEditWithKey = vi.fn();
      const ctx = checkboxFocusedContext({
        editingActivation: ['enter'],
        isCellEditable: () => true, // even if "editable" per nav, system column wins
        afterStartEditWithKey,
      });
      const handler = createGridKeyDownHandler(ctx);
      const e = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true });
      handler(e);
      expect(ctx.commands.startEdit).not.toHaveBeenCalled();
      expect(afterStartEditWithKey).not.toHaveBeenCalled();
      // navigateByEnter is invoked; the actual destination depends on isTabStop in
      // the navigation layer (tested separately in useGridNavigation.test.ts).
      expect(ctx.commands.navigateByEnter).toHaveBeenCalled();
    });

    it('Space on checkbox column with selection.row=multi calls toggleRow', () => {
      const ctx = checkboxFocusedContext({
        selection: { cell: 'multi', row: 'multi' },
      });
      const handler = createGridKeyDownHandler(ctx);
      const e = new KeyboardEvent('keydown', { key: ' ', bubbles: true });
      const preventDefault = vi.spyOn(e, 'preventDefault');
      handler(e);
      expect(preventDefault).toHaveBeenCalled();
      expect(ctx.commands.toggleRow).toHaveBeenCalledWith(2);
      expect(ctx.commands.selectRow).not.toHaveBeenCalled();
    });

    it('Space on checkbox column with selection.row=single, row NOT selected: calls selectRow', () => {
      const ctx = checkboxFocusedContext({
        selection: { cell: 'multi', row: 'single' },
        commands: {
          ...createMockContext().commands,
          isRowSelected: () => false, // row 2 is currently NOT selected
        } as any,
      });
      const handler = createGridKeyDownHandler(ctx);
      const e = new KeyboardEvent('keydown', { key: ' ', bubbles: true });
      const preventDefault = vi.spyOn(e, 'preventDefault');
      handler(e);
      expect(preventDefault).toHaveBeenCalled();
      expect(ctx.commands.selectRow).toHaveBeenCalledWith(2);
      expect(ctx.commands.clearRowSelection).not.toHaveBeenCalled();
      expect(ctx.commands.toggleRow).not.toHaveBeenCalled();
    });

    it('Space on checkbox column with selection.row=single, row IS selected: calls clearRowSelection (toggles off)', () => {
      // Refinement (2026-04-26): Space on the checkbox genuinely toggles in
      // single mode — selectRow if not selected, clearRowSelection if selected.
      // Diverges from the click handler (which is set-only in single mode).
      const ctx = checkboxFocusedContext({
        selection: { cell: 'multi', row: 'single' },
        commands: {
          ...createMockContext().commands,
          isRowSelected: () => true, // row 2 IS currently selected
        } as any,
      });
      const handler = createGridKeyDownHandler(ctx);
      const e = new KeyboardEvent('keydown', { key: ' ', bubbles: true });
      const preventDefault = vi.spyOn(e, 'preventDefault');
      handler(e);
      expect(preventDefault).toHaveBeenCalled();
      expect(ctx.commands.clearRowSelection).toHaveBeenCalled();
      expect(ctx.commands.selectRow).not.toHaveBeenCalled();
      expect(ctx.commands.toggleRow).not.toHaveBeenCalled();
    });

    it('Space on checkbox column with selection.row=none is a no-op (still preventDefault)', () => {
      const ctx = checkboxFocusedContext({
        selection: { cell: 'multi', row: 'none' },
      });
      const handler = createGridKeyDownHandler(ctx);
      const e = new KeyboardEvent('keydown', { key: ' ', bubbles: true });
      const preventDefault = vi.spyOn(e, 'preventDefault');
      handler(e);
      expect(preventDefault).toHaveBeenCalled();
      expect(ctx.commands.toggleRow).not.toHaveBeenCalled();
      expect(ctx.commands.selectRow).not.toHaveBeenCalled();
    });

    it('Space on a NON-checkbox column does not trigger toggleRow (regression)', () => {
      const ctx = createMockContext({
        rowSelectionCheckboxColumnId: '__gf_row_select__',
        // Focus is on a regular data column, not the checkbox.
        state: {
          ...createMockContext().state,
          getFocusedCell: () => ({ rowIndex: 0, columnId: 'a', colIdx: 0 }),
        },
        selection: { cell: 'multi', row: 'multi' },
      });
      const handler = createGridKeyDownHandler(ctx);
      const e = new KeyboardEvent('keydown', { key: ' ', bubbles: true });
      handler(e);
      expect(ctx.commands.toggleRow).not.toHaveBeenCalled();
      expect(ctx.commands.selectRow).not.toHaveBeenCalled();
    });

    it('Enter on a NON-checkbox column with editable cell still starts edit (regression)', () => {
      const ctx = createMockContext({
        rowSelectionCheckboxColumnId: '__gf_row_select__',
        editingActivation: ['enter'],
        isCellEditable: () => true,
      });
      // Focus is the default mock focus on column 'a' (not checkbox).
      const handler = createGridKeyDownHandler(ctx);
      const e = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true });
      handler(e);
      expect(ctx.commands.startEdit).toHaveBeenCalled();
    });
  });

  // Clicking the header select-all checkbox left DOM focus on that
  // `<input>`. It lives in `.gf-header-cell`, so the input guard swallowed the whole
  // keydown and Cmd/Ctrl+C never reached the copy branch: no clipboard write, no
  // `preventDefault`, no feedback. The row checkboxes carry the same class but sit inside
  // `.gf-cell`, which is why ticking rows by hand always worked.
  //
  // Every pre-existing copy test fires on `document`, so the guard never tripped and the suite
  // stayed green through the bug. These dispatch on the element itself.
  describe('grid selection checkbox does not swallow clipboard shortcuts', () => {
    const mountCheckbox = (wrapperClass: string, inputClass: string) => {
      const wrapper = document.createElement('div');
      wrapper.className = wrapperClass;
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.className = inputClass;
      wrapper.appendChild(input);
      document.body.appendChild(wrapper);
      return { wrapper, input };
    };

    const fireOn = (
      el: Element,
      init: KeyboardEventInit,
      handler: (e: KeyboardEvent) => void
    ): KeyboardEvent => {
      const listener = handler as unknown as EventListener;
      el.addEventListener('keydown', listener);
      // `cancelable` matters: preventDefault() is a no-op without it, which would make the
      // defaultPrevented assertions below silently vacuous.
      const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
      el.dispatchEvent(e);
      el.removeEventListener('keydown', listener);
      return e;
    };

    afterEach(() => {
      document.body.innerHTML = '';
    });

    it('Ctrl+C from the header select-all checkbox reaches onCopy', () => {
      const onCopy = vi.fn();
      const ctx = createMockContext({ onCopy });
      const { input } = mountCheckbox('gf-header-cell', 'gf-selection-checkbox');

      const e = fireOn(input, { key: 'c', ctrlKey: true }, createGridKeyDownHandler(ctx));

      expect(onCopy).toHaveBeenCalledTimes(1);
      expect(e.defaultPrevented).toBe(true);
    });

    it('Ctrl+X from the header select-all checkbox reaches onCut', () => {
      const onCut = vi.fn();
      const ctx = createMockContext({ onCut });
      const { input } = mountCheckbox('gf-header-cell', 'gf-selection-checkbox');

      fireOn(input, { key: 'x', ctrlKey: true }, createGridKeyDownHandler(ctx));

      expect(onCut).toHaveBeenCalledTimes(1);
    });

    it('leaves plain Space on that checkbox to the browser', () => {
      // The handler's own Space branch runs against getFocusedCell(); letting it through would
      // preventDefault the native toggle and flip whatever row happened to be focused.
      const ctx = createMockContext();
      const { input } = mountCheckbox('gf-header-cell', 'gf-selection-checkbox');

      const e = fireOn(input, { key: ' ' }, createGridKeyDownHandler(ctx));

      expect(e.defaultPrevented).toBe(false);
      expect(ctx.commands.toggleRow).not.toHaveBeenCalled();
    });

    it('still swallows Ctrl+C from a non-grid input (unchanged)', () => {
      const onCopy = vi.fn();
      const ctx = createMockContext({ onCopy });
      // A header filter input, or any consumer-rendered input outside `.gf-cell`.
      const { input } = mountCheckbox('gf-header-cell', 'gf-header-filter-input');

      fireOn(input, { key: 'c', ctrlKey: true }, createGridKeyDownHandler(ctx));

      expect(onCopy).not.toHaveBeenCalled();
    });
  });
  // `BUTTON` was added to the form-control skip
  // list at `packages/react-core/src/engine/keyboard.ts:209` WITHOUT extending the modifier
  // exception at `:214`, which is still scoped to `isGridSelectionCheckbox`. That guard is an
  // unconditional early return sitting above the clipboard / undo-redo bindings (`:268-306`),
  // which are themselves deliberately above `if (!focusedCell) return;` so they fire without a
  // focused cell. Result: Cmd/Ctrl+C / +X / +V / +Z / +Shift+Z went silently dead whenever DOM
  // focus sat on a grid <button> outside `.gf-cell` — the header-filter operator trigger, its
  // clear `×`, the popover filter trigger. `preventDefault` was never reached either, so the
  // native copy found nothing inside a <button> and the gesture produced no feedback at all.
  //
  // This is the same defect, in the same condition, as the select-all checkbox case above,
  // re-introduced for a different tag. As there, the dispatch is on the ELEMENT: a `document`-level dispatch
  // never sets `e.target` to the control, which is how a 2912-test suite stayed green through it.
  describe('non-cell button does not swallow modifier shortcuts', () => {
    /** Sibling of `mountCheckbox` above — appends a <button> instead of a checkbox <input>. */
    const mountButton = (wrapperClass: string, buttonClass: string) => {
      const wrapper = document.createElement('div');
      wrapper.className = wrapperClass;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = buttonClass;
      wrapper.appendChild(button);
      document.body.appendChild(wrapper);
      return { wrapper, button };
    };

    const fireOn = (
      el: Element,
      init: KeyboardEventInit,
      handler: (e: KeyboardEvent) => void
    ): KeyboardEvent => {
      const listener = handler as unknown as EventListener;
      el.addEventListener('keydown', listener);
      // `cancelable` matters: preventDefault() is a no-op without it, which would make the
      // defaultPrevented assertions below silently vacuous.
      const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
      el.dispatchEvent(e);
      el.removeEventListener('keydown', listener);
      return e;
    };

    afterEach(() => {
      document.body.innerHTML = '';
    });

    it('Ctrl+C on a non-cell <button> reaches onCopy and prevents default', () => {
      const onCopy = vi.fn();
      const ctx = createMockContext({ onCopy });
      // The header-filter operator trigger: inside `.gf-header-cell`, outside `.gf-cell`.
      const { button } = mountButton('gf-header-cell', 'gf-floating-filter-cell__operator-trigger');

      const e = fireOn(button, { key: 'c', ctrlKey: true }, createGridKeyDownHandler(ctx));

      expect(onCopy).toHaveBeenCalledTimes(1);
      expect(e.defaultPrevented).toBe(true);
    });

    it('Ctrl+X on a non-cell <button> reaches onCut', () => {
      const onCut = vi.fn();
      const ctx = createMockContext({ onCut });
      const { button } = mountButton('gf-header-cell', 'gf-floating-filter-cell__operator-trigger');

      fireOn(button, { key: 'x', ctrlKey: true }, createGridKeyDownHandler(ctx));

      expect(onCut).toHaveBeenCalledTimes(1);
    });

    it('Ctrl+V on a non-cell <button> reaches onPaste', () => {
      const onPaste = vi.fn();
      const ctx = createMockContext({ onPaste });
      const { button } = mountButton('gf-header-cell', 'gf-floating-filter-cell__operator-trigger');

      fireOn(button, { key: 'v', ctrlKey: true }, createGridKeyDownHandler(ctx));

      expect(onPaste).toHaveBeenCalledTimes(1);
    });

    it('Ctrl+Z on a non-cell <button> reaches onUndo', () => {
      const onUndo = vi.fn();
      const ctx = createMockContext({ onUndo });
      // The clear `×` button — clicking it then pressing Cmd+Z to undo is the reported flow.
      const { button } = mountButton('gf-header-cell', 'gf-floating-filter-cell__clear');

      const e = fireOn(button, { key: 'z', ctrlKey: true }, createGridKeyDownHandler(ctx));

      expect(onUndo).toHaveBeenCalledTimes(1);
      expect(e.defaultPrevented).toBe(true);
    });

    it('Ctrl+Shift+Z on a non-cell <button> reaches onRedo', () => {
      const onRedo = vi.fn();
      const ctx = createMockContext({ onRedo });
      const { button } = mountButton('gf-header-cell', 'gf-floating-filter-cell__clear');

      fireOn(
        button,
        { key: 'z', ctrlKey: true, shiftKey: true },
        createGridKeyDownHandler(ctx)
      );

      expect(onRedo).toHaveBeenCalledTimes(1);
    });

    // Constraint locks: green before AND after the fix. They
    // catch an over-correction that lets PLAIN keys through, or that stops excepting buttons
    // inside `.gf-cell`.
    it('plain Space on a non-cell <button> is left to the browser', () => {
      // Space must activate the button natively — the whole point of the skip. `typing`
      // activation is enabled so the assertion is non-vacuous: without the skip, Space would
      // reach the typing-activation branch and start an edit on the focused cell.
      const ctx = createMockContext({ editingActivation: ['enter', 'typing'] });
      const { button } = mountButton('gf-header-cell', 'gf-floating-filter-cell__operator-trigger');

      const e = fireOn(button, { key: ' ' }, createGridKeyDownHandler(ctx));

      expect(e.defaultPrevented).toBe(false);
      expect(ctx.commands.startEdit).not.toHaveBeenCalled();
      expect(ctx.commands.toggleRow).not.toHaveBeenCalled();
    });

    it('plain Tab on a non-cell <button> runs no engine navigation', () => {
      // Unit-level check. Non-vacuous: the mock context supplies a focused cell, so a
      // regression that dropped BUTTON from the skip list entirely would reach the Tab branch
      // and call navigateByTab.
      const ctx = createMockContext();
      const { button } = mountButton('gf-header-cell', 'gf-floating-filter-cell__operator-trigger');

      const e = fireOn(button, { key: 'Tab' }, createGridKeyDownHandler(ctx));

      expect(ctx.commands.navigateByTab).not.toHaveBeenCalled();
      expect(e.defaultPrevented).toBe(false);
    });

    it('Ctrl+C on a <button> INSIDE .gf-cell still reaches the engine', () => {
      // Custom cell renderers and the editor's date-picker icon are unaffected by the skip.
      const onCopy = vi.fn();
      const ctx = createMockContext({ onCopy });
      const { button } = mountButton('gf-cell', 'custom-renderer-button');

      const e = fireOn(button, { key: 'c', ctrlKey: true }, createGridKeyDownHandler(ctx));

      expect(onCopy).toHaveBeenCalledTimes(1);
      expect(e.defaultPrevented).toBe(true);
    });
  });
});

// Keyboard fill (`Ctrl/Cmd+D`, `Ctrl/Cmd+Enter`) and the keyboard context menu
// (`Shift+F10` / `ContextMenu`). Routing order and target restriction: the new keys run only from a
// body cell (or `<body>` / `document`), ahead of the Enter branch, and never while editing.
describe('keyboard fill and context-menu bindings', () => {
  const fire = (
    target: EventTarget,
    init: KeyboardEventInit,
    handler: (e: KeyboardEvent) => void
  ): KeyboardEvent => {
    const listener = handler as unknown as EventListener;
    target.addEventListener('keydown', listener);
    const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(e);
    target.removeEventListener('keydown', listener);
    return e;
  };

  const mountBodyCell = () => {
    const cell = document.createElement('div');
    cell.className = 'gf-cell';
    cell.tabIndex = 0;
    document.body.appendChild(cell);
    return cell;
  };

  afterEach(() => {
    document.body.innerHTML = '';
  });

  for (const mod of ['ctrlKey', 'metaKey'] as const) {
    it(`${mod}+D on a body cell calls onFillDown and prevents default`, () => {
      const onFillDown = vi.fn();
      const ctx = createMockContext({ onFillDown });
      const e = fire(mountBodyCell(), { key: 'd', [mod]: true }, createGridKeyDownHandler(ctx));
      expect(onFillDown).toHaveBeenCalledTimes(1);
      expect(e.defaultPrevented).toBe(true);
    });

    it(`${mod}+Enter on a body cell calls onFillSelection; true prevents default and skips Enter`, () => {
      const onFillSelection = vi.fn(() => true);
      const ctx = createMockContext({ onFillSelection, editingActivation: ['enter'] });
      const e = fire(mountBodyCell(), { key: 'Enter', [mod]: true }, createGridKeyDownHandler(ctx));
      expect(onFillSelection).toHaveBeenCalledTimes(1);
      expect(e.defaultPrevented).toBe(true);
      expect(ctx.commands.startEdit).not.toHaveBeenCalled();
    });
  }

  it('Ctrl+D with no onFillDown still prevents default (clipboard opt-out precedent)', () => {
    const ctx = createMockContext();
    const e = fire(mountBodyCell(), { key: 'D', ctrlKey: true }, createGridKeyDownHandler(ctx));
    expect(e.defaultPrevented).toBe(true);
  });

  it('Ctrl+Enter falls through to the plain Enter branch when onFillSelection returns false', () => {
    const onFillSelection = vi.fn(() => false);
    const ctx = createMockContext({ onFillSelection, editingActivation: ['enter'] });
    fire(mountBodyCell(), { key: 'Enter', ctrlKey: true }, createGridKeyDownHandler(ctx));
    expect(onFillSelection).toHaveBeenCalledTimes(1);
    expect(ctx.commands.startEdit).toHaveBeenCalledTimes(1);
    expect((ctx.commands.startEdit as ReturnType<typeof vi.fn>).mock.calls[0]).toEqual([
      0,
      'a',
      'value',
    ]);
  });

  it('Shift+F10 and the ContextMenu key call onOpenContextMenu with the focused cell', () => {
    const onOpenContextMenu = vi.fn();
    const ctx = createMockContext({ onOpenContextMenu });
    const handler = createGridKeyDownHandler(ctx);
    const e1 = fire(mountBodyCell(), { key: 'F10', shiftKey: true }, handler);
    const e2 = fire(mountBodyCell(), { key: 'ContextMenu' }, handler);
    expect(onOpenContextMenu).toHaveBeenCalledTimes(2);
    expect(onOpenContextMenu).toHaveBeenNthCalledWith(1, 0, 'a');
    expect(onOpenContextMenu).toHaveBeenNthCalledWith(2, 0, 'a');
    expect(e1.defaultPrevented).toBe(true);
    expect(e2.defaultPrevented).toBe(true);
  });

  it('plain F10 and Ctrl+Shift+F10 do not open the menu', () => {
    const onOpenContextMenu = vi.fn();
    const ctx = createMockContext({ onOpenContextMenu });
    const handler = createGridKeyDownHandler(ctx);
    fire(mountBodyCell(), { key: 'F10' }, handler);
    fire(mountBodyCell(), { key: 'F10', shiftKey: true, ctrlKey: true }, handler);
    expect(onOpenContextMenu).not.toHaveBeenCalled();
    // Non-vacuity anchor: Shift+F10 alone does open it.
    fire(mountBodyCell(), { key: 'F10', shiftKey: true }, handler);
    expect(onOpenContextMenu).toHaveBeenCalledTimes(1);
  });

  it('Shift+F10 with no onOpenContextMenu (menu disabled) is not intercepted', () => {
    const ctx = createMockContext();
    const e = fire(mountBodyCell(), { key: 'F10', shiftKey: true }, createGridKeyDownHandler(ctx));
    expect(e.defaultPrevented).toBe(false);
    // Non-vacuity anchor: with the callback defined the same key is intercepted.
    const withMenu = createMockContext({ onOpenContextMenu: vi.fn() });
    const e2 = fire(mountBodyCell(), { key: 'F10', shiftKey: true }, createGridKeyDownHandler(withMenu));
    expect(e2.defaultPrevented).toBe(true);
  });

  it('a non-cell BUTTON (pass-through) does not call the new callbacks', () => {
    const onFillDown = vi.fn();
    const onFillSelection = vi.fn(() => true);
    const onOpenContextMenu = vi.fn();
    const onCopy = vi.fn();
    const ctx = createMockContext({
      onFillDown,
      onFillSelection,
      onOpenContextMenu,
      onCopy,
      editingActivation: ['enter'],
    });
    const handler = createGridKeyDownHandler(ctx);
    const wrapper = document.createElement('div');
    wrapper.className = 'gf-header-cell';
    const button = document.createElement('button');
    wrapper.appendChild(button);
    document.body.appendChild(wrapper);

    const d = fire(button, { key: 'd', ctrlKey: true }, handler);
    const enter = fire(button, { key: 'Enter', metaKey: true }, handler);
    fire(button, { key: 'ContextMenu' }, handler);
    // Guard: Ctrl+C from the same button still copies.
    fire(button, { key: 'c', ctrlKey: true }, handler);

    expect(onFillDown).not.toHaveBeenCalled();
    expect(onFillSelection).not.toHaveBeenCalled();
    expect(onOpenContextMenu).not.toHaveBeenCalled();
    expect(d.defaultPrevented).toBe(false);
    // B4 / E9: Ctrl/Cmd+Enter on the button is left to the button — no body editor, no
    // preventDefault suppressing its native activation.
    expect(enter.defaultPrevented).toBe(false);
    expect(ctx.commands.startEdit).not.toHaveBeenCalled();
    expect(onCopy).toHaveBeenCalledTimes(1);
  });

  it('a header cell (div outside .gf-cell) does not call the new callbacks', () => {
    const onFillDown = vi.fn();
    const onFillSelection = vi.fn(() => true);
    const onOpenContextMenu = vi.fn();
    const ctx = createMockContext({ onFillDown, onFillSelection, onOpenContextMenu });
    const handler = createGridKeyDownHandler(ctx);
    const header = document.createElement('div');
    header.className = 'gf-header-cell';
    header.tabIndex = 0;
    document.body.appendChild(header);

    fire(header, { key: 'd', ctrlKey: true }, handler);
    fire(header, { key: 'Enter', ctrlKey: true }, handler);
    fire(header, { key: 'F10', shiftKey: true }, handler);

    expect(onFillDown).not.toHaveBeenCalled();
    expect(onFillSelection).not.toHaveBeenCalled();
    expect(onOpenContextMenu).not.toHaveBeenCalled();
    // Non-vacuity anchor: the same keys from a body cell reach all three.
    const cell = mountBodyCell();
    fire(cell, { key: 'd', ctrlKey: true }, handler);
    fire(cell, { key: 'Enter', ctrlKey: true }, handler);
    fire(cell, { key: 'F10', shiftKey: true }, handler);
    expect(onFillDown).toHaveBeenCalledTimes(1);
    expect(onFillSelection).toHaveBeenCalledTimes(1);
    expect(onOpenContextMenu).toHaveBeenCalledTimes(1);
  });

  it('a target of <body> (focused cell unmounted) still reaches the new callbacks', () => {
    const onFillDown = vi.fn();
    const ctx = createMockContext({ onFillDown });
    fire(document.body, { key: 'd', ctrlKey: true }, createGridKeyDownHandler(ctx));
    expect(onFillDown).toHaveBeenCalledTimes(1);
  });

  it('while editing, the fill callbacks are not called (P2) and the menu key opens the menu on the editing cell', () => {
    const onFillDown = vi.fn();
    const onFillSelection = vi.fn(() => true);
    const onOpenContextMenu = vi.fn();
    const base = createMockContext();
    const ctx = createMockContext({
      state: { ...base.state, isEditing: true, editingCell: { rowIndex: 3, columnId: 'b' } },
      onFillDown,
      onFillSelection,
      onOpenContextMenu,
    });
    const handler = createGridKeyDownHandler(ctx);
    const cell = mountBodyCell();
    const input = document.createElement('input');
    cell.appendChild(input);

    const d = fire(input, { key: 'd', ctrlKey: true }, handler);
    const dMeta = fire(input, { key: 'd', metaKey: true }, handler);
    fire(input, { key: 'Enter', ctrlKey: true }, handler);
    const f10 = fire(input, { key: 'F10', shiftKey: true }, handler);
    const menuKey = fire(input, { key: 'ContextMenu' }, handler);

    // Fill keys while editing stay the editor's / browser's (P2).
    expect(onFillDown).not.toHaveBeenCalled();
    expect(onFillSelection).not.toHaveBeenCalled();
    expect(d.defaultPrevented).toBe(false);
    expect(dMeta.defaultPrevented).toBe(false);
    // The menu key opens the grid menu for the EDITING cell, and the native menu is suppressed.
    expect(onOpenContextMenu).toHaveBeenCalledTimes(2);
    expect(onOpenContextMenu).toHaveBeenNthCalledWith(1, 3, 'b');
    expect(onOpenContextMenu).toHaveBeenNthCalledWith(2, 3, 'b');
    expect(f10.defaultPrevented).toBe(true);
    expect(menuKey.defaultPrevented).toBe(true);
    // The edit is not touched.
    expect(ctx.commands.cancelEdit).not.toHaveBeenCalled();
    // Non-vacuity anchor: the same context, not editing, routes Ctrl+D to onFillDown.
    const idle = createMockContext({ onFillDown });
    fire(mountBodyCell(), { key: 'd', ctrlKey: true }, createGridKeyDownHandler(idle));
    expect(onFillDown).toHaveBeenCalledTimes(1);
  });

  it('while editing with the menu disabled (no onOpenContextMenu), Shift+F10 is left to the browser', () => {
    const base = createMockContext();
    const ctx = createMockContext({
      state: { ...base.state, isEditing: true, editingCell: { rowIndex: 3, columnId: 'b' } },
    });
    const cell = mountBodyCell();
    const input = document.createElement('input');
    cell.appendChild(input);
    const e = fire(input, { key: 'F10', shiftKey: true }, createGridKeyDownHandler(ctx));
    expect(e.defaultPrevented).toBe(false);
    // Non-vacuity anchor: with the callback defined, the same key is the grid's.
    const withMenu = createMockContext({
      state: { ...base.state, isEditing: true, editingCell: { rowIndex: 3, columnId: 'b' } },
      onOpenContextMenu: vi.fn(),
    });
    const e2 = fire(input, { key: 'F10', shiftKey: true }, createGridKeyDownHandler(withMenu));
    expect(e2.defaultPrevented).toBe(true);
  });
});
