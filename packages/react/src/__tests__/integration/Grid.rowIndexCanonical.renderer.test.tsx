/**
 * Integration tests — Row-index canonical-space renderer behavior:
 *
 *   Canonical maps (2 tests):
 *     1. Canonical maps under no-filter/no-sort: `displayToRaw[i] === i` and
 *        `rawToDisplay.get(i) === i` (identity case).
 *     2. Canonical maps update on filter/sort and invalidate only on
 *        row-model change.
 *
 *   Renderer asymmetry (1 test):
 *     3. Renderer asymmetry resolved — `data-row-index` is DISPLAY (NOT RAW)
 *        across the non-virtualized renderer; matches the post-filter
 *        visible-row-iteration index.
 *
 *   Render-loop guard (1 test):
 *     4. Render-loop guard — under stable filter/sort, the row-iteration is
 *        not in a re-render-only-feedback loop. Asserted indirectly: the
 *        rendered cells under a stable filter remain stable; no continuous
 *        re-rendering occurs (the `6d850ae` three-pane render-loop
 *        constraint).
 *
 * The canonical maps `displayToRaw` and `rawToDisplay` are memoized in
 * `useGridTable.ts` with dependency `table.getRowModel().rows`,
 * so they invalidate only on row-model change. We assert their behavior via
 * the externally-observable surface: `onCellChange.rowIndex` (RAW) and the
 * rendered `data-row-index` (DISPLAY) under filter / sort gestures.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import React, { useCallback, useState } from 'react';
import { render, fireEvent, cleanup, act } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type {
  FilterExpression,
  FilterLeaf,
  GridColumn,
  GridRef,
} from '@gridforge/react-core';

afterEach(() => {
  cleanup();
});

interface Row {
  id: number;
  name: string;
  amount: number;
}

function makeRows(count: number): Row[] {
  return Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    name: `n${i}`,
    amount: i * 10,
  }));
}

const columns: GridColumn<Row>[] = [
  { id: 'id', accessorKey: 'id', header: 'ID', size: 80 },
  { id: 'name', accessorKey: 'name', header: 'Name', size: 140 },
  { id: 'amount', accessorKey: 'amount', header: 'Amount', size: 120 },
];

function HostedGrid({
  gridRef,
  onCellChange,
  initialRows = makeRows(20),
  virtualization = true,
}: {
  gridRef?: React.RefObject<GridRef | null>;
  onCellChange?: (rowIndex: number, columnId: string, value: any, row: any) => void;
  initialRows?: Row[];
  virtualization?: boolean;
}) {
  const [rows, setRows] = useState<Row[]>(() => initialRows.map((r) => ({ ...r })));
  const getCellValue = useCallback(
    (rowIndex: number, columnId: string) => (rows[rowIndex] as any)?.[columnId],
    [rows]
  );
  const handleCellChange = useCallback(
    (rowIndex: number, columnId: string, value: any, row: any) => {
      onCellChange?.(rowIndex, columnId, value, row);
      setRows((current) => {
        const next = current.slice();
        next[rowIndex] = { ...next[rowIndex], [columnId]: value };
        return next;
      });
    },
    [onCellChange]
  );
  return (
    <GridForge
      ref={gridRef ?? undefined}
      rows={rows}
      columns={columns}
      getCellValue={getCellValue}
      onCellChange={handleCellChange}
      config={{
        selection: { cell: 'multi', row: 'none' },
        editing: { enabled: true, mode: 'inline', activation: ['double-click', 'enter'] },
        virtualization: { enabled: virtualization },
      }}
    />
  );
}

async function flushMicrotasks() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

interface RefWithFilterSort {
  setFilterModel: (model: FilterExpression) => void;
  setSortModel: (model: { columnId: string; direction: 'asc' | 'desc' }[]) => void;
}

function refExt(ref: React.RefObject<GridRef | null>): RefWithFilterSort {
  return ref.current as unknown as RefWithFilterSort;
}

function readRenderedRows(container: HTMLElement): { displayIdx: number; name: string }[] {
  // Use `[role="gridcell"]` to count each cell once: it is the
  // inner BaseCell only (the outer GridBodyCell wrapper also carries
  // `data-row-index`/`data-column-id` but has no role).
  const cells = Array.from(
    container.querySelectorAll<HTMLElement>(
      '[role="gridcell"][data-row-index][data-column-id="name"]'
    )
  );
  return cells.map((c) => ({
    displayIdx: Number(c.getAttribute('data-row-index')),
    name: c.textContent?.trim() ?? '',
  }));
}

describe('Grid.rowIndexCanonical.renderer', () => {
  // ─── Test 1 — canonical maps identity case ─────────────────────
  it('canonical maps under no-filter/no-sort: displayToRaw[i] === i (identity); rendered data-row-index matches RAW for every visible row', async () => {
    // Under no-filter/no-sort, the maps are
    // the identity. The externally-observable assertion is that
    // `data-row-index` equals the row's RAW position (i.e., the value `id`
    // we assigned via `makeRows` is `rawIdx + 1`, so the cell at
    // `data-row-index="i"` must contain the name `n${i}` and id `i+1`).
    // This is the empty/identity case for the canonical maps. Virtualization
    // is disabled so all 10 rows render into the DOM (otherwise the row
    // pool would window the visible slice).
    const ref = React.createRef<GridRef>();
    const { container } = render(
      <HostedGrid
        gridRef={ref}
        initialRows={makeRows(10)}
        virtualization={false}
      />
    );
    await flushMicrotasks();

    const rendered = readRenderedRows(container).sort(
      (a, b) => a.displayIdx - b.displayIdx
    );
    // Under no-filter/no-sort, DISPLAY = RAW; data-row-index i carries n${i}.
    expect(rendered.length).toBe(10);
    for (let i = 0; i < 10; i++) {
      const entry = rendered.find((r) => r.displayIdx === i);
      expect(entry).toBeDefined();
      expect(entry!.name).toBe(`n${i}`);
    }

    // Behavioral confirmation of identity: write to row at DISPLAY 5 →
    // onCellChange.rowIndex (RAW) is also 5.
    const onCellChange = vi.fn();
    cleanup();
    const { container: container2 } = render(
      <HostedGrid
        onCellChange={onCellChange}
        initialRows={makeRows(10)}
        virtualization={false}
      />
    );
    await flushMicrotasks();
    const cell = container2.querySelector(
      '[data-row-index="5"][data-column-id="name"] .gf-cell'
    ) as HTMLElement;
    act(() => {
      fireEvent.doubleClick(cell);
    });
    await flushMicrotasks();
    const input = container2.querySelector(
      '[data-row-index="5"][data-column-id="name"] input'
    ) as HTMLInputElement;
    act(() => {
      fireEvent.change(input, { target: { value: 'X' } });
      fireEvent.keyDown(input, { key: 'Enter' });
    });
    await flushMicrotasks();

    expect(onCellChange).toHaveBeenCalledTimes(1);
    expect(onCellChange.mock.calls[0][0]).toBe(5);
  });

  // ─── Test 2 — maps update on filter/sort ───────────────────────
  it('canonical maps update on filter/sort gestures and invalidate only on row-model change', async () => {
    // The maps invalidate on filter/sort/grouping/data
    // mutation only. We observe the maps' effect indirectly:
    //
    //   1. Apply a filter → DISPLAY positions shift but RAW survives, so
    //      committing an edit at DISPLAY row k yields onCellChange.rowIndex
    //      = the RAW row at that DISPLAY position.
    //   2. Clear the filter → maps return to identity; same DISPLAY index
    //      now resolves to itself as RAW.
    //
    // Together these assert the maps DO update on filter mutation. If they
    // did not, step 1's onCellChange.rowIndex would be 1 (the DISPLAY
    // position), not the RAW position of the visible record.
    const onCellChange = vi.fn();
    const ref = React.createRef<GridRef>();
    const { container } = render(
      <HostedGrid gridRef={ref} onCellChange={onCellChange} virtualization={false} />
    );
    await flushMicrotasks();

    // Step 1 — Apply filter.
    act(() => {
      refExt(ref).setFilterModel({
        type: 'and',
        children: [
          { type: 'filter', columnId: 'name', operator: 'contains', value: 'n1' } as FilterLeaf,
        ],
      });
    });
    await flushMicrotasks();
    await flushMicrotasks();

    // Visible sequence: n1 (raw 1), n10 (raw 10), n11 (raw 11), ...
    // Commit edit at DISPLAY row 1 — must map to RAW 10.
    const cellPostFilter = container.querySelector(
      '[data-row-index="1"][data-column-id="name"] .gf-cell'
    ) as HTMLElement;
    act(() => {
      fireEvent.doubleClick(cellPostFilter);
    });
    await flushMicrotasks();
    const inputPostFilter = container.querySelector(
      '[data-row-index="1"][data-column-id="name"] input'
    ) as HTMLInputElement;
    act(() => {
      fireEvent.change(inputPostFilter, { target: { value: 'POST' } });
      fireEvent.keyDown(inputPostFilter, { key: 'Enter' });
    });
    await flushMicrotasks();

    expect(onCellChange).toHaveBeenCalledTimes(1);
    expect(onCellChange.mock.calls[0][0]).toBe(10); // RAW 10 = 'n10'

    // Step 2 — Clear filter (row model changes; maps invalidate to
    // identity).
    onCellChange.mockClear();
    act(() => {
      refExt(ref).setFilterModel({ type: 'and', children: [] });
    });
    await flushMicrotasks();
    await flushMicrotasks();

    // After clearing, DISPLAY = RAW again. Edit at DISPLAY 5 must yield
    // RAW 5.
    const cellPostClear = container.querySelector(
      '[data-row-index="5"][data-column-id="name"] .gf-cell'
    ) as HTMLElement;
    act(() => {
      fireEvent.doubleClick(cellPostClear);
    });
    await flushMicrotasks();
    const inputPostClear = container.querySelector(
      '[data-row-index="5"][data-column-id="name"] input'
    ) as HTMLInputElement;
    act(() => {
      fireEvent.change(inputPostClear, { target: { value: 'CLR' } });
      fireEvent.keyDown(inputPostClear, { key: 'Enter' });
    });
    await flushMicrotasks();

    expect(onCellChange).toHaveBeenCalledTimes(1);
    expect(onCellChange.mock.calls[0][0]).toBe(5);
  });

  // ─── Test 3 — renderer asymmetry resolved ──────────────────────
  it('NonVirtualRowRenderer emits DISPLAY data-row-index (resolves the earlier renderer asymmetry)', async () => {
    // Previously, `NonVirtualRowRenderer.tsx` emitted
    // RAW `data-row-index` via TanStack `row.index`; `PooledVirtualRowRenderer`
    // emitted DISPLAY via `slotAssignments[s]`. Now both renderers
    // emit DISPLAY. We confirm under the non-virtualized path: apply a
    // filter; the rendered cells must carry DISPLAY indices (0, 1, 2, ...)
    // contiguously starting at zero, NOT the RAW indices of the surviving
    // rows.
    const ref = React.createRef<GridRef>();
    const { container } = render(
      <HostedGrid
        gridRef={ref}
        initialRows={makeRows(20)}
        virtualization={false}
      />
    );
    await flushMicrotasks();

    // Sanity — the non-virtual path is active.
    expect(container.querySelector('.gf-non-virtual-body')).not.toBeNull();

    // Apply filter — visible rows: n1, n10..n19 (11 rows; RAW 1, 10..19).
    act(() => {
      refExt(ref).setFilterModel({
        type: 'and',
        children: [
          { type: 'filter', columnId: 'name', operator: 'contains', value: 'n1' } as FilterLeaf,
        ],
      });
    });
    await flushMicrotasks();
    await flushMicrotasks();

    const rendered = readRenderedRows(container).sort(
      (a, b) => a.displayIdx - b.displayIdx
    );
    expect(rendered).toHaveLength(11);

    // DISPLAY indices must be 0..10 contiguous (NOT RAW indices 1, 10..19).
    expect(rendered.map((r) => r.displayIdx)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
    ]);
    // DISPLAY 0 has name 'n1' (RAW 1); DISPLAY 1 has 'n10' (RAW 10); etc.
    expect(rendered[0].name).toBe('n1');
    expect(rendered[1].name).toBe('n10');
    expect(rendered[2].name).toBe('n11');
    expect(rendered[10].name).toBe('n19');
  });

  // ─── Render-loop guard ───────────────────────────────────────
  it('canonical maps invalidate on row-model change only — under stable filter/sort, no continuous re-render occurs', async () => {
    // Under stable filter/sort, the
    // `displayToRaw`/`rawToDisplay` references are referentially stable
    // across renders. The `6d850ae` three-pane render-loop constraint
    // requires that any reference-unstable map dep here would re-trigger
    // the close loop.
    //
    // We assert the externally-observable surface: under a stable filter,
    // (a) the rendered DOM remains stable (same cells, same DISPLAY
    // indices) across multiple microtask flushes, and (b) the consumer's
    // `getCellValue` is not called in an ever-growing per-render loop.
    const getCellValueSpy = vi.fn(
      (rowIndex: number, columnId: string) => {
        const rows = makeRows(20);
        return (rows[rowIndex] as any)?.[columnId];
      }
    );

    function StableGrid({ gridRef }: { gridRef: React.RefObject<GridRef | null> }) {
      const [rows] = useState(() => makeRows(20));
      const getCellValue = useCallback(
        (rowIndex: number, columnId: string) => {
          getCellValueSpy(rowIndex, columnId);
          return (rows[rowIndex] as any)?.[columnId];
        },
        [rows]
      );
      return (
        <GridForge
          ref={gridRef}
          rows={rows}
          columns={columns}
          getCellValue={getCellValue}
          onCellChange={() => {}}
          config={{
            selection: { cell: 'multi', row: 'none' },
            editing: { enabled: true, mode: 'inline', activation: ['double-click'] },
          }}
        />
      );
    }

    const ref = React.createRef<GridRef>();
    const { container } = render(<StableGrid gridRef={ref} />);
    await flushMicrotasks();

    // Apply a filter — settles the row model.
    act(() => {
      refExt(ref).setFilterModel({
        type: 'and',
        children: [
          { type: 'filter', columnId: 'name', operator: 'contains', value: 'n1' } as FilterLeaf,
        ],
      });
    });
    await flushMicrotasks();
    await flushMicrotasks();

    const renderedBefore = readRenderedRows(container);
    expect(renderedBefore.length).toBeGreaterThan(0);

    // Capture spy call-count, then idle. If the maps were invalidating per
    // render, additional renders (and getCellValue calls) would keep
    // arriving with no external trigger.
    const baselineCalls = getCellValueSpy.mock.calls.length;

    await flushMicrotasks();
    await flushMicrotasks();
    await flushMicrotasks();

    const afterIdleCalls = getCellValueSpy.mock.calls.length;

    // No new getCellValue calls fired across idle microtask flushes. A
    // tolerance of 0 is the strict invariant — under stable filter/sort
    // the row model is stable and React's commit cycle is not re-firing.
    expect(afterIdleCalls).toBe(baselineCalls);

    // DOM is stable — same DISPLAY indices, same row count, same names.
    const renderedAfter = readRenderedRows(container);
    expect(renderedAfter).toEqual(renderedBefore);
  });
});
