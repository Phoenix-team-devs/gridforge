/**
 * `alphanumeric` (numbers by value, strings as TanStack) and `runSortPass` (it hands one store per pass to `getSortValue`).
 */
import { describe, it, expect, vi } from 'vitest';
// The built-in comparators, copied unchanged from TanStack Table v8.21.3: "as TanStack" below is their order.
import { sortingFns as tanstack } from '@gridforge/react-core/table/sortingFns';
import type { Row, SortingFn } from '@gridforge/react-core';
import { createSortingFns, GRIDFORGE_SORTING_FNS, runSortPass } from './sortingAdapters';

const row = (index: number, stored: unknown): Row<unknown> =>
  ({ index, getValue: () => stored }) as unknown as Row<unknown>;
const builtIn = tanstack as unknown as Record<string, SortingFn<unknown>>;

/** `values` sorted by `fn`, from every rotation of the input and its reverse; one entry each. */
function sortEveryOrder(fn: SortingFn<unknown>, values: unknown[]): unknown[][] {
  const idx = values.map((_, i) => i);
  const orders = [...idx.map((_, r) => [...idx.slice(r), ...idx.slice(0, r)]), [...idx].reverse()];
  return orders.map((order) =>
    order
      .map((i) => row(i, values[i]))
      .sort((a, b) => fn(a, b, 'v'))
      .map((r) => values[r.index])
  );
}

/** Every antisymmetry / transitivity violation of `fn` over `values`. */
function violations(fn: SortingFn<unknown>, values: unknown[]): string[] {
  const rows = values.map((v, i) => row(i, v));
  const c = (i: number, j: number) => Math.sign(fn(rows[i], rows[j], 'v'));
  const name = (i: number) => JSON.stringify(values[i]);
  const out: string[] = [];
  for (let i = 0; i < rows.length; i++)
    for (let j = 0; j < rows.length; j++) {
      if (c(i, j) + c(j, i) !== 0) out.push(`antisymmetry ${name(i)} ${name(j)}`);
      for (let k = 0; k < rows.length; k++)
        if (
          (c(i, j) < 0 && c(j, k) < 0 && c(i, k) >= 0) ||
          (c(i, j) === 0 && c(j, k) === 0 && c(i, k) !== 0)
        )
          out.push(`transitivity ${name(i)} ${name(j)} ${name(k)}`);
    }
  return [...new Set(out)];
}

describe('alphanumeric: numbers sort by value, strings as TanStack', () => {
  const keys = ['alphanumeric', 'alphanumericCaseSensitive'] as const;
  const DECIMALS = [0.5, 0.25, 1.5, 1.25, 3.5, 3.333];
  const ORDERED = [0.25, 0.5, 1.25, 1.5, 3.333, 3.5];
  /** Strings of every kind, numeric-looking ones included: all must keep TanStack's order. */
  const STRINGS = [
    '1.10',
    '1.9',
    '0.25',
    '0.5',
    '1.5',
    '1.50',
    '-5',
    '-10',
    '5',
    '05',
    '0x1A',
    '1E5',
    'item10',
    'item9',
    '1.2.10',
    'abc',
    'B',
    '',
    ' ',
    'A-10',
    '0.10x',
    null,
  ];

  it('numbers (decimals and negatives) sort in numeric order from every input order', () => {
    for (const key of keys) {
      for (const sorted of sortEveryOrder(GRIDFORGE_SORTING_FNS[key], DECIMALS))
        expect(sorted).toEqual(ORDERED);
      for (const sorted of sortEveryOrder(GRIDFORGE_SORTING_FNS[key], [-5, 3, -10, -2.5]))
        expect(sorted).toEqual([-10, -5, -2.5, 3]);
    }
    // TanStack's own comparator keeps the digit-chunk order.
    expect(sortEveryOrder(builtIn.alphanumeric, DECIMALS)[0]).toEqual(DECIMALS);
  });

  it('formula results 0.5, 0.25, 1.5 sort 0.25, 0.5, 1.5', () => {
    const results = [0.5, 0.25, 1.5];
    const fns = createSortingFns((i) => results[i]);
    for (const sorted of sortEveryOrder(fns.alphanumeric, ['=A1', '=A2', '=A3']))
      expect(sorted.map((f) => results[Number(String(f).slice(2)) - 1])).toEqual([0.25, 0.5, 1.5]);
  });

  it("every string pair is TanStack unchanged, numeric-looking ones included ('1.10' vs '1.9')", () => {
    for (const key of keys)
      for (const a of STRINGS)
        for (const b of STRINGS)
          expect([key, a, b, GRIDFORGE_SORTING_FNS[key](row(0, a), row(1, b), 'v')]).toEqual([
            key,
            a,
            b,
            builtIn[key](row(0, a), row(1, b), 'v'),
          ]);
    // As on dev: '1.9' before '1.10', '0.5' before '0.25' (digit chunks).
    for (const sorted of sortEveryOrder(GRIDFORGE_SORTING_FNS.alphanumeric, ['1.10', '1.9']))
      expect(sorted).toEqual(['1.9', '1.10']);
    for (const sorted of sortEveryOrder(GRIDFORGE_SORTING_FNS.alphanumeric, ['0.25', '0.5']))
      expect(sorted).toEqual(['0.5', '0.25']);
  });

  it('a number against a string: each branch, both ways round', () => {
    const fn = GRIDFORGE_SORTING_FNS.alphanumeric;
    const cases: [unknown, number][] = [
      ['', 1], // empty text first
      [null, 1],
      ['abc', 1], // a text chunk before a number chunk
      [' ', 1],
      ['Infinity', 1],
      ['7x', -1], // 5 < 7
      ['3x', 1], // 5 > 3
      ['5x', -1], // same first chunk: the number (one chunk) is the shorter
      ['5', 0], // one equal chunk each: equal, as TanStack says for 5 and '5'
      ['05', 0],
    ];
    for (const [text, expected] of cases) {
      expect([text, fn(row(0, 5), row(1, text), 'v')]).toEqual([text, expected]);
      expect([text, fn(row(0, text), row(1, 5), 'v')]).toEqual([text, -expected || 0]);
    }
    // A fractional number is one chunk: 0.5 against '0.25' compares 0.5 with the chunk 0.
    expect(fn(row(0, 0.5), row(1, '0.25'), 'v')).toBe(1);
    // NaN and Infinity are not finite: they are '' to TanStack.
    for (const v of [NaN, Infinity])
      expect(fn(row(0, v), row(1, 'abc'), 'v')).toBe(
        builtIn.alphanumeric(row(0, v), row(1, 'abc'), 'v')
      );
  });

  it('a non-negative integer against any string orders as TanStack does', () => {
    for (const key of keys)
      for (const n of [0, 5, 10, 123])
        for (const t of STRINGS) {
          expect([
            key,
            n,
            t,
            Math.sign(GRIDFORGE_SORTING_FNS[key](row(0, n), row(1, t), 'v')),
          ]).toEqual([key, n, t, Math.sign(builtIn[key](row(0, n), row(1, t), 'v'))]);
        }
  });

  it('antisymmetric and transitive on a mixed column', () => {
    const mix = [0.5, 0.25, -5, -2.5, 10, 3.333, 5, Infinity, NaN, ...STRINGS];
    for (const key of keys)
      expect([key, violations(GRIDFORGE_SORTING_FNS[key], mix)]).toEqual([key, []]);
  });
});

describe('runSortPass', () => {
  it('hands one store to every getSortValue call of a pass, a new one per pass, none outside', () => {
    const stores: unknown[] = [];
    const fns = createSortingFns((i, _c, _v, cache) => {
      stores.push(cache);
      return i;
    });
    const pass = () => [0, 1, 2, 3].map((i) => row(i, '=F')).sort((a, b) => fns.basic(a, b, 'v'));
    runSortPass(pass);
    expect(stores.length).toBe(4);
    expect(stores[0]).toBeInstanceOf(Map);
    expect(new Set(stores).size).toBe(1);
    const first = stores[0];
    stores.length = 0;
    runSortPass(pass);
    expect(new Set(stores).size).toBe(1);
    expect(stores[0]).not.toBe(first);
    stores.length = 0;
    pass();
    expect(stores).toEqual([undefined, undefined, undefined, undefined]);
  });

  it('restores the outer store after a nested pass and after a throw', () => {
    const seen = vi.fn(
      (_i: number, _c: string, _v: unknown, cache?: Map<string, unknown>) => cache
    );
    const fns = createSortingFns(seen);
    const read = () => fns.basic(row(0, '=F'), row(1, '=G'), 'v');
    runSortPass(() => {
      read();
      const outer = seen.mock.results[0].value;
      runSortPass(read);
      expect(seen.mock.results[2].value).not.toBe(outer);
      expect(() =>
        runSortPass(() => {
          throw new Error('x');
        })
      ).toThrow('x');
      fns.basic(row(0, '=H'), row(1, '=I'), 'v'); // new row objects: evaluated again
      expect(seen.mock.results[4].value).toBe(outer);
    });
  });
});
