/**
 * Pinning a column while the body is scrolled: the pane that appears must show the rows the
 * centre pane shows. The side pane bodies follow the centre pane by `translate3d`; a pane that
 * mounts after the centre was scrolled used to keep no transform (empty until the next scroll).
 * jsdom has no layout, so the scroll element reports 900 x 400 and `scrollTop` is set by hand.
 */
import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import React from 'react';
import { render, act, fireEvent, cleanup } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';

const savedResizeObserver = globalThis.ResizeObserver;
beforeAll(() => {
  globalThis.ResizeObserver = class ResizeObserver {
    constructor(private readonly callback: ResizeObserverCallback) {}
    observe(target: Element) {
      queueMicrotask(() => {
        const el = target as HTMLElement;
        const width = el.clientWidth || 900;
        const height = el.clientHeight || 400;
        this.callback(
          [
            {
              target,
              contentRect: new DOMRect(0, 0, width, height),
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
  salary: number;
  updated: number;
}

const rows: Row[] = Array.from({ length: 1000 }, (_, i) => ({
  id: i,
  name: `User ${i}`,
  salary: 40000 + i,
  updated: i,
}));

function columns(left: boolean, right: boolean): GridColumn<Row>[] {
  return [
    { id: 'id', accessorKey: 'id', header: 'ID', size: 80 },
    { id: 'name', accessorKey: 'name', header: 'Name', size: 140 },
    {
      id: 'salary',
      accessorKey: 'salary',
      header: 'Salary',
      size: 100,
      ...(left ? { pinned: 'left' } : {}),
    } as GridColumn<Row>,
    {
      id: 'updated',
      accessorKey: 'updated',
      header: 'Updated',
      size: 100,
      ...(right ? { pinned: 'right' } : {}),
    } as GridColumn<Row>,
  ];
}

async function settle() {
  await act(async () => {
    await Promise.resolve();
  });
  for (let i = 0; i < 2; i++) {
    await act(async () => {
      await new Promise<void>((r) => setTimeout(r, 32));
    });
  }
}

function patchClientSize(): () => void {
  const isScroll = (el: HTMLElement) =>
    el.classList?.contains('gf-pane-center') === true ||
    el.classList?.contains('gf-unified-scroll') === true;
  const ogSH = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollHeight');
  const ogCW = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth');
  const ogCH = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight');
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get(this: HTMLElement) {
      return isScroll(this) ? 900 : (ogCW?.get?.call(this) ?? 0);
    },
  });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
    configurable: true,
    get(this: HTMLElement) {
      return isScroll(this) ? 400 : (ogCH?.get?.call(this) ?? 0);
    },
  });
  Object.defineProperty(Element.prototype, 'scrollHeight', {
    configurable: true,
    get(this: Element) {
      return isScroll(this as HTMLElement) ? 1000 * 32 : (ogSH?.get?.call(this) ?? 0);
    },
  });
  return () => {
    if (ogSH) Object.defineProperty(Element.prototype, 'scrollHeight', ogSH);
    if (ogCW) Object.defineProperty(HTMLElement.prototype, 'clientWidth', ogCW);
    if (ogCH) Object.defineProperty(HTMLElement.prototype, 'clientHeight', ogCH);
  };
}

function grid(left: boolean, right: boolean) {
  return (
    <GridForge
      rows={rows}
      columns={columns(left, right)}
      getCellValue={(r: number, c: string) => rows[r][c as keyof Row]}
      onCellChange={() => {}}
      config={{ virtualization: { enabled: true }, layout: { rowHeight: 32 } }}
      style={{ width: 900, height: 400 }}
    />
  );
}

describe('a pane that appears while the body is scrolled', () => {
  // The grid is on the three-pane path before the change, with the other side already pinned.
  const cases = [
    { side: 'left', before: [false, true], after: [true, true] },
    { side: 'right', before: [true, false], after: [true, true] },
  ] as const;
  for (const { side, before, after } of cases) {
    it(`pinning a column ${side} gives the new pane the centre's vertical offset`, async () => {
      const restore = patchClientSize();
      try {
        const { container, rerender } = render(grid(before[0], before[1]));
        await settle();
        expect(container.querySelector(`.gf-pane-${side}`)).toBeNull();
        const centre = container.querySelector('.gf-pane-center') as HTMLElement;
        await act(async () => {
          centre.scrollTop = 16000;
          fireEvent.scroll(centre);
          await Promise.resolve();
        });
        await settle();

        rerender(grid(after[0], after[1]));
        await settle();

        const pane = container.querySelector(`.gf-pane-${side}`) as HTMLElement;
        expect(pane).not.toBeNull();
        const body = pane.querySelector('.gf-pane-body') as HTMLElement;
        expect(body.style.transform).toBe('translate3d(0px, -16000px, 0px)');
      } finally {
        restore();
      }
    });
  }

  it('guards effect order: the first pin on a scrolled unified grid keeps the scroll position', async () => {
    const restore = patchClientSize();
    try {
      const { container, rerender } = render(grid(false, false));
      await settle();
      const unified = container.querySelector('.gf-unified-scroll') as HTMLElement;
      expect(unified).not.toBeNull();
      await act(async () => {
        fireEvent.wheel(unified, { deltaY: 16000 });
        await new Promise<void>((r) => setTimeout(r, 64));
      });
      await settle();
      expect(unified.scrollTop).toBe(16000);

      rerender(grid(true, false));
      await settle();

      const centre = container.querySelector('.gf-pane-center') as HTMLElement;
      expect(centre.scrollTop).toBe(16000);
      const body = container.querySelector('.gf-pane-left .gf-pane-body') as HTMLElement;
      expect(body.style.transform).toBe('translate3d(0px, -16000px, 0px)');
    } finally {
      restore();
    }
  });
});
