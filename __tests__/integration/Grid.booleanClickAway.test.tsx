// A toggle in the built-in boolean editor is committed by a click on another cell, like a text edit.
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, fireEvent, act, cleanup } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';

afterEach(() => cleanup());

type Row = { name: string; active: unknown };

const BOOLEAN: Partial<GridColumn<Row>> = { meta: { format: { type: 'boolean' } } } as never;
const checkbox = (checkedValue: unknown, uncheckedValue: unknown) =>
  ({ meta: { editor: { type: 'checkbox', checkedValue, uncheckedValue } } }) as never;

function setup(
  active: unknown,
  column: Partial<GridColumn<Row>>,
  activation: ('double-click' | 'typing')[] = ['double-click']
) {
  const rows: Row[] = [
    { name: 'a', active },
    { name: 'b', active },
  ];
  const onCellChange = vi.fn((i: number, id: string, value: unknown) => {
    (rows[i] as Record<string, unknown>)[id] = value;
  });
  const columns = [
    { id: 'name', accessorKey: 'name', header: 'Name', size: 100 },
    { id: 'active', accessorKey: 'active', header: 'Active', size: 100, ...column },
  ] as GridColumn<Row>[];
  const { container } = render(
    <GridForge
      rows={rows}
      columns={columns}
      getCellValue={(i, id) => (rows[i] as Record<string, unknown>)[id]}
      onCellChange={onCellChange}
      config={{ editing: { enabled: true, activation } }}
      style={{ width: 400, height: 200 }}
    />
  );
  const cell = (row: number, id: string) =>
    container.querySelector<HTMLElement>(`[data-row-index="${row}"][data-column-id="${id}"]`)!;
  const open = () => {
    act(() => {
      fireEvent.doubleClick(cell(0, 'active'));
    });
    return cell(0, 'active').querySelector<HTMLInputElement>('.gf-cell-boolean-editor input')!;
  };
  const toggle = (input: HTMLInputElement) =>
    act(() => {
      fireEvent.click(input);
    });
  // Two `act`s: a real browser renders between mousedown and click.
  const clickAway = () => {
    act(() => {
      fireEvent.mouseDown(cell(1, 'name'));
    });
    act(() => {
      fireEvent.click(cell(1, 'name'));
    });
  };
  return { onCellChange, cell, open, toggle, clickAway };
}

describe('boolean editor click-away', () => {
  it.each([
    ['boolean, tick', false, BOOLEAN, true],
    ['boolean, untick', true, BOOLEAN, false],
    ['Y/N', 'N', checkbox('Y', 'N'), 'Y'],
    ['1/0', 1, checkbox(1, 0), 0],
    ['empty cell', null, BOOLEAN, true],
    // Cases where parsing the buffer by column type would store the wrong value or type.
    ['checkbox editor without a format', false, checkbox(true, false), true],
    ['1/0 on an empty cell', null, checkbox(1, 0), 1],
  ] as const)('commits the toggle: %s', (_name, start, column, expected) => {
    const grid = setup(start, column);
    grid.toggle(grid.open());
    grid.clickAway();
    expect(grid.onCellChange.mock.calls.map((c) => c.slice(0, 3))).toEqual([
      [0, 'active', expected],
    ]);
  });

  it.each([
    ['untouched boolean', false, BOOLEAN, 0],
    ['untouched Y/N', 'N', checkbox('Y', 'N'), 0],
    ['untouched out-of-spec value', 'maybe', checkbox('Y', 'N'), 0],
    ['untouched empty cell with an empty unchecked value', null, checkbox('X', ''), 0],
    ['untouched string "true"', 'true', BOOLEAN, 0],
    ['toggled twice', 'N', checkbox('Y', 'N'), 2],
  ] as const)('writes nothing: %s', (_name, start, column, toggles) => {
    const grid = setup(start, column);
    const input = grid.open();
    for (let i = 0; i < toggles; i++) grid.toggle(input);
    grid.clickAway();
    expect(grid.onCellChange).not.toHaveBeenCalled();
    expect(grid.cell(0, 'active').querySelector('.gf-cell-boolean-editor')).toBeNull();
  });

  // The editor starts from what the read view shows.
  it.each([
    ['string "true" in a boolean column', 'true', BOOLEAN, false],
    ['boolean true', true, BOOLEAN, true],
    ['empty value as unchecked', null, checkbox('X', ''), false],
  ] as const)('opens like the read view: %s', (_name, start, column, checked) => {
    const grid = setup(start, column);
    expect(grid.cell(0, 'active').querySelector('input')!.checked).toBe(checked);
    expect(grid.open().checked).toBe(checked);
  });

  // A value another path put in the buffer (a custom editor) is committed as before.
  it("commits what a developer's editor holds", () => {
    const renderEditCell = ({ setEditCellValue }: { setEditCellValue: (v: unknown) => void }) => (
      <button onClick={() => setEditCellValue(true)}>set</button>
    );
    const grid = setup(false, { meta: { format: { type: 'boolean' }, renderEditCell } } as never);
    act(() => {
      fireEvent.doubleClick(grid.cell(0, 'active'));
    });
    act(() => {
      fireEvent.click(grid.cell(0, 'active').querySelector('button')!);
    });
    grid.clickAway();
    expect(grid.onCellChange.mock.calls.map((c) => c[2])).toEqual([true]);
  });

  it.each([
    ['cleared with Backspace', 'Backspace', true, BOOLEAN, null],
    ['opened by typing', 'x', 'Y', checkbox('Y', 'N'), 'x'],
  ] as const)(
    'keeps the old click-away result for a session %s',
    (_name, key, start, column, expected) => {
      const grid = setup(start, column, ['double-click', 'typing']);
      act(() => {
        fireEvent.mouseDown(grid.cell(0, 'active'));
      });
      act(() => {
        fireEvent.click(grid.cell(0, 'active'));
      });
      act(() => {
        fireEvent.keyDown(grid.cell(0, 'active'), { key });
      });
      grid.clickAway();
      expect(grid.onCellChange.mock.calls.map((c) => c[2])).toEqual([expected]);
    }
  );

  it('Escape still discards the toggle', () => {
    const grid = setup(false, BOOLEAN);
    const input = grid.open();
    grid.toggle(input);
    act(() => {
      fireEvent.keyDown(input, { key: 'Escape' });
    });
    grid.clickAway();
    expect(grid.onCellChange).not.toHaveBeenCalled();
  });

  it('after Escape the editor opens again from the stored value', () => {
    const grid = setup('N', checkbox('Y', 'N'));
    const input = grid.open();
    grid.toggle(input);
    expect(input.checked).toBe(true);
    act(() => {
      fireEvent.keyDown(input, { key: 'Escape' });
    });
    expect(grid.open().checked).toBe(false);
  });

  // Enter and Tab commit through the editor itself, not through the buffer: once, and never the buffer token.
  it.each([
    ['Enter', 1, ['Y']],
    ['Tab', 1, ['Y']],
    ['Enter', 2, []],
    ['Tab', 2, []],
  ] as const)('%s after %i toggle(s) commits %j and never the buffer token', async (key, toggles, expected) => {
    const grid = setup('N', checkbox('Y', 'N'));
    const input = grid.open();
    for (let i = 0; i < toggles; i++) grid.toggle(input);
    // Enter and Tab move the selection in a follow-up update, so let it settle inside act.
    await act(async () => {
      fireEvent.keyDown(input, { key });
    });
    expect(grid.onCellChange.mock.calls.map((c) => c[2])).toEqual(expected);
    expect(JSON.stringify(grid.onCellChange.mock.calls)).not.toContain('gf-checkbox');
  });
});
