/**
 * A double-click on a boolean cell whose editor is already open must leave keyboard focus on the
 * checkbox, so Space toggles and Enter commits.
 *
 * Two ways focus was lost:
 * - The press lands beside the small checkbox, on the editing cell. The browser's default for that
 *   mousedown focuses the cell element; the editor stays open without the keyboard. The grid now
 *   prevents that default (jsdom does not move focus on mousedown, so the test asserts it).
 * - A click schedules the cell focus for the next animation frame. When the double-click opens
 *   the editor before that frame runs, the frame used to take focus back from the checkbox.
 */
import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, fireEvent, cleanup, act } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

interface Row { id: number; active: boolean }
const rows: Row[] = [
  { id: 1, active: true },
  { id: 2, active: false },
];
const columns: GridColumn<Row>[] = [
  { id: 'id', accessorKey: 'id', header: 'ID', size: 80 },
  { id: 'active', accessorKey: 'active', header: 'Active', size: 120, meta: { format: { type: 'boolean' } } },
];
const getCellValue = (r: number, c: string) => (rows[r] as unknown as Record<string, unknown>)[c];
const cellAt = (c: HTMLElement, row: number, col: string) =>
  c.querySelector(`[data-row-index="${row}"][data-column-id="${col}"] .gf-cell`) as HTMLElement;
const checkboxIn = (c: HTMLElement, row: number) =>
  c.querySelector(`[data-row-index="${row}"][data-column-id="active"] input.gf-cell-boolean-checkbox`) as HTMLInputElement | null;

function renderGrid() {
  return render(
    <GridForge rows={rows} columns={columns} getCellValue={getCellValue} onCellChange={() => {}}
      config={{ editing: { enabled: true, activation: ['double-click'] } }} />
  );
}

/** The browser's events for a double-click on `el`. */
function doubleClick(el: HTMLElement) {
  fireEvent.mouseDown(el, { detail: 1 });
  fireEvent.mouseUp(el, { detail: 1 });
  fireEvent.click(el, { detail: 1 });
  fireEvent.mouseDown(el, { detail: 2 });
  fireEvent.mouseUp(el, { detail: 2 });
  fireEvent.click(el, { detail: 2 });
  fireEvent.doubleClick(el, { detail: 2 });
}

/** Runs the editor's `setTimeout(0)` focus. */
async function flushTimers() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

describe('boolean editor keeps focus on a second double-click', () => {
  it('a press beside the checkbox in the open editor does not take focus from it', async () => {
    const { container } = renderGrid();
    act(() => doubleClick(cellAt(container, 1, 'active')));
    await flushTimers();
    const cb = checkboxIn(container, 1);
    expect(cb).not.toBeNull();
    expect(document.activeElement).toBe(cb);

    // `fireEvent` returns false when a handler called preventDefault().
    const editorRoot = container.querySelector(
      '[data-row-index="1"][data-column-id="active"] .gf-cell-boolean-editor'
    ) as HTMLElement;
    expect(fireEvent.mouseDown(editorRoot, { detail: 1 })).toBe(false);
    expect(fireEvent.mouseDown(editorRoot, { detail: 2 })).toBe(false);
    expect(fireEvent.mouseDown(cellAt(container, 1, 'active'), { detail: 1 })).toBe(false);
    // A press on the checkbox itself keeps its default (it toggles).
    expect(fireEvent.mouseDown(cb!, { detail: 1 })).toBe(true);
    // So does a press on any other control inside the editing cell (a developer's editor
    // button or select): the browser gives it focus.
    const button = document.createElement('button');
    editorRoot.appendChild(button);
    expect(fireEvent.mouseDown(button, { detail: 1 })).toBe(true);
    button.remove();
  });

  it('a press beside the checkbox keeps its default when the editor does not have focus', async () => {
    const { container } = renderGrid();
    act(() => doubleClick(cellAt(container, 1, 'active')));
    await flushTimers();
    const cb = checkboxIn(container, 1);
    expect(cb).not.toBeNull();
    // An editor that holds no focus (a blur would close this one, so the focus is faked): the
    // press may focus the cell, so the keyboard does not stay outside the grid.
    vi.spyOn(document, 'activeElement', 'get').mockReturnValue(document.body);
    const editorRoot = container.querySelector(
      '[data-row-index="1"][data-column-id="active"] .gf-cell-boolean-editor'
    ) as HTMLElement;
    expect(fireEvent.mouseDown(editorRoot, { detail: 1 })).toBe(true);
  });

  // A press can close the editor, so each case starts from a freshly opened one.
  it.each([
    ['another column of the editing row', 1, 'id'],
    ['the editing column of another row', 0, 'active'],
  ])('a press on %s keeps its default', async (_label, row, col) => {
    const { container } = renderGrid();
    act(() => doubleClick(cellAt(container, 1, 'active')));
    await flushTimers();
    expect(checkboxIn(container, 1)).not.toBeNull();
    expect(fireEvent.mouseDown(cellAt(container, row as number, col as string), { detail: 1 })).toBe(true);
  });

  it('a cell focus scheduled before the editor opened does not take focus from the checkbox', async () => {
    // Frames run only when the test says so, after the editor's timer: the order a busy or
    // background page gives.
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      frames.push(cb);
      return frames.length;
    });
    const { container } = renderGrid();
    act(() => doubleClick(cellAt(container, 1, 'active')));
    await flushTimers();
    const cb = checkboxIn(container, 1);
    expect(cb).not.toBeNull();
    expect(document.activeElement).toBe(cb);
    expect(frames.length).toBeGreaterThan(0);

    act(() => {
      while (frames.length) frames.shift()!(performance.now());
    });
    expect(document.activeElement).toBe(cb);
  });

  it('Tab into an editor with nothing to focus leaves focus on that cell, not the page body', async () => {
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      frames.push(cb);
      return frames.length;
    });
    interface NoteRow { name: string; note: string }
    const noteRows: NoteRow[] = [{ name: 'a', note: 'n' }];
    const noteColumns: GridColumn<NoteRow>[] = [
      { id: 'name', accessorKey: 'name', header: 'Name', size: 100 },
      { id: 'note', accessorKey: 'note', header: 'Note', size: 100, meta: { renderEditCell: () => <span>editing</span> } },
    ];
    const { container } = render(
      <GridForge rows={noteRows} columns={noteColumns}
        getCellValue={(r, c) => (noteRows[r] as unknown as Record<string, unknown>)[c]}
        onCellChange={() => {}} config={{ editing: { enabled: true, activation: ['double-click'] } }} />
    );
    act(() => doubleClick(cellAt(container, 0, 'name')));
    await flushTimers();
    const input = container.querySelector('[data-row-index="0"][data-column-id="name"] input') as HTMLInputElement;
    expect(document.activeElement).toBe(input);

    act(() => {
      fireEvent.keyDown(input, { key: 'Tab' });
    });
    await flushTimers();
    act(() => {
      while (frames.length) frames.shift()!(performance.now());
    });
    await flushTimers();
    expect(document.activeElement).toBe(cellAt(container, 0, 'note'));
  });
});
