/**
 * Integration tests — Header filter on Path 1 (virtual rows + pinned columns).
 *
 * Test cases:
 *
 *   "Grid.headerFilter.path1 — popover surface renders per-pane in pinned + virtual"
 *
 * Path 1 conditions: `config.virtualization.enabled: true` + at least one
 * pinned column. The three-pane layout (`PinnedPaneLayout`, `isVirtualized=true`
 * branch) renders three header containers. The floating-filter row renders per-pane (one
 * row inside each pane's header container) so the row tracks the pinned-column
 * horizontal scroll lock; the popover trigger renders per-pane in each pane's
 * header cell.
 */
import { describe, it, expect, afterEach, beforeAll, afterAll } from 'vitest';
import React from 'react';
import { render, cleanup, act, fireEvent } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';

const savedResizeObserver = globalThis.ResizeObserver;

beforeAll(() => {
  // ResizeObserver shim — mirrors the path1 column-virt + fill-handle test
  // pattern. Without explicit dimensions, `useElementSize` falls through to
  // a fixed 900x400 so the virtual-row coordinator measures non-zero metrics.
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
  status: string;
  amount: number;
  flag: string;
}

function makeRows(count: number): Row[] {
  return Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    name: `n${i}`,
    status: `s${i}`,
    amount: i * 10,
    flag: `f${i}`,
  }));
}

const columns: GridColumn<Row>[] = [
  { id: 'id', accessorKey: 'id', header: 'ID', size: 80 },
  { id: 'name', accessorKey: 'name', header: 'Name', size: 140, headerFilter: true },
  { id: 'status', accessorKey: 'status', header: 'Status', size: 100, headerFilter: true },
  {
    id: 'amount',
    accessorKey: 'amount',
    header: 'Amount',
    size: 100,
    headerFilter: true,
    meta: { format: { type: 'number' } },
  } as GridColumn<Row>,
  { id: 'flag', accessorKey: 'flag', header: 'Flag', size: 80 },
];

const getCellValue = (rowIndex: number, columnId: string) =>
  (makeRows(40)[rowIndex] as Record<string, unknown>)?.[columnId];

describe('Grid.headerFilter.path1 — virtual + pinned (popover layout)', () => {
  it('renders popover triggers in each pane (left / center / right)', async () => {
    const { container } = render(
      <GridForge
        rows={makeRows(40)}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{
          virtualization: { enabled: true }, layout: { rowHeight: 32 },
          pinnedColumns: { left: ['id'], right: ['flag'] },
          headerFilter: { layout: 'popover' },
        }}
        style={{ width: 800, height: 400 }}
      />
    );
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    // Each activated column should expose a popover-trigger funnel button.
    // 'name', 'status', 'amount' are activated; 'id' / 'flag' are not.
    const triggers = container.querySelectorAll('.gf-header-filter-popover-trigger');
    expect(triggers.length).toBeGreaterThanOrEqual(3);
    // Trigger buttons carry the spec-required a11y attributes.
    triggers.forEach((btn) => {
      expect(btn.getAttribute('aria-haspopup')).toBe('dialog');
      expect(btn.getAttribute('aria-expanded')).toBe('false');
    });
  });

  it('opens popover on trigger click and aria-expanded flips true', async () => {
    const { container } = render(
      <GridForge
        rows={makeRows(40)}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{
          virtualization: { enabled: true }, layout: { rowHeight: 32 },
          pinnedColumns: { left: ['id'], right: ['flag'] },
          headerFilter: { layout: 'popover' },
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
    // Popover content rendered (portal lands in document.body).
    const popover = document.body.querySelector('.gf-header-filter-popover');
    expect(popover).toBeTruthy();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    // Popover wrapper has role="dialog" + aria-label.
    const dialog = document.body.querySelector('[role="dialog"]');
    expect(dialog).toBeTruthy();
    expect(dialog?.getAttribute('aria-label')).toMatch(/Filter/);
  });
});

describe('Grid.headerFilter.path1 — virtual + pinned (inline layout)', () => {
  it('renders floating-filter rows (per-pane invocation)', async () => {
    const { container } = render(
      <GridForge
        rows={makeRows(40)}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{
          virtualization: { enabled: true }, layout: { rowHeight: 32 },
          pinnedColumns: { left: ['id'], right: ['flag'] },
          headerFilter: { layout: 'inline' },
        }}
        style={{ width: 800, height: 400 }}
      />
    );
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    // Inline layout: at least one floating-filter row renders. In a pinned-
    // pane path each pane that hosts an activated column carries its own row
    // (per spec §Inline floating-filter row); we assert the row's presence.
    const inlineRows = container.querySelectorAll('.gf-floating-filter-row');
    expect(inlineRows.length).toBeGreaterThanOrEqual(1);
    // The row contains cells for activated columns.
    const cells = container.querySelectorAll('.gf-floating-filter-cell');
    expect(cells.length).toBeGreaterThanOrEqual(3);
  });
});
