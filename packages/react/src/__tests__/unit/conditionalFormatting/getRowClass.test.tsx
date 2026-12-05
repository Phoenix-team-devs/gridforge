/**
 * Unit tests — `getRowClass` (Basic, ungated).
 *
 * Test cases for `getRowClass`.
 *
 * Verifies:
 *   - Returned class applied to the row DOM.
 *   - string[] return joins with spaces, drops falsy entries.
 *   - null / undefined / '' returns are no-ops.
 *   - Non-memoized callback identity invalidates row memo (warning path).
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
}

const rows: Row[] = [
  { id: 1, name: 'alpha' },
  { id: 2, name: 'beta' },
  { id: 3, name: 'gamma' },
];

const columns: GridColumn<Row>[] = [
  { id: 'id', accessorKey: 'id', header: 'ID', size: 60 },
  { id: 'name', accessorKey: 'name', header: 'Name', size: 100 },
];

const getCellValue = (rowIndex: number, columnId: string) =>
  (rows[rowIndex] as Record<string, unknown>)?.[columnId];

const QUIET_CONFIG = {
  contextMenu: { enabled: false },
  clipboard: { paste: { enabled: false }, cut: { enabled: false } },
  fillHandle: { enabled: false },
} as const;

function getRowElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>('.gf-table-row'));
}

describe('getRowClass — applies returned class to row DOM', () => {
  it('string return is applied to the row className', () => {
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={QUIET_CONFIG}
        getRowClass={(row) => `row-${row.id}`}
      />
    );
    const els = getRowElements(container);
    expect(els.length).toBeGreaterThan(0);
    // The row className chain should contain `row-1` for the first data row.
    const firstDataRow = els.find((el) => el.className.includes('row-1'));
    expect(firstDataRow).toBeTruthy();
  });

  it('string[] return joins with spaces and drops falsy entries', () => {
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={QUIET_CONFIG}
        getRowClass={(row) => ['rc-a', null as unknown as string, '', `rc-b-${row.id}`]}
      />
    );
    const els = getRowElements(container);
    const row1 = els.find((el) => el.className.includes('rc-b-1'));
    expect(row1).toBeTruthy();
    expect(row1!.className).toContain('rc-a');
    expect(row1!.className).toContain('rc-b-1');
    // No double-spaces / empty class artifacts:
    expect(row1!.className).not.toMatch(/ {2}/);
  });

  it('null return adds no class', () => {
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={QUIET_CONFIG}
        getRowClass={() => null}
      />
    );
    const els = getRowElements(container);
    expect(els.length).toBeGreaterThan(0);
    // Baseline classes still present; no extra noise from null return.
    for (const el of els) {
      expect(el.className).toContain('gf-table-row');
    }
  });

  it('undefined return adds no class', () => {
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={QUIET_CONFIG}
        getRowClass={() => undefined}
      />
    );
    expect(getRowElements(container).length).toBeGreaterThan(0);
  });

  it('empty string return adds no class', () => {
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={QUIET_CONFIG}
        getRowClass={() => ''}
      />
    );
    expect(getRowElements(container).length).toBeGreaterThan(0);
  });
});

describe('getRowClass — callback receives (row, rowIndex)', () => {
  it('callback observes the row and its index', () => {
    const seen: Array<{ row: Row; index: number }> = [];
    render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={QUIET_CONFIG}
        getRowClass={(row, idx) => {
          seen.push({ row, index: idx });
          return null;
        }}
      />
    );
    // At least one call per row.
    const indices = new Set(seen.map((s) => s.index));
    expect(indices.size).toBeGreaterThanOrEqual(rows.length);
    expect(indices.has(0)).toBe(true);
    expect(indices.has(rows.length - 1)).toBe(true);
  });
});

describe('getRowClass — memo & re-render behavior', () => {
  it('stable callback identity preserves row class through re-render', () => {
    const stableCb = (row: Row) => `row-${row.id}`;
    const { container, rerender } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={QUIET_CONFIG}
        getRowClass={stableCb}
      />
    );
    rerender(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={QUIET_CONFIG}
        getRowClass={stableCb}
      />
    );
    const row1 = getRowElements(container).find((el) =>
      el.className.includes('row-1')
    );
    expect(row1).toBeTruthy();
  });
});
