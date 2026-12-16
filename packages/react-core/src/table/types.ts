/**
 * GridForge's own table model types.
 *
 * They keep the names and generics of TanStack Table v8's types, so a column object literal written
 * for TanStack Table is a valid GridForge column (a value typed with TanStack's own `ColumnDef` type
 * is not assignable, as before) and code that reads `row.original`, `row.getValue(id)`,
 * `cell.getContext()` or a `SortingFn` reads the same here. Only the members GridForge's engine
 * provides are declared; see `createTable.ts`.
 */
/** Any row object. */
export type RowData = unknown | object | any[];

/** A new value, or a function of the old one. */
export type Updater<T> = T | ((old: T) => T);
export type OnChangeFn<T> = (updaterOrValue: Updater<T>) => void;

/** Reads a cell value from the row object. */
export type AccessorFn<TData extends RowData, TValue = unknown> = (
  originalRow: TData,
  index: number
) => TValue;

/**
 * A header, cell or footer renderer: a string, or a function of the context. The function is
 * checked bivariantly (as React's event handler types are), so a renderer typed for TanStack
 * Table's context fits too.
 */
export type ColumnDefTemplate<TProps extends object> =
  | string
  | { bivarianceHack(props: TProps): any }['bivarianceHack'];

export type StringOrTemplateHeader<TData extends RowData, TValue> =
  | string
  | ColumnDefTemplate<HeaderContext<TData, TValue>>;

/** Free-form column metadata. GridForge's `GridColumn` narrows it to its own `meta`. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars, @typescript-eslint/no-empty-interface
export interface ColumnMeta<TData extends RowData, TValue> {}

export type SortDirection = 'asc' | 'desc';

/** Compares two rows on one column: negative, zero or positive, ascending. */
export type SortingFn<TData extends RowData> = {
  bivarianceHack(rowA: Row<TData>, rowB: Row<TData>, columnId: string): number;
}['bivarianceHack'];

/** The built-in comparator keys. */
export type BuiltInSortingFn =
  | 'alphanumeric'
  | 'alphanumericCaseSensitive'
  | 'text'
  | 'textCaseSensitive'
  | 'datetime'
  | 'basic';

export type SortingFnOption<TData extends RowData> = 'auto' | BuiltInSortingFn | SortingFn<TData>;

export interface ColumnSort {
  id: string;
  desc: boolean;
}
export type SortingState = ColumnSort[];
export type ColumnOrderState = string[];
export type ColumnPinningPosition = false | 'left' | 'right';
export interface ColumnFilter {
  id: string;
  value: unknown;
}
export type ColumnFiltersState = ColumnFilter[];

export interface ColumnDefBase<TData extends RowData, TValue = unknown> {
  footer?: ColumnDefTemplate<HeaderContext<TData, TValue>>;
  cell?: ColumnDefTemplate<CellContext<TData, TValue>>;
  meta?: ColumnMeta<TData, TValue>;
  /** Width in px before the grid's own sizing; default 150, clamped to `minSize`/`maxSize`. */
  size?: number;
  /** Default 20. */
  minSize?: number;
  /** Default `Number.MAX_SAFE_INTEGER`. */
  maxSize?: number;
  enableSorting?: boolean;
  enableMultiSort?: boolean;
  invertSorting?: boolean;
  sortDescFirst?: boolean;
  /** Where `undefined` values sort. Default `1` (after defined values when ascending). */
  sortUndefined?: false | -1 | 1 | 'first' | 'last';
  sortingFn?: SortingFnOption<TData>;
  /** `false` leaves this column out of the global filter's column check. */
  enableGlobalFilter?: boolean;
  /** Accepted for TanStack Table compatibility; has no effect in GridForge. */
  enableHiding?: boolean;
  /** Accepted for TanStack Table compatibility; has no effect in GridForge (pin with `pinned`). */
  enablePinning?: boolean;
  /** Accepted for TanStack Table compatibility; has no effect in GridForge. */
  enableResizing?: boolean;
  /** Accepted for TanStack Table compatibility; has no effect in GridForge (use `headerFilter`). */
  enableColumnFilter?: boolean;
  /** Accepted for TanStack Table compatibility; has no effect in GridForge (use `filter`). */
  filterFn?: unknown;
  /** Accepted for TanStack Table compatibility; has no effect in GridForge. */
  getUniqueValues?: AccessorFn<TData, unknown[]>;
  /** Accepted for TanStack Table compatibility; has no effect in GridForge. */
  enableGrouping?: boolean;
  /** Accepted for TanStack Table compatibility; has no effect in GridForge. */
  getGroupingValue?: (row: TData) => any;
  /** Accepted for TanStack Table compatibility; has no effect in GridForge (use `aggregation`). */
  aggregationFn?: unknown;
  /** Accepted for TanStack Table compatibility; has no effect in GridForge. */
  aggregatedCell?: ColumnDefTemplate<CellContext<TData, TValue>>;
}

export interface StringHeaderIdentifier {
  header: string;
  id?: string;
}
export interface IdIdentifier<TData extends RowData, TValue> {
  id: string;
  header?: StringOrTemplateHeader<TData, TValue>;
}
type ColumnIdentifiers<TData extends RowData, TValue> =
  | IdIdentifier<TData, TValue>
  | StringHeaderIdentifier;

export type DisplayColumnDef<TData extends RowData, TValue = unknown> = ColumnDefBase<
  TData,
  TValue
> &
  ColumnIdentifiers<TData, TValue>;

interface GroupColumnDefBase<TData extends RowData, TValue = unknown> extends ColumnDefBase<
  TData,
  TValue
> {
  columns?: ColumnDef<TData, any>[];
}
export type GroupColumnDef<TData extends RowData, TValue = unknown> = GroupColumnDefBase<
  TData,
  TValue
> &
  ColumnIdentifiers<TData, TValue>;

export interface AccessorFnColumnDefBase<
  TData extends RowData,
  TValue = unknown,
> extends ColumnDefBase<TData, TValue> {
  accessorFn: AccessorFn<TData, TValue>;
}
export type AccessorFnColumnDef<TData extends RowData, TValue = unknown> = AccessorFnColumnDefBase<
  TData,
  TValue
> &
  ColumnIdentifiers<TData, TValue>;

export interface AccessorKeyColumnDefBase<
  TData extends RowData,
  TValue = unknown,
> extends ColumnDefBase<TData, TValue> {
  id?: string;
  // eslint-disable-next-line @typescript-eslint/ban-types
  accessorKey: (string & {}) | keyof TData;
}
export type AccessorKeyColumnDef<
  TData extends RowData,
  TValue = unknown,
> = AccessorKeyColumnDefBase<TData, TValue> & Partial<ColumnIdentifiers<TData, TValue>>;

export type AccessorColumnDef<TData extends RowData, TValue = unknown> =
  | AccessorKeyColumnDef<TData, TValue>
  | AccessorFnColumnDef<TData, TValue>;

/** A column definition, in TanStack Table's shape. */
export type ColumnDef<TData extends RowData, TValue = unknown> =
  | DisplayColumnDef<TData, TValue>
  | GroupColumnDef<TData, TValue>
  | AccessorColumnDef<TData, TValue>;

export interface CellContext<TData extends RowData, TValue> {
  table: Table<TData>;
  column: Column<TData, TValue>;
  row: Row<TData>;
  cell: Cell<TData, TValue>;
  getValue<TTValue = TValue>(): TTValue;
  renderValue<TTValue = TValue>(): TTValue | null;
}

export interface HeaderContext<TData extends RowData, TValue> {
  table: Table<TData>;
  header: Header<TData, TValue>;
  column: Column<TData, TValue>;
}

export interface Column<TData extends RowData, TValue = unknown> {
  id: string;
  depth: number;
  parent?: Column<TData, TValue>;
  columns: Column<TData, TValue>[];
  columnDef: ColumnDef<TData, TValue>;
  accessorFn?: AccessorFn<TData, TValue>;
  getFlatColumns(): Column<TData, TValue>[];
  getLeafColumns(): Column<TData, TValue>[];
  /** `size` (default 150) clamped to `minSize` (default 20) and `maxSize`. */
  getSize(): number;
  getIsVisible(): boolean;
  /**
   * Position among the visible leaf columns. GridForge keeps no pinning state on the table
   * model, so `'left'` and `'right'` hold no columns and `'center'` (or no argument) holds all.
   */
  getIndex(position?: ColumnPinningPosition | 'center'): number;
  getIsFirstColumn(position?: ColumnPinningPosition | 'center'): boolean;
  getIsLastColumn(position?: ColumnPinningPosition | 'center'): boolean;
  /** Sum of `getSize()` of the visible leaf columns before this one (see `getIndex`). */
  getStart(position?: ColumnPinningPosition | 'center'): number;
  /** Sum of `getSize()` of the visible leaf columns after this one (see `getIndex`). */
  getAfter(position?: ColumnPinningPosition | 'center'): number;
  getCanGlobalFilter(): boolean;
  getCanSort(): boolean;
  getCanMultiSort(): boolean;
  getIsSorted(): false | SortDirection;
  getSortIndex(): number;
  getFirstSortDir(): SortDirection;
  getNextSortingOrder(): SortDirection | false;
  getAutoSortDir(): SortDirection;
  getAutoSortingFn(): SortingFn<TData>;
  getSortingFn(): SortingFn<TData>;
  toggleSorting(desc?: boolean, isMulti?: boolean): void;
  clearSorting(): void;
  getToggleSortingHandler(): undefined | ((event: unknown) => void);
}

export interface Row<TData extends RowData> {
  id: string;
  /** Position in the data the grid was given (not the displayed position). */
  index: number;
  original: TData;
  depth: number;
  parentId?: string;
  subRows: Row<TData>[];
  getValue<TValue>(columnId: string): TValue;
  renderValue<TValue>(columnId: string): TValue;
  getAllCells(): Cell<TData, unknown>[];
  getVisibleCells(): Cell<TData, unknown>[];
  /** Rows are flat in GridForge: no parent, no sub-rows. */
  getParentRow(): Row<TData> | undefined;
  getParentRows(): Row<TData>[];
  getLeafRows(): Row<TData>[];
  /** `columnDef.getUniqueValues(original, index)` when set, else `[row.getValue(columnId)]`. */
  getUniqueValues<TValue>(columnId: string): TValue[];
}

export interface Cell<TData extends RowData, TValue> {
  id: string;
  row: Row<TData>;
  column: Column<TData, TValue>;
  getValue<TTValue = TValue>(): TTValue;
  renderValue<TTValue = TValue>(): TTValue | null;
  getContext(): CellContext<TData, TValue>;
}

export interface Header<TData extends RowData, TValue> {
  id: string;
  index: number;
  depth: number;
  column: Column<TData, TValue>;
  headerGroup: HeaderGroup<TData>;
  subHeaders: Header<TData, TValue>[];
  colSpan: number;
  rowSpan: number;
  isPlaceholder: boolean;
  placeholderId?: string;
  getContext(): HeaderContext<TData, TValue>;
  getLeafHeaders(): Header<TData, unknown>[];
  /** Sum of the leaf columns' `getSize()`. */
  getSize(): number;
  /** Sum of `getSize()` of the headers before this one in its header group. */
  getStart(position?: ColumnPinningPosition | 'center'): number;
}

export interface HeaderGroup<TData extends RowData> {
  id: string;
  depth: number;
  headers: Header<TData, unknown>[];
}

export interface RowModel<TData extends RowData> {
  rows: Row<TData>[];
  flatRows: Row<TData>[];
  rowsById: Record<string, Row<TData>>;
}

export interface TableState {
  sorting: SortingState;
  columnFilters: ColumnFiltersState;
  columnOrder: ColumnOrderState;
  globalFilter: any;
}

/** The table a cell or header context carries. */
export interface Table<TData extends RowData> {
  getState(): TableState;
  getCoreRowModel(): RowModel<TData>;
  getPreFilteredRowModel(): RowModel<TData>;
  getFilteredRowModel(): RowModel<TData>;
  getPreSortedRowModel(): RowModel<TData>;
  getSortedRowModel(): RowModel<TData>;
  /** The displayed rows: filtered, then sorted. */
  getRowModel(): RowModel<TData>;
  getRow(id: string, searchAll?: boolean): Row<TData>;
  getAllColumns(): Column<TData, unknown>[];
  getAllFlatColumns(): Column<TData, unknown>[];
  getAllLeafColumns(): Column<TData, unknown>[];
  getVisibleFlatColumns(): Column<TData, unknown>[];
  getVisibleLeafColumns(): Column<TData, unknown>[];
  getColumn(columnId: string): Column<TData, unknown> | undefined;
  getHeaderGroups(): HeaderGroup<TData>[];
  getFlatHeaders(): Header<TData, unknown>[];
  /** Every header of the top header group with its sub-headers, each leaf after its children. */
  getLeafHeaders(): Header<TData, unknown>[];
  /** Sum of the top header group's `getSize()`. */
  getTotalSize(): number;
  /** Number of displayed rows (`getRowModel().rows.length`). */
  getRowCount(): number;
  setSorting(updater: Updater<SortingState>): void;
  resetSorting(defaultState?: boolean): void;
  setGlobalFilter(updater: Updater<any>): void;
  resetGlobalFilter(defaultState?: boolean): void;
  setColumnOrder(updater: Updater<ColumnOrderState>): void;
  resetColumnOrder(defaultState?: boolean): void;
}
