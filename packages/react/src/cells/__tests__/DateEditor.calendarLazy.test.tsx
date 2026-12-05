/**
 * DateEditor with the calendar library absent, arriving, and present (cases C1, C3, C4, "C4 then request";
 * mutants H1 to H11, S1, and the typing, stepping, narrow-cell and click-away regression scripts).
 *
 * Kept next to `DateEditor.test.tsx` rather than inside it: these
 * tests import the new loader, which does not exist before Implementation, and a missing import fails
 * the whole file; a sibling file keeps the existing DateEditor suite runnable and green meanwhile.
 *
 * Red before Implementation: `../../datePicker/calendarLoader` (via `calendarTestUtils`) does not
 * exist (module not found).
 */
import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup, fireEvent, act } from '@testing-library/react';
import { DateEditor } from '../DateEditor';
import type { EditorHandle } from '../editorSessions';
import {
  countingLibrary,
  libraryPending,
  libraryPresent,
  openCalendars,
  restorePreload,
} from '../../datePicker/__tests__/calendarTestUtils';

afterEach(async () => {
  cleanup();
  await restorePreload();
});

type FormatType = 'date' | 'datetime' | 'time';
type Source = 'typing' | 'pointer' | 'keyboard';

const tick = () => new Promise((r) => setTimeout(r, 0));

const focusOpts = (source: Source) => ({
  sessionKey: null,
  snapshot: undefined,
  hasFocusedThisSession: false,
  editActivationSource: source,
  editingCellVisibleInViewport: true,
  editStartMode: 'select-all' as const,
});

interface Harness {
  input: () => HTMLInputElement;
  handle: { current: EditorHandle | null };
  commits: unknown[];
  synced: string[];
  navs: string[];
  blurs: number;
  open: (source: Source, editValue?: string) => void;
  typeDigit: (ch: string) => Promise<void>;
  key: (key: string, init?: Record<string, unknown>) => boolean;
  narrow: () => void;
  icon: () => HTMLButtonElement;
}

function mount(opts: {
  formatType: FormatType;
  value: Date;
  hour12?: boolean;
  cancelOnEscape?: boolean;
  toSelection?: boolean;
}): Harness {
  const handle: { current: EditorHandle | null } = { current: null };
  const commits: unknown[] = [];
  const synced: string[] = [];
  const navs: string[] = [];
  const state = { blurs: 0 };
  const utils = render(
    <DateEditor
      ref={handle as unknown as React.RefObject<EditorHandle>}
      value={opts.value}
      formatType={opts.formatType}
      formatOptions={{ type: opts.formatType }}
      formattingDefaultLocale="en-US"
      pickerLocaleKey="en-US"
      pickerUses12Hour={opts.hour12 ?? true}
      isEditing
      cancelOnEscape={opts.cancelOnEscape ?? true}
      syncEditValueRef={(v) => synced.push(v)}
      onValueChange={(v) => commits.push(v)}
      onCommitAndNavigate={(d) => navs.push(d)}
      onCommitToSelection={opts.toSelection ? () => true : undefined}
      onBlur={() => {
        state.blurs += 1;
      }}
      onArmSkipNextBlurSave={() => {}}
    />
  );
  const input = () => utils.container.querySelector('input') as HTMLInputElement;
  return {
    input,
    handle,
    commits,
    synced,
    navs,
    get blurs() {
      return state.blurs;
    },
    open: (source, editValue = '') => {
      act(() => {
        handle.current!.initialize({ value: opts.value, editValue });
        handle.current!.focusAndSelect(focusOpts(source));
      });
    },
    // jsdom performs no default insertion on keydown: keydown, then the insertion the browser
    // would make, then the auto-advance macrotask (pattern of the DateEditor.test.tsx typing block).
    typeDigit: async (ch) => {
      const el = input();
      const notPrevented = fireEvent.keyDown(el, { key: ch });
      if (notPrevented) {
        const start = el.selectionStart ?? 0;
        const end = el.selectionEnd ?? start;
        const next = el.value.slice(0, start) + ch + el.value.slice(end);
        fireEvent.input(el, { target: { value: next } });
        el.setSelectionRange(start + 1, start + 1);
      }
      await act(async () => {
        await tick();
      });
    },
    key: (key, init = {}) => fireEvent.keyDown(input(), { key, ...init }),
    // Narrow cell: a 60px input holding a 190px value.
    narrow: () => {
      const el = input();
      Object.defineProperty(el, 'scrollWidth', { configurable: true, value: 190 });
      Object.defineProperty(el, 'clientWidth', { configurable: true, value: 60 });
      el.scrollLeft = 0;
    },
    icon: () => utils.container.querySelector('button.gf-datepicker-icon-btn') as HTMLButtonElement,
  };
}

/* ------------------------------------------------------------------ */
/* Keystroke scripts: shell (library absent) vs library (present)      */
/* ------------------------------------------------------------------ */

type Step = { digit: string } | { key: string; init?: Record<string, unknown> } | { blur: true };

interface Script {
  name: string;
  formatType: FormatType;
  value: Date;
  hour12?: boolean;
  source: Source;
  seed?: string;
  narrow?: boolean;
  cancelOnEscape?: boolean;
  toSelection?: boolean;
  steps: Step[];
}

interface Snapshot {
  value: string;
  sel: [number | null, number | null];
  scrollLeft: number;
  prevented?: boolean;
}

async function runScript(script: Script, state: 'shell' | 'library') {
  if (state === 'shell')
    libraryPending(); // never arrives: the whole session runs on the shell
  else await libraryPresent();
  const h = mount(script);
  if (script.narrow) h.narrow();
  h.open(script.source, script.seed ?? '');
  await act(async () => {
    await tick();
  });
  const snap = (prevented?: boolean): Snapshot => ({
    value: h.input().value,
    sel: [h.input().selectionStart, h.input().selectionEnd],
    scrollLeft: h.input().scrollLeft,
    ...(prevented === undefined ? {} : { prevented }),
  });
  const snaps: Snapshot[] = [snap()];
  for (const step of script.steps) {
    if ('digit' in step) {
      await h.typeDigit(step.digit);
      snaps.push(snap());
    } else if ('key' in step) {
      const notPrevented = h.key(step.key, step.init);
      await act(async () => {
        await tick();
      });
      snaps.push(snap(!notPrevented));
    } else {
      act(() => h.input().blur());
      snaps.push(snap());
    }
  }
  const clickAwayValue = h.handle.current?.getValue();
  const result = {
    snaps,
    commits: h.commits.map((c) => (c instanceof Date ? c.getTime() : c)),
    navs: [...h.navs],
    synced: [...h.synced],
    blurs: h.blurs,
    clickAwayValue: clickAwayValue instanceof Date ? clickAwayValue.getTime() : clickAwayValue,
    calendarOpen: openCalendars().length,
  };
  cleanup();
  return result;
}

const d = (s: string): Step[] => s.split('').map((digit) => ({ digit }));
const k = (key: string, init?: Record<string, unknown>): Step => ({ key, init });
const DATE = new Date(1990, 4, 15, 0, 0, 0, 0); // 05/15/1990
const DATETIME = new Date(2024, 0, 10, 14, 30, 0, 0); // 01/10/2024, 2:30 PM
const TIME = new Date(2024, 0, 1, 9, 15, 0, 0); // 9:15 AM

const SCRIPTS: Script[] = [
  // Every activating digit, per format.
  ...'0123456789'.split('').map((seed) => ({
    name: `date seed ${seed}`,
    formatType: 'date' as const,
    value: DATE,
    source: 'typing' as const,
    seed,
    steps: [],
  })),
  ...'0123456789'.split('').map((seed) => ({
    name: `datetime seed ${seed}`,
    formatType: 'datetime' as const,
    value: DATETIME,
    source: 'typing' as const,
    seed,
    steps: [],
  })),
  ...'0123456789'.split('').map((seed) => ({
    name: `time seed ${seed}`,
    formatType: 'time' as const,
    value: TIME,
    source: 'typing' as const,
    seed,
    steps: [],
  })),
  {
    name: 'whole date typed over the old one, then Enter',
    formatType: 'date',
    value: DATE,
    source: 'typing',
    seed: '0',
    steps: [...d('8'), k('/'), ...d('20'), k('/'), ...d('1995'), k('Enter')],
  },
  {
    name: 'separator jump and meridiem toggle (datetime)',
    formatType: 'datetime',
    value: DATETIME,
    source: 'keyboard',
    steps: [k('/'), k('/'), k(','), k(' '), k(':'), k(' '), k('a'), k('p'), k('Enter')],
  },
  {
    name: 'letters swallowed on numeric segments',
    formatType: 'date',
    value: DATE,
    source: 'keyboard',
    steps: [k('x'), k('m'), ...d('7'), k('Enter')],
  },
  {
    name: 'ArrowRight / ArrowLeft segment jump in a narrow cell',
    formatType: 'datetime',
    value: DATETIME,
    source: 'keyboard',
    narrow: true,
    steps: [...Array(6).fill(k('ArrowRight')), ...Array(6).fill(k('ArrowLeft'))],
  },
  {
    name: 'auto-advance reveals the segment in a narrow cell',
    formatType: 'datetime',
    value: DATETIME,
    source: 'typing',
    seed: '0',
    narrow: true,
    steps: [...d('3'), ...d('15'), ...d('2025'), ...d('4'), ...d('45'), k('p')],
  },
  {
    name: 'ArrowUp / ArrowDown stepping with the calendar closed',
    formatType: 'date',
    value: DATE,
    source: 'keyboard',
    steps: [k('ArrowUp'), k('ArrowUp'), k('ArrowDown'), k('ArrowRight'), k('ArrowUp'), k('Enter')],
  },
  {
    name: 'Enter',
    formatType: 'date',
    value: DATE,
    source: 'typing',
    seed: '7',
    steps: [k('Enter')],
  },
  {
    name: 'Shift+Enter',
    formatType: 'date',
    value: DATE,
    source: 'typing',
    seed: '7',
    steps: [k('Enter', { shiftKey: true })],
  },
  {
    name: 'Ctrl+Enter fills the selection',
    formatType: 'date',
    value: DATE,
    source: 'typing',
    seed: '7',
    toSelection: true,
    steps: [k('Enter', { ctrlKey: true })],
  },
  { name: 'Tab', formatType: 'date', value: DATE, source: 'typing', seed: '7', steps: [k('Tab')] },
  {
    name: 'Shift+Tab reverse',
    formatType: 'date',
    value: DATE,
    source: 'typing',
    seed: '7',
    steps: [k('Tab', { shiftKey: true })],
  },
  {
    name: 'Escape with cancelOnEscape on',
    formatType: 'date',
    value: DATE,
    source: 'typing',
    seed: '7',
    cancelOnEscape: true,
    steps: [k('Escape')],
  },
  {
    name: 'Escape with cancelOnEscape off',
    formatType: 'date',
    value: DATE,
    source: 'typing',
    seed: '7',
    cancelOnEscape: false,
    steps: [k('Escape')],
  },
  {
    name: 'click-away with a parseable draft',
    formatType: 'date',
    value: DATE,
    source: 'keyboard',
    steps: [...d('7'), ...d('4'), ...d('1995'), { blur: true }],
  },
  {
    name: 'click-away with an unparseable draft reverts',
    formatType: 'date',
    value: DATE,
    source: 'typing',
    seed: '1',
    steps: [{ blur: true }],
  },
];

describe('DateEditor keystroke scripts: shell and library give identical results', () => {
  it.each(SCRIPTS.map((s) => [s.name, s] as const))('%s', async (_name, script) => {
    const shell = await runScript(script, 'shell');
    const library = await runScript(script, 'library');
    expect(shell).toEqual(library);
  });
});

/* ------------------------------------------------------------------ */
/* C1 + C3: pointer edit before load                                   */
/* ------------------------------------------------------------------ */

describe('C1 + C3: pointer edit before load opens the calendar on arrival with draft and caret kept', () => {
  it('hands the draft, selection, scroll and focus to the library input, opens the calendar, commits nothing', async () => {
    const lib = libraryPending();
    const counting = countingLibrary();
    const h = mount({ formatType: 'date', value: new Date(1995, 6, 1) }); // 07/01/1995
    h.narrow();
    h.open('pointer');
    await act(async () => {
      await tick();
    });
    const shellInput = h.input();
    expect(document.activeElement).toBe(shellInput);
    expect([shellInput.selectionStart, shellInput.selectionEnd]).toEqual([0, 2]);
    expect(openCalendars()).toHaveLength(0);
    expect(lib.importer).toHaveBeenCalledTimes(1);

    await h.typeDigit('7');
    h.key('/');
    await h.typeDigit('1');
    const captured = {
      value: shellInput.value,
      sel: [shellInput.selectionStart, shellInput.selectionEnd],
      scrollLeft: shellInput.scrollLeft,
    };
    expect(captured.value).not.toBe('07/01/1995'); // a draft that differs from the formatted text (H11)
    const syncedBefore = h.synced.length;
    const commitsBefore = h.commits.length;

    await lib.arrive(counting.module);

    const libInput = h.input();
    expect(counting.renders()).toBeGreaterThan(0);
    expect(libInput).not.toBe(shellInput);
    expect(document.activeElement).toBe(libInput);
    expect(libInput.value).toBe(captured.value);
    expect([libInput.selectionStart, libInput.selectionEnd]).toEqual(captured.sel);
    expect(libInput.scrollLeft).toBe(captured.scrollLeft);
    expect(openCalendars()).toHaveLength(1);
    expect(h.synced.length).toBe(syncedBefore); // hand-over is silent to the owner (H5)
    expect(h.commits.length).toBe(commitsBefore);
    expect(h.blurs).toBe(0); // no session end
  });

  it('a pointer edit without typing still opens the calendar on arrival (H11 equal-value branch)', async () => {
    const lib = libraryPending();
    const h = mount({ formatType: 'date', value: new Date(1995, 6, 1) });
    h.open('pointer');
    await act(async () => {
      await tick();
    });
    const syncedBefore = h.synced.length;
    await lib.arrive();
    expect(openCalendars()).toHaveLength(1);
    expect(h.input().value).toBe('07/01/1995');
    expect(h.synced.length).toBe(syncedBefore);
    expect(h.commits).toHaveLength(0);
  });
});

/* ------------------------------------------------------------------ */
/* C1 + C4: keyboard edit before load                                  */
/* ------------------------------------------------------------------ */

describe('C1 + C4: keyboard edit before load stays on the shell', () => {
  it('the input node survives arrival, typing continues, Enter commits the strict parse, the next session gets the library', async () => {
    const lib = libraryPending();
    const counting = countingLibrary();
    const h = mount({ formatType: 'date', value: DATE }); // 05/15/1990
    h.open('typing', '7');
    await act(async () => {
      await tick();
    });
    const shellInput = h.input();
    expect(shellInput.value.startsWith('7')).toBe(true);

    await lib.arrive(counting.module);
    expect(h.input()).toBe(shellInput); // no swap while focused without a request (H2)
    expect(counting.renders()).toBe(0);
    expect(openCalendars()).toHaveLength(0);

    h.key('/');
    await h.typeDigit('4');
    h.key('Enter');
    expect(h.commits).toHaveLength(1);
    const committed = h.commits[0] as Date;
    expect([committed.getFullYear(), committed.getMonth(), committed.getDate()]).toEqual([
      1990, 6, 4,
    ]);

    cleanup();
    const next = mount({ formatType: 'date', value: DATE });
    next.open('keyboard');
    expect(counting.renders()).toBeGreaterThan(0); // next session renders the library from its first render
  });

  it('blur on the shell after arrival swaps to the library (H3)', async () => {
    const lib = libraryPending();
    const counting = countingLibrary();
    const h = mount({ formatType: 'date', value: DATE });
    h.open('keyboard');
    await lib.arrive(counting.module);
    expect(counting.renders()).toBe(0);
    act(() => h.input().blur());
    expect(counting.renders()).toBeGreaterThan(0);
  });
});

/* ------------------------------------------------------------------ */
/* C4 then request                                                     */
/* ------------------------------------------------------------------ */

describe('C4 then request: a calendar request after arrival hands over at once (H10)', () => {
  it.each([
    ['icon button', 'icon'],
    ['input click', 'input'],
  ])('%s', async (_label, how) => {
    const lib = libraryPending();
    const counting = countingLibrary();
    const h = mount({ formatType: 'date', value: DATE });
    h.open('keyboard');
    await lib.arrive(counting.module);
    await h.typeDigit('7');
    const shellInput = h.input();
    const captured = {
      value: shellInput.value,
      sel: [shellInput.selectionStart, shellInput.selectionEnd],
    };
    expect(counting.renders()).toBe(0);

    act(() => {
      if (how === 'icon') {
        fireEvent.mouseDown(h.icon());
        fireEvent.click(h.icon());
      } else {
        fireEvent.click(shellInput);
      }
    });

    const libInput = h.input();
    expect(counting.renders()).toBeGreaterThan(0);
    expect(libInput).not.toBe(shellInput);
    expect(document.activeElement).toBe(libInput);
    expect(libInput.value).toBe(captured.value);
    expect([libInput.selectionStart, libInput.selectionEnd]).toEqual(captured.sel);
    expect(openCalendars()).toHaveLength(1);
    expect(h.commits).toHaveLength(0);
  });
});

/* ------------------------------------------------------------------ */
/* H9: ↑/↓ on the shell steps the segment                              */
/* ------------------------------------------------------------------ */

describe('isCalendarOpen() is false on the shell, so ↑/↓ steps the segment (H9)', () => {
  it('ArrowUp on the shell steps the month and is prevented', async () => {
    libraryPending();
    const h = mount({ formatType: 'date', value: DATE });
    h.open('keyboard');
    await act(async () => {
      await tick();
    });
    const notPrevented = h.key('ArrowUp');
    await act(async () => {
      await tick();
    });
    expect(notPrevented).toBe(false);
    expect(h.input().value.startsWith('06')).toBe(true);
  });
});
