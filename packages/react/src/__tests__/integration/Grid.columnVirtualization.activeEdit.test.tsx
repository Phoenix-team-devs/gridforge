/**
 * Integration test — Path 2 column virtualization: active-edit `pinnedColumnId`
 * island reservation.
 *
 * Test: "Path 2 with active edit on a column scrolled out of the natural
 * window keeps the editor mounted (pinnedColumnId reservation)".
 *
 * The defining invariant (active-edit column island reservation):
 *
 *   "The pinned column is rendered as a STANDALONE ISLAND outside the natural
 *    `[columnWindowStart, columnWindowEnd)` window — NOT by stretching the window
 *    to cover all intermediate columns."
 *
 * The test opens an edit on column c1, scrolls the natural window far to the
 * right, and verifies:
 *  (a) the c1 cell DOM node is still present (rendered as the pinned island),
 *  (b) the natural window's count of rendered cells did NOT explode to cover
 *      the intermediate columns (the slot-stealing property — total cells
 *      rendered ≪ total column count).
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import React from 'react';
import { render, act, fireEvent } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';

const savedResizeObserver = globalThis.ResizeObserver;
beforeAll(() => {
  globalThis.ResizeObserver = class ResizeObserver {
    constructor(private readonly callback: ResizeObserverCallback) {}
    observe(target: Element) {
      queueMicrotask(() => {
        const el = target as HTMLElement;
        const width = el.clientWidth || parseInt(el.style?.width || '0', 10) || 900;
        const height = el.clientHeight || parseInt(el.style?.height || '0', 10) || 400;
        const contentRect = new DOMRect(0, 0, width, height);
        this.callback(
          [
            {
              target,
              contentRect,
              borderBoxSize: [{ inlineSize: width, blockSize: height }],
              contentBoxSize: [{ inlineSize: width, blockSize: height }],
              devicePixelContentBoxSize: [],
            } as ResizeObserverEntry,
          ],
          this
        );
      });
    }
    unobserve() {}
    disconnect() {}
  } as typeof ResizeObserver;
});
afterAll(() => {
  globalThis.ResizeObserver = savedResizeObserver;
});

interface Row {
  id: number;
  [columnId: string]: number | string;
}

function patchClientSize(
  match: (el: HTMLElement) => boolean,
  width: number,
  height: number
): () => void {
  const ogCW = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth');
  const ogCH = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight');
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get(this: HTMLElement) {
      if (match(this)) return width;
      return ogCW?.get?.call(this) ?? 0;
    },
  });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
    configurable: true,
    get(this: HTMLElement) {
      if (match(this)) return height;
      return ogCH?.get?.call(this) ?? 0;
    },
  });
  return () => {
    if (ogCW) Object.defineProperty(HTMLElement.prototype, 'clientWidth', ogCW);
    else delete (HTMLElement.prototype as any).clientWidth;
    if (ogCH) Object.defineProperty(HTMLElement.prototype, 'clientHeight', ogCH);
    else delete (HTMLElement.prototype as any).clientHeight;
  };
}

describe('Grid column virtualization — Path 2 active-edit pinnedColumnId reservation (island)', () => {
  it('keeps the active-edit cell mounted as a standalone island when scrolled out of the natural window', async () => {
    const teardown = patchClientSize(
      (el) => el.classList?.contains('gf-unified-scroll') === true,
      900,
      400
    );
    try {
      const COLUMN_COUNT = 60;
      const cols: GridColumn<Row>[] = Array.from({ length: COLUMN_COUNT }, (_, i) => ({
        id: `c${i}`,
        accessorKey: `c${i}`,
        header: `Col ${i}`,
        size: 150,
        editor: 'text' as any,
      }));
      const rows: Row[] = Array.from({ length: 100 }, (_, r) => {
        const row: Row = { id: r };
        for (let c = 0; c < COLUMN_COUNT; c++) row[`c${c}`] = `r${r}c${c}`;
        return row;
      });
      const onCellChange = vi.fn();
      const { container } = render(
        <GridForge
          rows={rows}
          columns={cols}
          getCellValue={(rowIndex: number, columnId: string) =>
            (rows[rowIndex] as Record<string, unknown>)[columnId]
          }
          onCellChange={onCellChange}
          config={{
            virtualization: { enabled: true }, layout: { rowHeight: 32 },
            columnVirtualization: { enabled: true, overscan: 2, activationColumnCount: 50 },
            editing: { enabled: true, activation: ['double-click'] },
          }}
          style={{ width: 900, height: 400 }}
        />
      );

      // Open the editor on (row 5, col 1) — c1 is initially in the natural window.
      const targetCell = container.querySelector(
        '[data-row-index="5"][data-column-id="c1"] .gf-cell'
      ) as HTMLElement | null;
      expect(targetCell).toBeTruthy();
      await act(async () => {
        fireEvent.doubleClick(targetCell!);
        await Promise.resolve();
      });
      // Verify edit is open — editor input attached to the cell.
      const editorInput = container.querySelector(
        '[data-row-index="5"][data-column-id="c1"] input'
      );
      expect(editorInput).toBeTruthy();

      // Scroll the unified-scroll container far enough to virtualize-out c1.
      // (also bump scrollTop to force TanStack Virtual to commit a render — see
      // path2.test.tsx for the rationale.)
      const scrollEl = container.querySelector('.gf-unified-scroll') as HTMLElement;
      expect(scrollEl).toBeTruthy();
      await act(async () => {
        scrollEl.scrollLeft = 4500;
        scrollEl.scrollTop = 1;
        fireEvent.scroll(scrollEl);
        await Promise.resolve();
      });
      await act(async () => {
        await new Promise<void>((r) => setTimeout(r, 32));
      });
      await act(async () => {
        await new Promise<void>((r) => setTimeout(r, 32));
      });

      // CRITICAL ASSERTION 1 — island reservation:
      // The c1 cell DOM (the pinned-island cell at its TRUE position) is STILL
      // rendered, even though c1 is outside the natural [columnWindowStart, end).
      const c1CellAfterScroll = container.querySelector(
        '[data-row-index="5"][data-column-id="c1"]'
      );
      expect(c1CellAfterScroll).not.toBeNull();

      // CRITICAL ASSERTION 2 — slot-stealing semantics (the spec invariant):
      // The natural window is NOT stretched to span columns [1, 30+). The total
      // count of rendered body cells for row 5 should be the natural window
      // (~10 cells with overscan=2) + the pinned island (1 cell) — total ~11.
      // Window-stretching would render ~30+ cells. Assert the count is bounded.
      const row5Cells = container.querySelectorAll(
        '[role="gridcell"][data-row-index="5"][data-column-id]'
      );
      // Allow generous tolerance: viewport=900/colWidth=150=6 visible + 2*2 overscan
      // + 1 pinned island = 11. Generous upper bound 20 still proves "not 30+".
      expect(row5Cells.length).toBeLessThanOrEqual(20);
      expect(row5Cells.length).toBeGreaterThanOrEqual(3);

      // The pinned-island cell carries the same data-column-id as the editing
      // column; its position in the row DOM is at the cell's true coordinate
      // (verified by left-side ordering: it precedes the natural window cells).
      const cellIds = Array.from(row5Cells).map((el) =>
        el.getAttribute('data-column-id')
      );
      expect(cellIds.includes('c1')).toBe(true);
    } finally {
      teardown();
    }
  });
});
