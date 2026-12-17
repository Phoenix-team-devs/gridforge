/**
 * Integration tests — pinned header taller than the centre header at compact density
 * (Path 1: virtual rows + pinned).
 *
 * Test 2 (fixture F2).
 * Same assertions as test 1 in `Grid.pinnedHeaderDensity.test.tsx`. The harness (ResizeObserver
 * shim, `patchClientSize`, two 32ms waits) is copied from `origin/dev`
 * `Grid.columnVirtualization.path1.test.tsx`; its helpers are file-local, so they are copied, not
 * imported. A separate file keeps the shim scoped to Path 1.
 */
import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import React from 'react';
import { render, cleanup, act } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';

const savedResizeObserver = globalThis.ResizeObserver;

beforeAll(() => {
  // Each `observe` reports the element's size, or 900 x 400 when it is 0.
  globalThis.ResizeObserver = class ResizeObserver {
    constructor(private readonly callback: ResizeObserverCallback) {}
    observe(target: Element) {
      queueMicrotask(() => {
        const el = target as HTMLElement;
        let width = el.clientWidth || parseInt(el.style?.width || '0', 10) || 0;
        let height = el.clientHeight || parseInt(el.style?.height || '0', 10) || 0;
        if (width === 0) width = 900;
        if (height === 0) height = 400;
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

afterEach(() => {
  cleanup();
});

/** Patch `clientWidth` / `clientHeight` for elements matching `match`. Returns a teardown. */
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
    else delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
    if (ogCH) Object.defineProperty(HTMLElement.prototype, 'clientHeight', ogCH);
    else delete (HTMLElement.prototype as { clientHeight?: number }).clientHeight;
  };
}

const isCenterPane = (el: HTMLElement) => el.classList?.contains('gf-pane-center') === true;

interface Row {
  id: number;
  a: string;
  b: string;
  c: string;
}

// F2: F1's columns, 100 rows, row virtualization on.
const columns: GridColumn<Row>[] = [
  { id: 'a', accessorKey: 'a', header: 'A', size: 120, pinned: 'left', headerFilter: true },
  { id: 'b', accessorKey: 'b', header: 'B', size: 120, headerFilter: true },
  { id: 'c', accessorKey: 'c', header: 'C', size: 120, pinned: 'right', headerFilter: true },
];

const rows: Row[] = Array.from({ length: 100 }, (_, i) => ({
  id: i,
  a: `a${i}`,
  b: `b${i}`,
  c: `c${i}`,
}));

const TITLE_ROWS = '.gf-pane-header thead > tr:not(.gf-floating-filter-row)';

describe('pinned header rows (Path 1)', () => {
  it.each([
    ['compact', '32px'],
    ['standard', '40px'],
    ['comfortable', '52px'],
  ] as const)(
    'pinned title rows are exact-height flex rows at each density (Path 1): %s',
    async (density, height) => {
      const teardown = patchClientSize(isCenterPane, 900, 400);
      try {
        const { container } = render(
          <GridForge
            rows={rows}
            columns={columns}
            getCellValue={(r, cid) => (rows[r] as unknown as Record<string, unknown>)?.[cid]}
            onCellChange={() => {}}
            config={{ density, virtualization: { enabled: true } }}
            style={{ width: 1500, height: 400 }}
          />
        );
        await act(async () => {
          await new Promise<void>((r) => setTimeout(r, 32));
        });
        await act(async () => {
          await new Promise<void>((r) => setTimeout(r, 32));
        });

        // Path 1 proof: three panes; the centre mounts row 0 but not row 99.
        const left = container.querySelector('.gf-pane-left') as HTMLElement;
        const center = container.querySelector('.gf-pane-center') as HTMLElement;
        const right = container.querySelector('.gf-pane-right') as HTMLElement;
        expect(left).toBeTruthy();
        expect(center).toBeTruthy();
        expect(right).toBeTruthy();
        expect(
          center.querySelector('[data-row-index="0"][data-column-id][role="gridcell"]')
        ).toBeTruthy();
        expect(center.querySelector('[data-row-index="99"][role="gridcell"]')).toBeNull();

        const centerTitle = center.querySelector(
          '.gf-pane-header [role="none"][id]:not(.gf-floating-filter-row)'
        ) as HTMLElement;
        expect(centerTitle).toBeTruthy();
        expect(centerTitle.style.height).toBe(height);

        for (const pane of [left, right]) {
          const titleRows = Array.from(pane.querySelectorAll<HTMLElement>(TITLE_ROWS));
          expect(titleRows.length).toBeGreaterThan(0);
          for (const tr of titleRows) {
            expect(tr.tagName).toBe('TR');
            expect(tr.classList.contains('gf-header-title-row')).toBe(true);
            // The left pane's row is the accessible row; the right pane's part is owned by it.
            expect(tr.getAttribute('role')).toBe(pane === left ? 'row' : 'none');
            expect(tr.style.height).toBe(height);
            expect(tr.style.height).toBe(centerTitle.style.height);
          }
        }
      } finally {
        teardown();
      }
    }
  );
});
