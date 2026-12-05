import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render, act, fireEvent } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react';

type Row = { id: number; name: string; value: number };

const rows: Row[] = [
  { id: 1, name: 'A', value: 10 },
  { id: 2, name: 'B', value: 20 },
  { id: 3, name: 'C', value: 30 },
];

const columns: GridColumn<Row>[] = [
  { id: 'id', accessorKey: 'id', header: 'ID', size: 80 },
  { id: 'name', accessorKey: 'name', header: 'Name', size: 140 },
  { id: 'value', accessorKey: 'value', header: 'Value', size: 120 },
];

function getCellValue(rowIndex: number, columnId: string) {
  return (rows[rowIndex] as any)?.[columnId];
}

describe('Grid Ctrl+C copy (integration)', () => {
  it('multi-row copy emits TSV in visual column order (post-pinning) and excludes the checkbox column', async () => {
    const originalNavigator = globalThis.navigator;
    const writeText = vi.fn();
    (globalThis as any).navigator = {
      ...originalNavigator,
      clipboard: { ...originalNavigator.clipboard, writeText },
    };

    try {
      const { container } = render(
        <GridForge
          rows={rows}
          columns={columns}
          getCellValue={getCellValue}
          onCellChange={() => {}}
          config={{
            selection: { cell: 'single', row: 'multi' },
            // Pin `value` to the left so visual order diverges from config order.
            // The checkbox column is non-pinnable and stays prepended
            // to the scrollable group, so the resulting visual order is:
            //   value, __gf_row_select__, id, name
            pinnedColumns: { left: ['value'] },
          }}
        />
      );

      // Pinned non-virtual layout uses three panes (.gf-pane-body).
      // Header select-all sits in .gf-pane-header — scope to body to exclude it.
      const bodyChecks = container.querySelectorAll(
        '.gf-pane-body .gf-selection-checkbox'
      ) as NodeListOf<HTMLInputElement>;
      expect(bodyChecks.length).toBe(3);

      // Select rows 0 and 2 (non-contiguous, to confirm sort-ascending is respected).
      fireEvent.click(bodyChecks[2]);
      fireEvent.click(bodyChecks[0]);

      act(() => {
        fireEvent.keyDown(document, { key: 'c', ctrlKey: true });
      });

      // Expected: rows in ascending order (0 then 2), columns in visual order (value, id, name),
      // checkbox column filtered out.
      expect(writeText).toHaveBeenCalledTimes(1);
      expect(writeText).toHaveBeenCalledWith('10\t1\tA\n30\t3\tC');
    } finally {
      (globalThis as any).navigator = originalNavigator;
    }
  });

  it('mixed state — selectedRows wins over rangeSelection (rows-first precedence)', async () => {
    const originalNavigator = globalThis.navigator;
    const writeText = vi.fn();
    (globalThis as any).navigator = {
      ...originalNavigator,
      clipboard: { ...originalNavigator.clipboard, writeText },
    };

    try {
      const { container } = render(
        <GridForge
          rows={rows}
          columns={columns}
          getCellValue={getCellValue}
          onCellChange={() => {}}
          config={{ selection: { cell: 'multi', row: 'multi' } }}
        />
      );

      // Establish a cell range first (drag from id row 0 to name row 1).
      const cell00 = container.querySelector(
        '[data-row-index="0"][data-column-id="id"] .gf-cell'
      ) as HTMLElement;
      const cell11 = container.querySelector(
        '[data-row-index="1"][data-column-id="name"] .gf-cell'
      ) as HTMLElement;
      fireEvent.mouseDown(cell00, { button: 0 });
      fireEvent.mouseEnter(cell11, { buttons: 1 });
      fireEvent.mouseUp(cell11, { button: 0 });

      // Then check a single row (row 2) — should NOT clear the cell range per existing behavior.
      const checks = container.querySelectorAll(
        '.gf-non-virtual-body .gf-selection-checkbox'
      ) as NodeListOf<HTMLInputElement>;
      fireEvent.click(checks[2]);

      act(() => {
        fireEvent.keyDown(document, { key: 'c', ctrlKey: true });
      });

      // Rows-first: only row 2's full visible-non-system content should land on the clipboard,
      // not the range selection.
      expect(writeText).toHaveBeenCalledTimes(1);
      expect(writeText).toHaveBeenCalledWith('3\tC\t30');
    } finally {
      (globalThis as any).navigator = originalNavigator;
    }
  });
});
