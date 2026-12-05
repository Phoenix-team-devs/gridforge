/**
 * Unit tests for the typed-value-to-ISO partial-date parser.
 *
 * Covers the parser contract and the component-to-ISO predicate evaluator.
 * Parser unit tests covering per-locale + edge case
 * matrix; ISO-shape bypass; separator-elision; zero-padding; invalid
 * component; garbage input; empty input; `applyTypedDatePredicate`.
 */
import { describe, it, expect } from 'vitest';
import {
  parseTypedDateNeedle,
  applyTypedDatePredicate,
  typedDisplayStringToLocalDate,
  type TypedDatePredicate,
} from '../typedDateParser';

/* ------------------------------------------------------------------ */
/* typedDisplayStringToLocalDate — complete-typed-date                 */
/* resolution. A COMPLETE, in-range, unambiguous typed display-format  */
/* string resolves to a LOCAL-midnight Date (so dateToWireString reads */
/* back the same local day in every host zone); everything else        */
/* (partial / garbage / out-of-range / calendar-rollover) returns      */
/* null so the wrapper falls back to the verbatim-raw path (           */
/* narrowing preserved).                                               */
/*                                                                    */
/* The display formats below are the canonical token strings           */
/* `resolveDisplayDateFormat` emits per locale (separators are quoted  */
/* literals, e.g. `MM'/'dd'/'yyyy`) — the exact strings the wrapper    */
/* passes as `resolved.displayFormat`.                                 */
/* ------------------------------------------------------------------ */

describe('typedDisplayStringToLocalDate — complete typed date → LOCAL Date', () => {
  // Helper: assert a Date is exactly the given LOCAL y/m/d (m is 1-based).
  function expectLocalDay(
    d: Date | null,
    year: number,
    month1: number,
    day: number,
  ): void {
    expect(d).not.toBeNull();
    expect(d!.getFullYear()).toBe(year);
    expect(d!.getMonth()).toBe(month1 - 1);
    expect(d!.getDate()).toBe(day);
    // LOCAL midnight — no time-of-day component leaks in.
    expect(d!.getHours()).toBe(0);
    expect(d!.getMinutes()).toBe(0);
    expect(d!.getSeconds()).toBe(0);
    expect(d!.getMilliseconds()).toBe(0);
  }

  it("en-US '3/15/2026' (M/d/yyyy form) → LOCAL 2026-03-15", () => {
    // The wrapper passes the resolved en-US display format (quoted-separator
    // token string). A complete typed slash date resolves to local March 15.
    expectLocalDay(
      typedDisplayStringToLocalDate('3/15/2026', "MM'/'dd'/'yyyy"),
      2026,
      3,
      15,
    );
  });

  it("de-DE '15.03.2026' (dd.MM.yyyy form) → LOCAL 2026-03-15 (same local day as the en-US case)", () => {
    expectLocalDay(
      typedDisplayStringToLocalDate('15.03.2026', "dd'.'MM'.'yyyy"),
      2026,
      3,
      15,
    );
  });

  it("complete dash-ISO '2026-03-15' resolves to LOCAL 2026-03-15 against ANY display format (not new Date(string) UTC)", () => {
    // The dash-ISO bypass accepts a complete YYYY-MM-DD regardless of the
    // column's locale format and builds a LOCAL Date — NOT new Date('...')
    // (which would be UTC midnight and drift under a UTC-negative zone).
    expectLocalDay(
      typedDisplayStringToLocalDate('2026-03-15', "MM'/'dd'/'yyyy"),
      2026,
      3,
      15,
    );
    expectLocalDay(
      typedDisplayStringToLocalDate('2026-03-15', "dd'.'MM'.'yyyy"),
      2026,
      3,
      15,
    );
    expectLocalDay(
      typedDisplayStringToLocalDate('2026-03-15', "yyyy'/'MM'/'dd"),
      2026,
      3,
      15,
    );
  });

  it('returns null for partial / incomplete inputs (defers to verbatim-raw narrowing)', () => {
    // Year-only, month-only-with-separator, month+day-no-year — none are a
    // complete date; the wrapper keeps committing the verbatim raw string.
    expect(typedDisplayStringToLocalDate('2026', "MM'/'dd'/'yyyy")).toBeNull();
    expect(typedDisplayStringToLocalDate('3/', "MM'/'dd'/'yyyy")).toBeNull();
    expect(typedDisplayStringToLocalDate('3/15', "MM'/'dd'/'yyyy")).toBeNull();
  });

  it("returns null for garbage input ('abc')", () => {
    expect(typedDisplayStringToLocalDate('abc', "MM'/'dd'/'yyyy")).toBeNull();
  });

  it("returns null for out-of-range components ('2026-13-99')", () => {
    expect(
      typedDisplayStringToLocalDate('2026-13-99', "MM'/'dd'/'yyyy"),
    ).toBeNull();
  });

  it('returns null for a calendar rollover (Feb 30 → would roll to March)', () => {
    // A genuine complete date must round-trip its components. Feb 30 rolls
    // over in the Date constructor (→ Mar 2), so the helper rejects it.
    expect(
      typedDisplayStringToLocalDate('2/30/2026', "MM'/'dd'/'yyyy"),
    ).toBeNull();
    // de-DE shape of the same impossible day.
    expect(
      typedDisplayStringToLocalDate('30.02.2026', "dd'.'MM'.'yyyy"),
    ).toBeNull();
  });

  it('returns null for an empty / whitespace-only string', () => {
    expect(typedDisplayStringToLocalDate('', "MM'/'dd'/'yyyy")).toBeNull();
    expect(typedDisplayStringToLocalDate('   ', "MM'/'dd'/'yyyy")).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/* parseTypedDateNeedle — US locale (MM/dd/yyyy)                      */
/* ------------------------------------------------------------------ */

describe('parseTypedDateNeedle — US locale (MM/dd/yyyy)', () => {
  it('typing "09" yields { month: "09" }', () => {
    expect(parseTypedDateNeedle('09', 'MM/dd/yyyy')).toEqual({ month: '09' });
  });

  it('typing "9" (no zero-pad) preserves the digit verbatim as a prefix-or-padded predicate', () => {
    // Behavior:
    // single-digit MM/DD is preserved verbatim and matched via PREFIX-OR-
    // PADDED semantics by the predicate evaluator (`'9'` matches `'09'`
    // exact OR any month-string starting with `'9'` — only `'09'`
    // qualifies, so behaviorally equivalent to the prior `09` exact
    // match in the September case). Updated from the prior zero-pad
    // normalization (`9` → `'09'`) so partial-digit input like `'0'` or
    // `'1'` also narrows monotonically (`'0'` → matches MM 01-09; `'1'`
    // → matches Jan 01 + Oct/Nov/Dec via the prefix branch).
    expect(parseTypedDateNeedle('9', 'MM/dd/yyyy')).toEqual({ month: '9' });
  });

  it('typing "09/19" yields { month: "09", day: "19" }', () => {
    // Partial typing narrows progressively. `09/19` at
    // the parser level captures both month + day components.
    expect(parseTypedDateNeedle('09/19', 'MM/dd/yyyy')).toEqual({
      month: '09',
      day: '19',
    });
  });

  it('typing "09/19/1994" yields { year: "1994", month: "09", day: "19" }', () => {
    // Full typed date in displayed format produces all
    // three components. The downstream `equalsOp` consumes this as a
    // complete-date predicate.
    expect(parseTypedDateNeedle('09/19/1994', 'MM/dd/yyyy')).toEqual({
      year: '1994',
      month: '09',
      day: '19',
    });
  });

  it('typing "9/19/1994" (no zero-pad on month) yields the full predicate', () => {
    // Behavior:
    // single-digit month is preserved verbatim. Behaviorally equivalent to
    // the zero-padded form for September matching (predicate evaluator's
    // PREFIX-OR-PADDED branch resolves `'9'` against cell `'09'` as a
    // padded-exact match).
    expect(parseTypedDateNeedle('9/19/1994', 'MM/dd/yyyy')).toEqual({
      year: '1994',
      month: '9',
      day: '19',
    });
  });
});

/* ------------------------------------------------------------------ */
/* parseTypedDateNeedle — DE locale (dd.MM.yyyy)                      */
/* ------------------------------------------------------------------ */

describe('parseTypedDateNeedle — DE locale (dd.MM.yyyy)', () => {
  it('typing "19" yields { day: "19" }', () => {
    expect(parseTypedDateNeedle('19', 'dd.MM.yyyy')).toEqual({ day: '19' });
  });

  it('typing "19.09" yields { day: "19", month: "09" }', () => {
    // DE locale: `19.09` narrows to 19 September.
    expect(parseTypedDateNeedle('19.09', 'dd.MM.yyyy')).toEqual({
      day: '19',
      month: '09',
    });
  });

  it('typing "19.09.1994" yields full { year, month, day } predicate', () => {
    // DE locale full typed: `19.09.1994` narrows exactly.
    expect(parseTypedDateNeedle('19.09.1994', 'dd.MM.yyyy')).toEqual({
      year: '1994',
      month: '09',
      day: '19',
    });
  });

  it('typing "19." (trailing separator) yields { day: "19" }', () => {
    // Trailing separator advances past the
    // current component without populating the next; the predicate stays
    // as day-only.
    expect(parseTypedDateNeedle('19.', 'dd.MM.yyyy')).toEqual({ day: '19' });
  });
});

/* ------------------------------------------------------------------ */
/* parseTypedDateNeedle — ISO locale (yyyy-MM-dd)                     */
/* ------------------------------------------------------------------ */

describe('parseTypedDateNeedle — ISO locale (yyyy-MM-dd)', () => {
  it('typing "1994" matches the ISO-shape bypass regardless of column locale', () => {
    // ISO-shape detection bypasses the locale
    // parser. The result has `isoShapeBypass: true` and `iso: "1994"`.
    const result = parseTypedDateNeedle('1994', 'yyyy-MM-dd');
    expect(result).toEqual({ isoShapeBypass: true, iso: '1994' });
  });

  it('typing "1994-09" yields ISO-shape bypass with full prefix', () => {
    const result = parseTypedDateNeedle('1994-09', 'yyyy-MM-dd');
    expect(result).toEqual({ isoShapeBypass: true, iso: '1994-09' });
  });

  it('typing "1994-09-19" yields ISO-shape bypass with full date', () => {
    const result = parseTypedDateNeedle('1994-09-19', 'yyyy-MM-dd');
    expect(result).toEqual({ isoShapeBypass: true, iso: '1994-09-19' });
  });
});

/* ------------------------------------------------------------------ */
/* ISO-shape bypass — works across any locale (ISO contract preserved)*/
/* ------------------------------------------------------------------ */

describe('parseTypedDateNeedle — ISO-shape bypass across locales', () => {
  it('typing "1994" against US locale (MM/dd/yyyy) bypasses to ISO', () => {
    // Preserves the ISO contract:
    // ISO-shape input matches against any locale's grid.
    expect(parseTypedDateNeedle('1994', 'MM/dd/yyyy')).toEqual({
      isoShapeBypass: true,
      iso: '1994',
    });
  });

  it('typing "1994-09" against DE locale (dd.MM.yyyy) bypasses to ISO', () => {
    expect(parseTypedDateNeedle('1994-09', 'dd.MM.yyyy')).toEqual({
      isoShapeBypass: true,
      iso: '1994-09',
    });
  });

  it('typing "1994-09-19" against any locale bypasses to ISO', () => {
    expect(parseTypedDateNeedle('1994-09-19', 'MM/dd/yyyy')).toEqual({
      isoShapeBypass: true,
      iso: '1994-09-19',
    });
    expect(parseTypedDateNeedle('1994-09-19', 'dd.MM.yyyy')).toEqual({
      isoShapeBypass: true,
      iso: '1994-09-19',
    });
  });

  it('non-ISO-shape but ISO-looking inputs (e.g., "94-09") are NOT bypassed', () => {
    // The ISO regex `/^\d{4}(-\d{2}(-\d{2})?)?$/` requires exactly 4-digit
    // year. `94-09` has 2-digit year → falls through to locale parser.
    const result = parseTypedDateNeedle('94-09', 'MM/dd/yyyy');
    expect(result?.isoShapeBypass).not.toBe(true);
  });
});

/* ------------------------------------------------------------------ */
/* Separator-elision (lenient policy)                                 */
/* ------------------------------------------------------------------ */

describe('parseTypedDateNeedle — separator-elision (lenient policy)', () => {
  it('typing "0919" against MM/dd/yyyy yields { month: "09", day: "19" }', () => {
    // Separator-elision is supported
    // (forgiving). `0919` against `MM/DD/YYYY` is consumed as
    // `MM=09, DD=19`. The user can type without separators in fast input.
    expect(parseTypedDateNeedle('0919', 'MM/dd/yyyy')).toEqual({
      month: '09',
      day: '19',
    });
  });

  it('typing "091994" against MM/dd/yyyy yields { month: "09", day: "19", year: "94" } (partial year)', () => {
    // `091994` against MM/dd/yyyy consumes 6
    // digits total as MM=09 (2) + DD=19 (2) + YYYY-prefix=94 (the last 2
    // of the expected 4). Year is a 2-char prefix; the predicate evaluator
    // treats the year token as `iso.slice(0, year.length) === year`,
    // so `'94'` matches `'94xx'`-era ISO cells. (The test name's
    // `year: "94"` is the authoritative expectation; the original test
    // body's `year: "1994"` was internally inconsistent — only 6 input
    // chars exist; can't materialize a 4-char year.)
    expect(parseTypedDateNeedle('091994', 'MM/dd/yyyy')).toEqual({
      month: '09',
      day: '19',
      year: '94',
    });
  });
});

/* ------------------------------------------------------------------ */
/* Invalid component values                                            */
/* ------------------------------------------------------------------ */

describe('parseTypedDateNeedle — invalid component values', () => {
  it('typing "99" (invalid month) against MM/dd/yyyy returns null', () => {
    // Invalid component value → "no rows match".
    // `99` as month is invalid (month > 12).
    expect(parseTypedDateNeedle('99', 'MM/dd/yyyy')).toBeNull();
  });

  it('typing "13/01/2026" (invalid month) against MM/dd/yyyy returns null', () => {
    // 13 is not a valid month — parser rejects the input entirely.
    expect(parseTypedDateNeedle('13/01/2026', 'MM/dd/yyyy')).toBeNull();
  });

  it('typing "32" (invalid day) against dd.MM.yyyy returns null', () => {
    // `32` as day is invalid (day > 31).
    expect(parseTypedDateNeedle('32', 'dd.MM.yyyy')).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/* Garbage input                                                       */
/* ------------------------------------------------------------------ */

describe('parseTypedDateNeedle — garbage input', () => {
  it('typing "abc" (no digits) returns null', () => {
    // No digits at all → "no rows match".
    expect(parseTypedDateNeedle('abc', 'MM/dd/yyyy')).toBeNull();
  });

  it('typing "xyz123" mixed alpha+digits — alpha is non-digit, treated as separator advance', () => {
    // The walker treats non-digit as "advance past current token". So
    // `xyz123` advances past 3 tokens (MM, DD, YYYY) before consuming
    // any digits — yields the result of consuming `123` AFTER all tokens
    // are exhausted (no digits captured → null).
    const result = parseTypedDateNeedle('xyz123', 'MM/dd/yyyy');
    expect(result).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/* Empty input                                                         */
/* ------------------------------------------------------------------ */

describe('parseTypedDateNeedle — empty input', () => {
  it('typing "" returns empty predicate (no components set)', () => {
    // Empty needle yields a "match-all" predicate
    // (no components set). Caller treats this as the existing
    // `startsWithOp` empty-needle invariant.
    expect(parseTypedDateNeedle('', 'MM/dd/yyyy')).toEqual({});
  });

  it('typing "  " (whitespace) trims to empty → empty predicate', () => {
    // Whitespace is not a recognizable component; trims via `input.trim()`
    // in the walker. Returns empty (match-all).
    expect(parseTypedDateNeedle('  ', 'MM/dd/yyyy')).toEqual({});
  });
});

/* ------------------------------------------------------------------ */
/* applyTypedDatePredicate — predicate shapes              */
/* ------------------------------------------------------------------ */

describe('applyTypedDatePredicate — year-only predicate', () => {
  const iso = '1994-09-19';

  it('{ year: "1994" } matches the 1994-09-19 cell', () => {
    expect(applyTypedDatePredicate(iso, { year: '1994' })).toBe(true);
  });

  it('{ year: "1995" } does NOT match the 1994-09-19 cell', () => {
    expect(applyTypedDatePredicate(iso, { year: '1995' })).toBe(false);
  });

  it('{ year: "19" } (partial year prefix) matches all 19xx years', () => {
    // Year prefix `'19'` matches any year starting with `19`.
    expect(applyTypedDatePredicate('1994-09-19', { year: '19' })).toBe(true);
    expect(applyTypedDatePredicate('1985-01-01', { year: '19' })).toBe(true);
    expect(applyTypedDatePredicate('2003-09-19', { year: '19' })).toBe(false);
    expect(applyTypedDatePredicate('2003-09-19', { year: '20' })).toBe(true);
  });
});

describe('applyTypedDatePredicate — month-only predicate', () => {
  it('{ month: "09" } matches September across any year', () => {
    // Month-only predicate uses `iso.slice(5, 7)`.
    expect(applyTypedDatePredicate('1994-09-19', { month: '09' })).toBe(true);
    expect(applyTypedDatePredicate('2026-09-01', { month: '09' })).toBe(true);
    expect(applyTypedDatePredicate('1985-09-30', { month: '09' })).toBe(true);
  });

  it('{ month: "09" } does NOT match non-September dates', () => {
    expect(applyTypedDatePredicate('1994-08-19', { month: '09' })).toBe(false);
    expect(applyTypedDatePredicate('1994-10-19', { month: '09' })).toBe(false);
  });
});

describe('applyTypedDatePredicate — day-only predicate', () => {
  it('{ day: "19" } matches the 19th of any month/year', () => {
    // Day-only predicate uses `iso.slice(8, 10)`.
    expect(applyTypedDatePredicate('1994-09-19', { day: '19' })).toBe(true);
    expect(applyTypedDatePredicate('2026-01-19', { day: '19' })).toBe(true);
  });

  it('{ day: "19" } does NOT match other days', () => {
    expect(applyTypedDatePredicate('1994-09-18', { day: '19' })).toBe(false);
    expect(applyTypedDatePredicate('1994-09-20', { day: '19' })).toBe(false);
  });
});

describe('applyTypedDatePredicate — combined predicates', () => {
  it('{ year: "1994", month: "09" } matches September 1994 (any day)', () => {
    expect(applyTypedDatePredicate('1994-09-19', { year: '1994', month: '09' })).toBe(true);
    expect(applyTypedDatePredicate('1994-09-01', { year: '1994', month: '09' })).toBe(true);
  });

  it('{ year: "1994", month: "08" } does NOT match September 1994', () => {
    expect(applyTypedDatePredicate('1994-09-19', { year: '1994', month: '08' })).toBe(false);
  });

  it('{ year: "1994", month: "09", day: "19" } matches exactly the 1994-09-19 cell', () => {
    expect(applyTypedDatePredicate('1994-09-19', {
      year: '1994', month: '09', day: '19',
    })).toBe(true);
  });

  it('{ year: "1994", month: "09", day: "20" } does NOT match 1994-09-19', () => {
    expect(applyTypedDatePredicate('1994-09-19', {
      year: '1994', month: '09', day: '20',
    })).toBe(false);
  });

  it('{ month: "09", day: "19" } matches the 19th-of-September across years', () => {
    expect(applyTypedDatePredicate('1994-09-19', { month: '09', day: '19' })).toBe(true);
    expect(applyTypedDatePredicate('2026-09-19', { month: '09', day: '19' })).toBe(true);
    expect(applyTypedDatePredicate('1994-09-20', { month: '09', day: '19' })).toBe(false);
    expect(applyTypedDatePredicate('1994-08-19', { month: '09', day: '19' })).toBe(false);
  });
});

describe('applyTypedDatePredicate — ISO-shape bypass', () => {
  it('{ isoShapeBypass: true, iso: "1994" } matches via iso.startsWith', () => {
    // ISO bypass path uses direct `iso.startsWith` semantics.
    expect(applyTypedDatePredicate('1994-09-19', {
      isoShapeBypass: true, iso: '1994',
    })).toBe(true);
    expect(applyTypedDatePredicate('1995-09-19', {
      isoShapeBypass: true, iso: '1994',
    })).toBe(false);
  });

  it('{ isoShapeBypass: true, iso: "1994-09" } matches Sept 1994 prefix', () => {
    expect(applyTypedDatePredicate('1994-09-19', {
      isoShapeBypass: true, iso: '1994-09',
    })).toBe(true);
    expect(applyTypedDatePredicate('1994-10-01', {
      isoShapeBypass: true, iso: '1994-09',
    })).toBe(false);
  });

  it('{ isoShapeBypass: true, iso: "1994-09-19" } matches exact ISO', () => {
    expect(applyTypedDatePredicate('1994-09-19', {
      isoShapeBypass: true, iso: '1994-09-19',
    })).toBe(true);
    expect(applyTypedDatePredicate('1994-09-20', {
      isoShapeBypass: true, iso: '1994-09-19',
    })).toBe(false);
  });
});

describe('applyTypedDatePredicate — empty predicate (match-all)', () => {
  it('{} matches every ISO date', () => {
    // Empty predicate is the "no narrowing" sentinel.
    expect(applyTypedDatePredicate('1994-09-19', {})).toBe(true);
    expect(applyTypedDatePredicate('2026-01-01', {})).toBe(true);
    expect(applyTypedDatePredicate('1900-12-31', {})).toBe(true);
  });
});

describe('TypedDatePredicate type — exported public surface', () => {
  it('predicate fields are all optional (compile-time check via empty literal)', () => {
    // Validates the `TypedDatePredicate` interface is exported with the
    // documented optional-fields shape. The cast is a compile-time
    // assertion — runtime is no-op.
    const p: TypedDatePredicate = {};
    expect(p).toEqual({});
  });
});
