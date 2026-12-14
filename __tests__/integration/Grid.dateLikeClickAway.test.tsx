import { describe, it, expect, afterEach } from 'vitest';
import React from 'react';
import { render, cleanup, fireEvent, act, waitFor } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';

// Opening a date-like cell and leaving it must not change the value, whether or not the
// picker can read it.
afterEach(() => cleanup());

type Mode = 'immediate' | 'apply';
type Type = 'date' | 'datetime' | 'time';

function setup(type: Type, value: unknown, mode: Mode, format: Record<string, unknown> = {}) {
  const data: Record<string, unknown>[] = [
    { d: value, other: 'x' },
    { d: value, other: 'y' },
  ];
  const changes: unknown[] = [];
  const columns: GridColumn<Record<string, unknown>>[] = [
    { id: 'd', accessorKey: 'd', header: 'd', size: 200, meta: { format: { type, ...format } } },
    { id: 'other', accessorKey: 'other', header: 'other', size: 100 },
  ] as any;
  const utils = render(
    <GridForge
      rows={data}
      columns={columns}
      getCellValue={(r: number, c: string) => data[r]?.[c]}
      onCellChange={(r: number, c: string, v: any) => {
        changes.push(v);
        data[r][c] = v;
      }}
      config={{
        editing: {
          enabled: true,
          mode: 'inline',
          activation: ['double-click', 'typing'],
          dateLike: { dateCommitMode: mode, timeCommitMode: mode },
        },
      }}
    />
  );
  const cell = (r: number, c: string) =>
    utils.container
      .querySelector<HTMLElement>(`[data-row-index="${r}"][data-column-id="${c}"]`)!
      .querySelector<HTMLElement>('.gf-cell')!;
  const tick = () => new Promise((res) => setTimeout(res, 5));
  // One act per browser event: batching them hides the defect.
  const step = async (send: () => void) => {
    await act(async () => {
      send();
      await tick();
    });
  };
  const open = async () => {
    await step(() => fireEvent.doubleClick(cell(0, 'd')));
    return waitFor(() => {
      const input = utils.container.querySelector<HTMLInputElement>('[data-column-id="d"] input');
      expect(input).not.toBeNull();
      return input!;
    });
  };
  const clickAway = async (input: HTMLInputElement) => {
    const target = cell(1, 'other');
    await step(() => fireEvent.pointerDown(target, { button: 0 }));
    await step(() => fireEvent.mouseDown(target, { button: 0 }));
    await step(() => fireEvent.blur(input, { relatedTarget: target }));
    await step(() => fireEvent.pointerUp(target, { button: 0 }));
    await step(() => fireEvent.mouseUp(target, { button: 0 }));
    await step(() => fireEvent.click(target, { button: 0 }));
  };
  const key = (input: HTMLInputElement, k: string) =>
    step(() => fireEvent.keyDown(input, { key: k }));
  const typeText = (input: HTMLInputElement, text: string) =>
    step(() => fireEvent.change(input, { target: { value: text } }));
  // Select the cell and press Delete: the grid opens an emptied editor.
  const openByDelete = async () => {
    await step(() => fireEvent.mouseDown(cell(0, 'd'), { button: 0 }));
    await step(() => fireEvent.mouseUp(cell(0, 'd'), { button: 0 }));
    await step(() => fireEvent.click(cell(0, 'd'), { button: 0 }));
    await step(() => fireEvent.keyDown(document.activeElement ?? cell(0, 'd'), { key: 'Delete' }));
    return utils.container.querySelector<HTMLInputElement>('[data-column-id="d"] input')!;
  };
  const pick = (el: HTMLElement) => step(() => fireEvent.click(el));
  return { data, changes, open, openByDelete, clickAway, key, typeText, pick };
}

describe('Delete on a cell the picker cannot read still clears it', () => {
  for (const type of ['date', 'datetime'] as Type[]) {
    it(`${type} 'TBD'`, async () => {
      const g = setup(type, 'TBD', 'immediate');
      const input = await g.openByDelete();
      expect(input).toBeTruthy();
      await g.clickAway(input!);
      expect(g.data[0].d).toBeNull();
    });
  }
});

const UNREADABLE: [Type, string][] = [
  ['date', 'TBD'],
  ['datetime', 'TBD'],
  ['time', '14:30'],
  ['time', 'TBD'],
];

describe('a stored value the picker cannot read survives an untouched session', () => {
  for (const [type, value] of UNREADABLE) {
    for (const mode of ['immediate', 'apply'] as Mode[]) {
      // Enter in a time picker is react-datepicker's own option pick (same on main): found-hsn-420.
      const gestures = type === 'time' ? ['click away', 'Tab'] : ['click away', 'Tab', 'Enter'];
      for (const gesture of gestures) {
        it(`${type} '${value}' (${mode}): ${gesture}`, async () => {
          const g = setup(type, value, mode);
          const input = await g.open();
          if (gesture === 'click away') await g.clickAway(input);
          else await g.key(input, gesture);
          expect(g.changes).toEqual([]);
          expect(g.data[0].d).toBe(value);
        });
      }
      it(`${type} '${value}' (${mode}): letters then click away`, async () => {
        const g = setup(type, value, mode);
        const input = await g.open();
        await g.typeText(input, 'ab');
        await g.clickAway(input);
        expect(g.changes).toEqual([]);
        expect(g.data[0].d).toBe(value);
      });
    }
  }
});

describe('the unreadable-value guard stays on date-like columns', () => {
  for (const mode of ['immediate', 'apply'] as Mode[]) {
    it(`a text column holding 'abc' still clears when emptied (${mode})`, async () => {
      const g = setup('text' as Type, 'abc', mode);
      const input = await g.open();
      await g.typeText(input, '');
      await g.clickAway(input);
      expect(g.data[0].d).toBeNull();
    });
  }
});

describe('letters typed over an unreadable value and then deleted again', () => {
  for (const mode of ['immediate', 'apply'] as Mode[]) {
    it(`date 'TBD' (${mode}): an emptied input clears it`, async () => {
      const g = setup('date', 'TBD', mode);
      const input = await g.open();
      await g.typeText(input, 'ab');
      await g.typeText(input, '');
      await g.clickAway(input);
      expect(g.data[0].d).toBeNull();
    });
  }
});

describe('a readable value emptied by the user still clears', () => {
  for (const type of ['date', 'datetime', 'time'] as Type[]) {
    for (const mode of ['immediate', 'apply'] as Mode[]) {
      it(`${type} (${mode})`, async () => {
        const g = setup(type, '2024-01-15T10:00:00', mode);
        const input = await g.open();
        await g.typeText(input, '');
        await g.clickAway(input);
        expect(g.data[0].d).toBeNull();
      });
    }
  }
});

describe("a time column's own format.parse", () => {
  const parse = (s: string) => (s === '930' ? new Date(2024, 0, 15, 9, 30) : undefined);
  for (const mode of ['immediate', 'apply'] as Mode[]) {
    it(`typed text it accepts is stored on click away (${mode})`, async () => {
      const g = setup('time', new Date(2024, 0, 15, 8, 0), mode, { parse });
      const input = await g.open();
      await g.typeText(input, '930');
      await g.clickAway(input);
      expect((g.data[0].d as Date).getHours()).toBe(9);
      expect((g.data[0].d as Date).getMinutes()).toBe(30);
    });
    it(`a string value is not rewritten by an untouched session (${mode})`, async () => {
      const g = setup('time', '2024-01-15T08:00:00', mode, { parse });
      const input = await g.open();
      await g.clickAway(input);
      expect(g.data[0].d).toBe('2024-01-15T08:00:00');
    });
  }
});

describe("an app's format.parse that answers undefined for an emptied input", () => {
  const parse = (s: string) => (/^\d\d:\d\d$/.test(s) ? new Date(2024, 0, 15, 8, 0) : undefined);
  for (const mode of ['immediate', 'apply'] as Mode[]) {
    {
      it(`emptying a time value then click away clears it (${mode})`, async () => {
        const g = setup('time', new Date(2024, 0, 15, 8, 0), mode, { parse });
        const input = await g.open();
        await g.typeText(input, '');
        await g.clickAway(input);
        expect(g.data[0].d).toBeNull();
      });
    }
  }
});

describe('a time picked from the list after the input was emptied', () => {
  it('commits the pick, not a clear', async () => {
    const g = setup('time', new Date(2024, 0, 15, 9, 0), 'immediate', { hour12: false });
    const input = await g.open();
    await g.typeText(input, '');
    const item = await waitFor(() => {
      const el = [
        ...document.querySelectorAll<HTMLElement>('.react-datepicker__time-list-item'),
      ].find((e) => e.textContent?.trim() === '10:30');
      expect(el).toBeDefined();
      return el!;
    });
    await g.pick(item);
    expect(g.data[0].d).not.toBeNull();
    expect((g.data[0].d as Date).getHours()).toBe(10);
    expect((g.data[0].d as Date).getMinutes()).toBe(30);
  });
});

describe('a calendar day clicked after the input was emptied', () => {
  it('commits the clicked day (immediate mode)', async () => {
    const g = setup('date', new Date(2024, 0, 15), 'immediate');
    const input = await g.open();
    await g.typeText(input, '');
    const day = await waitFor(() => {
      const el = [
        ...document.querySelectorAll<HTMLElement>(
          '.react-datepicker__day:not(.react-datepicker__day--outside-month)',
        ),
      ].find((e) => e.textContent?.trim() === '20');
      expect(el).toBeDefined();
      return el!;
    });
    await g.pick(day);
    expect(g.data[0].d).not.toBeNull();
    expect((g.data[0].d as Date).getDate()).toBe(20);
  });
});

describe('a grid with a renderEditCell that leaves the date column to the built-in editor', () => {
  it("keeps 'TBD' after an untouched session", async () => {
    const data: Record<string, unknown>[] = [{ d: 'TBD', other: 'x' }, { d: 'TBD', other: 'y' }];
    const changes: unknown[] = [];
    const utils = render(
      <GridForge
        rows={data}
        columns={
          [
            { id: 'd', accessorKey: 'd', header: 'd', size: 200, meta: { format: { type: 'date' } } },
            { id: 'other', accessorKey: 'other', header: 'other', size: 100 },
          ] as any
        }
        getCellValue={(r: number, c: string) => data[r]?.[c]}
        onCellChange={(r: number, c: string, v: any) => {
          changes.push(v);
          data[r][c] = v;
        }}
        renderEditCell={() => undefined as any}
        config={{ editing: { enabled: true, mode: 'inline', activation: ['double-click'] } }}
      />
    );
    const cell = (r: number, c: string) =>
      utils.container
        .querySelector<HTMLElement>(`[data-row-index="${r}"][data-column-id="${c}"]`)!
        .querySelector<HTMLElement>('.gf-cell')!;
    await act(async () => {
      fireEvent.doubleClick(cell(0, 'd'));
      await new Promise((res) => setTimeout(res, 5));
    });
    const input = await waitFor(() => {
      const el = utils.container.querySelector<HTMLInputElement>('[data-column-id="d"] input');
      expect(el).not.toBeNull();
      return el!;
    });
    const target = cell(1, 'other');
    for (const send of [
      () => fireEvent.pointerDown(target, { button: 0 }),
      () => fireEvent.mouseDown(target, { button: 0 }),
      () => fireEvent.blur(input, { relatedTarget: target }),
      () => fireEvent.pointerUp(target, { button: 0 }),
      () => fireEvent.mouseUp(target, { button: 0 }),
      () => fireEvent.click(target, { button: 0 }),
    ]) {
      await act(async () => {
        send();
        await new Promise((res) => setTimeout(res, 5));
      });
    }
    expect(changes).toEqual([]);
    expect(data[0].d).toBe('TBD');
  });
});

describe('an app with its own editor keeps the empty result as a clear', () => {
  it("an editor over 'TBD' that sets an empty value commits null", async () => {
    const data: Record<string, unknown>[] = [{ d: 'TBD' }];
    const changes: unknown[] = [];
    const utils = render(
      <GridForge
        rows={data}
        columns={
          [
            { id: 'd', accessorKey: 'd', header: 'd', size: 200, meta: { format: { type: 'date' } } },
          ] as any
        }
        getCellValue={(r: number, c: string) => data[r]?.[c]}
        onCellChange={(r: number, c: string, v: any) => {
          changes.push(v);
          data[r][c] = v;
        }}
        renderEditCell={(p: any) => (
          <button type="button" data-testid="clear" onClick={() => p.setEditCellValue('')}>
            clear
          </button>
        )}
        config={{ editing: { enabled: true, mode: 'inline', activation: ['double-click'] } }}
      />
    );
    const cell = utils.container.querySelector<HTMLElement>('[data-column-id="d"] .gf-cell')!;
    await act(async () => {
      fireEvent.doubleClick(cell);
      await new Promise((res) => setTimeout(res, 5));
    });
    const btn = await waitFor(() => utils.getByTestId('clear'));
    await act(async () => void fireEvent.click(btn));
    await act(async () => void fireEvent.keyDown(btn.parentElement!, { key: 'Enter' }));
    expect(changes).toEqual([null]);
  });
});

describe("an app's parser on a text column with its own editor", () => {
  it('receives the empty string, not the editor marker, when the editor empties the value', async () => {
    const data: Record<string, unknown>[] = [{ t: 'abc' }];
    const seen: unknown[] = [];
    const utils = render(
      <GridForge
        rows={data}
        columns={
          [
            {
              id: 't',
              accessorKey: 't',
              header: 't',
              size: 200,
              meta: { format: { type: 'text', parse: (text: string) => (seen.push(text), text === '' ? null : text) } },
            },
          ] as any
        }
        getCellValue={(r: number, c: string) => data[r]?.[c]}
        onCellChange={(r: number, c: string, v: any) => {
          data[r][c] = v;
        }}
        renderEditCell={(p: any) => (
          <button type="button" data-testid="clear" onClick={() => p.setEditCellValue('')}>
            clear
          </button>
        )}
        config={{ editing: { enabled: true, mode: 'inline', activation: ['double-click'] } }}
      />
    );
    const cell = utils.container.querySelector<HTMLElement>('[data-column-id="t"] .gf-cell')!;
    await act(async () => {
      fireEvent.doubleClick(cell);
      await new Promise((res) => setTimeout(res, 5));
    });
    const btn = await waitFor(() => utils.getByTestId('clear'));
    await act(async () => void fireEvent.click(btn));
    await act(async () => void fireEvent.mouseDown(document.body));
    await act(async () => void fireEvent.click(document.body));
    expect(seen.length).toBeGreaterThan(0);
    expect(seen).not.toContain(' ');
  });
});

describe('seconds typed into an HH:mm time editor', () => {
  for (const gesture of ['click away', 'Enter']) {
    it(`14:30:45 stores 14:30 (${gesture})`, async () => {
      const g = setup('time', new Date(2024, 0, 15, 8, 0), 'immediate', { hour12: false });
      const input = await g.open();
      await g.typeText(input, '14:30:45');
      if (gesture === 'Enter') await g.key(input, 'Enter');
      else await g.clickAway(input);
      expect((g.data[0].d as Date).getHours()).toBe(14);
      expect((g.data[0].d as Date).getMinutes()).toBe(30);
    });
  }
});

// A date typed in full commits when the user clicks another cell, like Enter does. Text that is not
// yet a date keeps the stored value instead of emptying the cell.
describe('typed text then click away', () => {
  const FULL: [Type, string, number[]][] = [
    ['date', '01/02/2000', [2000, 0, 2]],
    ['datetime', '01/02/2000, 10:30 AM', [2000, 0, 2, 10, 30]],
    ['time', '10:30 AM', [2026, 0, 15, 10, 30]],
  ];
  for (const [type, text, parts] of FULL) {
    for (const mode of ['immediate', 'apply'] as Mode[]) {
      it(`${type} '${text}' is stored (${mode})`, async () => {
        const g = setup(type, new Date(2026, 0, 15, 8, 0), mode);
        const input = await g.open();
        await g.typeText(input, text);
        await g.clickAway(input);
        expect(g.changes).toHaveLength(1);
        const d = g.data[0].d as Date;
        expect(
          [d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()].slice(
            0,
            parts.length
          )
        ).toEqual(parts);
      });
    }
  }
  for (const mode of ['immediate', 'apply'] as Mode[]) {
    it(`an incomplete date keeps the stored value (${mode})`, async () => {
      const start = new Date(2026, 0, 15);
      const g = setup('date', start, mode);
      const input = await g.open();
      await g.typeText(input, '01/0');
      await g.clickAway(input);
      expect(g.changes).toEqual([]);
      expect(g.data[0].d).toBe(start);
    });
  }
});
