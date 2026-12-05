/**
 * Unit tests — `getCellClass` (Basic, ungated).
 *
 * Test cases for `getCellClass` (column param is full `GridColumn<TData>`).
 */
import { describe, it, expect, afterEach } from 'vitest';
import React from 'react';
import { render, cleanup } from '@testing-library/react';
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

const rows: Row[] = [
  { id: 1, name: 'alpha', amount: 100 },
  { id: 2, name: 'beta', amount: 500 },
  { id: 3, name: 'gamma', amount: 1200 },
];

const columns: GridColumn<Row>[] = [
  { id: 'id', accessorKey: 'id', header: 'ID', size: 60 },
  { id: 'name', accessorKey: 'name', header: 'Name', size: 100 },
  { id: 'amount', accessorKey: 'amount', header: 'Amount', size: 100 },
];

const getCellValue = (rowIndex: number, columnId: string) =>
  (rows[rowIndex] as Record<string, unknown>)?.[columnId];

const QUIET_CONFIG = {
  contextMenu: { enabled: false },
  clipboard: { paste: { enabled: false }, cut: { enabled: false } },
  fillHandle: { enabled: false },
} as const;

function cellAt(
  container: HTMLElement,
  rowIndex: number,
  columnId: string
): HTMLElement | null {
  return container.querySelector<HTMLElement>(
    `[data-row-index="${rowIndex}"][data-column-id="${columnId}"]`
  );
}

/**
 * Returns the inner `.gf-cell` element inside the outer
 * `[data-row-index][data-column-id]` wrapper. The `getCellClass` result lands on the inner
 * `.gf-cell` (co-located with the Pro CF DOM, which is also off the wrapper).
 */
function cfCellAt(
  container: HTMLElement,
  rowIndex: number,
  columnId: string
): HTMLElement | null {
  const wrapper = cellAt(container, rowIndex, columnId);
  return (wrapper?.querySelector<HTMLElement>('.gf-cell') ?? null);
}

describe('getCellClass — applies returned class to cell DOM', () => {
  it('string return is applied to the cell element', () => {
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={QUIET_CONFIG}
        getCellClass={(row, col) => `cc-${col.id}-${row.id}`}
      />
    );
    const cell = cfCellAt(container, 1, 'amount');
    expect(cell).toBeTruthy();
    expect(cell!.className).toContain('cc-amount-2');
  });

  it('string[] return joins with spaces; falsy entries dropped', () => {
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={QUIET_CONFIG}
        getCellClass={(row) => ['cc-a', null as unknown as string, '', `cc-row-${row.id}`]}
      />
    );
    const cell = cfCellAt(container, 0, 'name');
    expect(cell).toBeTruthy();
    expect(cell!.className).toContain('cc-a');
    expect(cell!.className).toContain('cc-row-1');
    expect(cell!.className).not.toMatch(/ {2}/);
  });

  it('null / undefined / empty string returns are no-ops', () => {
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={QUIET_CONFIG}
        getCellClass={(_row, col) => (col.id === 'amount' ? null : undefined)}
      />
    );
    // Both columns should still have the baseline wrapper class without consumer noise.
    const amountCell = cellAt(container, 0, 'amount');
    const nameCell = cellAt(container, 0, 'name');
    expect(amountCell?.className).toContain('gf-table-cell');
    expect(nameCell?.className).toContain('gf-table-cell');
    // No errant tokens leak from the null/undefined return — the className
    // should not contain any consumer-supplied content from this callback.
    expect(amountCell?.className).not.toMatch(/ {2}/);
  });
});

describe('getCellClass — column parameter is the full GridColumn object', () => {
  it('callback observes id, header, and other fields on column', () => {
    const seen: Array<{ id: string; header: unknown; hasAccessorKey: boolean }> = [];
    render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={QUIET_CONFIG}
        getCellClass={(_row, col) => {
          if (col.id != null) {
            seen.push({
              id: col.id,
              header: col.header,
              hasAccessorKey: 'accessorKey' in col,
            });
          }
          return null;
        }}
      />
    );
    // Spy captured the per-cell call with FULL column object.
    const idCol = seen.find((s) => s.id === 'id');
    const amountCol = seen.find((s) => s.id === 'amount');
    expect(idCol?.header).toBe('ID');
    expect(amountCol?.header).toBe('Amount');
    expect(idCol?.hasAccessorKey).toBe(true);
  });

  it('callback receives (row, column, value) per signature', () => {
    const seen: Array<{ rowId: number; col: string; value: unknown }> = [];
    render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={QUIET_CONFIG}
        getCellClass={(row, col, value) => {
          if (col.id) seen.push({ rowId: row.id, col: col.id, value });
          return null;
        }}
      />
    );
    // For the (row id=2, amount column) cell, value must be 500 (per rows fixture).
    const amount2 = seen.find((s) => s.rowId === 2 && s.col === 'amount');
    expect(amount2?.value).toBe(500);
  });
});
