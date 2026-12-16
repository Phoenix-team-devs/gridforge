/**
 * On Path 1 (virtual rows + pinned columns) the centre pane's row
 * box must never be wider than the centre pane's own columns.
 *
 * `PooledVirtualRowRenderer` sizes the row from a high-water mark
 * (`spanHighWaterRef`) that only ever grows, and nothing resets it. Once the
 * grid had rendered a WIDER column set, the row kept that inline width after
 * the set shrank. The row is a child of `.gf-pane-body`, so the overhang
 * inflates the scroll container's `scrollWidth` and the surplus becomes
 * scrollable emptiness past the last cell.
 *
 * Measured in the playground before the fix: body 948px, row 1548px
 * (40 columns configured, then back to 10).
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import React from 'react';
import { render, act } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';

const savedResizeObserver = globalThis.ResizeObserver;

beforeAll(() => {
  globalThis.ResizeObserver = class ResizeObserver {
    constructor(private readonly callback: ResizeObserverCallback) {}
    observe(target: Element) {
      queueMicrotask(() => {
        const el = target as HTMLElement;
        const width = el.clientWidth || parseInt(el.style?.width || '0', 10) || 900;
        const height = el.clientHeight || parseInt(el.style?.height || '0', 10) || 400;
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

interface Row {
  id: number;
  [columnId: string]: number | string;
}

const SIZE = 150;

function makeColumns(n: number): GridColumn<Row>[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `c${i}`,
    accessorKey: `c${i}`,
    header: `Col ${i}`,
    size: SIZE,
    ...(i === 0 ? { pinned: 'left' as const } : {}),
    ...(i === n - 1 ? { pinned: 'right' as const } : {}),
  }));
}

function makeRows(rowCount: number, columnCount: number): Row[] {
  return Array.from({ length: rowCount }, (_, r) => {
    const row: Row = { id: r };
    for (let c = 0; c < columnCount; c++) row[`c${c}`] = `r${r}c${c}`;
    return row;
  });
}

function Harness({ columnCount }: { columnCount: number }) {
  const columns = makeColumns(columnCount);
  const rows = makeRows(60, columnCount);
  return (
    <GridForge
      rows={rows}
      columns={columns}
      getCellValue={(rowIndex, columnId) => (rows[rowIndex] as Record<string, unknown>)[columnId]}
      onCellChange={() => {}}
      config={{
        virtualization: { enabled: true }, layout: { rowHeight: 40 },
        pinning: { enabled: true } as any,
      }}
    />
  );
}

/** Centre-pane row box width and the centre pane's own column total. */
function centreGeometry(container: HTMLElement): { rowWidth: number; bodyWidth: number } {
  const centre = container.querySelector('.gf-pane-center') as HTMLElement | null;
  const body = centre?.querySelector('.gf-pane-body') as HTMLElement | null;
  const row = centre?.querySelector('.gf-virtualized-row') as HTMLElement | null;
  return {
    rowWidth: parseFloat(row?.style.width || '0'),
    bodyWidth: parseFloat(body?.style.width || '0'),
  };
}

describe('Path 1 centre row box never exceeds its own columns', () => {
  it('follows the column set back down after it shrinks', async () => {
    const { container, rerender } = render(<Harness columnCount={30} />);
    await act(async () => {
      await Promise.resolve();
    });
    const wide = centreGeometry(container);
    expect(wide.rowWidth).toBeGreaterThan(0);

    await act(async () => {
      rerender(<Harness columnCount={6} />);
      await Promise.resolve();
    });
    const narrow = centreGeometry(container);

    expect(narrow.bodyWidth).toBeGreaterThan(0);
    // Pre-fix the row kept the 30-column high-water and overhung the body,
    // inflating the pane's scrollWidth into empty scrollable space.
    expect(narrow.rowWidth).toBeLessThanOrEqual(narrow.bodyWidth);
    expect(narrow.rowWidth).toBeLessThan(wide.rowWidth);
  });

  it('never exceeds the body width on a steady column set', async () => {
    const { container } = render(<Harness columnCount={12} />);
    await act(async () => {
      await Promise.resolve();
    });
    const { rowWidth, bodyWidth } = centreGeometry(container);
    expect(bodyWidth).toBeGreaterThan(0);
    expect(rowWidth).toBeGreaterThan(0);
    expect(rowWidth).toBeLessThanOrEqual(bodyWidth);
  });
});
