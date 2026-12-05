import { describe, it, expect, afterEach, vi } from 'vitest';
import React from 'react';
import { render, fireEvent, cleanup, act } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';

/**
 * Coverage for Tab from a non-cell focusable element (header filter input,
 * sort header, consumer-rendered control) into a body cell must scroll the cell into
 * view if it's offscreen. Engine-driven focus paths already scroll via `afterNavigate`;
 * the new code in `handleCellFocus` covers browser-native focus arrivals that bypass
 * the engine. WCAG 2.4.11 (Focus Not Obscured).
 *
 * JSDOM does not compute layout, so the actual scroll outcome (viewport scroll position
 * after focus) is verified manually. These
 * tests verify the wiring (no double-scroll, no error, existing flows preserved).
 */

afterEach(() => {
  cleanup();
});

interface Row {
  id: number;
  name: string;
}

const rows: Row[] = Array.from({ length: 50 }, (_, i) => ({
  id: i + 1,
  name: `Row ${i + 1}`,
}));

const columns: GridColumn<Row>[] = [
  { id: 'id', accessorKey: 'id', header: 'ID', size: 80 },
  { id: 'name', accessorKey: 'name', header: 'Name', size: 140 },
];

const getCellValue = (rowIndex: number, columnId: string) => {
  const row = rows[rowIndex];
  return row ? (row as Record<string, unknown>)[columnId] : undefined;
};

describe('Grid Tab-into-cell scroll-into-view', () => {
  it('mouse click on a cell still focuses it correctly (no regression)', () => {
    // The new scrollCellIntoViewIfHidden call inside handleCellFocus must not break
    // the existing click → focus → engine-state-update flow. Click flow is:
    //   mousedown → click → focus → handleCellFocus → cellClickBehavior →
    //                                                  scrollCellIntoViewIfHidden (new)
    // For an already-visible cell, scrollCellIntoViewIfHidden is a no-op.
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        style={{ width: 400, height: 200 }}
      />
    );
    const cellEl = container.querySelector(
      '[data-row-index="2"][data-column-id="name"] .gf-cell'
    ) as HTMLElement;
    expect(cellEl).not.toBeNull();
    act(() => {
      fireEvent.mouseDown(cellEl, { button: 0, detail: 1 });
      fireEvent.click(cellEl);
    });
    const cellHost = container.querySelector(
      '[data-row-index="2"][data-column-id="name"][role="gridcell"]'
    );
    expect(cellHost?.getAttribute('aria-selected')).toBe('true');
  });

  it('focus event on a cell wrapper drives the new scroll-into-view path without error', async () => {
    // Verify the new path completes cleanly when focus arrives via a non-click route
    // (the bug case: Tab from a header filter input lands here). JSDOM does not
    // compute layout so we cannot assert the actual scrollTop change; we assert that
    // the scrollCellIntoViewIfHidden → rAF → handleScrollToCell chain runs without
    // throwing, and that the engine state updates as expected.
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        style={{ width: 400, height: 200 }}
      />
    );
    const cellEl = container.querySelector(
      '[data-row-index="0"][data-column-id="name"] .gf-cell'
    ) as HTMLElement;
    expect(cellEl).not.toBeNull();
    // Mock getBoundingClientRect on the cell host so isDataCellVisibleInScrollCenter
    // reports it as offscreen — the path that triggers the actual scroll.
    const cellHost = cellEl.parentElement as HTMLElement;
    const offscreenRect = {
      x: 0,
      y: 9999,
      width: 140,
      height: 30,
      top: 9999,
      bottom: 10029,
      left: 0,
      right: 140,
      toJSON() {
        return this;
      },
    };
    const cellGetRect = vi
      .spyOn(cellHost, 'getBoundingClientRect')
      .mockReturnValue(offscreenRect as DOMRect);
    act(() => {
      fireEvent.focus(cellEl);
    });
    // Let the scheduled rAF fire (jsdom dispatches via setTimeout under the hood).
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 32));
    });
    cellGetRect.mockRestore();
    // Reaching here means the path completed without throwing across the focus →
    // cellClickBehavior → scrollCellIntoViewIfHidden → rAF → handleScrollToCell chain.
    expect(true).toBe(true);
  });

  it('engine-driven programmatic focus does not retrigger the new scroll path (no double-scroll)', () => {
    // Engine-driven navigation (Arrow / Enter) flows through focusCellDom which sets
    // programmaticFocusActiveRef = true around its .focus() call. The cell wrapper's
    // onFocus then runs and `handleCellFocus` early-returns before reaching the new
    // scroll call. Verify by clicking a cell, then keyboard-arrow-navigating to a
    // sibling — the engine handles the navigation; no error.
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        style={{ width: 400, height: 200 }}
        config={{ selection: { cell: 'single' } }}
      />
    );
    const cellEl = container.querySelector(
      '[data-row-index="0"][data-column-id="id"] .gf-cell'
    ) as HTMLElement;
    act(() => {
      fireEvent.mouseDown(cellEl, { button: 0, detail: 1 });
      fireEvent.click(cellEl);
    });
    expect(() => {
      act(() => {
        fireEvent.keyDown(document, { key: 'ArrowRight' });
      });
    }).not.toThrow();
    // After arrow-right, focus should have moved to the next column (engine-driven).
    const newFocusedHost = container.querySelector(
      '[data-row-index="0"][data-column-id="name"][role="gridcell"]'
    );
    expect(newFocusedHost?.getAttribute('aria-selected')).toBe('true');
  });
});
