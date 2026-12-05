import { describe, it, expect, afterEach } from 'vitest';
import React from 'react';
import { render, fireEvent, cleanup, act } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';

/**
 * Coverage for keyboard column resize via `Alt+Left` / `Alt+Right`
 * on the focused cell's column. Pointer-target alternative for the narrow 8px drag
 * handle (WCAG 2.5.8 Equivalent exception).
 */
afterEach(() => cleanup());

type Row = { id: number; name: string };

const rows: Row[] = [
  { id: 1, name: 'A' },
  { id: 2, name: 'B' },
];

function focusCell(container: HTMLElement, rowIndex: number, columnId: string) {
  const cell = container.querySelector(
    `[data-row-index="${rowIndex}"][data-column-id="${columnId}"] .gf-cell`
  ) as HTMLElement;
  act(() => {
    fireEvent.mouseDown(cell, { button: 0, detail: 1 });
    fireEvent.click(cell);
  });
  return cell;
}

function getColumnHeaderWidth(container: HTMLElement, columnId: string): number {
  const header = container.querySelector(
    `[data-column-id="${columnId}"]`
  ) as HTMLElement | null;
  if (!header) return -1;
  // Read the inline width style — set by useColumnPipeline → applyColumnWidthOverrides
  // → table-column size. The first matching `[data-column-id]` is the header cell wrapper.
  const widthStyle = header.style.width;
  const match = widthStyle.match(/(\d+)/);
  return match ? parseInt(match[1], 10) : -1;
}

describe('Keyboard column resize — Alt+Left/Right', () => {
  it('Alt+Right widens the focused column by 8px', () => {
    const columns: GridColumn<Row>[] = [
      { id: 'id', accessorKey: 'id', header: 'ID', size: 100 },
      { id: 'name', accessorKey: 'name', header: 'Name', size: 150 },
    ];
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={(rowIndex, columnId) => (rows[rowIndex] as any)?.[columnId]}
        onCellChange={() => {}}
      />
    );
    focusCell(container, 0, 'name');
    const before = getColumnHeaderWidth(container, 'name');
    expect(before).toBe(150);

    act(() => {
      fireEvent.keyDown(document, { key: 'ArrowRight', altKey: true });
    });

    const after = getColumnHeaderWidth(container, 'name');
    expect(after).toBe(158);
  });

  it('Alt+Left narrows the focused column by 8px', () => {
    const columns: GridColumn<Row>[] = [
      { id: 'id', accessorKey: 'id', header: 'ID', size: 100 },
      { id: 'name', accessorKey: 'name', header: 'Name', size: 150 },
    ];
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={(rowIndex, columnId) => (rows[rowIndex] as any)?.[columnId]}
        onCellChange={() => {}}
      />
    );
    focusCell(container, 0, 'name');

    act(() => {
      fireEvent.keyDown(document, { key: 'ArrowLeft', altKey: true });
    });

    const after = getColumnHeaderWidth(container, 'name');
    expect(after).toBe(142);
  });

  it('multiple Alt+Right keypresses accumulate', () => {
    const columns: GridColumn<Row>[] = [
      { id: 'name', accessorKey: 'name', header: 'Name', size: 150 },
    ];
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={(rowIndex, columnId) => (rows[rowIndex] as any)?.[columnId]}
        onCellChange={() => {}}
      />
    );
    focusCell(container, 0, 'name');

    for (let i = 0; i < 3; i++) {
      act(() => {
        fireEvent.keyDown(document, { key: 'ArrowRight', altKey: true });
      });
    }

    expect(getColumnHeaderWidth(container, 'name')).toBe(150 + 3 * 8);
  });

  it('clamps at the minimum width (default 40px)', () => {
    const columns: GridColumn<Row>[] = [
      { id: 'name', accessorKey: 'name', header: 'Name', size: 50 },
    ];
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={(rowIndex, columnId) => (rows[rowIndex] as any)?.[columnId]}
        onCellChange={() => {}}
      />
    );
    focusCell(container, 0, 'name');

    // Press Alt+Left repeatedly. Width should clamp at 40 (default min).
    for (let i = 0; i < 5; i++) {
      act(() => {
        fireEvent.keyDown(document, { key: 'ArrowLeft', altKey: true });
      });
    }

    expect(getColumnHeaderWidth(container, 'name')).toBe(40);
  });

  it('respects column.maxSize as upper bound', () => {
    const columns: GridColumn<Row>[] = [
      { id: 'name', accessorKey: 'name', header: 'Name', size: 100, maxSize: 110 } as GridColumn<Row>,
    ];
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={(rowIndex, columnId) => (rows[rowIndex] as any)?.[columnId]}
        onCellChange={() => {}}
      />
    );
    focusCell(container, 0, 'name');

    // Width 100 → 108 → clamped at 110, then no further change.
    act(() => {
      fireEvent.keyDown(document, { key: 'ArrowRight', altKey: true });
    });
    expect(getColumnHeaderWidth(container, 'name')).toBe(108);

    act(() => {
      fireEvent.keyDown(document, { key: 'ArrowRight', altKey: true });
    });
    expect(getColumnHeaderWidth(container, 'name')).toBe(110);

    act(() => {
      fireEvent.keyDown(document, { key: 'ArrowRight', altKey: true });
    });
    expect(getColumnHeaderWidth(container, 'name')).toBe(110); // unchanged at max
  });

  it('Alt+Right with no modifier conflicts (Shift / Ctrl) — only plain Alt fires resize', () => {
    const columns: GridColumn<Row>[] = [
      { id: 'name', accessorKey: 'name', header: 'Name', size: 150 },
    ];
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={(rowIndex, columnId) => (rows[rowIndex] as any)?.[columnId]}
        onCellChange={() => {}}
      />
    );
    focusCell(container, 0, 'name');

    // Shift+Alt+Right should NOT resize (modifier combination excluded).
    act(() => {
      fireEvent.keyDown(document, { key: 'ArrowRight', altKey: true, shiftKey: true });
    });
    expect(getColumnHeaderWidth(container, 'name')).toBe(150);

    // Ctrl+Alt+Right should NOT resize.
    act(() => {
      fireEvent.keyDown(document, { key: 'ArrowRight', altKey: true, ctrlKey: true });
    });
    expect(getColumnHeaderWidth(container, 'name')).toBe(150);

    // Plain Alt+Right resizes.
    act(() => {
      fireEvent.keyDown(document, { key: 'ArrowRight', altKey: true });
    });
    expect(getColumnHeaderWidth(container, 'name')).toBe(158);
  });

  it('does NOT navigate cells (the Arrow handler is suppressed)', () => {
    const columns: GridColumn<Row>[] = [
      { id: 'id', accessorKey: 'id', header: 'ID', size: 100 },
      { id: 'name', accessorKey: 'name', header: 'Name', size: 150 },
    ];
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={(rowIndex, columnId) => (rows[rowIndex] as any)?.[columnId]}
        onCellChange={() => {}}
      />
    );
    focusCell(container, 0, 'id');

    act(() => {
      fireEvent.keyDown(document, { key: 'ArrowRight', altKey: true });
    });

    // Focus stays on (0, id) — Alt+Right resizes, doesn't navigate.
    const focused = container.querySelector(
      '[data-row-index="0"][data-column-id="id"] .gf-cell.gf-cell-focused'
    );
    expect(focused).not.toBeNull();
  });
});
