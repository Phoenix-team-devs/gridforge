import { describe, it, expect, afterEach } from 'vitest';
import React from 'react';
import { render, fireEvent, cleanup, act } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';

/**
 * Coverage for Tab from a non-cell focusable element (header filter input,
 * sort header, browser address bar, consumer-rendered control) into the grid restores
 * focus to the engine's last-tracked cell, not the DOM-order-first cell that the
 * browser walked to. Matches WAI-ARIA "Data Grid" pattern: "the cell that contained
 * focus when the grid was last accessed receives focus."
 *
 * The redirect only fires when the previous focus was NOT a body cell — discriminator
 * is `target.closest('.gf-cell')` in `Grid.tsx` `captureTabIntoGrid` (the focused body cell is
 * the inner `.gf-cell`, which carries `role="gridcell"`; the wrapper has no role). Cell-to-cell mouse clicks and
 * engine-driven navigation are unaffected.
 */

afterEach(() => {
  cleanup();
});

interface Row {
  id: number;
  name: string;
}

const rows: Row[] = Array.from({ length: 20 }, (_, i) => ({
  id: i + 1,
  name: `Row ${i + 1}`,
}));

const columns: GridColumn<Row>[] = [
  { id: 'id', accessorKey: 'id', header: 'ID', size: 80 },
  { id: 'name', accessorKey: 'name', header: 'Name', size: 140, headerFilter: true },
];

const getCellValue = (rowIndex: number, columnId: string) => {
  const row = rows[rowIndex];
  return row ? (row as Record<string, unknown>)[columnId] : undefined;
};

describe('Grid Tab-into-grid focus redirect', () => {
  it('Tab keydown from filter input restores focus to the engine\'s last-tracked cell', () => {
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        style={{ width: 400, height: 200 }}
      />
    );

    // Click cell at row 5, columnId 'name' to set engine's last-focused cell.
    const row5Cell = container.querySelector(
      '[data-row-index="5"][data-column-id="name"] .gf-cell'
    ) as HTMLElement;
    expect(row5Cell).not.toBeNull();
    act(() => {
      fireEvent.mouseDown(row5Cell, { button: 0, detail: 1 });
      fireEvent.click(row5Cell);
    });

    // Press Tab on the header filter input. Capture-phase document keydown handler
    // intercepts BEFORE browser-native focus walk and synchronously focuses the
    // engine's tracked cell (row 5 / name).
    // `.gf-header-filter-input` is retired; the inline floating-row cell's text
    // input is `.gf-floating-filter-cell input`.
    const filterInput = container.querySelector(
      '.gf-floating-filter-cell input'
    ) as HTMLInputElement;
    expect(filterInput).not.toBeNull();
    filterInput.focus();
    // The input's next stop is its own operator button, not the body.
    act(() => {
      fireEvent.keyDown(filterInput, { key: 'Tab' });
    });
    const trigger = container.querySelector(
      '.gf-floating-filter-cell__operator-trigger'
    ) as HTMLButtonElement;
    expect(document.activeElement).toBe(trigger);

    // The operator button is the last header control, so Tab enters the body at the
    // engine's tracked cell (row 5 / name).
    act(() => {
      fireEvent.keyDown(trigger, { key: 'Tab' });
    });
    expect(document.activeElement).toBe(row5Cell);
  });

  it('Tab keydown from filter input lands on row 0 first navigable column on a fresh grid (WAI-ARIA fallback)', () => {
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        style={{ width: 400, height: 200 }}
      />
    );

    // No prior cell click — engine has no tracked focused cell. Pressing Tab on
    // the filter input should land focus on row 0 + first non-checkbox column.
    // `.gf-header-filter-input` is retired; the inline floating-row cell's text
    // input is `.gf-floating-filter-cell input`.
    const filterInput = container.querySelector(
      '.gf-floating-filter-cell input'
    ) as HTMLInputElement;
    expect(filterInput).not.toBeNull();
    // Last header control is the operator button; Tab from it enters the body.
    const trigger = container.querySelector(
      '.gf-floating-filter-cell__operator-trigger'
    ) as HTMLButtonElement;
    trigger.focus();
    act(() => {
      fireEvent.keyDown(trigger, { key: 'Tab' });
    });

    const row0FirstCell = container.querySelector(
      '[data-row-index="0"][data-column-id="id"] .gf-cell'
    ) as HTMLElement;
    expect(row0FirstCell).not.toBeNull();
    expect(document.activeElement).toBe(row0FirstCell);
  });

  it('Mouse click between body cells does not redirect (cell-to-cell flow unchanged)', () => {
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        style={{ width: 400, height: 200 }}
      />
    );

    // Click cell (2, 'name').
    const cellA = container.querySelector(
      '[data-row-index="2"][data-column-id="name"] .gf-cell'
    ) as HTMLElement;
    act(() => {
      fireEvent.mouseDown(cellA, { button: 0, detail: 1 });
      fireEvent.click(cellA);
    });
    // Click cell (5, 'id'). The focus event on cellB will have relatedTarget = cellA, the
    // inner `.gf-cell` that IS the `[role="gridcell"]` — the redirect must NOT fire.
    const cellB = container.querySelector(
      '[data-row-index="5"][data-column-id="id"] .gf-cell'
    ) as HTMLElement;
    const cellAHost = cellA.parentElement as HTMLElement;
    act(() => {
      fireEvent.mouseDown(cellB, { button: 0, detail: 1 });
      fireEvent.click(cellB);
      // Mirror what the browser does: focus event fires after click with
      // relatedTarget pointing at the previously-focused cell wrapper.
      fireEvent.focus(cellB, { relatedTarget: cellAHost });
    });

    // Focus should be on cell B, not redirected back to cell A. These selectors match the inner
    // `.gf-cell` gridcell, which carries `aria-selected`.
    const cellBHost = container.querySelector(
      '[data-row-index="5"][data-column-id="id"][role="gridcell"]'
    );
    expect(cellBHost?.getAttribute('aria-selected')).toBe('true');
    const cellAHostAfter = container.querySelector(
      '[data-row-index="2"][data-column-id="name"][role="gridcell"]'
    );
    expect(cellAHostAfter?.getAttribute('aria-selected')).not.toBe('true');
  });
});
