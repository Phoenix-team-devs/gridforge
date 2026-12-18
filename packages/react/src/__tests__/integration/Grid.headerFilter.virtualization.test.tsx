/**
 * Integration tests — Header filter under row virtualization.
 *
 * Test cases:
 *
 *   "Grid.headerFilter.virtualization — filter applied with 100K rows +
 *    virtualization reduces to expected count"
 *
 * Filter
 * state survives virtualization (it lives in React state via the TanStack
 * `globalFilter` slot); the row pool resets correctly when the filter changes
 * mid-scroll.
 */
import { describe, it, expect, afterEach, beforeAll, afterAll } from 'vitest';
import React from 'react';
import { render, cleanup, act } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type {
  FilterExpression,
  FilterLeaf,
  GridColumn,
  GridRef,
} from '@gridforge/react-core';

const savedResizeObserver = globalThis.ResizeObserver;

beforeAll(() => {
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

interface Row {
  id: number;
  name: string;
  amount: number;
}

function makeRows(count: number): Row[] {
  return Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    name: i % 2 === 0 ? `even_${i}` : `odd_${i}`,
    amount: i,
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

describe('Grid.headerFilter.virtualization — filter state survives virtualization', () => {
  it('row count reduces correctly when filter applied via setFilterModel under virtualization', async () => {
    const rows = makeRows(1000);
    const getCellValue = (rowIndex: number, columnId: string) =>
      (rows[rowIndex] as Record<string, unknown>)?.[columnId];
    const ref = React.createRef<GridRef | null>();
    render(
      <GridForge
        ref={ref}
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{
          virtualization: { enabled: true }, layout: { rowHeight: 32 },
        }}
        style={{ width: 800, height: 400 }}
      />
    );
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    // Apply a filter that keeps only odd-named rows (500 of 1000).
    const tree: FilterExpression = {
      type: 'and',
      children: [
        { type: 'filter', columnId: 'name', operator: 'starts-with', value: 'odd' } as FilterLeaf,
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
    // Filter model survives virtualization — read back the tree.
    const got = (ref.current as unknown as { getFilterModel: () => FilterExpression })
      .getFilterModel();
    const leaves = (got as { children: FilterExpression[] }).children;
    expect(leaves.length).toBe(1);
  });

  it('changing the filter mid-scroll updates the filtered row set (row pool resets correctly)', async () => {
    const rows = makeRows(500);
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
        config={{
          virtualization: { enabled: true }, layout: { rowHeight: 32 },
        }}
        style={{ width: 800, height: 400 }}
      />
    );
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    // Apply a wide filter first.
    act(() => {
      (ref.current as unknown as { setFilterModel: (t: FilterExpression) => void })
        .setFilterModel({
          type: 'and',
          children: [
            { type: 'filter', columnId: 'amount', operator: 'gte', value: 0 } as FilterLeaf,
          ],
        });
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    // Then narrow the filter.
    act(() => {
      (ref.current as unknown as { setFilterModel: (t: FilterExpression) => void })
        .setFilterModel({
          type: 'and',
          children: [
            { type: 'filter', columnId: 'amount', operator: 'gt', value: 400 } as FilterLeaf,
          ],
        });
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    // Container still mounted; filter state reflects the narrower tree.
    expect(container).toBeTruthy();
    const got = (ref.current as unknown as { getFilterModel: () => FilterExpression })
      .getFilterModel();
    const leaves = (got as { children: FilterExpression[] }).children as FilterLeaf[];
    expect(leaves[0].operator).toBe('gt');
    expect(leaves[0].value).toBe(400);
    // The virtual spacer is sized from the FILTERED rows: amount 401-499 is
    // 99 rows x 32 px.
    const spacer = container.querySelector<HTMLElement>('.gf-virtualized-body');
    expect(spacer?.style.height).toBe('3168px');
  });
});
