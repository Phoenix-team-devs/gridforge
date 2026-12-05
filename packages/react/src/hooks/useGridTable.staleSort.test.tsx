/**
 * After a sort pass, the next row-model read with unchanged data
 * returns the pass's own model; it does not build a second one from the unsorted rows.
 */
import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { FilterExpression, GridColumn } from '@gridforge/react-core';
import { useGridTable } from './useGridTable';

const rows = [{ v: 3 }, { v: 1 }, { v: 2 }];
const columns = [
  { id: 'v', accessorKey: 'v', sortingFn: 'basic' },
] as unknown as GridColumn<unknown>[];
const noFilter: FilterExpression = { type: 'and', children: [] };
const noop = () => {};

describe('useGridTable stale sort', () => {
  it('reads the sort pass model, not a rebuilt one, on the calls after the pass', () => {
    const { result } = renderHook(() =>
      useGridTable({
        rowCount: rows.length,
        rows,
        getCellValue: (r: number, c: string) => (rows[r] as Record<string, unknown>)[c],
        enhancedColumns: columns,
        columnOrder: [],
        setColumnOrder: noop,
        filterModel: noFilter,
        setFilterModel: noop,
      })
    );
    act(() => result.current.setSorting([{ id: 'v', desc: false }]));
    const { table, displayToRaw } = result.current;
    expect(displayToRaw).toEqual([1, 2, 0]);
    const model = table.getRowModel();
    expect(table.getRowModel()).toBe(model);
    // The sort pass returns TanStack's row copies; a rebuilt model would hold the core rows.
    const core = table.getCoreRowModel().rows;
    expect(model.rows.some((r) => core.includes(r))).toBe(false);
  });
});
