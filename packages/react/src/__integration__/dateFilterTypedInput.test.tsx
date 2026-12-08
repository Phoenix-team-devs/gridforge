/**
 * End-to-end integration tests for the date-filter typed-input rewiring.
 *
 * Integration tests (g)(h)(i)(j) — exercises the input-pipeline
 * (`HeaderFilterCell` → `HeaderFilterDatePicker` → `DatePickerPrimitive` →
 * `react-datepicker`) PLUS the operator-side filter evaluation
 * (`startsWithOp`, `equalsOp`) wired together. The wrapper dispatches a
 * raw user-typed string via `onValueChange`; the engine evaluates that
 * value against the row set; we assert the resulting row set matches the
 * expected behavior (monotonic narrowing, blur-mode cadence,
 * garbage-input empty-grid semantics).
 *
 * Coverage map:
 *   (g) Typed ISO `'2026-01-15'` under default operator `'equals'` → matches
 *       the exact-date row.
 *   (h) Typed ISO prefix `'2026'` → `'2026-01'` → `'2026-01-15'` under
 *       a hand-set `'starts-with'` operator (evaluator only; date columns do
 *       not offer it) (live mode) →
 *       monotonic narrowing.
 *   (i) Under `commitMode: 'blur'` typing does NOT dispatch mid-typing;
 *       blur or Enter commits.
 *   (j) Garbage typed input (`'abc'`, `'2026-13-99'`) produces a zero-row
 *       result set (no error UI; the empty grid is the user's feedback).
 *
 * Pattern derived from
 * `packages/react/src/__integration__/defaultOperatorPerAxis.test.tsx`
 * (engine-level integration) plus
 * `packages/react/src/features/headerFilter/__tests__/HeaderFilterCell.commitMode.test.tsx`
 * (HeaderFilterCell mount + fake-timer cadence).
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup, fireEvent, act } from '@testing-library/react';
import type { GridColumn } from '@gridforge/react-core';
import {
  evaluateFilterExpression,
  type FilterExpression,
} from '@gridforge/core/filtering';
// Side-effect — register built-ins (incl. date-axis dispatch on `startsWithOp`).
import '@gridforge/core/filtering';
import { HeaderFilterCell } from '../features/headerFilter/HeaderFilterCell';

interface DateRow {
  birthDate: Date;
}

function col(
  filter?: { defaultOperator?: string; commitMode?: 'live' | 'blur' },
): GridColumn<DateRow> {
  const base: Record<string, unknown> = {
    id: 'birthDate',
    accessorKey: 'birthDate',
    header: 'Birth Date',
    headerFilter: true,
    meta: { format: { type: 'date' } },
  };
  if (filter) base.filter = filter;
  return base as unknown as GridColumn<DateRow>;
}

function leaf(operator: string, value: unknown): FilterExpression {
  return {
    type: 'and',
    children: [
      {
        type: 'filter',
        columnId: 'birthDate',
        operator: operator as never,
        value: value as never,
      } as FilterExpression,
    ],
  };
}

// Production-shape per-column context map (threaded from `useGridTable` per
// the date-filter typed-input wiring), keyed by `columnId`. Supplying it routes the date-axis
// operators through their format-aware LOCAL-day path (`dateToLocalIsoDay`) —
// the same contract production uses — so the assertions are TZ-stable. Without
// it, `equalsOp` falls through to an absolute-instant (`.getTime()`) compare
// against `Date.parse('YYYY-MM-DD')` (UTC midnight), which a local-midnight
// seed cannot match outside UTC. Mirrors the reference suite
// `editThenFilterDate.test.tsx`.
const dateColumnContext = new Map<
  string,
  { columnFormat?: unknown; defaultLocale?: string }
>([['birthDate', { columnFormat: { type: 'date' }, defaultLocale: 'en-US' }]]);

function applyFilter(
  rows: readonly DateRow[],
  tree: FilterExpression,
): readonly DateRow[] {
  return rows.filter((row) =>
    evaluateFilterExpression(
      tree,
      row,
      (id) => (row as unknown as Record<string, unknown>)[id],
      { columnContext: dateColumnContext as never },
    ),
  );
}

// Canonical row set used across the four integration tests. Spans years
// 2025-2027 so monotonic-narrowing has multiple rungs.
//
// TZ-STABILITY: fixtures use the LOCAL constructor
// `new Date(y, m, d)` (local midnight → stable LOCAL calendar day) rather than
// `new Date('...T00:00:00Z')` (UTC midnight). The date operators match
// the cell's LOCAL calendar day via `dateToLocalIsoDay` (local components), so a
// UTC-midnight seed's local day drifts to the previous day under a UTC-negative
// host zone and breaks the match. Local-constructor seeds keep the seed cell's
// LOCAL day equal to the day the test filters for in EVERY injected zone.
const ROWS: DateRow[] = [
  { birthDate: new Date(2025, 11, 31) },
  { birthDate: new Date(2026, 0, 15) },
  { birthDate: new Date(2026, 0, 16) },
  { birthDate: new Date(2026, 1, 1) },
  { birthDate: new Date(2027, 0, 15) },
];

afterEach(() => {
  cleanup();
});

/* ------------------------------------------------------------------ */
/* (g) Typed ISO + default 'equals' → matches the exact-date row       */
/* ------------------------------------------------------------------ */

describe("date-filter typed input + default operator 'equals'", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  it("typed ISO '2026-01-15' under default 'equals' filters to rows with that exact birthDate", () => {
    // Case (g). Mount `HeaderFilterCell` with `operator: 'equals'` —
    // type a complete ISO date — the wrapper dispatches the raw string to
    // `onValueChange` after the 250 ms debounce. Apply the resulting
    // filter expression against `ROWS`; assert exactly one row matches.
    const onValueChange = vi.fn();
    const { container } = render(
      <HeaderFilterCell
        operator="equals"
        value=""
        onValueChange={onValueChange}
        column={col()}
        formattingDefaultLocale="en-US"
      />,
    );
    const input = container.querySelector(
      'input.gf-datepicker-input',
    ) as HTMLInputElement;
    expect(input).toBeTruthy();

    fireEvent.change(input, { target: { value: '2026-01-15' } });
    // Live mode default debounce — advance the 250 ms window.
    vi.advanceTimersByTime(250);

    // Wrapper dispatched the raw ISO string verbatim.
    expect(onValueChange).toHaveBeenCalled();
    const committedValue =
      onValueChange.mock.calls[onValueChange.mock.calls.length - 1][0];
    expect(committedValue).toBe('2026-01-15');

    // Engine: `equals '2026-01-15'` evaluated against ROWS narrows to one
    // row (the 2026-01-15 entry). The `equalsOp` date branch coerces the
    // ISO string and matches the corresponding `Date` cell.
    const filtered = applyFilter(ROWS, leaf('equals', committedValue));
    expect(filtered.length).toBe(1);
    // TZ-stable: assert the matched cell's LOCAL calendar day —
    // the same contract the operator matches against — not its UTC day.
    const matched = filtered[0].birthDate;
    expect(matched.getFullYear()).toBe(2026);
    expect(matched.getMonth()).toBe(0);
    expect(matched.getDate()).toBe(15);
  });
});

/* ------------------------------------------------------------------ */
/* (h) Monotonic narrowing under per-column 'starts-with' opt-in       */
/* ------------------------------------------------------------------ */

describe("date-filter typed input + 'starts-with' monotonic narrowing", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  it("typed '2026' → '2026-01' → '2026-01-15' under 'starts-with' narrows monotonically", () => {
    // Case (h). Evaluator coverage only: date columns do not offer
    // 'starts-with'. Live debounce + typed-input wiring. Each
    // typed prefix dispatches after 250 ms; we apply each committed value
    // against ROWS and assert strict subset chain.
    const onValueChange = vi.fn();
    const { container, rerender } = render(
      <HeaderFilterCell
        operator="starts-with"
        value=""
        onValueChange={onValueChange}
        column={col({ defaultOperator: 'starts-with' })}
        formattingDefaultLocale="en-US"
      />,
    );
    const input = container.querySelector(
      'input.gf-datepicker-input',
    ) as HTMLInputElement;

    // Stage 1: type '2026' → after 250 ms, '2026' is committed.
    fireEvent.change(input, { target: { value: '2026' } });
    vi.advanceTimersByTime(250);
    let last =
      onValueChange.mock.calls[onValueChange.mock.calls.length - 1][0];
    expect(last).toBe('2026');
    const stage1 = applyFilter(ROWS, leaf('starts-with', last));
    // Three rows in 2026. TZ-stable: assert the cell's LOCAL
    // calendar year (the contract the operator matches), not its UTC year.
    expect(stage1.length).toBe(3);
    expect(
      stage1.every((r) => r.birthDate.getFullYear() === 2026),
    ).toBe(true);

    // Rerender with the new value (simulates the parent flushing the
    // committed value back as the `value` prop). This also resets the
    // wrapper's last-dispatched ref so subsequent narrower prefixes still
    // commit.
    rerender(
      <HeaderFilterCell
        operator="starts-with"
        value="2026"
        onValueChange={onValueChange}
        column={col({ defaultOperator: 'starts-with' })}
        formattingDefaultLocale="en-US"
      />,
    );

    // Stage 2: type '2026-01' → after 250 ms, committed.
    fireEvent.change(input, { target: { value: '2026-01' } });
    vi.advanceTimersByTime(250);
    last = onValueChange.mock.calls[onValueChange.mock.calls.length - 1][0];
    expect(last).toBe('2026-01');
    const stage2 = applyFilter(ROWS, leaf('starts-with', last));
    expect(stage2.length).toBe(2);
    expect(
      stage2.every(
        (r) =>
          r.birthDate.getFullYear() === 2026 &&
          r.birthDate.getMonth() === 0,
      ),
    ).toBe(true);

    rerender(
      <HeaderFilterCell
        operator="starts-with"
        value="2026-01"
        onValueChange={onValueChange}
        column={col({ defaultOperator: 'starts-with' })}
        formattingDefaultLocale="en-US"
      />,
    );

    // Stage 3: type '2026-01-15' → after 250 ms, committed.
    fireEvent.change(input, { target: { value: '2026-01-15' } });
    vi.advanceTimersByTime(250);
    last = onValueChange.mock.calls[onValueChange.mock.calls.length - 1][0];
    expect(last).toBe('2026-01-15');
    const stage3 = applyFilter(ROWS, leaf('starts-with', last));
    expect(stage3.length).toBe(1);
    // TZ-stable: assert the matched cell's LOCAL calendar day.
    expect(stage3[0].birthDate.getFullYear()).toBe(2026);
    expect(stage3[0].birthDate.getMonth()).toBe(0);
    expect(stage3[0].birthDate.getDate()).toBe(15);

    // Monotonicity invariant — each stage's row set is a subset of the
    // prior.
    const subsetOf = (a: readonly DateRow[], b: readonly DateRow[]) =>
      a.every((row) => b.includes(row));
    expect(subsetOf(stage2, stage1)).toBe(true);
    expect(subsetOf(stage3, stage2)).toBe(true);
  });
});

/* ------------------------------------------------------------------ */
/* (i) commitMode: 'blur' — no mid-typing dispatch; blur or Enter      */
/*     commits                                                         */
/* ------------------------------------------------------------------ */

describe("date-filter typed input + commitMode: 'blur'", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  it("typing under commitMode: 'blur' does NOT dispatch mid-typing; blur commits the buffered value", () => {
    // Case (i). Under `commitMode: 'blur'` the wrapper buffers typed
    // input locally — no `onValueChange` fires for partial-typing
    // keystrokes until the input blurs or Enter is pressed. The committed
    // value is the final typed buffer.
    //
    // Note: a COMPLETE parseable ISO date (`'2026-01-15'` against the
    // en-US `yyyy-MM-dd` parser) would cause `react-datepicker`'s
    // internal parser to fire `onChange` immediately via the calendar-
    // pick path (calendar-pick commits are
    // unaffected by `commitMode`). To exercise the typed-input cadence
    // specifically, this test types a PARTIAL ISO prefix (`'2026-01'`)
    // — the library's parser does not produce a complete Date, so the
    // only commit path under test is the wrapper's blur-mode flush.
    const onValueChange = vi.fn();
    const { container } = render(
      <HeaderFilterCell
        operator="starts-with"
        value=""
        onValueChange={onValueChange}
        column={col({ defaultOperator: 'starts-with' })}
        formattingDefaultLocale="en-US"
        commitMode="blur"
      />,
    );
    const input = container.querySelector(
      'input.gf-datepicker-input',
    ) as HTMLInputElement;

    fireEvent.change(input, { target: { value: '2026-01' } });
    // Advance well past any plausible debounce window.
    vi.advanceTimersByTime(1000);
    expect(onValueChange).not.toHaveBeenCalled();

    // Blur flushes the buffered value once.
    fireEvent.blur(input);
    expect(onValueChange).toHaveBeenCalledTimes(1);
    const committed =
      onValueChange.mock.calls[onValueChange.mock.calls.length - 1][0];
    expect(committed).toBe('2026-01');

    // Engine consequence: 'starts-with 2026-01' narrows to January 2026.
    // TZ-stable: assert the cell's LOCAL calendar day components.
    const filtered = applyFilter(ROWS, leaf('starts-with', committed));
    expect(filtered.length).toBe(2);
    expect(
      filtered.every(
        (r) =>
          r.birthDate.getFullYear() === 2026 &&
          r.birthDate.getMonth() === 0,
      ),
    ).toBe(true);
  });
});

/* ------------------------------------------------------------------ */
/* (j) Garbage typed input → empty grid                                */
/* ------------------------------------------------------------------ */

describe("date-filter typed input + garbage input handling", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  it("typed 'abc' (non-ISO) under default 'equals' filters to zero rows", () => {
    // Case (j), part 1: typed garbage that is not a valid ISO date
    // reaches the operator verbatim. The `equalsOp` date branch fails
    // coercion and produces a zero-row result set. No error UI; the
    // empty grid IS the feedback.
    const onValueChange = vi.fn();
    const { container } = render(
      <HeaderFilterCell
        operator="equals"
        value=""
        onValueChange={onValueChange}
        column={col()}
        formattingDefaultLocale="en-US"
      />,
    );
    const input = container.querySelector(
      'input.gf-datepicker-input',
    ) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'abc' } });
    vi.advanceTimersByTime(250);
    expect(onValueChange).toHaveBeenCalled();
    const committed =
      onValueChange.mock.calls[onValueChange.mock.calls.length - 1][0];
    expect(committed).toBe('abc');
    const filtered = applyFilter(ROWS, leaf('equals', committed));
    expect(filtered.length).toBe(0);
  });

  it("typed '2026-13-99' (impossible ISO) under default 'equals' filters to zero rows", () => {
    // Case (j), part 2: a syntactically ISO-shape but semantically
    // impossible date (month 13, day 99) fails coercion and produces
    // zero rows. Same empty-result behavior as case 1 — the user's
    // feedback is the empty grid.
    const onValueChange = vi.fn();
    const { container } = render(
      <HeaderFilterCell
        operator="equals"
        value=""
        onValueChange={onValueChange}
        column={col()}
        formattingDefaultLocale="en-US"
      />,
    );
    const input = container.querySelector(
      'input.gf-datepicker-input',
    ) as HTMLInputElement;
    fireEvent.change(input, { target: { value: '2026-13-99' } });
    vi.advanceTimersByTime(250);
    expect(onValueChange).toHaveBeenCalled();
    const committed =
      onValueChange.mock.calls[onValueChange.mock.calls.length - 1][0];
    expect(committed).toBe('2026-13-99');
    const filtered = applyFilter(ROWS, leaf('equals', committed));
    expect(filtered.length).toBe(0);
  });
});

/* ================================================================== */
/* Typed-input commit is TZ-stable                                    */
/*                                                                    */
/* The widget's typed-input commit MUST resolve to the typed LOCAL     */
/* calendar day in every host zone — never a UTC-anchored day that     */
/* drifts under a UTC-negative zone (LA).                              */
/*                                                                    */
/* IMPORTANT — what the widget commits:                               */
/* The verbatim raw-string path is the committer for partial typed    */
/* input. For a COMPLETE typed date the canonical wire path wins:     */
/* commitRaw passes a complete, in-range, unambiguous typed value      */
/* through typedDisplayStringToLocalDate → dateToWireString, so the    */
/* committed string is the canonical 'YYYY-MM-DD' WIRE string carrying */
/* the LOCAL day (it round-trips to the input display)                 */
/* and still has no UTC drift because the helper builds a LOCAL      */
/* Date). Verbatim raw is retained ONLY for partial / incomplete /     */
/* garbage typed input (narrowing). So for COMPLETE dates:   */
/*   - typed dash-ISO  '2026-01-15'  → commits '2026-01-15' (wire;     */
/*       same string, now via the LOCAL-Date round-trip).             */
/*   - typed en-US slash '1/15/2026' → commits '2026-01-15' (wire).   */
/*   - typed de-DE dot '15.01.2026'  → commits '2026-01-15' (wire).   */
/* The library's UTC-anchored dateToWireString re-serialize NEVER     */
/* fires for typed input (the verbatim-path guard early-returns before */
/* it), so there is no UTC drift. TZ-stability is asserted on BOTH the */
/* committed wire string AND the OBSERVABLE engine outcome (filters to */
/* the LOCAL Jan-15 row in every zone via the coercion).              */
/* ================================================================== */

// Locale-parameterizable column for the realistic-format tests. Threads the
// locale into BOTH the widget's format context (drives react-datepicker's
// display + parse format) AND the engine's per-column context (drives the
// format-aware LOCAL-day coercion).
function localeCol(locale: string): GridColumn<DateRow> {
  return {
    id: 'birthDate',
    accessorKey: 'birthDate',
    header: 'Birth Date',
    headerFilter: true,
    meta: { format: { type: 'date', locale } },
  } as unknown as GridColumn<DateRow>;
}

function localeContext(locale: string) {
  return new Map<string, { columnFormat?: unknown; defaultLocale?: string }>([
    ['birthDate', { columnFormat: { type: 'date', locale }, defaultLocale: locale }],
  ]);
}

function applyFilterLocale(
  rows: readonly DateRow[],
  tree: FilterExpression,
  locale: string,
): readonly DateRow[] {
  const ctx = localeContext(locale);
  return rows.filter((row) =>
    evaluateFilterExpression(
      tree,
      row,
      (id: string) => (row as unknown as Record<string, unknown>)[id],
      { columnContext: ctx as never },
    ),
  );
}

/* ------------------------------------------------------------------ */
/* #1 — typed en-US slash format '1/15/2026' is TZ-stable             */
/* ------------------------------------------------------------------ */

describe('typed en-US slash format commits TZ-stable Jan-15 day', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  it("typed DISPLAYED en-US '1/15/2026' under default 'equals' filters to the LOCAL 2026-01-15 row in every host zone", () => {
    const onValueChange = vi.fn();
    const { container } = render(
      <HeaderFilterCell
        operator="equals"
        value=""
        onValueChange={onValueChange}
        column={localeCol('en-US')}
        formattingDefaultLocale="en-US"
      />,
    );
    const input = container.querySelector(
      'input.gf-datepicker-input',
    ) as HTMLInputElement;
    expect(input).toBeTruthy();

    // Type the displayed en-US slash form (what a real user enters).
    fireEvent.change(input, { target: { value: '1/15/2026' } });
    vi.advanceTimersByTime(250);

    expect(onValueChange).toHaveBeenCalled();
    const committed =
      onValueChange.mock.calls[onValueChange.mock.calls.length - 1][0];
    // A COMPLETE typed date commits the canonical 'YYYY-MM-DD'
    // wire string (carrying the LOCAL day) — NOT the verbatim display-format
    // raw '1/15/2026', which does not round-trip to the input
    // display. The wire string round-trips AND, because it is built from a
    // LOCAL Date, has no UTC drift (it does NOT become '...-14' under LA).
    expect(committed).toBe('2026-01-15');

    // TZ-stable engine outcome: the committed string filters to exactly the
    // LOCAL 2026-01-15 row in EVERY zone (native + Tokyo + LA).
    const filtered = applyFilterLocale(ROWS, leaf('equals', committed), 'en-US');
    expect(filtered.length).toBe(1);
    const matched = filtered[0].birthDate;
    expect(matched.getFullYear()).toBe(2026);
    expect(matched.getMonth()).toBe(0);
    expect(matched.getDate()).toBe(15);
  });
});

/* ------------------------------------------------------------------ */
/* #2 — typed de-DE dot format '15.01.2026' is TZ-stable              */
/* ------------------------------------------------------------------ */

describe('typed de-DE dot format commits TZ-stable Jan-15 day', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  it("typed DISPLAYED de-DE '15.01.2026' under default 'equals' filters to the LOCAL 2026-01-15 row in every host zone", () => {
    const onValueChange = vi.fn();
    const { container } = render(
      <HeaderFilterCell
        operator="equals"
        value=""
        onValueChange={onValueChange}
        column={localeCol('de-DE')}
        formattingDefaultLocale="de-DE"
      />,
    );
    const input = container.querySelector(
      'input.gf-datepicker-input',
    ) as HTMLInputElement;
    expect(input).toBeTruthy();

    // Type the displayed de-DE dot form (d.M.yyyy).
    fireEvent.change(input, { target: { value: '15.01.2026' } });
    vi.advanceTimersByTime(250);

    expect(onValueChange).toHaveBeenCalled();
    const committed =
      onValueChange.mock.calls[onValueChange.mock.calls.length - 1][0];
    // A COMPLETE typed de-DE date commits the canonical
    // 'YYYY-MM-DD' wire string (LOCAL day) — NOT the verbatim '15.01.2026'.
    // The wire string round-trips to the input display and has no UTC drift.
    expect(committed).toBe('2026-01-15');

    // TZ-stable engine outcome: filters to the LOCAL 2026-01-15 row in every
    // zone via the format-aware (de-DE) coercion.
    const filtered = applyFilterLocale(ROWS, leaf('equals', committed), 'de-DE');
    expect(filtered.length).toBe(1);
    const matched = filtered[0].birthDate;
    expect(matched.getFullYear()).toBe(2026);
    expect(matched.getMonth()).toBe(0);
    expect(matched.getDate()).toBe(15);
  });
});

/* ------------------------------------------------------------------ */
/* #3 — typed dash-ISO '2026-01-15' commits '2026-01-15' verbatim     */
/*      (no UTC re-serialize drift). The corrected/now-passing form   */
/*      of the original committedValue drift.                         */
/* ------------------------------------------------------------------ */

describe('typed dash-ISO commits 2026-01-15 verbatim (no UTC drift)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  it("typed '2026-01-15' under default 'equals' commits '2026-01-15' verbatim in every host zone (incl. LA)", () => {
    const onValueChange = vi.fn();
    const { container } = render(
      <HeaderFilterCell
        operator="equals"
        value=""
        onValueChange={onValueChange}
        column={localeCol('en-US')}
        formattingDefaultLocale="en-US"
      />,
    );
    const input = container.querySelector(
      'input.gf-datepicker-input',
    ) as HTMLInputElement;
    expect(input).toBeTruthy();

    fireEvent.change(input, { target: { value: '2026-01-15' } });
    vi.advanceTimersByTime(250);

    expect(onValueChange).toHaveBeenCalled();
    const committed =
      onValueChange.mock.calls[onValueChange.mock.calls.length - 1][0];
    // The Option A guard suppresses the library's UTC-anchored re-serialize;
    // the verbatim raw path commits the typed ISO string exactly. Under LA
    // the pre-fix widget drifted this to '2026-01-14' — the guard makes it
    // '2026-01-15' in every zone.
    expect(committed).toBe('2026-01-15');

    const filtered = applyFilterLocale(ROWS, leaf('equals', committed), 'en-US');
    expect(filtered.length).toBe(1);
    const matched = filtered[0].birthDate;
    expect(matched.getFullYear()).toBe(2026);
    expect(matched.getMonth()).toBe(0);
    expect(matched.getDate()).toBe(15);
  });
});

/* ------------------------------------------------------------------ */
/* #6 — calendar-pick under LA commits the picked LOCAL day           */
/*      (no preceding typing). Mounts the full HeaderFilterCell and   */
/*      clicks a day in the popup calendar grid; the committed wire   */
/*      string must be the clicked day's LOCAL YYYY-MM-DD.            */
/* ------------------------------------------------------------------ */

describe('calendar-pick commits picked LOCAL day', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  it('picking a calendar day commits that day as a LOCAL YYYY-MM-DD wire string (TZ-stable)', () => {
    const onValueChange = vi.fn();
    const { container, baseElement } = render(
      <HeaderFilterCell
        operator="equals"
        value="2026-01-10"
        onValueChange={onValueChange}
        column={localeCol('en-US')}
        formattingDefaultLocale="en-US"
      />,
    );

    // Open the popup calendar.
    const trigger = container.querySelector(
      'button.gf-datepicker-icon-btn',
    ) as HTMLButtonElement;
    expect(trigger).toBeTruthy();
    fireEvent.click(trigger);

    // Click a specific in-month day (the cell labeled '20' → 2026-01-20).
    // No typing precedes this. NOTE: a day-click still fires an EMPTY
    // onChangeRaw (the day-cell event carries no input value), which sets
    // wasTypingRef=true — so wasTypingRef alone CANNOT identify a calendar
    // pick (that false premise caused an earlier regression).
    // The discriminator is the EMPTY buffered raw string: pendingRawRef === ''
    // ⇒ isTypedAutoParse() is false ⇒ the calendar-pick path commits via
    // dateToWireString (the picked LOCAL day), not the verbatim raw path.
    const days = Array.from(
      baseElement.querySelectorAll(
        'div.react-datepicker__day:not(.react-datepicker__day--outside-month)',
      ),
    ) as HTMLElement[];
    const day20 = days.find((d) => d.textContent === '20');
    expect(day20).toBeTruthy();
    act(() => {
      fireEvent.click(day20!);
    });

    expect(onValueChange).toHaveBeenCalled();
    const committed =
      onValueChange.mock.calls[onValueChange.mock.calls.length - 1][0];
    // The picked LOCAL day, in canonical wire shape — stable in every zone.
    expect(committed).toBe('2026-01-20');
  });
});

/* ================================================================== */
/* Complete typed date commits the LOCAL day as a wire                */
/* string with NO UTC drift, AND both DISPLAYS and MATCHES that local */
/* day end-to-end.                                                    */
/*                                                                    */
/* The TZ harness is the injected TZ env applied to the WHOLE file    */
/* run (run this suite three times: native,                              */
/* TZ=Asia/Tokyo, TZ=America/Los_Angeles). Every assertion below must */
/* hold identically in all three zones — that is the no-UTC-drift     */
/* guarantee. ROWS are seeded with the LOCAL constructor              */
/* (`new Date(y, m, d)`), never `new Date('...Z')`, so the seed cell  */
/* LOCAL day equals the day the test filters for in every zone.       */
/* ================================================================== */

/* ------------------------------------------------------------------ */
/* #4 — complete typed date commits the LOCAL day wire string, no     */
/*      ±1 drift, AND the engine matches the LOCAL-seeded row.        */
/* ------------------------------------------------------------------ */

describe('complete typed date commits LOCAL day wire (no UTC drift)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  const cases: Array<{ locale: string; typed: string; label: string }> = [
    { locale: 'en-US', typed: '1/15/2026', label: "en-US slash '1/15/2026'" },
    { locale: 'de-DE', typed: '15.01.2026', label: "de-DE dot '15.01.2026'" },
  ];

  for (const { locale, typed, label } of cases) {
    it(`typing ${label} commits wire '2026-01-15' (day === typed day, no ±1) and matches the LOCAL Jan-15 row`, () => {
      const onValueChange = vi.fn();
      const { container } = render(
        <HeaderFilterCell
          operator="equals"
          value=""
          onValueChange={onValueChange}
          column={localeCol(locale)}
          formattingDefaultLocale={locale}
        />,
      );
      const input = container.querySelector(
        'input.gf-datepicker-input',
      ) as HTMLInputElement;
      expect(input).toBeTruthy();

      fireEvent.change(input, { target: { value: typed } });
      vi.advanceTimersByTime(250);

      expect(onValueChange).toHaveBeenCalled();
      const committed =
        onValueChange.mock.calls[onValueChange.mock.calls.length - 1][0];
      // Wire string whose DAY is exactly the typed day — no ±1 drift in any
      // host zone (the helper builds a LOCAL Date; dateToWireString reads
      // LOCAL components).
      expect(committed).toBe('2026-01-15');

      // Engine matches the LOCAL-seeded 2026-01-15 row in every zone.
      const filtered = applyFilterLocale(
        ROWS,
        leaf('equals', committed),
        locale,
      );
      expect(filtered.length).toBe(1);
      const matched = filtered[0].birthDate;
      expect(matched.getFullYear()).toBe(2026);
      expect(matched.getMonth()).toBe(0);
      expect(matched.getDate()).toBe(15);
    });
  }
});

/* ------------------------------------------------------------------ */
/* #5 — complete typed date both DISPLAYS and MATCHES the correct      */
/*      LOCAL day end-to-end (HeaderFilterCell → picker → engine),     */
/*      both locales.                                                  */
/* ------------------------------------------------------------------ */

describe('complete typed date DISPLAYS and MATCHES the LOCAL day end-to-end', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  const cases: Array<{
    locale: string;
    typed: string;
    sep: RegExp;
    label: string;
  }> = [
    {
      locale: 'en-US',
      typed: '1/15/2026',
      sep: /\//,
      label: "en-US slash '1/15/2026'",
    },
    {
      locale: 'de-DE',
      typed: '15.01.2026',
      sep: /\./,
      label: "de-DE dot '15.01.2026'",
    },
  ];

  for (const { locale, typed, sep, label } of cases) {
    it(`typing ${label}: filtered rows match the LOCAL day AND the input display is non-empty after the committed value flows back`, () => {
      const onValueChange = vi.fn();
      const { container, rerender } = render(
        <HeaderFilterCell
          operator="equals"
          value=""
          onValueChange={onValueChange}
          column={localeCol(locale)}
          formattingDefaultLocale={locale}
        />,
      );
      const input = container.querySelector(
        'input.gf-datepicker-input',
      ) as HTMLInputElement;

      fireEvent.change(input, { target: { value: typed } });
      vi.advanceTimersByTime(250);

      const committed =
        onValueChange.mock.calls[onValueChange.mock.calls.length - 1][0];
      expect(committed).toBe('2026-01-15');

      // MATCHES: engine narrows to the LOCAL Jan-15 row.
      const filtered = applyFilterLocale(
        ROWS,
        leaf('equals', committed),
        locale,
      );
      expect(filtered.length).toBe(1);
      expect(filtered[0].birthDate.getFullYear()).toBe(2026);
      expect(filtered[0].birthDate.getMonth()).toBe(0);
      expect(filtered[0].birthDate.getDate()).toBe(15);

      // DISPLAYS: the committed wire value flows back as the cell's value
      // (production threads it through `value` after the parent updates the
      // filter model). The input must show a NON-EMPTY locale-separated date
      // — the blank-on-blur symptom is gone.
      rerender(
        <HeaderFilterCell
          operator="equals"
          value={committed}
          onValueChange={onValueChange}
          column={localeCol(locale)}
          formattingDefaultLocale={locale}
        />,
      );
      const inputAfter = container.querySelector(
        'input.gf-datepicker-input',
      ) as HTMLInputElement;
      expect(inputAfter.value).not.toBe('');
      expect(inputAfter.value).toMatch(/2026/);
      expect(sep.test(inputAfter.value)).toBe(true);
    });
  }
});
