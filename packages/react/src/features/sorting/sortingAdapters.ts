import { sortingFns as builtInSortingFns } from '@tanstack/react-table';
import type { Row, SortingFn, SortingState } from '@tanstack/react-table';
import type { SortDirection, SortModelEntry } from '@gridforge/react-core';

/**
 * Convert TanStack's internal `SortingState` to GridForge's public sort model.
 * The two shapes share priority order; this is a pure mapping.
 */
export function tanstackSortingStateToModel(state: SortingState): SortModelEntry[] {
  return state.map((s) => ({
    columnId: s.id,
    direction: s.desc ? 'desc' : 'asc',
  }));
}

/**
 * Convert a GridForge sort model into TanStack `SortingState`. Filters entries
 * with unknown column ids and entries whose direction is not `'asc'` / `'desc'`.
 */
export function modelToTanstackSortingState(
  model: SortModelEntry[],
  sortableIds: Set<string>
): SortingState {
  const out: SortingState = [];
  for (const entry of model) {
    if (entry == null || typeof entry !== 'object') continue;
    if (typeof entry.columnId !== 'string') continue;
    if (!sortableIds.has(entry.columnId)) continue;
    if (entry.direction !== 'asc' && entry.direction !== 'desc') continue;
    out.push({ id: entry.columnId, desc: entry.direction === 'desc' });
  }
  return out;
}

/**
 * Structural equality check for two sort models. Used by `onSortChanged` to skip
 * no-op transitions.
 */
export function sortModelsEqual(a: SortModelEntry[], b: SortModelEntry[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i].columnId !== b[i].columnId) return false;
    if (a[i].direction !== b[i].direction) return false;
  }
  return true;
}

/**
 * GridForge's custom boolean comparator. Order: `false < true`, with `null` /
 * `undefined` last for deterministic sort. Registered under the key
 * `'gridforgeBoolean'` on `useReactTable`'s `sortingFns` option.
 */
export const gridforgeBooleanSortingFn: SortingFn<unknown> = (
  rowA: Row<unknown>,
  rowB: Row<unknown>,
  columnId: string
) => {
  const a = rowA.getValue(columnId);
  const b = rowB.getValue(columnId);
  // null/undefined go last regardless of direction (deterministic anchor).
  const aNull = a == null;
  const bNull = b == null;
  if (aNull && bNull) return 0;
  if (aNull) return 1;
  if (bNull) return -1;
  // Coerce truthiness so non-boolean falsy values (0, '', etc.) still compare predictably.
  const aBool = a === true || a === 'true' || a === 1;
  const bBool = b === true || b === 'true' || b === 1;
  if (aBool === bBool) return 0;
  // false (0) < true (1)
  return aBool ? 1 : -1;
};

/**
 * `alphanumeric`: only a finite JavaScript number (a plain value or a formula result) counts as a
 * number. Every string, including `'0.25'` or `'1.10'`, stays text and keeps TanStack's order.
 */
function finiteNumber(v: unknown): number | undefined {
  return Number.isFinite(v) ? (v as number) : undefined; // no coercion: strings are not finite
}

const builtIn = builtInSortingFns as Record<string, SortingFn<unknown>>;

const reSplitAlphaNumeric = /([0-9]+)/gm;

/**
 * `alphanumeric` (and its case-sensitive twin) with numbers compared by value: a
 * finite number (`finiteNumber`) is one numeric chunk, so decimals and negatives sort in numeric
 * order. Any pair of non-numbers (every string, `null`, a Date) is TanStack's comparator unchanged.
 * A number against a string compares that one chunk with the string's chunks the way TanStack
 * compares chunks (a text chunk before a number chunk, then the shorter first), so the order stays
 * transitive on mixed columns; for a non-negative integer below 1e21 this is TanStack's own result.
 */
function alphanumericByValue(
  key: 'alphanumeric' | 'alphanumericCaseSensitive'
): SortingFn<unknown> {
  return (rowA, rowB, columnId) => {
    const va = rowA.getValue(columnId);
    const vb = rowB.getValue(columnId);
    const a = finiteNumber(va);
    const b = finiteNumber(vb);
    if (a === undefined && b === undefined) return builtIn[key](rowA, rowB, columnId);
    if (a !== undefined && b !== undefined) return a === b ? 0 : a > b ? 1 : -1;
    const sign = a !== undefined ? 1 : -1;
    const n = (a ?? b) as number;
    const raw = a !== undefined ? vb : va;
    // TanStack's `toString`: a non-finite number, null, a Date etc. are ''. Case does not
    // matter here: only the first chunk is read, and only whether it is digits.
    const text = typeof raw === 'string' ? raw : '';
    const chunks = text.split(reSplitAlphaNumeric).filter(Boolean);
    if (chunks.length === 0) return sign; // empty text first
    const m = parseInt(chunks[0], 10);
    if (Number.isNaN(m)) return sign; // a text chunk before a number chunk
    if (n !== m) return n > m ? sign : -sign;
    // Equal first chunk: the shorter first; `5` and `'5'` (one chunk each) are equal.
    return chunks.length === 1 ? 0 : -sign;
  };
}

/** Built-in `sortingFns` extension passed to `useReactTable`. */
export const GRIDFORGE_SORTING_FNS: Record<string, SortingFn<unknown>> = {
  alphanumeric: alphanumericByValue('alphanumeric'),
  alphanumericCaseSensitive: alphanumericByValue('alphanumericCaseSensitive'),
  gridforgeBoolean: gridforgeBooleanSortingFn,
};

/** The scratch store of the sort pass running now, if any (see `runSortPass`). */
let passCache: Map<string, unknown> | undefined;

/**
 * Runs one sort pass (`run`) with a fresh scratch store handed to `getSortValue` as its 4th
 * argument, so the formula evaluator can reuse a result such as `SUM(B1:B5000)` across the
 * pass's rows. The data cannot change during a synchronous pass, and the store is
 * dropped when it returns. Comparators called outside a pass get no store.
 */
export function runSortPass<T>(run: () => T): T {
  const prev = passCache;
  passCache = new Map();
  try {
    return run();
  } finally {
    passCache = prev;
  }
}

/**
 * Maps a cell's stored value to the value its comparator should compare (RAW row index).
 * `cache` is the current sort pass's scratch store (`runSortPass`), when there is one.
 */
export type GetSortValue = (
  rawRowIndex: number,
  columnId: string,
  value: unknown,
  cache?: Map<string, unknown>
) => unknown;

/** A string that is not a number (`Number(v)` is NaN), e.g. `'#ERROR'` or `'n/a'`. */
const isText = (v: unknown): boolean => typeof v === 'string' && Number.isNaN(Number(v));

/**
 * The `sortingFns` map for `useReactTable`. Without `getSortValue` it is
 * `GRIDFORGE_SORTING_FNS` itself. With it, every TanStack built-in key and
 * `gridforgeBoolean` compare `getSortValue(row.index, columnId, storedValue)`
 * instead of the stored value (a formula cell sorts by its result).
 *
 * - Only comparator KEYS go through this map. A function `column.sortingFn` is
 *   called by TanStack directly and keeps seeing the stored value, and the key
 *   `'auto'` resolves through `getAutoSortingFn()` to the built-ins without
 *   reading this map (`RowSorting.js` `getSortingFn`), so it is not wrapped.
 * - `getSortValue` results are expected to be numbers or strings. A change that
 *   adds Date or boolean results must add its own `datetime` / `gridforgeBoolean`
 *   sort test.
 * - Only a stored string starting with `=` (after leading spaces) goes through
 *   `getSortValue`, the same pre-check as `evaluateCellAtRaw`; any other cell is
 *   compared as stored, with no lookup or allocation (performance review).
 * - Cache: one proxy row per row object AND column. TanStack copies the rows once
 *   per sort pass, so the cache lives for one pass and a new pass re-reads.
 *   Keying by row alone would hand a multi-sort's second key the first key's
 *   value.
 * - Every key except `basic` runs its own comparator on the (resolved) values,
 *   with no extra rule.
 * - `basic` only: text (a string that is not a number, e.g. `#ERROR` or `'n/a'`)
 *   sorts after every non-text value (numbers, numeric strings, `null`, `''`),
 *   for every pair, formula or not. Within each group `basic`'s own comparison
 *   applies unchanged, including its numeric coercion of `null`, `''` and
 *   numeric strings. Without `getSortValue` (formulas off) the map is
 *   `GRIDFORGE_SORTING_FNS`, so the rule exists only when formulas are on.
 * - The 4th `getSortValue` argument is the pass's scratch store (`runSortPass`).
 */
export function createSortingFns(getSortValue?: GetSortValue): Record<string, SortingFn<unknown>> {
  if (!getSortValue) return GRIDFORGE_SORTING_FNS;
  const caches = new Map<string, WeakMap<Row<unknown>, Row<unknown>>>();
  const valueOf = (row: Row<unknown>, columnId: string): Row<unknown> => {
    const stored = row.getValue(columnId);
    if (typeof stored !== 'string' || !stored.trimStart().startsWith('=')) return row;
    let byRow = caches.get(columnId);
    if (!byRow) caches.set(columnId, (byRow = new WeakMap()));
    let proxy = byRow.get(row);
    if (!proxy) {
      const value = getSortValue(row.index, columnId, stored, passCache);
      proxy = { getValue: () => value } as unknown as Row<unknown>;
      byRow.set(row, proxy);
    }
    return proxy;
  };
  const inner: Record<string, SortingFn<unknown>> = { ...builtIn, ...GRIDFORGE_SORTING_FNS };
  const wrapped: Record<string, SortingFn<unknown>> = {};
  for (const [key, fn] of Object.entries(inner)) {
    wrapped[key] =
      key === 'basic'
        ? (rowA, rowB, columnId) => {
            const a = valueOf(rowA, columnId);
            const b = valueOf(rowB, columnId);
            // Text after everything else, for every pair (see JSDoc). Where formula
            // errors belong is an open product question.
            const ta = isText(a.getValue(columnId));
            const tb = isText(b.getValue(columnId));
            if (ta !== tb) return ta ? 1 : -1;
            return fn(a, b, columnId);
          }
        : (rowA, rowB, columnId) => fn(valueOf(rowA, columnId), valueOf(rowB, columnId), columnId);
  }
  return wrapped;
}

export type SortDirectionValue = SortDirection;
