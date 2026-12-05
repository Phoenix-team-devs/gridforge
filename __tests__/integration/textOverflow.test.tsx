import { describe, it, expect } from 'vitest';
import React from 'react';
import { render } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';

interface Row {
  label: string;
}

describe('text overflow (built-in headers / body)', () => {
  const getCellValue = (rowIndex: number, columnId: string, rows: Row[]) =>
    (rows[rowIndex] as Record<string, unknown>)?.[columnId];

  it('defaults to truncate classes and title for string header and read-only cell', () => {
    const rows: Row[] = [{ label: 'Long cell value text content' }];
    const columns: GridColumn<Row>[] = [
      { id: 'label', accessorKey: 'label', header: 'Long Header Label Text', size: 40 },
    ];
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={(i, id) => getCellValue(i, id, rows)}
        onCellChange={() => {}}
      />
    );

    expect(container.querySelector('.gf-header-text--truncate')).toBeInTheDocument();
    expect(container.querySelector('.gf-header-text--wrap')).not.toBeInTheDocument();

    const headerSlot = container.querySelector('.gf-header-text--truncate');
    expect(headerSlot).toHaveAttribute('title', 'Long Header Label Text');

    expect(container.querySelector('.gf-cell-text--truncate')).toBeInTheDocument();
    const bodyCell = container.querySelector('[data-column-id="label"] .gf-cell');
    expect(bodyCell).toHaveAttribute('title', 'Long cell value text content');
  });

  it('config textOverflow wrap uses wrap classes and omits header title slot', () => {
    const rows: Row[] = [{ label: 'X' }];
    const columns: GridColumn<Row>[] = [
      { id: 'label', accessorKey: 'label', header: 'Y', size: 40 },
    ];
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={(i, id) => getCellValue(i, id, rows)}
        onCellChange={() => {}}
        config={{ textOverflow: { cell: 'wrap', header: 'wrap' } }}
      />
    );

    expect(container.querySelector('.gf-header-text--wrap')).toBeInTheDocument();
    expect(container.querySelector('.gf-cell-text--wrap')).toBeInTheDocument();
    const headerSlot = container.querySelector('.gf-header-text--wrap');
    expect(headerSlot).not.toHaveAttribute('title');
  });

  it('column meta.cell overrides grid cell mode', () => {
    const rows: Row[] = [{ label: 'Z' }];
    const columns: GridColumn<Row>[] = [
      {
        id: 'label',
        accessorKey: 'label',
        header: 'H',
        size: 40,
        meta: { textOverflow: { cell: 'truncate' } },
      },
    ];
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={(i, id) => getCellValue(i, id, rows)}
        onCellChange={() => {}}
        config={{ textOverflow: { cell: 'wrap', header: 'wrap' } }}
      />
    );

    expect(container.querySelector('.gf-cell-text--truncate')).toBeInTheDocument();
    expect(container.querySelector('.gf-header-text--wrap')).toBeInTheDocument();
  });

  it('editable cell display branch uses truncate class when editing disabled', () => {
    const rows: Row[] = [{ label: 'Display value long' }];
    const columns: GridColumn<Row>[] = [
      { id: 'label', accessorKey: 'label', header: 'L', size: 40 },
    ];
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={(i, id) => getCellValue(i, id, rows)}
        onCellChange={() => {}}
        config={{
          editing: { enabled: true, activation: ['double-click'] },
        }}
        isCellEditable={() => true}
      />
    );

    expect(container.querySelector('.gf-cell-text--truncate')).toBeInTheDocument();
  });
});
