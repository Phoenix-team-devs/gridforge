import { describe, it, expect, afterEach } from 'vitest';
import React from 'react';
import { render, cleanup, fireEvent, act } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';
import { registerGridModule } from '@gridforge/react/internal';

// A press on the editing cell outside its control (the space around a checkbox) starts no cell
// gesture: a cell range module would otherwise select the editing cell as a one-cell range and
// draw a second ring around the open editor. This stand-in module only counts the presses the
// grid hands to the range gestures.
const presses: Array<[number, string]> = [];
registerGridModule({
  useGridModule: () => ({}),
  useGridInteractions: () => ({
    cellRangePointer: {
      mouseDown: (rowIndex: number, columnId: string) => {
        presses.push([rowIndex, columnId]);
        return false;
      },
      click: () => false,
      focusAfterClick: () => false,
      cancelPendingStart: () => {},
      resetShiftGesture: () => {},
    },
  }),
} as any);
afterEach(() => {
  cleanup();
  presses.length = 0;
});

interface Row {
  id: number;
  active: boolean;
}
const rows: Row[] = [
  { id: 1, active: true },
  { id: 2, active: false },
];
const columns: GridColumn<Row>[] = [
  { id: 'id', accessorKey: 'id', header: 'ID', size: 80 },
  {
    id: 'active',
    accessorKey: 'active',
    header: 'Active',
    size: 120,
    meta: { format: { type: 'boolean' } },
  },
];
const cellAt = (c: HTMLElement, row: number, col: string) =>
  c.querySelector(`[data-row-index="${row}"][data-column-id="${col}"] .gf-cell`) as HTMLElement;

function doubleClick(el: HTMLElement) {
  fireEvent.mouseDown(el, { detail: 1 });
  fireEvent.mouseUp(el, { detail: 1 });
  fireEvent.click(el, { detail: 1 });
  fireEvent.mouseDown(el, { detail: 2 });
  fireEvent.mouseUp(el, { detail: 2 });
  fireEvent.click(el, { detail: 2 });
  fireEvent.doubleClick(el, { detail: 2 });
}

async function openEditor() {
  const utils = render(
    <GridForge
      rows={rows}
      columns={columns}
      getCellValue={(r: number, c: string) => (rows[r] as unknown as Record<string, unknown>)[c]}
      onCellChange={() => {}}
      config={{ editing: { enabled: true, activation: ['double-click'] } }}
    />
  );
  act(() => doubleClick(cellAt(utils.container, 1, 'active')));
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
  const editor = utils.container.querySelector(
    '[data-row-index="1"][data-column-id="active"] .gf-cell-boolean-editor'
  ) as HTMLElement;
  expect(editor).not.toBeNull();
  presses.length = 0;
  return { ...utils, editor };
}

describe('press on the editing cell outside its control', () => {
  it('starts no cell range gesture, on the first or second press of a double-click', async () => {
    const { container, editor } = await openEditor();
    act(() => doubleClick(editor));
    act(() => {
      fireEvent.mouseDown(cellAt(container, 1, 'active'), { detail: 1 });
    });
    expect(presses).toEqual([]);
  });

  it('a press on another cell still starts the gesture', async () => {
    const { container } = await openEditor();
    act(() => {
      fireEvent.mouseDown(cellAt(container, 0, 'id'), { detail: 1 });
    });
    expect(presses).toEqual([[0, 'id']]);
  });
});
