/**
 * `focusCellDom` focuses the cell in the next animation frame. If that cell has opened an editor
 * by then, the frame leaves focus in the editor; for any other cell it still focuses the cell.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useCellFocusManager } from './useCellFocusManager';

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

function setup() {
  const container = document.createElement('div');
  container.innerHTML = ['0:a', '0:b', '1:a']
    .map((k) => {
      const [r, c] = k.split(':');
      return `<div data-row-index="${r}" data-column-id="${c}"><div class="gf-cell" tabindex="0"><input type="checkbox" /></div></div>`;
    })
    .join('');
  document.body.appendChild(container);
  const frames: FrameRequestCallback[] = [];
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
    frames.push(cb);
    return frames.length;
  });
  let editingCell: { rowIndex: number; columnId: string } | null = null;
  const { result, rerender } = renderHook(() =>
    useCellFocusManager({
      containerRef: { current: container },
      scrollableRef: { current: container },
      engineState: { editingCell },
      virtualizationEnabled: false,
      setFocusVersion: () => {},
      programmaticFocusActiveRef: { current: false },
      cellSelectionMode: 'single',
    })
  );
  const cell = (r: number, c: string) =>
    container.querySelector(`[data-row-index="${r}"][data-column-id="${c}"] .gf-cell`) as HTMLElement;
  /** A frame is scheduled for cell 0:a; then `editing` opens and its input takes focus. */
  const scheduleThenEdit = (
    editing: { rowIndex: number; columnId: string },
    /** Where focus is when the frame runs: the editor, nothing, or a control inside cell 0:a. */
    focusAt: 'editor' | 'none' | 'target' = 'editor'
  ) => {
    result.current.focusCellDom(0, 'a');
    expect(frames.length).toBe(1);
    editingCell = editing;
    rerender();
    const input = cell(editing.rowIndex, editing.columnId).querySelector('input')!;
    if (focusAt === 'editor') input.focus();
    if (focusAt === 'target') cell(0, 'a').querySelector('input')!.focus();
    frames.shift()!(0);
    return input;
  };
  /** Escape on the open editor of cell 0:a: the restore call says the edit is cancelled while
   * the engine state still names the cell, and its input still has focus. */
  const cancelThenRestore = () => {
    editingCell = { rowIndex: 0, columnId: 'a' };
    rerender();
    const input = cell(0, 'a').querySelector('input')!;
    input.focus();
    result.current.focusCellDom(0, 'a', { editCancelled: true });
    expect(frames.length).toBe(1);
    frames.shift()!(0);
  };
  return { cell, scheduleThenEdit, cancelThenRestore };
}

describe('focusCellDom frame and an editor opened before it runs', () => {
  it('leaves focus in the editor of the same cell', () => {
    const { scheduleThenEdit } = setup();
    const input = scheduleThenEdit({ rowIndex: 0, columnId: 'a' });
    expect(document.activeElement).toBe(input);
  });

  it('focuses the cell when its editor took no focus, so focus does not fall to the body', () => {
    const { cell, scheduleThenEdit } = setup();
    scheduleThenEdit({ rowIndex: 0, columnId: 'a' }, 'none');
    expect(document.activeElement).toBe(cell(0, 'a'));
  });

  it('still focuses the cell when another column of the row is editing', () => {
    const { cell, scheduleThenEdit } = setup();
    scheduleThenEdit({ rowIndex: 0, columnId: 'b' }, 'target');
    expect(document.activeElement).toBe(cell(0, 'a'));
  });

  it('still focuses the cell when the same column of another row is editing', () => {
    const { cell, scheduleThenEdit } = setup();
    scheduleThenEdit({ rowIndex: 1, columnId: 'a' }, 'target');
    expect(document.activeElement).toBe(cell(0, 'a'));
  });

  it('focuses the cell after a cancelled edit, though the engine still names it as editing', () => {
    const { cell, cancelThenRestore } = setup();
    cancelThenRestore();
    expect(document.activeElement).toBe(cell(0, 'a'));
  });
});
