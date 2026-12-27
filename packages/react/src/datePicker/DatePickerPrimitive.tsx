/**
 * Shared date-picker primitive built on `react-datepicker`. Internal-only at
 * v1 (NOT re-exported from `packages/react/src/index.ts`). Consumed by
 * `DateEditor` (inline-cell editor) and `HeaderFilterDatePicker` (header
 * filter dispatcher).
 *
 * Owns:
 * - Nothing about locale registration: the loader registers the 12 keys when the
 *   lazy calendar module arrives (`calendarLoader.ts`).
 * - Popper-portal mount (carries `data-gf-datepicker-portal="true"` so that
 *   `GridPopover`'s click-outside listener can exempt clicks on calendar
 *   days from dismissing an outer popover).
 * - Apply/Cancel footer container (datetime + opt-in date/time apply mode).
 * - `role="dialog"` wrapper on the calendar surface (a11y).
 * - The calendar icon button next to the input (opens the calendar).
 * - Outside-click closing: a capture-phase `mousedown` listener on the owner
 *   document closes the calendar on a press outside its own input, icon and
 *   calendar, so only one calendar is open at a time. A press
 *   elsewhere inside the `GridPopover` that hosts the picker keeps it open,
 *   unless it lands on another picker.
 *
 * Does NOT own:
 * - Inline-edit-session bookkeeping (those props live on `DateEditor`).
 * - Closing the outer `GridPopover` (its own listener does that).
 */
import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import ReactDOM from 'react-dom';
import 'react-datepicker/dist/react-datepicker.css';
import { gridMessages } from '../a11y/gridMessages';
import { getGridForgePortalRoot } from '../overlay/getPortalRoot';
import {
  CalendarKeyDownContext,
  CalendarPicker,
  type CalendarPickerHandle,
} from './CalendarShellInput';

// Client-only layout effect (same as `CalendarShellInput`): the server render uses `useEffect`, so React
// prints no useLayoutEffect-on-the-server warning when a portal is rendered during SSR.
const useClientLayoutEffect = typeof document !== 'undefined' ? useLayoutEffect : useEffect;

/* ------------------------------------------------------------------ */
/* Portal — tagged with data-gf-datepicker-portal="true"               */
/* ------------------------------------------------------------------ */

/**
 * Renders the calendar popper into the shared GridForge portal root.
 * Wraps the children in a tag-carrying `<div>` so `GridPopover`'s
 * click-outside listener can identify clicks originating inside any
 * date-picker portal and exempt them from dismissing an outer popover.
 * The picker's own outside-click listener (`DatePickerPrimitive`) relies on
 * the same `data-gf-datepicker-portal` tag to keep its calendar open on a
 * press inside the calendar.
 */
export function DatePickerPopperPortal({
  children,
}: {
  children?: React.ReactNode;
}): React.ReactElement | null {
  const tagRef = useRef<HTMLDivElement | null>(null);
  // react-datepicker renders its month and year `<select>`s with no
  // accessible name and has no prop for one (9.1.0). Name them here, where both the
  // cell editor and the header-filter calendar pass through. The observer covers
  // dropdowns the library mounts after this portal's own commit.
  useClientLayoutEffect(() => {
    const root = tagRef.current;
    if (!root) return;
    const name = (): void => {
      for (const [selector, label] of [
        ['.react-datepicker__month-select', gridMessages.calendarMonthSelect()],
        ['.react-datepicker__year-select', gridMessages.calendarYearSelect()],
      ] as const) {
        root.querySelectorAll(selector).forEach((el) => {
          if (!el.hasAttribute('aria-label')) el.setAttribute('aria-label', label);
        });
      }
    };
    name();
    const observer = new MutationObserver(name);
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);
  const portalRoot = getGridForgePortalRoot();
  if (!portalRoot) return null;
  return ReactDOM.createPortal(
    <div
      ref={tagRef}
      data-gf-datepicker-portal="true"
      style={{ display: 'contents' }}
      // A key pressed in the calendar (days, times, dropdowns, Ok/Cancel) is not a grid key:
      // the grid would move the focused cell on it. Escape and Ctrl/Cmd shortcuts pass.
      onKeyDown={(e) => {
        if (e.key !== 'Escape' && !e.ctrlKey && !e.metaKey) e.stopPropagation();
      }}
    >
      {children}
    </div>,
    portalRoot,
  );
}

/* ------------------------------------------------------------------ */
/* Apply/Cancel footer container (datetime always; date/time on opt-in) */
/* ------------------------------------------------------------------ */

export interface CalendarWithFooterContainerProps {
  className?: string;
  children?: React.ReactNode;
  footer: React.ReactNode;
  /** Called on mousedown anywhere in the calendar body. */
  onBodyMouseDown?: () => void;
}

export function CalendarWithFooterContainer({
  className,
  children,
  footer,
  onBodyMouseDown,
}: CalendarWithFooterContainerProps): React.ReactElement {
  const calendarKeyDown = React.useContext(CalendarKeyDownContext);
  return (
    <div
      className="gf-datepicker-apply-shell"
      // Ok and Cancel are not days, so the picker hands their keys to nobody: Escape on them
      // goes to the input's handler like Escape on a day.
      onKeyDown={(e) => {
        const button = (e.target as Element).closest('[data-gf-keyboard] .gf-datepicker-apply-btn');
        if (e.key === 'Escape' && button) {
          calendarKeyDown?.(e);
        }
      }}
    >
      <div
        className={`${className ?? ''} gf-datepicker-apply-body`.trim()}
        onMouseDown={() => {
          // Do NOT preventDefault — react-datepicker needs normal mousedown
          // processing for day/time-slot selection.
          onBodyMouseDown?.();
        }}
      >
        {children}
      </div>
      <div
        className="gf-datepicker-apply-footer"
        // Prevent mousedown in the footer from triggering click-away
        // commit/cancel on outer click-outside listeners.
        onMouseDown={(e) => e.preventDefault()}
      >
        {footer}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* DatePickerPrimitive — the standalone calendar surface used by       */
/* HeaderFilterDatePicker. DateEditor still owns its own DatePicker    */
/* mount so its inline-edit-session contract is preserved verbatim.    */
/* ------------------------------------------------------------------ */

export type DatePickerCalendarMode = 'immediate' | 'apply';
export type DatePickerFormatType = 'date' | 'datetime' | 'time';

export interface DatePickerPrimitiveProps {
  /** Working date held by the picker. Null when no selection. */
  value: Date | null;
  /** Fires when the user commits a selection. */
  onChange: (next: Date | null) => void;
  /**
   * Fires on every native input event in the underlying `<input>` with the
   * raw user-typed string (e.g. partial typed values like `'2026'` that the
   * library's internal parser would otherwise swallow). Internal-only — NOT
   * surfaced to grid consumers; the `HeaderFilterDatePicker` wrapper is the
   * intended consumer for typed-input dispatch.
   *
   * The primitive emits the raw `event.target.value` verbatim; the
   * wrapper decides debounce / commit cadence / null-coercion semantics.
   *
   * Synthetic events that originate from a parent re-render syncing the
   * underlying `<input>` to a new `value` prop are NOT suppressed at this
   * layer — the wrapper layer owns the feedback-loop guard.
   */
  onChangeRaw?: (rawValue: string) => void;
  /**
   * Fires when the underlying `<input>` loses focus, with the current raw
   * string value. Used by `HeaderFilterDatePicker` under `commitMode: 'blur'`
   * to flush a buffered typed value on blur. Internal-only.
   *
   */
  onInputBlur?: (rawValue: string) => void;
  /**
   * Fires when the user presses Enter inside the underlying `<input>`, with
   * the current raw string value. Used by `HeaderFilterDatePicker` under
   * `commitMode: 'blur'` to flush a buffered typed value on Enter. Does NOT
   * suppress the existing apply-mode Enter handling — the primitive's
   * default `onKeyDown` logic runs first. Internal-only.
   *
   */
  onInputEnter?: (rawValue: string) => void;
  /** Determines calendar layout and time-spinner visibility. */
  formatType: DatePickerFormatType;
  /** Output of `resolveDisplayDateFormat` — drives calendar locale. */
  pickerLocaleKey: string | undefined;
  /** Output of `resolveDisplayDateFormat` — drives 12/24-hour spinner. */
  pickerUses12Hour: boolean;
  /** Output of `resolveDisplayDateFormat` — the react-datepicker dateFormat token. */
  displayFormat: string;
  /** Forwarded to the dialog aria-label. */
  ariaLabel: string;
  /**
   * `'immediate'` (default for `'date'` / `'time'`) commits on day-click /
   * slot-click. `'apply'` (default for `'datetime'`) renders Apply/Cancel
   * footer; commit only via Apply.
   */
  calendarMode?: DatePickerCalendarMode;
  /** Optional placeholder for the input. */
  placeholder?: string;
  /** Optional className on the wrapper. */
  className?: string;
}

export interface DatePickerPrimitiveHandle {
  /** Programmatically open the calendar popper. */
  open(): void;
  /** Programmatically close the calendar popper. */
  close(): void;
  /** Returns the underlying input element if mounted. */
  getInput(): HTMLInputElement | null;
}

export const DatePickerPrimitive = forwardRef<
  DatePickerPrimitiveHandle,
  DatePickerPrimitiveProps
>(function DatePickerPrimitive(
  {
    value,
    onChange,
    onChangeRaw,
    onInputBlur,
    onInputEnter,
    formatType,
    pickerLocaleKey,
    pickerUses12Hour,
    displayFormat,
    ariaLabel,
    calendarMode,
    placeholder,
    className,
  },
  ref,
): React.ReactElement {
  const datePickerRef = useRef<CalendarPickerHandle | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  // Default calendarMode: 'apply' for datetime, 'immediate' for date/time.
  const effectiveMode: DatePickerCalendarMode =
    calendarMode ?? (formatType === 'datetime' ? 'apply' : 'immediate');
  const showApplyFooter = effectiveMode === 'apply';

  // Draft date — held until Apply (when in apply mode).
  const draftRef = useRef<Date | null>(value);
  draftRef.current = value;

  useImperativeHandle(
    ref,
    () => ({
      open(): void {
        datePickerRef.current?.setOpen(true);
      },
      close(): void {
        datePickerRef.current?.setOpen(false);
      },
      getInput(): HTMLInputElement | null {
        return (
          (wrapperRef.current?.querySelector('input') as HTMLInputElement | null) ?? null
        );
      },
    }),
    [],
  );

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  // Stable ref for the raw-input callback so the JSX handler always sees the
  // latest function without forcing the underlying `<DatePicker>` to remount.
  const onChangeRawRef = useRef(onChangeRaw);
  onChangeRawRef.current = onChangeRaw;
  const onInputBlurRef = useRef(onInputBlur);
  onInputBlurRef.current = onInputBlur;
  const onInputEnterRef = useRef(onInputEnter);
  onInputEnterRef.current = onInputEnter;
  // Track the most recent raw string the input has shown — used by the blur
  // and Enter handlers to flush the typed value to the wrapper.
  const lastRawRef = useRef<string>('');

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
        footer={
          <>
            <button
              type="button"
              className="gf-datepicker-apply-btn gf-datepicker-apply-btn-secondary"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                // Cancel — close without commit.
                datePickerRef.current?.setOpen(false);
              }}
            >
              Cancel
            </button>
            <button
              type="button"
              className="gf-datepicker-apply-btn gf-datepicker-apply-btn-primary"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                const toCommit = draftRef.current;
                onChangeRef.current(toCommit);
                datePickerRef.current?.setOpen(false);
              }}
            >
              Ok
            </button>
          </>
        }
      >
        {/*
          Wrap the calendar body in a role="dialog" so screen readers
          announce the picker context. The wrapper uses `display: contents`
          so it is layout-transparent — the parent `.gf-datepicker-apply-body`
          flexes its children directly (calendar grid + time spinner)
          side-by-side. Without
          `display: contents`, the dialog wrapper acted as a block
          container and forced the time spinner BELOW the calendar.
        */}
        <div
          role="dialog"
          aria-label={ariaLabel}
          style={{ display: 'contents' }}
        >
          {props.children}
        </div>
      </CalendarWithFooterContainer>
      );
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showApplyFooter, ariaLabel]);

  // Close on a mousedown outside this picker, in the capture phase like
  // `GridPopover`.
  // The library's own outside-click listens on `document` in the bubble phase and skips a
  // `defaultPrevented` event, so it never sees a mousedown that a grid handler stopped or prevented
  // (another calendar icon, an operator or funnel trigger, a body cell): two popups stayed open.
  const [calendarOpen, setCalendarOpen] = useState(false);
  useEffect(() => {
    if (!calendarOpen) return;
    const doc = wrapperRef.current?.ownerDocument ?? document;
    const onMouseDown = (e: MouseEvent): void => {
      // The library's target rule: the innermost node, so a click inside a shadow root is not
      // read as a click on its host.
      const target = (e.composedPath?.()[0] ?? e.target) as Node;
      // Own input and icon: the calendar stays open, as with the library's ignore class.
      if (wrapperRef.current?.contains(target)) return;
      // Inside a calendar (days, time list, month and year selects, footer).
      if (target instanceof Element && target.closest('[data-gf-datepicker-portal="true"]')) return;
      // Inside the `GridPopover` that hosts this picker (operator select, Clear, Apply, empty
      // space): stays open.
      // Not another picker in the same popover (a second condition, the range start/end pair):
      // its input or icon closes this calendar, so one calendar is open at a time. Our own
      // wrapper returned above, so any `.gf-datepicker-editor` here is another picker's.
      const hostPopover = wrapperRef.current?.closest('[data-gf-popover="true"]');
      const inOtherPicker = target instanceof Element && !!target.closest('.gf-datepicker-editor');
      if (hostPopover?.contains(target) && !inOtherPicker) return;
      datePickerRef.current?.setOpen(false);
    };
    doc.addEventListener('mousedown', onMouseDown, true);
    return () => doc.removeEventListener('mousedown', onMouseDown, true);
  }, [calendarOpen]);

  // For immediate mode we still wrap the calendar in a dialog wrapper. We
  // achieve this via `calendarClassName` (sets the data attributes on the
  // root) since immediate-mode has no custom container. For full a11y we
  // expose the dialog role via the wrapper div around the input — screen
  // readers receive both the input label and the calendar dialog role.
  const pickerTimeIntervals =
    formatType === 'time'
      ? ((value?.getMinutes?.() ?? 0) % 5 === 0 ? 5 : 1)
      : 15;

  return (
    <div
      ref={wrapperRef}
      className={`gf-datepicker-editor ${className ?? ''}`.trim()}
      style={{ display: 'flex', alignItems: 'center' }}
    >
      <CalendarPicker
        ref={datePickerRef}
        ariaLabel={ariaLabel}
        selected={value ?? undefined}
        placeholderText={placeholder}
        onChange={(date: Date | null) => {
          if (showApplyFooter) {
            // Draft — commit only via Apply.
            draftRef.current = date;
            return;
          }
          // Immediate commit.
          onChangeRef.current(date);
        }}
        onChangeRaw={(event) => {
          // Forward the raw user-typed string. The library's typing for
          // `onChangeRaw` does not always provide a second `value` argument
          // across versions; we read `event.currentTarget.value` (the
          // `<input>` element) with a `target.value` fallback for callers
          // that synthesize the event differently. Empty string fallback
          // covers the no-event case (some library code paths). Do NOT
          // call `event.preventDefault()` — the library's own parse must
          // continue to fire `onChange` on parseable values (calendar-pick
          // and blur-with-valid-input scenarios).
          const target = (event?.currentTarget ?? event?.target) as
            | HTMLInputElement
            | undefined;
          const raw = target?.value ?? '';
          lastRawRef.current = raw;
          const cb = onChangeRawRef.current;
          if (cb) cb(raw);
        }}
        onBlur={() => {
          // Blur-mode flush: wrapper consumes the buffered raw
          // value on blur. The wrapper decides whether to commit (based on
          // its resolved `commitMode`); the primitive just surfaces the
          // event with the latest seen raw string.
          const cb = onInputBlurRef.current;
          if (cb) cb(lastRawRef.current);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            // Surface Enter to the wrapper FIRST so its buffered typed value
            // can flush (under `commitMode: 'blur'`). The Enter Apply
            // handling for datetime apply-mode still runs below.
            const enterCb = onInputEnterRef.current;
            if (enterCb) enterCb(lastRawRef.current);
            // Enter = Apply (in apply mode) or commit current selection.
            if (showApplyFooter) {
              e.preventDefault();
              onChangeRef.current(draftRef.current);
              datePickerRef.current?.setOpen(false);
            }
            // immediate mode: react-datepicker handles Enter natively
          } else if (e.key === 'Escape') {
            // Esc closes without commit.
            e.preventDefault();
            datePickerRef.current?.setOpen(false);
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
        shouldCloseOnSelect={!showApplyFooter && formatType !== 'datetime'}
        dateFormat={displayFormat}
        preventOpenOnFocus
        className="gf-datepicker-input"
        calendarClassName="gf-datepicker"
        popperContainer={DatePickerPopperPortal}
        locale={pickerLocaleKey}
        calendarContainer={stableCalendarContainer}
        onCalendarOpen={() => setCalendarOpen(true)}
        onCalendarClose={() => setCalendarOpen(false)}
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
          const input = wrapperRef.current?.querySelector(
            'input',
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
});

DatePickerPrimitive.displayName = 'DatePickerPrimitive';
