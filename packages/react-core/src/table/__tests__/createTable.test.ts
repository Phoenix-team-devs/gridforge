/**
 * The table engine gives the same columns, header groups, cells, sorted and filtered rows and
 * sort-toggle steps as TanStack Table v8.21.3 did. The expectations and snapshots were written
 * while TanStack Table ran next to it as the oracle and gave the identical result.
 */
import { describe, it, expect } from 'vitest';
import { createTable, getSortedRowModel } from '../createTable';
import { sortingFns } from '../sortingFns';
import type { ColumnDef, SortingState, Table } from '../types';

type Person = {
  id: string;
  name: string;
  age?: number;
  born?: Date;
  code: string;
  address: { city: string };
  active: boolean;
};

const CITIES = ['Oslo', 'Rome', 'Lima', 'Kyiv'];
const NAMES = [
  'item 10',
  'Item 2',
  'item 1',
  'beta',
  'Alpha',
  'alpha',
  'item 02',
  'gamma 3b',
  '',
  'item 2',
];
// Fifteen rows, so the "auto" comparator (which reads rows from the eleventh on) sees data.
const DATA: Person[] = Array.from({ length: 15 }, (_, i) => ({
  id: `p${i}`,
  name: NAMES[i % NAMES.length]!,
  age: i % 4 === 0 ? undefined : (i * 7) % 11,
  born: i % 5 === 0 ? undefined : new Date(Date.UTC(2000, i % 3, (i * 3) % 28)),
  code: `A${(i * 13) % 20}`,
  address: { city: CITIES[i % CITIES.length]! },
  active: i % 2 === 0,
}));

const COLUMNS: ColumnDef<Person, any>[] = [
  { accessorKey: 'name', header: 'Name', sortingFn: 'alphanumeric', size: 220, minSize: 40 },
  {
    header: 'Details',
    columns: [
      { accessorFn: (r) => r.age, id: 'age', sortUndefined: 'last', sortDescFirst: false },
      { accessorKey: 'born', sortingFn: 'datetime', sortUndefined: -1, size: 5 },
      {
        id: 'more',
        header: () => 'More',
        columns: [
          {
            accessorKey: 'address.city',
            sortingFn: 'text',
            invertSorting: true,
            maxSize: 90,
            size: 400,
          },
          { accessorKey: 'code' },
        ],
      },
    ],
  },
  { accessorKey: 'active', sortingFn: 'basic', sortUndefined: false, enableMultiSort: false },
  { id: 'actions', header: 'Actions', cell: () => 'edit', enableGlobalFilter: false },
  { accessorKey: 'id', sortingFn: 'textCaseSensitive', enableSorting: false },
];

interface Setup {
  columns?: ColumnDef<Person, any>[];
  data?: Person[];
  sorting?: SortingState;
  columnOrder?: string[];
  globalFilter?: unknown;
  sortingFnsOption?: Record<string, (a: any, b: any, id: string) => number>;
}

const keep = (row: { original: Person }) => row.original.name.toLowerCase().includes('item');
const globalFilterFn = (row: { original: Person }, _id: string, value: unknown) =>
  value === 'items' ? keep(row) : true;

/** Our engine, driven the way the grid drives it. */
function ours(s: Setup) {
  let sorting = s.sorting ?? [];
  const table = createTable<Person>({
    data: s.data ?? DATA,
    columns: s.columns ?? COLUMNS,
    getSortedRowModel: getSortedRowModel(),
    globalFilterFn,
    sortingFns: s.sortingFnsOption,
    onSortingChange: (u) => {
      sorting = typeof u === 'function' ? u(sorting) : u;
      table.setOptions((o) => ({ ...o, state: { ...o.state, sorting } }));
    },
    state: { sorting, columnOrder: s.columnOrder ?? [], globalFilter: s.globalFilter },
  });
  return table as unknown as Table<Person>;
}

const fnName = (fn: unknown) => {
  return (
    Object.entries(sortingFns).find(([, f]) => f === fn)?.[0] ??
    (typeof fn === 'function' ? 'custom' : String(fn))
  );
};

/** Everything the grid reads from a table, as plain data. */
function snapshot(table: Table<Person>) {
  const rows = table.getRowModel().rows;
  return {
    rows: rows.map((r) => `${r.id}@${r.index}`),
    preSorted: table.getPreSortedRowModel().rows.map((r) => r.id),
    core: table.getCoreRowModel().rows.length,
    leafOrder: table.getAllLeafColumns().map((c) => c.id),
    visibleLeaf: table.getVisibleLeafColumns().map((c) => c.id),
    flat: table.getAllFlatColumns().map((c) => ({
      id: c.id,
      depth: c.depth,
      parent: c.parent?.id,
      leaves: c.getLeafColumns().map((l) => l.id),
      size: c.getSize(),
      canSort: c.getCanSort(),
      canMulti: c.getCanMultiSort(),
      canGlobal: c.getCanGlobalFilter(),
      visible: c.getIsVisible(),
      autoDir: c.getAutoSortDir(),
      firstDir: c.getFirstSortDir(),
      sorted: c.getIsSorted(),
      sortIndex: c.getSortIndex(),
      next: c.getNextSortingOrder(),
      sortingFn: c.accessorFn ? fnName(c.getSortingFn()) : null,
      def: (({ size, minSize, maxSize, sortingFn, sortUndefined }) => ({
        size,
        minSize,
        maxSize,
        sortingFn: typeof sortingFn === 'function' ? 'custom' : sortingFn,
        sortUndefined,
      }))(c.columnDef as any),
    })),
    headerGroups: table.getHeaderGroups().map((g) => ({
      id: g.id,
      depth: g.depth,
      headers: g.headers.map((h) => ({
        id: h.id,
        index: h.index,
        depth: h.depth,
        column: h.column.id,
        colSpan: h.colSpan,
        rowSpan: h.rowSpan,
        isPlaceholder: h.isPlaceholder,
        placeholderId: h.placeholderId,
        size: h.getSize(),
        group: h.headerGroup.id,
        sub: h.subHeaders.map((x) => x.id),
        leaves: h.getLeafHeaders().map((x) => x.id),
        rendered: renderTemplate(h.column.columnDef.header, h.getContext()),
      })),
    })),
    flatHeaders: table.getFlatHeaders().map((h) => h.id),
    cells: rows.slice(0, 4).map((r) =>
      r.getVisibleCells().map((c) => ({
        id: c.id,
        column: c.column.id,
        value: c.getValue(),
        render: c.renderValue(),
        rowIsCopyOrOriginal: c.row.id === r.id,
        rendered: renderTemplate(c.column.columnDef.cell, c.getContext()),
      }))
    ),
  };
}

function renderTemplate(template: unknown, context: unknown) {
  return typeof template === 'function'
    ? (template as (ctx: unknown) => unknown)(context)
    : template;
}

/** One line per field, so a snapshot diff names what moved. */
function compact(a: ReturnType<typeof snapshot>, full: boolean) {
  const line = (v: unknown) => JSON.stringify(v);
  return {
    rows: a.rows.join(' '),
    preSorted: a.preSorted.join(' '),
    leafOrder: a.leafOrder.join(' '),
    sort: a.flat.map((c) => line([c.id, c.sorted, c.sortIndex, c.next, c.sortingFn])).join(' '),
    headers: a.headerGroups.map((g) => line(g.headers.map((h) => [h.id, h.colSpan, h.rowSpan]))),
    // A date renders through `Date#toString`, which is in the machine's time zone; the value
    // itself (ISO, UTC) is in the line, so the rendered text is recorded as a marker.
    cells: a.cells.map((r) =>
      line(
        r.map((c) => [
          c.id,
          c.value,
          c.render,
          c.value instanceof Date && c.rendered === String(c.value) ? '<String(value)>' : c.rendered,
        ])
      )
    ),
    ...(full && {
      core: a.core,
      visibleLeaf: a.visibleLeaf.join(' '),
      flatHeaders: a.flatHeaders.join(' '),
      columns: a.flat.map((c) => line(c)),
      headerDetail: a.headerGroups.map((g) => line(g)),
    }),
  };
}

/** The snapshots were written while TanStack Table v8.21.3 gave the identical result. */
function same(s: Setup, full = false) {
  const a = snapshot(ours(s));
  expect(compact(a, full)).toMatchSnapshot();
  return a;
}

describe('createTable matches TanStack Table v8.21.3', () => {
  it('columns, nested header groups, default sizes and default renderers', () => {
    const snap = same({}, true);
    // TanStack's spans: a leaf's rowSpan is 0, placeholders carry the leaf below them.
    expect(
      snap.headerGroups.map((g) =>
        g.headers.map((h) => `${h.id}:${h.colSpan}x${h.rowSpan}${h.isPlaceholder ? 'p' : ''}`)
      )
    ).toEqual([
      [
        '1_name_2_name_name:1x0p',
        '1_Details_2_age_age:4x0',
        '1_active_2_active_active:1x0p',
        '1_actions_2_actions_actions:1x0p',
        '1_id_2_id_id:1x0p',
      ],
      [
        '2_name_name:1x0p',
        '2_age_age:1x0p',
        '2_born_born:1x0p',
        '2_more_address_city:2x0',
        '2_active_active:1x0p',
        '2_actions_actions:1x0p',
        '2_id_id:1x0p',
      ],
      [
        'name:1x0',
        'age:1x0',
        'born:1x0',
        'address_city:1x0',
        'code:1x0',
        'active:1x0',
        'actions:1x0',
        'id:1x0',
      ],
    ]);
    const size = (id: string) => snap.flat.find((c) => c.id === id)!.size;
    expect([size('name'), size('age'), size('born'), size('address_city'), size('code')]).toEqual([
      220, 150, 20, 90, 150,
    ]);
    // A group header is the sum of its leaves: age 150 + born 20 (min) + city 90 (max) + code 150.
    expect(snap.headerGroups[0]!.headers.map((h) => h.size)).toEqual([220, 410, 150, 150, 150]);
    expect(snap.flat.find((c) => c.id === 'code')!.def).toEqual({
      size: 150,
      minSize: 20,
      maxSize: Number.MAX_SAFE_INTEGER,
      sortingFn: 'auto',
      sortUndefined: 1,
    });
    expect(snap.cells[0]!.map((c) => c.rendered)).toEqual([
      'item 10',
      null,
      null,
      'Oslo',
      'A0',
      'true',
      'edit',
      'p0',
    ]);
  });

  it('column order puts the listed ids first, the rest after', () => {
    const snap = same({ columnOrder: ['code', 'missing', 'name', 'id'] });
    expect(snap.leafOrder).toEqual([
      'code',
      'name',
      'id',
      'age',
      'born',
      'address_city',
      'active',
      'actions',
    ]);
  });

  /** Row indexes after each sort below, as TanStack Table v8.21.3 ordered them. */
  const SORTED_IDS: number[][] = [
    [8, 4, 5, 14, 3, 13, 7, 2, 12, 1, 6, 9, 11, 0, 10],
    [0, 10, 1, 6, 9, 11, 2, 12, 7, 3, 13, 4, 5, 14, 8],
    [11, 5, 2, 13, 10, 7, 1, 9, 6, 3, 14, 0, 4, 8, 12],
    [3, 14, 6, 9, 1, 7, 10, 2, 13, 5, 11, 0, 4, 8, 12],
    [0, 5, 10, 12, 3, 6, 9, 1, 13, 4, 7, 11, 2, 14, 8],
    [8, 14, 2, 11, 7, 4, 13, 1, 9, 6, 3, 12, 0, 5, 10],
    [1, 5, 9, 13, 0, 4, 8, 12, 2, 6, 10, 14, 3, 7, 11],
    [3, 6, 9, 12, 1, 4, 7, 10, 13, 2, 5, 8, 11, 14, 0],
    [1, 3, 5, 7, 9, 11, 13, 0, 2, 4, 6, 8, 10, 12, 14],
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14],
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14],
    [8, 14, 4, 2, 12, 6, 10, 0, 5, 3, 13, 7, 9, 1, 11],
    [3, 7, 11, 10, 6, 2, 14, 0, 12, 4, 8, 5, 9, 1, 13],
  ];
  const SORTS: SortingState[] = [
    [{ id: 'name', desc: false }],
    [{ id: 'name', desc: true }],
    [{ id: 'age', desc: false }],
    [{ id: 'age', desc: true }],
    [{ id: 'born', desc: false }],
    [{ id: 'born', desc: true }],
    [{ id: 'address_city', desc: false }],
    [{ id: 'code', desc: true }],
    [{ id: 'active', desc: false }],
    [{ id: 'id', desc: false }],
    [{ id: 'missing', desc: false }],
    [
      { id: 'active', desc: true },
      { id: 'name', desc: false },
      { id: 'age', desc: true },
    ],
    [
      { id: 'address_city', desc: true },
      { id: 'born', desc: false },
    ],
  ];
  it.each(SORTS.map((s, i) => [JSON.stringify(s), s, i] as const))(
    'sorting %s',
    (_label, sorting, i) => {
      expect(same({ sorting }).rows.map((r) => Number(r.split('@')[0]))).toEqual(SORTED_IDS[i]);
    }
  );

  it('sorting a filtered model, and a custom comparator registered by key', () => {
    const byCodeNumber = (a: any, b: any, id: string) =>
      Number(a.getValue(id).slice(1)) - Number(b.getValue(id).slice(1));
    const columns = COLUMNS.map((c) =>
      (c as any).accessorKey === 'active'
        ? { ...c, sortingFn: 'byCode' as any, accessorKey: 'code', id: 'codeNum' }
        : c
    );
    const snap = same({
      columns,
      globalFilter: 'items',
      sorting: [{ id: 'codeNum', desc: false }],
      sortingFnsOption: { byCode: byCodeNumber },
    });
    expect(snap.rows).toEqual(['0@0', '11@11', '2@2', '10@10', '1@1', '12@12', '9@9', '6@6']);
  });

  it('the global filter keeps the same rows and row objects', () => {
    const snap = same({ globalFilter: 'items' });
    expect(snap.rows).toEqual(['0@0', '1@1', '2@2', '6@6', '9@9', '10@10', '11@11', '12@12']);
    const table = ours({ globalFilter: 'items' });
    expect(table.getRowModel().rows[1]).toBe(table.getCoreRowModel().rows[1]);
  });

  it('the auto comparator picks text, alphanumeric, datetime or basic from the rows', () => {
    const auto = COLUMNS.map((c) => ({ ...c, sortingFn: 'auto' as const }));
    same({ columns: auto, sorting: [{ id: 'name', desc: false }] });
    same({ columns: auto, sorting: [{ id: 'born', desc: false }] });
    same({ columns: auto, data: DATA.slice(0, 9), sorting: [{ id: 'code', desc: false }] });
  });

  it('toggleSorting steps through asc, desc, removed; multi adds and toggles', () => {
    const steps: Array<[string, boolean | undefined, boolean | undefined]> = [
      ['name', undefined, false],
      ['name', undefined, false],
      ['name', undefined, false],
      ['age', undefined, false],
      ['name', undefined, true],
      ['born', undefined, true],
      ['age', undefined, true],
      ['age', undefined, true],
      ['active', undefined, true],
      ['name', true, true],
      ['code', undefined, false],
      ['code', false, false],
    ];
    const run = (table: Table<Person>) =>
      steps.map(([id, desc, multi]) => {
        table.getColumn(id)!.toggleSorting(desc, multi);
        return JSON.stringify(table.getState().sorting);
      });
    const a = run(ours({}));
    expect(a).toMatchSnapshot();
    expect(a.slice(0, 4)).toEqual([
      '[{"id":"name","desc":false}]',
      '[{"id":"name","desc":true}]',
      '[]',
      '[{"id":"age","desc":false}]',
    ]);
  });

  it('memo keys: unchanged inputs keep every object, new data rebuilds rows', () => {
    const table = ours({ sorting: [{ id: 'name', desc: false }] }) as any;
    const rows = table.getRowModel().rows;
    const groups = table.getHeaderGroups();
    const cells = rows[0].getVisibleCells();
    table.setOptions((o: any) => ({ ...o, state: { ...o.state } }));
    expect(table.getRowModel().rows).toBe(rows);
    expect(table.getHeaderGroups()).toBe(groups);
    expect(rows[0].getVisibleCells()).toBe(cells);
    expect(cells[0].getContext()).toBe(cells[0].getContext());
    table.setOptions((o: any) => ({ ...o, data: [...DATA] }));
    expect(table.getRowModel().rows).not.toBe(rows);
    expect(table.getHeaderGroups()).toBe(groups);
  });

  it('memo keys: a state key the caller leaves out keeps its identity across setOptions', () => {
    const table = createTable<Person>({ data: DATA, columns: COLUMNS, state: {} });
    const groups = table.getHeaderGroups();
    const cells = table.getRowModel().rows[0]!.getVisibleCells();
    table.setOptions((o) => ({ ...o, state: {} }));
    expect(table.getState().columnOrder).toBe(table.getState().columnOrder);
    expect(table.getHeaderGroups()).toBe(groups);
    expect(table.getRowModel().rows[0]!.getVisibleCells()).toBe(cells);
  });
});
