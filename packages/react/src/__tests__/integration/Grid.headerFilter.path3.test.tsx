/**
 * Integration tests — Header filter on Path 3 (non-virtual, no pinned columns).
 *
 * Test cases:
 *
 *   "Grid.headerFilter.path3 — per-pane floating row on non-virtual + pinned-scaffolding"
 *
 * Path 3 conditions: `config.virtualization.enabled: false` AND no pinned
 * columns. Path 3 uses pinned-pane scaffolding via `DivHeaderRows`, and renders the floating row per-pane inside each
 * pane's `DivHeaderRows`.
 */
import { describe, it, expect, afterEach } from 'vitest';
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
}

function makeRows(count: number): Row[] {
  return Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    name: `n${i}`,
    amount: i * 10,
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
];

const getCellValue = (rowIndex: number, columnId: string) =>
  (makeRows(20)[rowIndex] as Record<string, unknown>)?.[columnId];

describe('Grid.headerFilter.path3 — non-virtual, no pinned', () => {
  it('renders an inline floating-filter row in the non-virtual layout', async () => {
    const { container } = render(
      <GridForge
        rows={makeRows(20)}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{
          virtualization: { enabled: false },
          headerFilter: { layout: 'inline' },
        }}
        style={{ width: 800, height: 400 }}
      />
    );
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    const inlineRows = container.querySelectorAll('.gf-floating-filter-row');
    expect(inlineRows.length).toBeGreaterThanOrEqual(1);
    const cells = container.querySelectorAll('.gf-floating-filter-cell');
    expect(cells.length).toBeGreaterThanOrEqual(2);
    // Cells are keyed by data-column-id.
    const dataIds = Array.from(cells).map((c) => c.getAttribute('data-column-id'));
    expect(dataIds).toEqual(expect.arrayContaining(['name', 'amount']));
  });

  it('popover layout renders trigger buttons in the non-virtual layout', async () => {
    const { container } = render(
      <GridForge
        rows={makeRows(20)}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{
          virtualization: { enabled: false },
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
    // Open one to verify the popover surfaces correctly in Path 3.
    act(() => {
      fireEvent.click(triggers[0]);
    });
    const dialog = document.body.querySelector('[role="dialog"]');
    expect(dialog).toBeTruthy();
  });
});
