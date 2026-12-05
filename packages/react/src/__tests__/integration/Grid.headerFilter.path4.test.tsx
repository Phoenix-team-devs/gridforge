/**
 * Integration tests — Header filter on Path 4 (non-virtual + pinned columns).
 *
 * Test cases:
 *
 *   "Grid.headerFilter.path4 — single floating row on non-virtual unified-scroll"
 *
 * Path 4 conditions: `config.virtualization.enabled: false` AND at least one
 * pinned column (`config.pinnedColumns.left` or `.right` non-empty). Path 4 uses unified-scroll `TableHeaderRows` layout
 * and appends a single floating-filter row after the header row.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import React from 'react';
import { render, cleanup, act, fireEvent } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';

afterEach(() => {
  cleanup();
});

interface Row {
  id: number;
  name: string;
  amount: number;
  flag: string;
}

function makeRows(count: number): Row[] {
  return Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    name: `n${i}`,
    amount: i * 10,
    flag: `f${i}`,
  }));
}

const columns: GridColumn<Row>[] = [
  { id: 'id', accessorKey: 'id', header: 'ID', size: 80 },
  { id: 'name', accessorKey: 'name', header: 'Name', size: 140, headerFilter: true },
  {
    id: 'amount',
    accessorKey: 'amount',
    header: 'Amount',
    size: 100,
    headerFilter: true,
    meta: { format: { type: 'number' } },
  } as GridColumn<Row>,
  { id: 'flag', accessorKey: 'flag', header: 'Flag', size: 80 },
];

const getCellValue = (rowIndex: number, columnId: string) =>
  (makeRows(20)[rowIndex] as Record<string, unknown>)?.[columnId];

describe('Grid.headerFilter.path4 — non-virtual + pinned (unified scroll)', () => {
  it('renders floating-filter row(s) in the pinned-pane unified-scroll layout', async () => {
    const { container } = render(
      <GridForge
        rows={makeRows(20)}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{
          virtualization: { enabled: false },
          pinnedColumns: { left: ['id'], right: ['flag'] },
          headerFilter: { layout: 'inline' },
        }}
        style={{ width: 800, height: 400 }}
      />
    );
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    // Spec §Combination matrix Path 4 — at least one floating-filter row
    // renders (the unified scroll variant appends one row after the header).
    const inlineRows = container.querySelectorAll('.gf-floating-filter-row');
    expect(inlineRows.length).toBeGreaterThanOrEqual(1);
    // Cells for activated columns are present (name, amount).
    const cells = container.querySelectorAll('.gf-floating-filter-cell');
    expect(cells.length).toBeGreaterThanOrEqual(2);
    const dataIds = Array.from(cells).map((c) => c.getAttribute('data-column-id'));
    expect(dataIds).toEqual(expect.arrayContaining(['name', 'amount']));
  });

  it('popover layout renders trigger buttons across panes (incl. pinned)', async () => {
    const { container } = render(
      <GridForge
        rows={makeRows(20)}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{
          virtualization: { enabled: false },
          pinnedColumns: { left: ['id'], right: ['flag'] },
          headerFilter: { layout: 'popover' },
        }}
        style={{ width: 800, height: 400 }}
      />
    );
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    const triggers = container.querySelectorAll('.gf-header-filter-popover-trigger');
    expect(triggers.length).toBeGreaterThanOrEqual(2);
    act(() => {
      fireEvent.click(triggers[0]);
    });
    const dialog = document.body.querySelector('[role="dialog"]');
    expect(dialog).toBeTruthy();
  });
  /**
   * The pane-header height sync (`usePaneScrollSync`) measures the three
   * pane headers and aligns them. It used to write a fixed `height`, which capped the
   * sticky header at the title-row height it happened to measure. Turning the inline
   * floating-filter row on afterwards then overflowed it out of the header box, where
   * it covered data row 1. The alignment must be a floor (`min-height`), never a cap.
   */
  it('never caps the pinned pane header with a fixed height', async () => {
    const offsetHeightSpy = vi
      .spyOn(HTMLElement.prototype, 'offsetHeight', 'get')
      .mockReturnValue(40);
    try {
      const { container, rerender } = render(
        <GridForge
          rows={makeRows(20)}
          columns={columns.map((c) => ({ ...c, headerFilter: false }))}
          getCellValue={getCellValue}
          onCellChange={() => {}}
          config={{
            virtualization: { enabled: false },
            pinnedColumns: { left: ['id'], right: ['flag'] },
            headerFilter: { layout: 'inline' },
          }}
          style={{ width: 800, height: 400 }}
        />
      );
      await act(async () => {
        await Promise.resolve();
      });
      // Filter row appears after the height sync last ran.
      rerender(
        <GridForge
          rows={makeRows(20)}
          columns={columns}
          getCellValue={getCellValue}
          onCellChange={() => {}}
          config={{
            virtualization: { enabled: false },
            pinnedColumns: { left: ['id'], right: ['flag'] },
            headerFilter: { layout: 'inline' },
          }}
          style={{ width: 800, height: 400 }}
        />
      );
      await act(async () => {
        await Promise.resolve();
      });
      const headers = Array.from(
        container.querySelectorAll<HTMLElement>('.gf-pane-header')
      );
      expect(headers.length).toBe(3);
      for (const header of headers) {
        expect(header.style.height).toBe('');
        expect(header.style.minHeight).toBe('40px');
      }
    } finally {
      offsetHeightSpy.mockRestore();
    }
  });
});
