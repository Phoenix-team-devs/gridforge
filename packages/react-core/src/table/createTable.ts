/**
 * GridForge's table engine: columns, rows, cells, header groups, multi-column sorting and the
 * global filter, in TanStack Table v8's shape. It is the part of TanStack Table v8.21.3 the grid
 * used, with the same results, the same object identities and the same memo keys, so cell memos,
 * row-index maps and sort order behave exactly as before.
 *
 * Not carried over (the grid never set them): column visibility, pinning, sizing state, grouping,
 * expansion, pagination, row selection, per-column filter functions, `getSubRows`.
 *
 * The algorithms follow TanStack Table v8.21.3 (MIT License, Copyright (c) 2016 Tanner Linsley;
 * full notice in `./sortingFns.ts`).
 */
import type {
  Cell,
  CellContext,
  Column,
  ColumnDef,
  ColumnFiltersState,
  ColumnOrderState,
  ColumnPinningPosition,
  Header,
  HeaderGroup,
  OnChangeFn,
  Row,
  RowData,
  RowModel,
  SortingFn,
  SortingState,
  Table,
  TableState,
  Updater,
} from './types';
import { reSplitAlphaNumeric, sortingFns as builtInSortingFns } from './sortingFns';

/** A global filter test: does `row` pass for `columnId`? */
export type GlobalFilterFn<TData extends RowData> = (
  row: Row<TData>,
  columnId: string,
  filterValue: any
) => boolean;

export interface TableOptions<TData extends RowData> {
  data: TData[];
  columns: ColumnDef<TData, any>[];
  /** Controlled state. Missing keys take the defaults (`[]`, `undefined`). */
  state?: Partial<TableState>;
  onSortingChange?: OnChangeFn<SortingState>;
  onColumnOrderChange?: OnChangeFn<ColumnOrderState>;
  onGlobalFilterChange?: OnChangeFn<any>;
  /** Without it there is no global filtering. */
  globalFilterFn?: GlobalFilterFn<TData>;
  getColumnCanGlobalFilter?: (column: Column<TData, unknown>) => boolean;
  /** Comparators reachable by key from `columnDef.sortingFn`; they win over the built-ins. */
  sortingFns?: Record<string, SortingFn<any>>;
  enableSorting?: boolean;
  enableMultiSort?: boolean;
  enableGlobalFilter?: boolean;
  sortDescFirst?: boolean;
  isMultiSortEvent?: (event: unknown) => boolean;
  /** The sorted row model; omitted, rows are not sorted. Usually `getSortedRowModel()`. */
  getSortedRowModel?: (table: EngineTable<TData>) => () => RowModel<TData>;
  getRowId?: (originalRow: TData, index: number) => string;
  /** What `renderValue()` returns for `undefined` / `null`. Default `null`. */
  renderFallbackValue?: any;
}

/** The engine's table: the public `Table` plus what the hook that owns it needs. */
export interface EngineTable<TData extends RowData> extends Table<TData> {
  options: TableOptions<TData>;
  setOptions(updater: Updater<TableOptions<TData>>): void;
}

const DEFAULT_SIZE = 150;
const DEFAULT_MIN_SIZE = 20;
const DEFAULT_MAX_SIZE = Number.MAX_SAFE_INTEGER;

const functionalUpdate = <T>(updater: Updater<T>, input: T): T =>
  typeof updater === 'function' ? (updater as (old: T) => T)(input) : updater;

/** Recomputes `fn` only when one of the dependencies changes identity. */
function memo<TDeps extends readonly unknown[], TResult>(
  getDeps: () => [...TDeps],
  fn: (...deps: TDeps) => TResult
): () => TResult {
  let deps: readonly unknown[] = [];
  let result: TResult;
  return () => {
    const next = getDeps();
    if (next.length === deps.length && next.every((d, i) => d === deps[i])) return result;
    deps = next;
    result = fn(...(next as unknown as TDeps));
    return result;
  };
}

export function createTable<TData extends RowData>(
  options: TableOptions<TData>
): EngineTable<TData> {
  const table = {} as EngineTable<TData> & {
    _getOrderColumnsFn: () => (columns: Column<TData, unknown>[]) => Column<TData, unknown>[];
    _getFlatColumnsById: () => Record<string, Column<TData, unknown>>;
    _getSortedRowModel?: () => RowModel<TData>;
  };
  let state = resolveState(options.state);

  // Built once: `columnDef.header` / `cell` fall back to these, as TanStack's defaults did.
  const defaultColumnDef: Partial<ColumnDef<TData, unknown>> = {
    header: (props: any) => {
      const def = props.header.column.columnDef;
      if (def.accessorKey) return def.accessorKey;
      if (def.accessorFn) return def.id;
      return null;
    },
    cell: (props: CellContext<TData, unknown>) =>
      (props.renderValue<any>() as any)?.toString?.() ?? null,
    sortingFn: 'auto',
    sortUndefined: 1,
    size: DEFAULT_SIZE,
    minSize: DEFAULT_MIN_SIZE,
    maxSize: DEFAULT_MAX_SIZE,
  };

  table.options = options;
  table.setOptions = (updater) => {
    table.options = functionalUpdate(updater, table.options);
    state = resolveState(table.options.state);
  };
  table.getState = () => state;

  // ─── Columns ───────────────────────────────────────────────────────────────
  table.getAllColumns = memo(
    () => [table.options.columns],
    (defs) => {
      const recurse = (
        columnDefs: ColumnDef<TData, unknown>[],
        parent?: Column<TData, unknown>,
        depth = 0
      ): Column<TData, unknown>[] =>
        columnDefs.map((def) => {
          const column = createColumn(
            table,
            { ...defaultColumnDef, ...def } as ColumnDef<TData, unknown>,
            depth,
            parent
          );
          const children = (def as { columns?: ColumnDef<TData, unknown>[] }).columns;
          column.columns = children ? recurse(children, column, depth + 1) : [];
          return column;
        });
      return recurse(defs as ColumnDef<TData, unknown>[]);
    }
  );
  table.getAllFlatColumns = memo(
    () => [table.getAllColumns()],
    (all) => all.flatMap((c) => c.getFlatColumns())
  );
  table._getFlatColumnsById = memo(
    () => [table.getAllFlatColumns()],
    (flat) => {
      const byId: Record<string, Column<TData, unknown>> = {};
      for (const c of flat) byId[c.id] = c;
      return byId;
    }
  );
  // `columnOrder` ids first (in that order), then every other column in definition order.
  table._getOrderColumnsFn = memo(
    () => [state.columnOrder],
    (columnOrder) => (columns: Column<TData, unknown>[]) => {
      if (!columnOrder?.length) return columns;
      const order = [...columnOrder];
      const rest = [...columns];
      const ordered: Column<TData, unknown>[] = [];
      while (rest.length && order.length) {
        const id = order.shift();
        const found = rest.findIndex((c) => c.id === id);
        if (found > -1) ordered.push(rest.splice(found, 1)[0]!);
      }
      return [...ordered, ...rest];
    }
  );
  table.getAllLeafColumns = memo(
    () => [table.getAllColumns(), table._getOrderColumnsFn()],
    (all, orderColumns) => orderColumns(all.flatMap((c) => c.getLeafColumns()))
  );
  table.getVisibleFlatColumns = memo(
    () => [table.getAllFlatColumns()],
    (cols) => cols.filter((c) => c.getIsVisible())
  );
  table.getVisibleLeafColumns = memo(
    () => [table.getAllLeafColumns()],
    (cols) => cols.filter((c) => c.getIsVisible())
  );
  table.getColumn = (columnId) => table._getFlatColumnsById()[columnId];

  // ─── Headers ───────────────────────────────────────────────────────────────
  table.getHeaderGroups = memo(
    () => [table.getAllColumns(), table.getVisibleLeafColumns()],
    (all, leaves) => buildHeaderGroups(all, leaves, table)
  );
  table.getFlatHeaders = memo(
    () => [table.getHeaderGroups()],
    (groups) => groups.flatMap((g) => g.headers)
  );
  // TanStack builds these from its 'center' header family (ids carry a `center_` prefix); with no
  // pinning state the center family holds every visible leaf column.
  table.getLeafHeaders = memo(
    () => [table.getAllColumns(), table.getVisibleLeafColumns()],
    (all, leaves) =>
      buildHeaderGroups(all, leaves, table, 'center')[0]?.headers.flatMap((h) =>
        h.getLeafHeaders()
      ) ?? []
  );
  table.getTotalSize = () =>
    table.getHeaderGroups()[0]?.headers.reduce((sum, h) => sum + h.getSize(), 0) ?? 0;

  // ─── Row models ────────────────────────────────────────────────────────────
  table.getCoreRowModel = memo(
    () => [table.options.data],
    (data) => {
      const model: RowModel<TData> = { rows: [], flatRows: [], rowsById: {} };
      for (let i = 0; i < data.length; i++) {
        const original = data[i]!;
        const id = table.options.getRowId?.(original, i) ?? String(i);
        const row = createRow(table, id, original, i);
        model.flatRows.push(row);
        model.rowsById[row.id] = row;
        model.rows.push(row);
      }
      return model;
    }
  );
  table.getPreFilteredRowModel = () => table.getCoreRowModel();
  table.getFilteredRowModel = memo(
    () => [table.getPreFilteredRowModel(), state.columnFilters, state.globalFilter],
    (model, columnFilters, globalFilter) => {
      if (!model.rows.length || (!columnFilters?.length && !globalFilter)) return model;
      const filterFn = table.options.globalFilterFn;
      const columns = table.getAllLeafColumns().filter((c) => c.getCanGlobalFilter());
      // Per-column filter functions are not supported (the grid never set any), so only the
      // global filter can drop a row. A row passes when one filterable column passes.
      const test =
        globalFilter && filterFn && columns.length
          ? (row: Row<TData>) => columns.some((c) => filterFn(row, c.id, globalFilter))
          : () => true;
      const out: RowModel<TData> = { rows: [], flatRows: [], rowsById: {} };
      for (const row of model.rows) {
        if (!test(row)) continue;
        out.rows.push(row);
        out.flatRows.push(row);
        out.rowsById[row.id] = row;
      }
      return out;
    }
  );
  table.getPreSortedRowModel = () => table.getFilteredRowModel();
  table.getSortedRowModel = () => {
    if (!table._getSortedRowModel && table.options.getSortedRowModel) {
      table._getSortedRowModel = table.options.getSortedRowModel(table);
    }
    return table._getSortedRowModel ? table._getSortedRowModel() : table.getPreSortedRowModel();
  };
  table.getRowModel = () => table.getSortedRowModel();
  table.getRowCount = () => table.getRowModel().rows.length;
  table.getRow = (id, searchAll) => {
    const row =
      (searchAll ? table.getSortedRowModel() : table.getRowModel()).rowsById[id] ??
      table.getCoreRowModel().rowsById[id];
    if (!row) throw new Error(`getRow could not find row with ID: ${id}`);
    return row;
  };

  // ─── State setters ─────────────────────────────────────────────────────────
  table.setSorting = (updater) => table.options.onSortingChange?.(updater);
  table.resetSorting = () => table.setSorting([]);
  table.setGlobalFilter = (updater) => table.options.onGlobalFilterChange?.(updater);
  table.resetGlobalFilter = () => table.setGlobalFilter(undefined);
  table.setColumnOrder = (updater) => table.options.onColumnOrderChange?.(updater);
  table.resetColumnOrder = () => table.setColumnOrder([]);

  return table;
}

// One shared empty array per key, so a key the caller leaves out keeps its identity across
// `setOptions` calls and does not break the memos keyed on it.
const NO_SORTING: SortingState = [];
const NO_COLUMN_FILTERS: ColumnFiltersState = [];
const NO_COLUMN_ORDER: ColumnOrderState = [];

function resolveState(state: Partial<TableState> | undefined): TableState {
  return {
    sorting: NO_SORTING,
    columnFilters: NO_COLUMN_FILTERS,
    columnOrder: NO_COLUMN_ORDER,
    globalFilter: undefined,
    ...state,
  };
}

type InternalTable<TData extends RowData> = EngineTable<TData> & {
  _getOrderColumnsFn: () => (columns: Column<TData, unknown>[]) => Column<TData, unknown>[];
};

function createColumn<TData extends RowData>(
  table: InternalTable<TData>,
  columnDef: ColumnDef<TData, unknown>,
  depth: number,
  parent?: Column<TData, unknown>
): Column<TData, unknown> {
  const def = columnDef as ColumnDef<TData, unknown> & {
    id?: string;
    accessorKey?: string;
    accessorFn?: (row: TData, index: number) => unknown;
    header?: unknown;
  };
  const accessorKey = def.accessorKey;
  const id =
    def.id ??
    (accessorKey ? accessorKey.replace(/\./g, '_') : undefined) ??
    (typeof def.header === 'string' ? def.header : undefined);

  let accessorFn: ((row: TData, index: number) => unknown) | undefined;
  if (def.accessorFn) {
    accessorFn = def.accessorFn;
  } else if (accessorKey) {
    accessorFn = accessorKey.includes('.')
      ? (originalRow) => {
          let result = originalRow as any;
          for (const key of accessorKey.split('.')) result = result?.[key];
          return result;
        }
      : (originalRow) => (originalRow as any)[accessorKey];
  }

  if (!id) {
    throw new Error(
      def.accessorFn
        ? 'Columns require an id when using an accessorFn'
        : 'Columns require an id when using a non-string header'
    );
  }

  const column = {
    id: String(id),
    accessorFn,
    parent,
    depth,
    columnDef,
    columns: [],
  } as unknown as Column<TData, unknown>;

  // Built on first call: `column.columns` is filled in after the column is created.
  column.getFlatColumns = memo(
    () => [true],
    (_once: boolean) => [column, ...column.columns.flatMap((c) => c.getFlatColumns())]
  );
  column.getLeafColumns = memo(
    () => [table._getOrderColumnsFn()],
    (orderColumns) =>
      column.columns.length
        ? orderColumns(column.columns.flatMap((c) => c.getLeafColumns()))
        : [column]
  );
  column.getSize = () =>
    Math.min(
      Math.max(def.minSize ?? DEFAULT_MIN_SIZE, def.size ?? DEFAULT_SIZE),
      def.maxSize ?? DEFAULT_MAX_SIZE
    );
  // No visibility state: a leaf is always visible, a group when one of its children is.
  column.getIsVisible = () =>
    column.columns.length ? column.columns.some((c) => c.getIsVisible()) : true;
  // `position` as TanStack takes it; no pinning state, so 'left' and 'right' hold no columns.
  const leavesAt = (position?: ColumnPinningPosition | 'center') =>
    position === 'left' || position === 'right' ? [] : table.getVisibleLeafColumns();
  column.getIndex = (position) => leavesAt(position).findIndex((c) => c.id === column.id);
  column.getIsFirstColumn = (position) => leavesAt(position)[0]?.id === column.id;
  column.getIsLastColumn = (position) => {
    const leaves = leavesAt(position);
    return leaves[leaves.length - 1]?.id === column.id;
  };
  column.getStart = (position) =>
    leavesAt(position)
      .slice(0, column.getIndex(position))
      .reduce((sum, c) => sum + c.getSize(), 0);
  column.getAfter = (position) =>
    leavesAt(position)
      .slice(column.getIndex(position) + 1)
      .reduce((sum, c) => sum + c.getSize(), 0);
  column.getCanGlobalFilter = () =>
    (def.enableGlobalFilter ?? true) &&
    (table.options.enableGlobalFilter ?? true) &&
    (table.options.getColumnCanGlobalFilter?.(column) ?? true) &&
    !!column.accessorFn;

  // ─── Sorting ───────────────────────────────────────────────────────────────
  column.getAutoSortingFn = () => {
    // `slice(10)` (rows from the eleventh on) is kept exactly as TanStack wrote it.
    const firstRows = table.getFilteredRowModel().flatRows.slice(10);
    let isString = false;
    for (const row of firstRows) {
      const value = row?.getValue(column.id);
      if (Object.prototype.toString.call(value) === '[object Date]')
        return builtInSortingFns.datetime;
      if (typeof value === 'string') {
        isString = true;
        if (value.split(reSplitAlphaNumeric).length > 1) return builtInSortingFns.alphanumeric;
      }
    }
    return isString ? builtInSortingFns.text : builtInSortingFns.basic;
  };
  column.getAutoSortDir = () =>
    typeof table.getFilteredRowModel().flatRows[0]?.getValue(column.id) === 'string'
      ? 'asc'
      : 'desc';
  column.getSortingFn = () => {
    const option = def.sortingFn;
    if (typeof option === 'function') return option;
    if (option === 'auto') return column.getAutoSortingFn();
    return (table.options.sortingFns?.[option as string] ??
      builtInSortingFns[option as keyof typeof builtInSortingFns]) as SortingFn<TData>;
  };
  column.getFirstSortDir = () =>
    (def.sortDescFirst ?? table.options.sortDescFirst ?? column.getAutoSortDir() === 'desc')
      ? 'desc'
      : 'asc';
  column.getNextSortingOrder = () => {
    const first = column.getFirstSortDir();
    const isSorted = column.getIsSorted();
    if (!isSorted) return first;
    if (isSorted !== first) return false; // asc, desc, then removed
    return isSorted === 'desc' ? 'asc' : 'desc';
  };
  column.getCanSort = () =>
    (def.enableSorting ?? true) && (table.options.enableSorting ?? true) && !!column.accessorFn;
  column.getCanMultiSort = () =>
    def.enableMultiSort ?? table.options.enableMultiSort ?? !!column.accessorFn;
  column.getIsSorted = () => {
    const sort = table.getState().sorting?.find((d) => d.id === column.id);
    return !sort ? false : sort.desc ? 'desc' : 'asc';
  };
  column.getSortIndex = () => table.getState().sorting?.findIndex((d) => d.id === column.id) ?? -1;
  column.toggleSorting = (desc, multi) => {
    const nextSortingOrder = column.getNextSortingOrder();
    const hasManualValue = typeof desc !== 'undefined' && desc !== null;
    table.setSorting((old) => {
      const existing = old?.find((d) => d.id === column.id);
      const existingIndex = old?.findIndex((d) => d.id === column.id);
      const nextDesc = hasManualValue ? desc! : nextSortingOrder === 'desc';
      let action: 'add' | 'remove' | 'toggle' | 'replace';
      if (old?.length && column.getCanMultiSort() && multi) {
        action = existing ? 'toggle' : 'add';
      } else if (old?.length && existingIndex !== old.length - 1) {
        action = 'replace';
      } else {
        action = existing ? 'toggle' : 'replace';
      }
      if (action === 'toggle' && !hasManualValue && !nextSortingOrder) action = 'remove';
      if (action === 'add') return [...old, { id: column.id, desc: nextDesc }];
      if (action === 'toggle')
        return old.map((d) => (d.id === column.id ? { ...d, desc: nextDesc } : d));
      if (action === 'remove') return old.filter((d) => d.id !== column.id);
      return [{ id: column.id, desc: nextDesc }];
    });
  };
  column.clearSorting = () =>
    table.setSorting((old) => (old?.length ? old.filter((d) => d.id !== column.id) : []));
  column.getToggleSortingHandler = () => {
    const canSort = column.getCanSort();
    return (e: unknown) => {
      if (!canSort) return;
      (e as { persist?: () => void })?.persist?.();
      const isMulti =
        table.options.isMultiSortEvent ?? ((ev: unknown) => !!(ev as MouseEvent)?.shiftKey);
      column.toggleSorting(undefined, column.getCanMultiSort() ? isMulti(e) : false);
    };
  };

  return column;
}

function createRow<TData extends RowData>(
  table: EngineTable<TData>,
  id: string,
  original: TData,
  index: number
): Row<TData> {
  const valuesCache: Record<string, unknown> = {};
  const row = {
    id,
    index,
    original,
    depth: 0,
    parentId: undefined,
    subRows: [],
    getValue: (columnId: string) => {
      if (Object.prototype.hasOwnProperty.call(valuesCache, columnId)) return valuesCache[columnId];
      const column = table.getColumn(columnId);
      if (!column?.accessorFn) return undefined;
      valuesCache[columnId] = column.accessorFn(original, index);
      return valuesCache[columnId];
    },
    renderValue: (columnId: string) => row.getValue(columnId) ?? fallback(table),
  } as unknown as Row<TData>;
  row.getAllCells = memo(
    () => [table.getAllLeafColumns()],
    (leaves) => leaves.map((column) => createCell(table, row, column, column.id))
  );
  let uniqueValuesCache: Record<string, unknown[]> | undefined;
  row.getParentRow = () => (row.parentId ? table.getRow(row.parentId, true) : undefined);
  row.getParentRows = () => {
    const parents: Row<TData>[] = [];
    for (let p = row.getParentRow(); p; p = p.getParentRow()) parents.push(p);
    return parents.reverse();
  };
  row.getLeafRows = () => row.subRows.flatMap((r) => [r, ...r.getLeafRows()]);
  row.getUniqueValues = <TValue>(columnId: string): TValue[] => {
    const cache = (uniqueValuesCache ??= {});
    if (Object.prototype.hasOwnProperty.call(cache, columnId)) return cache[columnId] as TValue[];
    const column = table.getColumn(columnId);
    if (!column?.accessorFn) return undefined as unknown as TValue[];
    const own = (column.columnDef as { getUniqueValues?: (r: TData, i: number) => unknown[] })
      .getUniqueValues;
    cache[columnId] = own ? own(original, index) : [row.getValue(columnId)];
    return cache[columnId] as TValue[];
  };
  // No visibility or pinning state: the visible cells are all cells, in leaf-column order.
  row.getVisibleCells = memo(
    () => [row.getAllCells()],
    (cells) => cells.filter((c) => c.column.getIsVisible())
  );
  return row;
}

const fallback = (table: EngineTable<any>) =>
  table.options.renderFallbackValue === undefined ? null : table.options.renderFallbackValue;

/** One cell. Its `getContext()` object is created once and reused. */
export function createCell<TData extends RowData, TValue>(
  table: Table<TData>,
  row: Row<TData>,
  column: Column<TData, TValue>,
  columnId: string
): Cell<TData, TValue> {
  let context: CellContext<TData, TValue> | undefined;
  const cell: Cell<TData, TValue> = {
    id: `${row.id}_${column.id}`,
    row,
    column,
    getValue: () => row.getValue(columnId),
    renderValue: () => cell.getValue() ?? fallback(table as EngineTable<TData>),
    getContext: () =>
      (context ??= {
        table,
        column,
        row,
        cell,
        getValue: cell.getValue,
        renderValue: cell.renderValue,
      }),
  };
  return cell;
}

function createHeader<TData extends RowData>(
  table: Table<TData>,
  column: Column<TData, unknown>,
  options: {
    id?: string;
    isPlaceholder?: boolean;
    placeholderId?: string;
    index: number;
    depth: number;
  }
): Header<TData, unknown> {
  const header: Header<TData, unknown> = {
    id: options.id ?? column.id,
    column,
    index: options.index,
    isPlaceholder: !!options.isPlaceholder,
    placeholderId: options.placeholderId,
    depth: options.depth,
    subHeaders: [],
    colSpan: 0,
    rowSpan: 0,
    headerGroup: null!,
    getLeafHeaders: () => {
      const leaves: Header<TData, unknown>[] = [];
      const recurse = (h: Header<TData, unknown>) => {
        if (h.subHeaders?.length) h.subHeaders.map(recurse);
        leaves.push(h);
      };
      recurse(header);
      return leaves;
    },
    getContext: () => ({ table, header, column }),
    getStart: () => {
      if (header.index > 0) {
        const previous = header.headerGroup.headers[header.index - 1]!;
        return previous.getStart() + previous.getSize();
      }
      return 0;
    },
    getSize: () => {
      let sum = 0;
      const recurse = (h: Header<TData, unknown>) => {
        if (h.subHeaders.length) h.subHeaders.forEach(recurse);
        else sum += h.column.getSize() ?? 0;
      };
      recurse(header);
      return sum;
    },
  };
  return header;
}

/** Header rows, top first; group headers span their leaves, placeholders fill the gaps. */
function buildHeaderGroups<TData extends RowData>(
  allColumns: Column<TData, unknown>[],
  columnsToGroup: Column<TData, unknown>[],
  table: Table<TData>,
  headerFamily?: 'center'
): HeaderGroup<TData>[] {
  let maxDepth = 0;
  const findMaxDepth = (columns: Column<TData, unknown>[], depth = 1) => {
    maxDepth = Math.max(maxDepth, depth);
    columns
      .filter((c) => c.getIsVisible())
      .forEach((c) => {
        if (c.columns?.length) findMaxDepth(c.columns, depth + 1);
      });
  };
  findMaxDepth(allColumns);

  const headerGroups: HeaderGroup<TData>[] = [];
  const createHeaderGroup = (headersToGroup: Header<TData, unknown>[], depth: number) => {
    const headerGroup: HeaderGroup<TData> = {
      depth,
      id: [headerFamily, `${depth}`].filter(Boolean).join('_'),
      headers: [],
    };
    const pendingParentHeaders: Header<TData, unknown>[] = [];

    headersToGroup.forEach((headerToGroup) => {
      const latestPending = pendingParentHeaders[pendingParentHeaders.length - 1];
      const isLeafHeader = headerToGroup.column.depth === headerGroup.depth;
      let column: Column<TData, unknown>;
      let isPlaceholder = false;
      if (isLeafHeader && headerToGroup.column.parent) {
        column = headerToGroup.column.parent;
      } else {
        column = headerToGroup.column;
        isPlaceholder = true;
      }
      if (latestPending && latestPending.column === column) {
        latestPending.subHeaders.push(headerToGroup);
      } else {
        const header = createHeader(table, column, {
          id: [headerFamily, depth, column.id, headerToGroup?.id].filter(Boolean).join('_'),
          isPlaceholder,
          placeholderId: isPlaceholder
            ? `${pendingParentHeaders.filter((d) => d.column === column).length}`
            : undefined,
          depth,
          index: pendingParentHeaders.length,
        });
        header.subHeaders.push(headerToGroup);
        pendingParentHeaders.push(header);
      }
      headerGroup.headers.push(headerToGroup);
      headerToGroup.headerGroup = headerGroup;
    });

    headerGroups.push(headerGroup);
    if (depth > 0) createHeaderGroup(pendingParentHeaders, depth - 1);
  };

  const bottomHeaders = columnsToGroup.map((column, index) =>
    createHeader(table, column, { depth: maxDepth, index })
  );
  createHeaderGroup(bottomHeaders, maxDepth - 1);
  headerGroups.reverse();

  const recurseHeadersForSpans = (
    headers: Header<TData, unknown>[]
  ): { colSpan: number; rowSpan: number }[] =>
    headers
      .filter((h) => h.column.getIsVisible())
      .map((header) => {
        let colSpan = 0;
        let childRowSpans = [0];
        if (header.subHeaders?.length) {
          childRowSpans = [];
          recurseHeadersForSpans(header.subHeaders).forEach((child) => {
            colSpan += child.colSpan;
            childRowSpans.push(child.rowSpan);
          });
        } else {
          colSpan = 1;
        }
        const rowSpan = Math.min(...childRowSpans);
        header.colSpan = colSpan;
        header.rowSpan = rowSpan;
        return { colSpan, rowSpan };
      });
  recurseHeadersForSpans(headerGroups[0]?.headers ?? []);

  return headerGroups;
}

/** The sorted row model: a stable multi-column sort over the pre-sorted rows (shallow row copies). */
export function getSortedRowModel<TData extends RowData>(): (
  table: Table<TData>
) => () => RowModel<TData> {
  return (table) =>
    memo(
      () => [table.getState().sorting, table.getPreSortedRowModel()],
      (sorting, rowModel) => {
        if (!rowModel.rows.length || !sorting?.length) return rowModel;

        const available = sorting.filter((s) => table.getColumn(s.id)?.getCanSort());
        const info: Record<
          string,
          {
            sortUndefined?: false | -1 | 1 | 'first' | 'last';
            invertSorting?: boolean;
            sortingFn: SortingFn<TData>;
          }
        > = {};
        available.forEach((s) => {
          const column = table.getColumn(s.id);
          if (!column) return;
          const def = column.columnDef as {
            sortUndefined?: false | -1 | 1 | 'first' | 'last';
            invertSorting?: boolean;
          };
          info[s.id] = {
            sortUndefined: def.sortUndefined,
            invertSorting: def.invertSorting,
            sortingFn: column.getSortingFn(),
          };
        });

        const sortedFlatRows: Row<TData>[] = [];
        // Shallow copies, as TanStack made: a comparator cache keyed by row object lives one pass.
        const sorted = rowModel.rows.map((row) => ({ ...row }));
        sorted.sort((rowA, rowB) => {
          for (let i = 0; i < available.length; i += 1) {
            const entry = available[i]!;
            const column = info[entry.id]!;
            const sortUndefined = column.sortUndefined;
            const isDesc = entry?.desc ?? false;
            let sortInt = 0;
            if (sortUndefined) {
              const aUndefined = rowA.getValue(entry.id) === undefined;
              const bUndefined = rowB.getValue(entry.id) === undefined;
              if (aUndefined || bUndefined) {
                if (sortUndefined === 'first') return aUndefined ? -1 : 1;
                if (sortUndefined === 'last') return aUndefined ? 1 : -1;
                sortInt =
                  aUndefined && bUndefined ? 0 : aUndefined ? sortUndefined : -sortUndefined;
              }
            }
            if (sortInt === 0) sortInt = column.sortingFn(rowA, rowB, entry.id);
            if (sortInt !== 0) {
              if (isDesc) sortInt *= -1;
              if (column.invertSorting) sortInt *= -1;
              return sortInt;
            }
          }
          return rowA.index - rowB.index;
        });
        sorted.forEach((row) => sortedFlatRows.push(row));

        return { rows: sorted, flatRows: sortedFlatRows, rowsById: rowModel.rowsById };
      }
    );
}
