/**
 * The TanStack Table members GridForge keeps on the objects a renderer receives (found in the
 * renderer's `row`, `cell.column`, `header` and `cell.getContext().table`). The snapshots were
 * written while TanStack Table v8.21.3, with the options the grid passed it, gave the same result.
 */
import { describe, it, expect } from 'vitest';
import { createTable, getSortedRowModel } from '../createTable';
import type { ColumnDef, Table } from '../types';

type P = { id: number; name: string; age: number; city: string };
const DATA: P[] = [
  { id: 1, name: 'b', age: 30, city: 'x' },
  { id: 2, name: 'a', age: 20, city: 'y' },
  { id: 3, name: 'c', age: 30, city: 'x' },
];
const FLAT: ColumnDef<P, any>[] = [
  { accessorKey: 'id', size: 60 },
  { accessorKey: 'name', size: 120, getUniqueValues: (r: P) => [r.name, r.name.toUpperCase()] } as any,
  { accessorKey: 'age' },
  { accessorKey: 'city', size: 10, minSize: 40 },
];
const NESTED: ColumnDef<P, any>[] = [
  { accessorKey: 'id', size: 60 },
  {
    id: 'g1',
    header: 'G1',
    columns: [
      { accessorKey: 'name', size: 120 },
      { id: 'g2', header: 'G2', columns: [{ accessorKey: 'age' }, { accessorKey: 'city', size: 70 }] },
    ],
  } as any,
];

function make(columns: ColumnDef<P, any>[], columnOrder: string[] = []): Table<P> {
  return createTable<P>({
    data: DATA,
    columns,
    getSortedRowModel: getSortedRowModel(),
    state: { sorting: [], columnOrder },
  }) as unknown as Table<P>;
}

function kept(table: Table<P>) {
  const ids = (xs: { id: string }[]) => xs.map((x) => x.id);
  const positions = [undefined, 'center', 'left', 'right'] as const;
  return {
    columns: table.getAllFlatColumns().map((c) => [
      c.id,
      ...positions.map((p) => [
        c.getIndex(p as any),
        c.getIsFirstColumn(p as any),
        c.getIsLastColumn(p as any),
        c.getStart(p as any),
        c.getAfter(p as any),
      ]),
    ]),
    headers: table.getHeaderGroups().map((g) => g.headers.map((h) => [h.id, h.index, h.getStart()])),
    leafHeaders: table.getLeafHeaders().map((h) => [h.id, h.headerGroup?.id ?? null]),
    totalSize: table.getTotalSize(),
    rowCount: table.getRowCount(),
    rows: table.getRowModel().rows.map((r) => [
      r.id,
      r.getParentRow()?.id ?? null,
      ids(r.getParentRows()),
      ids(r.getLeafRows()),
      table.getAllLeafColumns().map((c) => r.getUniqueValues(c.id)),
      r.getUniqueValues('missing') ?? 'undefined',
    ]),
  };
}

describe('members kept from TanStack Table v8.21.3', () => {
  for (const [name, columns, order] of [
    ['flat', FLAT, []],
    ['flat, column order', FLAT, ['age', 'id']],
    ['nested groups', NESTED, []],
    ['nested groups, column order', NESTED, ['city', 'id']],
  ] as const) {
    it(name, () => {
      // One line per item, so a snapshot diff names what moved.
      const k = kept(make(columns as any, [...order]));
      const line = (v: unknown) => JSON.stringify(v);
      expect({
        columns: k.columns.map(line),
        headers: k.headers.map(line),
        leafHeaders: line(k.leafHeaders),
        totalSize: k.totalSize,
        rowCount: k.rowCount,
        rows: k.rows.map(line),
      }).toMatchSnapshot();
    });
  }

  it('getRowCount counts the displayed rows, after the global filter', () => {
    const table = createTable<P>({
      data: DATA,
      columns: FLAT,
      getSortedRowModel: getSortedRowModel(),
      globalFilterFn: (row, columnId, value) => row.getValue(columnId) === value,
      state: { sorting: [], globalFilter: 30 },
    }) as unknown as Table<P>;
    expect(table.getRowCount()).toBe(2);
    expect(table.getCoreRowModel().rows).toHaveLength(3);
  });

  it('getUniqueValues caches per column', () => {
    let calls = 0;
    const table = make([{ accessorKey: 'id', getUniqueValues: () => [++calls] } as any]);
    const row = table.getRowModel().rows[0]!;
    expect(row.getUniqueValues('id')).toEqual([1]);
    expect(row.getUniqueValues('id')).toEqual([1]);
    expect(calls).toBe(1);
  });
});
