import { describe, it, expect } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';

/**
 * Legacy header-filter tests — updated to the post-advanced-filtering surface
 * as follows:
 *
 *   "Any existing test referencing `.gf-header-filter-input` CSS class —
 *    Update CSS class assertions to the new classes
 *    (`.gf-floating-filter-cell`, `.gf-header-filter-popover-trigger`, etc.)."
 *
 * The retired `.gf-header-filter-input` + `'Filter…'` placeholder are replaced
 * by the floating-row `.gf-floating-filter-cell input` selector. The default
 * operator for text columns remains `'contains'` (preserves the legacy
 * substring-match behavior).
 */

interface Row {
  id: number;
  name: string;
}

const rows: Row[] = [
  { id: 1, name: 'Alice' },
  { id: 2, name: 'Bob' },
  { id: 3, name: 'Charlie' },
];

const columns: GridColumn<Row>[] = [
  { id: 'id', accessorKey: 'id', header: 'ID', size: 60 },
  { id: 'name', accessorKey: 'name', header: 'Name', size: 120, headerFilter: true },
];

const getCellValue = (rowIndex: number, columnId: string) => {
  const row = rows[rowIndex];
  return row ? (row as Record<string, unknown>)[columnId] : undefined;
};

describe('Grid header filter (legacy coverage, post-advanced-filtering)', () => {
  it('renders header filter input for column with headerFilter: true', () => {
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        style={{ width: 400, height: 200 }}
      />
    );
    const filterInput = container.querySelector(
      '.gf-floating-filter-cell input'
    ) as HTMLInputElement | null;
    expect(filterInput).not.toBeNull();
  });

  it('filters rows when filter value is entered (default operator: contains)', () => {
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        style={{ width: 400, height: 200 }}
      />
    );
    const filterInput = container.querySelector(
      '.gf-floating-filter-cell input'
    ) as HTMLInputElement;
    expect(filterInput).not.toBeNull();
    // Commit-on-blur: type + blur commits.
    fireEvent.change(filterInput, { target: { value: 'b' } });
    act(() => {
      fireEvent.blur(filterInput);
    });
    expect(screen.getByText('Bob')).toBeInTheDocument();
    expect(screen.queryByText('Alice')).not.toBeInTheDocument();
    expect(screen.queryByText('Charlie')).not.toBeInTheDocument();
  });

  it('clearing filter shows all rows', () => {
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        style={{ width: 400, height: 200 }}
      />
    );
    const filterInput = container.querySelector(
      '.gf-floating-filter-cell input'
    ) as HTMLInputElement;
    fireEvent.change(filterInput, { target: { value: 'x' } });
    act(() => {
      fireEvent.blur(filterInput);
    });
    expect(screen.queryByText('Alice')).not.toBeInTheDocument();
    // Clear the value and re-blur — the empty value commits the leaf clear.
    fireEvent.change(filterInput, { target: { value: '' } });
    act(() => {
      fireEvent.blur(filterInput);
    });
    expect(screen.getByText('Alice')).toBeInTheDocument();
  });
});
