/**
 * Regression pin: the editing cell must come back from a scroll-out/scroll-back
 * without a selected→edit flash.
 *
 * The flash was a remount artefact: the pooled slot holding the editing row was recycled
 * off-window and a different slot was assigned on return, so `applyFocus` painted
 * `gf-cell-focused` on stale cell DOM one frame before React rendered the editor. Today the
 * editing row is pinned into its slot (`pinnedRowIndex` in `useVirtualization` + the pool's
 * slot-stealing), so the DOM node never changes. This test pins that guarantee: same element,
 * class kept throughout, zero `class` mutations on it across the round trip.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import React from 'react';
import { render, act, fireEvent } from '@testing-library/react';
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
  const match = (el: HTMLElement) => el.classList?.contains('gf-unified-scroll') === true;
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

describe('virtualized edit session across scroll-out / scroll-back', () => {
  it('the editing cell keeps its DOM node and gf-cell-editing; no other cell is painted focused', async () => {
    const teardown = patchClientSize(900, 400);
    try {
      const columns: GridColumn<Row>[] = [
        { id: 'id', accessorKey: 'id', header: 'ID', size: 80 },
        { id: 'name', accessorKey: 'name', header: 'Name', size: 140 },
        { id: 'email', accessorKey: 'email', header: 'Email', size: 200, editor: 'text' as any },
      ];
      const rows: Row[] = Array.from({ length: 200 }, (_, i) => ({
        id: i,
        name: `User ${i}`,
        email: `user${i}@example.com`,
      }));
      const { container } = render(
        <GridForge
          rows={rows}
          columns={columns}
          getCellValue={(r: number, c: string) => (rows[r] as any)[c]}
          onCellChange={vi.fn()}
          config={{
            virtualization: { enabled: true }, layout: { rowHeight: 32 },
            editing: { enabled: true, activation: ['double-click'] },
          }}
          style={{ width: 900, height: 400 }}
        />
      );
      const scrollEl = container.querySelector('.gf-unified-scroll') as HTMLElement;
      expect(scrollEl).toBeTruthy();

      const target = container.querySelector(
        '[data-row-index="3"][data-column-id="email"] .gf-cell'
      ) as HTMLElement;
      await act(async () => {
        fireEvent.doubleClick(target);
        await Promise.resolve();
      });
      const editingBefore = container.querySelector('.gf-cell-editing') as HTMLElement;
      expect(editingBefore).toBeTruthy();
      expect(editingBefore.querySelector('input')).toBeTruthy();

      // Observe the whole scroll container: the flash was (a) the editing cell losing
      // `gf-cell-editing` while a new slot took over, and (b) `gf-cell-focused` painted on
      // another slot's stale content. `gf-cell-focused` churn on the editing node itself is
      // invisible — `.gf-cell:focus-within` paints identical chrome while the editor has focus.
      const editingNodeClasses: string[] = [];
      const focusedElsewhere: string[] = [];
      const mo = new MutationObserver((records) => {
        for (const m of records) {
          if (m.attributeName !== 'class') continue;
          const el = m.target as HTMLElement;
          if (!el.classList.contains('gf-cell')) continue;
          if (el === editingBefore) editingNodeClasses.push(el.className);
          else if (el.classList.contains('gf-cell-focused')) {
            focusedElsewhere.push(
              el.closest('[data-row-index]')?.getAttribute('data-row-index') ?? '?'
            );
          }
        }
      });
      mo.observe(scrollEl, { subtree: true, attributes: true, attributeFilter: ['class'] });

      // Far enough that row 3 is well outside the window (400 px viewport, 32 px rows).
      await scrollTo(scrollEl, 3000);
      const editingOut = container.querySelector('.gf-cell-editing') as HTMLElement;
      expect(editingOut).toBe(editingBefore);
      expect(editingBefore.querySelector('input')).toBeTruthy();

      await scrollTo(scrollEl, 0);
      const editingBack = container.querySelector('.gf-cell-editing');
      expect(editingBack).toBe(editingBefore);
      expect(editingBefore.classList.contains('gf-cell-editing')).toBe(true);
      expect(editingBefore.querySelector('input')).toBeTruthy();

      // Flush pending observer records.
      await act(async () => {
        await Promise.resolve();
      });
      mo.disconnect();
      expect(editingNodeClasses.filter((c) => !c.includes('gf-cell-editing'))).toEqual([]);
      expect(focusedElsewhere).toEqual([]);
    } finally {
      teardown();
    }
  });

  // The row the editing row displaces must not hop to another slot on each
  // pool advance (a visible row showing another row's content for a frame), and every visible
  // row must stay rendered while the edit is open.
  it('while editing, no row changes its DOM slot across pool advances and every visible row is rendered', async () => {
    const teardown = patchClientSize(900, 400);
    try {
      const columns: GridColumn<Row>[] = [
        { id: 'id', accessorKey: 'id', header: 'ID', size: 80 },
        { id: 'email', accessorKey: 'email', header: 'Email', size: 200 },
      ];
      const rows: Row[] = Array.from({ length: 200 }, (_, i) => ({
        id: i,
        name: `User ${i}`,
        email: `user${i}@example.com`,
      }));
      const { container } = render(
        <GridForge
          rows={rows}
          columns={columns}
          getCellValue={(r: number, c: string) => rows[r][c as keyof Row]}
          onCellChange={vi.fn()}
          config={{
            virtualization: { enabled: true }, layout: { rowHeight: 32 },
            editing: { enabled: true, activation: ['double-click'] },
          }}
          style={{ width: 900, height: 400 }}
        />
      );
      const scrollEl = container.querySelector('.gf-unified-scroll') as HTMLElement;
      await act(async () => {
        fireEvent.doubleClick(
          container.querySelector('[data-row-index="3"][data-column-id="email"] .gf-cell')!
        );
        await Promise.resolve();
      });
      expect(container.querySelector('.gf-cell-editing input')).toBeTruthy();

      const rowElements = () => {
        const map = new Map<number, Element>();
        container.querySelectorAll('[data-row-index]:not([data-column-id])').forEach((el) => {
          map.set(Number(el.getAttribute('data-row-index')), el);
        });
        return map;
      };
      const moved: string[] = [];
      const missing: string[] = [];
      let prev = rowElements();
      for (let top = 96; top <= 2400; top += 96) {
        await scrollTo(scrollEl, top);
        const now = rowElements();
        for (const [row, el] of now) {
          if (prev.has(row) && prev.get(row) !== el) moved.push(`${row}@${top}`);
        }
        const first = Math.floor(top / 32);
        for (let row = first; row < first + Math.floor(400 / 32) - 1; row++) {
          if (!now.has(row)) missing.push(`${row}@${top}`);
        }
        prev = now;
      }
      expect(moved).toEqual([]);
      expect(missing).toEqual([]);
    } finally {
      teardown();
    }
  });

  // Second review (B2): the pinned slot makes every edit start and end a length change in the
  // renderer's layout effect; hover (and focus, selection) must still be re-applied then.
  it('the hovered row keeps its hover when an edit starts and ends', async () => {
    const teardown = patchClientSize(900, 400);
    // Layout-free jsdom: give the scroll container a real rect before it mounts, so the
    // renderer's cached container rect turns the cursor's clientY into a row.
    const ogRect = HTMLElement.prototype.getBoundingClientRect;
    HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
      return this.classList.contains('gf-unified-scroll')
        ? new DOMRect(0, 0, 900, 400)
        : ogRect.call(this);
    };
    try {
      const columns: GridColumn<Row>[] = [
        { id: 'id', accessorKey: 'id', header: 'ID', size: 80 },
        { id: 'email', accessorKey: 'email', header: 'Email', size: 200 },
      ];
      const rows: Row[] = Array.from({ length: 200 }, (_, i) => ({
        id: i,
        name: `User ${i}`,
        email: `user${i}@example.com`,
      }));
      const { container } = render(
        <GridForge
          rows={rows}
          columns={columns}
          getCellValue={(r: number, c: string) => rows[r][c as keyof Row]}
          onCellChange={vi.fn()}
          config={{
            virtualization: { enabled: true }, layout: { rowHeight: 32 },
            editing: { enabled: true, activation: ['double-click'] },
          }}
          style={{ width: 900, height: 400 }}
        />
      );
      await act(async () => {
        await Promise.resolve();
      });
      const scrollEl = container.querySelector('.gf-unified-scroll') as HTMLElement;
      const hovered = () =>
        Array.from(container.querySelectorAll('.gf-virtual-row[data-row-hovered="true"]')).map(
          (el) => el.getAttribute('data-row-index')
        );
      fireEvent.mouseMove(scrollEl, { clientY: 200 });
      const before = hovered();
      expect(before).toHaveLength(1);

      await act(async () => {
        fireEvent.doubleClick(
          container.querySelector(
            `[data-row-index="${before[0]}"][data-column-id="email"] .gf-cell`
          )!
        );
        await Promise.resolve();
      });
      expect(container.querySelector('.gf-cell-editing input')).toBeTruthy();
      expect(hovered()).toEqual(before);

      await act(async () => {
        fireEvent.keyDown(container.querySelector('.gf-cell-editing input')!, { key: 'Escape' });
        await Promise.resolve();
      });
      expect(container.querySelector('.gf-cell-editing')).toBeNull();
      expect(hovered()).toEqual(before);
    } finally {
      HTMLElement.prototype.getBoundingClientRect = ogRect;
      teardown();
    }
  });
});
