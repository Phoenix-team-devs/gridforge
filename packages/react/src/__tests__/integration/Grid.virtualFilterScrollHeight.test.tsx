/**
 * With a filter on, the virtualized grid must size its scroll range from the
 * FILTERED (display) row count, not the raw total. Covers the virtual spacers
 * (`.gf-virtualized-body`, one on Path 2, three on Path 1), the synthetic vertical scrollbar
 * (`.gf-pane-vscrollbar > div` = header + rows), the pool window after a filter while scrolled
 * to the end, and the `scrollToRow` bound. Paths 3/4 are guarded as unchanged.
 *
 * jsdom has no layout: the scroll element reports 900 x 400 and the measured header element
 * (`.gf-unified-header`, or the centre `.gf-pane-header` on Path 1) reports clientHeight 81, so
 * the bar inner height is the literal `81 + rows x 32`. jsdom does not clamp `scrollTop`.
 */
import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from 'vitest';
import React from 'react';
import { render, act, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { FilterExpression, FilterLeaf, GridColumn, GridRef } from '@gridforge/react-core';

const HEADER_H = 81;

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
afterEach(() => {
  cleanup();
});

interface Row {
  id: number;
  name: string;
  email: string;
}

/**
 * Scroll elements report 900 x 400. The header that `useElementSize` measures reports
 * clientHeight 81: `.gf-unified-header` (Paths 2/3) and only the CENTRE `.gf-pane-header`
 * (Paths 1/4; the side pane headers are not measured).
 */
function patchClientSize(width: number, height: number): () => void {
  const isScroll = (el: HTMLElement) =>
    (el.classList?.contains('gf-unified-scroll') || el.classList?.contains('gf-pane-center')) ===
    true;
  const isHeader = (el: HTMLElement) =>
    el.classList?.contains('gf-unified-header') === true ||
    (el.classList?.contains('gf-pane-header') === true && el.closest('.gf-pane-center') != null);
  const ogCW = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth');
  const ogCH = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight');
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get(this: HTMLElement) {
      return isScroll(this) ? width : (ogCW?.get?.call(this) ?? 0);
    },
  });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
    configurable: true,
    get(this: HTMLElement) {
      if (isScroll(this)) return height;
      if (isHeader(this)) return HEADER_H;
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

async function scrollTo(el: HTMLElement, top: number) {
  await act(async () => {
    el.scrollTop = top;
    fireEvent.scroll(el);
    await Promise.resolve();
  });
  await settle();
}

interface RenderOpts {
  pinned: boolean;
  count?: number;
  virtualization?: Record<string, unknown>;
  /** `config.layout.rowHeight`; default 32. */
  rowHeight?: number;
  quickFilter?: boolean;
}

async function renderGrid({
  pinned,
  count = 1000,
  virtualization = { enabled: true },
  rowHeight = 32,
  quickFilter = false,
}: RenderOpts) {
  const columns: GridColumn<Row>[] = [
    {
      id: 'id',
      accessorKey: 'id',
      header: 'ID',
      size: 80,
      ...(pinned ? { pinned: 'left' } : {}),
    } as GridColumn<Row>,
    { id: 'name', accessorKey: 'name', header: 'Name', size: 140, headerFilter: true },
    {
      id: 'email',
      accessorKey: 'email',
      header: 'Email',
      size: 200,
      ...(pinned ? { pinned: 'right' } : {}),
    } as GridColumn<Row>,
  ];
  const rows: Row[] = Array.from({ length: count }, (_, i) => ({
    id: i,
    name: `User ${i}`,
    email: `user${i}@example.com`,
  }));
  const ref = React.createRef<GridRef | null>();
  const utils = render(
    <GridForge
      ref={ref}
      rows={rows}
      columns={columns}
      getCellValue={(r: number, c: string) => rows[r][c as keyof Row]}
      onCellChange={vi.fn()}
      config={{
        virtualization,
        layout: { rowHeight },
        headerFilter: { layout: 'inline' },
        ...(quickFilter ? { quickFilter: { enabled: true } } : {}),
      }}
      style={{ width: 900, height: 400 }}
    />
  );
  await settle();
  const scrollEl = (utils.container.querySelector('.gf-pane-center') ??
    utils.container.querySelector('.gf-unified-scroll')) as HTMLElement;
  return { ...utils, ref, scrollEl };
}

type FilterApi = {
  setFilterModel: (t: FilterExpression) => void;
  setQuickFilterText: (t: string) => void;
  scrollToRow: (i: number) => void;
};
const api = (ref: React.RefObject<GridRef | null>) => ref.current as unknown as FilterApi;

async function filterName(ref: React.RefObject<GridRef | null>, value: string) {
  act(() => {
    api(ref).setFilterModel({
      type: 'and',
      children: [{ type: 'filter', columnId: 'name', operator: 'contains', value } as FilterLeaf],
    });
  });
  await settle();
}

async function clearFilter(ref: React.RefObject<GridRef | null>) {
  act(() => {
    api(ref).setFilterModel({ type: 'and', children: [] });
  });
  await settle();
}

function spacerHeights(container: HTMLElement): string[] {
  return [...container.querySelectorAll<HTMLElement>('.gf-virtualized-body')].map(
    (el) => el.style.height
  );
}

function barInnerHeight(container: HTMLElement): string {
  const inner = container.querySelector<HTMLElement>('.gf-pane-vscrollbar > div');
  return inner?.style.height ?? '<missing>';
}

function renderedRows(root: Element): Set<number> {
  const out = new Set<number>();
  root.querySelectorAll('[data-row-index]:not([data-column-id])').forEach((el) => {
    if ((el as HTMLElement).style.visibility === 'hidden') return;
    out.add(Number(el.getAttribute('data-row-index')));
  });
  return out;
}

const sorted = (s: Set<number>) => [...s].sort((a, b) => a - b);
const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

const PATHS = [
  { pinned: false, label: 'Path 2' },
  { pinned: true, label: 'Path 1, pinned' },
];

describe('virtual scroll height follows the filtered row count', () => {
  it('spacer and synthetic scrollbar follow a header filter (Path 2)', async () => {
    const teardown = patchClientSize(900, 400);
    try {
      const { container, ref } = await renderGrid({ pinned: false });
      expect(spacerHeights(container)).toEqual(['32000px']);
      expect(barInnerHeight(container)).toBe('32081px');
      await filterName(ref, 'User 99');
      expect(spacerHeights(container)).toEqual(['352px']);
      expect(barInnerHeight(container)).toBe('433px');
    } finally {
      teardown();
    }
  });

  it('all three pane spacers and the synthetic scrollbar follow a header filter (Path 1)', async () => {
    const teardown = patchClientSize(900, 400);
    try {
      const { container, ref } = await renderGrid({ pinned: true });
      expect(spacerHeights(container)).toEqual(['32000px', '32000px', '32000px']);
      expect(barInnerHeight(container)).toBe('32081px');
      await filterName(ref, 'User 99');
      expect(spacerHeights(container)).toEqual(['352px', '352px', '352px']);
      expect(barInnerHeight(container)).toBe('433px');
    } finally {
      teardown();
    }
  });

  for (const { pinned, label } of PATHS) {
    it(`quick filter sizes the spacer (${label})`, async () => {
      const teardown = patchClientSize(900, 400);
      try {
        const { container, ref } = await renderGrid({ pinned, quickFilter: true });
        act(() => {
          api(ref).setQuickFilterText('user 99');
        });
        await settle();
        expect(spacerHeights(container)).toEqual(pinned ? ['352px', '352px', '352px'] : ['352px']);
        expect(barInnerHeight(container)).toBe('433px');
      } finally {
        teardown();
      }
    });
  }

  it('header filter typed in the filter cell sizes the spacer (Path 2)', async () => {
    const teardown = patchClientSize(900, 400);
    try {
      const { container } = await renderGrid({ pinned: false });
      const input = container.querySelector<HTMLInputElement>(
        '.gf-floating-filter-cell[data-column-id="name"] input'
      );
      expect(input, 'Name inline filter input').not.toBeNull();
      fireEvent.change(input!, { target: { value: 'User 99' } });
      // Live commit mode: commits after 250 ms of no keystroke.
      await waitFor(() => expect(spacerHeights(container)).toEqual(['352px']), {
        timeout: 2000,
      });
    } finally {
      teardown();
    }
  });

  for (const { pinned, label } of PATHS) {
    it(`filtered height, then clearing restores the unfiltered height (${label})`, async () => {
      const teardown = patchClientSize(900, 400);
      try {
        const { container, ref } = await renderGrid({ pinned });
        const n = pinned ? 3 : 1;
        await filterName(ref, 'User 99');
        expect(spacerHeights(container)).toEqual(Array(n).fill('352px'));
        expect(barInnerHeight(container)).toBe('433px');
        await clearFilter(ref);
        expect(spacerHeights(container)).toEqual(Array(n).fill('32000px'));
        expect(barInnerHeight(container)).toBe('32081px');
      } finally {
        teardown();
      }
    });
  }

  for (const { pinned, label } of PATHS) {
    it(`scrolled to the end then filtered keeps rows rendered at the end of the filtered rows (${label})`, async () => {
      const teardown = patchClientSize(900, 400);
      try {
        const { container, ref, scrollEl } = await renderGrid({ pinned });
        await scrollTo(scrollEl, 32000);
        // `User 1` leaves 111 rows: the pool keeps its slot-array length, so only a
        // row-count-driven resync (fix 1b) can move the window. No scroll event follows.
        await filterName(ref, 'User 1');
        const rendered = renderedRows(container);
        expect(rendered.size, 'rows rendered after the filter').toBeGreaterThan(0);
        expect(rendered.has(110), 'last filtered row (110) rendered').toBe(true);
        expect(sorted(rendered).filter((r) => r >= 111)).toEqual([]);
        if (pinned) {
          const centre = sorted(renderedRows(container.querySelector('.gf-pane-center')!));
          expect(centre.length).toBeGreaterThan(0);
          expect(sorted(renderedRows(container.querySelector('.gf-pane-left')!))).toEqual(centre);
          expect(sorted(renderedRows(container.querySelector('.gf-pane-right')!))).toEqual(centre);
        }
      } finally {
        teardown();
      }
    });
  }

  for (const { pinned, label } of PATHS) {
    // Guard of the existing slot-length path (passes on dev).
    it(`scrolled to the end then filtered below one pool renders rows 0..n-1 (${label})`, async () => {
      const teardown = patchClientSize(900, 400);
      try {
        const { container, ref, scrollEl } = await renderGrid({ pinned });
        await scrollTo(scrollEl, 32000);
        await filterName(ref, 'User 99');
        expect(sorted(renderedRows(container))).toEqual(range(0, 10));
      } finally {
        teardown();
      }
    });
  }

  it('scrollToRow ignores display indices beyond the filtered count (Path 2)', async () => {
    const teardown = patchClientSize(900, 400);
    try {
      const { ref, scrollEl } = await renderGrid({ pinned: false });
      await filterName(ref, 'User 99');
      const before = scrollEl.scrollTop;
      act(() => {
        api(ref).scrollToRow(500);
      });
      expect(scrollEl.scrollTop).toBe(before);
      // Positive control: an in-range index scrolls (align 'start', 10 x 32).
      act(() => {
        api(ref).scrollToRow(10);
      });
      expect(scrollEl.scrollTop).toBe(320);
    } finally {
      teardown();
    }
  });

  // Pinned to the current behavior of `virtualization.rowCount`; changed or removed
  // if that behavior changes.
  it('a consumer virtualization.rowCount keeps precedence under a filter', async () => {
    const teardown = patchClientSize(900, 400);
    try {
      const { container, ref } = await renderGrid({
        pinned: false,
        virtualization: { enabled: true, rowCount: 1000 },
      });
      await filterName(ref, 'User 99');
      expect(spacerHeights(container)).toEqual(['32000px']);
    } finally {
      teardown();
    }
  });

  it('Paths 3 and 4 unchanged under a filter', async () => {
    for (const pinned of [false, true]) {
      const teardown = patchClientSize(900, 400);
      try {
        // 40 rows, `enabled` omitted: below the activation threshold, so non-virtual.
        const { container, ref, unmount } = await renderGrid({
          pinned,
          count: 40,
          virtualization: {},
        });
        await filterName(ref, 'User 1');
        const path = pinned ? 'Path 4' : 'Path 3';
        expect(container.querySelector('.gf-virtualized-body'), path).toBeNull();
        expect(barInnerHeight(container), path).toBe('433px');
        unmount();
      } finally {
        teardown();
      }
    }
  });
});
