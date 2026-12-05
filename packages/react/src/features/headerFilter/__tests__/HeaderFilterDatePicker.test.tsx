/**
 * Component tests for `HeaderFilterDatePicker` — the header-filter consumer
 * of `DatePickerPrimitive`.
 *
 * Coverage: wire-shape commit per kind, per-locale rendering, format-prop
 * plumbing, between-range two-picker mount + independence, null-clear
 * semantics.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, fireEvent, act } from '@testing-library/react';
import { HeaderFilterDatePicker } from '../HeaderFilterDatePicker';

afterEach(() => {
  cleanup();
});

function openPicker(root: HTMLElement, nth = 0): void {
  const triggers = Array.from(
    root.querySelectorAll('button.gf-datepicker-icon-btn'),
  ) as HTMLButtonElement[];
  expect(triggers.length).toBeGreaterThan(nth);
  fireEvent.click(triggers[nth]);
}

/* ------------------------------------------------------------------ */
/* Wire-shape commit per kind                                          */
/* ------------------------------------------------------------------ */

describe("HeaderFilterDatePicker — wire shape per kind", () => {
  it("kind='date' commits 'YYYY-MM-DD' wire shape on day click (immediate mode)", () => {
    const onCommit = vi.fn();
    const { baseElement } = render(
      <HeaderFilterDatePicker
        kind="date"
        value="2026-05-01"
        ariaLabel="filter date"
        formatContext={{ defaultLocale: 'en-US', format: undefined }}
        onCommit={onCommit}
      />,
    );
    openPicker(baseElement);
    // Pick the LAST day in the visible grid (guaranteed != the 1st-initial).
    const days = Array.from(
      baseElement.querySelectorAll(
        'div.react-datepicker__day:not(.react-datepicker__day--outside-month)',
      ),
    ) as HTMLElement[];
    expect(days.length).toBeGreaterThan(0);
    fireEvent.click(days[days.length - 1]);
    expect(onCommit).toHaveBeenCalled();
    const arg = onCommit.mock.calls[onCommit.mock.calls.length - 1][0] as
      | string
      | null;
    // Wire-shape regex: YYYY-MM-DD exactly.
    expect(arg).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("kind='datetime' commits ISO 8601 (local) wire shape on Apply", () => {
    const onCommit = vi.fn();
    const { baseElement } = render(
      <HeaderFilterDatePicker
        kind="datetime"
        value="2026-05-01T12:00"
        ariaLabel="filter datetime"
        formatContext={{ defaultLocale: 'en-US', format: undefined }}
        onCommit={onCommit}
      />,
    );
    openPicker(baseElement);
    // Pick a day to populate the draft.
    const days = Array.from(
      baseElement.querySelectorAll(
        'div.react-datepicker__day:not(.react-datepicker__day--outside-month)',
      ),
    ) as HTMLElement[];
    fireEvent.click(days[days.length - 1]);
    // Apply (Ok) commits.
    const okBtn = baseElement.querySelector(
      '.gf-datepicker-apply-btn-primary',
    ) as HTMLButtonElement | null;
    expect(okBtn).toBeTruthy();
    fireEvent.click(okBtn!);
    expect(onCommit).toHaveBeenCalled();
    const arg = onCommit.mock.calls[onCommit.mock.calls.length - 1][0] as
      | string
      | null;
    // Wire shape: 'YYYY-MM-DDTHH:mm' (local-ISO, the picker's commit shape).
    expect(arg).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  });

  it("kind='time' commits 'HH:mm' wire shape on time selection (immediate mode)", () => {
    const onCommit = vi.fn();
    const { baseElement } = render(
      <HeaderFilterDatePicker
        kind="time"
        value="08:00"
        ariaLabel="filter time"
        formatContext={{ defaultLocale: 'en-US', format: undefined }}
        onCommit={onCommit}
      />,
    );
    openPicker(baseElement);
    // The time-only picker uses time list items as li.react-datepicker__time-list-item
    const slots = Array.from(
      baseElement.querySelectorAll('li.react-datepicker__time-list-item'),
    ) as HTMLElement[];
    expect(slots.length).toBeGreaterThan(0);
    // Click a slot that is NOT the currently-selected one (initial 08:00).
    // The list is ordered; pick the last available slot.
    fireEvent.click(slots[slots.length - 1]);
    expect(onCommit).toHaveBeenCalled();
    const arg = onCommit.mock.calls[onCommit.mock.calls.length - 1][0] as
      | string
      | null;
    expect(arg).toMatch(/^\d{2}:\d{2}$/);
  });
});

/* ------------------------------------------------------------------ */
/* Per-locale rendering                                                */
/* ------------------------------------------------------------------ */

describe("HeaderFilterDatePicker — per-locale rendering (display format)", () => {
  const locales = ['en-US', 'en-GB', 'de-DE', 'ja-JP'];

  for (const locale of locales) {
    it(`kind='date' / defaultLocale='${locale}' — renders an input that reflects the value`, () => {
      const { baseElement } = render(
        <HeaderFilterDatePicker
          kind="date"
          value="2026-05-25"
          ariaLabel={`filter date ${locale}`}
          formatContext={{ defaultLocale: locale, format: undefined }}
          onCommit={() => {}}
        />,
      );
      const input = baseElement.querySelector(
        'input.gf-datepicker-input',
      ) as HTMLInputElement | null;
      expect(input).toBeTruthy();
      // The input value contains the year (any locale-shape includes the
      // year) and either '/' or '.' as the separator.
      expect(input!.value).toMatch(/2026|26/);
      // de-DE uses '.', everyone else uses '/' — assert at least one of those.
      expect(/[/.-]/.test(input!.value)).toBe(true);
    });
  }

  it('de-DE produces dot-separated date display', () => {
    const { baseElement } = render(
      <HeaderFilterDatePicker
        kind="date"
        value="2026-05-25"
        ariaLabel="filter date"
        formatContext={{ defaultLocale: 'de-DE', format: undefined }}
        onCommit={() => {}}
      />,
    );
    const input = baseElement.querySelector(
      'input.gf-datepicker-input',
    ) as HTMLInputElement;
    expect(input.value).toContain('.');
    expect(input.value).not.toContain('/');
  });

  it('en-US produces slash-separated date display', () => {
    const { baseElement } = render(
      <HeaderFilterDatePicker
        kind="date"
        value="2026-05-25"
        ariaLabel="filter date"
        formatContext={{ defaultLocale: 'en-US', format: undefined }}
        onCommit={() => {}}
      />,
    );
    const input = baseElement.querySelector(
      'input.gf-datepicker-input',
    ) as HTMLInputElement;
    expect(input.value).toContain('/');
  });
});

/* ------------------------------------------------------------------ */
/* Format prop plumbing                                                */
/* ------------------------------------------------------------------ */

describe('HeaderFilterDatePicker — locale + format prop plumbing', () => {
  it('column.meta.format.locale overrides defaultLocale (display reflects column override)', () => {
    // Grid-wide en-US; column overrides to de-DE. The displayed input must
    // use the German dot-separated shape.
    const { baseElement } = render(
      <HeaderFilterDatePicker
        kind="date"
        value="2026-05-25"
        ariaLabel="filter date"
        formatContext={{
          defaultLocale: 'en-US',
          format: { type: 'date', locale: 'de-DE' },
        }}
        onCommit={() => {}}
      />,
    );
    const input = baseElement.querySelector(
      'input.gf-datepicker-input',
    ) as HTMLInputElement;
    expect(input.value).toContain('.');
    expect(input.value).not.toContain('/');
  });

  it('column.meta.format.hour12=false forces 24-hour time display even on en-US', () => {
    // en-US default is 12-hour; explicit hour12=false must override.
    const { baseElement } = render(
      <HeaderFilterDatePicker
        kind="time"
        value="14:30"
        ariaLabel="filter time"
        formatContext={{
          defaultLocale: 'en-US',
          format: { type: 'time', hour12: false },
        }}
        onCommit={() => {}}
      />,
    );
    const input = baseElement.querySelector(
      'input.gf-datepicker-input',
    ) as HTMLInputElement;
    // 24-hour: no AM/PM marker; '14' digit visible.
    expect(input.value).toMatch(/14/);
    expect(input.value.toUpperCase()).not.toMatch(/AM|PM/);
  });
});

/* ------------------------------------------------------------------ */
/* Null commit / clear semantics                                       */
/* ------------------------------------------------------------------ */

describe('HeaderFilterDatePicker — null commit clears the leaf', () => {
  it("null value renders an empty input", () => {
    const { baseElement } = render(
      <HeaderFilterDatePicker
        kind="date"
        value={null}
        ariaLabel="filter date"
        formatContext={{ defaultLocale: 'en-US', format: undefined }}
        onCommit={() => {}}
      />,
    );
    const input = baseElement.querySelector(
      'input.gf-datepicker-input',
    ) as HTMLInputElement;
    expect(input.value).toBe('');
  });

  it("malformed wire-string falls back to null (no crash, empty input)", () => {
    const { baseElement } = render(
      <HeaderFilterDatePicker
        kind="date"
        value="not-a-date"
        ariaLabel="filter date"
        formatContext={{ defaultLocale: 'en-US', format: undefined }}
        onCommit={() => {}}
      />,
    );
    const input = baseElement.querySelector(
      'input.gf-datepicker-input',
    ) as HTMLInputElement;
    // wireStringToDate returns null for malformed input → picker is empty.
    expect(input.value).toBe('');
  });
});

/* ------------------------------------------------------------------ */
/* Typed-input rewiring                                              */
/*                                                                    */
/* Coverage, unit tests (d)(e)(f):                                   */
/*   (d) live-mode (debounceMs > 0) debounces typed-input dispatch;   */
/*       subsequent keystrokes reset the timer (last value wins).     */
/*   (e) blur-mode (debounceMs === 0) suppresses mid-typing dispatch; */
/*       flush happens only via blur or Enter (the primitive's        */
/*       onInputBlur / onInputEnter callbacks).                       */
/*   (f) calendar-pick path is unchanged: a day click dispatches the  */
/*       canonical wire string AND cancels any pending typed-input    */
/*       debounce so the wrapper does not double-commit.              */
/* ------------------------------------------------------------------ */

describe('HeaderFilterDatePicker — typed-input dispatch', () => {
  describe("live mode (debounceMs > 0)", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.runOnlyPendingTimers();
      vi.useRealTimers();
    });

    it('debounces typed-input dispatch; last keystroke within the window wins', () => {
      // Unit test (d). Typed input under `commitMode: 'live'`
      // (default 250 ms) MUST commit exactly once with the final value
      // after the debounce window elapses — intermediate keystrokes reset
      // the timer (live cadence).
      const onCommit = vi.fn();
      const { baseElement } = render(
        <HeaderFilterDatePicker
          kind="date"
          value={null}
          ariaLabel="filter date"
          formatContext={{ defaultLocale: 'en-US', format: undefined }}
          debounceMs={250}
          onCommit={onCommit}
        />,
      );
      const input = baseElement.querySelector(
        'input.gf-datepicker-input',
      ) as HTMLInputElement;

      // Type incrementally inside the 250 ms window.
      fireEvent.change(input, { target: { value: '2' } });
      vi.advanceTimersByTime(100);
      fireEvent.change(input, { target: { value: '20' } });
      vi.advanceTimersByTime(100);
      fireEvent.change(input, { target: { value: '202' } });
      vi.advanceTimersByTime(100);
      fireEvent.change(input, { target: { value: '2026' } });

      // Pre-debounce: no commit because the timer was reset on every keystroke.
      expect(onCommit).not.toHaveBeenCalled();

      // Advance to the debounce window — single commit with the final value.
      vi.advanceTimersByTime(250);
      expect(onCommit).toHaveBeenCalledTimes(1);
      expect(onCommit).toHaveBeenCalledWith('2026');
    });
  });

  describe("blur mode (debounceMs === 0)", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.runOnlyPendingTimers();
      vi.useRealTimers();
    });

    it('suppresses mid-typing dispatch; commits on input blur', () => {
      // Unit test (e) — first half: blur flush. Under
      // `commitMode: 'blur'` (debounceMs === 0) typed input MUST NOT
      // dispatch on each keystroke. The buffered raw value flushes once
      // when the input loses focus.
      const onCommit = vi.fn();
      const { baseElement } = render(
        <HeaderFilterDatePicker
          kind="date"
          value={null}
          ariaLabel="filter date"
          formatContext={{ defaultLocale: 'en-US', format: undefined }}
          debounceMs={0}
          onCommit={onCommit}
        />,
      );
      const input = baseElement.querySelector(
        'input.gf-datepicker-input',
      ) as HTMLInputElement;

      fireEvent.change(input, { target: { value: '2026' } });
      // Advance well past any plausible debounce window — still no commit.
      vi.advanceTimersByTime(1000);
      expect(onCommit).not.toHaveBeenCalled();

      // Blur flushes the buffered value once.
      fireEvent.blur(input);
      expect(onCommit).toHaveBeenCalledTimes(1);
      expect(onCommit).toHaveBeenCalledWith('2026');
    });

    it('suppresses mid-typing dispatch; commits on Enter', () => {
      // Unit test (e) — second half: Enter flush. Under
      // `commitMode: 'blur'`, pressing Enter inside the input flushes
      // the buffered raw value (blur-mode Enter semantics).
      //
      // Use a PARTIAL ISO prefix (`'2026'`) — react-datepicker's internal
      // parser cannot resolve a partial to a complete Date, so the
      // wrapper's `handleChange` (calendar-pick path) does not fire. The
      // ONLY commit path under test here is the wrapper's typed-input
      // flush via the primitive's `onInputEnter`.
      const onCommit = vi.fn();
      const { baseElement } = render(
        <HeaderFilterDatePicker
          kind="date"
          value={null}
          ariaLabel="filter date"
          formatContext={{ defaultLocale: 'en-US', format: undefined }}
          debounceMs={0}
          onCommit={onCommit}
        />,
      );
      const input = baseElement.querySelector(
        'input.gf-datepicker-input',
      ) as HTMLInputElement;

      fireEvent.change(input, { target: { value: '2026' } });
      vi.advanceTimersByTime(1000);
      expect(onCommit).not.toHaveBeenCalled();

      fireEvent.keyDown(input, { key: 'Enter' });
      expect(onCommit).toHaveBeenCalledTimes(1);
      expect(onCommit).toHaveBeenCalledWith('2026');
    });
  });

  describe("calendar-pick path no-regression", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.runOnlyPendingTimers();
      vi.useRealTimers();
    });

    it('picking a day dispatches the wire string immediately AND cancels any pending typed-input debounce', () => {
      // Unit test (f) — calendar-pick path: commits the canonical
      // wire string (NOT the raw typed string) AND cancels any pending
      // typed-input debounce timer so the wrapper does not double-commit
      // when the user types a partial date then clicks a day in the
      // calendar grid. Hard constraint: calendar-pick
      // MUST NOT regress.
      //
      // Use a PARTIAL typed value (`'2026'`) — react-datepicker's internal
      // parser cannot resolve a partial to a complete Date, so the
      // wrapper's `handleChange` (calendar-pick path) does not fire from
      // the typed input. The ONLY pre-pick commit path under test is the
      // pending typed-input debounce — which the calendar-pick MUST cancel.
      const onCommit = vi.fn();
      const { baseElement } = render(
        <HeaderFilterDatePicker
          kind="date"
          value="2026-05-01"
          ariaLabel="filter date"
          formatContext={{ defaultLocale: 'en-US', format: undefined }}
          debounceMs={250}
          onCommit={onCommit}
        />,
      );
      // Open the calendar so day cells become reachable.
      const triggers = Array.from(
        baseElement.querySelectorAll('button.gf-datepicker-icon-btn'),
      ) as HTMLButtonElement[];
      fireEvent.click(triggers[0]);

      // Start a typed-input debounce — but DO NOT advance through 250 ms.
      const input = baseElement.querySelector(
        'input.gf-datepicker-input',
      ) as HTMLInputElement;
      fireEvent.change(input, { target: { value: '2026' } });
      // Mid-window — no commit yet.
      vi.advanceTimersByTime(100);
      expect(onCommit).not.toHaveBeenCalled();

      // Pick a day in the calendar — the LAST in-month day, guaranteed
      // distinct from the 1st-initial value.
      const days = Array.from(
        baseElement.querySelectorAll(
          'div.react-datepicker__day:not(.react-datepicker__day--outside-month)',
        ),
      ) as HTMLElement[];
      expect(days.length).toBeGreaterThan(0);
      act(() => {
        fireEvent.click(days[days.length - 1]);
      });

      // Calendar-pick commits the canonical wire shape ('YYYY-MM-DD').
      expect(onCommit).toHaveBeenCalled();
      const arg = onCommit.mock.calls[onCommit.mock.calls.length - 1][0];
      expect(typeof arg).toBe('string');
      expect(arg).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      // NOT the raw typed string the user keyed.
      expect(arg).not.toBe('2026');

      const commitsAfterPick = onCommit.mock.calls.length;

      // Advance past the debounce window — the pending typed-input timer
      // MUST have been cancelled (no second commit fires).
      vi.advanceTimersByTime(500);
      expect(onCommit).toHaveBeenCalledTimes(commitsAfterPick);
    });
  });
});

/* ------------------------------------------------------------------ */
/* Typed-derived auto-parse guard                                    */
/*                                                                    */
/* The widget commits a typed ISO date as the SAME LOCAL             */
/* calendar day the user typed in every host zone. The fix: when the  */
/* user is typing (`wasTypingRef === true`), the library's            */
/* typed-derived `onChange(Date)` auto-parse is suppressed — the      */
/* verbatim raw-string path is the sole committer — so the            */
/* UTC-anchored `dateToWireString` re-serialize (which drifts one day */
/* under a UTC-negative host zone) never fires for typed input.       */
/* Calendar-pick (no preceding typing) still commits via             */
/* `dateToWireString` (no regression).                                */
/* ------------------------------------------------------------------ */

describe('HeaderFilterDatePicker — typed-derived auto-parse guard', () => {
  describe('typed-input (live mode) — verbatim raw wins over UTC re-serialize', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.runOnlyPendingTimers();
      vi.useRealTimers();
    });

    it('#4 typing a complete dash-ISO date commits the YYYY-MM-DD wire string (no UTC re-serialize drift)', () => {
      // The user types a complete ISO date. react-datepicker fires:
      //   (a) onChangeRaw('2026-01-15')  → sets wasTypingRef = true, arms the
      //       debounced commitRaw('2026-01-15')
      //   (b) onChange(Date)             → typed-derived auto-parse; under the
      //       typed-derived guard this early-returns (wasTypingRef true) WITHOUT
      //       clearing the debounce timer.
      // The surviving debounced commit runs commitRaw. Under the wire-commit
      // contract, commitRaw passes the complete typed value through
      // typedDisplayStringToLocalDate → dateToWireString, committing the
      // canonical 'YYYY-MM-DD' wire string. For a typed DASH-ISO input the wire
      // string IS '2026-01-15' (its own wire form), so the committed value is
      // unchanged — but it is now produced via the LOCAL-Date round-trip, not
      // the verbatim passthrough, and still carries no UTC drift (it would have
      // drifted to '2026-01-14' under a UTC-negative host zone via the library's
      // dateToWireString re-serialize, which the guard suppresses).
      const onCommit = vi.fn();
      const { baseElement } = render(
        <HeaderFilterDatePicker
          kind="date"
          value={null}
          ariaLabel="filter date"
          formatContext={{ defaultLocale: 'en-US', format: undefined }}
          debounceMs={250}
          onCommit={onCommit}
        />,
      );
      const input = baseElement.querySelector(
        'input.gf-datepicker-input',
      ) as HTMLInputElement;

      // fireEvent.change on the picker input drives both onChangeRaw (the raw
      // string) AND, because the value parses to a complete Date, the
      // library's onChange(Date) auto-parse — exercising the guard.
      fireEvent.change(input, { target: { value: '2026-01-15' } });
      vi.advanceTimersByTime(250);

      expect(onCommit).toHaveBeenCalled();
      const committed = onCommit.mock.calls[onCommit.mock.calls.length - 1][0];
      // Wire string committed. For dash-ISO the wire form equals the typed
      // characters, so the value is '2026-01-15' (unchanged from the verbatim commit),
      // now via the LOCAL-Date round-trip.
      expect(committed).toBe('2026-01-15');
    });
  });

  describe('calendar-pick (no preceding typing) — dateToWireString unchanged', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.runOnlyPendingTimers();
      vi.useRealTimers();
    });

    it('#5 picking a day with NO preceding typing commits the canonical wire string (no regression)', () => {
      // wasTypingRef === false at the moment of the calendar pick → the
      // typed-derived guard does not apply → handleChange falls through to the
      // existing dateToWireString commit. The committed value is the canonical
      // 'YYYY-MM-DD' wire shape for the picked day (not a raw typed string).
      const onCommit = vi.fn();
      const { baseElement } = render(
        <HeaderFilterDatePicker
          kind="date"
          value="2026-05-01"
          ariaLabel="filter date"
          formatContext={{ defaultLocale: 'en-US', format: undefined }}
          onCommit={onCommit}
        />,
      );
      openPicker(baseElement);
      const days = Array.from(
        baseElement.querySelectorAll(
          'div.react-datepicker__day:not(.react-datepicker__day--outside-month)',
        ),
      ) as HTMLElement[];
      expect(days.length).toBeGreaterThan(0);
      act(() => {
        fireEvent.click(days[days.length - 1]);
      });

      expect(onCommit).toHaveBeenCalled();
      const arg = onCommit.mock.calls[onCommit.mock.calls.length - 1][0];
      expect(typeof arg).toBe('string');
      // Canonical wire shape via dateToWireString.
      expect(arg).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });
  });
});

/* ------------------------------------------------------------------ */
/* A COMPLETE typed date commits the YYYY-MM-DD wire                 */
/* string (carrying the LOCAL day) and round-trips back to a visible   */
/* input display on re-render. The earlier verbatim-raw commit         */
/* (display-format string, e.g. '3/15/2026') does NOT round-trip       */
/* through wireStringToDate (which only parses YYYY-MM-DD), so the      */
/* input blanked on blur — the reported bug. Committing the          */
/* canonical wire instead, so the input retains its display.           */
/* ------------------------------------------------------------------ */

describe('HeaderFilterDatePicker — complete typed date → wire commit + display round-trip', () => {
  describe('complete typed date commits the YYYY-MM-DD wire string carrying the LOCAL day', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.runOnlyPendingTimers();
      vi.useRealTimers();
    });

    // New Test #2 — live (debounced) path, en-US slash + de-DE dot.
    const liveCases: Array<{
      locale: string;
      typed: string;
      label: string;
    }> = [
      { locale: 'en-US', typed: '3/15/2026', label: "en-US slash '3/15/2026'" },
      { locale: 'de-DE', typed: '15.03.2026', label: "de-DE dot '15.03.2026'" },
    ];

    for (const { locale, typed, label } of liveCases) {
      it(`#2 live: typing ${label} commits '2026-03-15' (wire, LOCAL day) — NOT the verbatim display string`, () => {
        const onCommit = vi.fn();
        const { baseElement } = render(
          <HeaderFilterDatePicker
            kind="date"
            value={null}
            ariaLabel="filter date"
            formatContext={{ defaultLocale: locale, format: undefined }}
            debounceMs={250}
            onCommit={onCommit}
          />,
        );
        const input = baseElement.querySelector(
          'input.gf-datepicker-input',
        ) as HTMLInputElement;

        fireEvent.change(input, { target: { value: typed } });
        vi.advanceTimersByTime(250);

        expect(onCommit).toHaveBeenCalled();
        const committed =
          onCommit.mock.calls[onCommit.mock.calls.length - 1][0];
        // Canonical wire string carrying the LOCAL March-15 day — NOT the
        // verbatim display-format raw the user typed.
        expect(committed).toBe('2026-03-15');
        expect(committed).not.toBe(typed);
      });
    }

    // New Test #2 — blur (flush) path, en-US slash + de-DE dot.
    for (const { locale, typed, label } of liveCases) {
      it(`#2 blur: typing ${label} then blurring commits '2026-03-15' (wire, LOCAL day)`, () => {
        const onCommit = vi.fn();
        const { baseElement } = render(
          <HeaderFilterDatePicker
            kind="date"
            value={null}
            ariaLabel="filter date"
            formatContext={{ defaultLocale: locale, format: undefined }}
            debounceMs={0}
            onCommit={onCommit}
          />,
        );
        const input = baseElement.querySelector(
          'input.gf-datepicker-input',
        ) as HTMLInputElement;

        fireEvent.change(input, { target: { value: typed } });
        vi.advanceTimersByTime(1000);
        // Blur flushes the buffered value through commitRaw.
        fireEvent.blur(input);

        expect(onCommit).toHaveBeenCalled();
        const committed =
          onCommit.mock.calls[onCommit.mock.calls.length - 1][0];
        expect(committed).toBe('2026-03-15');
        expect(committed).not.toBe(typed);
      });
    }

    // New Test #2 — Enter (flush) path under blur mode.
    it("#2 Enter: typing en-US '3/15/2026' then Enter commits '2026-03-15' (wire, LOCAL day)", () => {
      const onCommit = vi.fn();
      const { baseElement } = render(
        <HeaderFilterDatePicker
          kind="date"
          value={null}
          ariaLabel="filter date"
          formatContext={{ defaultLocale: 'en-US', format: undefined }}
          debounceMs={0}
          onCommit={onCommit}
        />,
      );
      const input = baseElement.querySelector(
        'input.gf-datepicker-input',
      ) as HTMLInputElement;

      fireEvent.change(input, { target: { value: '3/15/2026' } });
      vi.advanceTimersByTime(1000);
      fireEvent.keyDown(input, { key: 'Enter' });

      expect(onCommit).toHaveBeenCalled();
      const committed =
        onCommit.mock.calls[onCommit.mock.calls.length - 1][0];
      expect(committed).toBe('2026-03-15');
    });

    // Partial-narrowing no-regression: an incomplete typed value
    // still commits the verbatim raw string (the helper returns null for it),
    // so live narrowing is unaffected.
    it("#2 partial: typing en-US '2026' (incomplete) still commits the verbatim raw '2026' (narrowing intact)", () => {
      const onCommit = vi.fn();
      const { baseElement } = render(
        <HeaderFilterDatePicker
          kind="date"
          value={null}
          ariaLabel="filter date"
          formatContext={{ defaultLocale: 'en-US', format: undefined }}
          debounceMs={250}
          onCommit={onCommit}
        />,
      );
      const input = baseElement.querySelector(
        'input.gf-datepicker-input',
      ) as HTMLInputElement;
      fireEvent.change(input, { target: { value: '2026' } });
      vi.advanceTimersByTime(250);
      expect(onCommit).toHaveBeenCalled();
      const committed =
        onCommit.mock.calls[onCommit.mock.calls.length - 1][0];
      // Incomplete → verbatim raw, NOT a wire string.
      expect(committed).toBe('2026');
    });
  });

  describe('complete typed date round-trips to a visible input display after commit', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.runOnlyPendingTimers();
      vi.useRealTimers();
    });

    // New Test #3 — the regression. After the complete typed date
    // commits and the committed wire flows back as the `value` prop (the
    // parent re-render), the input shows a NON-EMPTY locale-separated date.
    const roundTripCases: Array<{
      locale: string;
      typed: string;
      sep: RegExp;
    }> = [
      { locale: 'en-US', typed: '3/15/2026', sep: /\// },
      { locale: 'de-DE', typed: '15.03.2026', sep: /\./ },
    ];

    for (const { locale, typed, sep } of roundTripCases) {
      it(`#3 ${locale}: after committing ${typed} and re-rendering with the committed value, the input is NON-EMPTY (symptom gone)`, () => {
        const onCommit = vi.fn();
        const { baseElement, rerender } = render(
          <HeaderFilterDatePicker
            kind="date"
            value={null}
            ariaLabel="filter date"
            formatContext={{ defaultLocale: locale, format: undefined }}
            debounceMs={250}
            onCommit={onCommit}
          />,
        );
        const input = baseElement.querySelector(
          'input.gf-datepicker-input',
        ) as HTMLInputElement;
        fireEvent.change(input, { target: { value: typed } });
        vi.advanceTimersByTime(250);

        const committed =
          onCommit.mock.calls[onCommit.mock.calls.length - 1][0] as string;
        // It is the wire string (round-trippable through wireStringToDate).
        expect(committed).toBe('2026-03-15');

        // Parent flushes the committed value back as the `value` prop.
        rerender(
          <HeaderFilterDatePicker
            kind="date"
            value={committed}
            ariaLabel="filter date"
            formatContext={{ defaultLocale: locale, format: undefined }}
            debounceMs={250}
            onCommit={onCommit}
          />,
        );

        const inputAfter = baseElement.querySelector(
          'input.gf-datepicker-input',
        ) as HTMLInputElement;
        // The symptom was a BLANK input here. The wire string
        // round-trips through wireStringToDate → the input displays the date.
        expect(inputAfter.value).not.toBe('');
        expect(inputAfter.value).toMatch(/2026/);
        expect(sep.test(inputAfter.value)).toBe(true);
      });
    }

    it('#3 contrast: a verbatim display-format value (the earlier commit) would NOT round-trip — input stays blank', () => {
      // Demonstrates the root cause directly: feeding the picker the
      // OLD verbatim display string as `value` blanks the input
      // (wireStringToDate only parses YYYY-MM-DD). The fix commits the wire
      // string instead, which is what New Test #3 above asserts round-trips.
      const { baseElement } = render(
        <HeaderFilterDatePicker
          kind="date"
          value="3/15/2026"
          ariaLabel="filter date"
          formatContext={{ defaultLocale: 'en-US', format: undefined }}
          onCommit={() => {}}
        />,
      );
      const input = baseElement.querySelector(
        'input.gf-datepicker-input',
      ) as HTMLInputElement;
      expect(input.value).toBe('');
    });
  });
});
