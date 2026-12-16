/**
 * The per-slot focus-pair cache went stale after a column
 * reorder or a same-count column swap: clicking the moved/new column left the focus
 * ring on the previously focused cell. Path 2 (virtual rows, unpinned).
 */
import { describe, it, expect, afterEach } from 'vitest';
import React from 'react';
import { render, cleanup, act, fireEvent } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';

afterEach(cleanup);

const rows = Array.from({ length: 200 }, (_, r) => ({ id: r }));
const gcv = (r: number, c: string) => `${c}:${r}`;
const col = (id: string): GridColumn<any> => ({ id, accessorKey: id, header: id, size: 100 });

function click(container: HTMLElement, row: number, colId: string) {
  const cell = container.querySelector(
    `[data-row-index="${row}"][data-column-id="${colId}"] .gf-cell`
  ) as HTMLElement;
  expect(cell).toBeTruthy();
  fireEvent.mouseDown(cell, { button: 0 });
  fireEvent.click(cell);
}

function focusedSet(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll('.gf-cell-focused')).map((el) => {
    const w = el.closest('[data-column-id]') as HTMLElement;
    return `${w.getAttribute('data-row-index')}/${w.getAttribute('data-column-id')}`;
  });
}

const config = {
  virtualization: { enabled: true }, layout: { rowHeight: 40 },
  selection: { cell: 'multi' as const },
  contextMenu: { enabled: false },
  columnReorder: { enabled: true },
};

describe('focus ring after a column change on the pooled renderer', () => {
  it('ref.setColumnOrder then click the moved column: ring is only on the clicked cell', () => {
    const ref = React.createRef<any>();
    const { container } = render(
      <GridForge ref={ref} rows={rows} columns={['a', 'b', 'c', 'd'].map(col)} getCellValue={gcv}
        onCellChange={() => {}} config={config} style={{ width: 800, height: 400 }} />
    );
    click(container, 1, 'b'); // primes the per-slot cache
    act(() => ref.current.setColumnOrder(['a', 'c', 'b', 'd']));
    click(container, 1, 'c');
    expect(focusedSet(container)).toEqual(['1/c']);
  });

  it('same-count swap of a middle column: ring moves to the new column', () => {
    const props = { rows, getCellValue: gcv, onCellChange: () => {}, config, style: { width: 800, height: 400 } };
    const { container, rerender } = render(<GridForge {...props} columns={['a', 'b', 'c', 'd'].map(col)} />);
    click(container, 1, 'a');
    rerender(<GridForge {...props} columns={['a', 'z', 'c', 'd'].map(col)} />);
    click(container, 1, 'z');
    expect(focusedSet(container)).toEqual(['1/z']);
  });
});
