import { describe, it, expect, afterEach } from 'vitest';
import React from 'react';
import { render, act, cleanup } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn, GridRef } from '@gridforge/react-core';

/**
 * Column geometry must follow VISUAL order after a reorder.
 *
 * The absolutely-positioned slot wrappers get their `transform` / `width` from the
 * cumulative-left offsets, and are indexed by visual position. Those offsets used to be
 * built over the NATURAL column array, so after a reorder each visual column was handed
 * the width and offset of whichever column happened to sit at that natural index —
 * leaving empty bands between columns and cells clipped inside slots too small for them.
 *
 * Deliberately unequal column widths: with equal widths a natural/visual mix-up is
 * invisible.
 */

afterEach(() => cleanup());

interface Row {
  id: number;
  a: string;
  b: string;
  c: string;
}

const rows: Row[] = [
  { id: 1, a: 'a1', b: 'b1', c: 'c1' },
  { id: 2, a: 'a2', b: 'b2', c: 'c2' },
];

const columns: GridColumn<Row>[] = [
  { id: 'a', accessorKey: 'a', header: 'A', size: 80 },
  { id: 'b', accessorKey: 'b', header: 'B', size: 240 },
  { id: 'c', accessorKey: 'c', header: 'C', size: 120 },
];

const WIDTH_BY_ID: Record<string, number> = { a: 80, b: 240, c: 120 };

const getCellValue = (rowIndex: number, columnId: string) => {
  const row = rows[rowIndex];
  return row ? (row as Record<string, unknown>)[columnId] : undefined;
};

/** Slot wrappers of the first body row, in DOM (visual) order. */
function readRowGeometry(container: HTMLElement) {
  const row = container.querySelector('.gf-non-virtual-row') as HTMLElement;
  const slots = Array.from(row.querySelectorAll<HTMLElement>('[data-slot-index]'));
  return {
    rowWidth: parseFloat(row.style.width),
    slots: slots.map((slot) => ({
      columnId: slot.querySelector('[data-column-id]')?.getAttribute('data-column-id') ?? null,
      left: parseFloat((slot.style.transform.match(/-?[\d.]+/) ?? ['0'])[0]),
      width: parseFloat(slot.style.width),
      innerWidth: parseFloat((slot.firstElementChild as HTMLElement | null)?.style.width ?? '0'),
    })),
  };
}

/**
 * Columns tile the row left-to-right with no gap or overlap, each slot is exactly as wide
 * as the cell painted inside it, and each carries the width of the column it actually holds.
 */
function expectContiguous(container: HTMLElement, expectedOrder: string[]) {
  const { rowWidth, slots } = readRowGeometry(container);
  expect(slots.map((s) => s.columnId)).toEqual(expectedOrder);
  let expectedLeft = 0;
  for (const slot of slots) {
    expect(slot.left).toBe(expectedLeft);
    expect(slot.width).toBe(WIDTH_BY_ID[slot.columnId as string]);
    expect(slot.innerWidth).toBe(slot.width);
    expectedLeft += slot.width;
  }
  expect(rowWidth).toBe(expectedLeft);
}

describe('column reorder geometry', () => {
  it('keeps columns contiguous and correctly sized after a reorder', () => {
    const gridRef = React.createRef<GridRef>();
    const { container } = render(
      <GridForge
        ref={gridRef}
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{ columnReorder: { enabled: true } }}
        style={{ width: 600, height: 200 }}
      />
    );

    expectContiguous(container, ['a', 'b', 'c']);

    // Move the widest column to the end — the case that used to leave `a` sitting in a
    // 240px slot and `b` clipped inside a 120px one.
    act(() => {
      gridRef.current?.setColumnOrder(['a', 'c', 'b']);
    });
    expectContiguous(container, ['a', 'c', 'b']);

    // And to the front.
    act(() => {
      gridRef.current?.setColumnOrder(['b', 'c', 'a']);
    });
    expectContiguous(container, ['b', 'c', 'a']);
  });

  it('restores the original geometry when the order is reset', () => {
    const gridRef = React.createRef<GridRef>();
    const { container } = render(
      <GridForge
        ref={gridRef}
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{ columnReorder: { enabled: true } }}
        style={{ width: 600, height: 200 }}
      />
    );

    act(() => {
      gridRef.current?.setColumnOrder(['c', 'b', 'a']);
    });
    expectContiguous(container, ['c', 'b', 'a']);

    act(() => {
      gridRef.current?.setColumnOrder(['a', 'b', 'c']);
    });
    expectContiguous(container, ['a', 'b', 'c']);
  });
});
