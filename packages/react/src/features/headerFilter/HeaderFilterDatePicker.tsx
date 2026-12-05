/**
 * Header-filter consumer of `DatePickerPrimitive`. Adapts the primitive to
 * the value-input-dispatcher contract: receives locale + format context,
 * holds the picker's working `Date` derived from the wire-string value, and
 * commits the wire-string back to `HeaderFilterCell`.
 *
 * Wire shapes are fixed:
 * - `kind === 'date'`     → `'YYYY-MM-DD' | null`
 * - `kind === 'datetime'` → ISO 8601 string `| null`
 * - `kind === 'time'`     → `'HH:mm' | null`
 *
 * The `'range-date'` kind is handled at the `HeaderFilterCell` dispatcher
 * by mounting two of these wrappers (one per side): two independent
 * pickers, NOT `react-datepicker` selectsRange.
 *
 * Typed-input rewiring: the
 * wrapper additionally consumes `DatePickerPrimitive`'s `onChangeRaw` /
 * `onInputBlur` / `onInputEnter` callbacks to dispatch raw user-typed
 * strings to `onCommit` on every keystroke (under `commitMode: 'live'`,
 * debounced) or on blur/Enter (under `commitMode: 'blur'`). The calendar-
 * pick path's `handleChange` flow is UNCHANGED — it continues to commit
 * canonical wire strings via `dateToWireString`.
 */
import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import type { ColumnFormat } from '@gridforge/core';
import {
  resolveDisplayDateFormat,
  dateToWireString,
  wireStringToDate,
  typedDisplayStringToLocalDate,
} from '@gridforge/core';
import { DatePickerPrimitive } from '../../datePicker/DatePickerPrimitive';

export type HeaderFilterDatePickerKind = 'date' | 'datetime' | 'time';

/* ------------------------------------------------------------------ */
/* calendar-pick vs typed-input discriminator                          */
/* ------------------------------------------------------------------ */

/**
 * Discriminates a true calendar-pick from typed-derived auto-parse at the
 * moment `react-datepicker` fires `onChange(Date)`.
 *
 * Both a calendar day-click AND genuine keystroke typing fire `onChangeRaw`
 * (so `wasTypingRef` alone CANNOT separate them). The reliable signal is the
 * RAW STRING the preceding `onChangeRaw` carried:
 *
 *   - Genuine typing: `handleChange` (react-datepicker, when the user types in
 *     the textbox; see `node_modules/react-datepicker/dist/index.js` ~L4804)
 *     calls `onChangeRaw(event)` where `event.currentTarget` is the `<input>`,
 *     so the primitive forwards the user's NON-EMPTY typed text (e.g.
 *     `'1/15/2026'`, `'2026-01-15'`).
 *
 *   - Calendar day-click: `handleSelect` (~L4892) calls
 *     `onChangeRaw(event, {date, formattedDate})` where `event` is the
 *     DAY-CELL click event — its `currentTarget` is the day `<div>`/button, NOT
 *     an `<input>`, so `target.value` is `undefined` and the primitive forwards
 *     an EMPTY raw string `''`. (datetime Apply mode: the day-click likewise
 *     forwards `''`; the subsequent Apply fires `onChange` with the draft.)
 *
 * Therefore: when `onChange(Date)` arrives with a NON-EMPTY buffered raw
 * string, it is typed-derived auto-parse → the verbatim raw-string path is the
 * sole committer (preserves the typed-input contract: the raw
 * display string is committed and the engine's format-aware coercion resolves
 * it to the correct LOCAL day in every zone, avoiding UTC drift).
 * When the buffered raw is EMPTY (or null), it is a calendar-pick → commit via
 * `dateToWireString`.
 */
function isTypedAutoParse(rawString: string | null): boolean {
  if (rawString == null) return false;
  return rawString.trim() !== '';
}

export interface HeaderFilterDatePickerFormatContext {
  /** Grid-wide default (from `config.formatting.defaultLocale`). */
  defaultLocale: string | undefined;
  /** Per-column format metadata (from `column.meta.format`). */
  format: ColumnFormat | undefined;
}

export interface HeaderFilterDatePickerProps {
  kind: HeaderFilterDatePickerKind;
  /** Wire-shape string (e.g. `'2026-05-25'`, `'2026-05-25T14:30'`, `'14:30'`). */
  value: string | null;
  /** Fires with the wire-shape string (or `null` to clear). */
  onCommit: (next: string | null) => void;
  /** Forwarded to the picker's role="dialog" container. */
  ariaLabel: string;
  /** Resolution context — wrapper calls `resolveDisplayDateFormat` from this. */
  formatContext: HeaderFilterDatePickerFormatContext;
  /**
   * Typed-input debounce window (ms). Resolved by `HeaderFilterCell` from
   * the `commitMode` precedence chain
   * (the column's own cadence → `config.headerFilter.commitMode` → `'live'`).
   *
   * - `> 0` (live mode, default 250 ms): typed input dispatches the raw
   *   string `debounceMs` ms after the last keystroke. Blur and Enter
   *   cancel the pending timer and commit immediately.
   * - `0` (blur mode): typed input does NOT dispatch on each keystroke;
   *   the typed value is buffered locally and committed once on blur or
   *   Enter.
   *
   * The calendar-pick path is UNAFFECTED by `debounceMs` — selecting a
   * date in the calendar grid commits immediately via the existing
   * `onChange` → `dateToWireString` → `onCommit(wire)` flow.
   *
   * Defaults to `250` (live mode) when unset.
   */
  debounceMs?: number;
}

export function HeaderFilterDatePicker(
  props: HeaderFilterDatePickerProps,
): React.ReactElement {
  const {
    kind,
    value,
    onCommit,
    ariaLabel,
    formatContext,
    debounceMs = 250,
  } = props;

  const resolved = useMemo(
    () =>
      resolveDisplayDateFormat({
        formatType: kind,
        locale: formatContext.format?.locale,
        defaultLocale: formatContext.defaultLocale,
        dateStyle: formatContext.format?.dateStyle,
        timeStyle: formatContext.format?.timeStyle,
        hour12: formatContext.format?.hour12,
        hourCycle: formatContext.format?.hourCycle,
      }),
    [
      kind,
      formatContext.format?.locale,
      formatContext.defaultLocale,
      formatContext.format?.dateStyle,
      formatContext.format?.timeStyle,
      formatContext.format?.hour12,
      formatContext.format?.hourCycle,
    ],
  );

  // Convert the incoming wire-string to a `Date` for the picker. Tolerates
  // null / empty / malformed inputs (returns null).
  const dateValue = useMemo(
    () => wireStringToDate({ value: value ?? null, kind }),
    [value, kind],
  );

  const handleChange = (next: Date | null): void => {
    // `react-datepicker`'s `onChange` fires from TWO sources:
    //   (a) user clicks a day in the calendar popup (true calendar-pick)
    //   (b) user types a string that the library's internal parser resolves to
    //       a complete Date (typed-derived auto-parse)
    //
    // DISCRIMINATOR: `wasTypingRef` does NOT
    // distinguish these — a calendar day-click ALSO fires `onChangeRaw`
    // (react-datepicker `handleSelect`, see
    // `node_modules/react-datepicker/dist/index.js` ~L4892: it calls
    // `onChangeRaw(event, {date, formattedDate})` with the DAY-CELL click
    // event, whose `currentTarget` is not an `<input>` → the primitive
    // forwards an EMPTY raw string), so the prior `wasTypingRef && next!=null`
    // guard suppressed the commit for EVERY calendar pick. We discriminate on the actual root cause instead:
    // re-serializing the library-parsed `Date` via `dateToWireString` only
    // DRIFTS when the user typed a complete ISO-dash string into a NON-ISO
    // display format — that is the exact and only input react-datepicker
    // routes to its UTC-anchored `new Date(value)` fallback (~L264-268). In
    // that single case the verbatim raw-string path is the correct committer
    // and we suppress here; in every other case (calendar-pick → buffered raw
    // is `''`; display-format typing → buffered raw parses locally) we commit
    // via `dateToWireString` exactly as before.
    //
    // ORDERING NOTE: the drift suppression below MUST early-return BEFORE the
    // debounce-timer clear. The verbatim raw-string path (`handleChangeRaw` →
    // debounced `commitRaw` under live; `flushPending` under blur) is the SOLE
    // committer for the dash-ISO typed case. If `handleChange` cleared the
    // pending debounce timer here, it would cancel the verbatim commit that
    // Path 1 already scheduled and leave the library-parsed (UTC-anchored)
    // `dateToWireString` value as the last writer, which is the UTC drift.
    if (next != null && next.getFullYear() < 1000) {
      // `react-datepicker`'s internal parser (via `date-fns/parse`)
      // interprets partial typed input like `'09/19/1'` as year 1 CE
      // (`'0001-09-19'`), `'09/19/19'` as year 19, etc. — and fires
      // `onChange` immediately with those low-year Dates while the user
      // is still typing. Committing them would race ahead of the raw-
      // string debounce path and pollute the filter with a wire string
      // that doesn't reflect the user's intent. Suppress any auto-parse
      // with year < 1000 (no realistic product data uses years 1-999);
      // defer to the debounced raw-string path (`handleChangeRaw` has
      // already captured each keystroke; the debounce commit fires
      // ~250ms after the last keystroke under live, or on blur/Enter
      // under blur). Calendar-pick is unaffected — picker-committed
      // dates are always realistic (≥ year 1000). Early-return BEFORE the
      // timer-clear so the pending verbatim commit survives.
      return;
    }
    if (next != null && isTypedAutoParse(pendingRawRef.current)) {
      // This `onChange(Date)` was
      // produced by the library parsing the user's TYPED string (the preceding
      // `onChangeRaw` carried a NON-EMPTY raw value — see `isTypedAutoParse`).
      // Re-serializing that library-parsed `Date` via `dateToWireString` is the
      // UTC drift: for a typed dash-ISO string the library falls back to
      // `new Date('2026-01-15')` = UTC-midnight, whose LOCAL components are the
      // PREVIOUS day under a UTC-negative host zone. The verbatim raw-string
      // path is the SOLE committer for ALL typed input (the typed-input
      // contract): it commits the raw display string exactly as entered, and
      // the engine's format-aware coercion resolves it to the correct LOCAL day
      // in every zone. Under BOTH modes the verbatim path is already in flight:
      //   - live: `handleChangeRaw` has already armed the debounced
      //     `commitRaw(rawValue)`; we must NOT clear that timer here.
      //   - blur: `handleChangeRaw` has already buffered `rawValue` into
      //     `pendingRawRef`; `flushPending` commits it verbatim on blur/Enter.
      // Early-return WITHOUT clearing the debounce timer and WITHOUT
      // overwriting `pendingRawRef`, leaving the verbatim value to win.
      //
      // A TRUE calendar-pick (day-click / datetime Apply) does NOT reach this
      // branch: the day-click's `onChangeRaw` carries an EMPTY raw string
      // (`pendingRawRef === ''`), so `isTypedAutoParse` is false and we fall
      // through to the canonical `dateToWireString` commit below — unchanged,
      // no regression.
      return;
    }
    if (debounceMs === 0 && wasTypingRef.current && next == null) {
      // Blur-mode preservation: the user cleared the input to empty
      // mid-typing under blur mode (`react-datepicker` fires `onChange(null)`
      // for an unparseable/empty input). `handleChangeRaw('')` has already
      // buffered the empty string into `pendingRawRef`; do NOT commit the
      // clear immediately — defer to the blur/Enter flush like every other
      // typed value under blur mode. Early-return BEFORE the timer-clear so
      // the buffered verbatim clear survives to `flushPending`.
      return;
    }
    // Reaches here for the canonical `dateToWireString` commit path:
    //   - calendar-pick (day-click / datetime Apply): `wasTypingRef` may be
    //     `true` because the day-click's empty-string `onChangeRaw` set it,
    //     but the drift discriminator above did NOT match (empty raw is not
    //     dash-ISO-shaped), so we commit the picked date canonically.
    //   - display-format typed value (parsed locally, no drift).
    //   - a null clear under live mode.
    // Cancel any stray pending debounce first: on a live-mode calendar-pick the
    // empty-string `handleChangeRaw` armed a `commitRaw('')` timer — clearing it
    // here makes `dateToWireString` the single, correct writer (no double-commit,
    // no dropped commit). Reset the typing session so a subsequent genuine type
    // starts clean even if the `value` prop does not round-trip.
    if (debounceTimerRef.current != null) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    wasTypingRef.current = false;
    pendingRawRef.current = null;
    if (next == null) {
      lastDispatchedRawRef.current = null;
      onCommit(null);
      return;
    }
    const wire = dateToWireString({ value: next, kind });
    lastDispatchedRawRef.current = wire;
    onCommit(wire);
  };

  /* ---------------------------------------------------------------- */
  /* Typed-input dispatch                                             */
  /* ---------------------------------------------------------------- */
  // Track the most recent raw string we have dispatched (or that was
  // committed via the calendar-pick path). Used to:
  //   (a) suppress redundant dispatch when `react-datepicker` emits an
  //       `onChangeRaw` synthetic event because the parent re-rendered
  //       with a new `value` prop and the underlying `<input>` synced its
  //       display string (feedback-loop guard).
  //   (b) avoid emitting `onCommit` twice with the same value.
  const lastDispatchedRawRef = useRef<string | null>(value);
  // The most recent raw string the user has typed (or the empty string when
  // they have cleared the input). Used by blur / Enter handlers to flush
  // under `commitMode: 'blur'`.
  const pendingRawRef = useRef<string | null>(null);
  // Tracks whether the user has typed at least once since the last commit /
  // value reset. Used by `handleChange` to distinguish typed-derived
  // auto-parse (suppress under blur mode) from true calendar-pick (commit
  // immediately). Set true on each `handleChangeRaw`; reset to false on
  // flush + on external `value` prop change.
  const wasTypingRef = useRef(false);
  // Pending debounce timer handle.
  const debounceTimerRef = useRef<number | null>(null);
  // Stable ref for onCommit so the debounce closure always sees the latest.
  const onCommitRef = useRef(onCommit);
  useEffect(() => {
    onCommitRef.current = onCommit;
  }, [onCommit]);

  // When the `value` prop changes (external write — e.g., Clear button or
  // programmatic `setFilterModel`), reset the dispatched-tracking ref so
  // the next user keystroke commits even if it matches the prior value.
  // Also cancel any pending debounce timer.
  useEffect(() => {
    lastDispatchedRawRef.current = value;
    pendingRawRef.current = null;
    wasTypingRef.current = false;
    if (debounceTimerRef.current != null) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  }, [value]);

  // Cancel the debounce timer on unmount.
  useEffect(() => {
    return () => {
      if (debounceTimerRef.current != null) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, []);

  const commitRaw = useCallback(
    (rawValue: string): void => {
      // Null-coercion semantics — empty string → null (matches the calendar-
      // clear path's `onCommit(null)`).
      let next: string | null = rawValue === '' ? null : rawValue;

      // Complete-typed-date round-trip. The verbatim raw display
      // string (committed for typed input) does NOT round-trip
      // through `wireStringToDate` (which only parses `YYYY-MM-DD`), so the
      // input blanks on blur. When the raw value is a COMPLETE, in-range,
      // unambiguous date for the resolved display format, commit the canonical
      // `YYYY-MM-DD` wire string instead: it round-trips to the input display,
      // matches the engine (ISO-shape bypass), and — because the helper builds
      // a LOCAL Date and `dateToWireString` reads local components — has no
      // UTC drift. Scoped to `kind === 'date'`; `datetime`/`time`
      // keep committing the verbatim raw (this applies to the date kind only).
      // Partial/incomplete/garbage typed input → helper returns null → commit
      // the verbatim raw exactly as before.
      if (next != null && kind === 'date') {
        const localDate = typedDisplayStringToLocalDate(
          next,
          resolved.displayFormat,
        );
        if (localDate != null) {
          const wire = dateToWireString({ value: localDate, kind });
          if (wire != null) next = wire;
        }
      }

      if (next === lastDispatchedRawRef.current) {
        // Already dispatched this exact value — suppress redundant commit.
        return;
      }
      lastDispatchedRawRef.current = next;
      onCommitRef.current(next);
    },
    [kind, resolved.displayFormat],
  );

  const handleChangeRaw = useCallback(
    (rawValue: string): void => {
      // Feedback-loop guard: when the parent re-renders the
      // wrapper with a new `value` prop, `react-datepicker` syncs the
      // underlying `<input>`'s display string to the new value's formatted
      // form. That sync fires `onChangeRaw` with a string equal to the
      // display of the current `value` prop. We don't have direct access to
      // the picker's display string here, but if the raw value coerced
      // through the null-rule equals what we last dispatched (which mirrors
      // the value prop after a calendar-pick), we suppress AND we do NOT
      // mark `wasTypingRef` — this is a synthetic sync, not user input.
      const next: string | null = rawValue === '' ? null : rawValue;
      if (next === lastDispatchedRawRef.current) {
        // Buffer the value so that blur/Enter under blur mode doesn't
        // re-dispatch — but don't trigger a commit cycle.
        pendingRawRef.current = rawValue;
        return;
      }
      // Mark that the user is actively typing AFTER the synthetic-sync
      // guard — only real user keystrokes set the flag. The sibling
      // `handleChange` reads this flag to distinguish typed-derived
      // auto-parse (suppress; defer to debounce / blur flush) from true
      // calendar-pick (commit immediately).
      wasTypingRef.current = true;
      pendingRawRef.current = rawValue;

      if (debounceMs > 0) {
        // Live mode — debounce the dispatch.
        if (debounceTimerRef.current != null) {
          clearTimeout(debounceTimerRef.current);
        }
        const captured = rawValue;
        debounceTimerRef.current = window.setTimeout(() => {
          debounceTimerRef.current = null;
          commitRaw(captured);
        }, debounceMs);
      }
      // Blur mode (debounceMs === 0) — suppress mid-typing dispatch
      // entirely. Buffer is committed on blur or Enter via the primitive's
      // `onInputBlur` / `onInputEnter` callbacks.
    },
    [debounceMs, commitRaw],
  );

  const flushPending = useCallback((): void => {
    // Cancel any pending debounce — we're flushing now.
    if (debounceTimerRef.current != null) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    const pending = pendingRawRef.current;
    // Reset the typing flag — once we flush, the user's typing session is
    // resolved. Subsequent `handleChange` from a calendar popup click should
    // commit immediately (not be buffered).
    wasTypingRef.current = false;
    if (pending == null) return;
    commitRaw(pending);
  }, [commitRaw]);

  return (
    <DatePickerPrimitive
      value={dateValue}
      onChange={handleChange}
      onChangeRaw={handleChangeRaw}
      onInputBlur={flushPending}
      onInputEnter={flushPending}
      formatType={kind}
      pickerLocaleKey={resolved.pickerLocaleKey}
      pickerUses12Hour={resolved.pickerUses12Hour}
      displayFormat={resolved.displayFormat}
      ariaLabel={ariaLabel}
      // datetime defaults to apply-mode; date/time use immediate
      // commit (matches the rest of the dispatcher's commit-on-blur+Enter
      // contract).
      calendarMode={kind === 'datetime' ? 'apply' : 'immediate'}
      className="gf-header-filter-cell__datepicker"
    />
  );
}
