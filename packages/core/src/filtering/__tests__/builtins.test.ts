/**
 * Unit tests for built-in operator definitions — exercise each
 * built-in's `applies` predicate + `isValueEmpty` + `ignoresValue` field
 * directly through the public registry (no UI).
 */
import { describe, it, expect } from 'vitest';
import { getOperatorDefinition } from '../operatorRegistry';
// Side-effect import — registers the v1 built-ins.
import '../builtins';

function call(
  key: string,
  cellValue: unknown,
  leafValue: unknown,
  caseSensitive = false
): boolean {
  const def = getOperatorDefinition(key);
  expect(def, `built-in '${key}' missing`).toBeDefined();
  return def!.applies(cellValue, leafValue as never, { caseSensitive });
}

function isEmpty(key: string, leafValue: unknown): boolean {
  const def = getOperatorDefinition(key);
  expect(def).toBeDefined();
  return def!.isValueEmpty(leafValue as never);
}

describe('built-in operators — text axis (case-sensitive aware)', () => {
  it('contains: applies + isValueEmpty', () => {
    expect(call('contains', 'foobar', 'oob')).toBe(true);
    expect(call('contains', 'foobar', 'zzz')).toBe(false);
    expect(call('contains', 'FOO', 'foo')).toBe(true); // case-insensitive default
    expect(call('contains', 'FOO', 'foo', true)).toBe(false); // case-sensitive
    expect(isEmpty('contains', '')).toBe(true);
    expect(isEmpty('contains', 'x')).toBe(false);
    expect(isEmpty('contains', null)).toBe(true);
  });

  it('not-contains: applies + isValueEmpty', () => {
    expect(call('not-contains', 'foobar', 'zzz')).toBe(true);
    expect(call('not-contains', 'foobar', 'oo')).toBe(false);
    expect(isEmpty('not-contains', '')).toBe(true);
  });

  it('starts-with: applies + isValueEmpty', () => {
    expect(call('starts-with', 'foobar', 'foo')).toBe(true);
    expect(call('starts-with', 'foobar', 'bar')).toBe(false);
    expect(isEmpty('starts-with', '')).toBe(true);
  });

  it('starts-with (number axis): String(cellValue) prefix-match — positive integers', () => {
    expect(call('starts-with', 25, '2')).toBe(true);
    expect(call('starts-with', 25, '25')).toBe(true);
    expect(call('starts-with', 25, '5')).toBe(false);
    expect(call('starts-with', 250, '25')).toBe(true);
    expect(call('starts-with', 25, '250')).toBe(false);
  });

  it('starts-with (number axis): negative-number predictability', () => {
    // Typing `5` does NOT match `-5`. User must type `-5`.
    expect(call('starts-with', -5, '5')).toBe(false);
    expect(call('starts-with', -5, '-5')).toBe(true);
    expect(call('starts-with', -5, '-')).toBe(true);
  });

  it('starts-with (number axis): decimal prefix-match', () => {
    expect(call('starts-with', 1.5, '1')).toBe(true);
    expect(call('starts-with', 1.5, '1.')).toBe(true);
    expect(call('starts-with', 1.5, '1.5')).toBe(true);
    expect(call('starts-with', 1.5, '2')).toBe(false);
  });

  it('starts-with (number axis): NaN cell rejects', () => {
    expect(call('starts-with', Number.NaN, '1')).toBe(false);
  });

  it('starts-with (number axis): zero edge — `0` matches `0`, `0.5`; `1` does NOT match `0`', () => {
    // `String(0).startsWith('0')` is true; `String(1).startsWith('0')` is false.
    expect(call('starts-with', 0, '0')).toBe(true);
    expect(call('starts-with', 0.5, '0')).toBe(true);
    expect(call('starts-with', 0, '')).toBe(true);
    expect(call('starts-with', 1, '0')).toBe(false);
    expect(call('starts-with', 10, '0')).toBe(false);
  });

  it('starts-with (date axis): YYYY-MM-DD prefix-match (local calendar day)', () => {
    // The haystack is the
    // cell's LOCAL calendar day (`dateToLocalIsoDay`), NOT
    // `toISOString().slice(0, 10)` (which is UTC and drifts ±1 day across the
    // zone boundary). Fixtures use the LOCAL-midnight constructor
    // `new Date(2026, 0, 15)` so the asserted day is identical in every host
    // timezone — these assertions are zone-stable by construction.
    const jan15 = new Date(2026, 0, 15);
    expect(call('starts-with', jan15, '2026')).toBe(true);
    expect(call('starts-with', jan15, '2026-01')).toBe(true);
    expect(call('starts-with', jan15, '2026-01-15')).toBe(true);
    expect(call('starts-with', jan15, '2027')).toBe(false);
    expect(call('starts-with', jan15, '2025')).toBe(false);
  });

  it('starts-with (date axis): non-matching prefix at month / day granularity rejects', () => {
    // Typing `2026-02` does NOT match a 2026-01 cell;
    // typing `2026-01-16` does NOT match a 2026-01-15 cell.
    const jan15 = new Date(2026, 0, 15);
    expect(call('starts-with', jan15, '2026-02')).toBe(false);
    expect(call('starts-with', jan15, '2026-01-16')).toBe(false);
    // Sanity — `2026-01-1` is a prefix of `2026-01-15`.
    expect(call('starts-with', jan15, '2026-01-1')).toBe(true);
  });

  it('starts-with (date axis): invalid Date rejects', () => {
    expect(call('starts-with', new Date('not-a-date'), '2026')).toBe(false);
  });

  it('starts-with: empty needle still matches (across axes)', () => {
    // Preserved for text, number and a direct call on a Date — the "filter-not-yet-typed" affordance.
    expect(call('starts-with', 'anything', '')).toBe(true);
    expect(call('starts-with', 25, '')).toBe(true);
    expect(call('starts-with', new Date(2026, 0, 15), '')).toBe(true);
  });

  it('starts-with: appliesToTypes does NOT include date, boolean or universal', () => {
    // Text and number only.
    // The strict `toEqual` in the axis-hints registry table already locks
    // the array shape; this assertion makes the exclusion explicit so a
    // future widening to boolean / universal trips a clear test failure
    // (e.g., before discovering a scope expansion is required).
    const def = getOperatorDefinition('starts-with');
    expect(def).toBeDefined();
    expect(def!.appliesToTypes).not.toContain('date');
    expect(def!.appliesToTypes).not.toContain('boolean');
    expect(def!.appliesToTypes).not.toContain('universal');
  });

  it('ends-with: applies + isValueEmpty', () => {
    expect(call('ends-with', 'foobar', 'bar')).toBe(true);
    expect(call('ends-with', 'foobar', 'foo')).toBe(false);
    expect(isEmpty('ends-with', '')).toBe(true);
  });
});

describe('built-in operators — shared equality (text/number/date/boolean)', () => {
  it('equals (text): case-aware', () => {
    expect(call('equals', 'foo', 'foo')).toBe(true);
    expect(call('equals', 'FOO', 'foo')).toBe(true);
    expect(call('equals', 'FOO', 'foo', true)).toBe(false);
  });

  it('equals (number): NaN rejects', () => {
    expect(call('equals', 42, 42)).toBe(true);
    expect(call('equals', 41, 42)).toBe(false);
    expect(call('equals', Number.NaN, 42)).toBe(false);
  });

  it('equals (boolean): truthy/falsy coercion of strings', () => {
    expect(call('equals', true, true)).toBe(true);
    expect(call('equals', false, false)).toBe(true);
    expect(call('equals', 'true', true)).toBe(true);
    expect(call('equals', 'false', false)).toBe(true);
    expect(call('equals', 0, false)).toBe(true);
    expect(call('equals', 1, true)).toBe(true);
    expect(call('equals', null, true)).toBe(false);
  });

  it('not-equals is the negation of equals', () => {
    expect(call('not-equals', 41, 42)).toBe(true);
    expect(call('not-equals', 42, 42)).toBe(false);
  });

  it('equals isValueEmpty: handles boolean / NaN / empty', () => {
    expect(isEmpty('equals', true)).toBe(false);
    expect(isEmpty('equals', false)).toBe(false);
    expect(isEmpty('equals', Number.NaN)).toBe(true);
    expect(isEmpty('equals', '')).toBe(true);
    expect(isEmpty('equals', null)).toBe(true);
  });
});

describe('built-in operators — number axis', () => {
  it('gt / gte / lt / lte: applies', () => {
    expect(call('gt', 11, 10)).toBe(true);
    expect(call('gt', 10, 10)).toBe(false);
    expect(call('gte', 10, 10)).toBe(true);
    expect(call('gte', 9, 10)).toBe(false);
    expect(call('lt', 9, 10)).toBe(true);
    expect(call('lt', 10, 10)).toBe(false);
    expect(call('lte', 10, 10)).toBe(true);
    expect(call('lte', 11, 10)).toBe(false);
  });

  it('numeric operators reject NaN', () => {
    expect(call('gt', Number.NaN, 10)).toBe(false);
    expect(call('gt', 10, Number.NaN)).toBe(false);
  });

  it('between (number): inclusive both ends; order canonicalized', () => {
    expect(call('between', 50, [10, 100])).toBe(true);
    expect(call('between', 10, [10, 100])).toBe(true);
    expect(call('between', 100, [10, 100])).toBe(true);
    expect(call('between', 9, [10, 100])).toBe(false);
    expect(call('between', 101, [10, 100])).toBe(false);
    expect(call('between', 50, [100, 10])).toBe(true); // swapped
  });

  it('between (date): ISO strings', () => {
    expect(call('between', '2026-01-15', ['2026-01-01', '2026-01-31'])).toBe(true);
    expect(call('between', '2026-02-01', ['2026-01-01', '2026-01-31'])).toBe(false);
  });

  it('between isValueEmpty: one-side-null counts as empty', () => {
    expect(isEmpty('between', [10, null])).toBe(true);
    expect(isEmpty('between', [null, 100])).toBe(true);
    expect(isEmpty('between', [10, 100])).toBe(false);
  });
});

describe('built-in operators — date axis', () => {
  it('before / after: applies', () => {
    expect(call('before', '2026-01-01', '2026-02-01')).toBe(true);
    expect(call('before', '2026-02-01', '2026-01-01')).toBe(false);
    expect(call('after', '2026-02-01', '2026-01-01')).toBe(true);
    expect(call('after', '2026-01-01', '2026-02-01')).toBe(false);
  });

  it('before / after: reject unparseable date inputs', () => {
    expect(call('before', 'not-a-date', '2026-02-01')).toBe(false);
    expect(call('after', 'not-a-date', '2026-02-01')).toBe(false);
  });

  it('before / after isValueEmpty: null / empty string + invalid Date', () => {
    expect(isEmpty('before', null)).toBe(true);
    expect(isEmpty('before', '')).toBe(true);
    expect(isEmpty('before', new Date('not-a-date'))).toBe(true);
    expect(isEmpty('after', '2026-01-01')).toBe(false);
  });
});

/* ------------------------------------------------------------------ */
/* toComparableDateMs engine fix — bare time-string branch             */
/*                                                                     */
/* Tested indirectly through `before` / `after` / `equals` / `between` */
/* applied to bare 'HH:mm' / 'HH:mm:ss' strings. Pre-fix: every such   */
/* comparison returned false (NaN === NaN; NaN < NaN both false) which */
/* silently no-op'd every time-axis filter.                            */
/* ------------------------------------------------------------------ */
describe('built-in operators — toComparableDateMs (bare time-string branch)', () => {
  it("'14:30' < '15:00' — time-string ordering (before)", () => {
    // Pre-fix: returned false for every row (NaN-vs-NaN).
    expect(call('before', '14:30', '15:00')).toBe(true);
    expect(call('before', '15:00', '14:30')).toBe(false);
  });

  it("'14:30' === '14:30' — time-string equality", () => {
    // Pre-fix: returned false (NaN === NaN is false).
    expect(call('equals', '14:30', '14:30')).toBe(true);
  });

  it("'14:30' vs '14:30:00' — optional seconds normalize to equal (toComparableDateMs)", () => {
    // The optional :ss group treats absent and ':00' as identical at the
    // `toComparableDateMs` level. Verified through `between` whose date-pair
    // path goes through `toComparableDateMs` for both bounds and the cell.
    // A degenerate range [t, t] is inclusive at the equality point.
    expect(call('between', '14:30', ['14:30:00', '14:30:00'])).toBe(true);
    expect(call('between', '14:30:00', ['14:30', '14:30'])).toBe(true);
  });

  it("'1:30' (single-digit hour) falls through to Date.parse (not a bare-time match)", () => {
    // The regex requires two-digit zero-padding, so '1:30' is NOT a bare-time
    // match. It falls through to Date.parse — which returns NaN. The
    // ordering comparison should therefore return false (rejected
    // unparseable input), NOT incidentally match the regex path.
    // (Note: `equals` has a text-fallback that does string-equality, so this
    // particular non-padded string would still text-match itself — the
    // regression we care about here is that the bare-time regex did NOT
    // accidentally match a single-digit-hour shape.)
    expect(call('before', '1:30', '15:00')).toBe(false);
    expect(call('after', '1:30', '15:00')).toBe(false);
  });

  it("'14:30Z' (with timezone suffix) does NOT match bare-time regex; falls through to Date.parse", () => {
    // The bare-time regex is strict ^(\d{2}):(\d{2})(:(\d{2}))?$ — anchored
    // and exclusive of any suffix. '14:30Z' must therefore fall through to
    // Date.parse. Ordering against a bare-time leaf produces no false
    // positive (Date.parse returns NaN for '14:30Z' in jsdom/node).
    expect(call('before', '14:30Z', '15:00')).toBe(false);
    expect(call('after', '14:30Z', '13:00')).toBe(false);
  });

  it("'25:30' (out-of-bounds hour) → NaN through bare-time branch → no ordering match", () => {
    // The bare-time branch returns NaN for out-of-bounds inputs. Ordering
    // operators reject NaN-on-either-side.
    expect(call('before', '25:30', '15:00')).toBe(false);
    expect(call('after', '25:30', '15:00')).toBe(false);
  });

  it("'14:99' (out-of-bounds minute) → NaN through bare-time branch → no ordering match", () => {
    expect(call('before', '14:99', '15:00')).toBe(false);
    expect(call('after', '14:99', '15:00')).toBe(false);
  });

  it("ISO 'YYYY-MM-DD' regression: unchanged behavior (still resolves via Date.parse)", () => {
    expect(call('before', '2026-01-01', '2026-02-01')).toBe(true);
    expect(call('after', '2026-02-01', '2026-01-01')).toBe(true);
    expect(call('equals', '2026-01-01', '2026-01-01')).toBe(true);
  });

  it('full ISO 8601 regression: unchanged behavior', () => {
    // Both inputs are full-ISO datetimes with timezone — must continue to
    // parse via Date.parse and compare on absolute ms.
    expect(call('before', '2026-01-01T10:00:00Z', '2026-01-01T11:00:00Z')).toBe(true);
    expect(call('after', '2026-01-01T11:00:00Z', '2026-01-01T10:00:00Z')).toBe(true);
  });

  it('Date instance regression: unchanged behavior', () => {
    const a = new Date(2026, 0, 1);
    const b = new Date(2026, 1, 1);
    expect(call('before', a, b)).toBe(true);
    expect(call('after', b, a)).toBe(true);
  });

  it("mixed inputs: ISO 'YYYY-MM-DD' vs 'HH:mm' do not falsely become equal", () => {
    // Even though both axes resolve to ms, they target very different ms
    // values (date is anchored at calendar midnight; time is anchored at
    // 1970-01-01). The comparison must be well-defined (no crash, no NaN)
    // and the two values must NOT compare equal.
    expect(call('equals', '2026-05-25', '14:30')).toBe(false);
    // Ordering must also be well-defined: '14:30' on 1970-01-01 is many
    // years before any 2026-* date, so before('14:30','2026-05-25') === true.
    expect(call('before', '14:30', '2026-05-25')).toBe(true);
  });

  it('between with bare-time inputs: end-to-end works', () => {
    // before-fix: every match returned false. With the new branch the
    // range operator now resolves real ms values.
    expect(call('between', '12:30', ['09:00', '17:00'])).toBe(true);
    expect(call('between', '08:00', ['09:00', '17:00'])).toBe(false);
    expect(call('between', '17:30', ['09:00', '17:00'])).toBe(false);
  });
});

describe('built-in operators — universal empty-axis', () => {
  it('is-empty: matches null/undefined/empty string/NaN/invalid Date', () => {
    expect(call('is-empty', null, null)).toBe(true);
    expect(call('is-empty', undefined, null)).toBe(true);
    expect(call('is-empty', '', null)).toBe(true);
    expect(call('is-empty', Number.NaN, null)).toBe(true);
    expect(call('is-empty', new Date('not-a-date'), null)).toBe(true);
    expect(call('is-empty', 'something', null)).toBe(false);
    expect(call('is-empty', 0, null)).toBe(false);
    expect(call('is-empty', false, null)).toBe(false);
  });

  it('is-not-empty: symmetric to is-empty', () => {
    expect(call('is-not-empty', 'x', null)).toBe(true);
    expect(call('is-not-empty', null, null)).toBe(false);
    expect(call('is-not-empty', '', null)).toBe(false);
  });

  it('empty-axis operators have ignoresValue: true and isValueEmpty returns false', () => {
    for (const key of ['is-empty', 'is-not-empty']) {
      const def = getOperatorDefinition(key)!;
      expect(def.ignoresValue).toBe(true);
      // isValueEmpty always returns false → operator always counts as active.
      expect(def.isValueEmpty(null)).toBe(false);
      expect(def.isValueEmpty('anything' as never)).toBe(false);
    }
  });
});

describe('built-in operators — appliesToTypes axis hints', () => {
  // FilterOperator v1 set + value shapes table.
  const expectedAxes: Record<string, readonly string[]> = {
    contains: ['text'],
    'not-contains': ['text'],
    'starts-with': ['text', 'number'],
    'ends-with': ['text'],
    equals: ['text', 'number', 'date', 'boolean'],
    'not-equals': ['text', 'number', 'date', 'boolean'],
    gt: ['number'],
    gte: ['number'],
    lt: ['number'],
    lte: ['number'],
    between: ['number', 'date'],
    before: ['date'],
    after: ['date'],
    'is-empty': ['universal'],
    'is-not-empty': ['universal'],
  };
  for (const [key, axes] of Object.entries(expectedAxes)) {
    it(`'${key}' declares appliesToTypes: ${axes.join(' / ')}`, () => {
      const def = getOperatorDefinition(key);
      expect(def).toBeDefined();
      expect(def!.appliesToTypes).toEqual(axes);
    });
  }
});

describe('built-in operators — case-sensitivity flag wiring', () => {
  it('text operators declare caseSensitive: true (case axis applicable)', () => {
    for (const k of ['contains', 'not-contains', 'starts-with', 'ends-with', 'equals', 'not-equals']) {
      expect(getOperatorDefinition(k)!.caseSensitive).toBe(true);
    }
  });

  it('number/date/empty operators declare caseSensitive: false', () => {
    for (const k of ['gt', 'gte', 'lt', 'lte', 'between', 'before', 'after', 'is-empty', 'is-not-empty']) {
      expect(getOperatorDefinition(k)!.caseSensitive).toBe(false);
    }
  });
});

describe('built-in operators — valueInputKind hints (UI dispatcher contract)', () => {
  const expectedKind: Record<string, string> = {
    contains: 'text',
    'not-contains': 'text',
    'starts-with': 'text',
    'ends-with': 'text',
    equals: 'text',
    'not-equals': 'text',
    gt: 'number',
    gte: 'number',
    lt: 'number',
    lte: 'number',
    between: 'range-number',
    before: 'date',
    after: 'date',
    'is-empty': 'none',
    'is-not-empty': 'none',
  };
  for (const [k, kind] of Object.entries(expectedKind)) {
    it(`'${k}' declares valueInputKind: '${kind}'`, () => {
      expect(getOperatorDefinition(k)!.valueInputKind).toBe(kind);
    });
  }
});

/* ------------------------------------------------------------------ */
/* Date-axis format-aware coercion                                     */
/*                                                                     */
/* `startsWithOp` + `equalsOp` consume `opts.columnFormat` +         */
/* `opts.defaultLocale` to parse the typed needle against the column's */
/* display format. Fallback path (no format) preserves the            */
/* direct-ISO `startsWith` contract.                                   */
/* ------------------------------------------------------------------ */

function callWithFormat(
  key: string,
  cellValue: unknown,
  leafValue: unknown,
  opts: {
    caseSensitive?: boolean;
    columnFormat?: { type?: string; dateStyle?: string; locale?: string };
    defaultLocale?: string;
  } = {},
): boolean {
  const def = getOperatorDefinition(key);
  expect(def, `built-in '${key}' missing`).toBeDefined();
  return def!.applies(cellValue, leafValue as never, {
    caseSensitive: opts.caseSensitive ?? false,
    columnFormat: opts.columnFormat as never,
    defaultLocale: opts.defaultLocale,
  });
}

describe('startsWithOp — date-axis format-aware coercion (US locale, MM/dd/yyyy)', () => {
  const cellSept = new Date(1994, 8, 19);   // 1994-09-19
  const cellOct = new Date(1994, 9, 19);    // 1994-10-19
  const cellAug = new Date(1994, 7, 19);    // 1994-08-19
  const usOpts = {
    columnFormat: { type: 'date', dateStyle: 'short' },
    defaultLocale: 'en-US',
  };

  it('typing "09" against US-locale grid matches September cells', () => {
    // `09` under US locale narrows to September rows.
    expect(callWithFormat('starts-with', cellSept, '09', usOpts)).toBe(true);
    expect(callWithFormat('starts-with', cellOct, '09', usOpts)).toBe(false);
    expect(callWithFormat('starts-with', cellAug, '09', usOpts)).toBe(false);
  });

  it('typing "9" (no zero-pad) against US-locale grid also matches September', () => {
    // Zero-padding normalization.
    expect(callWithFormat('starts-with', cellSept, '9', usOpts)).toBe(true);
    expect(callWithFormat('starts-with', cellOct, '9', usOpts)).toBe(false);
  });

  it('typing "09/19" against US-locale grid narrows to month=09, day=19', () => {
    // `09/19` narrows to 9/19 rows.
    const cell0919_1994 = new Date(1994, 8, 19);
    const cell0919_2026 = new Date(2026, 8, 19);
    const cell0920 = new Date(1994, 8, 20);
    expect(callWithFormat('starts-with', cell0919_1994, '09/19', usOpts)).toBe(true);
    expect(callWithFormat('starts-with', cell0919_2026, '09/19', usOpts)).toBe(true);
    expect(callWithFormat('starts-with', cell0920, '09/19', usOpts)).toBe(false);
  });

  it('typing "09/19/1994" against US-locale grid narrows to exact day', () => {
    // Full typed date narrows to exact day.
    const cellExact = new Date(1994, 8, 19);
    const cellOther = new Date(1995, 8, 19);
    expect(callWithFormat('starts-with', cellExact, '09/19/1994', usOpts)).toBe(true);
    expect(callWithFormat('starts-with', cellOther, '09/19/1994', usOpts)).toBe(false);
  });
});

describe('startsWithOp — date-axis format-aware coercion (DE locale, dd.MM.yyyy)', () => {
  const cell19 = new Date(1994, 8, 19);   // 19 Sept 1994
  const cell20 = new Date(1994, 8, 20);   // 20 Sept 1994
  const cell19Oct = new Date(1994, 9, 19); // 19 Oct 1994
  const deOpts = {
    columnFormat: { type: 'date', dateStyle: 'short' },
    defaultLocale: 'de-DE',
  };

  it('typing "19" against DE-locale grid matches 19th-of-any-month cells', () => {
    // `19` under DE locale narrows to 19th-of-any-month.
    expect(callWithFormat('starts-with', cell19, '19', deOpts)).toBe(true);
    expect(callWithFormat('starts-with', cell19Oct, '19', deOpts)).toBe(true);
    expect(callWithFormat('starts-with', cell20, '19', deOpts)).toBe(false);
  });

  it('typing "19.09" against DE-locale grid narrows to day=19, month=09', () => {
    // `19.09` narrows to 19 September across years.
    const cell1994 = new Date(1994, 8, 19);
    const cell2026 = new Date(2026, 8, 19);
    expect(callWithFormat('starts-with', cell1994, '19.09', deOpts)).toBe(true);
    expect(callWithFormat('starts-with', cell2026, '19.09', deOpts)).toBe(true);
    expect(callWithFormat('starts-with', cell19Oct, '19.09', deOpts)).toBe(false);
  });

  it('typing "19.09.1994" against DE-locale grid narrows to exact day', () => {
    const cell1994 = new Date(1994, 8, 19);
    const cell2026 = new Date(2026, 8, 19);
    expect(callWithFormat('starts-with', cell1994, '19.09.1994', deOpts)).toBe(true);
    expect(callWithFormat('starts-with', cell2026, '19.09.1994', deOpts)).toBe(false);
  });
});

describe('startsWithOp — date-axis ISO-shape bypass (ISO contract preserved)', () => {
  const cellSept = new Date(1994, 8, 19);
  const usOpts = {
    columnFormat: { type: 'date', dateStyle: 'short' },
    defaultLocale: 'en-US',
  };
  const deOpts = {
    columnFormat: { type: 'date', dateStyle: 'short' },
    defaultLocale: 'de-DE',
  };

  it('typing "1994" against US-locale grid matches via ISO bypass', () => {
    // ISO-shape typing works under any locale.
    expect(callWithFormat('starts-with', cellSept, '1994', usOpts)).toBe(true);
    expect(callWithFormat('starts-with', cellSept, '1995', usOpts)).toBe(false);
  });

  it('typing "1994-09-19" against DE-locale grid matches via ISO bypass', () => {
    expect(callWithFormat('starts-with', cellSept, '1994-09-19', deOpts)).toBe(true);
    expect(callWithFormat('starts-with', cellSept, '1994-09-20', deOpts)).toBe(false);
  });
});

describe('startsWithOp — date-axis fallback (no column format → ISO contract)', () => {
  const cellSept = new Date(1994, 8, 19);

  it('no columnFormat opt → direct ISO startsWith (ISO contract preserved)', () => {
    // Fallback path when no format is provided.
    // Existing callers that don't supply columnFormat get the previous
    // behavior: direct ISO `startsWith`.
    expect(callWithFormat('starts-with', cellSept, '1994')).toBe(true);
    expect(callWithFormat('starts-with', cellSept, '1994-09')).toBe(true);
    expect(callWithFormat('starts-with', cellSept, '1994-09-19')).toBe(true);
    expect(callWithFormat('starts-with', cellSept, '1995')).toBe(false);
  });

  it('no columnFormat opt → non-ISO-shape typing falls through to direct ISO compare (still no match)', () => {
    // No format means no parser; the needle is compared directly to the
    // cell ISO. `09` does NOT start the ISO `1994-09-19`. This is the
    // earlier behavior — exposes the trigger when no format
    // context is plumbed.
    expect(callWithFormat('starts-with', cellSept, '09')).toBe(false);
  });
});

describe('startsWithOp — date-axis edge cases (empty + garbage)', () => {
  const cellSept = new Date(1994, 8, 19);
  const usOpts = {
    columnFormat: { type: 'date', dateStyle: 'short' },
    defaultLocale: 'en-US',
  };

  it('empty needle matches all rows (preserves filter-not-yet-typed affordance)', () => {
    // The existing startsWithOp empty-needle invariant.
    expect(callWithFormat('starts-with', cellSept, '', usOpts)).toBe(true);
  });

  it('garbage needle "abc" matches no rows', () => {
    // Garbage input narrows to zero rows.
    expect(callWithFormat('starts-with', cellSept, 'abc', usOpts)).toBe(false);
  });

  it('invalid component "99" under US locale matches no rows', () => {
    // Invalid component value narrows to zero rows.
    expect(callWithFormat('starts-with', cellSept, '99', usOpts)).toBe(false);
  });
});

describe('startsWithOp — date-axis non-date columnFormat ignored (text-style fallback)', () => {
  const cellSept = new Date(1994, 8, 19);

  it('columnFormat.type "number" → operator uses direct-ISO fallback (not parser)', () => {
    // `resolveDateAxisDisplayFormat` returns null for
    // non-date types; operator falls through to direct ISO `startsWith`.
    const numericOpts = {
      columnFormat: { type: 'number' as const },
      defaultLocale: 'en-US',
    };
    expect(callWithFormat('starts-with', cellSept, '1994', numericOpts)).toBe(true);
    // `09` is not an ISO prefix → no match (no parser engaged).
    expect(callWithFormat('starts-with', cellSept, '09', numericOpts)).toBe(false);
  });
});

describe('equalsOp — date-axis format-aware coercion (full-format equality)', () => {
  const cellSept19_1994 = new Date(1994, 8, 19);
  const cellSept20_1994 = new Date(1994, 8, 20);
  const usOpts = {
    columnFormat: { type: 'date', dateStyle: 'short' },
    defaultLocale: 'en-US',
  };
  const deOpts = {
    columnFormat: { type: 'date', dateStyle: 'short' },
    defaultLocale: 'de-DE',
  };

  it('full typed "09/19/1994" against US-locale Date(1994-09-19) cell → matches', () => {
    // `equalsOp` parses the leaf string against the column
    // format; full-format equality produces a match.
    expect(callWithFormat('equals', cellSept19_1994, '09/19/1994', usOpts)).toBe(true);
    expect(callWithFormat('equals', cellSept20_1994, '09/19/1994', usOpts)).toBe(false);
  });

  it('full typed "19.09.1994" against DE-locale Date(1994-09-19) cell → matches', () => {
    expect(callWithFormat('equals', cellSept19_1994, '19.09.1994', deOpts)).toBe(true);
    expect(callWithFormat('equals', cellSept20_1994, '19.09.1994', deOpts)).toBe(false);
  });

  it('partial typed "09/19" against equalsOp returns false (no match)', () => {
    // `equalsOp` returns false for partial input.
    // The user must type a complete date in the displayed format.
    expect(callWithFormat('equals', cellSept19_1994, '09/19', usOpts)).toBe(false);
  });

  it('partial typed "09" against equalsOp returns false', () => {
    expect(callWithFormat('equals', cellSept19_1994, '09', usOpts)).toBe(false);
  });
});

describe('equalsOp — date-axis ISO-shape bypass', () => {
  const cellSept19_1994 = new Date(1994, 8, 19);
  const usOpts = {
    columnFormat: { type: 'date', dateStyle: 'short' },
    defaultLocale: 'en-US',
  };

  it('full ISO "1994-09-19" against any-locale grid matches via bypass', () => {
    // ISO bypass with full date matches via equality.
    expect(callWithFormat('equals', cellSept19_1994, '1994-09-19', usOpts)).toBe(true);
  });

  it('partial ISO "1994" against equalsOp returns false (partial under equals)', () => {
    // ISO bypass produces equality only when the bypass
    // string is the full 10-character ISO date. Year-only prefix → false.
    expect(callWithFormat('equals', cellSept19_1994, '1994', usOpts)).toBe(false);
  });

  it('partial ISO "1994-09" against equalsOp returns false', () => {
    expect(callWithFormat('equals', cellSept19_1994, '1994-09', usOpts)).toBe(false);
  });
});

describe('equalsOp — date-axis fallback (no column format → existing ISO-sniff path preserved)', () => {
  // UTC-anchored fixture is deliberate here: the no-format fallback routes
  // through `toComparableDateMs` (EPOCH equality).
  // The ISO needle `'1994-09-19'` parses to the UTC-midnight epoch, so the
  // cell must be the same UTC-midnight instant for the equality to hold in
  // any host zone. (The local-day projection only applies on the
  // format-aware branch above, which this suite intentionally does not take.)
  const cellSept19_1994 = new Date(Date.UTC(1994, 8, 19));

  it('no columnFormat opt → ISO leaf still routes through existing toComparableDateMs', () => {
    // When no format is provided, the operator falls
    // through to the existing dispatch. ISO-shape leaf is still handled
    // by the pre-existing path.
    expect(callWithFormat('equals', cellSept19_1994, '1994-09-19')).toBe(true);
    expect(callWithFormat('equals', cellSept19_1994, '1994-09-20')).toBe(false);
  });
});

/* ------------------------------------------------------------------ */
/* Local-calendar-day date-axis coercion       */
/*                                                                     */
/* Regression suite for the `dateToLocalIsoDay` fix. Before the fix,   */
/* `startsWithOp` (date branch) and `equalsOp` (format-aware date      */
/* branch) coerced the cell `Date` to its UTC calendar day via         */
/* `toISOString().slice(0, 10)`. When the cell `Date`'s LOCAL day      */
/* differs from its UTC day (any non-UTC host zone, for picker/edit-   */
/* committed local-midnight or local-afternoon Dates), the haystack    */
/* shifted ±1 day and the row was silently dropped from the result.    */
/*                                                                     */
/* TZ-INJECTION MECHANISM (normative):                                 */
/* `process.env.TZ` set at module-eval time inside the test file does  */
/* NOT take effect — the Vitest worker's V8 isolate locks the zone     */
/* before the file evaluates (verified empirically: a file-top         */
/* `process.env.TZ = 'Asia/Tokyo'` still reported the host offset).    */
/* The host zone is injected via the `TZ` ENVIRONMENT VARIABLE on the  */
/* vitest process itself:                                              */
/*   TZ=Asia/Tokyo         npx vitest run <this file>   (UTC+9, -1 drift)
/*   TZ=America/Los_Angeles npx vitest run <this file>  (UTC-8, +1 drift)
/* The fix makes the operator match the LOCAL calendar day in EVERY    */
/* zone, so every assertion below is green under both injected zones   */
/* AND the host's native zone. The drift-NEGATIVE assertions (e.g.     */
/* "NOT 2026-01-14") demonstrate the bug precisely under the zone that */
/* would have drifted; they remain correct (vacuously true under the   */
/* fix) in any zone.                                                   */
/*                                                                     */
/* EDITED/picked fixtures use the LOCAL constructor                    */
/* `new Date(y, m, d, hh, mm)` (exposes the drift). SEED fixtures use  */
/* `new Date('YYYY-MM-DDT..Z')` (prove no regression). The injected    */
/* zone is read back at runtime via `getTimezoneOffset()` so each      */
/* zone-specific assertion is asserted only when that zone is active.  */
/* ------------------------------------------------------------------ */

/** Minutes east of UTC for a wall-clock instant (positive = UTC+). */
function utcOffsetMinutes(d: Date): number {
  return -d.getTimezoneOffset();
}

const dateFmtOpts = {
  columnFormat: { type: 'date', dateStyle: 'short' },
  defaultLocale: 'en-US',
};

describe('startsWithOp date axis honors LOCAL calendar day', () => {
  it('1. UTC+ boundary (Tokyo): local-midnight cell matches its local day, not UTC-1', () => {
    // Tokyo (UTC+9): new Date(2026,0,15,0,0) serializes to 2026-01-14T15:00Z
    // — its UTC day is the 14th. The fix projects local components → the
    // 15th. Under any zone the local day is the 15th by construction.
    const cell = new Date(2026, 0, 15, 0, 0);
    expect(call('starts-with', cell, '2026-01-15')).toBe(true);
    expect(call('starts-with', cell, '2026-01-14')).toBe(false);
  });

  it('2. UTC- boundary (LA): local-afternoon cell matches its local day, not UTC+1', () => {
    // LA (UTC-8): new Date(2026,0,15,16,0) serializes to 2026-01-16T00:00Z
    // — its UTC day is the 16th. The fix projects local components → 15th.
    const cell = new Date(2026, 0, 15, 16, 0);
    expect(call('starts-with', cell, '2026-01-15')).toBe(true);
    expect(call('starts-with', cell, '2026-01-16')).toBe(false);
  });

  it('3. cross-year near UTC midnight (LA): Dec-31 local cell matches 2025, not 2026', () => {
    // LA: new Date(2025,11,31,16,0) serializes to 2026-01-01T00:00Z — UTC
    // rolls into the NEXT YEAR. The fix keeps the local day 2025-12-31.
    const cell = new Date(2025, 11, 31, 16, 0);
    expect(call('starts-with', cell, '2025-12-31')).toBe(true);
    expect(call('starts-with', cell, '2025')).toBe(true);
    expect(call('starts-with', cell, '2026')).toBe(false);
  });
});

describe('equalsOp format-aware date axis honors LOCAL calendar day', () => {
  it('4. UTC+ boundary (Tokyo): local-midnight cell equals its local-day needle', () => {
    // Format-aware path: ISO needle is parsed against the column format and
    // the haystack is `dateToLocalIsoDay(cell)`. Tokyo local-midnight cell
    // must equal 2026-01-15, never the UTC-1 day 2026-01-14.
    const cell = new Date(2026, 0, 15, 0, 0);
    expect(callWithFormat('equals', cell, '2026-01-15', dateFmtOpts)).toBe(true);
    expect(callWithFormat('equals', cell, '2026-01-14', dateFmtOpts)).toBe(false);
  });

  it('5. cross-year near UTC midnight (LA): local Dec-31 cell equals 2025-12-31, not 2026-01-01', () => {
    const cell = new Date(2025, 11, 31, 16, 0);
    expect(callWithFormat('equals', cell, '2025-12-31', dateFmtOpts)).toBe(true);
    expect(callWithFormat('equals', cell, '2026-01-01', dateFmtOpts)).toBe(false);
  });

  it('6. not-equals inherits the local-day equals fix (LA cross-year)', () => {
    // not-equals is the strict negation of equals. The local Dec-31 cell IS
    // equal to 2025-12-31, so not-equals must return false.
    const cell = new Date(2025, 11, 31, 16, 0);
    expect(callWithFormat('not-equals', cell, '2025-12-31', dateFmtOpts)).toBe(false);
  });
});

describe('datetime axis honors LOCAL calendar day (day granularity)', () => {
  it('7. LA: datetime-format cell matches its local day via starts-with, not UTC+1', () => {
    // datetime columnFormat also resolves a date displayFormat, so the same
    // `dateToLocalIsoDay` haystack is used (day-granularity prefix match).
    const cell = new Date(2025, 11, 31, 16, 0);
    const dtFmt = { columnFormat: { type: 'datetime' }, defaultLocale: 'en-US' };
    expect(callWithFormat('starts-with', cell, '2025-12-31', dtFmt)).toBe(true);
    expect(callWithFormat('starts-with', cell, '2026-01-01', dtFmt)).toBe(false);
  });
});

describe('time axis remains timezone-independent (control)', () => {
  it('8. time-of-day path is unaffected by the date-axis edits', () => {
    // The date-axis edits are gated on `cellValue instanceof Date` (+ a
    // resolved date displayFormat). The genuine time-of-day path stores the
    // canonical ms-timestamp cell and matches a bare `'HH:mm'` needle through
    // the untouched `isBareTimeString` / `toTimeOfDayMs` branch of equalsOp.
    // `toTimeOfDayMs` reads LOCAL hours/minutes, so 09:15-local matches in
    // every zone. (A `Date` cell under a `time` format hits the date-axis
    // branch and is NOT the time path — the time path is the ms cell here.)
    const timeFmt = { columnFormat: { type: 'time' }, defaultLocale: 'en-US' };
    const cellMs = new Date(2026, 0, 15, 9, 15).getTime();
    expect(callWithFormat('equals', cellMs, '09:15', timeFmt)).toBe(true);
    expect(callWithFormat('equals', cellMs, '10:15', timeFmt)).toBe(false);
  });
});

describe('UTC-anchored seed data still matches (no regression)', () => {
  it('9. UTC-midnight seed matches when its LOCAL day equals the seed day (e.g. UTC+ zones)', () => {
    // SEED fixtures (`new Date('...Z')`) are the no-regression control. A
    // UTC-midnight seed's LOCAL day equals the seed day only in zones at or
    // east of UTC (offset >= 0). In UTC-negative zones the seed's local day
    // is the PREVIOUS day — which is correct post-fix behavior, not a
    // regression — so the positive-match assertion is scoped to offset >= 0
    // (the Tokyo run, and the native runner if at/east of UTC).
    const seed = new Date('2026-01-15T00:00:00Z');
    if (utcOffsetMinutes(seed) >= 0) {
      expect(call('starts-with', seed, '2026-01-15')).toBe(true);
      expect(callWithFormat('equals', seed, '2026-01-15', dateFmtOpts)).toBe(true);
    } else {
      // UTC-negative zone (e.g. LA run): the seed's local day is 2026-01-14.
      // Assert the fix reports the LOCAL day consistently (no silent drop to
      // a wrong-but-different day — it deterministically maps to the prior
      // local day, matching how the cell renders in that zone).
      const localDay = seed.getDate();
      expect(localDay).toBe(14);
      expect(call('starts-with', seed, '2026-01-14')).toBe(true);
    }
  });
});
