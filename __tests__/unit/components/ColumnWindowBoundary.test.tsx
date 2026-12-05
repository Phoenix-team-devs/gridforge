/**
 * Unit tests — `<ColumnWindowBoundary>` render isolation.
 *
 * The contract under test: a column-window commit re-renders the boundary's
 * CHILDREN, not the parent that rendered the boundary. This is the whole point
 * of the boundary — before it, every commit re-rendered the entire Grid component.
 */
import { describe, it, expect } from 'vitest';
import React, { useRef, useState } from 'react';
import { render, act } from '@testing-library/react';
import {
  ColumnWindowBoundary,
  type ColumnWindowApi,
} from '@gridforge/react/components/ColumnWindowBoundary';
import type { UseColumnWindowOptions, UseColumnWindowResult } from '@gridforge/react-core';

/** 60 columns x 100px. */
const LEFTS: number[] = Array.from({ length: 61 }, (_, i) => i * 100);

function buildHarness() {
  const renderCounts = { parent: 0, children: 0 };
  const scroll = { left: 0 };
  const scrollCallbacks: Array<() => void> = [];
  const windows: Array<{ start: number; end: number }> = [];

  const options: UseColumnWindowOptions = {
    columnCount: 60,
    cumulativeColumnLefts: LEFTS,
    getScrollLeft: () => scroll.left,
    setScrollLeft: (px: number) => {
      scroll.left = px;
    },
    getViewportWidth: () => 900,
    subscribeScroll: (cb: () => void) => {
      // The hook attaches MORE than one scroll subscriber (state-bump +
      // imperative transform sweep); fire all of them like a real DOM event.
      scrollCallbacks.push(cb);
      return () => {
        const i = scrollCallbacks.indexOf(cb);
        if (i >= 0) scrollCallbacks.splice(i, 1);
      };
    },
    overscan: 2,
    enabled: true,
    thresholdMet: true,
    columnIdToIndex: () => null,
  };

  function Parent() {
    renderCounts.parent += 1;
    const apiRef = useRef<ColumnWindowApi | null>(null);
    // Unrelated parent state — used to verify the parent CAN still re-render
    // normally (sanity check that the counter works).
    const [, setTick] = useState(0);
    (Parent as any).bumpParent = () => setTick((t: number) => t + 1);
    (Parent as any).apiRef = apiRef;
    return (
      <ColumnWindowBoundary options={options} apiRef={apiRef}>
        {(columnWindow: UseColumnWindowResult) => {
          renderCounts.children += 1;
          windows.push({
            start: columnWindow.columnWindowStart,
            end: columnWindow.columnWindowEnd,
          });
          return <div data-testid="probe" data-start={columnWindow.columnWindowStart} />;
        }}
      </ColumnWindowBoundary>
    );
  }

  return {
    Parent,
    renderCounts,
    scroll,
    fireScroll: () => { for (const cb of [...scrollCallbacks]) cb(); },
    windows,
  };
}

describe('ColumnWindowBoundary — commit re-renders children, not the parent', () => {
  it('a scroll-driven window commit bumps the children render count and leaves the parent untouched', async () => {
    const h = buildHarness();
    render(<h.Parent />);
    const parentBefore = h.renderCounts.parent;
    const childrenBefore = h.renderCounts.children;

    // First scroll event: lastBumpedWindow is null → structural → urgent
    // commit. The window must move and only the children may re-render.
    await act(async () => {
      h.scroll.left = 3000;
      h.fireScroll();
      await Promise.resolve();
    });
    await act(async () => {
      await new Promise<void>((r) => setTimeout(r, 150));
    });

    expect(h.renderCounts.children).toBeGreaterThan(childrenBefore);
    expect(h.renderCounts.parent).toBe(parentBefore);
    const last = h.windows[h.windows.length - 1];
    // scrollLeft=3000 / 100px columns / viewport 900 → visible [30, 39); ±2 overscan.
    expect(last.start).toBeGreaterThan(0);
  });

  it('exposes the imperative api during render', () => {
    const h = buildHarness();
    render(<h.Parent />);
    const apiRef = (h.Parent as any).apiRef as React.MutableRefObject<ColumnWindowApi | null>;
    expect(apiRef.current).not.toBeNull();
    expect(typeof apiRef.current!.ensureColumnWindowCoversCell).toBe('function');
    expect(typeof apiRef.current!.setPinnedColumnId).toBe('function');
  });
});
