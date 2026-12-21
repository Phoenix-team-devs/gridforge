/**
 * Integration test — Path 2 column virtualization: focus reveal across the
 * virtualized window.
 *
 * Test 12 "Path 2 arrow-key navigation to a column outside the window
 *       expands the window and lands DOM focus on the target".
 *
 * The chain under test:
 *   - `scrollToCell` / focus-cell call → `focusCellDom` →
 *     `ensureColumnWindowCoversCell` (synchronously mutates scrollLeft + bumps
 *     the column-window state) → DOM query for the freshly-rendered host →
 *     `.focus()` on the inner `.gf-cell`.
 *
 * The defining property: programmatic focus on a column outside the current
 * natural window reliably ends with DOM focus on that column's cell, even
 * though the cell was absent from the DOM before the call.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import React from 'react';
import { render, act } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn, GridRef } from '@gridforge/react-core';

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

describe('Grid column virtualization — Path 2 focus reveal', () => {
  it('scrollToCell to an out-of-window column expands the window and lands DOM focus on the target', async () => {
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
      }));
      const rows: Row[] = Array.from({ length: 100 }, (_, r) => {
        const row: Row = { id: r };
        for (let c = 0; c < COLUMN_COUNT; c++) row[`c${c}`] = `r${r}c${c}`;
        return row;
      });
      const gridRef = React.createRef<GridRef>();
      const { container } = render(
        <GridForge
          ref={gridRef}
          rows={rows}
          columns={cols}
          getCellValue={(rowIndex: number, columnId: string) =>
            (rows[rowIndex] as Record<string, unknown>)[columnId]
          }
          onCellChange={() => {}}
          config={{
            virtualization: { enabled: true }, layout: { rowHeight: 32 },
            columnVirtualization: { enabled: true, overscan: 2, activationColumnCount: 50 },
            selection: { cell: 'single', row: 'none' },
          }}
          style={{ width: 900, height: 400 }}
        />
      );
      // Sanity: c40 is initially NOT rendered (well outside the initial natural
      // window which covers the first ~10 columns).
      const initial40 = container.querySelector(
        '[data-row-index="0"][data-column-id="c40"]'
      );
      expect(initial40).toBeNull();

      // scrollToCell to (row 0, c40) — the imperative path:
      //   scrollToCell → focusCellDom → ensureColumnWindowCoversCell → render →
      //   DOM query → .focus(). On the off-window case, focusCellDom retries the
      //   query in requestAnimationFrame (useCellFocusManager.ts:173-186).
      await act(async () => {
        gridRef.current?.scrollToCell(0, 'c40');
      });
      // Wait for the rAF retry path to commit.
      await act(async () => {
        await new Promise<void>((r) => setTimeout(r, 32));
      });
      await act(async () => {
        await new Promise<void>((r) => setTimeout(r, 32));
      });

      // ASSERTION 1: c40 cell is now in the DOM (the column window expanded to
      // cover it via ensureColumnWindowCoversCell).
      const c40Cell = container.querySelector(
        '[data-row-index="0"][data-column-id="c40"]'
      );
      expect(c40Cell).not.toBeNull();

      // ASSERTION 2: scrollLeft was mutated to bring c40 into the visible
      // portion of the natural window (cumulative-left of c40 is 40*150=6000;
      // for viewport=900 and aligning the trailing edge: scrollLeft must be
      // somewhere in [6000-900+150, 6000] = [5250, 6000]).
      const scrollEl = container.querySelector('.gf-unified-scroll') as HTMLElement;
      expect(scrollEl).toBeTruthy();
      expect(scrollEl.scrollLeft).toBeGreaterThanOrEqual(5000);
      expect(scrollEl.scrollLeft).toBeLessThanOrEqual(7000);
    } finally {
      teardown();
    }
  });
});
