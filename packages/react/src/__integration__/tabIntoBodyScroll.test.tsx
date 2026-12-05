/**
 * Tab from a header (or any non-cell control in the grid) into the body
 * must reveal the cell that takes focus.
 *
 * `captureTabIntoGrid` calls `preventDefault()` and then focuses the
 * engine's tracked cell with `focus({ preventScroll: true })`. The `preventScroll`
 * is deliberate — the browser's own scroll-on-focus fought virtualization slot
 * reassignment — but nothing replaced it, so the focus ring could land on a cell
 * outside the viewport. The header walk scrolls the grid horizontally and the
 * engine's tracked row may have been scrolled away vertically, so this is the
 * normal case, not an edge one.
 */
import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, fireEvent, cleanup, act } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';

afterEach(cleanup);

interface Row {
  id: number;
  name: string;
  age: number;
}

const rows: Row[] = Array.from({ length: 20 }, (_, i) => ({ id: i, name: `n${i}`, age: i }));
const columns: GridColumn<Row>[] = [
  { id: 'id', accessorKey: 'id', header: 'ID', size: 80 },
  { id: 'name', accessorKey: 'name', header: 'Name', size: 120 },
  { id: 'age', accessorKey: 'age', header: 'Age', size: 80 },
];
const getCellValue = (rowIndex: number, columnId: string) =>
  (rows[rowIndex] as unknown as Record<string, unknown>)?.[columnId];

/** jsdom reports every rect as 0×0 — give the scroller a viewport and put `rowIndex` below it. */
function stubGeometry(container: HTMLElement, rowIndex: number) {
  const scrollEl = container.querySelector('.gf-unified-scroll') as HTMLElement;
  if (!scrollEl) throw new Error('no scroll container');
  Object.defineProperty(scrollEl, 'clientHeight', { value: 200, configurable: true });
  scrollEl.getBoundingClientRect = () =>
    ({ top: 0, bottom: 200, left: 0, right: 400, width: 400, height: 200 }) as DOMRect;
  const rowEl = scrollEl.querySelector(
    `.gf-table-row[data-row-index="${rowIndex}"]`
  ) as HTMLElement | null;
  if (!rowEl) throw new Error(`row ${rowIndex} not rendered`);
  Object.defineProperty(rowEl, 'offsetHeight', { value: 30, configurable: true });
  rowEl.getBoundingClientRect = () =>
    ({ top: 500, bottom: 530, left: 0, right: 400, width: 400, height: 30 }) as DOMRect;
  return scrollEl;
}

async function flushFrames() {
  await act(async () => {
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    );
  });
}

describe('Tab into the body reveals the cell that takes focus', () => {
  it('scrolls the engine-focused cell into view instead of focusing it off-screen', async () => {
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{ navigation: { tabExitsGrid: true } }}
      />
    );
    // Engine focus on a row that the stub puts below the fold.
    const cell = container.querySelector(
      '[data-row-index="15"][data-column-id="age"] .gf-cell'
    ) as HTMLElement;
    act(() => {
      fireEvent.mouseDown(cell);
      fireEvent.mouseUp(cell);
      fireEvent.click(cell);
    });
    expect(container.querySelector('.gf-cell-focused')).toBe(cell);

    const scrollEl = stubGeometry(container, 15);
    scrollEl.scrollTop = 0;

    const header = container.querySelector(
      '.gf-header-cell[data-column-id="age"]'
    ) as HTMLElement;
    header.focus();
    act(() => {
      fireEvent.keyDown(header, { key: 'Tab' });
    });
    // Focus still goes to the engine's cell, synchronously.
    expect(document.activeElement).toBe(cell);
    // …and the grid reveals it: row top 500 + height 30 − viewport 200.
    await flushFrames();
    expect(scrollEl.scrollTop).toBe(330);
  });

  it('leaves the scroll position alone when the cell is already visible', async () => {
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{ navigation: { tabExitsGrid: true } }}
      />
    );
    const cell = container.querySelector(
      '[data-row-index="2"][data-column-id="age"] .gf-cell'
    ) as HTMLElement;
    act(() => {
      fireEvent.mouseDown(cell);
      fireEvent.mouseUp(cell);
      fireEvent.click(cell);
    });
    const scrollEl = container.querySelector('.gf-unified-scroll') as HTMLElement;
    Object.defineProperty(scrollEl, 'clientHeight', { value: 200, configurable: true });
    scrollEl.getBoundingClientRect = () =>
      ({ top: 0, bottom: 200, left: 0, right: 400, width: 400, height: 200 }) as DOMRect;
    // Cell inside the viewport: a real rect that overlaps the scroller.
    cell.getBoundingClientRect = () =>
      ({ top: 60, bottom: 90, left: 0, right: 80, width: 80, height: 30 }) as DOMRect;
    scrollEl.scrollTop = 0;

    const header = container.querySelector(
      '.gf-header-cell[data-column-id="age"]'
    ) as HTMLElement;
    header.focus();
    act(() => {
      fireEvent.keyDown(header, { key: 'Tab' });
    });
    await flushFrames();
    expect(document.activeElement).toBe(cell);
    expect(scrollEl.scrollTop).toBe(0);
  });

});
