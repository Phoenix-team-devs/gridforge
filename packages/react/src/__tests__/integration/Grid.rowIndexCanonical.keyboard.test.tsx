/**
 * Integration tests — Row-index canonical-space keyboard regression.
 *
 * Three Symptom A regression tests:
 *   1. "ArrowDown under sort advances by one visible row, not by raw
 *      arithmetic."
 *   2. "ArrowUp under sort retreats by one visible row."
 *   3. "ArrowDown at last visible row no-ops; does not advance into
 *      filtered-out raw row."
 *
 * Symptom A's root cause was the mix of DISPLAY `currentRow` with RAW
 * `rowCount` in the descent bound at `useGridNavigation.ts:42-61`. After the repair, the hook accepts `displayRowCount` as a
 * getter (or number), threaded from `useGridTable.ts`'s
 * `table.getRowModel().rows.length`, so the `+1`/`-1` arithmetic operates
 * uniformly in DISPLAY space.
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
  initialRows = makeRows(20),
}: {
  gridRef?: React.RefObject<GridRef | null>;
  initialRows?: Row[];
}) {
  const [rows, setRows] = useState<Row[]>(() => initialRows.map((r) => ({ ...r })));
  const getCellValue = useCallback(
    (rowIndex: number, columnId: string) => (rows[rowIndex] as any)?.[columnId],
    [rows]
  );
  const handleCellChange = useCallback(
    (rowIndex: number, columnId: string, value: any) => {
      setRows((current) => {
        const next = current.slice();
        next[rowIndex] = { ...next[rowIndex], [columnId]: value };
        return next;
      });
    },
    []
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
        editing: { enabled: true, mode: 'inline', activation: ['double-click'] },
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

function clickCell(container: HTMLElement, displayRowIdx: number, columnId: string): void {
  const cell = container.querySelector(
    `[data-row-index="${displayRowIdx}"][data-column-id="${columnId}"] .gf-cell`
  ) as HTMLElement;
  if (!cell) throw new Error(`Cell ${displayRowIdx}/${columnId} not found`);
  act(() => {
    fireEvent.mouseDown(cell, { button: 0, detail: 1 });
    fireEvent.click(cell);
  });
}

function focusedDisplayRow(container: HTMLElement): string | null {
  const focused = container.querySelectorAll('.gf-cell-focused');
  if (focused.length !== 1) return null;
  const host = (focused[0] as HTMLElement).closest(
    '[data-row-index][data-column-id]'
  ) as HTMLElement | null;
  return host?.getAttribute('data-row-index') ?? null;
}

describe('Grid.rowIndexCanonical.keyboard — Symptom A regression', () => {
  // ─── Test 1 — ArrowDown under sort ──────────────────────────────────────
  it('ArrowDown under sort advances by one visible row, not by raw arithmetic', async () => {
    // First regression test. Under sort, DISPLAY rows
    // are contiguous; the `+1` arithmetic must operate in DISPLAY space.
    // Before the repair, mixing DISPLAY `currentRow` with RAW `rowCount` produced
    // non-contiguous jumps. After it, ArrowDown from any DISPLAY row r
    // lands the focus chrome on DISPLAY row r+1 regardless of how the row
    // model was sorted.
    const ref = React.createRef<GridRef>();
    const { container } = render(<HostedGrid gridRef={ref} />);
    await flushMicrotasks();

    act(() => {
      refExt(ref).setSortModel([{ columnId: 'name', direction: 'desc' }]);
    });
    await flushMicrotasks();
    await flushMicrotasks();

    clickCell(container, 0, 'name');
    await flushMicrotasks();
    expect(focusedDisplayRow(container)).toBe('0');

    act(() => {
      fireEvent.keyDown(document, { key: 'ArrowDown' });
    });
    await flushMicrotasks();
    expect(focusedDisplayRow(container)).toBe('1');

    act(() => {
      fireEvent.keyDown(document, { key: 'ArrowDown' });
    });
    await flushMicrotasks();
    expect(focusedDisplayRow(container)).toBe('2');
  });

  // ─── Test 2 — ArrowUp under sort ────────────────────────────────────────
  it('ArrowUp under sort retreats by one visible row', async () => {
    // Second regression test. Mirror of Test 1 for
    // the `-1` direction.
    const ref = React.createRef<GridRef>();
    const { container } = render(<HostedGrid gridRef={ref} />);
    await flushMicrotasks();

    act(() => {
      refExt(ref).setSortModel([{ columnId: 'name', direction: 'desc' }]);
    });
    await flushMicrotasks();
    await flushMicrotasks();

    clickCell(container, 2, 'name');
    await flushMicrotasks();
    expect(focusedDisplayRow(container)).toBe('2');

    act(() => {
      fireEvent.keyDown(document, { key: 'ArrowUp' });
    });
    await flushMicrotasks();
    expect(focusedDisplayRow(container)).toBe('1');

    act(() => {
      fireEvent.keyDown(document, { key: 'ArrowUp' });
    });
    await flushMicrotasks();
    expect(focusedDisplayRow(container)).toBe('0');
  });

  // ─── Test 3 — ArrowDown at last visible row no-ops ──────────────────────
  it('ArrowDown at last visible row no-ops; does not advance into a filtered-out raw row', async () => {
    // Third regression test: the descent bound
    // is `displayRowCount` (DISPLAY count, post-filter). Filtering to a
    // single matching row means DISPLAY count is 1; ArrowDown at the only
    // visible row must no-op. Before the repair, Symptom A would have used RAW
    // `rowCount` (20) and advanced into a filtered-out row.
    //
    // Filter to 'n5' (an exact value-equality with a single match). Only
    // RAW row 5 is visible at DISPLAY 0. ArrowDown must keep focus at
    // DISPLAY 0.
    const ref = React.createRef<GridRef>();
    const { container } = render(<HostedGrid gridRef={ref} />);
    await flushMicrotasks();

    act(() => {
      refExt(ref).setFilterModel({
        type: 'and',
        children: [
          { type: 'filter', columnId: 'name', operator: 'equals', value: 'n5' } as FilterLeaf,
        ],
      });
    });
    await flushMicrotasks();
    await flushMicrotasks();

    // Sanity — only one row is visible. Use `[role="gridcell"]` to count
    // the outer cell wrapper (the inner `.gf-cell` BaseCell carries
    // duplicate `data-row-index`/`data-column-id` attributes).
    const allRows = container.querySelectorAll(
      '[role="gridcell"][data-column-id="name"]'
    );
    expect(allRows.length).toBe(1);

    clickCell(container, 0, 'name');
    await flushMicrotasks();
    expect(focusedDisplayRow(container)).toBe('0');

    act(() => {
      fireEvent.keyDown(document, { key: 'ArrowDown' });
    });
    await flushMicrotasks();

    // No advance — focus is still at DISPLAY 0.
    expect(focusedDisplayRow(container)).toBe('0');

    // ArrowUp at first row also no-ops (sanity).
    act(() => {
      fireEvent.keyDown(document, { key: 'ArrowUp' });
    });
    await flushMicrotasks();
    expect(focusedDisplayRow(container)).toBe('0');
  });
});
