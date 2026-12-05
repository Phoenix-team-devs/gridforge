/**
 * The shell input mirrors react-datepicker 9.1.0's input (shell parity and pipeline; mutants S1 to S15).
 *
 * Every assertion compares the shell with the real library rendered with the same props, so the
 * expected values come from `react-datepicker` itself, not from hand-written strings. Re-run this
 * file on every `react-datepicker` upgrade (Risk R3).
 *
 * Red before Implementation: `../CalendarShellInput`, `../calendarLoader` and `../calendarLibrary`
 * do not exist (module not found).
 */
import React, { createRef } from 'react';
import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import { render, fireEvent, act, cleanup } from '@testing-library/react';
import DatePicker from 'react-datepicker';
import { resolveDisplayDateFormat } from '@gridforge/core';
import {
  CalendarPicker,
  CalendarShellInput,
  type CalendarPickerHandle,
} from '../CalendarShellInput';
import { DatePickerPopperPortal } from '../DatePickerPrimitive';
import { DATE_PICKER_LOCALE_ENTRIES } from '../calendarLocales';
import {
  libraryPending,
  libraryPresent,
  nextFrame,
  openCalendars,
  restorePreload,
} from './calendarTestUtils';

type Props = Record<string, unknown>;
type FormatType = 'date' | 'datetime' | 'time';

const Shell = CalendarShellInput as unknown as React.ComponentType<Props>;
const Library = DatePicker as unknown as React.ComponentType<Props>;

beforeAll(async () => {
  // The library formats with registered locales; the loader registers the 12.
  await restorePreload();
});

afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  await restorePreload();
});

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

/** Props the way DateEditor / DatePickerPrimitive pass them today (minus popperModifiers). */
function pickerProps(opts: {
  formatType: FormatType;
  dateFormat: string;
  locale: string | undefined;
  selected: Date | null;
  hour12?: boolean;
  strictParsing?: boolean;
  extra?: Props;
}): Props {
  return {
    className: 'gf-datepicker-input',
    calendarClassName: 'gf-datepicker',
    popperContainer: DatePickerPopperPortal,
    dateFormat: opts.dateFormat,
    locale: opts.locale,
    selected: opts.selected ?? undefined,
    ...(opts.strictParsing ? { strictParsing: true } : {}),
    preventOpenOnFocus: true,
    showTimeSelect: opts.formatType !== 'date',
    showTimeSelectOnly: opts.formatType === 'time',
    showMonthDropdown: opts.formatType !== 'time',
    showYearDropdown: opts.formatType !== 'time',
    dropdownMode: 'select',
    scrollableYearDropdown: true,
    yearDropdownItemNumber: 120,
    timeIntervals: 15,
    timeFormat: opts.hour12 === false ? 'HH:mm' : 'h:mm aa',
    timeCaption: 'Time',
    ariaLabel: 'Birth date',
    onChange: () => {},
    onChangeRaw: () => {},
    onKeyDown: () => {},
    ...opts.extra,
  };
}

interface NodeShape {
  tag: string;
  attrs: Record<string, string>;
  children: NodeShape[];
}

function shape(el: Element): NodeShape {
  const attrs: Record<string, string> = {};
  for (const a of Array.from(el.attributes)) attrs[a.name] = a.value;
  return { tag: el.tagName.toLowerCase(), attrs, children: Array.from(el.children).map(shape) };
}

interface Rendered {
  markup: NodeShape[];
  inputValue: string;
  inputAttrs: Record<string, string>;
  emptyPortals: number;
  localeWarnings: string[];
}

function renderOnce(Component: React.ComponentType<Props>, props: Props): Rendered {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const { container, unmount } = render(<Component {...props} />);
  const input = container.querySelector('input') as HTMLInputElement;
  const portals = Array.from(document.querySelectorAll('[data-gf-datepicker-portal="true"]'));
  const result: Rendered = {
    markup: Array.from(container.children).map(shape),
    inputValue: input.value,
    inputAttrs: shape(input).attrs,
    emptyPortals: portals.filter((p) => p.children.length === 0).length,
    localeWarnings: warn.mock.calls
      .map((c) => String(c[0]))
      .filter((m) => m.includes('locale object was not found')),
  };
  unmount();
  warn.mockRestore();
  return result;
}

const formatFor = (
  formatType: FormatType,
  locale: string,
  dateStyle: 'short' | 'medium' | 'long',
  hour12: boolean
) =>
  resolveDisplayDateFormat({ formatType, locale, defaultLocale: locale, dateStyle, hour12 })
    .displayFormat;

/* ------------------------------------------------------------------ */
/* Markup, attributes and text (items 4, 5, 6)                         */
/* ------------------------------------------------------------------ */

const LOCALE_KEYS: Array<string | undefined> = [
  ...DATE_PICKER_LOCALE_ENTRIES.map(([key]) => key as string),
  undefined, // no key: the default-locale path
  'en', // the library's own "en" branch (S2)
  'xx-XX', // not registered: the library warns and falls back (S4)
];

describe('shell markup and text equal the library input', () => {
  const cases: Array<[string | undefined, FormatType, 'short' | 'medium' | 'long', boolean]> = [];
  for (const key of LOCALE_KEYS) {
    for (const formatType of ['date', 'datetime', 'time'] as FormatType[]) {
      const styles =
        formatType === 'time' ? (['short'] as const) : (['short', 'medium', 'long'] as const);
      for (const style of styles)
        for (const hour12 of [true, false]) cases.push([key, formatType, style, hour12]);
    }
  }

  it.each(cases)('locale %s, %s, dateStyle %s, hour12 %s', (key, formatType, style, hour12) => {
    const formatLocale = key && key.includes('-') && key !== 'xx-XX' ? key : 'en-US';
    const dateFormat = formatFor(formatType, formatLocale, style, hour12);
    for (const selected of [null, new Date(1995, 7, 20, 14, 5, 0, 0)]) {
      const props = pickerProps({
        formatType,
        dateFormat,
        locale: key,
        selected,
        hour12,
        strictParsing: true,
      });
      const shell = renderOnce(Shell, props);
      const library = renderOnce(Library, props);
      expect(shell.markup, 'markup').toEqual(library.markup);
      expect(shell.inputAttrs, 'input attributes').toEqual(library.inputAttrs);
      expect(shell.inputValue, 'input text').toBe(library.inputValue);
      expect(shell.emptyPortals, 'empty portal div').toBe(library.emptyPortals);
      expect(shell.localeWarnings, 'missing-locale warning').toEqual(library.localeWarnings);
    }
  });

  it.each([
    ['DateEditor, valid', { ariaInvalid: 'false' }],
    ['DateEditor, invalid', { ariaInvalid: 'true', ariaDescribedBy: 'gf-err-1' }],
    ['primitive, placeholder', { placeholderText: 'Pick a date' }],
  ])('surface props: %s', (_label, extra) => {
    const props = pickerProps({
      formatType: 'date',
      dateFormat: 'MM/dd/yyyy',
      locale: 'en-US',
      selected: new Date(2026, 4, 25),
      extra: extra as Props,
    });
    const shell = renderOnce(Shell, props);
    const library = renderOnce(Library, props);
    expect(shell.markup).toEqual(library.markup);
    expect(shell.inputAttrs).toEqual(library.inputAttrs);
  });
});

/* ------------------------------------------------------------------ */
/* Typing pipeline (items 10, 11, 12)                                  */
/* ------------------------------------------------------------------ */

type Call =
  | ['raw', string | null]
  | ['change', number | null, string | null]
  | ['blur', string]
  | ['value', string];

function recorder(log: Call[], inputRef: { current: HTMLInputElement | null }): Props {
  return {
    onChangeRaw: (event?: React.SyntheticEvent) => {
      log.push(['raw', (event?.target as HTMLInputElement | undefined)?.value ?? null]);
    },
    onChange: (date: Date | null, event?: React.SyntheticEvent) => {
      log.push([
        'change',
        date ? date.getTime() : null,
        (event?.target as Element | undefined)?.tagName ?? null,
      ]);
    },
    onBlur: () => {
      log.push(['blur', inputRef.current?.value ?? '']);
    },
  };
}

function typeInto(Component: React.ComponentType<Props>, props: Props, typed: string): Call[] {
  const log: Call[] = [];
  const inputRef = { current: null as HTMLInputElement | null };
  const { container, unmount } = render(<Component {...props} {...recorder(log, inputRef)} />);
  const input = container.querySelector('input') as HTMLInputElement;
  inputRef.current = input;
  act(() => input.focus());
  fireEvent.change(input, { target: { value: typed } });
  log.push(['value', input.value]);
  unmount();
  return log;
}

describe('shell typing pipeline equals the library', () => {
  const SELECTED = {
    empty: null,
    same: new Date(1995, 7, 20, 10, 15, 0, 0),
    // Equal to what typing '08/20/1995' parses to: the library's isEqual guard skips onChange (S8).
    sameMidnight: new Date(1995, 7, 20, 0, 0, 0, 0),
    other: new Date(2001, 0, 1, 10, 15, 0, 0),
  } as const;

  // '2000-1-1': exactly 8 characters the format rejects, so only the native fallback (length >= 8) parses it (S6).
  const DATE_INPUTS = [
    '08/20/1995',
    '08/2',
    '8/20/1995',
    '1995-08-20',
    '1/1/2000',
    '2000-1-1',
    '',
    '//',
    'abc',
    '7/1/1995',
  ];
  const TIME_INPUTS = ['2:30 PM', '14:30', '2:3', '', 'xx'];

  const cases: Array<[string, FormatType, string, boolean, keyof typeof SELECTED]> = [];
  for (const strict of [true, false]) {
    for (const sel of Object.keys(SELECTED) as Array<keyof typeof SELECTED>) {
      for (const typed of DATE_INPUTS) cases.push(['MM/dd/yyyy', 'date', typed, strict, sel]);
      for (const typed of TIME_INPUTS) cases.push(['h:mm aa', 'time', typed, strict, sel]);
    }
  }

  it.each(cases)(
    '%s (%s): typing %j, strict %s, selected %s',
    (dateFormat, formatType, typed, strict, sel) => {
      const props = pickerProps({
        formatType,
        dateFormat,
        locale: 'en-US',
        selected: SELECTED[sel],
        strictParsing: strict,
      });
      expect(typeInto(Shell, props, typed)).toEqual(typeInto(Library, props, typed));
    }
  );
});

/* ------------------------------------------------------------------ */
/* Blur, draft reset, preventDefault (items 13, 14, 15)                */
/* ------------------------------------------------------------------ */

describe('shell blur, draft reset and preventDefault equal the library', () => {
  const base = (selected: Date | null, extra: Props = {}) =>
    pickerProps({
      formatType: 'date',
      dateFormat: 'MM/dd/yyyy',
      locale: 'en-US',
      selected,
      strictParsing: true,
      extra,
    });

  function typeThenBlur(
    Component: React.ComponentType<Props>,
    selected: Date | null,
    typed: string
  ): Call[] {
    const log: Call[] = [];
    const inputRef = { current: null as HTMLInputElement | null };
    const { container, unmount } = render(
      <Component {...base(selected)} {...recorder(log, inputRef)} />
    );
    const input = container.querySelector('input') as HTMLInputElement;
    inputRef.current = input;
    act(() => input.focus());
    fireEvent.change(input, { target: { value: typed } });
    act(() => input.blur());
    log.push(['value', input.value]);
    unmount();
    return log;
  }

  it.each([
    ['separators only, selection set (mask rule clears)', new Date(1995, 7, 20), '//'],
    ['separators only, no selection', null, '//'],
    ['letters and digits (no mask clear)', new Date(1995, 7, 20), '13/45/x'],
    ['partial date', new Date(1995, 7, 20), '08/2'],
  ])('blur: %s (S12)', (_label, selected, typed) => {
    expect(typeThenBlur(Shell, selected as Date | null, typed)).toEqual(
      typeThenBlur(Library, selected as Date | null, typed)
    );
  });

  function draftAfterSelectedChange(
    Component: React.ComponentType<Props>,
    focused: boolean
  ): string {
    const first = new Date(1995, 7, 20);
    const { container, rerender, unmount } = render(<Component {...base(first)} />);
    const input = container.querySelector('input') as HTMLInputElement;
    if (focused) act(() => input.focus());
    fireEvent.change(input, { target: { value: '08/2' } });
    rerender(<Component {...base(new Date(2001, 0, 1))} />);
    const value = input.value;
    unmount();
    return value;
  }

  it('unfocused: an equal selected (new Date object, same time) keeps the draft, as the library (S11)', () => {
    const run = (Component: React.ComponentType<Props>) => {
      const first = new Date(1995, 7, 20);
      const { container, rerender, unmount } = render(<Component {...base(first)} />);
      const input = container.querySelector('input') as HTMLInputElement;
      fireEvent.change(input, { target: { value: '08/2' } });
      rerender(<Component {...base(new Date(first.getTime()))} />);
      const value = input.value;
      unmount();
      return value;
    };
    expect(run(Shell)).toBe(run(Library));
    expect(run(Library)).toBe('08/2');
  });

  it.each([
    ['unfocused: a selected change drops the draft', false],
    ['focused: a selected change keeps the draft', true],
  ])('%s (S11)', (_label, focused) => {
    expect(draftAfterSelectedChange(Shell, focused as boolean)).toBe(
      draftAfterSelectedChange(Library, focused as boolean)
    );
  });

  it('onChangeRaw calling preventDefault stops the parse (S10)', () => {
    const run = (Component: React.ComponentType<Props>) => {
      const onChange = vi.fn();
      const { container, unmount } = render(
        <Component
          {...base(null)}
          onChange={onChange}
          onChangeRaw={(e: React.SyntheticEvent) => e.preventDefault()}
        />
      );
      const input = container.querySelector('input') as HTMLInputElement;
      act(() => input.focus());
      fireEvent.change(input, { target: { value: '08/20/1995' } });
      const value = input.value;
      unmount();
      return { calls: onChange.mock.calls.length, value };
    };
    expect(run(Shell)).toEqual(run(Library));
    expect(run(Shell).calls).toBe(0);
  });

  it('keydown reaches the owner onKeyDown with the calendar closed (item 9)', () => {
    const run = (Component: React.ComponentType<Props>) => {
      const keys: string[] = [];
      const { container, unmount } = render(
        <Component
          {...base(new Date(1995, 7, 20))}
          onKeyDown={(e: React.KeyboardEvent) => keys.push(e.key)}
        />
      );
      const input = container.querySelector('input') as HTMLInputElement;
      act(() => input.focus());
      for (const key of ['ArrowDown', 'ArrowUp', 'Enter', 'Escape', '1', 'a'])
        fireEvent.keyDown(input, { key });
      const open = openCalendars().length;
      unmount();
      return { keys, open };
    };
    expect(run(Shell)).toEqual(run(Library));
  });
});

/* ------------------------------------------------------------------ */
/* CalendarPicker on the shell: requests and setOpen(false)            */
/* ------------------------------------------------------------------ */

describe('CalendarPicker on the shell', () => {
  const props = (selected: Date | null, extra: Props = {}) =>
    pickerProps({
      formatType: 'date',
      dateFormat: 'MM/dd/yyyy',
      locale: 'en-US',
      selected,
      strictParsing: true,
      extra,
    });

  it('an input click while the library is absent is a calendar request, honoured on arrival (S14, C5)', async () => {
    const lib = libraryPending();
    const { container } = render(<CalendarPicker {...(props(new Date(1995, 7, 20)) as never)} />);
    const input = container.querySelector('input') as HTMLInputElement;
    act(() => input.focus());
    fireEvent.click(input);
    expect(openCalendars()).toHaveLength(0);
    await lib.arrive();
    expect(openCalendars()).toHaveLength(1);
  });

  it('a request on an unfocused shell (handle open(), no focus) opens nothing on arrival (C2, H7)', async () => {
    const lib = libraryPending();
    const ref = createRef<CalendarPickerHandle>();
    render(<CalendarPicker ref={ref} {...(props(new Date(1995, 7, 20)) as never)} />);
    act(() => ref.current!.setOpen(true));
    await lib.arrive();
    expect(openCalendars()).toHaveLength(0);
  });

  it('a request, then blur, then focus again without a request: arrival opens nothing (C4, H8)', async () => {
    const lib = libraryPending();
    const { container } = render(<CalendarPicker {...(props(new Date(1995, 7, 20)) as never)} />);
    const input = container.querySelector('input') as HTMLInputElement;
    act(() => input.focus());
    fireEvent.click(input); // request
    act(() => input.blur());
    act(() => input.focus());
    await lib.arrive();
    expect(openCalendars()).toHaveLength(0);
  });

  it('isCalendarOpen() is false on the shell (H9)', () => {
    libraryPending();
    const ref = createRef<CalendarPickerHandle>();
    render(<CalendarPicker ref={ref} {...(props(new Date(1995, 7, 20)) as never)} />);
    expect(ref.current!.isCalendarOpen()).toBe(false);
  });

  it('setOpen(false) cancels a pending request: arrival opens nothing (H8)', async () => {
    const lib = libraryPending();
    const ref = createRef<CalendarPickerHandle>();
    const { container } = render(
      <CalendarPicker ref={ref} {...(props(new Date(1995, 7, 20)) as never)} />
    );
    const input = container.querySelector('input') as HTMLInputElement;
    act(() => input.focus());
    act(() => ref.current!.setOpen(true));
    act(() => ref.current!.setOpen(false));
    act(() => input.focus());
    await lib.arrive();
    expect(openCalendars()).toHaveLength(0);
  });
});

/* ------------------------------------------------------------------ */
/* Escape on a separator-only draft (item 17; mutants S13a/b/c)        */
/* ------------------------------------------------------------------ */

describe('Escape on a separator-only draft never clears the selection', () => {
  async function escapeRun(state: 'shell' | 'library', typed: string) {
    if (state === 'shell') libraryPending();
    else await libraryPresent();
    const selected = new Date(1995, 7, 20);
    const log: Call[] = [];
    const inputRef = { current: null as HTMLInputElement | null };
    const ref = createRef<CalendarPickerHandle>();
    const { container, unmount } = render(
      <CalendarPicker
        ref={ref}
        {...(pickerProps({
          formatType: 'date',
          dateFormat: 'MM/dd/yyyy',
          locale: 'en-US',
          selected,
        }) as never)}
        {...(recorder(log, inputRef) as never)}
      />
    );
    const input = container.querySelector('input') as HTMLInputElement;
    inputRef.current = input;
    act(() => input.focus());
    fireEvent.change(input, { target: { value: typed } });
    act(() => ref.current!.setOpen(false));
    const beforeFrame = { value: input.value, focused: document.activeElement === input };
    await act(async () => {
      await nextFrame();
    });
    const afterFrame = { value: input.value, focused: document.activeElement === input };
    unmount();
    return { log, beforeFrame, afterFrame };
  }

  it.each(['/', '//'])(
    'draft %j: formatted text before the next-frame blur, blur reaches onBlur, no onChange(null)',
    async (typed) => {
      const shell = await escapeRun('shell', typed);
      const library = await escapeRun('library', typed);
      expect(shell).toEqual(library);
      // The library's own order (index.es.js:4687-4705), stated so a wrong mirror cannot pass by luck.
      expect(library.beforeFrame).toEqual({ value: '08/20/1995', focused: true });
      expect(library.afterFrame.focused).toBe(false);
      expect(library.log.filter((c) => c[0] === 'blur')).toEqual([['blur', '08/20/1995']]);
      expect(library.log.some((c) => c[0] === 'change' && c[1] === null)).toBe(false);
    }
  );
});
