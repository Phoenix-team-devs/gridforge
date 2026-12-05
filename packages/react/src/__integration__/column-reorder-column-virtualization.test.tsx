/**
 * Column virtualization follows the effective pins after a
 * cross-pane header drop.
 *
 * `useColumnPipeline` computes the centre set
 * (`cvScrollableColumns`) from the consumer's pins; that set feeds the
 * activation threshold, `columnCount` and `columnIdToIndex`. After a drop the
 * painted centre and the counted centre must agree, for both pin sources.
 *
 * Every case keeps one right-pinned column, so the grid stays on Path 4
 * (marker: `.gf-pane-center > .gf-pane-body` without `gf-virtualized-body`,
 * QA Phase 1 cycle 2 correction 2) before and after the drag.
 *
 * Viewport and scroll mocks follow
 * `packages/react/src/__tests__/integration/Grid.columnVirtualization.path4.test.tsx`.
 */
import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from 'vitest';
import React from 'react';
import { render, act, cleanup, fireEvent } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';
import { installRectMocksAuto, dispatchPointerDrag } from './test-utils/column-reorder-harness';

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

afterEach(() => cleanup());

interface Row {
  id: number;
  [columnId: string]: number | string;
}

type PinSource = 'column.pinned' | 'config.pinnedColumns';

function makeColumns(n: number, size: number, source: PinSource): GridColumn<Row>[] {
  return Array.from({ length: n }, (_, i) => {
    const id = `c${i}`;
    const pinned =
      source === 'column.pinned'
        ? i === 0
          ? ('left' as const)
          : i === n - 1
            ? ('right' as const)
            : undefined
        : undefined;
    return { id, accessorKey: id, header: `Col ${i}`, size, ...(pinned ? { pinned } : {}) };
  });
}

function makeRows(rowCount: number, columnCount: number): Row[] {
  return Array.from({ length: rowCount }, (_, r) => {
    const row: Row = { id: r };
    for (let c = 0; c < columnCount; c++) row[`c${c}`] = `r${r}c${c}`;
    return row;
  });
}

function renderGrid(n: number, size: number, source: PinSource) {
  const columns = makeColumns(n, size, source);
  const rows = makeRows(5, n);
  const view = render(
    <GridForge
      rows={rows}
      columns={columns}
      getCellValue={(r: number, c: string) => (rows[r] as Record<string, unknown>)[c]}
      onCellChange={() => {}}
      onColumnOrderChanged={vi.fn()}
      config={{
        columnReorder: { enabled: true },
        virtualization: { enabled: false },
        columnVirtualization: { overscan: 2, activationColumnCount: 20 },
        ...(source === 'config.pinnedColumns'
          ? { pinnedColumns: { left: ['c0'], right: [`c${n - 1}`] } }
          : {}),
      }}
      style={{ width: 1200, height: 300 }}
    />
  );
  // Ids only, for the rect-mock harness.
  return { ...view, columns: columns.map((c) => ({ id: c.id })) };
}

function cvAttr(container: HTMLElement): string | null {
  return container.querySelector('.gf-container')!.getAttribute('data-column-virtualization');
}

function expectPath4(container: HTMLElement): void {
  const body = container.querySelector('.gf-pane-center > .gf-pane-body');
  expect(body, 'pinned layout: .gf-pane-center > .gf-pane-body').not.toBeNull();
  expect(body!.classList.contains('gf-virtualized-body')).toBe(false);
}

function centerBodyHas(container: HTMLElement, columnId: string): boolean {
  return (
    container.querySelector(
      `.gf-pane-center [data-row-index="0"][data-column-id="${columnId}"][role="gridcell"]`
    ) != null
  );
}

function leftHeaderIds(container: HTMLElement): string[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>('.gf-pane-left .gf-header-cell[data-column-id]')
  ).map((el) => el.getAttribute('data-column-id') ?? '');
}

/** Patch clientWidth/clientHeight of the centre pane (the column window's viewport). */
function patchCenterClientSize(width: number, height: number): () => void {
  const ogCW = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth');
  const ogCH = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight');
  const isCenter = (el: HTMLElement) => el.classList?.contains('gf-pane-center') === true;
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get(this: HTMLElement) {
      if (isCenter(this)) return width;
      return ogCW?.get?.call(this) ?? 0;
    },
  });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
    configurable: true,
    get(this: HTMLElement) {
      if (isCenter(this)) return height;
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

async function scrollCenterTo(container: HTMLElement, left: number): Promise<void> {
  const centerPane = container.querySelector('.gf-pane-center') as HTMLElement;
  await act(async () => {
    centerPane.scrollLeft = left;
    fireEvent.scroll(centerPane);
    await Promise.resolve();
  });
  await act(async () => {
    await new Promise<void>((r) => setTimeout(r, 32));
  });
  await act(async () => {
    await new Promise<void>((r) => setTimeout(r, 32));
  });
}

describe('column virtualization follows the effective pins', () => {
  // T13 (red on dev for both pin sources).
  // 21 columns: c0 pinned left, c20 pinned right, centre c1..c19 = 19 < 20: inactive.
  // Drag c0 into the centre (clientX 75: after c1 [0,100], before c2 [100,200]): centre 20:
  // active. The drop must change the order: a cross-pane drop that keeps the order (c0
  // dropped before c1) is ignored as a no-op (out of scope here).
  for (const source of ['column.pinned', 'config.pinnedColumns'] as const) {
    it(`column virtualization threshold follows the effective pins (${source}, Path 4)`, () => {
      const { container, columns } = renderGrid(21, 100, source);
      expectPath4(container);
      expect(cvAttr(container)).toBe('inactive');
      installRectMocksAuto(container, { columns, leftPinned: ['c0'], rightPinned: ['c20'] });
      dispatchPointerDrag(container, 'c0', 75, { act });
      expectPath4(container);
      expect(leftHeaderIds(container)).toEqual([]);
      expect(cvAttr(container)).toBe('active');
    });
  }

  // T14 (red on dev). 25 columns, 150px: c0 pinned left, c24 pinned right, centre
  // c1..c23 = 23 >= 20: active. Centre viewport 900px. Drag c0 into the centre
  // (clientX 100: after c1 [0,150], before c2 [150,300]): centre c1, c0, c2..c23 =
  // 24 columns, 3600px.
  // Scroll to the end (3600 - 900 = 2700): the last centre column c23 renders.
  // Scroll back to 0: the dropped column c0 renders (it has a window index).
  for (const source of ['column.pinned', 'config.pinnedColumns'] as const) {
    it(`column virtualization window counts the dropped column (${source}, Path 4)`, async () => {
      const teardown = patchCenterClientSize(900, 300);
      try {
        const { container, columns } = renderGrid(25, 150, source);
        expectPath4(container);
        expect(cvAttr(container)).toBe('active');
        installRectMocksAuto(container, {
          columns,
          leftPinned: ['c0'],
          rightPinned: ['c24'],
          columnWidth: 150,
        });
        dispatchPointerDrag(container, 'c0', 100, { act });
        expectPath4(container);
        expect(leftHeaderIds(container)).toEqual([]);
        expect(cvAttr(container)).toBe('active');

        await scrollCenterTo(container, 2700);
        expect(centerBodyHas(container, 'c23')).toBe(true);

        await scrollCenterTo(container, 0);
        expect(centerBodyHas(container, 'c0')).toBe(true);
      } finally {
        teardown();
      }
    });
  }
});
