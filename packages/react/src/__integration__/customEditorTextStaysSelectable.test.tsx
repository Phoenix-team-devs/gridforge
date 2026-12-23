/**
 * A mouse press on the developer's own content inside a `renderEditCell` editor keeps the browser's
 * default (text selection, drag, a caret in a shadow-DOM input), and the editor keeps the keyboard.
 * jsdom does not move focus on mousedown, so the tests assert preventDefault and the focusable
 * ancestor the browser would focus.
 */
import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, fireEvent, cleanup, act } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';

afterEach(cleanup);

interface Row { note: string }
const rows: Row[] = [{ note: 'n' }];

async function openEditor({ wrapped = false, type = undefined as 'date' | 'boolean' | undefined } = {}) {
  const onCellChange = vi.fn();
  const data: Row[] = type ? [{ note: type === 'date' ? '2024-02-01' : (true as unknown as string) }] : rows;
  const columns: GridColumn<Row>[] = [
    {
      id: 'note',
      accessorKey: 'note',
      header: 'Note',
      size: 200,
      meta: {
        ...(type && { format: { type } }),
        renderEditCell: ({ setEditCellValue, renderDefaultEditor }) => (
          <>
            <span data-testid="text">Pick:</span>
            <div data-testid="host" />
            {wrapped ? renderDefaultEditor() : <input autoFocus onChange={(e) => setEditCellValue(e.target.value)} />}
          </>
        ),
      },
    },
  ];
  const view = render(
    <GridForge rows={data} columns={columns}
      getCellValue={(r) => data[r]!.note} onCellChange={onCellChange}
      config={{ editing: { enabled: true, activation: ['double-click'] } }} />
  );
  const cell = view.container.querySelector('[data-row-index="0"][data-column-id="note"] .gf-cell') as HTMLElement;
  act(() => { fireEvent.doubleClick(cell, { detail: 2 }); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  const input = view.container.querySelector('input')!;
  expect(document.activeElement).toBe(input);
  return { ...view, input, onCellChange };
}

describe('press inside a custom editor', () => {
  it('keeps its default on plain text, and the focus it gives stays in the editor', async () => {
    const { getByTestId, input, onCellChange } = await openEditor();
    const text = getByTestId('text');
    expect(fireEvent.mouseDown(text, { detail: 1 })).toBe(true);
    // The browser focuses the closest focusable ancestor: the editor frame, not the cell.
    const frame = text.closest<HTMLElement>('[tabindex]')!;
    expect(frame.className).toBe('gf-cell-editor-custom');
    fireEvent.change(input, { target: { value: 'typed' } });
    act(() => { frame.focus(); });
    expect(onCellChange).not.toHaveBeenCalled();
    act(() => { fireEvent.keyDown(frame, { key: 'Enter' }); });
    expect(onCellChange).toHaveBeenCalledWith(0, 'note', 'typed', rows[0]);
  });

  it('keeps its default on an input inside a shadow root', async () => {
    const { getByTestId } = await openEditor();
    const inner = document.createElement('input');
    getByTestId('host').attachShadow({ mode: 'open' }).appendChild(inner);
    expect(fireEvent.mouseDown(inner, { detail: 1, composed: true })).toBe(true);
  });

  it('is still prevented on the cell itself, so the editor keeps the keyboard', async () => {
    const { container } = await openEditor();
    const cell = container.querySelector('.gf-cell-editing') as HTMLElement;
    expect(fireEvent.mouseDown(cell, { detail: 1 })).toBe(false);
  });

  it('keeps its default on content around renderDefaultEditor()', async () => {
    const { getByTestId, container } = await openEditor({ wrapped: true });
    expect(fireEvent.mouseDown(getByTestId('text'), { detail: 1 })).toBe(true);
    const inner = document.createElement('input');
    getByTestId('host').attachShadow({ mode: 'open' }).appendChild(inner);
    expect(fireEvent.mouseDown(inner, { detail: 1, composed: true })).toBe(true);
    // The built-in editor's own box beside its input is still prevented.
    const box = container.querySelector('[data-gf-text-editor]') as HTMLElement;
    expect(fireEvent.mouseDown(box, { detail: 1 })).toBe(false);
  });

  it.each(['Enter', 'Tab'])('%s on the cell reaches the wrapped editor and commits', async (key) => {
    const { input, container, onCellChange } = await openEditor({ wrapped: true });
    fireEvent.change(input, { target: { value: 'typed' } });
    const cell = container.querySelector('.gf-cell-editing') as HTMLElement;
    act(() => { cell.focus(); });
    act(() => { fireEvent.keyDown(cell, { key }); });
    expect(onCellChange).toHaveBeenCalledWith(0, 'note', 'typed', rows[0]);
  });

  it('is still prevented on the icon inside the cell icon prefix', async () => {
    const { container } = await openEditor();
    const cell = container.querySelector('.gf-cell-editing') as HTMLElement;
    cell.insertAdjacentHTML('afterbegin', '<span class="gf-cf-icon-prefix"><svg><path /></svg></span>');
    expect(fireEvent.mouseDown(cell.querySelector('path')!, { detail: 1 })).toBe(false);
  });

  it('saves when focus leaves the cell after a press beside the wrapped editor', async () => {
    const { input, container, onCellChange } = await openEditor({ wrapped: true });
    fireEvent.change(input, { target: { value: 'typed' } });
    const cell = container.querySelector('.gf-cell-editing') as HTMLElement;
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    act(() => { cell.focus(); });
    expect(onCellChange).not.toHaveBeenCalled();
    act(() => { cell.blur(); });
    expect(onCellChange).toHaveBeenCalledWith(0, 'note', 'typed', rows[0]);
  });

  it.each([
    ['date', 'input.gf-datepicker-input'],
    ['boolean', 'input.gf-cell-boolean-checkbox'],
  ] as const)('Enter on the cell reaches a wrapped %s editor', async (type, selector) => {
    const { container } = await openEditor({ wrapped: true, type });
    const cell = container.querySelector('.gf-cell-editing') as HTMLElement;
    const control = cell.querySelector(selector)!;
    const reached = vi.fn();
    control.addEventListener('keydown', reached);
    act(() => { cell.focus(); });
    act(() => { fireEvent.keyDown(cell, { key: 'Enter' }); });
    expect(reached).toHaveBeenCalledTimes(1);
  });
});
