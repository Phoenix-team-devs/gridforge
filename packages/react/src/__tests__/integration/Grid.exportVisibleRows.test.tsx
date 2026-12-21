/**
 * `gridRef.current.export()` writes the rows the grid shows: the rows left after filtering, in the
 * order they are displayed. With no sort and no filter it writes every row in data order.
 */
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import React from 'react';
import { render, cleanup, act } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type {
  ExportConfig,
  ExportedRows,
  FilterExpression,
  FilterLeaf,
  GridColumn,
  GridRef,
} from '@gridforge/react-core';

interface Row {
  name: string;
  amount: number;
}

const rows: Row[] = [
  { name: 'Ada', amount: 30 },
  { name: 'Grace', amount: 10 },
  { name: 'Alan', amount: 20 },
];

const columns: GridColumn<Row>[] = [
  { id: 'name', accessorKey: 'name', header: 'Name' },
  {
    id: 'amount',
    accessorKey: 'amount',
    header: 'Amount',
    headerFilter: true,
    meta: { format: { type: 'number' } },
  } as GridColumn<Row>,
];

type TestRef = GridRef & {
  setSortModel: (m: { columnId: string; direction: 'asc' | 'desc' }[]) => void;
  setFilterModel: (t: FilterExpression) => void;
  export: (o: {
    format: 'csv';
    exportedRows?: ExportedRows;
    onProgress?: (p: { totalRows?: number }) => void;
  }) => Promise<{ success: boolean; rowCount: number }>;
};

let blobs: Blob[] = [];

beforeEach(() => {
  blobs = [];
  // jsdom has no object URLs; keep the blob the export hands to the download.
  URL.createObjectURL = vi.fn((b: Blob) => {
    blobs.push(b);
    return 'blob:test';
  }) as typeof URL.createObjectURL;
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  cleanup();
});

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

function readBlob(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
}

let container: HTMLElement;

/** The Name cells of the rows the grid renders, top to bottom (not the header's filter-row cell). */
function shownNames(): string[] {
  return Array.from(
    container.querySelectorAll('[role="gridcell"][data-row-index][data-column-id="name"]'),
    (el) => el.textContent?.trim() ?? ''
  );
}

async function renderGrid(exportConfig?: ExportConfig) {
  const ref = React.createRef<GridRef | null>();
  ({ container } = render(
    <GridForge
      ref={ref}
      config={exportConfig ? { export: exportConfig } : undefined}
      rows={rows}
      columns={columns}
      getCellValue={(r, c) => (rows[r] as unknown as Record<string, unknown>)?.[c]}
      onCellChange={() => {}}
    />
  ));
  await flush();
  return () => ref.current as unknown as TestRef;
}

/** Exports CSV and returns the Name column of each data row. */
async function exportNames(grid: TestRef): Promise<string[]> {
  const names = await exportedNames(grid);
  // The export is what the grid shows.
  expect(names).toEqual(shownNames());
  return names;
}

async function exportedNames(grid: TestRef, exportedRows?: ExportedRows): Promise<string[]> {
  let result: { success: boolean; rowCount: number } | undefined;
  const before = blobs.length;
  await act(async () => {
    result = await grid.export(exportedRows ? { format: 'csv', exportedRows } : { format: 'csv' });
  });
  if (result!.rowCount === 0) return [];
  // A new file was written; never read a previous export's blob.
  expect(blobs).toHaveLength(before + 1);
  const text = (await readBlob(blobs[blobs.length - 1])).replace(/^﻿/, '');
  return text
    .split('\r\n')
    .slice(1)
    .map((line) => line.split(',')[0]);
}

const amountAbove = (n: number): FilterExpression => ({
  type: 'and',
  children: [{ type: 'filter', columnId: 'amount', operator: 'gt', value: n } as FilterLeaf],
});

describe('Grid export follows the displayed rows', () => {
  it('without sort or filter, exports every row in data order', async () => {
    const grid = await renderGrid();
    expect(await exportNames(grid())).toEqual(['Ada', 'Grace', 'Alan']);
  });

  it('exports rows in the sorted order', async () => {
    const grid = await renderGrid();
    act(() => grid().setSortModel([{ columnId: 'name', direction: 'asc' }]));
    await flush();
    expect(await exportNames(grid())).toEqual(['Ada', 'Alan', 'Grace']);
    act(() => grid().setSortModel([{ columnId: 'name', direction: 'desc' }]));
    await flush();
    expect(await exportNames(grid())).toEqual(['Grace', 'Alan', 'Ada']);
    act(() => grid().setSortModel([{ columnId: 'amount', direction: 'asc' }]));
    await flush();
    expect(await exportNames(grid())).toEqual(['Grace', 'Alan', 'Ada']);
  });

  it('leaves out rows a filter hides', async () => {
    const grid = await renderGrid();
    act(() => grid().setFilterModel(amountAbove(15)));
    await flush();
    expect(await exportNames(grid())).toEqual(['Ada', 'Alan']);
  });

  it('applies filter and sort together', async () => {
    const grid = await renderGrid();
    act(() => grid().setFilterModel(amountAbove(15)));
    act(() => grid().setSortModel([{ columnId: 'amount', direction: 'asc' }]));
    await flush();
    expect(await exportNames(grid())).toEqual(['Alan', 'Ada']);
  });

  it('reports the exported row count as the progress total', async () => {
    const grid = await renderGrid();
    act(() => grid().setFilterModel(amountAbove(15)));
    await flush();
    const totals: (number | undefined)[] = [];
    await act(async () => {
      await (
        grid().export as (o: {
          format: 'csv';
          onProgress: (p: { totalRows?: number }) => void;
        }) => Promise<unknown>
      )({ format: 'csv', onProgress: (p) => totals.push(p.totalRows) });
    });
    expect(totals.filter((t) => t !== undefined)).toEqual([2, 2]);
  });

  it('exports no rows when the filter hides every row', async () => {
    const grid = await renderGrid();
    act(() => grid().setFilterModel(amountAbove(100)));
    await flush();
    let result: { success: boolean; rowCount: number } | undefined;
    await act(async () => {
      result = await grid().export({ format: 'csv' });
    });
    expect(result!.rowCount).toBe(0);
    expect(blobs).toHaveLength(0);
  });

  it('a ref handle the app kept from before a filter and sort exports the rows shown now', async () => {
    const grid = await renderGrid();
    const kept = grid();
    act(() => kept.setFilterModel(amountAbove(15)));
    act(() => kept.setSortModel([{ columnId: 'amount', direction: 'asc' }]));
    await flush();
    expect(await exportNames(kept)).toEqual(['Alan', 'Ada']);
  });

  it('exports every row again after the filter and sort are cleared', async () => {
    const grid = await renderGrid();
    act(() => grid().setFilterModel(amountAbove(15)));
    act(() => grid().setSortModel([{ columnId: 'amount', direction: 'asc' }]));
    await flush();
    act(() => grid().setFilterModel({ type: 'and', children: [] }));
    act(() => grid().setSortModel([]));
    await flush();
    expect(await exportNames(grid())).toEqual(['Ada', 'Grace', 'Alan']);
  });
});

describe('exportedRows: which rows an export writes', () => {
  const shown = ['Alan', 'Ada']; // amount > 15, sorted by amount ascending
  const all = ['Ada', 'Grace', 'Alan']; // data order

  async function filteredAndSortedGrid(exportConfig?: ExportConfig) {
    const grid = await renderGrid(exportConfig);
    act(() => grid().setSortModel([{ columnId: 'amount', direction: 'asc' }]));
    act(() => grid().setFilterModel(amountAbove(15)));
    await flush();
    expect(shownNames()).toEqual(shown);
    return grid;
  }

  it("config.export.exportedRows: 'all' exports every row in data order", async () => {
    const grid = await filteredAndSortedGrid({ exportedRows: 'all' });
    expect(await exportedNames(grid())).toEqual(all);
  });

  it("config.export.exportedRows: 'filteredAndSorted' exports the shown rows", async () => {
    const grid = await filteredAndSortedGrid({ exportedRows: 'filteredAndSorted' });
    expect(await exportedNames(grid())).toEqual(shown);
  });

  it('a per-format setting overrides config.export.exportedRows, both ways', async () => {
    let grid = await filteredAndSortedGrid({
      exportedRows: 'filteredAndSorted',
      formats: { csv: { exportedRows: 'all' } },
    });
    expect(await exportedNames(grid())).toEqual(all);
    cleanup();
    grid = await filteredAndSortedGrid({
      exportedRows: 'all',
      formats: { csv: { exportedRows: 'filteredAndSorted' } },
    });
    expect(await exportedNames(grid())).toEqual(shown);
  });

  it("another format's setting does not change CSV", async () => {
    const grid = await filteredAndSortedGrid({
      formats: { excel: { exportedRows: 'all' }, pdf: { exportedRows: 'all' } },
    });
    expect(await exportedNames(grid())).toEqual(shown);
  });

  it('the export call overrides the per-format and the general setting, both ways', async () => {
    let grid = await filteredAndSortedGrid({
      exportedRows: 'filteredAndSorted',
      formats: { csv: { exportedRows: 'filteredAndSorted' } },
    });
    expect(await exportedNames(grid(), 'all')).toEqual(all);
    cleanup();
    grid = await filteredAndSortedGrid({
      exportedRows: 'all',
      formats: { csv: { exportedRows: 'all' } },
    });
    expect(await exportedNames(grid(), 'filteredAndSorted')).toEqual(shown);
  });

  it("with 'all', the progress total is every row", async () => {
    const grid = await filteredAndSortedGrid();
    const totals: (number | undefined)[] = [];
    await act(async () => {
      await grid().export({
        format: 'csv',
        exportedRows: 'all',
        onProgress: (p) => totals.push(p.totalRows),
      });
    });
    expect(totals.filter((t) => t !== undefined)).toEqual([3, 3]);
  });
});
