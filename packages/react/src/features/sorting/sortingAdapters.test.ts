/**
 * `createSortingFns` wraps every comparator key so a formula cell sorts by
 * its result, and evaluates each cell once per sort pass.
 */
import { describe, it, expect, vi } from 'vitest';
import { sortingFns as builtInSortingFns } from '@gridforge/react-core/table/sortingFns';
import type { Row } from '@gridforge/react-core';
import { createSortingFns, GRIDFORGE_SORTING_FNS } from './sortingAdapters';

/** A fake table row: RAW `index` and a stored value read through `getValue`. */
function fakeRow(index: number, stored: unknown = '=formula'): Row<unknown> {
  return { index, getValue: () => stored } as unknown as Row<unknown>;
}

describe('createSortingFns', () => {
  it('createSortingFns wraps every key and evaluates each cell once per pass', () => {
    // (a) Without getSortValue: the existing map, same object.
    expect(createSortingFns()).toBe(GRIDFORGE_SORTING_FNS);
    expect(createSortingFns(undefined)).toBe(GRIDFORGE_SORTING_FNS);

    // (b) With it: every built-in key and gridforgeBoolean.
    const fns = createSortingFns((i) => i);
    expect(Object.keys(fns).sort()).toEqual(
      [
        'alphanumeric',
        'alphanumericCaseSensitive',
        'text',
        'textCaseSensitive',
        'datetime',
        'basic',
        'gridforgeBoolean',
      ].sort()
    );

    // (c) One sort pass over 50 fresh rows calls getSortValue at most once per row.
    const spy = vi.fn((rawRowIndex: number) => (rawRowIndex * 37) % 50);
    const counted = createSortingFns(spy);
    const pass = () =>
      Array.from({ length: 50 }, (_, i) => fakeRow(i)).sort((x, y) => counted.basic(x, y, 'v'));
    const sorted = pass();
    expect(spy.mock.calls.length).toBeGreaterThan(0);
    expect(spy.mock.calls.length).toBeLessThanOrEqual(50);
    // The comparator compared the results, not the (identical) stored text.
    expect(sorted.map((r) => (r.index * 37) % 50)).toEqual(Array.from({ length: 50 }, (_, i) => i));
    expect(spy).toHaveBeenCalledWith(0, 'v', '=formula', undefined); // no pass store outside runSortPass
    // A second pass over new row copies calls it again.
    const afterFirst = spy.mock.calls.length;
    pass();
    expect(spy.mock.calls.length).toBeGreaterThan(afterFirst);
    expect(spy.mock.calls.length - afterFirst).toBeLessThanOrEqual(50);

    // (d) The cache is keyed by row AND column. Row 0's value is the column id; row 1's is 'x'.
    // Comparing the same row objects on x, then on y, must see 'x' then 'y' for row 0.
    const byColumn = createSortingFns((i, columnId) => (i === 0 ? columnId : 'x'));
    const row0 = fakeRow(0);
    const row1 = fakeRow(1);
    expect(byColumn.basic(row0, row1, 'x')).toBe(0); // 'x' vs 'x'
    expect(byColumn.basic(row0, row1, 'y')).toBe(1); // 'y' vs 'x'; a row-only cache gives 0
  });
});

// The `=` pre-check and the `basic` text-last rule (formulas on: text after
// every non-text value, for every pair, formula or not; no other key has it).
describe('createSortingFns non-formula cells and formula errors', () => {
  type Cmp = (a: Row<unknown>, b: Row<unknown>, id: string) => number;
  /** The comparator `createSortingFns` wraps for `key`, unwrapped. */
  const builtInFn = (key: string): Cmp =>
    ({ ...builtInSortingFns, ...GRIDFORGE_SORTING_FNS })[
      key as keyof typeof GRIDFORGE_SORTING_FNS
    ] as Cmp;
  const KEYS = Object.keys(createSortingFns(() => 0));
  /** Like `fakeRow`, but `undefined` stays `undefined` (no default formula). */
  const storedRow = (index: number, stored: unknown): Row<unknown> =>
    ({ index, getValue: () => stored }) as unknown as Row<unknown>;

  it('(e) getSortValue is never called for a non-formula stored value', () => {
    const spy = vi.fn(() => 999);
    const fns = createSortingFns(spy);
    const stored: unknown[] = [3, 1, 'apple', 'Banana', null, undefined, '', ' x=1', 2.5];
    // `basic` is excluded for text vs non-text pairs: the text-last rule orders those, see (g).
    const isText = (v: unknown) => typeof v === 'string' && Number.isNaN(Number(v));
    for (const key of KEYS) {
      for (let i = 0; i < stored.length; i++) {
        for (let j = 0; j < stored.length; j++) {
          if (key === 'basic' && isText(stored[i]) !== isText(stored[j])) continue;
          const rowA = storedRow(i, stored[i]);
          const rowB = storedRow(j, stored[j]);
          // Unwrapped reference: the built-in/GridForge comparator on the same rows.
          expect([key, i, j, fns[key](rowA, rowB, 'v')]).toEqual([
            key,
            i,
            j,
            builtInFn(key)(rowA, rowB, 'v'),
          ]);
        }
      }
    }
    expect(spy).not.toHaveBeenCalled();
    // Leading spaces before `=` still count as a formula (same pre-check as evaluateCellAtRaw).
    fns.basic(fakeRow(0, '  =A1'), fakeRow(1, 1), 'v');
    expect(spy).toHaveBeenCalledWith(0, 'v', '  =A1', undefined);
  });

  // Where formula errors finally go is open.
  // These tests pin the interim, consistent order: `basic` puts text (a string that is not a
  // number) after every non-text value, for every pair, formula or not, and no other key does.
  // So ascending puts errors last and descending (the sort negates) puts them first.
  const QA_RESULTS: (number | string)[] = [60, 50, 70, 56, '#ERROR', 64, 54, 80, 58];
  const SORTED_NUMBERS = [50, 54, 56, 58, 60, 64, 70, 80];
  const INPUT_ORDERS: number[][] = [
    QA_RESULTS.map((_, i) => i),
    QA_RESULTS.map((_, i) => QA_RESULTS.length - 1 - i),
    [4, 0, 1, 2, 3, 5, 6, 7, 8],
  ];

  function sortBy(fn: Cmp, rows: Row<unknown>[], desc: boolean): Row<unknown>[] {
    return [...rows].sort((x, y) => (desc ? -1 : 1) * fn(x, y, 'v'));
  }

  it('(f) one formula error among numbers: numbers sort correctly, errors last asc / first desc', () => {
    // Variant 1: every cell is a formula; variant 2: plain numbers with one error formula.
    const variants: [string, (i: number) => unknown][] = [
      ['all formulas', (i) => `=R${i}`],
      ['one formula', (i) => (typeof QA_RESULTS[i] === 'string' ? `=FOO(A${i})` : QA_RESULTS[i])],
    ];
    for (const [, storedOf] of variants) {
      const fns = createSortingFns((i) => QA_RESULTS[i]);
      for (const order of INPUT_ORDERS) {
        const rows = order.map((i) => fakeRow(i, storedOf(i)));
        const asc = sortBy(fns.basic, rows, false).map((r) => QA_RESULTS[r.index]);
        expect(asc).toEqual([...SORTED_NUMBERS, '#ERROR']);
        const desc = sortBy(fns.basic, rows, true).map((r) => QA_RESULTS[r.index]);
        expect(desc).toEqual(['#ERROR', ...[...SORTED_NUMBERS].reverse()]);
      }
    }
  });

  it('(g) a non-formula number vs plain string pair: basic orders text last, other keys unchanged', () => {
    const fns = createSortingFns(() => {
      throw new Error('getSortValue must not be called');
    });
    const pairs: [unknown, unknown][] = [
      [50, '#ERROR'],
      ['#ERROR', 50],
      [1, 'abc'],
      ['abc', 1],
    ];
    for (const key of ['alphanumeric', 'text']) {
      for (const [x, y] of pairs) {
        const rowA = fakeRow(0, x);
        const rowB = fakeRow(1, y);
        expect(fns[key](rowA, rowB, 'v')).toBe(builtInFn(key)(rowA, rowB, 'v'));
      }
    }
    // The text-last rule: `basic` puts text after a number for every pair, formula or not
    // (the built-in says -1 both ways).
    for (const [x, y] of pairs) {
      expect([x, y, fns.basic(fakeRow(0, x), fakeRow(1, y), 'v')]).toEqual([
        x,
        y,
        typeof x === 'string' ? 1 : -1,
      ]);
    }
  });
});

// Every wrapped comparator is a consistent order.
describe('createSortingFns is a consistent order on mixed values', () => {
  /** A cell: a plain stored value, or a formula (`f`) whose result `getSortValue` returns. */
  type Cell = { label: string; stored: unknown; result?: unknown };
  const plain = (v: unknown): Cell => ({ label: JSON.stringify(v), stored: v });
  const formula = (result: unknown): Cell => ({
    label: `f:${JSON.stringify(result)}`,
    stored: '=F',
    result,
  });

  /** Rows for `cells` (row index = cell index) and the wrapped map that resolves their formulas. */
  function setup(cells: Cell[]) {
    const fns = createSortingFns((i) => cells[i].result);
    const rows = cells.map((c, i) => fakeRow(i, c.stored));
    return { fns, rows };
  }

  /** Every antisymmetry and transitivity violation of `key` over `cells`, as readable strings. */
  function violations(key: string, cells: Cell[]): string[] {
    const { fns, rows } = setup(cells);
    const n = cells.length;
    const c = (i: number, j: number) => Math.sign(fns[key](rows[i], rows[j], 'v'));
    const name = (i: number) => cells[i].label;
    const out: string[] = [];
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        if (c(i, j) + c(j, i) !== 0) {
          out.push(`antisymmetry: cmp(${name(i)},${name(j)})=${c(i, j)}, reverse ${c(j, i)}`);
        }
        for (let k = 0; k < n; k++) {
          const ij = c(i, j);
          const jk = c(j, k);
          const ik = c(i, k);
          if ((ij < 0 && jk < 0 && ik >= 0) || (ij === 0 && jk === 0 && ik !== 0)) {
            out.push(`transitivity: ${name(i)} ${ij} ${name(j)} ${jk} ${name(k)} but ${ik}`);
          }
        }
      }
    }
    return [...new Set(out)];
  }

  /** Sorted labels for every rotation of `cells` and its reverse. */
  function sortedEveryOrder(key: string, cells: Cell[]): string[][] {
    const out: string[][] = [];
    const idx = cells.map((_, i) => i);
    const orders = [
      ...idx.map((_, r) => [...idx.slice(r), ...idx.slice(0, r)]),
      [...idx].reverse(),
    ];
    for (const order of orders) {
      const { fns, rows } = setup(cells);
      out.push(
        order
          .map((i) => rows[i])
          .sort((x, y) => fns[key](x, y, 'v'))
          .map((r) => cells[r.index].label)
      );
    }
    return out;
  }

  // Where text and formula errors go is open; (h) pins the
  // interim `basic` order (text after every non-text value) only through its consistency.
  // No two members coerce to the same number (`null` is 0; no `''`, no `0`): TanStack's
  // `compareBasic` is not antisymmetric for `null` vs `''` / `0`, a pre-existing defect out of
  // scope here.
  const BASIC_MIX: Cell[] = [
    plain(3),
    plain(50),
    plain(57),
    formula(5),
    formula(64),
    formula('#ERROR'),
    plain(null),
    plain('n/a'),
  ];

  it('(h) basic: antisymmetric and transitive over numbers, formula results, an error, null and text', () => {
    expect(violations('basic', BASIC_MIX)).toEqual([]);
  });

  it("(h) basic: '' sorts as basic coerces it (0, among the numbers); text still goes after numbers", () => {
    const cells = [plain(3), plain(''), plain('n/a'), formula(5), plain(-2), formula('#ERROR')];
    const expected = ['-2', '""', '3', 'f:5', 'f:"#ERROR"', '"n/a"'];
    for (const sorted of sortedEveryOrder('basic', cells)) expect(sorted).toEqual(expected);
  });

  it('(h) basic: a mixed column sorts numbers in order, then text, from every input order', () => {
    const cells = [
      plain(3),
      formula('#ERROR'),
      plain(10),
      formula(5),
      plain('n/a'),
      plain(-2),
      formula(1),
    ];
    const expected = ['-2', 'f:1', '3', 'f:5', '10', 'f:"#ERROR"', '"n/a"'];
    for (const sorted of sortedEveryOrder('basic', cells)) expect(sorted).toEqual(expected);
  });

  it("(i) alphanumeric and text sort ['1','3','10','=1+1'] like the built-in sorts the results", () => {
    const cells: Cell[] = [
      plain('1'),
      plain('3'),
      plain('10'),
      { label: '=1+1', stored: '=1+1', result: 2 },
    ];
    const resolved = cells.map((c) => ('result' in c ? c.result : c.stored));
    const expected: Record<string, string[]> = {
      alphanumeric: ['"1"', '=1+1', '"3"', '"10"'], // 1, 2, 3, 10
      text: ['"1"', '"10"', '=1+1', '"3"'], // built-in text on '1','2','3','10': string order 1, 10, 2, 3
    };
    for (const key of ['alphanumeric', 'text']) {
      // Reference: the built-in comparator on the resolved values.
      const reference = resolved
        .map((v, i) => fakeRow(i, v))
        .sort((x, y) => builtIn(key)(x, y, 'v'))
        .map((r) => cells[r.index].label);
      expect(reference).toEqual(expected[key]);
      for (const sorted of sortedEveryOrder(key, cells))
        expect([key, sorted]).toEqual([key, expected[key]]);
    }
  });

  it('(i) alphanumeric and text: antisymmetric and transitive over numbers, formula results, n/a and null', () => {
    const mix: Cell[] = [
      plain(3),
      plain('10'),
      formula(5),
      formula(2),
      formula('#ERROR'),
      plain(null),
      plain(''),
      plain('n/a'),
    ];
    for (const key of ['alphanumeric', 'text'])
      expect([key, violations(key, mix)]).toEqual([key, []]);
  });

  it('(j) multi-sort on two formula columns compares each column by its own result', () => {
    // x ties for rows 0 and 1; y breaks the tie the other way round from row order.
    const results: Record<string, number[]> = { x: [5, 5, 100, 7], y: [25, 5, 102, 13] };
    const spy = vi.fn((i: number, columnId: string) => results[columnId][i]);
    const fns = createSortingFns(spy);
    const rows = [0, 1, 2, 3].map((i) => fakeRow(i));
    const multi = (a: Row<unknown>, b: Row<unknown>) =>
      fns.basic(a, b, 'x') || fns.basic(a, b, 'y');
    expect([...rows].sort(multi).map((r) => r.index)).toEqual([1, 0, 3, 2]);
    // y ascending on its own is a different order, so the tie-break really read y.
    expect([...rows].sort((a, b) => fns.basic(a, b, 'y')).map((r) => r.index)).toEqual([
      1, 3, 0, 2,
    ]);
    // Per-column cache: each (row, column) evaluated at most once across both sorts.
    const seen = spy.mock.calls.map(([i, c]) => `${i}:${c}`);
    expect(new Set(seen).size).toBe(seen.length);
  });

  const builtIn = (key: string) =>
    (
      builtInSortingFns as Record<string, (a: Row<unknown>, b: Row<unknown>, id: string) => number>
    )[key];
});
