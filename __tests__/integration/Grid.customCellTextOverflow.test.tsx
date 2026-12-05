import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import React from 'react';
import { render, cleanup } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';

// PO 2026-10-29 (PR #93): custom renderCell content stays inside the grid's rules. It follows the
// column's `textOverflow.cell` like built-in text: truncate keeps it on one line with an ellipsis,
// wrap lets it wrap and the row grows to fit. Before, the grid applied neither, so long custom
// content wrapped inside a fixed-height row and its second line was cut in half.
//
// jsdom has no layout: a wrapping element reports 20px of scrollHeight per started 10 characters.
const LINE = 20;
let original: PropertyDescriptor | undefined;
beforeEach(() => {
  original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollHeight');
  Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
    configurable: true,
    get(this: HTMLElement) {
      if (!this.classList.contains('gf-cell-text--wrap')) return 0;
      return Math.ceil((this.textContent ?? '').length / 10) * LINE;
    },
  });
});
afterEach(() => {
  cleanup();
  if (original) Object.defineProperty(HTMLElement.prototype, 'scrollHeight', original);
});

type Row = { name: string };
const rows: Row[] = [{ name: 'Ann' }, { name: 'A name that wraps onto several lines' }];
const columns: GridColumn<Row>[] = [{ id: 'name', accessorKey: 'name', header: 'Name', size: 100 }];

function renderGrid(cell?: 'truncate' | 'wrap') {
  return render(
    <GridForge
      rows={rows}
      columns={columns}
      getCellValue={(r: number, c: string) => (rows[r] as any)?.[c]}
      onCellChange={() => {}}
      config={cell ? { textOverflow: { cell } } : undefined}
      renderCell={({ value }: any) => <span data-testid="custom">{String(value)}</span>}
    />
  );
}

const content = (container: HTMLElement, r: number) =>
  container.querySelector<HTMLElement>(
    `[data-row-index="${r}"][data-column-id="name"] .gf-cell-custom-content`
  )!;

const rowHeight = (container: HTMLElement, r: number) =>
  Math.max(
    ...[...container.querySelectorAll<HTMLElement>(`.gf-table-row[data-row-index="${r}"]`)].map(
      (el) => parseFloat(el.style.height || '0')
    )
  );

describe('custom renderCell follows textOverflow.cell (PR #93)', () => {
  it('truncate (the default) keeps custom content on one line with an ellipsis', () => {
    const { container } = renderGrid();
    expect(content(container, 1).classList.contains('gf-cell-text--truncate')).toBe(true);
    expect(content(container, 1).classList.contains('gf-cell-text--wrap')).toBe(false);
  });

  it('wrap lets custom content wrap and the row grows to fit', () => {
    const { container } = renderGrid('wrap');
    expect(content(container, 1).classList.contains('gf-cell-text--wrap')).toBe(true);
    expect(rowHeight(container, 0)).toBe(40);
    expect(rowHeight(container, 1)).toBeGreaterThan(40);
  });
});
