/**
 * Integration tests — Filter + sort composition order.
 *
 * Test cases:
 *
 *   "Grid.headerFilter.filterSortComposition — filter applies before sort"
 *
 * Filter applies
 * first, sort applies to the post-filter row set (TanStack pipeline default
 * `getFilteredRowModel` → `getSortedRowModel`). Both filter and sort co-exist
 * cleanly — applying both produces a row set that is BOTH filtered AND sorted.
 */
import { describe, it, expect, afterEach } from 'vitest';
import React from 'react';
import { render, cleanup, act } from '@testing-library/react';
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

function makeRows(): Row[] {
  // 10 rows with shuffled amounts; some below threshold, some above.
  return [
    { id: 1, name: 'aaa', amount: 5 },
    { id: 2, name: 'bbb', amount: 50 },
    { id: 3, name: 'ccc', amount: 200 },
    { id: 4, name: 'ddd', amount: 75 },
    { id: 5, name: 'eee', amount: 300 },
    { id: 6, name: 'fff', amount: 25 },
    { id: 7, name: 'ggg', amount: 150 },
    { id: 8, name: 'hhh', amount: 95 },
    { id: 9, name: 'iii', amount: 175 },
    { id: 10, name: 'jjj', amount: 60 },
  ];
}

const columns: GridColumn<Row>[] = [
  { id: 'id', accessorKey: 'id', header: 'ID' },
  { id: 'name', accessorKey: 'name', header: 'Name', headerFilter: true },
  {
    id: 'amount',
    accessorKey: 'amount',
    header: 'Amount',
    headerFilter: true,
    meta: { format: { type: 'number' } },
  } as GridColumn<Row>,
];

describe('Grid.headerFilter.filterSortComposition — filter applies before sort', () => {
  it('applying filter + sort together yields the post-filter, sorted row set', async () => {
    const rows = makeRows();
    const getCellValue = (rowIndex: number, columnId: string) =>
      (rows[rowIndex] as Record<string, unknown>)?.[columnId];
    const ref = React.createRef<GridRef | null>();
    const { container } = render(
      <GridForge
        ref={ref}
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
      />
    );
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    // Apply both filter (amount > 50) and sort (amount asc).
    const tree: FilterExpression = {
      type: 'and',
      children: [
        { type: 'filter', columnId: 'amount', operator: 'gt', value: 50 } as FilterLeaf,
      ],
    };
    act(() => {
      (ref.current as unknown as { setFilterModel: (t: FilterExpression) => void })
        .setFilterModel(tree);
    });
    act(() => {
      (ref.current as unknown as {
        setSortModel: (m: { columnId: string; direction: 'asc' | 'desc' }[]) => void;
      }).setSortModel([{ columnId: 'amount', direction: 'asc' }]);
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    // Filter survives composition: tree still present.
    const got = (ref.current as unknown as { getFilterModel: () => FilterExpression })
      .getFilterModel();
    expect((got as { children: FilterExpression[] }).children.length).toBe(1);

    // Inspect rendered rows. The grid renders body rows in pipeline order
    // (filter → sort). Rows with amount > 50, sorted ascending, expected:
    // 60 (jjj), 75 (ddd), 95 (hhh), 150 (ggg), 175 (iii), 200 (ccc), 300 (eee).
    //
    // Use the canonical body-cell selector — `[role="gridcell"]` with the
    // amount column — which uniquely identifies rendered body cells.
    const bodyCells = container.querySelectorAll(
      '[role="gridcell"][data-row-index][data-column-id="amount"]'
    );
    const numbers: number[] = [];
    bodyCells.forEach((el) => {
      const txt = el.textContent?.trim() ?? '';
      const n = Number(txt);
      if (!Number.isNaN(n)) numbers.push(n);
    });
    // Verify monotonic increase + filter respected (all > 50).
    expect(numbers.length).toBeGreaterThan(0);
    for (const n of numbers) {
      expect(n).toBeGreaterThan(50);
    }
    for (let i = 1; i < numbers.length; i++) {
      expect(numbers[i]).toBeGreaterThanOrEqual(numbers[i - 1]!);
    }
  });

  it('clearing filter while sort remains preserves the sort over the full row set', async () => {
    const rows = makeRows();
    const getCellValue = (rowIndex: number, columnId: string) =>
      (rows[rowIndex] as Record<string, unknown>)?.[columnId];
    const ref = React.createRef<GridRef | null>();
    const { container } = render(
      <GridForge
        ref={ref}
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
      />
    );
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    // Apply filter + sort first.
    act(() => {
      (ref.current as unknown as { setFilterModel: (t: FilterExpression) => void })
        .setFilterModel({
          type: 'and',
          children: [
            { type: 'filter', columnId: 'amount', operator: 'gt', value: 50 } as FilterLeaf,
          ],
        });
    });
    act(() => {
      (ref.current as unknown as {
        setSortModel: (m: { columnId: string; direction: 'asc' | 'desc' }[]) => void;
      }).setSortModel([{ columnId: 'amount', direction: 'asc' }]);
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    // Clear the filter only.
    act(() => {
      (ref.current as unknown as { setFilterModel: (t: FilterExpression) => void })
        .setFilterModel({ type: 'and', children: [] });
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    // Sort still applies to the full row set (10 rows).
    const bodyCells = container.querySelectorAll(
      '[role="gridcell"][data-row-index][data-column-id="amount"]'
    );
    const numbers: number[] = [];
    bodyCells.forEach((el) => {
      const txt = el.textContent?.trim() ?? '';
      const n = Number(txt);
      if (!Number.isNaN(n)) numbers.push(n);
    });
    expect(numbers.length).toBe(10);
    for (let i = 1; i < numbers.length; i++) {
      expect(numbers[i]).toBeGreaterThanOrEqual(numbers[i - 1]!);
    }
    // Filter tree is the empty tree now.
    const got = (ref.current as unknown as { getFilterModel: () => FilterExpression })
      .getFilterModel();
    expect((got as { children: FilterExpression[] }).children.length).toBe(0);
  });
});
