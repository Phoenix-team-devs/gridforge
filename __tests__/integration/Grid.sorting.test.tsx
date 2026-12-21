import { describe, it, expect } from 'vitest';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';

interface Row {
  id: number;
  name: string;
  value: number;
}

const rows: Row[] = [
  { id: 1, name: 'Charlie', value: 30 },
  { id: 2, name: 'Alice', value: 10 },
  { id: 3, name: 'Bob', value: 20 },
];

// `column.sortable` defaults to true. The `id` column here uses
// explicit `sortable: false` to preserve the "non-sortable column has no sort
// button role" test below; the `sortable: true` on name/value is redundant
// (matches the default) but kept for readability.
const columns: GridColumn<Row>[] = [
  { id: 'id', accessorKey: 'id', header: 'ID', size: 60, sortable: false },
  { id: 'name', accessorKey: 'name', header: 'Name', size: 120, sortable: true },
  { id: 'value', accessorKey: 'value', header: 'Value', size: 80, sortable: true },
];

const getCellValue = (rowIndex: number, columnId: string) => {
  const row = rows[rowIndex];
  return row ? (row as Record<string, unknown>)[columnId] : undefined;
};

describe('Grid sorting', () => {
  it('renders sortable column headers', () => {
    render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        style={{ width: 400, height: 200 }}
      />
    );
    const nameHeader = screen.getByText('Name');
    // Post Path-A header migration: the
    // Path 2/3 center header is now `<div role="columnheader">` instead of `<th>`. The
    // header cell carries `gf-header-cell-sortable` when `column.getCanSort()` returns
    // true (DivHeaderRows.tsx:219). The pre-migration test asserted on the implicit
    // `role="button"` carried by clickable `<th>` elements (added previously when
    // sortable). The new check verifies the same intent — the header is recognized as
    // a sortable header — via the sortable class on the role="columnheader" div.
    const headerCell = nameHeader.closest('[role="columnheader"]') as HTMLElement | null;
    expect(headerCell).not.toBeNull();
    expect(headerCell?.classList.contains('gf-header-cell-sortable')).toBe(true);
  });

  it('sorts by column when header is clicked', () => {
    render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        style={{ width: 400, height: 200 }}
      />
    );
    const nameHeader = screen.getByText('Name');
    fireEvent.click(nameHeader);
    // Body cells now use
    // `role="gridcell"` consistently instead of the prior mix of `cell` / `gridcell`.
    const cells = screen.getAllByRole('gridcell');
    const nameCells = cells.filter((_, i) => i % 3 === 1);
    const firstNames = nameCells.map((c) => c.textContent?.trim()).slice(0, 3);
    expect(firstNames).toEqual(['Alice', 'Bob', 'Charlie']);
  });

  it('non-sortable column has no sort button role', () => {
    render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        style={{ width: 400, height: 200 }}
      />
    );
    const idHeader = screen.getByText('ID');
    // Post Path-A header migration: the
    // header is a `<div role="columnheader">`; non-sortable columns do NOT carry the
    // `gf-header-cell-sortable` class (only `gf-header-cell`). This preserves the
    // original test's intent — verify the column has no sort-button affordance.
    const headerCell = idHeader.closest('[role="columnheader"]') as HTMLElement | null;
    expect(headerCell).not.toBeNull();
    expect(headerCell?.classList.contains('gf-header-cell-sortable')).toBe(false);
  });

  // -------------------------------------------------------------------------
  // Sort + virtualization regression
  //
  // Pre-fix bug: PooledVirtualRowRenderer's React.memo comparator compared
  // `prev.table.getRowModel().rows === next.table.getRowModel().rows` — but `table`
  // is a stable reference, so both sides read the SAME current state and the
  // comparison was always true. The pool never re-rendered on sort change → rows
  // stayed in insertion order even though the sort indicator updated.
  //
  // Fix: snapshot `table.getRowModel().rows` at parent render time and pass as
  // `rowsSnapshot` prop; comparator now uses `prev.rowsSnapshot === next.rowsSnapshot`
  // (matching the existing NonVirtualRowRenderer pattern).
  // -------------------------------------------------------------------------

  it('sorting reorders rendered rows when virtualization is enabled (Path 2: virt, no pinned)', () => {
    // Build enough rows to force virtualization (default threshold is 50; 100 ensures
    // the pool renderer is used, not the non-virtualized fallback).
    const manyRows: Row[] = Array.from({ length: 100 }, (_, i) => ({
      id: i + 1,
      name: `Name${String(i + 1).padStart(3, '0')}`, // 'Name001' .. 'Name100'
      value: 100 - i, // descending: 100, 99, 98, ...
    }));
    const getCellValue = (rowIndex: number, columnId: string) => {
      const row = manyRows[rowIndex];
      return row ? (row as Record<string, unknown>)[columnId] : undefined;
    };

    const { container } = render(
      <GridForge
        rows={manyRows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{ virtualization: { enabled: true }, layout: { rowHeight: 32 } }}
        style={{ width: 400, height: 200 }}
      />
    );

    // Insertion order: value column starts at 100, 99, 98, ... so first visible row's
    // value cell shows '100'.
    const firstVisibleValueBefore = container.querySelector(
      '[data-row-index="0"][data-column-id="value"]'
    );
    expect(firstVisibleValueBefore?.textContent?.trim()).toBe('100');

    // Click 'Value' header to sort ascending.
    const valueHeader = screen.getByText('Value');
    fireEvent.click(valueHeader);

    // After ascending sort, first visible row's value cell should show '1' (the smallest).
    const firstVisibleValueAfter = container.querySelector(
      '[data-row-index="0"][data-column-id="value"]'
    );
    expect(
      firstVisibleValueAfter?.textContent?.trim(),
      'expected first visible row to show smallest value after ascending sort — pool memo should invalidate on sort change'
    ).toBe('1');
  });

  // -------------------------------------------------------------------------
  // Multi-sort + virtualization regression (extension of the single-sort case above)
  //
  // The pool-memo invalidation bug from the single-sort case must not regress when the
  // sort transition is a multi-column shift+click rather than a single-column
  // click. Same root cause coverage shape: the rowsSnapshot reference must
  // change so the pool re-renders after a multi-sort shift+click.
  // -------------------------------------------------------------------------

  it('multi-sort transition invalidates pool memo under virtualization', () => {
    const manyRows = Array.from({ length: 100 }, (_, i) => ({
      id: i + 1,
      // All rows in either group 'A' or 'B' so multi-sort by name then value matters.
      name: i % 2 === 0 ? 'B' : 'A',
      value: 100 - i, // descending: 100, 99, 98, ...
    }));
    const getCellValueLocal = (rowIndex: number, columnId: string) => {
      const row = manyRows[rowIndex];
      return row ? (row as Record<string, unknown>)[columnId] : undefined;
    };

    const { container } = render(
      <GridForge
        rows={manyRows}
        columns={columns}
        getCellValue={getCellValueLocal}
        onCellChange={() => {}}
        config={{ virtualization: { enabled: true }, layout: { rowHeight: 32 } }}
        style={{ width: 400, height: 200 }}
      />
    );

    // Insertion order: first row's name='B' (i=0), value=100.
    const firstBefore = container.querySelector(
      '[data-row-index="0"][data-column-id="value"]'
    );
    expect(firstBefore?.textContent?.trim()).toBe('100');

    // Multi-sort: name asc, value asc. Result: all 'A' rows first (smaller value first).
    fireEvent.click(screen.getByText('Name'));
    fireEvent.click(screen.getByText('Value'), { shiftKey: true });

    // First visible row should be the smallest-value 'A' row. 'A' rows are at
    // odd indices (i=1,3,...,99) with values 99,97,...,1 → smallest 'A' value is 1.
    const firstAfter = container.querySelector(
      '[data-row-index="0"][data-column-id="value"]'
    );
    expect(
      firstAfter?.textContent?.trim(),
      'expected first visible row to reflect multi-sorted ordering, not insertion order'
    ).toBe('1');
  });
});
