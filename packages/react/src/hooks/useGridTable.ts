import {
  useState,
  useMemo,
  useCallback,
  useRef,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from 'react';
import {
  useReactTable,
  getCoreRowModel,
  getSortedRowModel,
  getFilteredRowModel,
  type SortingState,
  type ColumnFiltersState,
  type ColumnOrderState,
  type Table,
  type RowModel,
  type ColumnDef,
} from '@tanstack/react-table';
import type { GridColumn, FilterExpression, ColumnFilterContext } from '@gridforge/react-core';
import {
  evaluateFilterExpression,
  getColumnId,
  isFilterActive,
  warnConfigOnce,
} from '@gridforge/react-core';
import {
  createSortingFns,
  runSortPass,
  type GetSortValue,
} from '../features/sorting/sortingAdapters';
import { hasOrAcrossColumns } from '../features/headerFilter/orAcrossColumns';
import { getGridModule } from '../modules/gridModule';

const CORE_ROW_MODEL = getCoreRowModel();
const SORTED_ROW_MODEL = getSortedRowModel();
const FILTERED_ROW_MODEL = getFilteredRowModel();

/**
 * STALE-SORT semantics, the sort counterpart of the
 * filter snapshot below. The row order is taken once when a sort commits (sort model, filter
 * snapshot or row count change) and an edited value does not move its row, as in AG Grid,
 * Handsontable, Google Sheets and Excel. Clicking the header again re-sorts.
 */
interface SortSnapshotKey {
  sorting: SortingState;
  filterSnapshot: ReadonlySet<number> | null;
  rowCount: number;
  /** Changes when the app replaces data on its own (not after a grid-made change). */
  dataEpoch: number;
}
function staleSortedRowModel(keyRef: MutableRefObject<SortSnapshotKey>) {
  return (table: Table<any>) => {
    const sorted = SORTED_ROW_MODEL(table);
    let snapshot: { key: SortSnapshotKey; order: number[] } | null = null;
    let lastModel: RowModel<any> | null = null;
    let lastOut: RowModel<any> | null = null;
    return (): RowModel<any> => {
      const key = keyRef.current;
      if (key.sorting.length === 0) {
        snapshot = null;
        return sorted();
      }
      if (
        !snapshot ||
        snapshot.key.sorting !== key.sorting ||
        snapshot.key.filterSnapshot !== key.filterSnapshot ||
        snapshot.key.rowCount !== key.rowCount ||
        snapshot.key.dataEpoch !== key.dataEpoch
      ) {
        const model = runSortPass(sorted);
        snapshot = { key, order: model.rows.map((r) => r.index) };
        // The stale branch below compares with the pre-sorted model, so remember that one: the
        // next call with unchanged data returns this same model object.
        lastModel = table.getPreSortedRowModel();
        lastOut = model;
        return model;
      }
      // The order is the snapshot's, so TanStack's sort (and every formula it
      // evaluates) is skipped; only the unsorted rows are read.
      const model = table.getPreSortedRowModel();
      if (model === lastModel && lastOut) return lastOut;
      const byIndex = new Map(model.rows.map((r) => [r.index, r] as const));
      const rows = snapshot.order.map((i) => byIndex.get(i)).filter((r): r is NonNullable<typeof r> => r != null);
      lastModel = model;
      lastOut = { ...model, rows };
      return lastOut;
    };
  };
}

// TanStack's DEFAULT `getColumnCanGlobalFilter` decides per column
// from the FIRST core row's value (`typeof value === 'string' || 'number'`).
// When a cut/edit clears raw row 0 to all-null, ZERO columns stay globally
// filterable and `getFilteredRowModel` silently skips the global filter — the
// whole `FilterExpression` tree AND the quick filter stop applying while the
// filter model and input text survive. Our `globalFilterFn` evaluates the tree
// against the whole row regardless of column, so filterability must not depend
// on data values.
const COLUMN_CAN_GLOBAL_FILTER = () => true;

interface UseGridTableOptions {
  rowCount: number;
  rows: number | readonly any[];
  getCellValue: (rowIndex: number, columnId: string) => any;
  enhancedColumns: GridColumn<any>[];
  /**
   * Column-order state owned by the parent (Grid.tsx). Hoisted out of this
   * hook so the renderer pipeline can apply `columnOrder` to
   * `columnsWithSelection` BEFORE pinned-pane partitioning runs. Reconciliation against id-set drift lives at the parent too,
   * so this hook just forwards the state into TanStack.
   */
  columnOrder: ColumnOrderState;
  setColumnOrder: Dispatch<SetStateAction<ColumnOrderState>>;
  /**
   * Grid-level default locale (from `config.formatting.defaultLocale`).
   * Threaded into the per-column filter context map so date-axis operators
   * can resolve the column's display format on each `applies` invocation.
   */
  formattingDefaultLocale?: string;
  /**
   * Ref carrying the live quick-filter predicate. AND-composed
   * with the column-filter `FilterExpression` tree inside
   * `filterExpressionGlobalFilterFn`: a row passes iff
   * `evaluateFilterExpression(tree)` AND the quick-filter predicate.
   *
   * Threaded as a REF (mirroring `columnContextRef`) so the `globalFilterFn`
   * closure stays stable while the live predicate (rebuilt on query / column /
   * locale change in `Grid.tsx`) is read per call. When the query is empty the
   * predicate owner supplies a pass-through (`() => true`), reducing behavior
   * exactly to today's column-filter-only path. Omitted / `undefined` current
   * value ⇒ no quick-filter narrowing.
   */
  quickFilterPredicateRef?: MutableRefObject<
    ((rowOriginal: unknown, getValue: (columnId: string) => unknown) => boolean) | null
  >;
  /**
   * The committed (post-debounce) quick-filter query.
   * The query CONTENT is never merged into the `globalFilter` slot (which holds
   * the `FilterExpression` tree ONLY) — this value is used purely to mint a
   * FRESH `globalFilter` top-level reference whenever the query changes, so
   * TanStack's `getFilteredRowModel` memo (keyed on the `globalFilter` value)
   * recomputes the narrowed row model. The matcher itself reads the live query
   * via `quickFilterPredicateRef`. Defaults to `''` (no quick filter).
   */
  quickFilterText?: string;
  /**
   * Cells the grid's own `onCellChange` wrapper has written since the last data change.
   * A data change in which they hold the written values is the grid's (sorted order kept); any
   * other data change is the app's own (re-sorts).
   */
  pendingGridChangesRef?: MutableRefObject<PendingGridChange[]>;
  /** Filter tree state, owned by the grid so the Pro module can read it. */
  filterModel: FilterExpression;
  setFilterModel: Dispatch<SetStateAction<FilterExpression>>;
  /**
   * The value a sort comparator compares for a cell (RAW row index). The grid passes
   * the formula evaluator while formulas are on; omitted, comparators read the stored value.
   */
  getSortValue?: GetSortValue;
}

/** One cell written through the grid's `onCellChange` (RAW row index). */
export interface PendingGridChange {
  rowIndex: number;
  columnId: string;
  value: unknown;
}

const sameValue = (a: unknown, b: unknown) => Object.is(a, b) || (a != null && b != null && String(a) === String(b));

interface UseGridTableResult {
  table: Table<any>;
  displayRowCount: number;
  sorting: SortingState;
  setSorting: Dispatch<SetStateAction<SortingState>>;
  columnFilters: ColumnFiltersState;
  /**
   * Canonical DISPLAY → RAW row-index map.
   * `displayToRaw[displayIdx]` returns the RAW row index in the consumer's
   * `rows` array. Under no-filter/no-sort the map is the identity
   * (`displayToRaw[i] === i`). Memoized on `table.getRowModel().rows`
   * identity so it invalidates ONLY on row-model change (filter / sort /
   * grouping / data mutation), satisfying the three-pane render-
   * loop constraint.
   */
  displayToRaw: readonly number[];
  /**
   * Canonical RAW → DISPLAY row-index map. Sparse — a
   * RAW index that is filtered out has no entry. Memoized in lockstep with
   * `displayToRaw`.
   */
  rawToDisplay: ReadonlyMap<number, number>;
}

export const EMPTY_FILTER_MODEL: FilterExpression = { type: 'and', children: [] };

/**
 * A leaf with a string `columnId`, or an `and` / `or` group whose children are all such nodes.
 * Not guarded: a tree that contains itself or is thousands of levels deep.
 */
function isFilterTree(value: unknown): value is FilterExpression {
  if (value == null) return false; // a string or a number has no `type` and fails below
  const node = value as { type?: unknown; columnId?: unknown; children?: unknown };
  if (node.type === 'filter') return typeof node.columnId === 'string';
  if ((node.type !== 'and' && node.type !== 'or') || !Array.isArray(node.children)) return false;
  // By index: `every` skips the holes of a sparse array, and a hole reads as `undefined`.
  for (let i = 0; i < node.children.length; i++) {
    if (!isFilterTree(node.children[i])) return false;
  }
  return true;
}

export function useGridTable({
  rowCount,
  rows,
  getCellValue,
  enhancedColumns,
  columnOrder,
  setColumnOrder,
  formattingDefaultLocale,
  quickFilterPredicateRef,
  quickFilterText = '',
  pendingGridChangesRef,
  filterModel,
  setFilterModel,
  getSortValue,
}: UseGridTableOptions): UseGridTableResult {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);

  // Per-column filter context map — feeds `evaluateFilterExpression` so
  // date-axis operators (`startsWithOp`, `equalsOp`) can read each column's
  // display format + the grid-level default locale per `applies` invocation.
  // Rebuilt only when the columns or locale change — the map identity
  // is stable across unrelated re-renders.
  const columnContext = useMemo<ReadonlyMap<string, ColumnFilterContext>>(() => {
    const map = new Map<string, ColumnFilterContext>();
    for (let i = 0; i < enhancedColumns.length; i++) {
      const col = enhancedColumns[i];
      const id = getColumnId(col, i);
      // Column meta.format is the declarative format source (`column.meta.format`).
      const colMeta = (col as { meta?: { format?: unknown } }).meta;
      const columnFormat = colMeta?.format as ColumnFilterContext['columnFormat'];
      map.set(id, { columnFormat, defaultLocale: formattingDefaultLocale });
    }
    return map;
  }, [enhancedColumns, formattingDefaultLocale]);

  // Ref-backed handoff for `filterExpressionGlobalFilterFn` — TanStack only
  // re-invokes the global filter fn when `filterValue` changes, but the
  // function itself reads the current map per call. Storing the map in a
  // ref keeps the closure stable while still threading the live map.
  const columnContextRef = useRef(columnContext);
  columnContextRef.current = columnContext;

  // Stable handle to the (stable) quick-filter predicate ref. Read inside the
  // `globalFilterFn` closure at invocation time so the live predicate is used
  // without re-creating the closure.
  const quickFilterPredicateRefHandle = useRef(quickFilterPredicateRef);
  quickFilterPredicateRefHandle.current = quickFilterPredicateRef;

  const dataProxy = useMemo(() => {
    return Array.from({ length: rowCount }, (_, rowIndex) => {
      return new Proxy({} as any, {
        get(_target, prop: string) {
          if (prop === 'id') {
            return typeof rows === 'number'
              ? String(rowIndex)
              : (rows as readonly any[])[rowIndex] != null &&
                  typeof (rows as readonly any[])[rowIndex] === 'object' &&
                  'id' in (rows as readonly any[])[rowIndex]
                ? (rows as readonly any[])[rowIndex].id
                : String(rowIndex);
          }
          return getCellValue(rowIndex, prop);
        },
      });
    });
  }, [rowCount, rows, getCellValue]);

  const onGlobalFilterChange = useCallback<
    Dispatch<SetStateAction<FilterExpression>>
  >((updater) => {
    setFilterModel((prev) => {
      const raw: unknown =
        typeof updater === 'function'
          ? (updater as (p: FilterExpression) => unknown)(prev)
          : updater;
      // `table.setGlobalFilter` takes any value (a string is the
      // usual TanStack argument) and `table.resetGlobalFilter()` sends `undefined`. `null` /
      // `undefined` clear the filters; a value that is not a filter tree keeps the previous one.
      // A fresh object: the model is handed to `onFilterChanged`, the shared constant must not be.
      if (raw == null) return { type: 'and', children: [] };
      if (!isFilterTree(raw)) return prev;
      // A bare leaf goes under an `and` root, as the `setFilterModel` API stores it.
      const next: FilterExpression = raw.type === 'filter' ? { type: 'and', children: [raw] } : raw;
      // Same gate as Grid's `commitFilterTree`, so `table.setGlobalFilter`
      // (reachable via `cell.getContext().table` in renderCell) cannot apply OR across columns
      // without a module that accepts it.
      if (getGridModule()?.acceptsOrAcrossColumns !== true && hasOrAcrossColumns(next)) {
        if (process.env.NODE_ENV !== 'production') {
          // Same message and key as `commitFilterTree`: one line per tab whichever door refused.
          warnConfigOnce(
            "[GridForge] Filter model not applied: combining different columns with OR needs import '@gridforge/react-pro'. The previous filter is kept.",
            'headerFilter.orAcrossColumns'
          );
        }
        return prev;
      }
      return next;
    });
  }, []);

  // Effective `globalFilter` value handed to TanStack. The CONTENT is always
  // the column-filter `FilterExpression` tree (the quick-filter query is NEVER
  // merged in — `globalFilterFn` reads the tree from `filterValue` exactly as
  // before). When a quick-filter query is active we hand a SHALLOW CLONE so the
  // reference differs whenever the query changes, invalidating TanStack's
  // `getFilteredRowModel` memo (keyed on the `globalFilter` value) and forcing
  // the narrowed row model to recompute. An empty query passes `filterModel`
  // through unchanged (identical reference) — exact zero-overhead reduction to
  // today's column-filter-only path.
  const effectiveGlobalFilter = useMemo<FilterExpression>(
    () => (quickFilterText.length > 0 ? { ...filterModel } : filterModel),
    [filterModel, quickFilterText],
  );

  // ─── Filter membership snapshot ───────────────────────────────────────────
  // Filtering follows STALE-FILTER semantics: the set of RAW rows that pass is
  // evaluated ONCE when the filter commits (filter model / quick-filter query /
  // row count change) and is NOT re-evaluated when cell values mutate. A cut,
  // delete, paste or edit therefore behaves identically under a filter and
  // without one — the visible rows stay in place showing their new (empty)
  // values, exactly like Excel, until the filter is re-committed. The AND
  // composition of the column-filter tree with the quick-filter predicate
  // happens here, at snapshot time.
  //
  // `null` means "no filter active" (pass everything without a scan).
  // Deliberately NOT keyed on `dataProxy` / `getCellValue` — value mutations
  // re-mint both every render-with-new-rows, and re-evaluating on them is
  // exactly the behavior this snapshot exists to prevent. Reading them inside
  // the memo is safe: when the memo DOES re-run, the closure is that render's,
  // so it sees current values.
  // ponytail: raw-index membership goes stale if the consumer splices `rows`
  // (insert/delete re-snapshots via `rowCount`; same-length splice does not) —
  // same documented exposure as `selectedRowKeys` / `focusedCell`; a public
  // `getRowId` is the upgrade path.
  const filterSnapshot = useMemo<ReadonlySet<number> | null>(() => {
    const quickFilterPredicate = quickFilterPredicateRefHandle.current?.current ?? null;
    const treeActive = isFilterActive(effectiveGlobalFilter);
    if (!treeActive && quickFilterPredicate == null) return null;
    // Column id → accessor key, mirroring TanStack's `row.getValue` resolution
    // (`useGridColumns.tsx` always emits `accessorKey`, never `accessorFn`).
    const accessorKeyById = new Map<string, string>();
    for (let i = 0; i < enhancedColumns.length; i++) {
      const col = enhancedColumns[i] as { accessorKey?: string };
      const id = getColumnId(enhancedColumns[i], i);
      accessorKeyById.set(id, col.accessorKey ?? id);
    }
    const out = new Set<number>();
    for (let i = 0; i < rowCount; i++) {
      const rowOriginal = dataProxy[i];
      const getValue = (columnId: string) =>
        getCellValue(i, accessorKeyById.get(columnId) ?? columnId);
      const treePass =
        !treeActive ||
        evaluateFilterExpression(effectiveGlobalFilter, rowOriginal, getValue, {
          columnContext: columnContextRef.current,
        });
      if (treePass && (quickFilterPredicate == null || quickFilterPredicate(rowOriginal, getValue))) {
        out.add(i);
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveGlobalFilter, rowCount]);
  const filterSnapshotRef = useRef(filterSnapshot);
  filterSnapshotRef.current = filterSnapshot;

  // What the stale-sort snapshot is keyed on, read by `staleSortedRowModel` per call.
  // A data change in which at least one cell the grid wrote holds the written value keeps the
  // epoch; only those cells leave the pending list, so edits the app saves one by one (async) each
  // keep the order. A data change with none of them (the app replacing its data, or an edit it
  // rejected) bumps the epoch, re-sorts and clears the list. Data identity
  // is `rows`, or `getCellValue` when `rows` is a count (an external store).
  const dataIdentity = typeof rows === 'number' ? getCellValue : rows;
  const prevRowsRef = useRef<unknown>(dataIdentity);
  const dataEpochRef = useRef(0);
  if (prevRowsRef.current !== dataIdentity) {
    prevRowsRef.current = dataIdentity;
    const pending = pendingGridChangesRef?.current ?? [];
    const left = pending.filter((c) => !sameValue(getCellValue(c.rowIndex, c.columnId), c.value));
    const gridMade = left.length < pending.length;
    if (pendingGridChangesRef) pendingGridChangesRef.current = gridMade ? left : [];
    if (!gridMade) dataEpochRef.current += 1;
  }
  const dataEpoch = dataEpochRef.current;
  const sortSnapshotKeyRef = useRef<SortSnapshotKey>({ sorting, filterSnapshot, rowCount, dataEpoch });
  const k = sortSnapshotKeyRef.current;
  if (k.sorting !== sorting || k.filterSnapshot !== filterSnapshot || k.rowCount !== rowCount || k.dataEpoch !== dataEpoch) {
    sortSnapshotKeyRef.current = { sorting, filterSnapshot, rowCount, dataEpoch };
  }
  const sortedRowModel = useMemo(() => staleSortedRowModel(sortSnapshotKeyRef), []);

  // Stable closure consumed by TanStack's `globalFilterFn` — a pure membership
  // check against the snapshot. TanStack re-invokes it when the `globalFilter`
  // value changes (same render that re-mints the snapshot). `row.index` is the
  // RAW index (core row model order == `dataProxy` order).
  const filterExpressionGlobalFilterFn = useCallback(
    (row: { index: number }, _columnId: string, _filterValue: unknown): boolean => {
      const snapshot = filterSnapshotRef.current;
      return snapshot == null || snapshot.has(row.index);
    },
    [],
  );

  const sortingFns = useMemo(() => createSortingFns(getSortValue), [getSortValue]);

  const table = useReactTable({
    data: dataProxy,
    // GridColumn.sortingFn admits 'gridforgeBoolean', which GridForge registers through the
    // `sortingFns` option below rather than by augmenting TanStack's SortingFns.
    columns: enhancedColumns as ColumnDef<any, any>[],
    getCoreRowModel: CORE_ROW_MODEL,
    getSortedRowModel: sortedRowModel,
    getFilteredRowModel: FILTERED_ROW_MODEL,
    // Always allow multi-sort at the engine level so programmatic `setSortModel`
    // can apply multi-entry models even when `config.sorting.multiColumn === false`.
    // The `multiColumn === false` flag gates the gesture path inside the header
    // click handler (see TableHeaderRows / DivHeaderRows), not this engine option.
    enableMultiSort: true,
    sortingFns,
    state: { sorting, columnFilters, columnOrder, globalFilter: effectiveGlobalFilter },
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    onColumnOrderChange: setColumnOrder,
    onGlobalFilterChange,
    globalFilterFn: filterExpressionGlobalFilterFn as any,
    getColumnCanGlobalFilter: COLUMN_CAN_GLOBAL_FILTER,
  });

  const displayRowCount = table.getRowModel().rows.length;

  // ─── Canonical row-index translation maps ─────────────────────────────────
  // The engine arithmetic operates in DISPLAY space (contiguous) and
  // translates to RAW space (the consumer's `rows[rowIndex]` array position,
  // identity-stable across filter/sort) at the engine/consumer boundary.
  //
  // Memo dependency is `table.getRowModel().rows` — TanStack returns a stable
  // array reference within the same row model, so the maps rebuild ONLY on
  // filter/sort/grouping/data mutation (NOT per render). This is the
  // three-pane render-loop constraint: any reference-unstable dep
  // here would re-trigger the close-loop.
  const modelRows = table.getRowModel().rows;
  const displayToRaw = useMemo<readonly number[]>(() => {
    const out = new Array<number>(modelRows.length);
    for (let i = 0; i < modelRows.length; i++) {
      out[i] = modelRows[i].index;
    }
    return out;
  }, [modelRows]);
  const rawToDisplay = useMemo<ReadonlyMap<number, number>>(() => {
    const m = new Map<number, number>();
    for (let i = 0; i < displayToRaw.length; i++) {
      m.set(displayToRaw[i], i);
    }
    return m;
  }, [displayToRaw]);

  return {
    table,
    displayRowCount,
    sorting,
    setSorting,
    columnFilters,
    displayToRaw,
    rawToDisplay,
  };
}
