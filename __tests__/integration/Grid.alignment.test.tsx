import { describe, it, expect, vi, afterEach } from 'vitest';
import React from 'react';
import { render, fireEvent, cleanup, act } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';

afterEach(() => {
  cleanup();
});

/**
 * Coverage for per-column text alignment config.
 * `meta.align` displaces the
 * auto-derived alignment when set; when unset, format-type-driven defaults apply.
 */
describe('Per-column text alignment override', () => {
  type Row = { id: number; amount: number; name: string };

  function getCellValue(rows: Row[]) {
    return (rowIndex: number, columnId: string) => (rows[rowIndex] as any)?.[columnId];
  }

  function readCellAlign(columnId: string): string | null {
    const cell = document.querySelector(
      `.gf-non-virtual-body [data-column-id="${columnId}"] .gf-cell`
    ) as HTMLElement | null;
    return cell?.style.textAlign ?? null;
  }

  it('auto-derived alignment unchanged for number column without meta.align', () => {
    const rows: Row[] = [{ id: 1, amount: 100, name: 'A' }];
    const columns: GridColumn<Row>[] = [
      { id: 'id', accessorKey: 'id', header: 'ID', size: 60 },
      {
        id: 'amount',
        accessorKey: 'amount',
        header: 'Amount',
        size: 100,
        meta: { format: { type: 'number' } },
      },
    ];
    render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue(rows)}
        onCellChange={() => {}}
      />
    );
    expect(readCellAlign('amount')).toBe('right');
  });

  it('auto-derived alignment unchanged for text column without meta.align', () => {
    const rows: Row[] = [{ id: 1, amount: 100, name: 'A' }];
    const columns: GridColumn<Row>[] = [
      { id: 'id', accessorKey: 'id', header: 'ID', size: 60 },
      {
        id: 'name',
        accessorKey: 'name',
        header: 'Name',
        size: 100,
        meta: { format: { type: 'text' } },
      },
    ];
    render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue(rows)}
        onCellChange={() => {}}
      />
    );
    expect(readCellAlign('name')).toBe('left');
  });

  it('meta.align: "center" overrides number column right-aligned default', () => {
    const rows: Row[] = [{ id: 1, amount: 100, name: 'A' }];
    const columns: GridColumn<Row>[] = [
      { id: 'id', accessorKey: 'id', header: 'ID', size: 60 },
      {
        id: 'amount',
        accessorKey: 'amount',
        header: 'Amount',
        size: 100,
        meta: { format: { type: 'number' }, align: 'center' },
      },
    ];
    render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue(rows)}
        onCellChange={() => {}}
      />
    );
    expect(readCellAlign('amount')).toBe('center');
  });

  it('meta.align: "right" overrides text column left-aligned default', () => {
    const rows: Row[] = [{ id: 1, amount: 100, name: 'A' }];
    const columns: GridColumn<Row>[] = [
      { id: 'id', accessorKey: 'id', header: 'ID', size: 60 },
      {
        id: 'name',
        accessorKey: 'name',
        header: 'Name',
        size: 100,
        meta: { format: { type: 'text' }, align: 'right' },
      },
    ];
    render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue(rows)}
        onCellChange={() => {}}
      />
    );
    expect(readCellAlign('name')).toBe('right');
  });

  it('meta.align maps to justifyContent so intrinsic-width children (badges) align correctly', () => {
    // Regression for the playground bug: the cell is `display: flex` (base.css), so
    // text-align alone only positions text within block children. Badge spans (and
    // the boolean checkbox view) are flex items positioned by `justify-content`. The
    // alignment must map to BOTH text-align AND justify-content for content shapes
    // to align consistently.
    const rows: Row[] = [{ id: 1, amount: 100, name: 'A' }];
    const columns: GridColumn<Row>[] = [
      { id: 'id', accessorKey: 'id', header: 'ID', size: 60 },
      {
        id: 'name',
        accessorKey: 'name',
        header: 'Name',
        size: 100,
        meta: {
          formatPreset: 'badge',
          formatOptions: { badges: { A: { label: 'Alpha', variant: 'success' } } },
          align: 'center',
        },
      },
    ];
    render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue(rows)}
        onCellChange={() => {}}
      />
    );
    const cell = document.querySelector(
      '.gf-non-virtual-body [data-column-id="name"] .gf-cell'
    ) as HTMLElement;
    expect(cell.style.textAlign).toBe('center');
    expect(cell.style.justifyContent).toBe('center');
    expect(cell.querySelector('.gf-badge')).toBeInTheDocument();
  });

  it('meta.align: "right" maps to justifyContent: "flex-end"', () => {
    const rows: Row[] = [{ id: 1, amount: 100, name: 'A' }];
    const columns: GridColumn<Row>[] = [
      { id: 'id', accessorKey: 'id', header: 'ID', size: 60 },
      {
        id: 'name',
        accessorKey: 'name',
        header: 'Name',
        size: 100,
        meta: { format: { type: 'text' }, align: 'right' },
      },
    ];
    render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue(rows)}
        onCellChange={() => {}}
      />
    );
    const cell = document.querySelector(
      '.gf-non-virtual-body [data-column-id="name"] .gf-cell'
    ) as HTMLElement;
    expect(cell.style.textAlign).toBe('right');
    expect(cell.style.justifyContent).toBe('flex-end');
  });

  it('meta.align survives edit mode (TextEditor input keeps the alignment)', () => {
    const rows: Row[] = [{ id: 1, amount: 100, name: 'A' }];
    const columns: GridColumn<Row>[] = [
      { id: 'id', accessorKey: 'id', header: 'ID', size: 60 },
      {
        id: 'name',
        accessorKey: 'name',
        header: 'Name',
        size: 100,
        meta: { format: { type: 'text' }, align: 'center' },
      },
    ];
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue(rows)}
        onCellChange={() => {}}
        config={{
          editing: {
            enabled: true,
            mode: 'inline',
            activation: ['double-click'],
          },
        }}
        isCellEditable={() => true}
      />
    );
    const cell = container.querySelector(
      '[data-row-index="0"][data-column-id="name"] .gf-cell'
    ) as HTMLElement;
    act(() => {
      fireEvent.doubleClick(cell);
    });
    const input = container.querySelector(
      '[data-row-index="0"][data-column-id="name"] input'
    ) as HTMLInputElement;
    expect(input).toBeInTheDocument();
    expect(input.style.textAlign).toBe('center');
  });
});
