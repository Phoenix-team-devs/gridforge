/**
 * The pool is sized by `virtualization.overscan`. Changing overscan without a scroll
 * must not leave visible rows outside the (smaller) pool: the window is re-derived from the live
 * scroll position when the pool size changes. Paths 2 and 1 (pinned column).
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import React from 'react';
import { render, act, fireEvent, waitFor } from '@testing-library/react';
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
  name: string;
  email: string;
}

function patchClientSize(width: number, height: number): () => void {
  const match = (el: HTMLElement) =>
    (el.classList?.contains('gf-unified-scroll') || el.classList?.contains('gf-pane-center')) ===
    true;
  const ogCW = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth');
  const ogCH = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight');
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get(this: HTMLElement) {
      return match(this) ? width : (ogCW?.get?.call(this) ?? 0);
    },
  });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
    configurable: true,
    get(this: HTMLElement) {
      return match(this) ? height : (ogCH?.get?.call(this) ?? 0);
    },
  });
  return () => {
    if (ogCW) Object.defineProperty(HTMLElement.prototype, 'clientWidth', ogCW);
    else delete (HTMLElement.prototype as any).clientWidth;
    if (ogCH) Object.defineProperty(HTMLElement.prototype, 'clientHeight', ogCH);
    else delete (HTMLElement.prototype as any).clientHeight;
  };
}

async function scrollTo(el: HTMLElement, top: number) {
  await act(async () => {
    el.scrollTop = top;
    fireEvent.scroll(el);
    await Promise.resolve();
  });
  for (let i = 0; i < 2; i++) {
    await act(async () => {
      await new Promise<void>((r) => setTimeout(r, 32));
    });
  }
}

function renderAt(overscan: number, pinned: boolean) {
  const columns: GridColumn<Row>[] = [
    {
      id: 'id',
      accessorKey: 'id',
      header: 'ID',
      size: 80,
      ...(pinned ? { pinned: 'left' } : {}),
    } as GridColumn<Row>,
    { id: 'name', accessorKey: 'name', header: 'Name', size: 140 },
    { id: 'email', accessorKey: 'email', header: 'Email', size: 200 },
  ];
  const rows: Row[] = Array.from({ length: 1000 }, (_, i) => ({
    id: i,
    name: `User ${i}`,
    email: `user${i}@example.com`,
  }));
  const ui = (ov: number) => (
    <GridForge
      rows={rows}
      columns={columns}
      getCellValue={(r: number, c: string) => rows[r][c as keyof Row]}
      onCellChange={vi.fn()}
      config={{ virtualization: { enabled: true, overscan: ov }, layout: { rowHeight: 32 } }}
      style={{ width: 900, height: 400 }}
    />
  );
  const utils = render(ui(overscan));
  return { ...utils, rerenderWith: (ov: number) => utils.rerender(ui(ov)) };
}

function renderedRows(container: HTMLElement): Set<number> {
  const out = new Set<number>();
  container.querySelectorAll('[data-row-index]:not([data-column-id])').forEach((el) => {
    if ((el as HTMLElement).style.visibility === 'hidden') return;
    out.add(Number(el.getAttribute('data-row-index')));
  });
  return out;
}

describe('changing virtualization.overscan without scrolling', () => {
  for (const pinned of [false, true]) {
    it(`keeps every visible row rendered when overscan drops from 20 to 0 (${pinned ? 'Path 1, pinned' : 'Path 2'})`, async () => {
      const teardown = patchClientSize(900, 400);
      try {
        const { container, rerenderWith } = renderAt(20, pinned);
        const scrollEl = (container.querySelector('.gf-pane-center') ??
          container.querySelector('.gf-unified-scroll')) as HTMLElement;
        await scrollTo(scrollEl, 500 * 32);
        await act(async () => {
          rerenderWith(0);
          await Promise.resolve();
        });
        await waitFor(
          () => {
            const rendered = renderedRows(container);
            const missing: number[] = [];
            for (let r = 500; r < 510; r++) if (!rendered.has(r)) missing.push(r);
            expect(missing).toEqual([]);
          },
          { timeout: 2000 }
        );
      } finally {
        teardown();
      }
    });
  }
  // Combination with the edit-scrollback behavior: after a window move driven by a pool-size change,
  // focus chrome and the focus rebind wait for the commit of the new window, so the focused cell
  // stays on its own row.
  for (const pinned of [false, true]) {
    it(`keeps the focused cell on its row when overscan changes at depth (${pinned ? 'Path 1, pinned' : 'Path 2'})`, async () => {
      const teardown = patchClientSize(900, 400);
      try {
        const { container, rerenderWith } = renderAt(20, pinned);
        const scrollEl = (container.querySelector('.gf-pane-center') ??
          container.querySelector('.gf-unified-scroll')) as HTMLElement;
        await scrollTo(scrollEl, 500 * 32);
        const target = container.querySelector(
          '[data-row-index="503"][data-column-id="name"] .gf-cell'
        ) as HTMLElement;
        await act(async () => {
          fireEvent.mouseDown(target, { button: 0, buttons: 1 });
          fireEvent.mouseUp(target);
          fireEvent.click(target);
          await Promise.resolve();
        });
        for (const ov of [0, 20, 5]) {
          await act(async () => {
            rerenderWith(ov);
            await Promise.resolve();
          });
          // Wait on the condition, not a fixed time: under full-suite load two 32 ms ticks
          // were not always enough for the commits to land.
          await waitFor(
            () => {
              const focused = [...container.querySelectorAll('.gf-cell-focused')].map((el) =>
                el.closest('[data-row-index]')?.getAttribute('data-row-index')
              );
              expect(focused, `overscan ${ov}`).toEqual(['503']);
            },
            { timeout: 2000 }
          );
        }
      } finally {
        teardown();
      }
    });
  }
});
