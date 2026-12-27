/**
 * Integration regression: segment navigation in a date-like
 * editor scrolls the editor's own `<input>` (`scrollLeft`) to bring the selected segment
 * into view. That fires a `scroll` event, and Grid's date-edit scroll listener treated every
 * scroll during a date-like edit as "the user scrolled the grid away" and cancelled the edit.
 *
 * Goes through `<GridForge>` (not DateEditor alone) so the Grid-level listener is exercised.
 */
import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, fireEvent, act, cleanup } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';

afterEach(() => {
  cleanup();
});

interface Row {
  id: number;
  birthDate: Date;
  updated: Date;
  shiftTime: number;
}

const rows: Row[] = Array.from({ length: 30 }, (_, i) => ({
  id: i + 1,
  birthDate: new Date(1990, 4, 15),
  updated: new Date(2024, 1, 3, 14, 5),
  shiftTime: new Date(2024, 0, 1, 9, 15).getTime(),
}));

const dateCol = (id: keyof Row, type: 'date' | 'datetime' | 'time', header: string) =>
  ({ id, accessorKey: id, header, size: 60, meta: { format: { type } } }) as GridColumn<Row>;

const columns: GridColumn<Row>[] = [
  { id: 'id', accessorKey: 'id', header: 'ID', size: 60 },
  dateCol('birthDate', 'date', 'Birth Date'),
  dateCol('updated', 'datetime', 'Updated'),
  dateCol('shiftTime', 'time', 'Shift Time'),
];

const getCellValue = (rowIndex: number, columnId: string) =>
  (rows[rowIndex] as any)?.[columnId];

function renderGrid(extraConfig: Record<string, unknown> = {}) {
  return render(
    <GridForge
      rows={rows}
      columns={columns}
      getCellValue={getCellValue}
      onCellChange={() => {}}
      config={{
        selection: { cell: 'single' },
        editing: { enabled: true, mode: 'inline', activation: ['double-click', 'enter', 'typing'] },
        ...extraConfig,
      }}
    />
  );
}

function editorInput(container: HTMLElement, columnId: string): HTMLInputElement | null {
  return container.querySelector(
    `[data-row-index="0"][data-column-id="${columnId}"] input`
  ) as HTMLInputElement | null;
}

function openEditor(container: HTMLElement, columnId: string): HTMLInputElement {
  const cell = container.querySelector(
    `[data-row-index="0"][data-column-id="${columnId}"] .gf-cell`
  ) as HTMLElement;
  expect(cell, `cell (0, ${columnId}) not found`).toBeTruthy();
  act(() => {
    fireEvent.doubleClick(cell);
  });
  const input = editorInput(container, columnId);
  expect(input, `no editor opened for ${columnId}`).toBeTruthy();
  return input!;
}

describe("date-like editor: the editor's own scroll does not end the edit", () => {
  for (const layout of [
    { name: 'unpinned', config: {} },
    { name: 'pinned', config: { pinnedColumns: { left: ['id'] } } },
  ]) {
    for (const columnId of ['birthDate', 'updated', 'shiftTime']) {
      it(`${columnId} (${layout.name}): a scroll event from the editor input keeps the edit open`, () => {
        const { container } = renderGrid(layout.config);
        const input = openEditor(container, columnId);
        act(() => {
          input.scrollLeft = 30;
          input.dispatchEvent(new Event('scroll'));
        });
        expect(editorInput(container, columnId)).toBe(input);
      });
    }
  }

  it('a vertical scroll of the grid still closes the date editor (unchanged)', () => {
    const { container } = renderGrid();
    openEditor(container, 'birthDate');
    const scroller = container.querySelector('.gf-scrollable-section') as HTMLElement;
    expect(scroller).toBeTruthy();
    act(() => {
      scroller.scrollTop = 200;
      scroller.dispatchEvent(new Event('scroll'));
    });
    expect(editorInput(container, 'birthDate')).toBeNull();
  });

  // Focusing a control of the calendar can scroll the page; the grid itself did not move.
  for (const inCalendar of [true, false]) {
    it(`a page scroll ${inCalendar ? 'keeps' : 'still closes'} the editor with focus ${
      inCalendar ? 'in the calendar' : 'on the input'
    }`, () => {
      const { container } = renderGrid();
      openEditor(container, 'birthDate');
      if (inCalendar) {
        const portal = document.createElement('div');
        portal.setAttribute('data-gf-datepicker-portal', 'true');
        portal.setAttribute('data-gf-keyboard', '');
        const button = portal.appendChild(document.createElement('button'));
        document.body.appendChild(portal);
        act(() => button.focus());
      }
      act(() => {
        document.dispatchEvent(new Event('scroll'));
      });
      expect(editorInput(container, 'birthDate') !== null).toBe(inCalendar);
      document.querySelectorAll('body > [data-gf-datepicker-portal]').forEach((n) => n.remove());
    });
  }

  it('a scroll of the grid closes the editor even with focus in the calendar', () => {
    const { container } = renderGrid();
    openEditor(container, 'birthDate');
    const portal = document.createElement('div');
    portal.setAttribute('data-gf-datepicker-portal', 'true');
    portal.setAttribute('data-gf-keyboard', '');
    const button = portal.appendChild(document.createElement('button'));
    document.body.appendChild(portal);
    act(() => button.focus());
    const scroller = container.querySelector('.gf-scrollable-section') as HTMLElement;
    act(() => {
      scroller.scrollTop = 200;
      scroller.dispatchEvent(new Event('scroll'));
    });
    expect(editorInput(container, 'birthDate')).toBeNull();
    portal.remove();
  });

  it('a page scroll still closes the editor of a calendar used with the mouse', () => {
    const { container } = renderGrid();
    openEditor(container, 'birthDate');
    const portal = document.createElement('div');
    portal.setAttribute('data-gf-datepicker-portal', 'true');
    const button = portal.appendChild(document.createElement('button'));
    document.body.appendChild(portal);
    act(() => button.focus());
    act(() => {
      document.dispatchEvent(new Event('scroll'));
    });
    expect(editorInput(container, 'birthDate')).toBeNull();
    portal.remove();
  });
});
