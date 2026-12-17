/**
 * Integration tests — Path 3 column virtualization (non-virtual rows, no pinned columns).
 *
 * Path 3 conditions: `config.virtualization.enabled: false` AND no `pinned: 'left' | 'right'`
 * columns. The `NonVirtualRowRenderer` body now mirrors the slot-pool body iteration
 * already shipped on `PooledVirtualRowRenderer` (Path 2). `UnifiedScrollLayout`
 * forwards the same column-window/spacer/island/shared-pool props to both renderers.
 *
 * Activation gate (per spec §Implementation Contract): the slot-pool path is used
 * ONLY when the caller passes `columnSlotCount`. The Path 4 `PinnedPaneLayout`
 * consumer does NOT yet wire column-virt and leaves that prop undefined, so
 * `NonVirtualRowRenderer` falls back to the pre-v1 `display: flex` direct
 * iteration there. `UnifiedScrollLayout` (the Path 3 caller) always forwards
 * `columnSlotCount`, so the slot-pool path is active for every Path 3 mount
 * regardless of the `enabled` flag — when `enabled: false`, the hook's
 * degenerate full window means `slotCount == columnCount` and every column is
 * still rendered. The fourth test below verifies the count invariant for the
 * default-off scenario.
 *
 * jsdom does not lay out elements; `clientWidth` / `clientHeight` are 0 by default.
 * Tests that exercise the column-window math patch those properties on the
 * unified-scroll container so the hook produces a deterministic window.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import React from 'react';
import { render, act, fireEvent } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';
import { measureAlignment } from './columnWindowAlignment';

const savedResizeObserver = globalThis.ResizeObserver;

beforeAll(() => {
  // ResizeObserver shim — mirrors the Path 2 file so `useElementSize` reports
  // non-zero dimensions for the scroll container in jsdom.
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

// ---------------------------------------------------------------------------
// Helpers (mirror Grid.columnVirtualization.path2.test.tsx)
// ---------------------------------------------------------------------------

interface Row {
  id: number;
  [columnId: string]: number | string;
}

/** Build N columns of `sizePx`px each, ids `c0`..`cN-1`. */
function makeColumns(n: number, sizePx = 150): GridColumn<Row>[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `c${i}`,
    accessorKey: `c${i}`,
    header: `Col ${i}`,
    size: sizePx,
  }));
}

function makeRows(rowCount: number, columnCount: number): Row[] {
  return Array.from({ length: rowCount }, (_, r) => {
    const row: Row = { id: r };
    for (let c = 0; c < columnCount; c++) row[`c${c}`] = `r${r}c${c}`;
    return row;
  });
}

/**
 * Patch `HTMLElement.prototype.clientWidth` / `clientHeight` to return a fixed
 * value for elements matching a CSS selector predicate. Tests use this to give
 * the unified-scroll container a measured viewport width so the column-window
 * hook can derive a window. Returns a teardown function.
 */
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

const isUnifiedScroll = (el: HTMLElement) => el.classList?.contains('gf-unified-scroll') === true;

const getCellValue = (rows: Row[]) => (rowIndex: number, columnId: string) =>
  (rows[rowIndex] as Record<string, unknown>)[columnId];

describe('Grid column virtualization — Path 3 (non-virtual rows, no pinned columns)', () => {
  // -------------------------------------------------------------------------
  // Test 1 — enabled=true + threshold met: only window + overscan render
  //
  // Spec §Test Plan, first new test:
  //   "Path 3 with column-virt enabled renders only the visible window".
  // Asserts: rendered cells per row ≈ Math.ceil(viewport_width / column_width)
  //   + 2 * overscan. Slot wrappers carry `data-slot-index`. Inner cells preserve
  //   `data-row-index` / `data-column-id` / `aria-colindex` / `role="gridcell"`.
  // -------------------------------------------------------------------------
  it('Path 3 with column-virt enabled renders only the visible window', () => {
    const teardown = patchClientSize(isUnifiedScroll, 900, 400);
    try {
      const cols = makeColumns(60, 150);
      const rows = makeRows(5, 60); // small row count — non-virtual path
      const { container } = render(
        <GridForge
          rows={rows}
          columns={cols}
          getCellValue={getCellValue(rows)}
          onCellChange={() => {}}
          config={{
            virtualization: { enabled: false },
            columnVirtualization: { enabled: true, overscan: 2, activationColumnCount: 50 },
          }}
          style={{ width: 900, height: 400 }}
        />
      );
      // We are in the non-virtual body path: `.gf-non-virtual-body` wrapper exists.
      const nonVirtBody = container.querySelector('.gf-non-virtual-body');
      expect(nonVirtBody).toBeTruthy();
      // aria-colcount on the grid element must equal the FULL visible-column count (60),
      // NOT the rendered count. Verifies ARIA contract is preserved under column-virt.
      const root = container.querySelector('[role="grid"]');
      expect(root?.getAttribute('aria-colcount')).toBe('60');
      // The header should render only the windowed columns + overscan.
      // Expected: Math.ceil(900 / 150) + 2 * 2 = 10 cells (with ±2 tolerance for
      // jsdom measurement timing fuzz).
      const columnHeaders = container.querySelectorAll(
        '.gf-unified-header [role="columnheader"][data-column-id]'
      );
      expect(columnHeaders.length).toBeGreaterThanOrEqual(6);
      expect(columnHeaders.length).toBeLessThanOrEqual(14);
      // Slot pool path is active: rows have `data-slot-index` wrappers.
      // Pick the first non-virtual row and verify slot wrappers exist beneath it.
      const firstRow = container.querySelector('.gf-non-virtual-row');
      expect(firstRow).toBeTruthy();
      const slotWrappers = firstRow?.querySelectorAll('[data-slot-index]');
      expect(slotWrappers && slotWrappers.length).toBeGreaterThan(0);
      // Inner cells preserve their DOM attributes — slot wrappers wrap, they don't replace.
      const bodyCells = container.querySelectorAll(
        '.gf-non-virtual-body [role="gridcell"][data-column-id][data-row-index][aria-colindex]'
      );
      expect(bodyCells.length).toBeGreaterThan(0);
      // The far-off-window column (c40) should be ABSENT from the body. With
      // scrollLeft=0 and viewport 900px / 150px = 6 visible + 2*2 overscan,
      // c40 is well beyond the rendered window.
      const farCell = container.querySelector(
        '.gf-non-virtual-body [data-column-id="c40"][data-row-index="0"]'
      );
      expect(farCell).toBeNull();
    } finally {
      teardown();
    }
  });

  // -------------------------------------------------------------------------
  // Test 2 — horizontal scroll shifts the visible window
  //
  // Spec §Test Plan, second new test:
  //   "Path 3 with column-virt enabled — horizontal scroll updates the visible window".
  // Asserts: after scrolling right by 5 * column_width (750px), the rendered
  //   cell set shifts to reflect new window bounds. Specifically, the body
  //   header should expose columns past index ~5 (accounting for overscan).
  // -------------------------------------------------------------------------
  it('Path 3 with column-virt enabled — horizontal scroll updates the visible window', async () => {
    const teardown = patchClientSize(isUnifiedScroll, 900, 400);
    try {
      const cols = makeColumns(60, 150);
      const rows = makeRows(5, 60);
      const { container } = render(
        <GridForge
          rows={rows}
          columns={cols}
          getCellValue={getCellValue(rows)}
          onCellChange={() => {}}
          config={{
            virtualization: { enabled: false },
            columnVirtualization: { enabled: true, overscan: 2, activationColumnCount: 50 },
          }}
          style={{ width: 900, height: 400 }}
        />
      );
      // Initial header column-id set: c0 should be in the DOM; c20 should not.
      const initialHeaderIds = new Set(
        Array.from(
          container.querySelectorAll('.gf-unified-header [role="columnheader"][data-column-id]')
        ).map((el) => el.getAttribute('data-column-id'))
      );
      expect(initialHeaderIds.has('c0')).toBe(true);
      expect(initialHeaderIds.has('c20')).toBe(false);

      // Scroll the unified-scroll container right by 5 * 150 = 750px. For the
      // non-virtual body path there is no row-virtualizer to gate scrollLeft
      // commits — `useColumnWindow`'s scroll listener reads `scrollLeft`
      // directly. We dispatch a `scroll` event so the listener registered on
      // the container fires, then allow rAF (used by `applyColumnTransforms`'s
      // rAF-batched commit) to flush via a setTimeout tick.
      const scrollEl = container.querySelector('.gf-unified-scroll') as HTMLElement;
      expect(scrollEl).toBeTruthy();
      await act(async () => {
        scrollEl.scrollLeft = 750;
        fireEvent.scroll(scrollEl);
        await Promise.resolve();
      });
      // Two rAF / macrotask ticks: one for the hook's React commit, a second
      // to make sure the body render path sees the new slot assignments.
      await act(async () => {
        await new Promise<void>((r) => setTimeout(r, 32));
      });
      await act(async () => {
        await new Promise<void>((r) => setTimeout(r, 32));
      });

      // After scroll, the rendered header column-id set must shift right.
      const headerIds = new Set(
        Array.from(
          container.querySelectorAll('.gf-unified-header [role="columnheader"][data-column-id]')
        ).map((el) => el.getAttribute('data-column-id'))
      );
      // The window slid forward: some column index > 5 must now render in the
      // header (accounts for overscan and exact-measurement timing fuzz).
      const hasShiftedHeader = Array.from(headerIds).some((cid) => {
        const m = /^c(\d+)$/.exec(cid ?? '');
        return m ? parseInt(m[1], 10) > 5 : false;
      });
      expect(hasShiftedHeader).toBe(true);
    } finally {
      teardown();
    }
  });

  // -------------------------------------------------------------------------
  // Test 3 — enabled === false: all columns render (regression)
  //
  // Spec §Test Plan, third new test:
  //   "Path 3 with column-virt enabled === false — all columns render (regression)".
  // Asserts: every column renders to the DOM (60 cells per row) and the
  //   non-virtual body path remains in use.
  //
  // The config now passes `columnVirtualization: { enabled: false }` EXPLICITLY.
  // It previously omitted the block and relied on "default-off semantics", which
  // was later reversed: omitting
  // `enabled` hands the decision to `activationColumnCount` (default 20), and 60
  // columns is above it. The test kept passing only because `viewportWidth` was 0
  // in jsdom, which forced the degenerate full window — i.e. it was green for the
  // wrong reason, masked by a since-fixed first-render bug. The explicit
  // opt-out is what this test is named for and is still an absolute override.
  //
  // Implementation note re: fallback path. Per `NonVirtualRowRenderer.tsx`
  // lines 162-169, the `display: flex` fallback path is taken when the caller
  // passes `columnSlotCount === undefined`. In the live tree, only the Path 4
  // `PinnedPaneLayout` consumer leaves that prop undefined; `UnifiedScrollLayout`
  // (the Path 3 caller) always forwards `columnWindow.slotCount` from
  // `useColumnPipeline`. When `config.columnVirtualization` is omitted, the
  // hook's natural window still covers ALL columns (degenerate full window) so
  // `slotCount` equals the column count — the renderer's slot-pool branch
  // still runs, but every column is included. The spec only mandates "every
  // column renders" for this scenario, NOT "no slot wrappers"; the structural
  // form of the fallback path is exercised by Path 4's own test surface (the
  // pinned-pane integration tests).
  // -------------------------------------------------------------------------
  it('Path 3 with column-virt enabled === false — all columns render (regression)', () => {
    const cols = makeColumns(60, 150);
    const rows = makeRows(5, 60);
    const { container } = render(
      <GridForge
        rows={rows}
        columns={cols}
        getCellValue={getCellValue(rows)}
        onCellChange={() => {}}
        // Explicit opt-out — an explicit `enabled` always wins over the threshold.
        config={{ virtualization: { enabled: false }, columnVirtualization: { enabled: false } }}
        style={{ width: 900, height: 400 }}
      />
    );
    const nonVirtBody = container.querySelector('.gf-non-virtual-body');
    expect(nonVirtBody).toBeTruthy();
    // All 60 columns render in the header.
    const columnHeaders = container.querySelectorAll(
      '.gf-unified-header [role="columnheader"][data-column-id]'
    );
    expect(columnHeaders.length).toBe(60);
    // Body: pick the first row and assert all 60 cells are present.
    const bodyCellsRow0 = container.querySelectorAll(
      '.gf-non-virtual-body [data-row-index="0"][data-column-id][role="gridcell"]'
    );
    expect(bodyCellsRow0.length).toBe(60);
  });

  // -------------------------------------------------------------------------
  // Test 4 — enabled=true but column count below threshold: no virtualization
  //
  // Spec §Test Plan, fourth new test:
  //   "Path 3 with column-virt enabled but threshold not met — no virtualization".
  // Asserts: with 30 columns (below default `activationColumnCount` of 50),
  //   every column renders. The threshold gate engages → degenerate full
  //   window → all columns rendered. (Header count == 30, body row 0 cell
  //   count == 30.)
  //
  // Why not also check for slot wrappers? Per the Path 2 contract, when the
  // threshold gate produces a degenerate full window, the hook may still
  // surface `columnSlotCount = N` (= column count) so the renderer's
  // structural path is the same — just covering every column. The spec for
  // this test only requires "every column renders". We assert the count
  // explicitly; structural form is asserted in Test 1 (slot-pool active) and
  // Test 3 (fallback path).
  // -------------------------------------------------------------------------
  it('Path 3 with column-virt enabled but threshold not met — no virtualization', () => {
    const teardown = patchClientSize(isUnifiedScroll, 900, 400);
    try {
      const cols = makeColumns(30, 150); // below default threshold of 50
      const rows = makeRows(5, 30);
      const { container } = render(
        <GridForge
          rows={rows}
          columns={cols}
          getCellValue={getCellValue(rows)}
          onCellChange={() => {}}
          config={{
            virtualization: { enabled: false },
            columnVirtualization: { enabled: true, overscan: 2, activationColumnCount: 50 },
          }}
          style={{ width: 900, height: 400 }}
        />
      );
      const nonVirtBody = container.querySelector('.gf-non-virtual-body');
      expect(nonVirtBody).toBeTruthy();
      // All 30 columns render in the header.
      const columnHeaders = container.querySelectorAll(
        '.gf-unified-header [role="columnheader"][data-column-id]'
      );
      expect(columnHeaders.length).toBe(30);
      // Body row 0: all 30 cells present.
      const bodyCellsRow0 = container.querySelectorAll(
        '.gf-non-virtual-body [data-row-index="0"][data-column-id][role="gridcell"]'
      );
      expect(bodyCellsRow0.length).toBe(30);
    } finally {
      teardown();
    }
  });

  /**
   * The row box must never extend past the last column.
   *
   * `NonVirtualRowRenderer` / `PooledVirtualRowRenderer` place each row with
   * `transform: translateX(windowOrigin)` and size it with a **high-water** width — the
   * widest window span ever seen — so the layout-affecting `width` does not churn on every
   * commit (measured per-commit
   * relayout at 92% of commit time).
   *
   * The origin moves right as the window advances, but the high-water width never shrinks.
   * Within one band-width of the last column the window's span gets smaller — there are
   * fewer columns left — so `origin + highWater` runs PAST the content edge. The row box is
   * in flow, so that directly enlarges the scroll container's `scrollWidth`, which is empty
   * scrollable space after the last column. It is self-feeding: the extra space lets the
   * user scroll further, which advances the origin, which extends the box again.
   *
   * Measured in real Chrome before the fix (unpinned, 30 columns, 1496px viewport):
   * row `translateX(1938px)` with `width: 2138px` = right edge **4076** against a correct
   * total of **3238** — 838px of phantom space. After: `translateX(1538px)` / `1700px`
   * = exactly 3238, and `scrollWidth` stopped growing.
   *
   * The invariant asserted here is `origin + width <= totalWidth`, read from the inline
   * styles because jsdom does not lay out.
   */
  it('the row box never extends past the last column when scrolled to the end', async () => {
    const teardown = patchClientSize(isUnifiedScroll, 900, 400);
    try {
      const COLS = 60;
      const SIZE = 150;
      const TOTAL = COLS * SIZE; // 9000
      const cols = makeColumns(COLS, SIZE);
      const rows = makeRows(5, COLS);
      const { container } = render(
        <GridForge
          rows={rows}
          columns={cols}
          getCellValue={getCellValue(rows)}
          onCellChange={() => {}}
          config={{
            virtualization: { enabled: false },
            columnVirtualization: { enabled: true, overscan: 2, activationColumnCount: 50 },
          }}
          style={{ width: 900, height: 400 }}
        />
      );

      const scrollEl = container.querySelector('.gf-unified-scroll') as HTMLElement;
      expect(scrollEl).toBeTruthy();

      const rowBoxes = () =>
        Array.from(container.querySelectorAll<HTMLElement>('.gf-non-virtual-row')).map((el) => {
          const m = /translateX\((-?[\d.]+)px\)/.exec(el.style.transform || '');
          return {
            origin: m ? parseFloat(m[1]) : 0,
            width: parseFloat(el.style.width || '0'),
          };
        });

      // Walk the scroll right in steps, ending hard against the last column. The defect only
      // shows in the final band-width, where the window's span shrinks below the high-water
      // mark — a single jump to the end can miss it, so the approach is stepped.
      for (const px of [3000, 6000, TOTAL - 900]) {
        await act(async () => {
          scrollEl.scrollLeft = px;
          fireEvent.scroll(scrollEl);
          await Promise.resolve();
        });
        await act(async () => {
          await new Promise<void>((r) => setTimeout(r, 32));
        });

        const boxes = rowBoxes();
        expect(boxes.length, 'expected row boxes to measure').toBeGreaterThan(0);
        const overshoot = boxes.filter((b) => b.origin + b.width > TOTAL + 0.5);
        expect(
          overshoot,
          `row boxes past the last column at scrollLeft=${px}: ${JSON.stringify(overshoot)}`
        ).toEqual([]);
      }
    } finally {
      teardown();
    }
  });

  // -------------------------------------------------------------------------
  // Path 3 guard.
  // Fixture c0..c41 at 150px, default threshold 20 and overscan 6; mount
  // c0..c9 (virtualization off), rerender c0..c41 (on), scroll to 1200.
  // -------------------------------------------------------------------------
  it('Path 3 guard: virtualization turned on after mount keeps body under header', async () => {
    const teardown = patchClientSize(isUnifiedScroll, 900, 400);
    try {
      const rows = makeRows(8, 42);
      const grid = (columnCount: number) => (
        <GridForge
          rows={rows}
          columns={makeColumns(columnCount, 150)}
          getCellValue={getCellValue(rows)}
          onCellChange={() => {}}
          config={{
            virtualization: { enabled: false },
          }}
          style={{ width: 1500, height: 400 }}
        />
      );
      const settle = async () => {
        await act(async () => {
          await new Promise<void>((r) => setTimeout(r, 32));
        });
        await act(async () => {
          await new Promise<void>((r) => setTimeout(r, 32));
        });
      };
      const { container, rerender } = render(grid(10));
      await settle();
      rerender(grid(42));
      await settle();

      const scrollEl = container.querySelector('.gf-unified-scroll') as HTMLElement;
      expect(scrollEl).toBeTruthy();
      await act(async () => {
        scrollEl.scrollLeft = 1200;
        fireEvent.scroll(scrollEl);
        await Promise.resolve();
      });
      await settle();

      const { compared, offsets } = measureAlignment(scrollEl, '.gf-unified-header');
      expect(compared).toEqual(expect.arrayContaining(['c8', 'c13']));
      expect(offsets).toEqual([]);
    } finally {
      teardown();
    }
  });
  // -------------------------------------------------------------------------
  // Path 3. On Path 3
  // `registerRowElement` never flips, but `useSlotPool` (slot count > 0) does
  // when the grid mounts with 0 columns and later gets columns. Mounted rows
  // must then join the registry, or body cells drift 900px off their headers
  // after a scroll. The second case is a guard only: it turns the slot pool off
  // (42 to 0 columns) and on again, and stays green even with the old
  // `[registerRowElement]` deps, because rows registered at mount are never
  // unregistered there. The registry is not exposed, so the skipped
  // unregister on off has no test.
  // -------------------------------------------------------------------------
  it.each([
    ['mounted with 0 columns, then 42', [0, 42]],
    ['42 columns, then 0, then 42 again', [42, 0, 42]],
  ])(
    'Path 3: slot pool turned on after mount (%s) keeps body under header',
    async (_label, columnCounts) => {
      const teardown = patchClientSize(isUnifiedScroll, 900, 400);
      try {
        const rows = makeRows(8, 42);
        const grid = (columnCount: number) => (
          <GridForge
            rows={rows}
            columns={makeColumns(columnCount, 150)}
            getCellValue={getCellValue(rows)}
            onCellChange={() => {}}
            config={{ virtualization: { enabled: false } }}
            style={{ width: 1500, height: 400 }}
          />
        );
        const settle = async () => {
          await act(async () => {
            await new Promise<void>((r) => setTimeout(r, 32));
          });
          await act(async () => {
            await new Promise<void>((r) => setTimeout(r, 32));
          });
        };
        const [first, ...rest] = columnCounts;
        const { container, rerender } = render(grid(first));
        await settle();
        for (const n of rest) {
          rerender(grid(n));
          await settle();
        }

        const scrollEl = container.querySelector('.gf-unified-scroll') as HTMLElement;
        expect(scrollEl).toBeTruthy();
        await act(async () => {
          scrollEl.scrollLeft = 1200;
          fireEvent.scroll(scrollEl);
          await Promise.resolve();
        });
        await settle();

        const { compared, offsets } = measureAlignment(scrollEl, '.gf-unified-header');
        expect(compared).toEqual(expect.arrayContaining(['c8', 'c13']));
        expect(offsets).toEqual([]);
      } finally {
        teardown();
      }
    }
  );
});
