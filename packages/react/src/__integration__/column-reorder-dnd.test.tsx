import { describe, it, expect, afterEach, vi } from 'vitest';
import React from 'react';
import { render, act, cleanup } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';
import {
  installRectMocksAuto,
  dispatchPointerDrag,
  getHeaderCell,
} from './test-utils/column-reorder-harness';

/**
 * Drag-and-drop UX across the four render paths (spec tests #28–#33).
 *
 * jsdom-limited: PointerEvent is not available; we dispatch MouseEvent with
 * `pointerdown` / `pointermove` / `pointerup` types and set clientX/clientY
 * via the constructor (mirrors `Grid.columnResize.test.tsx`).
 *
 * Pane and header rects are mocked via `installRectMocksAuto` from the
 * shared harness; the harness derives a coherent x-coordinate model from
 * the columns + pin configuration and covers every selector the reorder
 * hook's `getPaneRoot` resolver may reach (including the unified-scroll
 * fallback at `.gf-unified-scroll.gf-scrollable-section`).
 */

afterEach(() => {
  cleanup();
  document.body.style.cursor = '';
  document.body.style.userSelect = '';
});

interface Row {
  id: number;
  a: string;
  b: string;
  c: string;
}

const rows100: Row[] = Array.from({ length: 100 }, (_, i) => ({
  id: i + 1,
  a: `a${i}`,
  b: `b${i}`,
  c: `c${i}`,
}));
const rowsSmall: Row[] = [
  { id: 1, a: 'a1', b: 'b1', c: 'c1' },
  { id: 2, a: 'a2', b: 'b2', c: 'c2' },
];

const columns: GridColumn<Row>[] = [
  { id: 'a', accessorKey: 'a', header: 'A', size: 100 },
  { id: 'b', accessorKey: 'b', header: 'B', size: 100 },
  { id: 'c', accessorKey: 'c', header: 'C', size: 100 },
];

const getCellValue = (rowsArr: Row[]) => (rowIndex: number, columnId: string) => {
  const row = rowsArr[rowIndex];
  return row ? (row as Record<string, unknown>)[columnId] : undefined;
};

describe('column-reorder-dnd', () => {
  it('Path 1 (Virtual + pinned) drag commits new order', () => {
    const onColumnOrderChanged = vi.fn();
    const { container } = render(
      <GridForge
        rows={rows100}
        columns={columns}
        getCellValue={getCellValue(rows100)}
        onCellChange={() => {}}
        onColumnOrderChanged={onColumnOrderChanged}
        config={{
          columnReorder: { enabled: true },
          pinnedColumns: { left: ['a'] },
          virtualization: { enabled: true }, layout: { rowHeight: 32 },
        }}
        style={{ width: 500, height: 200 }}
      />
    );
    installRectMocksAuto(container, { columns, leftPinned: ['a'] });
    // Drag 'b' past 'c': center has [b, c] with rects b=[0,100], c=[100,200];
    // clientX=250 is past c's right edge so the drop resolves to "after c".
    dispatchPointerDrag(container, 'b', 250, { act });
    expect(onColumnOrderChanged).toHaveBeenCalledTimes(1);
  });

  it('Path 2 (Virtual, no pinned) drag commits new order', () => {
    const onColumnOrderChanged = vi.fn();
    const { container } = render(
      <GridForge
        rows={rows100}
        columns={columns}
        getCellValue={getCellValue(rows100)}
        onCellChange={() => {}}
        onColumnOrderChanged={onColumnOrderChanged}
        config={{
          columnReorder: { enabled: true },
          virtualization: { enabled: true }, layout: { rowHeight: 32 },
        }}
        style={{ width: 500, height: 200 }}
      />
    );
    installRectMocksAuto(container, { columns });
    // No pinned columns; pane root for center falls through to
    // `.gf-unified-scroll.gf-scrollable-section` (the harness mocks this).
    dispatchPointerDrag(container, 'a', 250, { act });
    expect(onColumnOrderChanged).toHaveBeenCalledTimes(1);
  });

  it('Path 3 (Non-virtual, no pinned) drag commits new order', () => {
    const onColumnOrderChanged = vi.fn();
    const { container } = render(
      <GridForge
        rows={rowsSmall}
        columns={columns}
        getCellValue={getCellValue(rowsSmall)}
        onCellChange={() => {}}
        onColumnOrderChanged={onColumnOrderChanged}
        config={{ columnReorder: { enabled: true } }}
        style={{ width: 500, height: 200 }}
      />
    );
    installRectMocksAuto(container, { columns });
    dispatchPointerDrag(container, 'a', 250, { act });
    expect(onColumnOrderChanged).toHaveBeenCalledTimes(1);
  });

  it('Path 4 (Non-virtual + pinned) drag commits new order', () => {
    const onColumnOrderChanged = vi.fn();
    const { container } = render(
      <GridForge
        rows={rowsSmall}
        columns={columns}
        getCellValue={getCellValue(rowsSmall)}
        onCellChange={() => {}}
        onColumnOrderChanged={onColumnOrderChanged}
        config={{
          columnReorder: { enabled: true },
          pinnedColumns: { left: ['a'] },
        }}
        style={{ width: 500, height: 200 }}
      />
    );
    installRectMocksAuto(container, { columns, leftPinned: ['a'] });
    dispatchPointerDrag(container, 'b', 250, { act });
    expect(onColumnOrderChanged).toHaveBeenCalledTimes(1);
  });

  it('ESC during drag cancels and reverts', () => {
    const onColumnOrderChanged = vi.fn();
    const { container } = render(
      <GridForge
        rows={rowsSmall}
        columns={columns}
        getCellValue={getCellValue(rowsSmall)}
        onCellChange={() => {}}
        onColumnOrderChanged={onColumnOrderChanged}
        config={{ columnReorder: { enabled: true } }}
        style={{ width: 500, height: 200 }}
      />
    );
    installRectMocksAuto(container, { columns });
    const sourceEl = getHeaderCell(container, 'a');
    const startX = (sourceEl.getBoundingClientRect().left + sourceEl.getBoundingClientRect().right) / 2;
    act(() => {
      sourceEl.dispatchEvent(
        new MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: startX, clientY: 5 })
      );
    });
    act(() => {
      document.dispatchEvent(
        new MouseEvent('pointermove', { bubbles: true, clientX: 250, clientY: 5 })
      );
    });
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    // The drag was cancelled: no callback fired; body cursor reset.
    expect(onColumnOrderChanged).not.toHaveBeenCalled();
    expect(document.body.style.cursor).toBe('');
  });

  it('auto-scroll fires near pane edges', () => {
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 0 as any);
    const { container } = render(
      <GridForge
        rows={rows100}
        columns={columns}
        getCellValue={getCellValue(rows100)}
        onCellChange={() => {}}
        config={{
          columnReorder: { enabled: true },
          virtualization: { enabled: true }, layout: { rowHeight: 32 },
        }}
        style={{ width: 500, height: 200 }}
      />
    );
    installRectMocksAuto(container, { columns });
    // The hook's auto-scroll consults `getCenterScrollContainer()` which
    // resolves to `.gf-unified-scroll.gf-scrollable-section` in Path 2 (no
    // pinned columns, virtualized). Pin its rect to [0, 200] so the pointer
    // at clientX=195 lies 5px from the right edge (inside the 30px trigger zone).
    const selectors = ['.gf-unified-scroll', '.gf-scrollable-section', '.gf-pane-center'];
    for (const sel of selectors) {
      container.querySelectorAll<HTMLElement>(sel).forEach((el) => {
        (el as unknown as { getBoundingClientRect: () => DOMRect }).getBoundingClientRect = () =>
          ({
            left: 0, right: 200, width: 200,
            top: 0, bottom: 200, height: 200,
            x: 0, y: 0, toJSON: () => ({}),
          }) as DOMRect;
      });
    }
    const sourceEl = getHeaderCell(container, 'a');
    // Promote drag.
    act(() => {
      sourceEl.dispatchEvent(
        new MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 50, clientY: 5 })
      );
    });
    act(() => {
      document.dispatchEvent(
        new MouseEvent('pointermove', { bubbles: true, clientX: 60, clientY: 5 })
      );
    });
    // Move near the right edge of the 200-wide center.
    act(() => {
      document.dispatchEvent(
        new MouseEvent('pointermove', { bubbles: true, clientX: 195, clientY: 5 })
      );
    });
    // requestAnimationFrame is called once auto-scroll starts.
    expect(rafSpy).toHaveBeenCalled();
    // Cleanup.
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    rafSpy.mockRestore();
  });
});
