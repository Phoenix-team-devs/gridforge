import { describe, it, expect, afterEach, beforeAll, afterAll } from 'vitest';
import React from 'react';
import { render, cleanup } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';

/**
 * The floating header-filter row must follow the SAME post-fill
 * geometry the header and body rows use.
 *
 * Under a fill layout mode with horizontal slack, the last column is widened.
 * The header title cell and the body cells picked that up (they size from
 * `unifiedLayout.widths`), but the floating-filter cells sized from the slot
 * geometry, which was built from pre-fill `column.size` — so the filter row
 * stopped at the pre-fill total and left a bare strip above the stretched
 * column. Measured live on `dev` (2026-08-18): header/body cell 759px,
 * filter cell 110px, a 649px gap.
 *
 * The header cell is deliberately NOT the reference on its own: it renders a
 * post-fill width INSIDE a pre-fill slot, so it overflows its wrapper and
 * looks correct while the geometry underneath is wrong. This test therefore
 * asserts the filter cell against the header cell AND against the slot that
 * contains it — the slot is where the defect actually lives.
 */

/**
 * jsdom reports every element as 0-wide, so `useElementSize` sees no container and
 * the fill pipeline has no slack to distribute. Stub `clientWidth` for the grid's
 * measured containers only — the value below is the viewport the assertions assume.
 */
const CONTAINER_WIDTH = 900;
let clientWidthSpy: PropertyDescriptor | undefined;

beforeAll(() => {
  clientWidthSpy = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth');
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get(this: HTMLElement) {
      // Only the scroll/measure containers drive the fill computation; everything
      // else can stay 0 exactly as jsdom reports it.
      return this.className?.toString().includes('gf-') ? CONTAINER_WIDTH : 0;
    },
  });
});

afterAll(() => {
  if (clientWidthSpy) {
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', clientWidthSpy);
  }
});

afterEach(() => cleanup());

interface Row {
  id: number;
  name: string;
  note: string;
}

const rows: Row[] = [
  { id: 1, name: 'n1', note: 'x1' },
  { id: 2, name: 'n2', note: 'x2' },
];

const columns: GridColumn<Row>[] = [
  { id: 'id', accessorKey: 'id', header: 'ID', size: 80 },
  { id: 'name', accessorKey: 'name', header: 'Name', size: 120, headerFilter: true },
  { id: 'note', accessorKey: 'note', header: 'Note', size: 100, headerFilter: true },
];

const getCellValue = (rowIndex: number, columnId: string) => {
  const row = rows[rowIndex];
  return row ? (row as Record<string, unknown>)[columnId] : undefined;
};

function renderGrid() {
  return render(
    <div style={{ width: CONTAINER_WIDTH }}>
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{
          layout: { mode: 'fill-last-column' },
          headerFilter: { enabled: true, layout: 'inline' },
        }}
      />
    </div>
  );
}

/** Inline width of the absolutely-positioned slot wrapper holding `columnId`. */
function slotWidth(container: HTMLElement, rowSelector: string, columnId: string): number | null {
  const row = container.querySelector(rowSelector);
  if (!row) return null;
  const cell = row.querySelector(`[data-column-id="${columnId}"]`) as HTMLElement | null;
  if (!cell) return null;
  const slot = cell.closest('[data-slot-index]') as HTMLElement | null;
  const target = slot ?? cell;
  return parseFloat(target.style.width);
}

describe('floating filter row — fill geometry', () => {
  it('sizes the last filter cell like the last header cell under fill-last-column', () => {
    const { container } = renderGrid();

    const headerCell = container.querySelector(
      '.gf-header-cell[data-column-id="note"]'
    ) as HTMLElement | null;
    const filterCell = container.querySelector(
      '.gf-floating-filter-cell[data-column-id="note"]'
    ) as HTMLElement | null;

    expect(headerCell, 'header cell for the last column').not.toBeNull();
    expect(filterCell, 'floating-filter cell for the last column').not.toBeNull();

    const headerWidth = parseFloat(headerCell!.style.width);
    const filterWidth = parseFloat(filterCell!.style.width);

    // The last column is the fill target, so it must exceed its 100px base.
    expect(headerWidth).toBeGreaterThan(100);
    expect(filterWidth).toBe(headerWidth);
  });

  it('gives the filter row the same total width as the header row', () => {
    const { container } = renderGrid();

    const headerRow = container.querySelector(
      '.gf-unified-header-row > div:not(.gf-floating-filter-row)'
    ) as HTMLElement | null;
    const filterRow = container.querySelector('.gf-floating-filter-row') as HTMLElement | null;

    expect(filterRow, 'floating-filter row').not.toBeNull();
    expect(headerRow, 'header title row').not.toBeNull();
    expect(headerRow!.style.width, 'header title row inline width').not.toBe('');
    expect(filterRow!.style.width, 'filter row inline width').not.toBe('');
    expect(parseFloat(filterRow!.style.width)).toBe(parseFloat(headerRow!.style.width));
  });

  it('keeps the filter cell inside a slot that is as wide as the cell it paints', () => {
    // The pre-fill-slot defect is invisible on the header row (its cell overflows
    // the undersized slot); on the filter row the cell adopts the slot width, so
    // slot and cell agreeing is the load-bearing assertion.
    const { container } = renderGrid();
    const filterSlot = slotWidth(container, '.gf-floating-filter-row', 'note');
    const headerCell = container.querySelector(
      '.gf-header-cell[data-column-id="note"]'
    ) as HTMLElement;
    expect(filterSlot).not.toBeNull();
    expect(filterSlot).toBe(parseFloat(headerCell.style.width));
  });
});
