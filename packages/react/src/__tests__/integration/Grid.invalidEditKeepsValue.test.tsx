/**
 * An edit that is not a value for the column's type leaves the cell as it was: letters or a lone
 * minus in a number, currency or percent cell, and text that is not a date or a time in a date,
 * datetime or time cell. An emptied editor clears the cell, in every type. Same result for Enter,
 * Tab and a click on another cell. No message, no validator involved.
 */
import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, fireEvent, act, cleanup } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';

afterEach(cleanup);

const TIME = new Date(2024, 0, 1, 9, 15).getTime();
const makeRow = () => ({
  n: 52000,
  c: 52000,
  p: 0.5,
  d: new Date(1990, 4, 15),
  dt: new Date(2024, 1, 3, 14, 5),
  t: TIME,
  s: 'hello',
});
type Row = ReturnType<typeof makeRow>;

const col = (id: keyof Row, type?: string, extra?: Record<string, unknown>): GridColumn<Row> =>
  ({
    id,
    accessorKey: id,
    header: id,
    size: 120,
    ...extra,
    meta: type
      ? { format: type === 'currency' ? { type, currency: 'USD' } : { type } }
      : undefined,
  }) as GridColumn<Row>;

const columns = [
  col('n', 'number'),
  col('c', 'currency'),
  col('p', 'percent'),
  col('d', 'date'),
  col('dt', 'datetime'),
  col('t', 'time'),
  col('s'),
];

type Gesture = 'Enter' | 'Tab' | 'click away';

async function edit(
  columnId: keyof Row,
  text: string | null,
  gesture: Gesture,
  cols: GridColumn<Row>[] = columns
) {
  const rows = [makeRow(), makeRow()];
  const changes: unknown[] = [];
  const { container } = render(
    <GridForge
      rows={rows}
      columns={cols}
      getCellValue={(r: number, c: string) => (rows[r] as any)[c]}
      onCellChange={(r: number, c: string, v: unknown) => {
        changes.push(v instanceof Date ? v.toISOString() : v);
        (rows[r] as any)[c] = v;
      }}
      config={{
        selection: { cell: 'single' },
        editing: { enabled: true, mode: 'inline', activation: ['double-click', 'enter', 'typing'] },
      }}
    />
  );
  const at = (r: number, c: string) =>
    container.querySelector(`[data-row-index="${r}"][data-column-id="${c}"] .gf-cell`) as HTMLElement;
  act(() => {
    fireEvent.doubleClick(at(0, columnId));
  });
  const input = container.querySelector(
    `[data-row-index="0"][data-column-id="${columnId}"] input`
  ) as HTMLInputElement;
  expect(input, 'editor did not open').toBeTruthy();
  if (text !== null) {
    act(() => {
      fireEvent.change(input, { target: { value: text } });
    });
  }
  if (gesture === 'click away') {
    const other = at(1, 's');
    act(() => {
      fireEvent.mouseDown(other);
    });
    act(() => {
      fireEvent.mouseUp(other);
    });
    act(() => {
      fireEvent.click(other);
    });
  } else {
    act(() => {
      fireEvent.keyDown(input, { key: gesture });
    });
  }
  await act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });
  const open = !!container.querySelector(`[data-row-index="0"][data-column-id="${columnId}"] input`);
  const alerts = container.querySelectorAll('[data-row-index] [role="alert"]').length;
  return { changes, open, alerts, rows };
}

const GESTURES: Gesture[] = ['Enter', 'Tab', 'click away'];

describe('number, currency and percent: text that is not a number keeps the value', () => {
  for (const id of ['n', 'c', 'p'] as const) {
    for (const text of ['abc', '-', '.', '1.2.3', 'abc-']) {
      for (const g of GESTURES) {
        it(`${id}: ${JSON.stringify(text)} + ${g} changes nothing and ends the edit`, async () => {
          const r = await edit(id, text, g);
          expect(r.changes).toEqual([]);
          expect(r.open).toBe(false);
          expect(r.alerts).toBe(0);
        });
      }
    }
    for (const text of ['', '   ']) {
      for (const g of GESTURES) {
        it(`${id}: emptied (${JSON.stringify(text)}) + ${g} stores empty`, async () => {
          const r = await edit(id, text, g);
          expect(r.changes).toEqual([null]);
        });
      }
    }
    it(`${id}: letters mixed with a number keep the number`, async () => {
      const r = await edit(id, '12abc', 'Enter');
      expect(r.changes).toEqual([id === 'p' ? 0.12 : 12]);
    });
  }
});

describe('date, datetime and time: text that is not a date or a time keeps the value', () => {
  for (const id of ['d', 'dt', 't'] as const) {
    for (const text of ['abc', '-', '01/', '31/02/2026', '25:99']) {
      for (const g of GESTURES) {
        it(`${id}: ${JSON.stringify(text)} + ${g} changes nothing`, async () => {
          const r = await edit(id, text, g);
          expect(r.changes).toEqual([]);
          // Enter on a half-typed date or date-time leaves the editor open to be corrected.
          expect(r.open).toBe(g === 'Enter' && id !== 't');
          expect(r.alerts).toBe(0);
        });
      }
    }
    for (const text of ['', '   ']) {
      for (const g of GESTURES) {
        it(`${id}: emptied (${JSON.stringify(text)}) + ${g} stores empty`, async () => {
          const r = await edit(id, text, g);
          expect(r.changes).toEqual([null]);
        });
      }
    }
  }
});

describe('text cells and validators', () => {
  it('a text cell takes whatever is typed, and an emptied one stores empty', async () => {
    expect((await edit('s', 'abc', 'Enter')).changes).toEqual(['abc']);
    expect((await edit('s', '', 'Enter')).changes).toEqual([null]);
  });

  it('a column validator does not change what an unparsable number does', async () => {
    const withValidator = columns.map((c) =>
      (c as any).id === 'n' ? ({ ...c, validators: [() => null] } as GridColumn<Row>) : c
    );
    const r = await edit('n', 'abc', 'Enter', withValidator);
    expect(r.changes).toEqual([]);
    expect(r.open).toBe(false);
  });

  it('a key that opens a number editor with a letter and Enter keep the value', async () => {
    const rows = [makeRow()];
    const changes: unknown[] = [];
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={(r: number, c: string) => (rows[r] as any)[c]}
        onCellChange={(_r: number, _c: string, v: unknown) => changes.push(v)}
        config={{
          selection: { cell: 'single' },
          editing: { enabled: true, mode: 'inline', activation: ['double-click', 'enter', 'typing'] },
        }}
      />
    );
    const cell = container.querySelector(
      '[data-row-index="0"][data-column-id="n"] .gf-cell'
    ) as HTMLElement;
    act(() => {
      fireEvent.mouseDown(cell);
    });
    act(() => {
      fireEvent.click(cell);
    });
    act(() => {
      fireEvent.keyDown(cell, { key: 'a' });
    });
    const input = container.querySelector(
      '[data-row-index="0"][data-column-id="n"] input'
    ) as HTMLInputElement | null;
    if (input) {
      act(() => {
        fireEvent.keyDown(input, { key: 'Enter' });
      });
    }
    expect(changes).toEqual([]);
  });
});
