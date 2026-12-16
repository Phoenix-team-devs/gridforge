/**
 * The calendar library loads on first use, never at first paint. W1 fires at edit start only (focus moves
 * never re-render EditorHost). The SSR half lives in `calendarLazyLoad.ssr.test.tsx` (node environment).
 *
 * Red before Implementation: `../datePicker/calendarLoader` (via `calendarTestUtils`) does not exist
 * (module not found).
 */
import React, { StrictMode } from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, fireEvent, act, waitFor } from '@testing-library/react';
import { GridForge, EditableCell } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';
import { DateEditor } from '../cells/DateEditor';
import type { EditorHandle } from '../cells/editorSessions';
import { HeaderFilterDatePicker } from '../features/headerFilter/HeaderFilterDatePicker';
import {
  GRIDFORGE_CALENDAR_WARNING,
  countingLibrary,
  libraryPending,
  nextFrame,
  openCalendars,
  restorePreload,
} from '../datePicker/__tests__/calendarTestUtils';

afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await restorePreload();
});

const tick = () => new Promise((r) => setTimeout(r, 0));
const flush = () =>
  act(async () => {
    await tick();
  });

const focusOpts = (source: 'typing' | 'pointer' | 'keyboard') => ({
  sessionKey: null,
  snapshot: undefined,
  hasFocusedThisSession: false,
  editActivationSource: source,
  editingCellVisibleInViewport: true,
  editStartMode: 'select-all' as const,
});

function mountEditor(value = new Date(1990, 4, 15), opts: { strict?: boolean } = {}) {
  const handle: { current: EditorHandle | null } = { current: null };
  const commits: unknown[] = [];
  const editor = (
    <DateEditor
      ref={handle as unknown as React.RefObject<EditorHandle>}
      value={value}
      formatType="date"
      formatOptions={{ type: 'date' }}
      formattingDefaultLocale="en-US"
      pickerLocaleKey="en-US"
      pickerUses12Hour
      isEditing
      cancelOnEscape
      onValueChange={(v) => commits.push(v)}
      onArmSkipNextBlurSave={() => {}}
    />
  );
  const utils = render(opts.strict ? <StrictMode>{editor}</StrictMode> : editor);
  const open = (source: 'typing' | 'pointer' | 'keyboard') =>
    act(() => {
      handle.current!.initialize({ value, editValue: '' });
      handle.current!.focusAndSelect(focusOpts(source));
    });
  return {
    ...utils,
    handle,
    commits,
    open,
    input: () => utils.container.querySelector('input') as HTMLInputElement,
    icon: () => utils.container.querySelector('button.gf-datepicker-icon-btn') as HTMLButtonElement,
  };
}

function mountFilter(debounceMs = 0) {
  const onCommit = vi.fn();
  const utils = render(
    <HeaderFilterDatePicker
      kind="date"
      value={null}
      ariaLabel="filter date"
      formatContext={{ defaultLocale: 'en-US', format: undefined }}
      debounceMs={debounceMs}
      onCommit={onCommit}
    />
  );
  return {
    ...utils,
    onCommit,
    input: () => utils.container.querySelector('input.gf-datepicker-input') as HTMLInputElement,
    icon: () => utils.container.querySelector('button.gf-datepicker-icon-btn') as HTMLButtonElement,
  };
}

/* ------------------------------------------------------------------ */
/* C5                                                                  */
/* ------------------------------------------------------------------ */

describe('C5: calendar requests before load are honoured once', () => {
  it('cell editor: icon button and input click while pending run the importer once and open one calendar', async () => {
    const lib = libraryPending();
    const e = mountEditor();
    e.open('keyboard');
    await flush();
    act(() => {
      fireEvent.mouseDown(e.icon());
      fireEvent.click(e.icon());
    });
    fireEvent.click(e.input());
    expect(openCalendars()).toHaveLength(0);
    expect(lib.importer).toHaveBeenCalledTimes(1);
    await lib.arrive();
    expect(openCalendars()).toHaveLength(1);
  });

  it('header filter: icon button and input click while pending run the importer once and open one calendar', async () => {
    const lib = libraryPending();
    const f = mountFilter();
    act(() => f.input().focus());
    act(() => {
      fireEvent.mouseDown(f.icon());
      fireEvent.click(f.icon());
    });
    fireEvent.click(f.input());
    expect(lib.importer).toHaveBeenCalledTimes(1);
    await lib.arrive();
    expect(openCalendars()).toHaveLength(1);
  });

  it('a request followed by blur opens nothing; the library still mounts (H7, H8)', async () => {
    const lib = libraryPending();
    const counting = countingLibrary();
    const f = mountFilter();
    act(() => f.input().focus());
    fireEvent.click(f.input());
    act(() => f.input().blur());
    await lib.arrive(counting.module);
    expect(openCalendars()).toHaveLength(0);
    expect(counting.renders()).toBeGreaterThan(0);
  });

  it('ending the edit session while a request is pending is safe: nothing opens, nothing is logged', async () => {
    const lib = libraryPending();
    const errors = vi.spyOn(console, 'error');
    const warns = vi.spyOn(console, 'warn');
    const e = mountEditor();
    e.open('pointer'); // pending request (C1)
    await flush();
    e.unmount();
    await lib.arrive();
    expect(openCalendars()).toHaveLength(0);
    expect(errors).not.toHaveBeenCalled();
    expect(warns).not.toHaveBeenCalled();
  });
});

/* ------------------------------------------------------------------ */
/* C6                                                                  */
/* ------------------------------------------------------------------ */

describe('C6: a failed load keeps editing and filtering working', () => {
  it('cell: types, steps, commits with Enter; the icon does nothing; one warning, no error (L3)', async () => {
    vi.stubEnv('NODE_ENV', 'test');
    const warns = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const errors = vi.spyOn(console, 'error');
    const lib = libraryPending();
    const e = mountEditor(new Date(1990, 4, 15));
    e.open('keyboard');
    await flush();
    await lib.fail();

    const input = e.input();
    expect(fireEvent.keyDown(input, { key: 'ArrowUp' })).toBe(false); // month 05 -> 06
    await flush();
    expect(input.value.startsWith('06')).toBe(true);
    expect(() => {
      act(() => {
        fireEvent.mouseDown(e.icon());
        fireEvent.click(e.icon());
      });
    }).not.toThrow();
    expect(openCalendars()).toHaveLength(0);
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(e.commits).toHaveLength(1);
    expect((e.commits[0] as Date).getMonth()).toBe(5);

    expect(
      warns.mock.calls.filter((c) => String(c[0]).includes(GRIDFORGE_CALENDAR_WARNING))
    ).toHaveLength(1);
    expect(errors).not.toHaveBeenCalled();
  });

  it('cell: Escape cancels on the shell after a failure', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const lib = libraryPending();
    const e = mountEditor(new Date(1990, 4, 15));
    e.open('keyboard');
    await flush();
    await lib.fail();
    fireEvent.change(e.input(), { target: { value: '07/04/1990' } });
    fireEvent.keyDown(e.input(), { key: 'Escape' });
    // cancelOnEscape: the original value goes back, the typed one never commits.
    expect(e.commits.every((c) => !(c instanceof Date) || c.getMonth() === 4)).toBe(true);
  });

  it('filter: typed text commits on blur after a failure', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const lib = libraryPending();
    const f = mountFilter(0);
    await lib.fail();
    act(() => f.input().focus());
    fireEvent.change(f.input(), { target: { value: '2026' } });
    act(() => f.input().blur());
    expect(f.onCommit).toHaveBeenCalledWith('2026');
  });
});

/* ------------------------------------------------------------------ */
/* W1: EditorHost warm-up                                              */
/* ------------------------------------------------------------------ */

describe('W1: an editable date cell starts the load at edit start only', () => {
  const base = {
    value: new Date(1990, 4, 15),
    formatType: 'date' as const,
    formatOptions: { type: 'date' as const },
    formattingDefaultLocale: 'en-US',
    isEditable: true,
    isEditing: false,
    isFocused: false,
    isInRange: false,
    onStartEdit: () => {},
    onValueChange: () => {},
    onFocus: () => {},
    rowIndex: 0,
    columnId: 'birthDate',
    editValue: '',
    setEditValue: () => {},
  };
  type CellProps = React.ComponentProps<typeof EditableCell>;
  const cell = (p: Partial<CellProps>) => (
    <EditableCell {...(base as unknown as CellProps)} {...(p as CellProps)} />
  );

  let lib: ReturnType<typeof libraryPending>;
  beforeEach(() => {
    lib = libraryPending();
  });

  it('a cell already focused on its first render fetches nothing', async () => {
    render(cell({ isFocused: true }));
    await flush();
    expect(lib.importer).not.toHaveBeenCalled();
  });

  it('focus going from false to true does not start the load (W1a)', async () => {
    const { rerender } = render(cell({ isFocused: false }));
    await flush();
    rerender(cell({ isFocused: true }));
    await flush();
    expect(lib.importer).not.toHaveBeenCalled();
  });

  it('an edit start with no prior focus change starts the load (W1b)', async () => {
    const { rerender } = render(cell({ isFocused: true }));
    await flush();
    rerender(cell({ isFocused: true, isEditing: true }));
    // W1 itself, at the commit: before the focusAndSelect macrotask, whose focus on the shell input would
    // also load the calendar (W2 on the editor shell) and so hide a missing `isEditing` trigger.
    expect(lib.importer).toHaveBeenCalledTimes(1);
    await flush();
    expect(lib.importer).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['a text cell', { formatType: undefined, formatOptions: undefined, value: 'x' }],
    ['a read-only date cell', { isEditable: false }],
    [
      'a datetime cell that is not editable',
      { formatType: 'datetime', formatOptions: { type: 'datetime' }, isEditable: false },
    ],
  ])('%s never starts the load, even at edit start (W1c)', async (_label, extra) => {
    const { rerender } = render(cell({ ...(extra as Partial<CellProps>), isFocused: true }));
    await flush();
    rerender(cell({ ...(extra as Partial<CellProps>), isFocused: true, isEditing: true }));
    // Asserted after the commit (W1's effect has run) and before EditorHost's focusAndSelect macrotask:
    // that later focus lands on the editor's shell input, whose own W2 focus warm-up loads the calendar
    // by design, so only this window isolates W1's guards (an `isEditable` mutant fires here).
    expect(lib.importer).not.toHaveBeenCalled();
  });

  it.each([
    ['wrapped by renderDefaultEditor', (api: any) => <span>{api.renderDefaultEditor()}</span>],
    ['kept because renderEditCell returned null', () => null],
    [
      'kept because renderEditCell returned null after calling renderDefaultEditor',
      (api: any) => {
        api.renderDefaultEditor();
        return null;
      },
    ],
  ])(
    'a built-in date editor %s starts the load at edit start (W1)',
    async (_label, customEditor) => {
      const { rerender } = render(cell({ isFocused: true }));
      await flush();
      rerender(cell({ isFocused: true, isEditing: true, customEditor } as Partial<CellProps>));
      // Before the focusAndSelect macrotask, as in W1b.
      expect(lib.importer).toHaveBeenCalledTimes(1);
    }
  );

  it('a date column edited by a custom editor never starts the load (W1c)', async () => {
    const customEditor = () => <input data-testid="custom" />;
    const { rerender } = render(cell({ isFocused: true }));
    await flush();
    rerender(cell({ isFocused: true, isEditing: true, customEditor } as Partial<CellProps>));
    await flush();
    expect(lib.importer).not.toHaveBeenCalled();
  });
});

/* ------------------------------------------------------------------ */
/* Full grid: no load at first paint or on focus; edit start and W2   */
/* ------------------------------------------------------------------ */

interface Row {
  name: string;
  birthDate: Date;
  updatedAt: Date;
  shiftTime: Date;
}

const ROWS: Row[] = Array.from({ length: 30 }, (_, i) => ({
  name: `Row ${i}`,
  birthDate: new Date(1980 + i, i % 12, (i % 28) + 1),
  updatedAt: new Date(2024, 0, 10, 14, 30),
  shiftTime: new Date(2024, 0, 1, 9, 15),
}));

const COLUMNS: GridColumn<Row>[] = [
  {
    id: 'name',
    accessorKey: 'name',
    header: 'Name',
    size: 120,
    headerFilter: true,
  } as GridColumn<Row>,
  {
    id: 'birthDate',
    accessorKey: 'birthDate',
    header: 'Birth Date',
    size: 140,
    headerFilter: true,
    meta: { format: { type: 'date' } },
  } as GridColumn<Row>,
  {
    id: 'updatedAt',
    accessorKey: 'updatedAt',
    header: 'Updated',
    size: 200,
    meta: { format: { type: 'datetime' } },
  } as GridColumn<Row>,
  {
    id: 'shiftTime',
    accessorKey: 'shiftTime',
    header: 'Shift',
    size: 120,
    meta: { format: { type: 'time' } },
  } as GridColumn<Row>,
];

const PATHS = [
  { path: 'Virtual + pinned (Path 1)', virtual: true, pinned: true },
  { path: 'Virtual, no pinned (Path 2)', virtual: true, pinned: false },
  { path: 'Non-virtual, no pinned (Path 3)', virtual: false, pinned: false },
  { path: 'Non-virtual + pinned (Path 4)', virtual: false, pinned: true },
];

function renderGrid(opts: { virtual: boolean; pinned: boolean }) {
  return render(
    <GridForge
      rows={ROWS}
      columns={COLUMNS}
      getCellValue={(rowIndex: number, columnId: string) =>
        (ROWS[rowIndex] as unknown as Record<string, unknown>)[columnId]
      }
      onCellChange={() => {}}
      isCellEditable={() => true}
      style={{ height: 400 }}
      config={{
        editing: { enabled: true, mode: 'inline', activation: ['double-click', 'enter', 'typing'] },
        formatting: { defaultLocale: 'en-US' },
        headerFilter: { enabled: true, layout: 'inline' },
        virtualization: { enabled: opts.virtual, overscan: 2 }, layout: { rowHeight: 32 },
        ...(opts.pinned ? { pinnedColumns: { left: ['name'] } } : {}),
      }}
    />
  );
}

const cellArea = (container: HTMLElement, row: number, col: string) =>
  container.querySelector(
    `[data-row-index="${row}"][data-column-id="${col}"] .gf-cell`
  ) as HTMLElement;

const dateFilterInput = (container: HTMLElement) =>
  container.querySelector('input.gf-datepicker-input') as HTMLInputElement;

describe.each(PATHS)(
  '$path: no calendar load at first paint; edit start and W2 start it',
  ({ virtual, pinned }) => {
    let lib: ReturnType<typeof libraryPending>;
    beforeEach(() => {
      lib = libraryPending();
    });

    it('first render and a flush call no importer; the date filter shell is there at first paint (W1d)', async () => {
      const { container } = renderGrid({ virtual, pinned });
      await flush();
      expect(dateFilterInput(container)).not.toBeNull();
      expect(lib.importer).not.toHaveBeenCalled();
    });

    it('clicking a date cell does not start the load; a double-click edit start calls it once (W1)', async () => {
      const { container } = renderGrid({ virtual, pinned });
      await flush();
      act(() => {
        fireEvent.mouseDown(cellArea(container, 0, 'birthDate'));
        fireEvent.click(cellArea(container, 0, 'birthDate'));
      });
      await flush();
      expect(lib.importer).not.toHaveBeenCalled();
      act(() => {
        fireEvent.doubleClick(cellArea(container, 0, 'birthDate'));
      });
      await flush();
      expect(lib.importer).toHaveBeenCalledTimes(1);
    });

    const focusBirthDateByArrow = async (container: HTMLElement) => {
      act(() => {
        fireEvent.mouseDown(cellArea(container, 0, 'name'));
        fireEvent.click(cellArea(container, 0, 'name'));
      });
      await flush();
      act(() => {
        fireEvent.keyDown(document.activeElement ?? document.body, {
          key: 'ArrowRight',
          bubbles: true,
        });
      });
      // Let the grid's rAF focus (runFocus) for the arrow move land before any edit starts; otherwise jsdom's
      // ~16 ms frame can run it after focusAndSelect and take focus from the editor by chance.
      await act(async () => {
        await nextFrame();
        await nextFrame();
      });
    };

    it('an arrow key onto a date cell does not start the load; Enter (edit start) calls it once (W1)', async () => {
      const { container } = renderGrid({ virtual, pinned });
      await flush();
      await focusBirthDateByArrow(container);
      expect(lib.importer).not.toHaveBeenCalled();
      act(() => {
        fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Enter', bubbles: true });
      });
      await flush();
      expect(lib.importer).toHaveBeenCalledTimes(1);
    });

    it('typing a digit on a focused date cell starts the load once (W1, typing activation)', async () => {
      const { container } = renderGrid({ virtual, pinned });
      await flush();
      await focusBirthDateByArrow(container);
      expect(lib.importer).not.toHaveBeenCalled();
      act(() => {
        fireEvent.keyDown(document.activeElement ?? document.body, { key: '7', bubbles: true });
      });
      await flush();
      expect(lib.importer).toHaveBeenCalledTimes(1);
      // W1 + C4: the cell editor is open while the import is still pending, so it is the shell, with no
      // calendar. The body cell's editor input (the header filter's date input carries no row index); the
      // virtual paths mount it a little later. The seed replay itself is asserted in
      // DateEditor.calendarLazy.test.tsx, where it is not subject to the virtual paths' timing.
      await waitFor(
        () =>
          expect(
            container.querySelector('[data-row-index] input.gf-datepicker-input')
          ).not.toBeNull(),
        { timeout: 5000 }
      );
      expect(lib.importer).toHaveBeenCalledTimes(1);
      expect(openCalendars()).toHaveLength(0);
    });

    it.each([
      [
        'pointerenter',
        (el: HTMLElement) => {
          fireEvent.pointerOver(el);
          fireEvent.pointerEnter(el);
        },
      ],
      [
        'pointerdown',
        (el: HTMLElement) => {
          fireEvent.pointerDown(el);
        },
      ],
      [
        'focus',
        (el: HTMLElement) => {
          act(() => el.focus());
        },
      ],
    ])('%s on the date filter shell calls it (W2)', async (_label, trigger) => {
      const { container } = renderGrid({ virtual, pinned });
      await flush();
      trigger(dateFilterInput(container));
      await flush();
      expect(lib.importer).toHaveBeenCalledTimes(1);
    });
  }
);

/* ------------------------------------------------------------------ */
/* Revision 4: late cell refocus during a pointer activation (C3b)    */
/* ------------------------------------------------------------------ */

/**
 * Race: the grid's rAF `runFocus` lands after `focusAndSelect` and moves focus from the editor input to
 * the editing cell's `.gf-cell`. Emulated by calling `.focus()` on that cell (jsdom dispatches `focusout` on the input
 * with `relatedTarget` = the cell, which the keep rule reads).
 */
describe.each(PATHS)(
  '$path: late cell refocus during a pointer activation (C3b, item 22a)',
  ({ virtual, pinned }) => {
    const editingInput = (container: HTMLElement) =>
      container.querySelector(
        '[data-row-index] input.gf-datepicker-input'
      ) as HTMLInputElement | null;

    /** Double-click `birthDate` row 0 (pointer activation) and wait until `focusAndSelect` focused the editor input. */
    async function pointerEdit(container: HTMLElement): Promise<HTMLInputElement> {
      act(() => {
        fireEvent.mouseDown(cellArea(container, 0, 'birthDate'));
        fireEvent.click(cellArea(container, 0, 'birthDate'));
      });
      // Let the first click's own rAF focus (runFocus) land before the edit starts, so the only late refocus in
      // these tests is the one each test makes on purpose (jsdom frames are ~16 ms, after focusAndSelect's
      // setTimeout(0), which would otherwise reproduce the race by chance).
      await act(async () => {
        await nextFrame();
        await nextFrame();
      });
      act(() => {
        fireEvent.doubleClick(cellArea(container, 0, 'birthDate'));
      });
      await waitFor(
        () => {
          const input = editingInput(container);
          expect(input).not.toBeNull();
          expect(document.activeElement).toBe(input);
        },
        { timeout: 5000 }
      );
      return editingInput(container)!;
    }

    /** Type one digit the way the browser would (keydown, insertion, auto-advance macrotask). */
    async function typeDigit(input: HTMLInputElement, ch: string): Promise<void> {
      if (fireEvent.keyDown(input, { key: ch })) {
        const start = input.selectionStart ?? 0;
        const end = input.selectionEnd ?? start;
        fireEvent.input(input, {
          target: { value: input.value.slice(0, start) + ch + input.value.slice(end) },
        });
        input.setSelectionRange(start + 1, start + 1);
      }
      await flush();
    }

    interface EndState {
      open: number;
      focusOnCell: boolean;
      editing: boolean;
      value: string | null;
      sel: [number | null, number | null] | null;
    }

    /** The race on either path; returns the end state once the library is in (cold: after arrival). */
    async function lateRefocus(
      mode: 'cold' | 'warm',
      counting?: ReturnType<typeof countingLibrary>
    ): Promise<EndState> {
      const lib = mode === 'cold' ? libraryPending() : null;
      if (mode === 'warm') await restorePreload();
      const { container } = renderGrid({ virtual, pinned });
      await flush();
      const input = await pointerEdit(container);
      await typeDigit(input, '0');
      const cell = input.closest('.gf-cell') as HTMLElement;
      expect(cell).not.toBeNull();
      act(() => cell.focus()); // the late runFocus
      expect(document.activeElement).toBe(cell); // the race happened: focus is on the cell, not the input
      if (lib) {
        expect(openCalendars()).toHaveLength(0);
        await lib.arrive(counting?.module);
      }
      await flush();
      const after = editingInput(container);
      const state: EndState = {
        open: openCalendars().length,
        focusOnCell: document.activeElement === cell,
        editing: cell.classList.contains('gf-cell-editing'),
        value: after?.value ?? null,
        sel: after ? [after.selectionStart, after.selectionEnd] : null,
      };
      cleanup();
      return state;
    }

    it('library-path reference: the calendar stays open and focus stays on the editing cell', async () => {
      const warm = await lateRefocus('warm');
      expect(warm.open).toBe(1);
      expect(warm.focusOnCell).toBe(true);
      expect(warm.editing).toBe(true);
    }, 30_000);

    it('C3b: the pending request survives the refocus; on arrival the calendar opens, focus left on the cell (H13, H15, H16)', async () => {
      const counting = countingLibrary();
      const cold = await lateRefocus('cold', counting);
      expect(counting.renders()).toBeGreaterThan(0);
      expect(cold.open).toBe(1);
      expect(cold.focusOnCell).toBe(true);
      expect(cold.editing).toBe(true);
      // Exact parity with the library path's end state in the same race (text and selection included).
      await restorePreload();
      expect(cold).toEqual(await lateRefocus('warm'));
    }, 30_000);

    it('refocus onto another cell drops the request: nothing opens on arrival (C2, H14)', async () => {
      const lib = libraryPending();
      const counting = countingLibrary();
      const { container } = renderGrid({ virtual, pinned });
      await flush();
      await pointerEdit(container);
      const other = cellArea(container, 1, 'name');
      act(() => other.focus());
      expect(document.activeElement).toBe(other);
      await lib.arrive(counting.module);
      await flush();
      expect(openCalendars()).toHaveLength(0);
    }, 30_000);

    it('session ended before arrival opens nothing and logs nothing', async () => {
      const lib = libraryPending();
      const errors = vi.spyOn(console, 'error');
      const warns = vi.spyOn(console, 'warn');
      const { container } = renderGrid({ virtual, pinned });
      await flush();
      const input = await pointerEdit(container);
      const cell = input.closest('.gf-cell') as HTMLElement;
      act(() => cell.focus());
      act(() => {
        fireEvent.keyDown(cell, { key: 'Escape', bubbles: true });
      });
      await flush();
      expect(editingInput(container)).toBeNull(); // the session ended
      await lib.arrive();
      await flush();
      expect(openCalendars()).toHaveLength(0);
      expect(errors).not.toHaveBeenCalled();
      // Only calendar or React warnings count; the grid's unlicensed-Pro notices are unrelated to this race.
      const relevant = warns.mock.calls
        .map((c) => String(c[0]))
        .filter((m) => !m.includes('License feature violation'));
      expect(relevant).toEqual([]);
    }, 30_000);

    it('header filter keeps the revision 3 rule: a request, then focus on a body cell, opens nothing on arrival', async () => {
      const lib = libraryPending();
      const { container } = renderGrid({ virtual, pinned });
      await flush();
      const filter = dateFilterInput(container);
      act(() => filter.focus());
      fireEvent.click(filter); // calendar request on the filter shell
      const bodyCell = cellArea(container, 0, 'name');
      act(() => bodyCell.focus());
      expect(document.activeElement).toBe(bodyCell);
      await lib.arrive();
      await flush();
      expect(openCalendars()).toHaveLength(0);
    }, 30_000);
  }
);

/* ------------------------------------------------------------------ */
/* C3b boundary: only focus inside the editing cell keeps the request  */
/* ------------------------------------------------------------------ */

/**
 * In the grid, a focus move out of the editing cell ends the edit session (EditorHost's blur commit), so the
 * session-alive case "focus left the cell, request still pending" is only reachable without the grid. A DateEditor
 * inside its own `.gf-cell` with a focusable element outside it isolates the `host.contains` half of the keep rule
 * and of the C3b arrival check (mutant H14, both sites at once).
 */
describe('C3b boundary: a focus move out of the editing cell drops the request (H14)', () => {
  function mountInCell() {
    const handle: { current: EditorHandle | null } = { current: null };
    const value = new Date(1995, 6, 1);
    const utils = render(
      <div>
        <div className="gf-cell" tabIndex={-1} data-testid="cell">
          <DateEditor
            ref={handle as unknown as React.RefObject<EditorHandle>}
            value={value}
            formatType="date"
            formatOptions={{ type: 'date' }}
            formattingDefaultLocale="en-US"
            pickerLocaleKey="en-US"
            pickerUses12Hour
            isEditing
            onValueChange={() => {}}
            onArmSkipNextBlurSave={() => {}}
          />
        </div>
        <button type="button" data-testid="outside">
          outside
        </button>
      </div>
    );
    act(() => {
      handle.current!.initialize({ value, editValue: '' });
      handle.current!.focusAndSelect(focusOpts('pointer'));
    });
    return utils;
  }

  it('focus on an element outside the cell, then arrival: nothing opens', async () => {
    const lib = libraryPending();
    const { getByTestId } = mountInCell();
    await flush();
    const outside = getByTestId('outside');
    act(() => outside.focus());
    expect(document.activeElement).toBe(outside);
    await lib.arrive();
    expect(openCalendars()).toHaveLength(0);
  });

  it('control: focus on the cell itself, then arrival: the calendar opens (C3b)', async () => {
    const lib = libraryPending();
    const { getByTestId } = mountInCell();
    await flush();
    const cell = getByTestId('cell');
    act(() => cell.focus());
    expect(document.activeElement).toBe(cell);
    await lib.arrive();
    expect(openCalendars()).toHaveLength(1);
    expect(document.activeElement).toBe(cell);
  });
});

/* ------------------------------------------------------------------ */
/* StrictMode                                                          */
/* ------------------------------------------------------------------ */

describe('StrictMode: one import, one calendar (R5)', () => {
  it('C3 under React.StrictMode runs the importer once and opens one calendar', async () => {
    const lib = libraryPending();
    const e = mountEditor(new Date(1995, 6, 1), { strict: true });
    e.open('pointer');
    await flush();
    await lib.arrive();
    expect(lib.importer).toHaveBeenCalledTimes(1);
    expect(openCalendars()).toHaveLength(1);
  });
});
