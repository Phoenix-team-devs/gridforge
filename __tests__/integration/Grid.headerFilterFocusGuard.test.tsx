import { describe, it, expect, vi, afterEach } from 'vitest';
import React from 'react';
import { render, fireEvent, cleanup, act } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';

/**
 * Coverage for typing into a header filter input (or any consumer-
 * rendered <input>/<textarea>/<select>/[contenteditable] inside the grid container)
 * must NOT be hijacked by the document-level cell keyboard handler's `'typing'`
 * activation path. The cell editor's own input (which lives inside `.gf-cell`)
 * must continue to receive engine handling for Escape / Enter / etc.
 */

afterEach(() => {
  cleanup();
});

interface Row {
  id: number;
  name: string;
}

const rows: Row[] = [
  { id: 1, name: 'Alice' },
  { id: 2, name: 'Bob' },
  { id: 3, name: 'Charlie' },
];

const columns: GridColumn<Row>[] = [
  { id: 'id', accessorKey: 'id', header: 'ID', size: 60 },
  { id: 'name', accessorKey: 'name', header: 'Name', size: 120, headerFilter: true },
];

const getCellValue = (rowIndex: number, columnId: string) => {
  const row = rows[rowIndex];
  return row ? (row as Record<string, unknown>)[columnId] : undefined;
};

describe('Grid keyboard handler external-input guard', () => {
  it('typing into a header filter input does not start a cell edit', () => {
    const onCellChange = vi.fn();
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={onCellChange}
        config={{ editing: { enabled: true, activation: ['typing'] } }}
        style={{ width: 400, height: 200 }}
      />
    );

    // Focus a body cell first so the engine tracks it as the focused cell.
    const cell = container.querySelector(
      '[data-row-index="0"][data-column-id="name"] .gf-cell'
    ) as HTMLElement;
    expect(cell).not.toBeNull();
    fireEvent.click(cell);

    // Now click the header filter input and type a character that would normally
    // trigger `'typing'` activation if the engine intercepted it.
    // `.gf-header-filter-input` is retired; the inline floating-row cell's text
    // input is `.gf-floating-filter-cell input`.
    const filterInput = container.querySelector(
      '.gf-floating-filter-cell input'
    ) as HTMLInputElement;
    expect(filterInput).not.toBeNull();
    fireEvent.focus(filterInput);
    act(() => {
      fireEvent.keyDown(filterInput, { key: 'a', target: filterInput });
    });

    // The cell editor must NOT have opened (no editor input rendered inside the cell).
    const cellEditorInput = container.querySelector(
      '[data-row-index="0"][data-column-id="name"] .gf-cell input, ' +
        '[data-row-index="0"][data-column-id="name"] .gf-cell textarea'
    );
    expect(cellEditorInput).toBeNull();
    // No `onCellChange` should have fired — the keystroke went to the filter input,
    // not the cell.
    expect(onCellChange).not.toHaveBeenCalled();
  });

  it('typing on a focused cell wrapper still starts an edit (no regression)', () => {
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{ editing: { enabled: true, activation: ['typing'] } }}
        style={{ width: 400, height: 200 }}
      />
    );

    const cell = container.querySelector(
      '[data-row-index="0"][data-column-id="id"] .gf-cell'
    ) as HTMLElement;
    fireEvent.click(cell);
    // The cell wrapper itself is the active element (no input has focus). Typing
    // a character on it must trigger the existing `'typing'` activation path.
    act(() => {
      fireEvent.keyDown(cell, { key: 'x', target: cell });
    });
    const editorInput = container.querySelector(
      '[data-row-index="0"][data-column-id="id"] .gf-cell input, ' +
        '[data-row-index="0"][data-column-id="id"] .gf-cell textarea'
    );
    expect(editorInput).not.toBeNull();
  });

  it('cell editor input still responds to Escape', () => {
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{ editing: { enabled: true, activation: ['enter'] } }}
        style={{ width: 400, height: 200 }}
      />
    );
    const cell = container.querySelector(
      '[data-row-index="0"][data-column-id="name"] .gf-cell'
    ) as HTMLElement;
    fireEvent.click(cell);
    act(() => {
      fireEvent.keyDown(document, { key: 'Enter' });
    });
    // Editor input is now the active element; it lives inside `.gf-cell`.
    const editorInput = container.querySelector(
      '.gf-cell input, .gf-cell textarea'
    ) as HTMLInputElement;
    expect(editorInput).not.toBeNull();
    // Escape on the editor input must reach the engine handler (because the input
    // is INSIDE `.gf-cell`, the new guard does not skip it) and cancel.
    act(() => {
      fireEvent.keyDown(editorInput, { key: 'Escape', target: editorInput });
    });
    // Editor input is gone after cancel.
    const editorInputAfter = container.querySelector(
      '[data-row-index="0"][data-column-id="name"] .gf-cell input, ' +
        '[data-row-index="0"][data-column-id="name"] .gf-cell textarea'
    );
    expect(editorInputAfter).toBeNull();
  });
});
