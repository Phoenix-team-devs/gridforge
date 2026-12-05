/**
 * The header filter date picker with the calendar library absent, arriving and present
 * (cases C2, C3, C4, Escape on the shell; mutants H1, H4, H5, S13, S15; typed-input discriminators).
 *
 * Kept next to `HeaderFilterDatePicker.test.tsx` rather than inside it: these tests import the new loader, which does not exist before Implementation, and a missing
 * import fails the whole file; a sibling keeps the existing suite runnable and green meanwhile.
 *
 * Red before Implementation: `../../../datePicker/calendarLoader` (via `calendarTestUtils`) does not
 * exist (module not found).
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, fireEvent, act } from '@testing-library/react';
import type { GridColumn } from '@gridforge/react-core';
import { HeaderFilterDatePicker } from '../HeaderFilterDatePicker';
import { HeaderFilterCell } from '../HeaderFilterCell';
import {
  countingLibrary,
  libraryPending,
  libraryPresent,
  nextFrame,
  openCalendars,
  restorePreload,
} from '../../../datePicker/__tests__/calendarTestUtils';

afterEach(async () => {
  vi.useRealTimers();
  cleanup();
  await restorePreload();
});

const filterInputs = (root: HTMLElement) =>
  Array.from(root.querySelectorAll('input.gf-datepicker-input')) as HTMLInputElement[];

function mountPicker(debounceMs: number, value: string | null = null) {
  const onCommit = vi.fn();
  const utils = render(
    <HeaderFilterDatePicker
      kind="date"
      value={value}
      ariaLabel="filter date"
      formatContext={{ defaultLocale: 'en-US', format: undefined }}
      debounceMs={debounceMs}
      onCommit={onCommit}
    />
  );
  return { onCommit, input: () => filterInputs(utils.baseElement)[0], root: utils.baseElement };
}

/* ------------------------------------------------------------------ */
/* C2                                                                  */
/* ------------------------------------------------------------------ */

describe('C2: arrival while the filter is not focused swaps silently', () => {
  it('same text, no owner callback, focus unchanged (H1)', async () => {
    const lib = libraryPending();
    const counting = countingLibrary();
    const outside = document.createElement('button');
    document.body.appendChild(outside);
    outside.focus();
    const { onCommit, input } = mountPicker(250, '2026-05-01');
    const before = input();
    const text = before.value;
    expect(counting.renders()).toBe(0);

    await lib.arrive(counting.module);

    expect(counting.renders()).toBeGreaterThan(0);
    expect(input()).not.toBe(before);
    expect(input().value).toBe(text);
    expect(onCommit).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(outside);
    expect(openCalendars()).toHaveLength(0);
    outside.remove();
  });
});

/* ------------------------------------------------------------------ */
/* C4: focused typing, arrival, blur                                   */
/* ------------------------------------------------------------------ */

async function typingScenario(path: 'library' | 'shell-then-arrival', debounceMs: number) {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const counting = countingLibrary();
  const lib = path === 'shell-then-arrival' ? libraryPending() : null;
  if (path === 'library') await libraryPresent(counting.module);
  const { onCommit, input } = mountPicker(debounceMs);
  const first = input();
  act(() => first.focus());
  fireEvent.change(first, { target: { value: '01/1' } });
  act(() => {
    vi.advanceTimersByTime(100);
  });
  let rendersBeforeBlur = counting.renders();
  if (lib) {
    await lib.arrive(counting.module);
    expect(input(), 'no swap while the shell holds focus').toBe(first);
    rendersBeforeBlur = counting.renders();
  }
  fireEvent.change(first, { target: { value: '01/15/1990' } });
  act(() => {
    vi.advanceTimersByTime(debounceMs > 0 ? debounceMs : 1000);
  });
  act(() => first.blur());
  act(() => {
    vi.advanceTimersByTime(1000);
  });
  return {
    calls: onCommit.mock.calls.map((c) => c[0]),
    rendersBeforeBlur,
    rendersAfterBlur: counting.renders(),
  };
}

describe('C4: focused typing is not interrupted and blur flushes before the swap', () => {
  it.each([
    ['live', 250],
    ['blur', 0],
  ])(
    '%s commit mode: same commits as the library path; the library mounts only after blur (H2, H3, H4)',
    async (_mode, debounceMs) => {
      const library = await typingScenario('library', debounceMs as number);
      cleanup();
      await restorePreload();
      const shell = await typingScenario('shell-then-arrival', debounceMs as number);
      expect(shell.calls).toEqual(library.calls);
      expect(shell.calls.length).toBeGreaterThan(0);
      expect(shell.rendersBeforeBlur).toBe(0);
      expect(shell.rendersAfterBlur).toBeGreaterThan(0);
    }
  );

  it('range-date: both inputs keep typing across arrival and commit the same pair as the library path', async () => {
    const col = {
      id: 'birthDate',
      accessorKey: 'birthDate',
      header: 'Birth Date',
      headerFilter: true,
      meta: { format: { type: 'date' } },
      filter: { commitMode: 'blur' },
    } as unknown as GridColumn<{ birthDate: Date }>;
    const run = async (path: 'library' | 'shell') => {
      const lib = path === 'shell' ? libraryPending() : null;
      if (path === 'library') await libraryPresent();
      const onValueChange = vi.fn();
      const { container } = render(
        <HeaderFilterCell
          operator="between"
          value={[null, null] as unknown as never}
          onValueChange={onValueChange}
          column={col}
          formattingDefaultLocale="en-US"
        />
      );
      const [start, end] = filterInputs(container);
      act(() => start.focus());
      fireEvent.change(start, { target: { value: '01/15/1990' } });
      if (lib) await lib.arrive();
      act(() => start.blur());
      const endNow = filterInputs(container)[1] ?? end;
      act(() => endNow.focus());
      fireEvent.change(endNow, { target: { value: '02/20/1990' } });
      act(() => endNow.blur());
      const calls = onValueChange.mock.calls.map((c) => c[0]);
      cleanup();
      return calls;
    };
    const library = await run('library');
    await restorePreload();
    expect(await run('shell')).toEqual(library);
  });
});

/* ------------------------------------------------------------------ */
/* C3: request with a draft                                            */
/* ------------------------------------------------------------------ */

describe('C3: a calendar request with a typed draft keeps the draft and the debounce', () => {
  it('blur mode: the calendar opens with the draft and nothing is committed by the hand-over (H5)', async () => {
    const lib = libraryPending();
    const counting = countingLibrary();
    const { onCommit, input } = mountPicker(0);
    act(() => input().focus());
    fireEvent.change(input(), { target: { value: '01/1' } });
    fireEvent.click(input());
    await lib.arrive(counting.module);
    expect(counting.renders()).toBeGreaterThan(0);
    expect(document.activeElement).toBe(input());
    expect(input().value).toBe('01/1');
    expect(openCalendars()).toHaveLength(1);
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('live mode: the hand-over does not restart the debounce', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const lib = libraryPending();
    const { onCommit, input } = mountPicker(250);
    act(() => input().focus());
    fireEvent.change(input(), { target: { value: '2026' } });
    act(() => {
      vi.advanceTimersByTime(100);
    });
    fireEvent.click(input());
    await lib.arrive();
    expect(openCalendars()).toHaveLength(1);
    act(() => {
      vi.advanceTimersByTime(150); // 250 ms after the keystroke, not after the hand-over
    });
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith('2026');
  });
});

/* ------------------------------------------------------------------ */
/* Escape on the shell                                                 */
/* ------------------------------------------------------------------ */

describe('Escape on the shell flushes on the next frame, as on the library', () => {
  async function escapeRun(path: 'library' | 'shell') {
    if (path === 'shell') libraryPending();
    else await libraryPresent();
    const { onCommit, input } = mountPicker(0);
    const el = input();
    act(() => el.focus());
    fireEvent.change(el, { target: { value: '2026' } });
    fireEvent.keyDown(el, { key: 'Escape' });
    const beforeFrame = { value: el.value, commits: onCommit.mock.calls.length };
    await act(async () => {
      await nextFrame();
    });
    const result = {
      beforeFrame,
      commits: onCommit.mock.calls.map((c) => c[0]),
      focused: document.activeElement === el,
    };
    cleanup();
    return result;
  }

  it('formatted value first, blur on the next frame, the flush commits the typed text once (S13, S15)', async () => {
    const library = await escapeRun('library');
    await restorePreload();
    const shell = await escapeRun('shell');
    expect(shell).toEqual(library);
    expect(library).toEqual({
      beforeFrame: { value: '', commits: 0 },
      commits: ['2026'],
      focused: false,
    });
  });
});
