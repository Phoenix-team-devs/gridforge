/**
 * Shift+Tab onto the row-selection checkbox column.
 *
 * With `navigation.tabExitsGrid` on, Tab is the browser's: it walks the `tabindex=0`
 * cells natively. Data cells sync that native focus back into the engine through
 * `onCellFocus`; the hand-rolled checkbox cell in both row renderers did not, and its
 * `<input>` was a second tab stop. Shift+Tab from the first data column therefore left
 * the engine ring on `id` while DOM focus sat on the checkbox — two cells painted at once
 * ("selects cell 1 and 2 together") — and the next press landed on the cell's own div.
 *
 * The engine walks Tab in every mode, so Tab no longer reaches that native
 * path; the sync still covers focus that does not come from a key.
 */
import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, fireEvent, cleanup, act } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';

afterEach(cleanup);

interface Row {
  id: number;
  name: string;
  age: number;
}
const rows: Row[] = Array.from({ length: 5 }, (_, i) => ({ id: i, name: `n${i}`, age: i }));
const columns: GridColumn<Row>[] = [
  { id: 'id', accessorKey: 'id', header: 'ID', size: 80 },
  { id: 'name', accessorKey: 'name', header: 'Name', size: 120 },
  { id: 'age', accessorKey: 'age', header: 'Age', size: 80 },
];
const getCellValue = (r: number, c: string) => (rows[r] as unknown as Record<string, unknown>)[c];
const CHECKBOX = '__gf_row_select__';

const cellAt = (container: HTMLElement, row: number, col: string) =>
  container.querySelector(
    `[data-row-index="${row}"][data-column-id="${col}"] .gf-cell`
  ) as HTMLElement;
const ringHost = (container: HTMLElement) => {
  const rings = container.querySelectorAll('.gf-cell-focused');
  const host = rings[0]?.closest('[data-column-id]');
  return {
    count: rings.length,
    at: `${host?.getAttribute('data-row-index')}/${host?.getAttribute('data-column-id')}`,
  };
};
function clickCell(el: HTMLElement) {
  act(() => {
    fireEvent.mouseDown(el, { button: 0 });
    fireEvent.mouseUp(el, { button: 0 });
    fireEvent.click(el);
    el.focus();
  });
}

// Both row renderers hand-roll the checkbox cell, so every case runs on each. Pooled rows:
// jsdom reports zero-size boxes, so the pool materialises only a few rows; indices stay low.
describe.each([
  ['non-virtual renderer', false],
  ['pooled virtual renderer', true],
] as const)('Shift+Tab onto the row-checkbox column — %s', (_label, virtualized) => {
  const virtualization = { enabled: virtualized, overscan: 2 };
  const layout = { rowHeight: 40 };
  it('native focus on the checkbox cell, with no key press, moves the engine ring with it — one ring, not two', () => {
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{ selection: { row: 'multi', cell: 'multi' }, virtualization, layout }}
      />
    );
    clickCell(cellAt(container, 1, 'id'));
    expect(ringHost(container)).toEqual({ count: 1, at: '1/id' });
    // No Tab keydown here. The engine walks Tab itself and would
    // move the ring on its own, so the test would pass without the fix. Focus that does not
    // come from a key (assistive tech, a consumer's `.focus()`) is the path only the
    // checkbox cell's `onFocus` → `onCellFocus` sync covers.
    const checkboxCell = cellAt(container, 1, CHECKBOX);
    act(() => {
      checkboxCell.focus();
    });
    expect(document.activeElement).toBe(checkboxCell);
    expect(ringHost(container)).toEqual({ count: 1, at: `1/${CHECKBOX}` });
  });

  it('the checkbox cell is a single tab stop: the input inside it is not tabbable', () => {
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{ selection: { row: 'multi' }, virtualization, layout }}
      />
    );
    const cell = cellAt(container, 1, CHECKBOX);
    expect(cell.tabIndex).toBe(0);
    expect((cell.querySelector('.gf-selection-checkbox') as HTMLInputElement).tabIndex).toBe(-1);
  });

  it('shift+click on the checkbox input still leaves engine focus alone (row-range gesture)', () => {
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{ selection: { row: 'multi' }, virtualization, layout }}
      />
    );
    clickCell(cellAt(container, 1, 'name'));
    const input = cellAt(container, 3, CHECKBOX).querySelector(
      '.gf-selection-checkbox'
    ) as HTMLElement;
    act(() => {
      fireEvent.mouseDown(input, { button: 0, shiftKey: true });
      input.focus();
    });
    expect(ringHost(container).at).toBe('1/name');
  });

  it('engine-driven Shift+Tab (default navigation) walks id → checkbox → previous row, ring intact', () => {
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{ selection: { row: 'multi' }, virtualization, layout }}
      />
    );
    clickCell(cellAt(container, 1, 'id'));
    const press = () =>
      act(() => {
        fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Tab', shiftKey: true });
      });
    press();
    expect(ringHost(container)).toEqual({ count: 1, at: `1/${CHECKBOX}` });
    press();
    expect(ringHost(container)).toEqual({ count: 1, at: '0/age' });
  });
});
