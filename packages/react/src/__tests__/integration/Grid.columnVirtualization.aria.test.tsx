/**
 * Integration tests — Path 2 column virtualization: ARIA grid invariants.
 *
 * Tests: test 15 "aria-colindex on each rendered cell equals its index in the
 *       full visible-column sequence (1-indexed)" and test 16 "aria-colcount
 *       on the grid element equals total visible-column count, NOT rendered
 *       count".
 * Constraint: "ARIA grid roles preserved … `aria-colindex` MUST reflect the
 *       column's position in the full visible-column sequence
 *       (`globalColumnIndexById`), not its position in the rendered window."
 *
 * NOTE — these two ARIA invariants are also lightly covered by
 * `Grid.columnVirtualization.path2.test.tsx` (tests 15 and 16). This file
 * separates the ARIA checks into a dedicated spec to give a stable target for
 * a future axe-core sweep (deferred).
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

describe('Grid column virtualization — Path 2 ARIA invariants', () => {
  it('aria-colindex on each rendered cell equals its index in the FULL visible-column sequence (1-indexed)', async () => {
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

      // Scroll right so the rendered window covers columns ~[20, 26+overscan).
      const scrollEl = container.querySelector('.gf-unified-scroll') as HTMLElement;
      await act(async () => {
        scrollEl.scrollLeft = 3000;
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

      // For each rendered body cell with a parseable `c{idx}` data-column-id,
      // verify aria-colindex === colIndex + 1 (1-indexed against the FULL
      // visible-column sequence, NOT the rendered-window index).
      const cells = container.querySelectorAll(
        '[role="gridcell"][data-column-id][aria-colindex]'
      );
      let verifiedHighIndex = false;
      cells.forEach((cell) => {
        const cid = cell.getAttribute('data-column-id') ?? '';
        const m = /^c(\d+)$/.exec(cid);
        if (!m) return;
        const expected = parseInt(m[1], 10) + 1;
        const actual = parseInt(cell.getAttribute('aria-colindex') ?? '', 10);
        expect(actual).toBe(expected);
        if (actual >= 20) verifiedHighIndex = true;
      });
      // The defining anti-pattern guard: cells at scroll position 20+ MUST
      // carry aria-colindex 21+ — NOT aria-colindex 1+ (which would be the
      // index within the rendered window, the bug this assertion guards
      // against).
      expect(verifiedHighIndex).toBe(true);
    } finally {
      teardown();
    }
  });

  it('aria-colcount on the grid element equals the total visible-column count, NOT the rendered count', async () => {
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

      const root = container.querySelector('[role="grid"]');
      // 60 columns total — aria-colcount must equal 60.
      expect(root?.getAttribute('aria-colcount')).toBe('60');
      // Sanity: rendered count is much less than 60.
      const renderedHeaders = container.querySelectorAll(
        '.gf-unified-header [role="columnheader"][data-column-id]'
      );
      expect(renderedHeaders.length).toBeLessThan(60);

      // After horizontal scroll, aria-colcount STAYS 60 (it is the FULL count,
      // never the rendered count).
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
      expect(root?.getAttribute('aria-colcount')).toBe('60');
    } finally {
      teardown();
    }
  });
});
