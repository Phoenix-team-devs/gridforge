/**
 * Library-free stand-in for `react-datepicker`'s input, and the drop-in `CalendarPicker` that
 * switches from it to the library once the lazy calendar module arrives.
 *
 * The shell renders the library's input markup and mirrors the parts of its input state machine
 * both surfaces reach with the calendar closed: `getInputValue`, `formatDate`, `parseDate`,
 * `handleChange`, `setSelected` (keepInput), `handleFocus`, `handleBlur`, `setOpen(false)` and
 * the unfocused draft reset of `componentDidUpdate` (react-datepicker 9.1.0, `dist/index.es.js`).
 *
 * Every `react-datepicker` version bump must re-run the parity tests
 * (`datePicker/__tests__/CalendarShellInput.test.tsx`, `cells/__tests__/DateEditor.calendarLazy.test.tsx`,
 * `features/headerFilter/__tests__/HeaderFilterDatePicker.calendarLazy.test.tsx`): this file copies
 * library internals (see also the note in `vite.config.ts`).
 *
 * Eager and library-free: only `import type` from `react-datepicker`.
 */
import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  getHours,
  getMinutes,
  getSeconds,
  isEqual as isEqualDate,
  setHours,
  setMinutes,
  setSeconds,
} from 'date-fns';
import type DatePicker from 'react-datepicker';
import { formatLikeLibrary, parseLikeLibrary, type LocaleSpec } from './calendarFormat';
import { getCalendarLibrary, loadCalendar, useCalendarLibrary } from './calendarLoader';

// The shell renders on the server (SSR of the inline filter row); its layout effects are client-only,
// so the server render uses `useEffect` and React prints no useLayoutEffect-on-the-server warning.
const useClientLayoutEffect = typeof document !== 'undefined' ? useLayoutEffect : useEffect;

type LibraryProps = React.ComponentProps<typeof DatePicker>;
type LibraryInstance = React.ComponentRef<typeof DatePicker>;

/** The `<DatePicker>` props the owners pass, minus `popperModifiers` (supplied by the lazy module). */
export type CalendarPickerProps = Omit<LibraryProps, 'popperModifiers'>;

export interface CalendarPickerHandle {
  setOpen(open: boolean): void;
  isCalendarOpen(): boolean;
}

/* ------------------------------------------------------------------ */
/* Shell helpers (the text rule itself is in calendarFormat.ts)       */
/* ------------------------------------------------------------------ */

const DEFAULT_DATE_FORMAT = 'MM/dd/yyyy';

/** The library's `isEqual`: equal dates, or both empty. */
const isEqualLikeLibrary = (a: Date | null | undefined, b: Date | null | undefined): boolean =>
  a && b ? isEqualDate(a, b) : !a && !b;

/* ------------------------------------------------------------------ */
/* CalendarShellInput                                                  */
/* ------------------------------------------------------------------ */

/**
 * The props the shell reads; everything else the owners pass is for the calendar.
 *
 * Guard: every prop an owner passes that reaches the library's `<input>` (attributes, text, or the
 * input event pipeline, through `CalendarPicker`) must be added here and handled the way
 * react-datepicker handles it, or the shell and library inputs diverge (style parity and the
 * focus-handover cases). Re-run `__tests__/CalendarShellInput.test.tsx` after any such change.
 */
interface ShellProps {
  className?: string;
  dateFormat?: string | string[];
  locale?: LocaleSpec;
  selected?: Date | null;
  value?: string;
  strictParsing?: boolean;
  allowSameDay?: boolean;
  showTimeSelect?: boolean;
  showTimeSelectOnly?: boolean;
  showTimeInput?: boolean;
  preventOpenOnFocus?: boolean;
  readOnly?: boolean;
  placeholderText?: string;
  ariaLabel?: string;
  ariaInvalid?: string;
  ariaDescribedBy?: string;
  ariaLabelledBy?: string;
  ariaRequired?: string;
  popperContainer?: React.ComponentType<{ children?: React.ReactNode }>;
  onChange?: (date: Date | null, event?: React.SyntheticEvent) => void;
  onChangeRaw?: (event?: React.SyntheticEvent) => void;
  onBlur?: (event: React.FocusEvent<HTMLInputElement>) => void;
  onFocus?: (event: React.FocusEvent<HTMLInputElement>) => void;
  onKeyDown?: (event: React.KeyboardEvent<HTMLInputElement>) => void;
  onInputClick?: () => void;
  /** CalendarPicker only: a calendar request (input click). */
  onCalendarRequest?: () => void;
  /** CalendarPicker only: called after a real blur ran the library's blur pipeline. */
  onShellBlurred?: (relatedTarget: EventTarget | null) => void;
  /** CalendarPicker only: true while the shell is being replaced (its removal blur is ignored). */
  isSwapping?: () => boolean;
}

interface ShellHandle {
  input: HTMLInputElement | null;
  /** The library's `setOpen(false)` while closed (Behavior Contract item 17). */
  closeLikeLibrary(): void;
}

export const CalendarShellInput = forwardRef<ShellHandle, ShellProps>(
  function CalendarShellInput(props, ref) {
    const propsRef = useRef(props);
    propsRef.current = props;
    const inputRef = useRef<HTMLInputElement | null>(null);

    const [draft, setDraftState] = useState<string | null>(null);
    const draftRef = useRef<string | null>(null);
    const setDraft = (next: string | null) => {
      draftRef.current = next;
      setDraftState(next);
    };
    const [focused, setFocused] = useState(false);

    const { selected, locale } = props;
    const dateFormat =
      (Array.isArray(props.dateFormat) ? props.dateFormat[0] : props.dateFormat) ??
      DEFAULT_DATE_FORMAT;

    // componentDidUpdate: a `selected` change while the input was not focused drops the draft.
    const lastCommitRef = useRef({ selected, focused });
    useClientLayoutEffect(() => {
      const last = lastCommitRef.current;
      lastCommitRef.current = { selected, focused };
      if (!last.focused && !isEqualLikeLibrary(last.selected, selected)) {
        draftRef.current = null;
        setDraftState(null);
      }
    }, [selected, focused]);

    // setSelected(date, event, keepInput = true): no range, multiple, time zone or disabled days.
    const setSelected = (date: Date | null, event?: React.SyntheticEvent) => {
      const p = propsRef.current;
      if (isEqualLikeLibrary(p.selected, date) && !p.allowSameDay) return;
      let changed = date;
      if (
        changed !== null &&
        p.selected &&
        !p.showTimeSelect &&
        !p.showTimeSelectOnly &&
        !p.showTimeInput
      ) {
        changed = setHours(
          setMinutes(setSeconds(changed, getSeconds(p.selected)), getMinutes(p.selected)),
          getHours(p.selected)
        );
      }
      p.onChange?.(changed, event);
    };

    useImperativeHandle(ref, () => ({
      get input() {
        return inputRef.current;
      },
      closeLikeLibrary() {
        // (b) focused off, (c) blur on the next frame and the draft dropped now, (d) the blur runs handleBlur.
        setFocused(false);
        requestAnimationFrame(() => inputRef.current?.blur());
        setDraft(null);
      },
    }));

    const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
      const p = propsRef.current;
      if (p.onChangeRaw) {
        p.onChangeRaw(event);
        if (!event || typeof event.isDefaultPrevented !== 'function' || event.isDefaultPrevented())
          return;
      }
      const isInput = event?.target instanceof HTMLInputElement;
      const value = isInput ? event.target.value : '';
      setDraft(isInput ? value : null);
      const date = parseLikeLibrary(
        value,
        dateFormat,
        p.locale,
        p.strictParsing ?? false,
        p.selected ?? undefined
      );
      if (date || !value) setSelected(date, event);
    };

    const requestCalendar = () => {
      propsRef.current.onCalendarRequest?.();
    };

    const handleFocus = (event: React.FocusEvent<HTMLInputElement>) => {
      void loadCalendar(); // W2
      const p = propsRef.current;
      p.onFocus?.(event);
      if (!p.preventOpenOnFocus && !p.readOnly) requestCalendar();
      setFocused(true);
    };

    const handleBlur = (event: React.FocusEvent<HTMLInputElement>) => {
      const p = propsRef.current;
      if (!event.target.isConnected || p.isSwapping?.()) return;
      p.onBlur?.(event);
      const current = draftRef.current;
      if (
        typeof current === 'string' &&
        current.length > 0 &&
        !/[a-zA-Z0-9]/.test(current) &&
        p.selected
      ) {
        setSelected(null, undefined);
      }
      setDraft(null);
      setFocused(false);
      p.onShellBlurred?.(event.relatedTarget);
    };

    const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
      const p = propsRef.current;
      p.onKeyDown?.(event);
      if (!p.preventOpenOnFocus && ['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key))
        handleClick();
    };

    const handleClick = () => {
      const p = propsRef.current;
      if (!p.readOnly) requestCalendar();
      p.onInputClick?.();
    };

    const text =
      typeof props.value === 'string'
        ? props.value
        : typeof draft === 'string'
          ? draft
          : (selected && formatLikeLibrary(selected, dateFormat, locale)) || '';

    const ariaProps: Record<string, string> = {};
    if (props.ariaDescribedBy != null) ariaProps['aria-describedby'] = props.ariaDescribedBy;
    if (props.ariaInvalid != null) ariaProps['aria-invalid'] = props.ariaInvalid;
    if (props.ariaLabel != null) ariaProps['aria-label'] = props.ariaLabel;
    if (props.ariaLabelledBy != null) ariaProps['aria-labelledby'] = props.ariaLabelledBy;
    if (props.ariaRequired != null) ariaProps['aria-required'] = props.ariaRequired;

    const PopperContainer = props.popperContainer;
    return (
      <>
        <div className="react-datepicker-wrapper">
          <div className="react-datepicker__input-container">
            <input
              ref={inputRef}
              type="text"
              value={text}
              className={props.className}
              placeholder={props.placeholderText}
              readOnly={props.readOnly}
              onChange={handleChange}
              onFocus={handleFocus}
              onBlur={handleBlur}
              onKeyDown={handleKeyDown}
              onClick={handleClick}
              onPointerEnter={() => void loadCalendar()}
              onPointerDown={() => void loadCalendar()}
              {...ariaProps}
            />
          </div>
        </div>
        {PopperContainer ? <PopperContainer /> : null}
      </>
    );
  }
);

CalendarShellInput.displayName = 'CalendarShellInput';

/* ------------------------------------------------------------------ */
/* CalendarPicker: shell until the library arrives, then the library   */
/* ------------------------------------------------------------------ */

interface Capture {
  value: string;
  selectionStart: number | null;
  selectionEnd: number | null;
  selectionDirection: 'forward' | 'backward' | 'none' | null;
  scrollLeft: number;
  host: Element | null;
  /** false when focus stays where the late cell refocus put it, as on the library path. */
  focusAfter: boolean;
}

/** The calendar item that takes focus: the selected (or today's) day, else the time-list item. */
const CALENDAR_FOCUS_TARGET =
  '.react-datepicker__day[tabindex="0"], .react-datepicker__time-list-item[tabindex="0"]';

/** Alt+ArrowDown (Option+Down on a Mac) opens the calendar. Ctrl+Alt is AltGr on Windows. */
const isOpenCalendarKey = (e: React.KeyboardEvent): boolean =>
  e.key === 'ArrowDown' && e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey;

/**
 * The cell after the edit ends, found by its row and column in the same grid: virtualized rows mount
 * a new node for it.
 */
function cellFinder(cell: HTMLElement | null): () => HTMLElement | null {
  const grid = cell?.closest('.gf-container');
  const { rowIndex, columnId } = cell?.dataset ?? {};
  return () => {
    const cells = grid?.querySelectorAll<HTMLElement>('.gf-cell[data-row-index]') ?? [];
    return (
      Array.from(cells).find(
        (c) => c.dataset.rowIndex === rowIndex && c.dataset.columnId === columnId
      ) ?? null
    );
  };
}

/**
 * Returns a function that settles the focus owed by a calendar: give it back to the input, or, when
 * the pick or Escape ended a cell edit and took the input away, to that cell (only focus that fell
 * to the page moves), or drop it (`restore: false`). A press outside the calendar drops it too.
 */
function focusReturn(
  input: HTMLInputElement,
  onPressElsewhere: () => void
): (restore: boolean) => void {
  const doc = input.ownerDocument;
  const cell = cellFinder(input.closest<HTMLElement>('.gf-cell'));
  const forget = (e: Event) => {
    const target = e.target as Element;
    if (!target.closest('[data-gf-datepicker-portal="true"]')) onPressElsewhere();
  };
  doc.addEventListener('mousedown', forget, true);
  return (restore) => {
    doc.removeEventListener('mousedown', forget, true);
    if (!restore) return;
    // Two frames later: the library blurs the input one frame after its calendar closes.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (doc.activeElement && doc.activeElement !== doc.body) return;
        (input.isConnected ? input : cell())?.focus({ preventScroll: true });
      })
    );
  };
}

const nativeValueSetter = (): ((this: HTMLInputElement, v: string) => void) | undefined =>
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;

/** The picker's key handler, for the Ok/Cancel buttons inside the calendar. */
export const CalendarKeyDownContext = React.createContext<
  ((event: React.KeyboardEvent<HTMLElement>) => void) | null
>(null);

export const CalendarPicker = forwardRef<CalendarPickerHandle, CalendarPickerProps>(
  function CalendarPicker(props, ref) {
    const lib = useCalendarLibrary();
    const [showLibrary, setShowLibrary] = useState(() => lib != null);
    const libRef = useRef<LibraryInstance | null>(null);
    const shellRef = useRef<ShellHandle | null>(null);
    const pendingOpenRef = useRef(false);
    /** The editing body cell's own `.gf-cell` at request time (null for header-filter inputs). */
    const cellHostRef = useRef<Element | null>(null);
    const captureRef = useRef<Capture | null>(null);
    const swappingRef = useRef(false);
    const handoverRef = useRef(false);
    const propsRef = useRef(props);
    propsRef.current = props;
    /** The calendar was asked for from the keyboard and takes focus when it opens. */
    const focusOnOpenRef = useRef(false);
    /** Where focus goes when a keyboard-opened calendar closes; null once nothing is owed. */
    const returnFocusRef = useRef<((restore: boolean) => void) | null>(null);
    const markedRef = useRef<Element | null>(null);
    const settleFocus = useCallback((restore: boolean) => {
      const settle = returnFocusRef.current;
      returnFocusRef.current = null;
      settle?.(restore);
    }, []);

    /** Focus the calendar once its items are in the DOM (a few frames after it opens). */
    const focusCalendar = useCallback(
      (tries = 10) => {
        requestAnimationFrame(() => {
          const instance = libRef.current;
          if (!instance?.isCalendarOpen()) return;
          const root: unknown = instance.calendar?.containerRef.current;
          const input = instance.input as HTMLInputElement | null;
          const item =
            root instanceof Element ? root.querySelector<HTMLElement>(CALENDAR_FOCUS_TARGET) : null;
          // Read by the grid: a page scroll keeps the editor of a calendar the keyboard is in.
          markedRef.current = item?.closest('[data-gf-datepicker-portal]') ?? null;
          markedRef.current?.setAttribute('data-gf-keyboard', '');
          item?.focus({ preventScroll: true });
          if (item && input && item.ownerDocument.activeElement === item) {
            returnFocusRef.current ??= focusReturn(input, () => settleFocus(false));
          } else if (tries > 0) {
            focusCalendar(tries - 1);
          }
        });
      },
      [settleFocus]
    );
    // A pick in a cell removes the editor before the library reports the close.
    useEffect(() => () => settleFocus(true), [settleFocus]);

    /** Focus (or the blur's relatedTarget) is still inside the editing cell recorded at request time. */
    const keptInEditingCell = (target: EventTarget | null): boolean => {
      const host = cellHostRef.current;
      return host != null && host.isConnected && target instanceof Node && host.contains(target);
    };

    /** Capture the shell's draft, caret and scroll, then swap in this commit. */
    const swapWithCapture = useCallback((focusAfter: boolean) => {
      const input = shellRef.current?.input;
      if (!input) return;
      captureRef.current = {
        value: input.value,
        selectionStart: input.selectionStart,
        selectionEnd: input.selectionEnd,
        selectionDirection: input.selectionDirection,
        scrollLeft: input.scrollLeft,
        host: input.closest('.react-datepicker-wrapper')?.parentElement ?? null,
        focusAfter,
      };
      swappingRef.current = true;
      setShowLibrary(true);
    }, []);

    /** A calendar request while the shell is mounted. */
    const request = useCallback(() => {
      if (getCalendarLibrary()) {
        swapWithCapture(true);
        return;
      }
      pendingOpenRef.current = true;
      cellHostRef.current = shellRef.current?.input?.closest('.gf-cell') ?? null;
      void loadCalendar();
    }, [swapWithCapture]);

    // Arrival while the shell is mounted.
    useClientLayoutEffect(() => {
      if (!lib || showLibrary) return;
      const input = shellRef.current?.input ?? null;
      const active = input?.ownerDocument.activeElement ?? null;
      if (input && pendingOpenRef.current && active === input) {
        // Focused with a pending request.
        swapWithCapture(true);
      } else if (input && pendingOpenRef.current && keptInEditingCell(active)) {
        // A late cell refocus kept the request; open without moving focus.
        swapWithCapture(false);
      } else if (!input || active !== input) {
        // Not focused, nothing to hand over.
        pendingOpenRef.current = false;
        cellHostRef.current = null;
        setShowLibrary(true);
      }
      // Focused, no request: the shell stays until its blur.
    }, [lib, showLibrary, swapWithCapture]);

    // Hand-over to the library input, only after a capture.
    useClientLayoutEffect(() => {
      const captured = captureRef.current;
      if (!showLibrary || !captured) return;
      captureRef.current = null;
      pendingOpenRef.current = false;
      cellHostRef.current = null;
      swappingRef.current = false;
      const input = captured.host?.querySelector<HTMLInputElement>(
        ':scope > .react-datepicker-wrapper input'
      );
      if (!input) return;
      if (captured.value !== input.value) {
        // The library takes the draft into its own state; the owner already saw these calls from the shell.
        handoverRef.current = true;
        nativeValueSetter()?.call(input, captured.value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
        handoverRef.current = false;
        // Inside a commit React cannot flush the library's state before its controlled-input restore,
        // which puts the old text back; the library's next render then rewrites the draft and moves the
        // caret to the end. Writing the draft again (through React's tracked setter) leaves that render
        // nothing to change, so the selection below survives.
        input.value = captured.value;
      }
      if (captured.focusAfter) input.focus({ preventScroll: true });
      input.setSelectionRange(
        captured.selectionStart,
        captured.selectionEnd,
        captured.selectionDirection ?? undefined
      );
      input.scrollLeft = captured.scrollLeft;
      libRef.current?.setOpen(true);
    }, [showLibrary]);

    useImperativeHandle(
      ref,
      () => ({
        setOpen(open: boolean) {
          if (libRef.current) {
            libRef.current.setOpen(open);
          } else if (open) {
            request();
          } else {
            pendingOpenRef.current = false;
            focusOnOpenRef.current = false;
            cellHostRef.current = null;
            shellRef.current?.closeLikeLibrary();
          }
        },
        isCalendarOpen() {
          return libRef.current?.isCalendarOpen() ?? false;
        },
      }),
      [request]
    );

    const handleKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
      const owner = propsRef.current.onKeyDown as ((e: React.KeyboardEvent) => void) | undefined;
      const target = event.target as HTMLElement;
      if (target.tagName === 'INPUT') {
        if (!isOpenCalendarKey(event)) {
          owner?.(event);
          return;
        }
        // Not forwarded: the cell editor steps the date on ArrowDown, the grid moves on it.
        event.preventDefault();
        event.stopPropagation();
        if (libRef.current?.isCalendarOpen()) {
          // The library reads `key` after this handler and, on an open time list, would step the
          // time on ArrowDown whatever the modifiers (react-datepicker 9.1.0, onInputKeyDown).
          Object.assign(event, { key: '' });
          focusCalendar();
          return;
        }
        focusOnOpenRef.current = true;
        if (libRef.current) libRef.current.setOpen(true);
        else request();
        return;
      }
      // A key from a day or a time in the calendar, which the library also hands to the owner's
      // input handler. A calendar opened by mouse stays as it was. One opened from the keyboard
      // keeps its keys (the owner would commit the old value on Enter), except Escape, and Tab
      // outside the Ok/Cancel calendar, where Tab moves between days, times and buttons.
      if (
        !returnFocusRef.current ||
        event.key === 'Escape' ||
        (event.key === 'Tab' && !target.closest('.gf-datepicker-apply-shell'))
      ) {
        if (event.key === 'Tab') settleFocus(false);
        owner?.(event);
      }
    };
    const handleCalendarOpen = () => {
      propsRef.current.onCalendarOpen?.();
      if (focusOnOpenRef.current) {
        focusOnOpenRef.current = false;
        focusCalendar();
      }
    };
    const handleCalendarClose = () => {
      focusOnOpenRef.current = false;
      settleFocus(true);
      // The portal node can outlive its calendar; the next one may be used with the mouse.
      markedRef.current?.removeAttribute('data-gf-keyboard');
      propsRef.current.onCalendarClose?.();
    };

    if (showLibrary && lib) {
      const owner = props as unknown as ShellProps;
      const LibraryPicker = lib.DatePicker as unknown as React.ComponentType<
        Record<string, unknown>
      >;
      return (
        <CalendarKeyDownContext.Provider value={handleKeyDown}>
          <LibraryPicker
            {...(props as unknown as Record<string, unknown>)}
            ref={libRef}
            popperModifiers={lib.popperModifiers}
            onKeyDown={handleKeyDown}
            onCalendarOpen={handleCalendarOpen}
            onCalendarClose={handleCalendarClose}
            onChange={(...args: unknown[]) => {
              if (!handoverRef.current)
                (propsRef.current.onChange as (...a: unknown[]) => void | undefined)?.(...args);
            }}
            onChangeRaw={
              owner.onChangeRaw &&
              ((...args: unknown[]) => {
                if (!handoverRef.current)
                  (propsRef.current.onChangeRaw as (...a: unknown[]) => void | undefined)?.(
                    ...args
                  );
              })
            }
          />
        </CalendarKeyDownContext.Provider>
      );
    }

    return (
      <CalendarShellInput
        {...(props as unknown as ShellProps)}
        ref={shellRef}
        onKeyDown={handleKeyDown}
        onCalendarRequest={request}
        isSwapping={() => swappingRef.current}
        onShellBlurred={(relatedTarget) => {
          // Keep rule: a pending request survives a focus move inside the editing cell.
          if (pendingOpenRef.current && keptInEditingCell(relatedTarget)) {
            if (getCalendarLibrary()) swapWithCapture(false);
            return;
          }
          pendingOpenRef.current = false;
          focusOnOpenRef.current = false;
          cellHostRef.current = null;
          if (getCalendarLibrary()) setShowLibrary(true); // swap after the blur pipeline ran
        }}
      />
    );
  }
);

CalendarPicker.displayName = 'CalendarPicker';
