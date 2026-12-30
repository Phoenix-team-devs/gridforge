import React, { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { parse as parseWithFormat, isValid as isValidDate } from 'date-fns';
import 'react-datepicker/dist/react-datepicker.css';
import type { ColumnFormat } from '@gridforge/core';
import { resolveDisplayDateFormat } from '@gridforge/core';
import { valuesEqual } from '@gridforge/react-core';
import { DatePickerPopperPortal, CalendarWithFooterContainer } from '../datePicker/DatePickerPrimitive';
import { getGridForgePortalRoot } from '../overlay/getPortalRoot';
import { CalendarPicker, type CalendarPickerHandle } from '../datePicker/CalendarShellInput';
import type { EditorHandle, FocusSelectOpts, InitializeOpts } from './editorSessions';

// ---------------------------------------------------------------------------
// Date utilities
// ---------------------------------------------------------------------------

export function valueToDate(value: unknown): Date | null {
  if (value == null || value === '') return null;
  if (value instanceof Date) return isNaN(value.getTime()) ? null : value;
  if (typeof value === 'number') {
    const d = new Date(value);
    return isNaN(d.getTime()) ? null : d;
  }
  if (typeof value === 'string') {
    const d = new Date(value);
    return isNaN(d.getTime()) ? null : d;
  }
  return null;
}

function parseTimeDraftToDate(raw: string, base: Date, hour12: boolean): Date | null {
  const s = raw.trim();
  if (s === '') return null;
  // Supports: "H:MM", "HH:MM", optionally with seconds (dropped) and AM/PM (e.g. "6:07 PM").
  const m = s.match(/^(\d{1,2})\s*:\s*(\d{1,2})(?:\s*:\s*[0-5]\d)?(?:\s*([AaPp][Mm]))?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isFinite(h) || !Number.isFinite(min)) return null;
  if (min < 0 || min > 59) return null;
  const ampm = m[3]?.toLowerCase();
  if (ampm) {
    if (h < 1 || h > 12) return null;
    if (ampm === 'pm' && h !== 12) h += 12;
    if (ampm === 'am' && h === 12) h = 0;
  } else if (hour12) {
    if (h < 0 || h > 23) return null;
  } else {
    if (h < 0 || h > 23) return null;
  }
  const d = new Date(base.getTime());
  d.setHours(h, min, 0, 0);
  return isNaN(d.getTime()) ? null : d;
}

// Parse a typed draft STRICTLY against the display format the input
// renders with. `new Date(raw)` (the previous fallback, also react-datepicker's
// own non-strict fallback) turns a half-typed "7" into July 1 2001 and commits
// it on blur — the "date suddenly jumps" report. date-fns `parse` accepts
// 1–2 digit month/day ("7/20/1995") but requires every token of the format to
// be present; 2-digit years parse as year 0095 and are rejected by the floor.
// ponytail: no date-fns locale passed — numeric tokens and en meridiem parse
// without one; thread the registered locale through if a non-en `aa` ships.
function parseDraftStrict(raw: string, format: string, base: Date): Date | null {
  // Intl renders "2:30 PM" with U+202F before the meridiem and the display
  // format carries the same literal; a user types a plain space. Normalise both
  // sides so the typed text and the format agree on whitespace.
  const ws = /[\u202f\u00a0]/g;
  const trimmed = raw.replace(ws, ' ').trim();
  if (trimmed === '') return null;
  // A complete dash-ISO value is unambiguous in every locale (same precedent as
  // core's typedDisplayStringToLocalDate): build it from LOCAL components.
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(trimmed);
  const d = iso
    ? new Date(+iso[1], +iso[2] - 1, +iso[3], +(iso[4] ?? 0), +(iso[5] ?? 0), +(iso[6] ?? 0), 0)
    : parseWithFormat(trimmed, format.replace(ws, ' '), base);
  return isValidDate(d) && d.getFullYear() >= 1000 ? d : null;
}

// Replace the input's current selection with `text` the way a real
// keypress would, so react-datepicker's controlled input sees it as user typing
// (onChangeRaw → typing draft). Goes through the native value setter so React's
// value tracker registers the change and the dispatched `input` event reaches
// onChange; a plain `input.value = …` is swallowed as a no-op.
function insertAsTyped(input: HTMLInputElement, text: string): void {
  const start = input.selectionStart ?? input.value.length;
  const end = input.selectionEnd ?? start;
  const next = input.value.slice(0, start) + text + input.value.slice(end);
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  if (setter) setter.call(input, next);
  else input.value = next;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  const caret = start + text.length;
  input.setSelectionRange(caret, caret);
}

// Returns the character index of the end of the first date/time segment in a
// formatted value (e.g. "01/15/2025" → 2, "9:30 AM" → 1, "12:30" → 2).
// Used to select or position the cursor within the first editable segment on
// activation, rather than the entire value.
function getFirstSegmentEnd(value: string): number {
  const idx = value.search(/[/:, ]/);
  return idx > 0 ? idx : value.length;
}

// Returns the start/end ranges of all editable segments in a formatted date/time
// value, split on separator characters (/, :, comma, space).
// Examples:
//   "01/15/2025"        → [{0,2},{3,5},{6,10}]
//   "01/15/2025, 14:30" → [{0,2},{3,5},{6,10},{12,14},{15,17}]
//   "9:30 AM"           → [{0,1},{2,4},{5,7}]
function getSegmentRanges(value: string): Array<{ start: number; end: number }> {
  const segments: Array<{ start: number; end: number }> = [];
  // \s (not a bare space) so Intl's whitespace flavors count as separators too — Chrome
  // renders "2:30 PM" with U+202F before the meridiem, and without this the last segment
  // would merge into "30 PM", making the meridiem unreachable for ←/→ nav and ↑/↓ stepping.
  const sep = /[/:,\s]/;
  let inSeg = false;
  let segStart = 0;
  for (let i = 0; i <= value.length; i++) {
    const isSep = i === value.length || sep.test(value[i]);
    if (!inSeg && !isSep) {
      segStart = i;
      inSeg = true;
    } else if (inSeg && isSep) {
      segments.push({ start: segStart, end: i });
      inSeg = false;
    }
  }
  return segments;
}

/**
 * Scroll a horizontally-overflowing date/time input so the given segment is visible
 * `setSelectionRange` positions the selection but — unlike live typing or
 * native caret movement — never adjusts `scrollLeft`, so in a cell narrower than its
 * rendered value the user could be editing a segment they cannot see.
 *
 * Segment pixel positions come from canvas `measureText` with the input's own font;
 * environments without canvas (jsdom) fall back to a proportional estimate against
 * `scrollWidth`, which keeps the behavior testable. Inputs that do not overflow return
 * immediately — the common case is untouched.
 */
function scrollSegmentIntoView(
  input: HTMLInputElement,
  seg: { start: number; end: number }
): void {
  if (input.scrollWidth <= input.clientWidth) return;
  const value = input.value;
  let startX: number;
  let endX: number;
  let ctx: CanvasRenderingContext2D | null = null;
  try {
    ctx = document.createElement('canvas').getContext('2d');
  } catch {
    ctx = null;
  }
  const cs = typeof getComputedStyle === 'function' ? getComputedStyle(input) : null;
  const font = cs ? cs.font || `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}` : '';
  if (ctx && font.trim()) {
    ctx.font = font;
    startX = ctx.measureText(value.slice(0, seg.start)).width;
    endX = ctx.measureText(value.slice(0, seg.end)).width;
  } else {
    const perChar = input.scrollWidth / (value.length || 1);
    startX = seg.start * perChar;
    endX = seg.end * perChar;
  }
  // 4px slack so the segment does not sit flush against the clipped edge.
  const pad = 4;
  if (endX > input.scrollLeft + input.clientWidth - pad) {
    input.scrollLeft = endX - input.clientWidth + pad;
  }
  if (startX < input.scrollLeft + pad) {
    input.scrollLeft = Math.max(0, startX - pad);
  }
}

/**
 * Step the date/time segment under the caret by ±1.
 *
 * The unit is derived from the display FORMAT string, not from hardcoded positions: the
 * format ("MM/dd/yyyy, h:mm aa") and the rendered value ("01/10/2024, 2:30 PM") split into
 * parallel segments on the same separator set, so the segment index under the caret in the
 * value selects the token kind in the format — which makes the mapping locale-order-proof.
 *
 * Semantics: natural Date carry for numeric units (minute 59 ↑ rolls the hour, Jan 31 day ↑
 * rolls the month — no invalid intermediate states), and a pure TOGGLE for the meridiem
 * segment (2:30 PM ↕ → 2:30 AM, never a date carry).
 *
 * ponytail: the VALUE side still splits on [/:,\s] only — a locale whose rendered value
 * uses other separators (e.g. de-DE "10.01.2024") collapses to one segment and steps by
 * its first token's unit. Extend getSegmentRanges' separator set if such a locale ships;
 * the FORMAT side is immune (quoted literals are skipped wholesale).
 */
function getFormatTokenRuns(format: string): string[] {
  // date-fns display formats quote their literal separators ("MM'/'dd'/'yyyy', 'h':'mm' 'aa"),
  // so the format cannot be segmented with getSegmentRanges — the quotes glue onto the
  // tokens. Walk it quote-aware instead: runs of unquoted letters ARE the tokens, in order.
  const runs: string[] = [];
  let cur = '';
  let inQuote = false;
  for (const ch of format) {
    if (ch === "'") {
      inQuote = !inQuote;
      if (cur) {
        runs.push(cur);
        cur = '';
      }
      continue;
    }
    if (!inQuote && /[A-Za-z]/.test(ch)) {
      cur += ch;
    } else if (cur) {
      runs.push(cur);
      cur = '';
    }
  }
  if (cur) runs.push(cur);
  return runs;
}

// Segment-typing model, like a native <input type=date>. A digit
// typed into a segment edits only that segment; when the segment is complete
// (2 digits for month/day/hour/minute, 4 for year, or a first digit that can
// only be a whole value — month 7, day 4, minute 6) the selection advances to
// the next segment. Separator keys jump to the next segment; a / p toggle the
// meridiem. Selecting a segment with the mouse and typing replaces only it.
// Only all-numeric formats (plus the meridiem) use the segment model; a format with a
// month name ("MMM d, yyyy" from dateStyle 'medium') keeps free typing, as before.
function isNumericSegmentFormat(tokens: string[]): boolean {
  return tokens.every((t) => /^(M{1,2}|d{1,2}|y+|h{1,2}|H{1,2}|m{1,2}|s{1,2}|a+)$/.test(t));
}
function segmentCapacity(token: string): number {
  return token[0] === 'y' ? (token.length >= 4 ? 4 : 2) : 2;
}
// Highest first digit that could still be followed by a second digit.
function segmentFirstDigitMax(token: string): number | null {
  switch (token[0]) {
    case 'M':
    case 'h':
      return 1;
    case 'H':
      return 2;
    case 'd':
      return 3;
    case 'm':
    case 's':
      return 5;
    default:
      return null;
  }
}
function segmentIndexAt(segs: Array<{ start: number; end: number }>, caret: number): number {
  let idx = 0;
  for (let i = 0; i < segs.length; i++) if (caret >= segs[i].start) idx = i;
  return idx;
}
// After a digit landed, select the next segment when the current one is complete.
function autoAdvanceIfComplete(input: HTMLInputElement, format: string): boolean {
  const segs = getSegmentRanges(input.value);
  const tokens = getFormatTokenRuns(format);
  if (segs.length === 0 || segs.length !== tokens.length) return false;
  const caret = input.selectionStart ?? 0;
  if (caret !== (input.selectionEnd ?? caret)) return false;
  const idx = segmentIndexAt(segs, caret);
  const seg = segs[idx];
  const token = tokens[idx];
  if (caret !== seg.end || idx >= segs.length - 1) return false;
  const text = input.value.slice(seg.start, seg.end);
  if (!/^\d+$/.test(text)) return false;
  const firstMax = segmentFirstDigitMax(token);
  const complete =
    text.length >= segmentCapacity(token) ||
    (text.length === 1 && firstMax != null && Number(text) > firstMax);
  if (!complete) return false;
  const next = segs[idx + 1];
  input.setSelectionRange(next.start, next.end);
  // A programmatic selection never scrolls the input; reveal the segment.
  scrollSegmentIntoView(input, next);
  return true;
}

function stepDateSegment(args: {
  base: Date;
  value: string;
  format: string;
  caret: number;
  direction: 1 | -1;
}): { date: Date; segIndex: number } | null {
  const { base, value, format, caret, direction } = args;
  if (!(base instanceof Date) || isNaN(base.getTime())) return null;
  const valueSegs = getSegmentRanges(value);
  const tokenRuns = getFormatTokenRuns(format);
  if (valueSegs.length === 0 || tokenRuns.length === 0) return null;
  // Segment containing the caret; a caret sitting on a separator belongs to the segment
  // to its left. Before the first segment → the first.
  let segIndex = 0;
  for (let i = 0; i < valueSegs.length; i++) {
    if (caret >= valueSegs[i].start) segIndex = i;
  }
  const token = tokenRuns[Math.min(segIndex, tokenRuns.length - 1)];
  const next = new Date(base.getTime());
  const kind = token[0];
  if (kind === 'y') next.setFullYear(next.getFullYear() + direction);
  else if (kind === 'M') next.setMonth(next.getMonth() + direction);
  else if (kind === 'd') next.setDate(next.getDate() + direction);
  else if (kind === 'h' || kind === 'H') next.setHours(next.getHours() + direction);
  else if (kind === 'm') next.setMinutes(next.getMinutes() + direction);
  else if (kind === 's') next.setSeconds(next.getSeconds() + direction);
  else if (kind === 'a')
    next.setHours(next.getHours() < 12 ? next.getHours() + 12 : next.getHours() - 12);
  else return null; // unknown token — keep the session alive, change nothing
  if (isNaN(next.getTime())) return null;
  return { date: next, segIndex };
}

function scrollSelectedTimeOptionIntoView(): void {
  if (typeof document === 'undefined') return;
  const selected = document.querySelector(
    '.react-datepicker__time-list-item--selected'
  ) as HTMLElement | null;
  if (!selected || typeof selected.scrollIntoView !== 'function') return;
  selected.scrollIntoView({ block: 'nearest' });
}

// ---------------------------------------------------------------------------
// Locale registration: now centralized in `../datePicker/DatePickerPrimitive`.
// The locale-key resolution helper is re-exported from `@gridforge/core` as
// `resolvePickerLocaleKey`; this alias preserves the prior import shape for
// any internal consumer that imported it from DateEditor.
// ---------------------------------------------------------------------------

export { resolvePickerLocaleKey as resolveDatePickerLocaleKey } from '@gridforge/core';

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

export interface DateEditorProps {
  /** Added to / merged over the editor's root (`renderDefaultEditor`). */
  className?: string;
  style?: React.CSSProperties;
  value: any;
  formatType: 'date' | 'datetime' | 'time';
  formatOptions?: ColumnFormat;
  parser?: (value: string) => any;
  /** date-only opt-in: show Apply/Cancel footer. Default 'immediate' (commit on day-click). */
  dateCommitMode?: 'immediate' | 'apply';
  /** time-only opt-in: show Apply/Cancel footer. Default 'immediate' (commit on slot-click). */
  timeCommitMode?: 'immediate' | 'apply';
  pickerLocaleKey: string | undefined;
  pickerUses12Hour: boolean;
  /**
   * Grid-wide `config.formatting.defaultLocale`. Used together with
   * `formatOptions` to derive the picker's display format via
   * `resolveDisplayDateFormat` (format synthesis). When undefined, the picker uses the browser/platform
   * locale's defaults.
   */
  formattingDefaultLocale?: string;
  isEditing: boolean;
  syncEditValueRef?: (v: string) => void;
  onValueChange: (v: any) => void;
  onCommitAndNavigate?: (direction: 'up' | 'down' | 'left' | 'right') => void;
  /**
   * Ctrl/Cmd+Enter commits this value into every selected cell. Returns
   * `true` when handled; `false` falls back to plain Enter. Supplied by EditorHost.
   */
  onCommitToSelection?: (value: unknown) => boolean;
  onArmSkipNextBlurSave: () => void;
  /**
   * Click-away commit, mirroring the `TextEditor` / `BooleanEditor` wiring. Bound to the
   * wrapper (React delegates `focusout`, which bubbles from the picker's input) rather than
   * react-datepicker's own `onBlur`, which it only forwards while the calendar is already
   * closed. Without this the datetime editor's outside-click close leaves the edit session
   * open with focus on `<body>` — no element handles keys, so the cell goes dead.
   */
  onBlur?: (e: React.FocusEvent<HTMLElement>) => void;
  onFocusReceived?: () => void;
  cancelOnEscape?: boolean;
  editOpenedByInteractionIdRef?: React.MutableRefObject<number | null>;
  interactionIdRef?: React.MutableRefObject<number>;
  editStartMode?: 'select-all' | 'caret-end';
  /**
   * Accessible name forwarded to react-datepicker as `ariaLabel` so the underlying input
   * exposes the column name to screen readers.
   */
  ariaLabel?: string;
  /**
   * Invalid state, mirroring the `TextEditor` / `BooleanEditor` wiring. Forwarded to
   * react-datepicker as `ariaInvalid` so the input carries `aria-invalid`. Without it the
   * attribute was absent entirely on date-like editors — not merely `"false"` — so assistive
   * tech had no invalid state to announce and DevTools showed nothing.
   */
  showValidationError?: boolean;
  /** Id of the validation message element, surfaced as `aria-describedby` while invalid. */
  errorMessageId?: string;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export const DateEditor = forwardRef<EditorHandle, DateEditorProps>(
  (
    {
      className,
      style,
      value,
      formatType,
      formatOptions,
      parser,
      dateCommitMode = 'immediate',
      timeCommitMode = 'immediate',
      pickerLocaleKey,
      pickerUses12Hour,
      formattingDefaultLocale,
      isEditing,
      syncEditValueRef,
      onValueChange,
      onCommitAndNavigate,
      onCommitToSelection,
      onArmSkipNextBlurSave,
      onBlur,
      onFocusReceived,
      cancelOnEscape = true,
      editOpenedByInteractionIdRef,
      interactionIdRef,
      editStartMode = 'select-all',
      ariaLabel,
      showValidationError = false,
      errorMessageId,
    },
    ref
  ) => {
    const datePickerRef = useRef<CalendarPickerHandle | null>(null);
    const datePickerWrapperRef = useRef<HTMLDivElement>(null);

    const [selectedDate, setSelectedDate] = useState<Date | null>(null);

    // After an ↑/↓ step re-renders the controlled input, restore the selection to
    // the stepped segment so repeated presses keep stepping the same part. Runs as a layout
    // effect (post-commit, pre-paint) because the value replacement resets the caret to the
    // input's end.
    const pendingStepReselectRef = useRef<number | null>(null);
    useLayoutEffect(() => {
      const segIndex = pendingStepReselectRef.current;
      if (segIndex == null) return;
      pendingStepReselectRef.current = null;
      const input = datePickerWrapperRef.current?.querySelector('input');
      if (!input || typeof input.setSelectionRange !== 'function') return;
      const segs = getSegmentRanges(input.value);
      const seg = segs[Math.min(segIndex, segs.length - 1)];
      if (seg) {
        input.setSelectionRange(seg.start, seg.end);
        // Keep the stepped segment visible in overflowing cells.
        scrollSegmentIntoView(input, seg);
      }
    }, [selectedDate]);
    const selectedDateRef = useRef<Date | null>(null);
    const dateInputDraftRef = useRef<string | null>(null);
    const isDateTypingDraftRef = useRef(false);
    // The activating keystroke, held between initialize() and focusAndSelect().
    const typingSeedRef = useRef<string | null>(null);
    // True after an auto-advance until the next non-separator key, so
    // the separator(s) the user was going to type anyway ("08" → "/", or the
    // two-character ", " before the time) never skip a second segment.
    const justAdvancedRef = useRef(false);
    const isTimeKeyboardNavigateRef = useRef(false);
    const committedFromPickerSelectRef = useRef(false);
    // Enter just cleared the cell. react-datepicker's own Enter handling (time-only list) then
    // "selects" the time it still holds and calls `onChange` with it: ignored until this event ends.
    const clearedByEnterRef = useRef(false);

    // Keep a stable ref to value so handle methods always read the latest.
    const valueRef = useRef(value);
    valueRef.current = value;

    // Completion: the wrapper's onBlur delegate only sees focusout from elements
    // INSIDE the wrapper. After ↑/↓ moves focus onto a calendar day, focus lives in the
    // PORTAL — a subsequent click-away blurs the day, the wrapper never hears it, and the
    // session gets stuck again (the exact defect the blur wiring exists to fix). Delegate
    // portal focusout to the same host handler, but only when focus genuinely leaves the
    // editor surface: moves within the portal (day→day, day→Apply) and back into the
    // wrapper/cell (Escape's sendFocusBackToInput) must stay silent.
    const onBlurRef = useRef(onBlur);
    onBlurRef.current = onBlur;
    useEffect(() => {
      const portalRoot = getGridForgePortalRoot();
      if (!portalRoot) return;
      // The verdict is DEFERRED one tick: react-datepicker re-creates day nodes as it moves
      // its roving tabindex, and the swapped-out focused node fires a transient focusout to
      // <body> that is synchronously indistinguishable from a real click-away. One tick later
      // the two diverge — keyboard navigation has refocused the new day (focus back inside
      // the portal), while a genuine click-away leaves focus outside for good.
      let pending: ReturnType<typeof setTimeout> | null = null;
      const onPortalFocusOut = () => {
        if (pending != null) clearTimeout(pending);
        pending = setTimeout(() => {
          pending = null;
          const wrapper = datePickerWrapperRef.current;
          // Unmounted mid-tick (commit/cancel already closed the session) — nothing to do.
          if (!wrapper) return;
          const active = document.activeElement;
          const cell = wrapper.closest('.gf-cell');
          if (
            active &&
            active !== document.body &&
            (portalRoot.contains(active) || wrapper.contains(active) || (cell && cell.contains(active)))
          ) {
            return;
          }
          // Forward with the WRAPPER as target: handleBlur's lifecycle guard drops events
          // whose target left the DOM, and by this tick the calendar (and the original day
          // node) may already be unmounted. handleBlur only reads target / relatedTarget /
          // currentTarget; its own guards (same-interaction, armed-skip) still apply.
          onBlurRef.current?.({
            relatedTarget: null,
            target: wrapper,
            currentTarget: wrapper,
          } as unknown as React.FocusEvent<HTMLElement>);
        }, 0);
      };
      portalRoot.addEventListener('focusout', onPortalFocusOut);
      return () => {
        if (pending != null) clearTimeout(pending);
        portalRoot.removeEventListener('focusout', onPortalFocusOut);
      };
    }, []);

    // datetime always uses Apply/Cancel; date/time use it only when their respective mode prop is 'apply'.
    const isDateApplyMode = dateCommitMode === 'apply';
    const isTimeApplyMode = timeCommitMode === 'apply';

    // Stable ref to onArmSkipNextBlurSave and onValueChange so calendarContainer
    // can use a stable memoized function without stale closures.
    const onArmSkipNextBlurSaveRef = useRef(onArmSkipNextBlurSave);
    onArmSkipNextBlurSaveRef.current = onArmSkipNextBlurSave;
    const onValueChangeRef = useRef(onValueChange);
    onValueChangeRef.current = onValueChange;

    // Stable ref to resolveDateCommitValue so getValue() in useImperativeHandle
    // (empty deps) always calls the latest version with current selectedDate.
    const resolveDateCommitValueRef = useRef<() => Date | null>(() => null);
    resolveDateCommitValueRef.current = (): Date | null => {
      const draft = dateInputDraftRef.current;
      if (draft != null) {
        // An emptied input is a deliberate clear, for time as well: no fallback to the picker's
        // selection.
        if (draft.trim() === '') return null;
        const base =
          selectedDateRef.current ?? selectedDate ?? valueToDate(valueRef.current) ?? new Date();
        // Strict against the display format, never the column `parser` (core's
        // `parseValue('date')` is `new Date(raw)` — "7" → July 1 2001). The user
        // types in the format the input shows; that is the only contract.
        const parsedDate = parseDraftStrict(draft, resolvedDisplayFormat, base);
        if (parsedDate instanceof Date && !isNaN(parsedDate.getTime())) {
          return parsedDate;
        }
        if (formatType === 'time') {
          const fallback = selectedDateRef.current ?? selectedDate ?? valueToDate(valueRef.current);
          if (fallback instanceof Date && !isNaN(fallback.getTime())) return fallback;
        }
        return null;
      }
      const fallback = selectedDateRef.current ?? selectedDate ?? valueToDate(valueRef.current);
      if (fallback instanceof Date && !isNaN(fallback.getTime())) return fallback;
      return null;
    };

    // ---------------------------------------------------------------------------
    // Stable memoized calendarContainer — MUST NOT be an inline function.
    //
    // react-datepicker renders the calendar inside a ClickOutsideWrapper whose
    // detectRef is set to the ClickOutsideWrapper's div. When the calendarContainer
    // prop changes reference (e.g. due to blur → setState in react-datepicker),
    // React treats it as a new component type and unmounts/remounts the calendar
    // content, resetting detectRef. The native document.mousedown listener then
    // fires with a stale target no longer in the DOM, so contains() returns false
    // and ClickOutsideWrapper incorrectly fires onClickOutside → closes the picker.
    //
    // Memoizing by [formatType, isDateApplyMode, isTimeApplyMode] keeps the
    // reference stable for the lifetime of an edit session. All mutable values
    // (valueRef, resolveDateCommitValueRef, etc.) are accessed through refs so
    // the closure never goes stale.
    // ---------------------------------------------------------------------------
    const showApplyFooter =
      formatType === 'datetime' ||
      (formatType === 'date' && isDateApplyMode) ||
      (formatType === 'time' && isTimeApplyMode);

    const stableCalendarContainer = useMemo(() => {
      if (!showApplyFooter) return undefined;
      // Named rather than an anonymous arrow so React DevTools and `react/display-name`
      // both have something to show for this calendar container.
      return function StableCalendarContainer(props: {
        className?: string;
        children?: React.ReactNode;
      }) {
        return (
        <CalendarWithFooterContainer
          className={props.className}
          onBodyMouseDown={() => onArmSkipNextBlurSaveRef.current()}
          footer={
            <>
              <button
                type="button"
                className="gf-datepicker-apply-btn gf-datepicker-apply-btn-secondary"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onArmSkipNextBlurSaveRef.current();
                  onValueChangeRef.current(valueRef.current);
                  setSelectedDate(null);
                  dateInputDraftRef.current = null;
                  isDateTypingDraftRef.current = false;
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="gf-datepicker-apply-btn gf-datepicker-apply-btn-primary"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  const toCommit = resolveDateCommitValueRef.current();
                  const cleared = dateInputDraftRef.current?.trim() === '';
                  if (!toCommit && !cleared) return;
                  onArmSkipNextBlurSaveRef.current();
                  onValueChangeRef.current(toCommit);
                  setSelectedDate(null);
                  dateInputDraftRef.current = null;
                  isDateTypingDraftRef.current = false;
                }}
              >
                Ok
              </button>
            </>
          }
        >
          {props.children}
        </CalendarWithFooterContainer>
        );
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [formatType, isDateApplyMode, isTimeApplyMode, showApplyFooter]);

    useImperativeHandle(
      ref,
      () => ({
        initialize(opts: InitializeOpts) {
          // Sync the initial date value into the external edit-value ref so that
          // click-away commit (which reads editValueRef) gets a parseable ISO string.
          const initialDate = valueToDate(valueRef.current);
          syncEditValueRef?.(initialDate ? initialDate.toISOString() : '');
          // On a typing activation the engine seeds `editValue` with the
          // key that opened the session. Keep it until focusAndSelect knows the
          // activation source; only a single printable character is ever a seed.
          typingSeedRef.current =
            typeof opts.editValue === 'string' && opts.editValue.length === 1
              ? opts.editValue
              : null;
        },

        focusAndSelect(opts: FocusSelectOpts) {
          // Mouse-click activation (pointer) opens the picker immediately — the user
          // explicitly clicked the cell so the calendar is expected. Keyboard navigation
          // and Tab keep the picker closed; the user opens it via the icon button.
          // preventScroll: true prevents focus-triggered scroll from firing
          // handleScrollWhileDateLikeEditing and cancelling the edit session.
          const input = datePickerWrapperRef.current?.querySelector(
            'input'
          ) as HTMLInputElement | null;
          if (input) {
            input.focus({ preventScroll: true });
            if (opts.editActivationSource === 'pointer') {
              datePickerRef.current?.setOpen(true);
            }
            // Apply first-segment selection/positioning for all activation sources,
            // including 'typing' (date editors do not act on the typed character;
            // positioning at the first segment lets the user start typing the new value).
            const mode = opts.editStartMode ?? editStartMode;
            const segEnd = getFirstSegmentEnd(input.value);
            if (mode === 'caret-end') {
              input.setSelectionRange(segEnd, segEnd);
            } else {
              // select-all: highlight first segment only
              input.setSelectionRange(0, segEnd);
            }
            // The keystroke that opened the session was consumed by the
            // grid, never by this input. Replay it into the selected first segment
            // as a typing draft (onChangeRaw), commit-on-Enter / revert-on-Escape
            // like any typed text, then apply the same auto-advance a typed digit
            // gets — so "0","8","/","2","0","/","1","9","9","5" over "05/15/1990"
            // yields "08/20/1995".
            const seed = typingSeedRef.current;
            typingSeedRef.current = null;
            if (
              opts.editActivationSource === 'typing' &&
              /^\d$/.test(seed ?? '') &&
              isNumericSegmentFormat(getFormatTokenRuns(resolvedDisplayFormat))
            ) {
              // Commit react-datepicker's `focused: true` (queued by the focus()
              // above) first: its componentDidUpdate discards the raw input text
              // and re-formats whenever `selected` changes while it still believes
              // the input is unfocused — which would turn "7/15/1990" back into
              // "07/15/1990" and strand the caret.
              flushSync(() => {});
              insertAsTyped(input, seed as string);
              justAdvancedRef.current = autoAdvanceIfComplete(input, resolvedDisplayFormat);
            }
          }
        },

        getValue() {
          const resolved = resolveDateCommitValueRef.current();
          // A non-empty draft that does not parse must not commit as
          // `null` (which blanks the cell) on click-away — hand back the original
          // value so the blur is a no-op revert. An empty draft still clears.
          const draft = dateInputDraftRef.current;
          if (resolved == null && draft != null && draft.trim() !== '') {
            return valueToDate(valueRef.current);
          }
          return resolved;
        },

        getAnchorElement() {
          const dateInput = datePickerWrapperRef.current?.querySelector(
            'input'
          ) as HTMLInputElement | null;
          return dateInput ?? datePickerWrapperRef.current ?? null;
        },

        persistSelection() {
          /* no-op: date editor has no cursor position to persist */
        },

        blur() {
          const input = datePickerWrapperRef.current?.querySelector(
            'input'
          ) as HTMLInputElement | null;
          input?.blur();
        },
      }),
      [] // stable: all methods use refs or the resolveDateCommitValueRef pattern
    );

    const pickerSelected = (selectedDate ?? valueToDate(value)) ?? null;
    const pickerTimeIntervals =
      formatType === 'time'
        ? ((pickerSelected?.getMinutes?.() ?? 0) % 5 === 0 ? 5 : 1)
        : 15;

    // Derive react-datepicker `dateFormat` from the same Intl chain the cell
    // formatter consumes (no hard-coded `MM/dd/yyyy` block).
    const resolvedDisplayFormat = useMemo(
      () =>
        resolveDisplayDateFormat({
          formatType,
          locale: formatOptions?.locale,
          defaultLocale: formattingDefaultLocale,
          dateStyle: formatOptions?.dateStyle,
          timeStyle: formatOptions?.timeStyle,
          hour12: formatOptions?.hour12,
          hourCycle: formatOptions?.hourCycle,
        }).displayFormat,
      [
        formatType,
        formatOptions?.locale,
        formattingDefaultLocale,
        formatOptions?.dateStyle,
        formatOptions?.timeStyle,
        formatOptions?.hour12,
        formatOptions?.hourCycle,
      ],
    );

    return (
      <div
        ref={datePickerWrapperRef}
        className={className ? `gf-datepicker-editor ${className}` : 'gf-datepicker-editor'}
        style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', ...style }}
        onFocus={onFocusReceived}
        onBlur={onBlur}
      >
        <CalendarPicker
          ref={datePickerRef}
          ariaLabel={ariaLabel}
          ariaInvalid={showValidationError ? 'true' : 'false'}
          ariaDescribedBy={showValidationError ? errorMessageId : undefined}
          selected={pickerSelected ?? undefined}
          onChange={(date: Date | null, event?: React.SyntheticEvent<HTMLElement>) => {
            if (!date || clearedByEnterRef.current) return;
            selectedDateRef.current = date;
            setSelectedDate(date);
            // In Ok/Cancel modes (datetime always; date/time when
            // `apply`) a picker pick must stay behind the footer, so it does not
            // reach the engine buffer — only a TYPED draft (or an ArrowUp/ArrowDown
            // step, see the segment-step branch) does. The grid's click-away path
            // then commits that buffer (like an immediate-mode date cell) and still
            // discards a bare pick.
            const okCancelMode =
              formatType === 'datetime' ||
              (formatType === 'date' && isDateApplyMode) ||
              (formatType === 'time' && isTimeApplyMode);
            // A pick comes from the calendar or time list; typed text comes from the input.
            const fromInput = (event?.target as Element | null)?.tagName === 'INPUT';
            if (okCancelMode && !fromInput) {
              // A pick after typing replaces the typed draft and also waits for Ok, so the
              // buffer goes back to the original value and click-away discards both.
              isDateTypingDraftRef.current = false;
              dateInputDraftRef.current = null;
              const original = valueToDate(valueRef.current);
              syncEditValueRef?.(original ? original.toISOString() : '');
            } else {
              // Typed text (onChangeRaw already set the typing flag) or an immediate-mode
              // pick, which commits right below anyway.
              syncEditValueRef?.(date.toISOString());
            }
            // A pick from the list or calendar after the input was emptied commits the pick instead
            // of a clear. So does a keyboard pick after other typed text; a mouse pick keeps its
            // earlier behaviour.
            // The time list reports no event; the focused item tells where the pick came from.
            const picked = (event?.target ?? document.activeElement) as Element | null;
            const byKeyboard = !!picked?.closest?.('[data-gf-keyboard]');
            if (!fromInput && (byKeyboard || dateInputDraftRef.current?.trim() === '')) {
              isDateTypingDraftRef.current = false;
              dateInputDraftRef.current = null;
            }
            // Typing into the DatePicker input should stay draft-only until Enter/Tab/blur.
            if (isDateTypingDraftRef.current) {
              return;
            }
            dateInputDraftRef.current = null;
            isDateTypingDraftRef.current = false;
            if (formatType === 'time' && isTimeKeyboardNavigateRef.current) {
              // Keep time-only ArrowUp/ArrowDown interactions draft-only so users can
              // navigate the picker list with keyboard before committing.
              isTimeKeyboardNavigateRef.current = false;
              return;
            }
            if (formatType === 'date') {
              if (isDateApplyMode) {
                // Apply mode: keep selection as draft, commit only via Apply button.
                return;
              }
              committedFromPickerSelectRef.current = true;
              onArmSkipNextBlurSave();
              onValueChange(date);
              selectedDateRef.current = null;
              setSelectedDate(null);
            } else if (formatType === 'time') {
              if (isTimeApplyMode) {
                // Apply mode: keep selection as draft, commit only via Apply button.
                return;
              }
              isTimeKeyboardNavigateRef.current = false;
              committedFromPickerSelectRef.current = true;
              onArmSkipNextBlurSave();
              onValueChange(date);
              selectedDateRef.current = null;
              setSelectedDate(null);
            }
            // datetime: no auto-commit on selection; commit only on Enter / Tab / Apply button
          }}
          // The library reports no change when the day typed is the day picked, so a keyboard pick
          // of it in an immediate date cell is saved here.
          onSelect={(date: Date | null, event?: React.SyntheticEvent<HTMLElement>) => {
            if (formatType !== 'date' || isDateApplyMode || !isDateTypingDraftRef.current) return;
            if (!date || !(event?.target as Element | null)?.closest?.('[data-gf-keyboard]')) return;
            isDateTypingDraftRef.current = false;
            dateInputDraftRef.current = null;
            committedFromPickerSelectRef.current = true;
            onArmSkipNextBlurSave();
            onValueChange(date);
            selectedDateRef.current = null;
            setSelectedDate(null);
          }}
          onChangeRaw={(
            event?:
              | React.KeyboardEvent<HTMLElement>
              | React.MouseEvent<HTMLElement>
          ) => {
            const target = event?.target as HTMLInputElement | null;
            // react-datepicker also routes calendar day clicks through onChangeRaw with the
            // day element as target — no `value` there, and it is not typing.
            if (!target || typeof target.value !== 'string') return;
            isDateTypingDraftRef.current = true;
            clearedByEnterRef.current = false;
            dateInputDraftRef.current = target.value;
            // The engine's edit buffer is what the grid-level commit paths
            // (click-away on another cell, Enter bubbling to the grid handler) parse
            // with `new Date(...)`. Never hand them the raw draft — a half-typed "7"
            // became July 1 2001 that way. Sync the strict parse when there is one,
            // else the original value, so those paths commit a no-op instead.
            {
              const syncBase =
                selectedDateRef.current ?? selectedDate ?? valueToDate(valueRef.current) ?? new Date();
              // Deliberately NOT the column `parser` here: core `parseValue('date')`
              // is `new Date(raw)` and is exactly the lenient path being closed.
              const strict = parseDraftStrict(target.value, resolvedDisplayFormat, syncBase);
              const fallback = valueToDate(valueRef.current);
              // An emptied input is a deliberate clear and must stay clearable. A single space, not '':
              // '' is what an untouched editor over a value it cannot read starts with.
              syncEditValueRef?.(
                target.value.trim() === ''
                  ? ' '
                  : strict
                    ? strict.toISOString()
                    : fallback
                      ? fallback.toISOString()
                      : ''
              );
            }
            // Time-only UX: keep typed value and picker selection in sync live (when parseable).
            if (formatType === 'time') {
              const raw = target.value ?? '';
              const trimmed = raw.trim();
              if (trimmed === '') {
                selectedDateRef.current = null;
                setSelectedDate(null);
                return;
              }
              const base = (selectedDateRef.current ??
                selectedDate ??
                valueToDate(value) ??
                new Date()) as Date;
              // The app's own `format.parse` first. Never the core fallback: it ends in
              // `new Date(raw)`, which reads a half-typed "01/" as 1 Jan 2001, and this
              // selection is what a draft that does not parse falls back to on commit.
              const fromApp = formatOptions?.parse ? parser?.(raw) : null;
              const parsedDate =
                (fromApp instanceof Date && !isNaN(fromApp.getTime()) ? fromApp : null) ??
                parseTimeDraftToDate(trimmed, base, pickerUses12Hour) ??
                parseDraftStrict(trimmed, resolvedDisplayFormat, base);
              const dateForPicker = parsedDate instanceof Date ? parsedDate : null;
              if (dateForPicker && !isNaN(dateForPicker.getTime())) {
                selectedDateRef.current = dateForPicker;
                setSelectedDate(dateForPicker);
                syncEditValueRef?.(dateForPicker.toISOString());
                if (typeof requestAnimationFrame === 'function') {
                  requestAnimationFrame(() => {
                    scrollSelectedTimeOptionIntoView();
                  });
                } else {
                  setTimeout(() => {
                    scrollSelectedTimeOptionIntoView();
                  }, 0);
                }
              }
            }
          }}
          onCalendarClose={() => {
            // datetime always uses Apply/Cancel; date/time skip close-commit only when their mode is 'apply'.
            if (
              formatType === 'datetime' ||
              (formatType === 'date' && isDateApplyMode) ||
              (formatType === 'time' && isTimeApplyMode)
            ) return;
            if (committedFromPickerSelectRef.current) return;
            if (
              editOpenedByInteractionIdRef?.current != null &&
              interactionIdRef &&
              interactionIdRef.current === editOpenedByInteractionIdRef.current
            ) {
              return;
            }
            const toCommit = resolveDateCommitValueRef.current();
            if (toCommit) {
              onArmSkipNextBlurSave();
              onValueChange(toCommit);
              selectedDateRef.current = null;
              setSelectedDate(null);
              dateInputDraftRef.current = null;
              isDateTypingDraftRef.current = false;
            }
          }}
          onKeyDown={(e) => {
            // Segment typing (see segmentCapacity / autoAdvanceIfComplete).
            if (e.key.length !== 1) justAdvancedRef.current = false;
            if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
              const input = e.target as HTMLInputElement;
              const segs = getSegmentRanges(input.value);
              const tokens = getFormatTokenRuns(resolvedDisplayFormat);
              if (
                input &&
                typeof input.setSelectionRange === 'function' &&
                segs.length > 0 &&
                segs.length === tokens.length &&
                isNumericSegmentFormat(tokens)
              ) {
                const caret = input.selectionStart ?? 0;
                const selEnd = input.selectionEnd ?? caret;
                const idx = segmentIndexAt(segs, caret);
                const seg = segs[idx];
                const token = tokens[idx];
                const isDigit = /^\d$/.test(e.key);
                const isSep = /^[/:,.\-\s]$/.test(e.key);
                const isMeridiem = /^[aApP]$/.test(e.key) && token[0] === 'a';
                if (isSep) {
                  // Jump to the next segment — unless an auto-advance already did,
                  // in which case this is the separator the user was going to type
                  // anyway (and ", " must not skip two). Stays armed across
                  // consecutive separators; any other key disarms it below.
                  e.preventDefault();
                  if (!justAdvancedRef.current && idx < segs.length - 1) {
                    const next = segs[idx + 1];
                    input.setSelectionRange(next.start, next.end);
                    scrollSegmentIntoView(input, next);
                  }
                  return;
                }
                justAdvancedRef.current = false;
                if (token[0] === 'a') {
                  // Meridiem: only a / p mean anything; swallow digits and letters
                  // ("AM" typed literally must not become "AMM").
                  e.preventDefault();
                  if (isMeridiem) {
                    input.setSelectionRange(seg.start, seg.end);
                    insertAsTyped(input, e.key.toLowerCase() === 'a' ? 'AM' : 'PM');
                    scrollSegmentIntoView(input, { start: seg.start, end: seg.start + 2 });
                  }
                  return;
                }
                if (!isDigit) {
                  // Letters on a numeric segment never form a date.
                  e.preventDefault();
                  return;
                }
                {
                  // Segment already full and caret at its end: the digit belongs to
                  // the next segment (replacing it).
                  if (
                    caret === selEnd &&
                    caret === seg.end &&
                    seg.end - seg.start >= segmentCapacity(token) &&
                    idx < segs.length - 1
                  ) {
                    const next = segs[idx + 1];
                    input.setSelectionRange(next.start, next.end);
                    scrollSegmentIntoView(input, next);
                  }
                  // Let the browser insert the digit (replacing any selection),
                  // then advance once the segment is complete. The controlled
                  // re-render keeps DOM value and caret, so a macrotask is late
                  // enough and never fights it.
                  setTimeout(() => {
                    if (document.activeElement !== input) return;
                    justAdvancedRef.current = autoAdvanceIfComplete(input, resolvedDisplayFormat);
                  }, 0);
                }
              }
            }
            if (formatType === 'time' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') {
              isTimeKeyboardNavigateRef.current = false;
            }
            if (e.key === 'Escape') {
              e.preventDefault();
              if (cancelOnEscape) {
                onArmSkipNextBlurSave();
                onValueChange(valueRef.current);
                setSelectedDate(null);
                dateInputDraftRef.current = null;
                isDateTypingDraftRef.current = false;
                (e.target as HTMLElement).blur();
                return;
              }
              const toCommit = resolveDateCommitValueRef.current();
              if (toCommit != null) {
                onValueChange(toCommit);
                dateInputDraftRef.current = null;
                isDateTypingDraftRef.current = false;
              } else if (dateInputDraftRef.current == null) {
                onValueChange(valueRef.current);
              }
            } else if (e.key === 'Enter') {
              const toCommit = resolveDateCommitValueRef.current();
              // Ctrl/Cmd+Enter writes the value into the whole selection as one
              // fill (one undo step), calendar open or closed — this input owns Enter in both.
              if (toCommit && (e.ctrlKey || e.metaKey) && onCommitToSelection) {
                onArmSkipNextBlurSave();
                if (onCommitToSelection(toCommit)) {
                  e.preventDefault();
                  e.stopPropagation();
                  setSelectedDate(null);
                  dateInputDraftRef.current = null;
                  isDateTypingDraftRef.current = false;
                  return;
                }
              }
              // The input was emptied: Enter clears the cell, like a click away does.
              const cleared = dateInputDraftRef.current?.trim() === '' && valueRef.current != null;
              // Typed text that is not a date or time commits nothing: the edit stays open.
              if (toCommit || cleared) {
                clearedByEnterRef.current = cleared;
                // react-datepicker's own Enter handling runs right after this handler, in the same
                // event; the flag only has to cover that, not the picks that follow.
                if (cleared) queueMicrotask(() => (clearedByEnterRef.current = false));
                onArmSkipNextBlurSave();
                onValueChange(toCommit);
                setSelectedDate(null);
                dateInputDraftRef.current = null;
                isDateTypingDraftRef.current = false;
                onCommitAndNavigate?.(e.shiftKey ? 'up' : 'down');
              }
            } else if (e.key === 'Tab') {
              e.preventDefault();
              // Prevent document-level grid keydown (Tab navigation) from also seeing this event.
              e.stopPropagation();
              const toCommit = resolveDateCommitValueRef.current();
              const cleared = dateInputDraftRef.current?.trim() === '' && valueRef.current != null;
              if ((toCommit && !valuesEqual(toCommit, valueRef.current)) || cleared) {
                onArmSkipNextBlurSave();
                onValueChange(toCommit);
                dateInputDraftRef.current = null;
                isDateTypingDraftRef.current = false;
              }
              onArmSkipNextBlurSave();
              setSelectedDate(null);
              onCommitAndNavigate?.(e.shiftKey ? 'left' : 'right');
            } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
              // Jump between date/time segments (month → day → year, hour → minute, etc.)
              // rather than moving character-by-character, which is the text-input default.
              const input = e.target as HTMLInputElement;
              if (input && typeof input.setSelectionRange === 'function') {
                const segments = getSegmentRanges(input.value);
                if (segments.length > 1) {
                  e.preventDefault();
                  e.stopPropagation();
                  const cursorPos = input.selectionStart ?? 0;
                  const target =
                    e.key === 'ArrowRight'
                      ? (segments.find((s) => s.start > cursorPos) ??
                        segments[segments.length - 1])
                      : ([...segments].reverse().find((s) => s.start < cursorPos) ??
                        segments[0]);
                  input.setSelectionRange(target.start, target.end);
                  // Keep the target segment visible in overflowing cells.
                  scrollSegmentIntoView(input, target);
                }
              }
            } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              // With the picker OPEN the library owns ↑/↓ (calendar / time-list navigation)
              // and preventDefaults it itself — keep that path untouched.
              if (datePickerRef.current?.isCalendarOpen?.() === true) {
                if (formatType === 'time') {
                  isTimeKeyboardNavigateRef.current = true;
                }
                e.stopPropagation();
                return;
              }
              // Picker CLOSED: step the date/time segment under the caret.
              // `preventDefault` also keeps the session alive by construction:
              // nothing is left for the browser default or the grid handler to do.
              e.preventDefault();
              e.stopPropagation();
              isTimeKeyboardNavigateRef.current = false;
              const input = e.target as HTMLInputElement;
              if (!input || typeof input.setSelectionRange !== 'function') return;
              const direction = e.key === 'ArrowUp' ? 1 : -1;
              const stepped = stepDateSegment({
                base: resolveDateCommitValueRef.current() ?? new Date(),
                value: input.value,
                format: resolvedDisplayFormat,
                caret: input.selectionStart ?? 0,
                direction,
              });
              if (!stepped) return;
              // Same state writes as a picker selection, but WITHOUT committing — the
              // stepped value stays a draft until Enter / Tab / blur, exactly like typing.
              selectedDateRef.current = stepped.date;
              setSelectedDate(stepped.date);
              dateInputDraftRef.current = null;
              isDateTypingDraftRef.current = false;
              // After the draft is cleared, so a reader of the editor's value (the live `value`)
              // sees the stepped date, not the typed draft.
              syncEditValueRef?.(stepped.date.toISOString());
              // Re-select the same segment once the controlled input re-renders, so repeated
              // presses keep stepping the same part (segment WIDTH may change, e.g. 9→10).
              // Done in a layout effect keyed on `selectedDate`, NOT a rAF from here: the
              // browser resets the caret to the end when the controlled value is replaced,
              // and a rAF scheduled inside this handler loses that race — measured live as
              // press 2 stepping the meridiem instead of the month.
              pendingStepReselectRef.current = stepped.segIndex;
            }
          }}
          showTimeSelect={formatType === 'datetime' || formatType === 'time'}
          showTimeSelectOnly={formatType === 'time'}
          showMonthDropdown={formatType !== 'time'}
          showYearDropdown={formatType !== 'time'}
          dropdownMode="select"
          scrollableYearDropdown
          yearDropdownItemNumber={120}
          timeIntervals={pickerTimeIntervals}
          timeFormat={pickerUses12Hour ? 'h:mm aa' : 'HH:mm'}
          timeCaption="Time"
          shouldCloseOnSelect={
            formatType === 'date'
              ? !isDateApplyMode && !isDateTypingDraftRef.current
              : formatType === 'time'
                ? !isTimeApplyMode
                : false // datetime: never close on select
          }
          dateFormat={resolvedDisplayFormat}
          // Without this react-datepicker falls back to `new Date(raw)`
          // for anything its format parse rejects, so a half-typed "7" selects
          // July 1 2001 in the picker and pushes that ISO into the edit buffer.
          strictParsing
          preventOpenOnFocus
          className="gf-datepicker-input"
          calendarClassName="gf-datepicker"
          popperContainer={DatePickerPopperPortal}
          locale={pickerLocaleKey}
          calendarContainer={stableCalendarContainer}
        />
        <button
          type="button"
          tabIndex={-1}
          aria-label={formatType === 'time' ? 'Open time picker' : 'Open date picker'}
          className="gf-datepicker-icon-btn"
          style={{
            background: 'none',
            border: 'none',
            padding: '0 2px',
            margin: 0,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            flexShrink: 0,
            color: 'var(--gf-text-secondary, #6b7280)',
            lineHeight: 0,
          }}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            datePickerRef.current?.setOpen(true);
            const input = datePickerWrapperRef.current?.querySelector(
              'input'
            ) as HTMLInputElement | null;
            input?.focus({ preventScroll: true });
          }}
        >
          {formatType === 'time' ? (
            <svg
              width="14"
              height="14"
              viewBox="0 0 14 14"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
            >
              <circle cx="7" cy="7" r="5.4" stroke="currentColor" strokeWidth="1.2" />
              <line x1="7" y1="4" x2="7" y2="7.2" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
              <line x1="7" y1="7.2" x2="9.2" y2="9.4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
            </svg>
          ) : (
            <svg
              width="14"
              height="14"
              viewBox="0 0 14 14"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
            >
              <rect x="1.6" y="2.6" width="10.8" height="9.8" rx="1" stroke="currentColor" strokeWidth="1.2" />
              <line x1="1.6" y1="5.6" x2="12.4" y2="5.6" stroke="currentColor" strokeWidth="1.2" />
              <line x1="4.2" y1="1.2" x2="4.2" y2="4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
              <line x1="9.8" y1="1.2" x2="9.8" y2="4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
            </svg>
          )}
        </button>
      </div>
    );
  }
);

DateEditor.displayName = 'DateEditor';
