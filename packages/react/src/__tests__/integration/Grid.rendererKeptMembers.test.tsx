/**
 * The TanStack Table members a cell or header renderer could reach before the grid moved to its own
 * table model, and that it still gets. Expected values were measured on the TanStack-backed grid.
 */
import { describe, it, expect, afterEach } from 'vitest';
import React from 'react';
import { render, cleanup } from '@testing-library/react';
import { GridForge } from '@gridforge/react';

const rows = [
  { id: 1, name: 'b', age: 30 },
  { id: 2, name: 'a', age: 20 },
  { id: 3, name: 'c', age: 30 },
];
const columns: any[] = [
  { accessorKey: 'id', header: 'ID', size: 60 },
  { accessorKey: 'name', header: 'Name', size: 120 },
  { accessorKey: 'age', header: 'Age' },
];
const getCellValue = (i: number, id: string) => (rows[i] as any)?.[id];
const ids = (xs: { id: string }[]) => xs.map((x) => x.id);

afterEach(cleanup);

describe('renderer objects keep the TanStack members derived from grid data', () => {
  it('row, column, header and table members return what the TanStack-backed grid returned', () => {
    const cells: any[] = [];
    const headers: any[] = [];
    render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        renderCell={(p: any) => {
          cells.push(p);
          return String(p.value);
        }}
        renderHeader={(p: any) => {
          headers.push(p.header);
          return 'h';
        }}
      />
    );
    const row = cells.find((p) => p.rowIndex === 1).row;
    const table = cells[0].cell.getContext().table;

    expect(row.getParentRow()).toBeUndefined();
    expect(ids(row.getParentRows())).toEqual([]);
    expect(ids(row.getLeafRows())).toEqual([]);
    expect([row.getUniqueValues('id'), row.getUniqueValues('name'), row.getUniqueValues('age')]).toEqual([
      [2],
      ['a'],
      [20],
    ]);

    const col = (id: string) => table.getColumn(id);
    expect(['id', 'name', 'age'].map((id) => [col(id).getIndex(), col(id).getIndex('center')])).toEqual([
      [0, 0],
      [1, 1],
      [2, 2],
    ]);
    expect(['id', 'name', 'age'].map((id) => [col(id).getIsFirstColumn(), col(id).getIsLastColumn()])).toEqual([
      [true, false],
      [false, false],
      [false, true],
    ]);
    expect(['id', 'name', 'age'].map((id) => [col(id).getStart(), col(id).getStart('center')])).toEqual([
      [0, 0],
      [60, 60],
      [180, 180],
    ]);
    expect(['id', 'name', 'age'].map((id) => [col(id).getAfter(), col(id).getAfter('center')])).toEqual([
      [270, 270],
      [150, 150],
      [0, 0],
    ]);

    const header = (id: string) => headers.find((h) => h.id === id);
    expect(['id', 'name', 'age'].map((id) => [header(id).getStart(), header(id).getStart('center')])).toEqual([
      [0, 0],
      [60, 60],
      [180, 180],
    ]);

    expect(table.getTotalSize()).toBe(330);
    expect(ids(table.getLeafHeaders())).toEqual(['id', 'name', 'age']);
    expect(table.getRowCount()).toBe(3);
  });
});
