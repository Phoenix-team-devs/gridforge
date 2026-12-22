/**
 * Integration tests — Header filter on Path 2 (virtual rows, no pinned columns).
 *
 * Test cases:
 *
 *   "Grid.headerFilter.path2 — popover + inline both render on virtual no-pin"
 *
 * Path 2 conditions: `config.virtualization.enabled: true` AND no pinned
 * columns (single unified-scroll layout via `TableHeaderRows`). Layout
 * `'both'` simultaneously renders the popover trigger AND the floating-
 * filter row appended after the header row.
 */
import { describe, it, expect, afterEach, beforeAll, afterAll } from 'vitest';
import React from 'react';
import { render, cleanup, act, fireEvent } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';

const savedResizeObserver = globalThis.ResizeObserver;

beforeAll(() => {
  globalThis.ResizeObserver = class ResizeObserver {
    constructor(private readonly callback: ResizeObserverCallback) {}
    observe(target: Element) {
      queueMicrotask(() => {
        const el = target as HTMLElement;
        let width = el.clientWidth || parseInt(el.style?.width || '0', 10) || 0;
        let height = el.clientHeight || parseInt(el.style?.height || '0', 10) || 0;
        if (width === 0) width = 900;
        if (height === 0) height = 400;
        const contentRect = new DOMRect(0, 0, width, height);
        this.callback(
          [
            {
              target,
              contentRect,
              borderBoxSize: [{ inlineSize: width, blockSize: height }],
              contentBoxSize: [{ inlineSize: width, blockSize: height }],
              devicePixelContentBoxSize: [],
            } as ResizeObserverEntry,
          ],
          this
        );
      });
    }
    unobserve() {}
    disconnect() {}
  } as typeof ResizeObserver;
});

afterAll(() => {
  globalThis.ResizeObserver = savedResizeObserver;
});

afterEach(() => {
  cleanup();
});

interface Row {
  id: number;
  name: string;
  amount: number;
}

function makeRows(count: number): Row[] {
  return Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    name: `n${i}`,
    amount: i * 10,
  }));
}

const columns: GridColumn<Row>[] = [
  { id: 'id', accessorKey: 'id', header: 'ID', size: 80 },
  { id: 'name', accessorKey: 'name', header: 'Name', size: 140, headerFilter: true },
  {
    id: 'amount',
    accessorKey: 'amount',
    header: 'Amount',
    size: 100,
    headerFilter: true,
    meta: { format: { type: 'number' } },
  } as GridColumn<Row>,
];

const getCellValue = (rowIndex: number, columnId: string) =>
  (makeRows(40)[rowIndex] as Record<string, unknown>)?.[columnId];

describe('Grid.headerFilter.path2 — virtual, no pinned (layout: both)', () => {
  it('renders both popover triggers AND a floating-filter row', async () => {
    const { container } = render(
      <GridForge
        rows={makeRows(40)}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{
          virtualization: { enabled: true }, layout: { rowHeight: 32 },
          headerFilter: { layout: 'both' },
        }}
        style={{ width: 800, height: 400 }}
      />
    );
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    // Popover triggers — one per activated column.
    const triggers = container.querySelectorAll('.gf-header-filter-popover-trigger');
    expect(triggers.length).toBeGreaterThanOrEqual(2);
    // Floating-filter row also present.
    const inlineRows = container.querySelectorAll('.gf-floating-filter-row');
    expect(inlineRows.length).toBeGreaterThanOrEqual(1);
    const cells = container.querySelectorAll('.gf-floating-filter-cell');
    expect(cells.length).toBeGreaterThanOrEqual(2);
  });

  it('popover trigger opens dialog; both surfaces write to the same tree', async () => {
    const { container } = render(
      <GridForge
        rows={makeRows(40)}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{
          virtualization: { enabled: true }, layout: { rowHeight: 32 },
          headerFilter: { layout: 'both' },
        }}
        style={{ width: 800, height: 400 }}
      />
    );
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    const trigger = container.querySelector(
      '.gf-header-filter-popover-trigger'
    ) as HTMLButtonElement;
    expect(trigger).toBeTruthy();
    act(() => {
      fireEvent.click(trigger);
    });
    const dialog = document.body.querySelector('[role="dialog"]');
    expect(dialog).toBeTruthy();
    // Both the popover dialog and the inline row exist concurrently.
    const inlineRow = container.querySelector('.gf-floating-filter-row');
    expect(inlineRow).toBeTruthy();
  });
});
