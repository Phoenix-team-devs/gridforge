import { describe, it, expect, afterEach, vi } from 'vitest';
import React from 'react';
import { render, fireEvent, cleanup, act } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';

/**
 * Coverage for editor accessibility:
 *   - editor inputs (TextEditor / BooleanEditor / DateEditor) carry an `aria-label`
 *          reflecting the column header (or column id when header is a renderer).
 *   - Esc on an open editor restores DOM focus to the originating cell wrapper
 *          (not document.body), so subsequent keyboard navigation continues to work.
 */
afterEach(() => cleanup());

type Row = { id: number; name: string; flag: boolean };

const rows: Row[] = [
  { id: 1, name: 'A', flag: true },
  { id: 2, name: 'B', flag: false },
];

const getCellValue = (rowIndex: number, columnId: string) => (rows[rowIndex] as any)?.[columnId];

describe('Editor aria-label', () => {
  it('TextEditor input carries aria-label matching the column header', () => {
    const columns: GridColumn<Row>[] = [
      { id: 'name', accessorKey: 'name', header: 'Full Name', size: 120 },
    ];
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{ editing: { enabled: true, activation: ['enter'] } }}
      />
    );

    // Click the cell to focus, then press Enter to start edit.
    const cell = container.querySelector(
      '[data-row-index="0"][data-column-id="name"] .gf-cell'
    ) as HTMLElement;
    act(() => {
      fireEvent.mouseDown(cell, { button: 0, detail: 1 });
      fireEvent.click(cell);
    });
    act(() => {
      fireEvent.keyDown(document, { key: 'Enter' });
    });

    const input = container.querySelector(
      '[data-row-index="0"][data-column-id="name"] input[type="text"]'
    ) as HTMLInputElement | null;
    expect(input).not.toBeNull();
    expect(input!.getAttribute('aria-label')).toBe('Full Name');
  });

  it('BooleanEditor checkbox carries aria-label matching the column header', () => {
    const columns: GridColumn<Row>[] = [
      {
        id: 'flag',
        accessorKey: 'flag',
        header: 'Active',
        size: 80,
        meta: { format: { type: 'boolean' } },
      },
    ];
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{ editing: { enabled: true, activation: ['enter'] } }}
      />
    );

    const cell = container.querySelector(
      '[data-row-index="0"][data-column-id="flag"] .gf-cell'
    ) as HTMLElement;
    act(() => {
      fireEvent.mouseDown(cell, { button: 0, detail: 1 });
      fireEvent.click(cell);
    });
    act(() => {
      fireEvent.keyDown(document, { key: 'Enter' });
    });

    const input = container.querySelector(
      '[data-row-index="0"][data-column-id="flag"] input.gf-cell-boolean-checkbox'
    ) as HTMLInputElement | null;
    expect(input).not.toBeNull();
    expect(input!.getAttribute('aria-label')).toBe('Active');
  });

  it('falls back to column.id when column.header is not a string', () => {
    const columns: GridColumn<Row>[] = [
      {
        id: 'name',
        accessorKey: 'name',
        // ReactNode renderer — not a string.
        header: () => React.createElement('span', null, 'Custom'),
        size: 120,
      } as unknown as GridColumn<Row>,
    ];
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{ editing: { enabled: true, activation: ['enter'] } }}
      />
    );

    const cell = container.querySelector(
      '[data-row-index="0"][data-column-id="name"] .gf-cell'
    ) as HTMLElement;
    act(() => {
      fireEvent.mouseDown(cell, { button: 0, detail: 1 });
      fireEvent.click(cell);
    });
    act(() => {
      fireEvent.keyDown(document, { key: 'Enter' });
    });

    const input = container.querySelector(
      '[data-row-index="0"][data-column-id="name"] input[type="text"]'
    ) as HTMLInputElement | null;
    expect(input).not.toBeNull();
    expect(input!.getAttribute('aria-label')).toBe('name');
  });
});

describe('Esc focus restoration', () => {
  it('Esc on an open editor returns DOM focus to the cell wrapper (not document.body)', async () => {
    const columns: GridColumn<Row>[] = [
      { id: 'name', accessorKey: 'name', header: 'Full Name', size: 120 },
    ];
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{ editing: { enabled: true, activation: ['enter'] } }}
      />
    );

    const cell = container.querySelector(
      '[data-row-index="0"][data-column-id="name"] .gf-cell'
    ) as HTMLElement;
    act(() => {
      fireEvent.mouseDown(cell, { button: 0, detail: 1 });
      fireEvent.click(cell);
    });
    act(() => {
      fireEvent.keyDown(document, { key: 'Enter' });
    });

    // Editor open — focus is on the input.
    const input = container.querySelector(
      '[data-row-index="0"][data-column-id="name"] input[type="text"]'
    ) as HTMLInputElement | null;
    expect(input).not.toBeNull();

    // Esc cancels — focus must return to the cell wrapper, not body.
    act(() => {
      fireEvent.keyDown(document, { key: 'Escape' });
    });

    // `focusCellDom` queues the actual `.focus()` call inside `requestAnimationFrame`
    // (see `useCellFocusManager.ts`) — flush rAF + microtasks so the focus lands before
    // the assertion. jsdom's rAF resolves on the macrotask queue.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(document.activeElement, 'expected DOM focus to return to the cell after Esc — not body').toBe(cell);
  });
});
