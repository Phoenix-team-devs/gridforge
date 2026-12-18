import { describe, it, expect } from 'vitest';
import React from 'react';
import { render, act } from '@testing-library/react';
import { GridForge } from '../../packages/react/src';
import type { GridColumn } from '@gridforge/react-core';

type Row = { id: number } & Record<string, unknown>;

/**
 * Regression for the horizontal "jump".
 *
 * Column slots are positioned at their column's ABSOLUTE offset inside the scroll
 * content (`translateX(cumulativeLefts[col])`), independent of `scrollLeft`. The scroll
 * handler used to recompute slot assignments and re-apply transforms on every scroll
 * event, ahead of React's commit — moving a slot to its NEXT column's offset while it
 * still displayed its PREVIOUS column's content. Cells then painted at wrong offsets
 * until the commit landed, which is what the jump looked like. Measured against that
 * code, a cell showing `c1` sat at 2200px instead of 100px — 21 columns out.
 *
 * Slots are now repositioned only by the post-commit layout effect, so content and
 * position always change together. This test sweeps the scroll range and asserts that
 * invariant directly; it fails loudly if anything starts moving slots ahead of a commit.
 */
describe('column slot coherence during horizontal scroll', () => {
  it('every visible cell sits at its own column offset, at every scroll position', () => {
    const COL_W = 100;
    const columns: GridColumn<Row>[] = Array.from({ length: 400 }, (_, i) => ({
      id: `c${i}`,
      accessorKey: 'id',
      header: `C${i}`,
      size: COL_W,
    }));
    const rows: Row[] = Array.from({ length: 500 }, (_, i) => ({ id: i + 1 }));

    const { container } = render(
      <div style={{ width: 800, height: 400 }}>
        <GridForge
          rows={rows}
          columns={columns}
          getCellValue={(r) => rows[r]?.id}
          onCellChange={() => {}}
          licenseKey="TEST_PRO"
          style={{ height: 400 }}
          config={{
            virtualization: {
              enabled: true,
              initialRect: { width: 800, height: 400 },
            },
            layout: { rowHeight: 40 },
          }}
        />
      </div>
    );

    const scroller = container.querySelector('.gf-unified-scroll') as HTMLElement;
    expect(scroller).toBeTruthy();
    Object.defineProperty(scroller, 'clientWidth', { value: 800, configurable: true });
    Object.defineProperty(scroller, 'clientHeight', { value: 400, configurable: true });

    const mismatches: string[] = [];

    // 60px steps deliberately land both on and between column boundaries, so the
    // sweep covers mid-column scroll positions as well as exact crossings.
    for (let scrollLeft = 0; scrollLeft <= 6000; scrollLeft += 60) {
      act(() => {
        scroller.scrollLeft = scrollLeft;
        scroller.dispatchEvent(new Event('scroll'));
      });

      for (const slot of [...container.querySelectorAll('[data-slot-index]')] as HTMLElement[]) {
        if (slot.style.visibility === 'hidden') continue;

        const inner = slot.querySelector('[data-column-id]') as HTMLElement | null;
        const columnId = inner?.getAttribute('data-column-id') ?? slot.getAttribute('data-column-id');
        const parsed = columnId ? /^c(\d+)$/.exec(columnId) : null;
        if (!parsed) continue;

        const translate = /translateX\((-?[\d.]+)px\)/.exec(slot.style.transform || '');
        if (!translate) continue;

        // Slot offsets are relative to the row box, which sits at the committed
        // window's origin.
        // The invariant under test is the ABSOLUTE content position: row origin
        // plus slot offset must equal the column's own offset, at every scroll
        // position. That is what keeps a cell visually over its header.
        // The row box carries its X placement on `transform` (never `left`, which
        // would force layout on every commit) — either `translateX(x)` on the
        // non-virtual path or `translate(x, y)` on the pooled path.
        // The row box carries its X on `transform`. Pooled rows take it from the
        // `--gf-col-x` custom property (so the renderer and the shared-pool
        // coordinator cannot disagree); non-virtual rows inline it.
        const rowEl = slot.parentElement as HTMLElement | null;
        const varX = rowEl?.style.getPropertyValue('--gf-col-x') || '';
        const inlineX = /translate(?:X)?\((-?[\d.]+)px/.exec(rowEl?.style.transform || '');
        const rowOriginPx = varX
          ? Math.round(parseFloat(varX) || 0)
          : inlineX
            ? Math.round(Number(inlineX[1]))
            : 0;

        const expectedPx = Number(parsed[1]) * COL_W;
        const actualPx = Math.round(Number(translate[1])) + rowOriginPx;
        if (actualPx !== expectedPx) {
          mismatches.push(
            `scrollLeft=${scrollLeft}: ${columnId} rendered at ${actualPx}px, expected ${expectedPx}px`
          );
        }
      }

      if (mismatches.length > 5) break;
    }

    expect(mismatches).toEqual([]);
  });
});
