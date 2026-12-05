/**
 * Integration tests — Status bar `FilterActiveIndicator` consumes
 * `isFilterActive(filterModel)`.
 *
 * Test cases:
 *
 *   "Grid.headerFilter.statusBarIntegration — FilterActiveIndicator reads
 *    isFilterActive(filterModel)"
 *
 * The indicator
 * derives its visibility from the boolean predicate over the tree (not from
 * `columnFilters.length`).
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

function makeRows(count: number): Row[] {
  return Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    name: `n${i}`,
    amount: i * 10,
  }));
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

const getCellValue = (rowIndex: number, columnId: string) =>
  (makeRows(20)[rowIndex] as Record<string, unknown>)?.[columnId];

describe('Grid.headerFilter.statusBarIntegration — FilterActiveIndicator transitions on tree changes', () => {
  it('initially: no filter → indicator absent', async () => {
    const { container } = render(
      <GridForge
        rows={makeRows(20)}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{ statusBar: { enabled: true } }}
      />
    );
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(
      container.querySelector('.gf-status-bar__indicator--filter-active')
    ).toBeNull();
  });

  it('applying a filter → indicator appears with "Filter active" text', async () => {
    const ref = React.createRef<GridRef | null>();
    const { container } = render(
      <GridForge
        ref={ref}
        rows={makeRows(20)}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{ statusBar: { enabled: true } }}
      />
    );
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    const tree: FilterExpression = {
      type: 'and',
      children: [
        { type: 'filter', columnId: 'name', operator: 'contains', value: 'n5' } as FilterLeaf,
      ],
    };
    act(() => {
      (ref.current as unknown as { setFilterModel: (t: FilterExpression) => void })
        .setFilterModel(tree);
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    const indicator = container.querySelector(
      '.gf-status-bar__indicator--filter-active'
    );
    expect(indicator).toBeTruthy();
    expect(indicator?.textContent).toContain('Filter active');
  });

  it('clearing the filter → indicator transitions back to absent', async () => {
    const ref = React.createRef<GridRef | null>();
    const { container } = render(
      <GridForge
        ref={ref}
        rows={makeRows(20)}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{ statusBar: { enabled: true } }}
      />
    );
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    // Apply.
    act(() => {
      (ref.current as unknown as { setFilterModel: (t: FilterExpression) => void })
        .setFilterModel({
          type: 'and',
          children: [
            { type: 'filter', columnId: 'name', operator: 'contains', value: 'n5' } as FilterLeaf,
          ],
        });
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(
      container.querySelector('.gf-status-bar__indicator--filter-active')
    ).toBeTruthy();
    // Clear.
    act(() => {
      (ref.current as unknown as { setFilterModel: (t: FilterExpression) => void })
        .setFilterModel({ type: 'and', children: [] });
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(
      container.querySelector('.gf-status-bar__indicator--filter-active')
    ).toBeNull();
  });

  it('is-empty leaf (operator with no value) → indicator appears (operator always counts as active)', async () => {
    const ref = React.createRef<GridRef | null>();
    const { container } = render(
      <GridForge
        ref={ref}
        rows={makeRows(20)}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{ statusBar: { enabled: true } }}
      />
    );
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    act(() => {
      (ref.current as unknown as { setFilterModel: (t: FilterExpression) => void })
        .setFilterModel({
          type: 'and',
          children: [
            { type: 'filter', columnId: 'name', operator: 'is-empty', value: null } as FilterLeaf,
          ],
        });
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    // `is-empty` ignoresValue → leaf is always active.
    const indicator = container.querySelector(
      '.gf-status-bar__indicator--filter-active'
    );
    expect(indicator).toBeTruthy();
  });
});
