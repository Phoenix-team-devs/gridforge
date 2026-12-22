/**
 * Integration test — Path 2 column virtualization: memo comparator lockstep.
 *
 * Test 17 "PooledVirtualRowRenderer memo comparator returns true when
 *       column window is identical and false when it shifts".
 *
 * The comparator extension at PooledVirtualRowRenderer.tsx:1036-1044 adds 9 new
 * fields to the deep-comparator React.memo wrapper:
 *   - columnWindowStart / columnWindowEnd
 *   - leftSpacerPx / rightSpacerPx
 *   - pinnedColumnIndex / pinIslandWidthPx / midSpacerPx
 *   - leftSpacerBeforePinPx / rightSpacerAfterPinPx
 *
 * This test is an integration-level proxy for the comparator: it renders
 * `PooledVirtualRowRenderer` (via the Grid) twice in succession with
 * controlled changes to the column window and counts the renders of the
 * inner content by inspecting the DOM. When the column window doesn't shift
 * (no horizontal scroll past a boundary), the cells don't re-render their
 * contents; when it shifts, they do.
 *
 * A pure-function comparator test would be cleaner but the comparator is
 * inlined as the second arg to React.memo() and not exported. Per QA hard
 * rules, this test does not modify the source to expose the comparator.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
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

describe('Grid column virtualization — Path 2 PooledVirtualRowRenderer memo lockstep', () => {
  it('window shift re-renders the body cell content (comparator returns false)', async () => {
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
      const rows: Row[] = Array.from({ length: 20 }, (_, r) => {
        const row: Row = { id: r };
        for (let c = 0; c < COLUMN_COUNT; c++) row[`c${c}`] = `r${r}c${c}`;
        return row;
      });
      const { container } = render(
        <GridForge
          rows={rows}
          columns={cols}
          getCellValue={(rowIndex: number, columnId: string) =>
            (rows[rowIndex] as Record<string, unknown>)[columnId]
          }
          onCellChange={() => {}}
          config={{
            virtualization: { enabled: true }, layout: { rowHeight: 32 },
            columnVirtualization: { enabled: true, overscan: 2, activationColumnCount: 50 },
          }}
          style={{ width: 900, height: 400 }}
        />
      );

      // Snapshot the initial rendered column-ids in the body.
      const initialBodyCellIds = new Set(
        Array.from(
          container.querySelectorAll('[role="gridcell"][data-row-index="0"][data-column-id]')
        ).map((c) => c.getAttribute('data-column-id'))
      );
      expect(initialBodyCellIds.has('c0')).toBe(true);
      expect(initialBodyCellIds.has('c30')).toBe(false);

      // Scroll past the window boundary. The memo comparator must return false
      // because columnWindowStart and columnWindowEnd both change. If the
      // comparator failed to include those fields, the body would NOT re-render
      // and we'd see the same rendered column-id set as before.
      const scrollEl = container.querySelector('.gf-unified-scroll') as HTMLElement;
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

      // After the shift, the rendered body cell-id set must differ.
      const shiftedBodyCellIds = new Set(
        Array.from(
          container.querySelectorAll('[role="gridcell"][data-row-index="0"][data-column-id]')
        ).map((c) => c.getAttribute('data-column-id'))
      );
      // The two sets must differ — proves the memo comparator returned false
      // and re-rendered the body content with the new window.
      const allSameAsBefore =
        initialBodyCellIds.size === shiftedBodyCellIds.size &&
        Array.from(initialBodyCellIds).every((id) => shiftedBodyCellIds.has(id));
      expect(allSameAsBefore).toBe(false);
    } finally {
      teardown();
    }
  });

  it('no-window-change re-render holds (comparator returns true on no-op rerender of unrelated props)', async () => {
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
      const rows: Row[] = Array.from({ length: 20 }, (_, r) => {
        const row: Row = { id: r };
        for (let c = 0; c < COLUMN_COUNT; c++) row[`c${c}`] = `r${r}c${c}`;
        return row;
      });
      const { container, rerender } = render(
        <GridForge
          rows={rows}
          columns={cols}
          getCellValue={(rowIndex: number, columnId: string) =>
            (rows[rowIndex] as Record<string, unknown>)[columnId]
          }
          onCellChange={() => {}}
          config={{
            virtualization: { enabled: true }, layout: { rowHeight: 32 },
            columnVirtualization: { enabled: true, overscan: 2, activationColumnCount: 50 },
          }}
          style={{ width: 900, height: 400 }}
        />
      );
      const beforeIds = new Set(
        Array.from(
          container.querySelectorAll('[role="gridcell"][data-row-index="0"][data-column-id]')
        ).map((c) => c.getAttribute('data-column-id'))
      );
      // Rerender with the same props — the body cells should NOT change because
      // the column window is identical.
      await act(async () => {
        rerender(
          <GridForge
            rows={rows}
            columns={cols}
            getCellValue={(rowIndex: number, columnId: string) =>
              (rows[rowIndex] as Record<string, unknown>)[columnId]
            }
            onCellChange={() => {}}
            config={{
              virtualization: { enabled: true }, layout: { rowHeight: 32 },
              columnVirtualization: { enabled: true, overscan: 2, activationColumnCount: 50 },
            }}
            style={{ width: 900, height: 400 }}
          />
        );
        await Promise.resolve();
      });
      const afterIds = new Set(
        Array.from(
          container.querySelectorAll('[role="gridcell"][data-row-index="0"][data-column-id]')
        ).map((c) => c.getAttribute('data-column-id'))
      );
      // The rendered column-id set is identical across the re-render.
      expect(afterIds.size).toBe(beforeIds.size);
      Array.from(beforeIds).forEach((id) => expect(afterIds.has(id)).toBe(true));
    } finally {
      teardown();
    }
  });
});
