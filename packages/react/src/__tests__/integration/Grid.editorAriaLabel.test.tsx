/**
 * Integration regression: while a cell editor is open, its input
 * must expose a meaningful `aria-label` (the column display name) so screen
 * readers announce which field is being edited.
 *
 * Wiring under test: `useGridColumns` resolves `columnAccessibleName` from
 * `column.header` (string) → `EditorHost` → each editor applies it to its
 * input. This asserts the CHAIN at the grid level for every editor type the
 * playground exposes — a unit test on one editor cannot catch a break in the
 * hand-off.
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
  name: string;
  age: number;
  birthDate: Date;
  shiftTime: number;
}

const rows: Row[] = [
  {
    id: 1,
    name: 'John',
    age: 30,
    birthDate: new Date(1990, 4, 15),
    shiftTime: new Date(2024, 0, 1, 9, 15).getTime(),
  },
  {
    id: 2,
    name: 'Jane',
    age: 25,
    birthDate: new Date(1985, 10, 20),
    shiftTime: new Date(2024, 0, 1, 18, 30).getTime(),
  },
];

const columns: GridColumn<Row>[] = [
  { id: 'id', accessorKey: 'id', header: 'ID', size: 80 },
  { id: 'name', accessorKey: 'name', header: 'Employee Name', size: 140 },
  { id: 'age', accessorKey: 'age', header: 'Age', size: 90 },
  {
    id: 'birthDate',
    accessorKey: 'birthDate',
    header: 'Birth Date',
    size: 120,
    meta: { format: { type: 'date' } },
  } as any,
  {
    id: 'shiftTime',
    accessorKey: 'shiftTime',
    header: 'Shift Time',
    size: 120,
    meta: { format: { type: 'time' } },
  } as any,
];

const getCellValue = (rowIndex: number, columnId: string) =>
  (rows[rowIndex] as any)?.[columnId];

function renderGrid() {
  return render(
    <GridForge
      rows={rows}
      columns={columns}
      getCellValue={getCellValue}
      onCellChange={() => {}}
      config={{
        selection: { cell: 'single' },
        editing: { enabled: true, mode: 'inline', activation: ['double-click', 'enter', 'typing'] },
      }}
    />
  );
}

/** Double-click the cell open and return the editor input. */
function openEditor(container: HTMLElement, rowIndex: number, columnId: string): HTMLInputElement {
  const cell = container.querySelector(
    `[data-row-index="${rowIndex}"][data-column-id="${columnId}"] .gf-cell`
  ) as HTMLElement;
  expect(cell, `cell (${rowIndex}, ${columnId}) not found`).toBeTruthy();
  act(() => {
    fireEvent.doubleClick(cell);
  });
  const input = container.querySelector(
    `[data-row-index="${rowIndex}"][data-column-id="${columnId}"] input`
  ) as HTMLInputElement;
  expect(input, `no editor input opened for (${rowIndex}, ${columnId})`).toBeTruthy();
  return input;
}

describe('Editor input aria-label', () => {
  it('text editor input carries the column display name', () => {
    const { container } = renderGrid();
    const input = openEditor(container, 0, 'name');
    expect(input.getAttribute('aria-label')).toBe('Employee Name');
  });

  it('numeric (text-editor) input carries the column display name', () => {
    const { container } = renderGrid();
    const input = openEditor(container, 0, 'age');
    expect(input.getAttribute('aria-label')).toBe('Age');
  });

  it('date editor input carries the column display name', () => {
    const { container } = renderGrid();
    const input = openEditor(container, 0, 'birthDate');
    expect(input.getAttribute('aria-label')).toBe('Birth Date');
  });

  it('time editor input carries the column display name', () => {
    const { container } = renderGrid();
    const input = openEditor(container, 0, 'shiftTime');
    expect(input.getAttribute('aria-label')).toBe('Shift Time');
  });
});
