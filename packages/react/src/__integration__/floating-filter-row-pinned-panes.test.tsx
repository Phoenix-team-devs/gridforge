/**
 * The floating filter row in the pinned three-pane layout.
 *
 * Each pane decided on its own whether to render a filter row
 * (`columnGroup.some(...)` per pane), so a pane with no filtered column rendered
 * none and the band stopped at that pane's edge. The row must render in every
 * pane whenever any column in the grid has a header filter.
 *
 * Every case runs on Path 4 (non-virtual rows + pinned) and Path 1 (virtual rows +
 * pinned). jsdom has no layout: widths are asserted as literal inline strings,
 * never `scrollWidth`. Precedents: `Grid.columnVirtualization.path4.test.tsx`
 * (`patchClientSize`, `isCenterPane`, scroll + two 32ms ticks) and
 * `Grid.columnVirtualization.activationAttr.test.tsx` (`activationColumnCount: 0`).
 */
import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import React from 'react';
import { render, act, fireEvent, cleanup } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';

const savedResizeObserver = globalThis.ResizeObserver;

beforeAll(() => {
  // Same shim as the Path 4 column-virtualization file: non-zero sizes for useElementSize.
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

let restoreClientSize: (() => void) | undefined;

afterEach(() => {
  cleanup();
  restoreClientSize?.();
  restoreClientSize = undefined;
});

interface Row {
  id: number;
  [columnId: string]: number | string;
}

function patchClientSize(
  match: (el: HTMLElement) => boolean,
  width: number,
  height: number
): () => void {
  const ogCW = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth');
  const ogCH = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight');
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get(this: HTMLElement) {
      if (match(this)) return width;
      return ogCW?.get?.call(this) ?? 0;
    },
  });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
    configurable: true,
    get(this: HTMLElement) {
      if (match(this)) return height;
      return ogCH?.get?.call(this) ?? 0;
    },
  });
  return () => {
    if (ogCW) Object.defineProperty(HTMLElement.prototype, 'clientWidth', ogCW);
    else delete (HTMLElement.prototype as any).clientWidth;
    if (ogCH) Object.defineProperty(HTMLElement.prototype, 'clientHeight', ogCH);
    else delete (HTMLElement.prototype as any).clientHeight;
  };
}

const isCenterPane = (el: HTMLElement) => el.classList?.contains('gf-pane-center') === true;

/** `c0..c{n-1}`, 100px each; `headerFilter: true` only on the ids in `filtered`. */
function makeColumns(n: number, filtered: string[]): GridColumn<Row>[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `c${i}`,
    accessorKey: `c${i}`,
    header: `Col ${i}`,
    size: 100,
    ...(filtered.includes(`c${i}`) ? { headerFilter: true } : {}),
  }));
}

function makeRows(rowCount: number, columnCount: number): Row[] {
  return Array.from({ length: rowCount }, (_, r) => {
    const row: Row = { id: r };
    for (let c = 0; c < columnCount; c++) row[`c${c}`] = `r${r}c${c}`;
    return row;
  });
}

const PATHS = [
  { path: 'Path 4 (non-virtual rows + pinned)', rowCount: 5, virtualRows: false },
  { path: 'Path 1 (virtual rows + pinned)', rowCount: 200, virtualRows: true },
];

function renderGrid(opts: {
  columnCount: number;
  filtered: string[];
  rowCount: number;
  virtualRows: boolean;
  columnVirtualization?: Record<string, unknown>;
}) {
  restoreClientSize = patchClientSize(isCenterPane, 900, 400);
  const columns = makeColumns(opts.columnCount, opts.filtered);
  const rows = makeRows(opts.rowCount, opts.columnCount);
  const last = `c${opts.columnCount - 1}`;
  return render(
    <div style={{ width: 1600, height: 600 }}>
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={(rowIndex: number, columnId: string) =>
          (rows[rowIndex] as Record<string, unknown>)[columnId]
        }
        onCellChange={() => {}}
        config={{
          pinnedColumns: { left: ['c0'], right: [last] },
          headerFilter: { enabled: true, layout: 'inline' },
          layout: { mode: 'fit-content' },
          virtualization: { enabled: opts.virtualRows },
          ...(opts.columnVirtualization ? { columnVirtualization: opts.columnVirtualization } : {}),
        }}
      />
    </div>
  );
}

describe('floating filter row in pinned panes', () => {
  it.each(PATHS)(
    '$path: centre pane renders the filter row when only a pinned column has a header filter',
    ({ rowCount, virtualRows }) => {
      const { container } = renderGrid({
        columnCount: 16,
        filtered: ['c0'],
        rowCount,
        virtualRows,
      });

      const centre = container.querySelector('.gf-pane-center') as HTMLElement;
      expect(centre, 'centre pane').not.toBeNull();
      const row = centre.querySelector('.gf-floating-filter-row') as HTMLElement | null;
      expect(row, 'centre .gf-floating-filter-row').not.toBeNull();
      expect(row!.style.width).toBe('1400px');

      const cells = row!.querySelectorAll('.gf-floating-filter-cell');
      expect(cells).toHaveLength(14);
      cells.forEach((cell) => expect(cell.querySelector('input')).toBeNull());

      const c14 = row!.querySelector('[data-column-id="c14"]') as HTMLElement | null;
      expect(c14, 'centre filter cell c14').not.toBeNull();
      expect(c14!.style.transform).toBe('translateX(1300px)');
      expect(c14!.style.width).toBe('100px');

      expect(
        container.querySelector('.gf-pane-right tr.gf-floating-filter-row'),
        'right pane filter row'
      ).not.toBeNull();
    }
  );

  it.each(PATHS)(
    '$path: centre filter row with column virtualization on reaches the last column when scrolled to the end',
    async ({ rowCount, virtualRows }) => {
      const { container } = renderGrid({
        columnCount: 42,
        filtered: ['c0'],
        rowCount,
        virtualRows,
        columnVirtualization: { enabled: true, overscan: 2, activationColumnCount: 0 },
      });

      const centre = container.querySelector('.gf-pane-center') as HTMLElement;
      expect(centre, 'centre pane').not.toBeNull();
      const before = centre.querySelector('.gf-floating-filter-row') as HTMLElement | null;
      expect(before, 'centre .gf-floating-filter-row before scroll').not.toBeNull();
      expect(before!.style.width).toBe('4000px');

      await act(async () => {
        centre.scrollLeft = 3100; // 4000 content - 900 viewport
        fireEvent.scroll(centre);
      });
      await act(async () => {
        await new Promise<void>((r) => setTimeout(r, 32));
      });
      await act(async () => {
        await new Promise<void>((r) => setTimeout(r, 32));
      });

      const row = centre.querySelector('.gf-floating-filter-row') as HTMLElement | null;
      expect(row, 'centre .gf-floating-filter-row after scroll').not.toBeNull();
      expect(row!.style.width).toBe('4000px');
      const c40 = row!.querySelector('[data-column-id="c40"]') as HTMLElement | null;
      expect(c40, 'centre filter cell c40').not.toBeNull();
      expect(c40!.style.transform).toBe('translateX(3900px)');
      expect(c40!.style.width).toBe('100px');
    }
  );

  it.each(PATHS)(
    '$path: pinned panes render the filter row when only a centre column has a header filter',
    ({ rowCount, virtualRows }) => {
      const { container } = renderGrid({
        columnCount: 16,
        filtered: ['c5'],
        rowCount,
        virtualRows,
      });

      for (const pane of ['.gf-pane-left', '.gf-pane-right']) {
        const row = container.querySelector(`${pane} tr.gf-floating-filter-row`);
        expect(row, `${pane} filter row`).not.toBeNull();
        const cells = row!.querySelectorAll('.gf-floating-filter-cell');
        expect(cells, `${pane} filter cells`).toHaveLength(1);
        expect(cells[0]!.querySelector('input'), `${pane} filter cell is empty`).toBeNull();
      }
    }
  );

  it.each(PATHS)(
    '$path: left and centre panes render the filter row when only a right-pinned column has a header filter',
    ({ rowCount, virtualRows }) => {
      const { container } = renderGrid({
        columnCount: 16,
        filtered: ['c15'],
        rowCount,
        virtualRows,
      });

      expect(
        container.querySelector('.gf-pane-left tr.gf-floating-filter-row'),
        'left pane filter row'
      ).not.toBeNull();

      const row = container.querySelector(
        '.gf-pane-center .gf-floating-filter-row'
      ) as HTMLElement | null;
      expect(row, 'centre .gf-floating-filter-row').not.toBeNull();
      expect(row!.style.width).toBe('1400px');
      const cells = row!.querySelectorAll('.gf-floating-filter-cell');
      expect(cells).toHaveLength(14);
      cells.forEach((cell) => expect(cell.querySelector('input')).toBeNull());
    }
  );

  it.each(PATHS)(
    '$path: no pane renders a filter row when no column has a header filter',
    ({ rowCount, virtualRows }) => {
      const { container } = renderGrid({ columnCount: 16, filtered: [], rowCount, virtualRows });
      expect(container.querySelector('.gf-pane-center'), 'centre pane').not.toBeNull();
      expect(container.querySelectorAll('.gf-floating-filter-row')).toHaveLength(0);
    }
  );
});
