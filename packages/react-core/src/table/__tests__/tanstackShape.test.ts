/**
 * The table types keep TanStack Table's shape: the same consumer source (columns, renderers,
 * handlers, a comparator, code reading `cell.getContext().table`) type-checks against GridForge's
 * types and against `@tanstack/react-table`'s. The TypeScript compiler runs on the source for real;
 * a deliberate mistake must fail, so a checker that does not run cannot pass.
 */
import { describe, it, expect } from 'vitest';
import ts from 'typescript';
import { resolve } from 'path';

const DIR = resolve(__dirname);
const GRIDFORGE_TYPES = resolve(DIR, '../types');
const ROOT = resolve(DIR, '../../../../..');

/** Code a TanStack Table user writes, with `TABLE` standing for the module the types come from. */
const CONSUMER_SOURCE = `
import type {
  ColumnDef, Row, Cell, Column, Header, HeaderGroup, Table, CellContext, HeaderContext,
  RowModel, SortingFn, BuiltInSortingFn, SortingState, ColumnSort, AccessorFn,
} from 'TABLE';

type Person = { id: string; name: string; age: number; address: { city: string } };

const byAge: SortingFn<Person> = (rowA, rowB, columnId) =>
  rowA.getValue<number>(columnId) - rowB.getValue<number>(columnId);
const builtIn: BuiltInSortingFn = 'alphanumeric';
const ageOf: AccessorFn<Person, number> = (row, index) => row.age + index;

export const columns: ColumnDef<Person>[] = [
  { accessorKey: 'name', header: 'Name', cell: (info) => String(info.getValue()), size: 200, minSize: 50, maxSize: 400 },
  {
    accessorFn: ageOf, id: 'age', header: () => 'Age', sortingFn: byAge, enableSorting: true,
    sortUndefined: 'last', invertSorting: false, sortDescFirst: true, enableMultiSort: false,
  },
  { accessorKey: 'address.city', header: (ctx: HeaderContext<Person, unknown>) => ctx.column.id },
  { id: 'actions', header: 'Actions', cell: ({ row }) => row.original.id, enableGlobalFilter: false },
  { header: 'Group', columns: [{ accessorKey: 'id' }] },
  { accessorKey: 'age', sortingFn: builtIn, footer: ({ table }) => table.getRowModel().rows.length },
  { accessorKey: 'name', id: 'plain', enableHiding: false, enableResizing: false, enablePinning: false },
];

export function readCell(cell: Cell<Person, unknown>): unknown[] {
  const ctx: CellContext<Person, unknown> = cell.getContext();
  const table: Table<Person> = ctx.table;
  table.setGlobalFilter('x');
  table.resetGlobalFilter();
  table.setSorting((old: SortingState) => [...old, { id: 'age', desc: true }]);
  const column: Column<Person, unknown> | undefined = table.getColumn('age');
  column?.toggleSorting(false, true);
  const groups: HeaderGroup<Person>[] = table.getHeaderGroups();
  const header: Header<Person, unknown> = groups[0].headers[0];
  const model: RowModel<Person> = table.getRowModel();
  const first: ColumnSort | undefined = table.getState().sorting[0];
  return [
    cell.getValue(), cell.renderValue(), cell.row.original.name, ctx.row.index, header.getSize(),
    header.isPlaceholder, header.colSpan, header.column.columnDef.header, cell.column.getIsSorted(),
    cell.column.getSortIndex(), cell.column.getCanSort(), cell.column.getSize(),
    cell.row.getVisibleCells().length, model.rows[0]?.id, first?.desc, table.getPreSortedRowModel().rows,
  ];
}

export function onEdit(row: Row<Person>): string {
  return row.id + row.original.name + String(row.getValue('age')) + row.index;
}
`;

/** GridForge's own surface, written the TanStack way. */
const GRIDFORGE_SOURCE = `
import type { GridColumn, CellRendererProps, CellEditStartHandler, HeaderRendererProps } from '../../types';
import type { SortingFn, Row } from '../types';

type Person = { id: string; name: string; age: number };

const byName: SortingFn<Person> = (a, b, id) => String(a.getValue(id)).localeCompare(String(b.getValue(id)));

export const columns: GridColumn<Person>[] = [
  { accessorKey: 'name', header: 'Name', sortingFn: byName, meta: { format: { type: 'number' } } },
  { accessorFn: (r) => r.age, id: 'age', sortingFn: 'gridforgeBoolean' },
  { accessorKey: 'age', sortingFn: 'datetime', cell: (info) => info.row.original.name },
  { header: 'Group', columns: [{ accessorKey: 'id' }] },
];

export const render = (p: CellRendererProps<Person>) =>
  [p.cell.getContext().table.getRowModel().rows.length, p.row.original.age, p.cell.column.id];
export const start: CellEditStartHandler<Person> = (rowIndex, columnId, row: Row<Person>) =>
  void [rowIndex, columnId, row.original.name];
export const header = (p: HeaderRendererProps<Person>) => p.column.header;
`;

function diagnostics(source: string, fileName = 'consumer.ts'): string[] {
  const file = resolve(DIR, fileName);
  const options: ts.CompilerOptions = {
    strict: true,
    noEmit: true,
    skipLibCheck: true,
    target: ts.ScriptTarget.ES2020,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    jsx: ts.JsxEmit.ReactJSX,
    types: [],
    lib: ['lib.es2020.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'],
    // The repo's own workspace aliases (tsconfig.json), so GridForge's sources resolve.
    baseUrl: ROOT,
    paths: {
      '@gridforge/core': ['packages/core/src'],
      '@gridforge/react-core': ['packages/react-core/src'],
    },
  };
  const host = ts.createCompilerHost(options);
  const { getSourceFile, fileExists, readFile } = host;
  host.getSourceFile = (name, version, ...rest) =>
    name === file
      ? ts.createSourceFile(name, source, version)
      : getSourceFile(name, version, ...rest);
  host.fileExists = (name) => name === file || fileExists(name);
  host.readFile = (name) => (name === file ? source : readFile(name));
  // vite-env.d.ts declares `process` the way the repo's own type-check does.
  const program = ts.createProgram([file, resolve(ROOT, 'vite-env.d.ts')], options, host);
  return ts
    .getPreEmitDiagnostics(program)
    .map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'));
}

describe('table types keep TanStack Table’s shape', () => {
  it('TanStack-style consumer code type-checks against GridForge’s types', () => {
    expect(diagnostics(CONSUMER_SOURCE.replace("'TABLE'", `'${GRIDFORGE_TYPES}'`))).toEqual([]);
  }, 60_000);

  it('the same consumer code type-checks against @tanstack/react-table (the oracle)', () => {
    expect(diagnostics(CONSUMER_SOURCE.replace("'TABLE'", "'@tanstack/react-table'"))).toEqual([]);
  }, 60_000);

  it('GridForge’s public column, renderer and handler types read the same way', () => {
    expect(diagnostics(GRIDFORGE_SOURCE)).toEqual([]);
  }, 60_000);

  it('a wrong comparator key or row field is an error (the checker runs)', () => {
    const wrong = CONSUMER_SOURCE.replace("'TABLE'", `'${GRIDFORGE_TYPES}'`)
      .replace(
        "const builtIn: BuiltInSortingFn = 'alphanumeric';",
        "const builtIn: BuiltInSortingFn = 'nope';"
      )
      .replace('row.original.id, enableGlobalFilter', 'row.original.missing, enableGlobalFilter');
    const errors = diagnostics(wrong);
    expect(errors).toEqual([
      `Type '"nope"' is not assignable to type 'BuiltInSortingFn'.`,
      "Property 'missing' does not exist on type 'Person'.",
    ]);
  }, 60_000);
});
