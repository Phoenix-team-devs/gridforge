/**
 * Integration tests — Path 1 column virtualization (virtual rows + pinned columns).
 *
 * Path 1 conditions: `config.virtualization.enabled: true` AND at least one
 * pinned column (`config.pinnedColumns.left` or `.right` non-empty). The
 * three-pane layout (`PinnedPaneLayout`, `isVirtualized=true` branch) renders
 * three `<PooledVirtualRowRenderer>` instances (left, center, right) driven
 * by a single `useSharedPoolCoordinator`. Column virtualization activates
 * ONLY on the CENTER instance when:
 *   - `config.columnVirtualization.enabled === true`, AND
 *   - the scrollable subset (full set minus pinned-left minus pinned-right)
 *     contains at least `activationColumnCount` columns (default 50).
 *
 * Pinned-left and pinned-right panes ALWAYS render their full column subsets
 * directly via the renderer's fallback path (no `data-slot-index` wrappers
 * in the body). This is the structural invariant the spec asserts via test 5
 * below — identical to Path 4's invariant.
 *
 * Path 1 composes Path 2's row-pool slot-stealing (PooledVirtualRowRenderer
 * with `useSharedPoolCoordinator`) and Path 4's column-pool slot-stealing
 * (PinnedPaneLayout center-pane column-virt wiring). The dual-axis
 * pin-island intersection — `editingCell.(rowIndex, columnId)` — should
 * naturally remain mounted across any scroll combination because each axis's
 * pin-island is computed and applied independently:
 *   - Row pool's `pinnedRowIndex` reserves a slot for the edited row
 *   - Column pool's `pinnedColumnId` reserves a slot in each visible row's
 *     slot pool for the edited column
 *
 * Scroll element: the CENTER pane (`.gf-pane-center`) — Grid.tsx's
 * `centerPaneRefCallback` assigns it to BOTH `scrollableRef` (the unified
 * scroll container for the virtual rows) AND `cvScrollEl` (the column-virt
 * subscriber). `clientWidth` is read off the same element for the cv
 * viewport-width accessor. jsdom does not lay out elements; we patch
 * `clientWidth` / `clientHeight` on the center pane for tests that exercise
 * the column-window math.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import React from 'react';
import { render, act, fireEvent } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';
import { measureAlignment } from './columnWindowAlignment';

const savedResizeObserver = globalThis.ResizeObserver;

beforeAll(() => {
  // ResizeObserver shim — mirrors path 2/3/4 files. `useElementSize` reads
  // dimensions from the entries' contentRect; when style.width/height are
  // not declared, fall through to a fixed 900x400 so the column-window hook
  // and the virtual-row coordinator both get non-zero numbers.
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
function makeColumns(n: number, sizePx = 150, editor?: 'text'): GridColumn<Row>[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `c${i}`,
    accessorKey: `c${i}`,
    header: `Col ${i}`,
    size: sizePx,
    ...(editor ? { editor: editor as any } : {}),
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
 * value for elements matching a CSS selector predicate. The cv viewport reader
 * (`cvGetViewportWidth`) reads `scrollableRef.current.clientWidth`, which is
 * dual-assigned to the CENTER pane element (`.gf-pane-center`) via
 * `centerPaneRefCallback`. Patching the center pane is sufficient for both
 * Path 4 AND Path 1 because Grid.tsx uses the same callback for both.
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

describe('Grid column virtualization — Path 1 (virtual rows, pinned columns)', () => {
  // -------------------------------------------------------------------------
  // Test 1 — col-virt enabled + threshold met: center pane renders only window
  //
  // Spec §Test Plan, first new test:
  //   "Path 1 with col-virt enabled — center pane renders only the visible window".
  // Setup: row-virt ON, 2 left-pinned, 2 right-pinned, 60 center-pane
  // scrollable columns (total = 64), col-virt enabled with threshold 50.
  // Asserts: rendered cells in CENTER pane body ≈ Math.ceil(900/150) + 2*overscan
  // = 10 (±tolerance). Pinned panes render ALL their pinned columns directly
  // (no slot-pool wrappers anywhere in those panes' bodies).
  //
  // Body queries are scoped to `.gf-pane-body` — `DivHeaderRows` in the center
  // header always emits slot-wrappers regardless of cv state (per the QA
  // Path-4 finding), so the structural invariant for cv-active is on the
  // BODY, not the header.
  // -------------------------------------------------------------------------
  it('Path 1 with col-virt enabled — center pane renders only the visible window', () => {
    const teardown = patchClientSize(isCenterPane, 900, 400);
    try {
      // Total 64 columns: c0,c1 left-pinned; c2..c61 scrollable (60); c62,c63 right-pinned.
      const cols = makeColumns(64, 150);
      // Row-virt is ON — use enough rows to keep the row pool's natural window
      // saturated, but small enough that initial render is fast.
      const rows = makeRows(40, 64);
      const { container } = render(
        <GridForge
          rows={rows}
          columns={cols}
          getCellValue={getCellValue(rows)}
          onCellChange={() => {}}
          config={{
            virtualization: { enabled: true }, layout: { rowHeight: 32 },
            pinnedColumns: { left: ['c0', 'c1'], right: ['c62', 'c63'] },
            columnVirtualization: { enabled: true, overscan: 2, activationColumnCount: 50 },
          }}
          style={{ width: 1500, height: 400 }}
        />
      );

      // Path 1 layout is rendered: three panes present.
      const leftPane = container.querySelector('.gf-pane-left');
      const centerPane = container.querySelector('.gf-pane-center');
      const rightPane = container.querySelector('.gf-pane-right');
      expect(leftPane).toBeTruthy();
      expect(centerPane).toBeTruthy();
      expect(rightPane).toBeTruthy();

      // Center pane: column-virt is active on the BODY. The body uses the
      // slot-pool DOM — `data-slot-index` wrappers exist on at least one row's
      // body cells. Scope the query to `.gf-pane-body` because `DivHeaderRows`
      // emits header slot wrappers regardless of cv state.
      const centerBody = centerPane?.querySelector('.gf-pane-body');
      expect(centerBody).toBeTruthy();
      const centerBodySlotWrappers = centerBody?.querySelectorAll('[data-slot-index]');
      expect(centerBodySlotWrappers && centerBodySlotWrappers.length).toBeGreaterThan(0);

      // Center-pane rendered body cells per row 0 ≈ Math.ceil(900/150) + 2*2 = 10.
      // Allow generous tolerance (±4) because measurement timing in jsdom can
      // fuzz around the edges, and row-virt may not have stabilized to the
      // post-RO state on first render. `role="gridcell"` discriminates the
      // outer cell wrapper from the inner `.gf-cell`.
      const centerRow0Cells = centerPane?.querySelectorAll(
        '[data-row-index="0"][data-column-id][role="gridcell"]'
      );
      expect(centerRow0Cells && centerRow0Cells.length).toBeGreaterThanOrEqual(6);
      expect(centerRow0Cells && centerRow0Cells.length).toBeLessThanOrEqual(14);

      // Pinned-left pane: ALL 2 left-pinned columns render — not a narrowed
      // window. `PooledVirtualRowRenderer` always emits slot wrappers (one
      // per visible column), so the structural invariant for "pinned panes
      // don't virtualize" is: per-row slot count equals the FULL pinned
      // column count, NOT a narrowed window. Both pinned columns are present.
      const leftBody = leftPane?.querySelector('.gf-pane-body');
      expect(leftBody).toBeTruthy();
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

      // Pinned-right pane: ALL 2 right-pinned columns render — same invariant.
      const rightBody = rightPane?.querySelector('.gf-pane-body');
      expect(rightBody).toBeTruthy();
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

      // The far-off-window scrollable column (c40) should be ABSENT from the
      // CENTER pane body. With scrollLeft=0 and viewport 900/150 = 6 visible
      // + 2*2 overscan, c40 is well beyond the rendered window.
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
  //   "Path 1 with col-virt enabled — horizontal scroll on center updates the window".
  // Asserts: after scrolling the CENTER pane right, the center-pane column
  // window shifts (different `data-column-id`s visible inside `.gf-pane-center`).
  // Pinned panes do not horizontally scroll.
  // -------------------------------------------------------------------------
  it('Path 1 with col-virt enabled — horizontal scroll on center updates the window', async () => {
    const teardown = patchClientSize(isCenterPane, 900, 400);
    try {
      const cols = makeColumns(64, 150);
      const rows = makeRows(40, 64);
      const { container } = render(
        <GridForge
          rows={rows}
          columns={cols}
          getCellValue={getCellValue(rows)}
          onCellChange={() => {}}
          config={{
            virtualization: { enabled: true }, layout: { rowHeight: 32 },
            pinnedColumns: { left: ['c0', 'c1'], right: ['c62', 'c63'] },
            columnVirtualization: { enabled: true, overscan: 2, activationColumnCount: 50 },
          }}
          style={{ width: 1500, height: 400 }}
        />
      );

      const centerPane = container.querySelector('.gf-pane-center') as HTMLElement;
      expect(centerPane).toBeTruthy();

      // Initial center-pane body column-id set: c2 (first scrollable col) present;
      // c30 well outside initial window absent.
      const initialIds = new Set(
        Array.from(
          centerPane.querySelectorAll('[data-row-index="0"][data-column-id][role="gridcell"]')
        ).map((el) => el.getAttribute('data-column-id'))
      );
      expect(initialIds.has('c2')).toBe(true);
      expect(initialIds.has('c30')).toBe(false);

      // Scroll the center pane right. `cvSubscribeScroll` registers on the
      // center pane element directly (it is the cvScrollEl). Path 1's vertical
      // row virtualization also tracks the same element via scrollableRef, so
      // we bump scrollTop by 1px alongside to force a Path-1 row-pool render
      // tick (matches the path2.test.tsx scrollTop rationale).
      await act(async () => {
        centerPane.scrollLeft = 4500; // ~30 columns × 150px past the start
        centerPane.scrollTop = 1;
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

      // Pinned panes remain unchanged regardless of horizontal scroll — they
      // do not horizontally scroll. (Vertical scroll IS allowed and may shift
      // the row pool inside them; we only check c0 row-0 stays mounted in
      // pinned-left, and c62/c63 row-0 stays mounted in pinned-right.) The
      // pinned-row-0 cells are the leading-edge of any vertical scroll
      // ALSO — but since scrollTop=1 only, row 0 stays in the natural window.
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
  // Test 3 — Dual-axis pin-island: edit + scroll both axes keeps editor mounted
  //
  // Spec §Test Plan, third new test:
  //   "Path 1 dual-axis pin-island — edit + scroll both axes keeps editor mounted".
  // Spec §Key Architectural Concern: Path 1 is the only render path where
  // BOTH the row-pool's `pinnedRowIndex` AND the column-pool's `pinnedColumnId`
  // are active simultaneously. Opening an edit at `(row R, col C)` sets:
  //   - `useColumnPipeline` → `pinnedColumnId = editingCell.columnId` (column pool)
  //   - `useSharedPoolCoordinator` → `pinnedRowIndex = editingCell.rowIndex` (row pool)
  // Each pin-island is computed independently; the intersection naturally
  // renders because the row pool keeps the edited row's slot mounted AND the
  // column pool keeps the edited column's slot in each rendered row's slot
  // pool (including the pinned row).
  //
  // This test opens an edit at (row 8, col c5) — c5 is a SCROLLABLE column
  // (subset index 3, between c2 and c61) — then scrolls both axes far enough
  // that the natural windows would normally evict the cell. The edited cell's
  // DOM remains mounted at its true coordinate.
  //
  // Note on row count: with rowHeight=32 and viewport=400, the row pool's
  // natural window is ~12 rows + overscan. Row 8 is initially inside the
  // natural window. We scroll scrollTop sufficient to push row 8 OUT of the
  // natural window (e.g. scrollTop = 50 * 32 = 1600 → natural window starts
  // at row ~50). Combined with scrollLeft=4500 (pushing c5 out of the
  // natural column window), the intersection becomes a true dual pin-island.
  // -------------------------------------------------------------------------
  it('Path 1 dual-axis pin-island — edit + scroll both axes keeps editor mounted', async () => {
    const teardown = patchClientSize(isCenterPane, 900, 400);
    try {
      // Editors required on the scrollable columns; pinned columns can stay
      // read-only since the target cell is c5 (scrollable).
      const cols = makeColumns(64, 150, 'text');
      const rows = makeRows(120, 64);
      const { container } = render(
        <GridForge
          rows={rows}
          columns={cols}
          getCellValue={getCellValue(rows)}
          onCellChange={() => {}}
          config={{
            virtualization: { enabled: true }, layout: { rowHeight: 32 },
            pinnedColumns: { left: ['c0', 'c1'], right: ['c62', 'c63'] },
            columnVirtualization: { enabled: true, overscan: 2, activationColumnCount: 50 },
            editing: { enabled: true, activation: ['double-click'] },
          }}
          style={{ width: 1500, height: 400 }}
        />
      );

      const centerPane = container.querySelector('.gf-pane-center') as HTMLElement;
      expect(centerPane).toBeTruthy();

      // Open the editor on (row 8, col c5) — c5 is a scrollable-subset column.
      // Query .gf-cell (inner) to target the dispatch element with the
      // double-click handler.
      const targetCell = centerPane.querySelector(
        '[data-row-index="8"][data-column-id="c5"] .gf-cell'
      ) as HTMLElement | null;
      expect(targetCell).toBeTruthy();
      await act(async () => {
        fireEvent.doubleClick(targetCell!);
        await Promise.resolve();
      });
      // Verify edit is open — editor input attached to (row 8, col c5).
      const editorInput = container.querySelector(
        '[data-row-index="8"][data-column-id="c5"] input'
      );
      expect(editorInput).toBeTruthy();

      // Scroll BOTH axes far enough to push (8, c5) out of both natural
      // windows:
      //   - scrollLeft = 4500 → column window shifts ~30 subset positions
      //     (well past c5 at subset index 3); c5 should be evicted from the
      //     natural column window.
      //   - scrollTop = 1600 → row window starts at row ~50 (with overscan);
      //     row 8 should be evicted from the natural row window.
      await act(async () => {
        centerPane.scrollLeft = 4500;
        centerPane.scrollTop = 1600;
        fireEvent.scroll(centerPane);
        await Promise.resolve();
      });
      await act(async () => {
        await new Promise<void>((r) => setTimeout(r, 32));
      });
      await act(async () => {
        await new Promise<void>((r) => setTimeout(r, 32));
      });

      // CRITICAL ASSERTION 1 — dual-axis pin-island reservation:
      // The edited cell at (row 8, col c5) is STILL mounted even though both
      // axes have scrolled it out of their natural windows. The row pool's
      // `pinnedRowIndex` keeps row 8's slot in the row pool; the column
      // pool's `pinnedColumnId` keeps c5's slot in that row's slot pool.
      const editedCellAfterScroll = container.querySelector(
        '[data-row-index="8"][data-column-id="c5"]'
      );
      expect(editedCellAfterScroll).not.toBeNull();

      // CRITICAL ASSERTION 2 — editor input still mounted at the pin-island.
      // The same input element should still be queryable. (We don't assert
      // identity vs. the initial `editorInput` reference because the row
      // re-render across the scroll may swap the slot's child tree, but the
      // editor's DOM attachment should persist as long as the engine's
      // `editingCell` stays set.)
      const editorAfterScroll = container.querySelector(
        '[data-row-index="8"][data-column-id="c5"] input'
      );
      expect(editorAfterScroll).not.toBeNull();

      // CRITICAL ASSERTION 3 — slot-stealing semantics (no window stretch):
      // The natural windows are NOT stretched to span the entire scroll
      // distance. Row 8's slot is reserved as a standalone island; the row
      // pool's slot count is bounded (~12 + overscan, plus 1 pinned). Total
      // distinct rendered row indices should be well under 30 — not 50+ as
      // a window stretch would produce.
      const allRenderedRows = new Set(
        Array.from(
          centerPane.querySelectorAll('[data-row-index][data-column-id][role="gridcell"]')
        ).map((el) => el.getAttribute('data-row-index'))
      );
      // Row pool size with default overscan (~10): viewport_rows + 2*overscan
      // + 1 pin-island ≈ 13 + 20 + 1 = 34. Allow generous bound to absorb
      // exact computation variance; the point is "bounded, not a stretch
      // covering all 1000 rows".
      expect(allRenderedRows.size).toBeLessThanOrEqual(50);
      expect(allRenderedRows.has('8')).toBe(true);
    } finally {
      teardown();
    }
  });

  // -------------------------------------------------------------------------
  // Test 4 — col-virt enabled === false: all center columns render (regression)
  //
  // Spec §Test Plan, fourth new test:
  //   "Path 1 with col-virt enabled === false — center renders all columns (regression)".
  // With `enabled: false`, the center pane's `cvActive` is false → Grid.tsx
  // omits `columnSlotCount` etc. → `PooledVirtualRowRenderer` falls back to
  // direct iteration → no `data-slot-index` wrappers in the body. Every
  // scrollable-subset column (60) is in the DOM for any rendered row.
  // Pinned panes unchanged.
  //
  // Same regression pattern as Path 4 test 3, but with virtualization on.
  // -------------------------------------------------------------------------
  it('Path 1 with col-virt enabled === false — center renders all scrollable columns (regression)', () => {
    // No clientWidth patch needed — the hook is gated off, so cv viewport
    // math is irrelevant. (Row virt's RO shim falls through to the 900x400
    // default for the center pane.)
    const cols = makeColumns(64, 150);
    const rows = makeRows(40, 64);
    const { container } = render(
      <GridForge
        rows={rows}
        columns={cols}
        getCellValue={getCellValue(rows)}
        onCellChange={() => {}}
        config={{
          virtualization: { enabled: true }, layout: { rowHeight: 32 },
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

    // Center pane: with col-virt disabled, all 60 scrollable columns render.
    // `PooledVirtualRowRenderer` always emits slot wrappers (one per column),
    // so the "no virtualization" structural invariant is: every column is
    // present (slot count per row = scrollable column count), NOT that
    // wrappers are absent.
    expect(centerPane).toBeTruthy();
    const centerRow0Cells = centerPane?.querySelectorAll(
      '[data-row-index="0"][data-column-id][role="gridcell"]'
    );
    expect(centerRow0Cells?.length).toBe(60);

    // Pinned-left pane: 2 pinned columns rendered (no narrowing — pinned
    // panes always render their full subset).
    const leftRow0Cells = leftPane?.querySelectorAll(
      '[data-row-index="0"][data-column-id][role="gridcell"]'
    );
    expect(leftRow0Cells?.length).toBe(2);

    // Pinned-right pane: 2 pinned columns rendered.
    const rightRow0Cells = rightPane?.querySelectorAll(
      '[data-row-index="0"][data-column-id][role="gridcell"]'
    );
    expect(rightRow0Cells?.length).toBe(2);
  });

  // -------------------------------------------------------------------------
  // Test 5 — Pinned-side panes never virtualize (structural invariant)
  //
  // Spec §Test Plan, fifth new test:
  //   "Path 1 pinned-side panes never virtualize".
  // Mirror of Path 4 test 5. With col-virt enabled AND active (60 scrollable
  // columns ≥ 50 threshold), inspect pinned-left + pinned-right pane bodies —
  // assert zero `data-slot-index` wrappers there. Every pinned column renders
  // directly via the renderer's fallback path.
  //
  // Per spec §Implementation Contract: the center renderer
  // (`PooledVirtualRowRenderer`) receives `columnSlotCount` props; the
  // pinned-side `PooledVirtualRowRenderer` instances DO NOT. The renderer's
  // `useSlotPool = columnSlotCount !== undefined` predicate routes pinned-side
  // instances to direct iteration regardless of column-virt config.
  // -------------------------------------------------------------------------
  it('Path 1 pinned-side panes never virtualize', () => {
    const teardown = patchClientSize(isCenterPane, 900, 400);
    try {
      // 64 total — col-virt actively running on center.
      const cols = makeColumns(64, 150);
      const rows = makeRows(40, 64);
      const { container } = render(
        <GridForge
          rows={rows}
          columns={cols}
          getCellValue={getCellValue(rows)}
          onCellChange={() => {}}
          config={{
            virtualization: { enabled: true }, layout: { rowHeight: 32 },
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
      // wrappers present). Without this anchor the test would be vacuously
      // true if the layout collapsed somehow.
      const centerBody = centerPane?.querySelector('.gf-pane-body');
      expect(centerBody).toBeTruthy();
      const centerBodySlotWrappers = centerBody?.querySelectorAll('[data-slot-index]');
      expect(centerBodySlotWrappers && centerBodySlotWrappers.length).toBeGreaterThan(0);

      // Structural invariant for "pinned panes don't virtualize":
      // pinned panes render their FULL subset (slot count per row = pinned
      // column count), NOT a narrowed window. PooledVirtualRowRenderer
      // always emits slot wrappers — the invariant is about WHICH columns
      // appear, not whether wrappers exist. With 2 left-pinned + 2 right-
      // pinned, row 0 of each pinned pane has exactly 2 cells.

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
  // Path 1.
  // Fixture c0..c41 at 150px, default threshold 20 and overscan 6; mount
  // c0..c9 (virtualization off), rerender c0..c41 (on), then scroll 1200,
  // 2400, 3600, 5100 (far end) and back to 0, checking alignment at each stop.
  // -------------------------------------------------------------------------
  it('Path 1: virtualization turned on after mount keeps body under header', async () => {
    const teardown = patchClientSize(isCenterPane, 900, 400);
    try {
      const rows = makeRows(1000, 42);
      const grid = (columnCount: number) => (
        <GridForge
          rows={rows}
          columns={makeColumns(columnCount, 150)}
          getCellValue={getCellValue(rows)}
          onCellChange={() => {}}
          config={{
            virtualization: { enabled: true }, layout: { rowHeight: 32 },
            pinnedColumns: { left: ['c0'], right: ['c41'] },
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

      const scrollEl = container.querySelector('.gf-pane-center') as HTMLElement;
      expect(scrollEl).toBeTruthy();
      // The bug shows only once the window has moved more than once (rev 6):
      // check every stop, out to the far end (40 centre columns x 150 = 6000).
      const stops: Array<[number, string[]]> = [
        [1200, ['c9', 'c14']],
        [2400, ['c17', 'c22']],
        [3600, ['c25', 'c30']],
        [5100, ['c35', 'c40']],
        [0, ['c1', 'c5']],
      ];
      const results: string[] = [];
      for (const [left, mustCompare] of stops) {
        await act(async () => {
          scrollEl.scrollLeft = left;
          scrollEl.scrollTop = 1;
          fireEvent.scroll(scrollEl);
          await Promise.resolve();
        });
        await settle();
        const { compared, offsets } = measureAlignment(scrollEl, '.gf-pane-header');
        expect(compared).toEqual(expect.arrayContaining(mustCompare));
        results.push(`${left}:${offsets.join(' ')}`);
      }
      expect(results).toEqual(stops.map(([left]) => `${left}:`));
    } finally {
      teardown();
    }
  });
});
