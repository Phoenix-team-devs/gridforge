/**
 * Integration tests — Path 4 column virtualization (non-virtual rows + pinned columns).
 *
 * Path 4 conditions: `config.virtualization.enabled: false` AND at least one
 * pinned column (`config.pinnedColumns.left` or `.right` non-empty). The
 * three-pane layout (`PinnedPaneLayout`) renders left/center/right
 * `<NonVirtualRowRenderer>` instances. Column virtualization activates ONLY
 * on the CENTER instance when:
 *   - `config.columnVirtualization.enabled === true`, AND
 *   - the scrollable subset (full set minus pinned-left minus pinned-right)
 *     contains at least `activationColumnCount` columns (default 50).
 *
 * Pinned-left and pinned-right panes ALWAYS render their full column subsets
 * directly via the renderer's fallback path (no `data-slot-index` wrappers).
 * This is the structural invariant the spec asserts via test 5 below.
 *
 * Implementation chose Option B (per spec §Affected Packages):
 *   `useColumnPipeline` derives the scrollable subset + center-pane-relative
 *   `cvCumulativeColumnLefts`; the single `useColumnWindow` invocation
 *   operates on the subset. Path 2/3 are unaffected because, when no pinned
 *   columns exist, `cvScrollableColumns === cvColumns` and
 *   `cvCumulativeColumnLefts === cumulativeColumnLefts`.
 *
 * jsdom does not lay out elements; `clientWidth` / `clientHeight` are 0 by
 * default. Tests that exercise the column-window math patch those properties
 * on the CENTER pane (`.gf-pane-center`) — Grid.tsx's
 * `cvGetViewportWidth = () => scrollableRef.current?.clientWidth`, and
 * `scrollableRef` is dual-assigned to the center pane via
 * `centerPaneRefCallback` (PinnedPaneLayout). The center pane is also the
 * `cvScrollEl` that `cvSubscribeScroll` registers against.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import React from 'react';
import { render, act, fireEvent } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';
import { measureAlignment } from './columnWindowAlignment';

const savedResizeObserver = globalThis.ResizeObserver;

beforeAll(() => {
  // ResizeObserver shim — mirrors path 2/3 files. `useElementSize` reads
  // dimensions from the entries' contentRect; when style.width/height are
  // not declared, fall through to a fixed 900x400 so the column-window hook
  // gets non-zero numbers.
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
// Helpers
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
 * value for elements matching a CSS selector predicate. The Path 4 cv
 * viewport reader (`cvGetViewportWidth`) reads `scrollableRef.current.clientWidth`,
 * which is dual-assigned to the CENTER pane element (`.gf-pane-center`) via
 * `centerPaneRefCallback`. Patching the center pane is sufficient.
 *
 * Returns a teardown function.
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

const isCenterPane = (el: HTMLElement) => el.classList?.contains('gf-pane-center') === true;

const getCellValue = (rows: Row[]) => (rowIndex: number, columnId: string) =>
  (rows[rowIndex] as Record<string, unknown>)[columnId];

describe('Grid column virtualization — Path 4 (non-virtual rows, pinned columns)', () => {
  // -------------------------------------------------------------------------
  // Test 1 — col-virt enabled + threshold met: center pane renders only window
  //
  // Spec §Test Plan, first new test:
  //   "Path 4 with col-virt enabled — center pane renders only the visible window".
  // Setup: row-virt off, 2 left-pinned, 2 right-pinned, 60 center-pane
  // scrollable columns (total = 64), col-virt enabled with threshold 50.
  // Asserts: rendered cells in CENTER pane ≈ Math.ceil(900/150) + 2*overscan = 10
  // (±tolerance). Pinned panes render ALL their pinned columns directly (no
  // slot-pool wrappers there).
  // -------------------------------------------------------------------------
  it('Path 4 with col-virt enabled — center pane renders only the visible window', () => {
    const teardown = patchClientSize(isCenterPane, 900, 400);
    try {
      // Total 64 columns: c0,c1 left-pinned; c2..c61 scrollable (60); c62,c63 right-pinned.
      const cols = makeColumns(64, 150);
      const rows = makeRows(5, 64); // small row count — non-virtual path
      const { container } = render(
        <GridForge
          rows={rows}
          columns={cols}
          getCellValue={getCellValue(rows)}
          onCellChange={() => {}}
          config={{
            virtualization: { enabled: false },
            pinnedColumns: { left: ['c0', 'c1'], right: ['c62', 'c63'] },
            columnVirtualization: { enabled: true, overscan: 2, activationColumnCount: 50 },
          }}
          style={{ width: 1500, height: 400 }}
        />
      );

      // Path 4 layout is rendered: three panes present.
      const leftPane = container.querySelector('.gf-pane-left');
      const centerPane = container.querySelector('.gf-pane-center');
      const rightPane = container.querySelector('.gf-pane-right');
      expect(leftPane).toBeTruthy();
      expect(centerPane).toBeTruthy();
      expect(rightPane).toBeTruthy();

      // Center pane: column-virt is active on the BODY. The body uses the
      // slot-pool DOM — `data-slot-index` wrappers exist on at least one row's
      // body cells. (We scope the query to `.gf-pane-body` because
      // `DivHeaderRows` ALSO emits slot wrappers in the center header by
      // design — its local-window fallback covers the full column set when
      // `columnSlotCount` is not passed, so header slot wrappers exist
      // regardless of cv state. The structural invariant for cv-active is on
      // the BODY, not the header.)
      const centerBody = centerPane?.querySelector('.gf-pane-body');
      expect(centerBody).toBeTruthy();
      const centerBodySlotWrappers = centerBody?.querySelectorAll('[data-slot-index]');
      expect(centerBodySlotWrappers && centerBodySlotWrappers.length).toBeGreaterThan(0);

      // Center-pane rendered body cells per row 0 ≈ Math.ceil(900/150) + 2*2 = 10.
      // Allow ±4 tolerance because measurement timing in jsdom can fuzz around
      // the edges. `role="gridcell"` counts each cell once: it sits
      // on the inner `.gf-cell` only (the outer wrapper, which ALSO carries
      // `data-row-index` + `data-column-id`, has no role).
      const centerRow0Cells = centerPane?.querySelectorAll(
        '[data-row-index="0"][data-column-id][role="gridcell"]'
      );
      expect(centerRow0Cells && centerRow0Cells.length).toBeGreaterThanOrEqual(6);
      expect(centerRow0Cells && centerRow0Cells.length).toBeLessThanOrEqual(14);

      // Pinned-left pane: ALL 2 left-pinned columns render directly (no slot
      // wrappers anywhere in this pane). Pinned-left header is `TableHeaderRows`
      // (table semantics, never slot-pool) and the body renderer is
      // NonVirtualRowRenderer with `columnSlotCount === undefined` (fallback).
      const leftSlotWrappers = leftPane?.querySelectorAll('[data-slot-index]');
      expect(leftSlotWrappers?.length ?? 0).toBe(0);
      const leftRow0Cells = leftPane?.querySelectorAll(
        '[data-row-index="0"][data-column-id][role="gridcell"]'
      );
      expect(leftRow0Cells?.length).toBe(2);
      // Specifically c0 + c1.
      expect(
        leftPane?.querySelector('[data-row-index="0"][data-column-id="c0"][role="gridcell"]')
      ).toBeTruthy();
      expect(
        leftPane?.querySelector('[data-row-index="0"][data-column-id="c1"][role="gridcell"]')
      ).toBeTruthy();

      // Pinned-right pane: ALL 2 right-pinned columns render directly (no slot wrappers).
      const rightSlotWrappers = rightPane?.querySelectorAll('[data-slot-index]');
      expect(rightSlotWrappers?.length ?? 0).toBe(0);
      const rightRow0Cells = rightPane?.querySelectorAll(
        '[data-row-index="0"][data-column-id][role="gridcell"]'
      );
      expect(rightRow0Cells?.length).toBe(2);
      expect(
        rightPane?.querySelector('[data-row-index="0"][data-column-id="c62"][role="gridcell"]')
      ).toBeTruthy();
      expect(
        rightPane?.querySelector('[data-row-index="0"][data-column-id="c63"][role="gridcell"]')
      ).toBeTruthy();

      // ARIA: aria-colcount on the grid element equals the FULL visible-column count (64),
      // NOT the rendered count. Verifies the engine layer's globalColumnIndexById is
      // path-agnostic.
      const root = container.querySelector('[role="grid"]');
      expect(root?.getAttribute('aria-colcount')).toBe('64');

      // The far-off-window scrollable column (c40) should be ABSENT from the
      // CENTER pane body (and never appears in pinned panes). With scrollLeft=0
      // and viewport 900px / 150px = 6 visible + 2*2 overscan, c40 is well
      // beyond the rendered window.
      const farCenterCell = centerPane?.querySelector('[data-row-index="0"][data-column-id="c40"]');
      expect(farCenterCell == null).toBe(true);
    } finally {
      teardown();
    }
  });

  // -------------------------------------------------------------------------
  // Test 2 — Horizontal scroll on center pane shifts the window
  //
  // Spec §Test Plan, second new test:
  //   "Path 4 with col-virt enabled — horizontal scroll on center updates the window".
  // Asserts: after scrolling the CENTER pane right, the center-pane column
  // window shifts (different `data-column-id`s visible inside `.gf-pane-center`).
  // -------------------------------------------------------------------------
  it('Path 4 with col-virt enabled — horizontal scroll on center updates the window', async () => {
    const teardown = patchClientSize(isCenterPane, 900, 400);
    try {
      // 64 total: c0,c1 left-pinned; c2..c61 scrollable (60); c62,c63 right-pinned.
      const cols = makeColumns(64, 150);
      const rows = makeRows(5, 64);
      const { container } = render(
        <GridForge
          rows={rows}
          columns={cols}
          getCellValue={getCellValue(rows)}
          onCellChange={() => {}}
          config={{
            virtualization: { enabled: false },
            pinnedColumns: { left: ['c0', 'c1'], right: ['c62', 'c63'] },
            columnVirtualization: { enabled: true, overscan: 2, activationColumnCount: 50 },
          }}
          style={{ width: 1500, height: 400 }}
        />
      );

      const centerPane = container.querySelector('.gf-pane-center') as HTMLElement;
      expect(centerPane).toBeTruthy();

      // Initial center-pane body column-id set: c2 (first scrollable col) present;
      // c30 well outside initial window absent. Filter to `role="gridcell"` so
      // we count outer cell wrappers (the inner `.gf-cell` also carries
      // `data-row-index` + `data-column-id` but lacks the role).
      const initialIds = new Set(
        Array.from(
          centerPane.querySelectorAll('[data-row-index="0"][data-column-id][role="gridcell"]')
        ).map((el) => el.getAttribute('data-column-id'))
      );
      expect(initialIds.has('c2')).toBe(true);
      expect(initialIds.has('c30')).toBe(false);

      // Scroll the center pane right. `cvSubscribeScroll` registers on the
      // centerPane element directly; firing a `scroll` event after setting
      // `scrollLeft` triggers the column-window hook's listener. We allow
      // two macrotask ticks for the rAF-batched commit + React render.
      await act(async () => {
        centerPane.scrollLeft = 4500; // ~30 columns × 150px past the start
        fireEvent.scroll(centerPane);
        await Promise.resolve();
      });
      await act(async () => {
        await new Promise<void>((r) => setTimeout(r, 32));
      });
      await act(async () => {
        await new Promise<void>((r) => setTimeout(r, 32));
      });

      const shiftedIds = new Set(
        Array.from(
          centerPane.querySelectorAll('[data-row-index="0"][data-column-id][role="gridcell"]')
        ).map((el) => el.getAttribute('data-column-id'))
      );
      // After scroll, the center-pane window slid forward: at least one
      // scrollable column with index > 20 must now render. (The scrollable
      // subset's index 0 = c2, so subset-index-20 ≈ c22; scrolling 4500/150
      // ≈ 30 subset positions puts the window deep into c30+ territory.)
      const hasShifted = Array.from(shiftedIds).some((cid) => {
        const m = /^c(\d+)$/.exec(cid ?? '');
        return m ? parseInt(m[1], 10) > 20 : false;
      });
      expect(hasShifted).toBe(true);

      // Pinned panes remain unchanged regardless of horizontal scroll.
      const leftPane = container.querySelector('.gf-pane-left');
      const rightPane = container.querySelector('.gf-pane-right');
      expect(
        leftPane?.querySelector('[data-row-index="0"][data-column-id="c0"][role="gridcell"]')
      ).toBeTruthy();
      expect(
        leftPane?.querySelector('[data-row-index="0"][data-column-id="c1"][role="gridcell"]')
      ).toBeTruthy();
      expect(
        rightPane?.querySelector('[data-row-index="0"][data-column-id="c62"][role="gridcell"]')
      ).toBeTruthy();
      expect(
        rightPane?.querySelector('[data-row-index="0"][data-column-id="c63"][role="gridcell"]')
      ).toBeTruthy();
    } finally {
      teardown();
    }
  });

  // -------------------------------------------------------------------------
  // Test 3 — col-virt enabled === false: all center columns render (regression)
  //
  // Spec §Test Plan, third new test:
  //   "Path 4 with col-virt enabled === false — all center columns render
  //   (regression)".
  // With `enabled: false`, the center pane's `cvActive` is false → Grid.tsx
  // omits `columnSlotCount` etc. → `NonVirtualRowRenderer` falls back to
  // direct iteration → no `data-slot-index` wrappers anywhere. Every
  // scrollable-subset column (60) is in the DOM. Pinned panes unchanged.
  // -------------------------------------------------------------------------
  it('Path 4 with col-virt enabled === false — all center columns render (regression)', () => {
    // No clientWidth patch needed — the hook is gated off, so viewport math
    // is irrelevant.
    const cols = makeColumns(64, 150);
    const rows = makeRows(5, 64);
    const { container } = render(
      <GridForge
        rows={rows}
        columns={cols}
        getCellValue={getCellValue(rows)}
        onCellChange={() => {}}
        config={{
          virtualization: { enabled: false },
          pinnedColumns: { left: ['c0', 'c1'], right: ['c62', 'c63'] },
          columnVirtualization: { enabled: false },
        }}
        style={{ width: 1500, height: 400 }}
      />
    );

    const leftPane = container.querySelector('.gf-pane-left');
    const centerPane = container.querySelector('.gf-pane-center');
    const rightPane = container.querySelector('.gf-pane-right');
    expect(leftPane).toBeTruthy();
    expect(centerPane).toBeTruthy();
    expect(rightPane).toBeTruthy();

    // Center pane BODY: NO slot wrappers — `columnSlotCount` is undefined
    // (cvActive=false) → renderer falls back to direct iteration. (We scope
    // to `.gf-pane-body` because `DivHeaderRows` in the center header still
    // emits header slot wrappers via its local-window fallback — that
    // behavior is unrelated to cv activation, and the spec's regression
    // claim is about the BODY rendering all columns directly.)
    const centerBody = centerPane?.querySelector('.gf-pane-body');
    expect(centerBody).toBeTruthy();
    const centerBodySlotWrappers = centerBody?.querySelectorAll('[data-slot-index]');
    expect(centerBodySlotWrappers?.length ?? 0).toBe(0);
    // All 60 scrollable cells present on row 0.
    const centerRow0Cells = centerPane?.querySelectorAll(
      '[data-row-index="0"][data-column-id][role="gridcell"]'
    );
    expect(centerRow0Cells?.length).toBe(60);

    // Pinned-left pane unchanged — no slot wrappers anywhere (header is
    // TableHeaderRows; body renderer has no columnSlotCount).
    const leftSlotWrappers = leftPane?.querySelectorAll('[data-slot-index]');
    expect(leftSlotWrappers?.length ?? 0).toBe(0);
    const leftRow0Cells = leftPane?.querySelectorAll(
      '[data-row-index="0"][data-column-id][role="gridcell"]'
    );
    expect(leftRow0Cells?.length).toBe(2);

    // Pinned-right pane unchanged.
    const rightSlotWrappers = rightPane?.querySelectorAll('[data-slot-index]');
    expect(rightSlotWrappers?.length ?? 0).toBe(0);
    const rightRow0Cells = rightPane?.querySelectorAll(
      '[data-row-index="0"][data-column-id][role="gridcell"]'
    );
    expect(rightRow0Cells?.length).toBe(2);
  });

  // -------------------------------------------------------------------------
  // Test 4 — col-virt enabled but threshold not met: no virtualization
  //
  // Spec §Test Plan, fourth new test:
  //   "Path 4 with col-virt enabled but threshold not met — no virtualization".
  // Scrollable subset < 50 columns: threshold gate trips → `cvActive=false`
  // → Grid.tsx omits the column-virt props → center pane renders all
  // scrollable columns directly via the fallback path.
  //
  // Setup: 24 total = 2 left-pinned + 20 scrollable + 2 right-pinned. 20 < 50.
  // -------------------------------------------------------------------------
  it('Path 4 with col-virt enabled but threshold not met — no virtualization', () => {
    const teardown = patchClientSize(isCenterPane, 900, 400);
    try {
      const cols = makeColumns(24, 150);
      const rows = makeRows(5, 24);
      const { container } = render(
        <GridForge
          rows={rows}
          columns={cols}
          getCellValue={getCellValue(rows)}
          onCellChange={() => {}}
          config={{
            virtualization: { enabled: false },
            pinnedColumns: { left: ['c0', 'c1'], right: ['c22', 'c23'] },
            columnVirtualization: { enabled: true, overscan: 2, activationColumnCount: 50 },
          }}
          style={{ width: 1500, height: 400 }}
        />
      );

      const leftPane = container.querySelector('.gf-pane-left');
      const centerPane = container.querySelector('.gf-pane-center');
      const rightPane = container.querySelector('.gf-pane-right');
      expect(leftPane).toBeTruthy();
      expect(centerPane).toBeTruthy();
      expect(rightPane).toBeTruthy();

      // Threshold not met → cvActive=false → center BODY omits slot wrappers.
      // Scope to `.gf-pane-body` (DivHeaderRows in the header always emits
      // local-window slot wrappers regardless of cv state).
      const centerBody = centerPane?.querySelector('.gf-pane-body');
      expect(centerBody).toBeTruthy();
      const centerBodySlotWrappers = centerBody?.querySelectorAll('[data-slot-index]');
      expect(centerBodySlotWrappers?.length ?? 0).toBe(0);

      // All 20 scrollable columns render directly in the center pane (row 0).
      const centerRow0Cells = centerPane?.querySelectorAll(
        '[data-row-index="0"][data-column-id][role="gridcell"]'
      );
      expect(centerRow0Cells?.length).toBe(20);

      // Pinned panes unchanged.
      const leftRow0Cells = leftPane?.querySelectorAll(
        '[data-row-index="0"][data-column-id][role="gridcell"]'
      );
      expect(leftRow0Cells?.length).toBe(2);
      const rightRow0Cells = rightPane?.querySelectorAll(
        '[data-row-index="0"][data-column-id][role="gridcell"]'
      );
      expect(rightRow0Cells?.length).toBe(2);
    } finally {
      teardown();
    }
  });

  // -------------------------------------------------------------------------
  // Test 5 — Pinned-side panes never virtualize (structural invariant)
  //
  // Spec §Test Plan, fifth new test:
  //   "Path 4 pinned-side panes never virtualize".
  // With col-virt enabled AND active (60 scrollable columns ≥ 50 threshold),
  // inspect pinned-left + pinned-right panes — assert they have NO
  // `data-slot-index` wrappers; every pinned column renders directly. This
  // is the structural invariant: pinned panes never use slot-pool regardless
  // of col-virt config.
  //
  // Per spec §Implementation Contract: the center renderer receives
  // `columnSlotCount` props; the pinned renderers DO NOT. Per
  // `NonVirtualRowRenderer.tsx:169`, `useSlotPool = columnSlotCount !== undefined`,
  // so the pinned renderers always take the fallback (direct iteration) path.
  // -------------------------------------------------------------------------
  it('Path 4 pinned-side panes never virtualize', () => {
    const teardown = patchClientSize(isCenterPane, 900, 400);
    try {
      // 64 total — col-virt actively running on center.
      const cols = makeColumns(64, 150);
      const rows = makeRows(5, 64);
      const { container } = render(
        <GridForge
          rows={rows}
          columns={cols}
          getCellValue={getCellValue(rows)}
          onCellChange={() => {}}
          config={{
            virtualization: { enabled: false },
            pinnedColumns: { left: ['c0', 'c1'], right: ['c62', 'c63'] },
            columnVirtualization: { enabled: true, overscan: 2, activationColumnCount: 50 },
          }}
          style={{ width: 1500, height: 400 }}
        />
      );

      const leftPane = container.querySelector('.gf-pane-left');
      const centerPane = container.querySelector('.gf-pane-center');
      const rightPane = container.querySelector('.gf-pane-right');
      expect(leftPane).toBeTruthy();
      expect(centerPane).toBeTruthy();
      expect(rightPane).toBeTruthy();

      // Sanity: col-virt IS active on the center pane BODY (body slot
      // wrappers present). Without this anchor, the test would be vacuously
      // true if the layout collapsed somehow. This guard makes the
      // pinned-side assertions meaningful.
      const centerBody = centerPane?.querySelector('.gf-pane-body');
      expect(centerBody).toBeTruthy();
      const centerBodySlotWrappers = centerBody?.querySelectorAll('[data-slot-index]');
      expect(centerBodySlotWrappers && centerBodySlotWrappers.length).toBeGreaterThan(0);

      // Structural invariant — pinned-left pane: NO slot wrappers anywhere
      // (header is TableHeaderRows; body renderer has columnSlotCount undefined).
      const leftSlotWrappers = leftPane?.querySelectorAll('[data-slot-index]');
      expect(leftSlotWrappers?.length ?? 0).toBe(0);

      // Structural invariant — pinned-right pane: NO slot wrappers anywhere.
      const rightSlotWrappers = rightPane?.querySelectorAll('[data-slot-index]');
      expect(rightSlotWrappers?.length ?? 0).toBe(0);

      // Every pinned-left column renders directly to row 0.
      const leftRow0Cells = leftPane?.querySelectorAll(
        '[data-row-index="0"][data-column-id][role="gridcell"]'
      );
      expect(leftRow0Cells?.length).toBe(2);
      expect(
        leftPane?.querySelector('[data-row-index="0"][data-column-id="c0"][role="gridcell"]')
      ).toBeTruthy();
      expect(
        leftPane?.querySelector('[data-row-index="0"][data-column-id="c1"][role="gridcell"]')
      ).toBeTruthy();

      // Every pinned-right column renders directly to row 0.
      const rightRow0Cells = rightPane?.querySelectorAll(
        '[data-row-index="0"][data-column-id][role="gridcell"]'
      );
      expect(rightRow0Cells?.length).toBe(2);
      expect(
        rightPane?.querySelector('[data-row-index="0"][data-column-id="c62"][role="gridcell"]')
      ).toBeTruthy();
      expect(
        rightPane?.querySelector('[data-row-index="0"][data-column-id="c63"][role="gridcell"]')
      ).toBeTruthy();
    } finally {
      teardown();
    }
  });

  // -------------------------------------------------------------------------
  // Column virtualization turned on after the body rows
  // mounted (T1, T3, T4, T5). Fixture c0..c41 at 150px, c0 pinned left, c41
  // pinned right (40 scrollable), default threshold 20 and overscan 6. At
  // scrollLeft 1200 the scrollable column c9 sits at the left edge.
  // -------------------------------------------------------------------------
  describe('body cells stay under their header cells', () => {
    const pinned = { left: ['c0'], right: ['c41'] };
    const rows = makeRows(8, 42);

    function renderGrid(columnCount: number, cvEnabled?: boolean) {
      const columns = makeColumns(columnCount, 150);
      return (
        <GridForge
          rows={rows}
          columns={columns}
          getCellValue={getCellValue(rows)}
          onCellChange={() => {}}
          config={{
            virtualization: { enabled: false },
            pinnedColumns: pinned,
            ...(cvEnabled === undefined ? {} : { columnVirtualization: { enabled: cvEnabled } }),
          }}
          style={{ width: 1500, height: 400 }}
        />
      );
    }

    async function settle() {
      await act(async () => {
        await new Promise<void>((r) => setTimeout(r, 32));
      });
      await act(async () => {
        await new Promise<void>((r) => setTimeout(r, 32));
      });
    }

    async function scrollCenterAndMeasure(container: HTMLElement) {
      const centerPane = container.querySelector('.gf-pane-center') as HTMLElement;
      expect(centerPane).toBeTruthy();
      await act(async () => {
        centerPane.scrollLeft = 1200;
        fireEvent.scroll(centerPane);
        await Promise.resolve();
      });
      await settle();
      return measureAlignment(centerPane, '.gf-pane-header');
    }

    function expectAligned(result: { compared: string[]; offsets: string[] }) {
      // The window moved to c9 and its body cells exist under the header.
      expect(result.compared).toEqual(expect.arrayContaining(['c9', 'c14']));
      expect(result.offsets).toEqual([]);
    }

    it('Path 4: virtualization turned on after mount keeps body under header', async () => {
      const teardown = patchClientSize(isCenterPane, 900, 400);
      try {
        const { container, rerender } = render(renderGrid(10));
        await settle();
        rerender(renderGrid(42));
        await settle();
        expectAligned(await scrollCenterAndMeasure(container));
      } finally {
        teardown();
      }
    });

    it('Path 4 guard: virtualization on at mount keeps body under header', async () => {
      const teardown = patchClientSize(isCenterPane, 900, 400);
      try {
        const { container } = render(renderGrid(42));
        await settle();
        expectAligned(await scrollCenterAndMeasure(container));
      } finally {
        teardown();
      }
    });

    it('Path 4: virtualization off and on again keeps body under header', async () => {
      const teardown = patchClientSize(isCenterPane, 900, 400);
      try {
        const { container, rerender } = render(renderGrid(10));
        await settle();
        rerender(renderGrid(42));
        await settle();
        rerender(renderGrid(10));
        await settle();
        rerender(renderGrid(42));
        await settle();
        expectAligned(await scrollCenterAndMeasure(container));
      } finally {
        teardown();
      }
    });

    it('Path 4: columnVirtualization.enabled toggled on at runtime keeps body under header', async () => {
      const teardown = patchClientSize(isCenterPane, 900, 400);
      try {
        const { container, rerender } = render(renderGrid(42, false));
        await settle();
        rerender(renderGrid(42, true));
        await settle();
        expectAligned(await scrollCenterAndMeasure(container));
      } finally {
        teardown();
      }
    });
  });
});
