/**
 * The calendar from the keyboard: Alt+ArrowDown (Option+Down) opens it and moves focus into it, in the
 * header filter and in the cell editor; Enter picks and focus goes back.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, fireEvent, act, waitFor } from '@testing-library/react';
import { DatePickerPrimitive } from '../DatePickerPrimitive';
import { DateEditor } from '../../cells/DateEditor';
import type { EditorHandle } from '../../cells/editorSessions';
import { GridForge } from '../../Grid';
import { libraryPending, nextFrame, openCalendars, restorePreload } from './calendarTestUtils';

const gridKeys = vi.fn();
const onDocumentKeyDown = (e: KeyboardEvent) => gridKeys(e.key);
document.addEventListener('keydown', onDocumentKeyDown);

afterEach(async () => {
  cleanup();
  gridKeys.mockClear();
  await restorePreload();
});

type FormatType = 'date' | 'datetime' | 'time';
const FORMATS: Record<FormatType, string> = {
  date: 'MM/dd/yyyy',
  datetime: 'MM/dd/yyyy, h:mm aa',
  time: 'h:mm aa',
};
const VALUE = new Date(1990, 4, 15, 9, 0);

const frames = async (n = 4) => {
  for (let i = 0; i < n; i++) await act(() => nextFrame());
};
const active = () => document.activeElement as HTMLElement;
const day = () => active().getAttribute('aria-label') ?? '';
const press = (key: string, init: Record<string, unknown> = {}) =>
  fireEvent.keyDown(active(), { key, ...init });
const openByKeyboard = async (input: HTMLInputElement) => {
  act(() => input.focus());
  press('ArrowDown', { altKey: true });
  await frames();
};

function filter(formatType: FormatType = 'date') {
  const onChange = vi.fn();
  const utils = render(
    <DatePickerPrimitive
      value={VALUE}
      onChange={onChange}
      formatType={formatType}
      pickerLocaleKey="en-US"
      pickerUses12Hour
      displayFormat={FORMATS[formatType]}
      ariaLabel="date filter"
    />
  );
  return { ...utils, onChange, input: utils.container.querySelector('input') as HTMLInputElement };
}

function editor(
  formatType: FormatType = 'date',
  { cell = false, dateCommitMode = undefined as 'apply' | undefined } = {}
) {
  const handle: { current: EditorHandle | null } = { current: null };
  const commits: unknown[] = [];
  const navs: string[] = [];
  const tree = (editing: boolean) => {
    const node = editing ? (
      <DateEditor
        ref={handle as unknown as React.RefObject<EditorHandle>}
        value={VALUE}
        formatType={formatType}
        dateCommitMode={dateCommitMode}
        formatOptions={{ type: formatType }}
        formattingDefaultLocale="en-US"
        pickerLocaleKey="en-US"
        pickerUses12Hour
        isEditing
        cancelOnEscape
        syncEditValueRef={() => {}}
        onValueChange={(v) => commits.push(v)}
        onCommitAndNavigate={(d) => navs.push(d)}
        onArmSkipNextBlurSave={() => {}}
      />
    ) : null;
    return cell ? (
      <div className="gf-container">
        <div className="gf-cell" tabIndex={0} data-row-index="0" data-column-id="birthDate">
          {node}
        </div>
      </div>
    ) : (
      <>{node}</>
    );
  };
  const utils = render(tree(true));
  const input = utils.container.querySelector('input') as HTMLInputElement;
  act(() => {
    handle.current!.initialize({ value: VALUE, editValue: '' });
    handle.current!.focusAndSelect({
      sessionKey: null,
      snapshot: undefined,
      hasFocusedThisSession: false,
      editActivationSource: 'keyboard',
      editingCellVisibleInViewport: true,
      editStartMode: 'select-all',
    });
  });
  return { ...utils, input, commits, navs, end: () => utils.rerender(tree(false)) };
}

describe('open with Alt+ArrowDown', () => {
  it('filter: opens and focuses the selected day; arrows move; Enter picks and focus returns', async () => {
    const f = filter();
    await openByKeyboard(f.input);
    expect(openCalendars()).toHaveLength(1);
    expect(day()).toContain('May 15th, 1990');
    press('ArrowRight');
    await frames();
    expect(day()).toContain('May 16th, 1990');
    press('Enter');
    await frames();
    expect(openCalendars()).toHaveLength(0);
    expect(f.onChange).toHaveBeenCalledTimes(1);
    expect((f.onChange.mock.calls[0][0] as Date).getDate()).toBe(16);
    expect(active()).toBe(f.input);
    expect(gridKeys).not.toHaveBeenCalled();
  });

  it('filter: Escape in the calendar closes it and focus returns', async () => {
    const f = filter();
    await openByKeyboard(f.input);
    press('Escape');
    await frames();
    expect(openCalendars()).toHaveLength(0);
    expect(f.onChange).not.toHaveBeenCalled();
    expect(active()).toBe(f.input);
  });

  it('opens again after a close, and a second Alt+ArrowDown on an open calendar moves into it', async () => {
    const f = filter();
    await openByKeyboard(f.input);
    press('Escape');
    await frames();
    await openByKeyboard(f.input);
    expect(day()).toContain('May 15th, 1990');
    act(() => f.input.focus());
    press('ArrowDown', { altKey: true });
    await frames();
    expect(day()).toContain('May 15th, 1990');
  });

  it('on a calendar opened by mouse, moves into it and still gives focus back to the cell', async () => {
    const e = editor('date', { cell: true });
    act(() => e.input.focus());
    fireEvent.click(e.input);
    await frames();
    expect(active()).toBe(e.input);
    press('ArrowDown', { altKey: true });
    await frames();
    press('Enter');
    e.end();
    await frames();
    expect(active()).toBe(e.container.querySelector('.gf-cell'));
  });

  it('on an open time list, moves into it without stepping the time', async () => {
    const f = filter('time');
    act(() => f.input.focus());
    fireEvent.click(f.input);
    await frames();
    press('ArrowDown', { altKey: true });
    await frames();
    expect(f.onChange).not.toHaveBeenCalled();
    expect(f.input.value).toBe('9:00 AM');
    expect(active().textContent).toBe('9:00 AM');
  });

  it('time picker: focuses the time list, arrows move, Enter commits', async () => {
    const f = filter('time');
    await openByKeyboard(f.input);
    expect(active().textContent).toBe('9:00 AM');
    press('ArrowDown');
    expect(active().textContent).toBe('9:05 AM');
    press('Enter');
    await frames();
    expect((f.onChange.mock.calls[0][0] as Date).getMinutes()).toBe(5);
    expect(active()).toBe(f.input);
  });

  it('works before the calendar library has arrived', async () => {
    const lib = libraryPending();
    const f = filter();
    act(() => f.input.focus());
    press('ArrowDown', { altKey: true });
    await lib.arrive();
    await frames();
    expect(openCalendars()).toHaveLength(1);
    expect(day()).toContain('May 15th, 1990');
  });

  it.each([
    ['no Alt', {}],
    ['Ctrl+Alt (AltGr)', { altKey: true, ctrlKey: true }],
    ['Meta+Alt', { altKey: true, metaKey: true }],
    ['Shift+Alt', { altKey: true, shiftKey: true }],
    ['Alt with another arrow', { altKey: true, key: 'ArrowUp' }],
  ])('%s does not open it', async (_name, init) => {
    const f = filter();
    act(() => f.input.focus());
    press('ArrowDown', init);
    await frames();
    expect(openCalendars()).toHaveLength(0);
  });

  it('a mouse open keeps focus in the input, also after a cancelled keyboard request', async () => {
    const lib = libraryPending();
    const f = filter();
    act(() => f.input.focus());
    press('ArrowDown', { altKey: true });
    act(() => f.input.blur());
    await lib.arrive();
    await frames();
    const input = f.container.querySelector('input') as HTMLInputElement;
    act(() => input.focus());
    fireEvent.click(input);
    await frames();
    expect(openCalendars()).toHaveLength(1);
    expect(active()).toBe(input);
  });

  it('takes the key from the browser', () => {
    const f = filter();
    act(() => f.input.focus());
    expect(fireEvent.keyDown(f.input, { key: 'ArrowDown', altKey: true })).toBe(false);
  });

  it('cell editor: Alt+ArrowDown leaves the value alone and reaches neither commit nor grid', async () => {
    const e = editor();
    await openByKeyboard(e.input);
    expect(day()).toContain('May 15th, 1990');
    expect(e.input.value).toBe('05/15/1990');
    expect(e.commits).toEqual([]);
    expect(e.navs).toEqual([]);
    expect(gridKeys).not.toHaveBeenCalled();
  });
});

describe('filter with Ok/Cancel', () => {
  it('datetime filter: a time and Ok apply once and focus returns', async () => {
    const f = filter('datetime');
    await openByKeyboard(f.input);
    // The day stays: picking a new day and then a time is a separate, older defect of this picker.
    press('Enter');
    await frames();
    act(() =>
      document
        .querySelector<HTMLElement>('.react-datepicker__time-list-item[tabindex="0"]')!
        .focus()
    );
    press('ArrowDown');
    press('Enter');
    await frames();
    expect(f.onChange).not.toHaveBeenCalled();
    const ok = document.querySelector<HTMLButtonElement>('.gf-datepicker-apply-btn-primary')!;
    act(() => ok.focus());
    fireEvent.click(ok);
    await frames();
    expect(f.onChange).toHaveBeenCalledTimes(1);
    expect((f.onChange.mock.calls[0][0] as Date).getDate()).toBe(15);
    expect((f.onChange.mock.calls[0][0] as Date).getMinutes()).toBe(15);
    expect(active()).toBe(f.input);
  });
});

describe('in the grid', () => {
  const grid = (config: Record<string, unknown>) => {
    const onCellChange = vi.fn();
    const utils = render(
      <GridForge
        rows={[{ d: VALUE }]}
        columns={[
          {
            id: 'd',
            accessorKey: 'd',
            header: 'Day',
            headerFilter: true,
            meta: { format: { type: 'date' } },
          },
        ]}
        getCellValue={() => VALUE}
        onCellChange={onCellChange}
        config={config}
      />
    );
    return { ...utils, onCellChange };
  };

  it('cell: the picked day is saved and the cell has focus', async () => {
    const g = grid({
      selection: { cell: 'single' },
      editing: { enabled: true, activation: ['double-click'] },
    });
    const cell = g.container.querySelector<HTMLElement>('.gf-cell[data-row-index="0"]')!;
    fireEvent.doubleClick(cell);
    await frames();
    await openByKeyboard(g.container.querySelector<HTMLInputElement>('.gf-cell input')!);
    press('ArrowRight');
    await frames();
    press('Enter');
    await frames();
    expect(g.onCellChange).toHaveBeenCalledTimes(1);
    expect(active()).toBe(g.container.querySelector('.gf-cell[data-row-index="0"]'));
  });

  it('popover header filter: a pick keeps the popover open and focus returns to the input', async () => {
    const g = grid({ headerFilter: { layout: 'popover' } });
    fireEvent.click(g.container.querySelector('.gf-header-filter-popover-trigger')!);
    await frames();
    const input = document.querySelector<HTMLInputElement>('[role="dialog"] input')!;
    await openByKeyboard(input);
    expect(active().classList).toContain('react-datepicker__day');
    press('Enter');
    await frames();
    expect(input.value).not.toBe('');
    expect(openCalendars()).toHaveLength(0);
    expect(input.isConnected).toBe(true);
    expect(active()).toBe(input);
  });
});

describe('keys inside a calendar opened in a cell', () => {
  it('Enter commits the picked day, not the old value', async () => {
    const e = editor();
    await openByKeyboard(e.input);
    press('ArrowRight');
    await frames();
    press('Enter');
    await frames();
    expect(e.commits.map((v) => (v as Date).getDate())).toEqual([16]);
    expect(e.navs).toEqual([]);
    expect(gridKeys).not.toHaveBeenCalled();
  });

  it('a day picked after typing wins over the typed text', async () => {
    const e = editor();
    fireEvent.change(e.input, { target: { value: '08/15/1990' } });
    await openByKeyboard(e.input);
    press('ArrowRight');
    await frames();
    press('Enter');
    await frames();
    expect(e.commits.map((v) => (v as Date).toDateString())).toEqual([
      new Date(1990, 7, 16).toDateString(),
    ]);
  });

  it('Ctrl/Cmd shortcuts still reach the document', async () => {
    const e = editor();
    await openByKeyboard(e.input);
    press('s', { metaKey: true });
    press('s', { ctrlKey: true });
    expect(gridKeys.mock.calls).toEqual([['s'], ['s']]);
  });

  it.each(['Tab', 'a press outside'])('drops the outside-press listener after %s', async (how) => {
    const add = vi.spyOn(document, 'addEventListener');
    const remove = vi.spyOn(document, 'removeEventListener');
    const e = editor();
    await openByKeyboard(e.input);
    const listener = add.mock.calls
      .filter((c) => c[0] === 'mousedown' && c[2] === true)
      .slice(-1)[0][1];
    if (how === 'Tab') press('Tab');
    else fireEvent.mouseDown(document.body);
    expect(remove.mock.calls.some((c) => c[1] === listener)).toBe(true);
    add.mockRestore();
    remove.mockRestore();
  });

  it('arrows stay in the calendar', async () => {
    const e = editor();
    await openByKeyboard(e.input);
    for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp']) press(key);
    expect(gridKeys).not.toHaveBeenCalled();
    expect(e.commits).toEqual([]);
  });

  it('Escape still cancels the edit and reaches the grid', async () => {
    const e = editor();
    await openByKeyboard(e.input);
    press('Escape');
    expect(e.commits).toContain(VALUE);
    expect(gridKeys).toHaveBeenCalledWith('Escape');
  });

  it('Escape after a pick waiting for Ok cancels: the picked day is not committed', async () => {
    const e = editor('datetime');
    await openByKeyboard(e.input);
    press('ArrowRight');
    await frames();
    press('Enter');
    await frames();
    press('Escape');
    await frames();
    expect(e.commits.length).toBeGreaterThan(0);
    expect(e.commits.every((v) => v === VALUE)).toBe(true);
  });

  it('Tab still commits and moves; Shift+Tab goes the other way', async () => {
    const forward = editor();
    await openByKeyboard(forward.input);
    press('Tab');
    expect(forward.navs).toEqual(['right']);
    cleanup();
    const back = editor();
    await openByKeyboard(back.input);
    press('Tab', { shiftKey: true });
    expect(back.navs).toEqual(['left']);
  });

  it('Ok/Cancel calendar: Tab stays in the calendar and the footer keys stay out of the grid', async () => {
    const e = editor('datetime');
    await openByKeyboard(e.input);
    press('Tab');
    expect(e.navs).toEqual([]);
    expect(e.commits).toEqual([]);
    const ok = document.querySelector<HTMLButtonElement>('.gf-datepicker-apply-btn-primary')!;
    fireEvent.keyDown(ok, { key: 'Enter' });
    fireEvent.keyDown(ok, { key: 'Tab' });
    expect(gridKeys).not.toHaveBeenCalled();
  });

  it('Ok/Cancel calendar opened by mouse: Tab from a day saves and moves, as before', async () => {
    const e = editor('datetime');
    act(() => e.input.focus());
    fireEvent.click(e.input);
    await frames();
    act(() => document.querySelector<HTMLElement>('.react-datepicker__day[tabindex="0"]')!.focus());
    press('Tab');
    expect(e.navs).toEqual(['right']);
  });

  it('Ok/Cancel calendar opened by mouse: Enter on the picked day saves and moves, as before', async () => {
    const e = editor('datetime');
    act(() => e.input.focus());
    fireEvent.click(e.input);
    await frames();
    fireEvent.click(document.querySelector('.react-datepicker__day--020')!);
    await frames();
    act(() => document.querySelector<HTMLElement>('.react-datepicker__day[tabindex="0"]')!.focus());
    press('Enter');
    expect(e.commits.map((v) => (v as Date).getDate())).toContain(20);
    expect(e.navs).toEqual(['down']);
  });

  it.each(['Ok', 'Cancel'])('Escape on %s ends the edit like Escape on a day', async (name) => {
    const e = editor('datetime');
    await openByKeyboard(e.input);
    press('ArrowRight');
    await frames();
    const button = [...document.querySelectorAll<HTMLElement>('.gf-datepicker-apply-btn')].find(
      (b) => b.textContent === name
    )!;
    act(() => button.focus());
    press('Escape');
    expect(e.commits.map((v) => (v as Date).getDate())).toEqual([15]);
  });

  it.each(['Ok', 'Cancel'])(
    'Escape on %s of a mouse-opened calendar is left alone, as before',
    async (name) => {
      const e = editor('datetime');
      act(() => e.input.focus());
      fireEvent.click(e.input);
      await frames();
      const button = [...document.querySelectorAll<HTMLElement>('.gf-datepicker-apply-btn')].find(
        (b) => b.textContent === name
      )!;
      act(() => button.focus());
      press('Escape');
      expect(e.commits).toEqual([]);
    }
  );

  it('marks the calendar as used by keyboard, only when opened that way', async () => {
    const portal = () => document.querySelector('[data-gf-datepicker-portal]')!;
    const e = editor('datetime');
    act(() => e.input.focus());
    fireEvent.click(e.input);
    await frames();
    expect(portal().hasAttribute('data-gf-keyboard')).toBe(false);
    press('ArrowDown', { altKey: true });
    await frames();
    expect(portal().hasAttribute('data-gf-keyboard')).toBe(true);
  });

  it('a mouse pick after typing keeps the typed text, as before', async () => {
    const e = editor();
    fireEvent.change(e.input, { target: { value: '08/15/1990' } });
    fireEvent.click(e.input);
    await frames();
    fireEvent.click(document.querySelector('.react-datepicker__day--020')!);
    await frames();
    expect(e.commits).toEqual([]);
  });

  it('a time picked by keyboard after typing wins over the typed text', async () => {
    const e = editor('time');
    fireEvent.change(e.input, { target: { value: '11:00 AM' } });
    await openByKeyboard(e.input);
    press('ArrowDown');
    await frames();
    const picked = active().textContent;
    press('Enter');
    await frames();
    expect(picked).not.toBe('11:00 AM');
    expect(
      e.commits.map((v) =>
        new Date(v as Date).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
      )
    ).toEqual([picked]);
  });

  it('drops the keyboard mark when the calendar closes', async () => {
    const f = filter('date');
    act(() => f.input.focus());
    await openByKeyboard(f.input);
    press('Escape');
    await frames();
    expect(document.querySelector('[data-gf-keyboard]')).toBeNull();
  });

  it('picking the day that was just typed saves it', async () => {
    const e = editor();
    fireEvent.change(e.input, { target: { value: '08/20/1990' } });
    await openByKeyboard(e.input);
    press('Enter');
    await frames();
    expect(e.commits.map((v) => new Date(v as Date).toLocaleDateString('en-US'))).toEqual([
      '8/20/1990',
    ]);
  });

  it('a mouse click on the day that was just typed leaves the edit open, as before', async () => {
    const e = editor();
    fireEvent.change(e.input, { target: { value: '08/20/1990' } });
    fireEvent.click(e.input);
    await frames();
    fireEvent.click(document.querySelector('.react-datepicker__day--020')!);
    await frames();
    expect(e.commits).toEqual([]);
  });

  it.each([
    ['date' as const, { dateCommitMode: 'apply' as const }, '08/20/1990'],
    ['datetime' as const, {}, '08/20/1990, 10:00 AM'],
  ])('%s with Ok/Cancel: picking the typed day still waits for Ok', async (type, opts, text) => {
    const e = editor(type, opts);
    fireEvent.change(e.input, { target: { value: text } });
    await openByKeyboard(e.input);
    press('Enter');
    await frames();
    expect(e.commits).toEqual([]);
  });

  it('gives focus to the cell when the pick takes the editor away', async () => {
    const e = editor('date', { cell: true });
    await openByKeyboard(e.input);
    press('Enter');
    e.end();
    await frames();
    expect(active()).toBe(e.container.querySelector('.gf-cell'));
  });

  it('gives focus to the cell when the editor goes away with its calendar still open', async () => {
    const e = editor('date', { cell: true });
    await openByKeyboard(e.input);
    e.end();
    await frames();
    expect(active()).toBe(e.container.querySelector('.gf-cell'));
  });

  it('finds the cell again when a virtualized row mounts a new node for it', async () => {
    const e = editor('date', { cell: true });
    await openByKeyboard(e.input);
    press('Enter');
    e.end();
    const old = e.container.querySelector('.gf-cell') as HTMLElement;
    const fresh = old.cloneNode() as HTMLElement;
    const other = old.cloneNode() as HTMLElement;
    other.dataset.rowIndex = '1';
    const sibling = old.cloneNode() as HTMLElement;
    sibling.dataset.columnId = 'name';
    old.replaceWith(other, sibling, fresh);
    await frames();
    expect(active()).toBe(fresh);
    other.remove();
    sibling.remove();
    fresh.replaceWith(old);
  });

  it('a press inside the calendar still gives focus back', async () => {
    const f = filter();
    await openByKeyboard(f.input);
    fireEvent.mouseDown(active());
    press('Enter');
    await frames();
    expect(active()).toBe(f.input);
  });

  it('leaves focus where something else put it', async () => {
    const elsewhere = document.body.appendChild(document.createElement('button'));
    const e = editor('date', { cell: true });
    await openByKeyboard(e.input);
    press('Enter');
    e.end();
    act(() => elsewhere.focus());
    await frames();
    expect(active()).toBe(elsewhere);
    elsewhere.remove();
  });

  it('owes nothing after Tab: the grid moves focus itself', async () => {
    const e = editor('date', { cell: true });
    await openByKeyboard(e.input);
    press('Tab');
    e.end();
    await frames();
    expect(active()).toBe(document.body);
  });

  it('does not take focus back after a press outside the calendar', async () => {
    const e = editor('date', { cell: true });
    await openByKeyboard(e.input);
    fireEvent.mouseDown(document.body);
    act(() => active().blur());
    e.end();
    await frames();
    await waitFor(() => expect(active()).toBe(document.body));
  });
});
