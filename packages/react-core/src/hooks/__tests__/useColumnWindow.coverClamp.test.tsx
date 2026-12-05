/**
 * The synchronous cover pass must be clamped to the content extent.
 *
 * The cover pass exists so a fast scroll does not leave the grid blank:
 * whenever the committed band stops overlapping the viewport, every slot is translated so the
 * band's LEFT edge sits at `viewLeft`, right now, before paint.
 *
 * That is correct in the middle of the content and wrong near either end. Within one band-width
 * of the last column there is no longer a full band's room, so the band's tail is translated
 * PAST the last column into space that has nothing to cover — the reported symptom being columns
 * that "follow the scroll and re-appear" beyond the end, repeatedly, because each further scroll
 * event re-fires the condition and parks the band further out still.
 *
 * The invariant asserted here is geometric and path-independent: **no rendered slot may occupy
 * content space outside `[0, totalWidth]`**, at any scroll position, including ones the cover
 * pass reaches mid-gesture before React has committed a new window.
 *
 * The pass must NOT be weakened inside the content — without it a
 * scrollbar-thumb drag blanks the grid for the whole gesture — so the mid-content case is
 * asserted too, as a guard against "fixing" this by disabling the pass.
 *
 * **Red-before-green, honestly counted: 1 of these 4 is red against the unfixed source** — the
 * first, which reproduces the defect exactly (columns 6 and 7 translated to content-space
 * 9000-9300, i.e. 300px past the last column of a 9000px grid). The other three are invariant
 * guards rather than reproductions: the left-edge mirror and the re-firing case depend on whether
 * React has committed a fresh window between events, so they hold either way by construction, and
 * the mid-content case is an anti-regression guard that must pass both before and after. They earn
 * their place by locking the invariant, not by having failed once.
 */
import { describe, it, expect } from 'vitest';
import React from 'react';
import { render } from '@testing-library/react';
import { useColumnWindow } from '../useColumnWindow';

/** Runs the callback outside `act()` — see `scrollTo`. */
const noAct = (fn: () => void) => fn();

const COLUMN_COUNT = 60;
const COLUMN_WIDTH = 150;
const VIEWPORT = 900;
const TOTAL_WIDTH = COLUMN_COUNT * COLUMN_WIDTH; // 9000

function uniformLefts(count: number, width: number): number[] {
  const out = new Array<number>(count + 1);
  for (let i = 0; i <= count; i++) out[i] = i * width;
  return out;
}

/**
 * Renders a single row of slot elements and registers it with the hook, so the imperative
 * transform writer actually runs against real DOM and the cover pass becomes observable.
 */
function makeHarness() {
  const state = { scrollLeft: 0 };
  const listeners = new Set<() => void>();
  const lefts = uniformLefts(COLUMN_COUNT, COLUMN_WIDTH);
  const rowRef: { current: HTMLDivElement | null } = { current: null };
  const api: { current: ReturnType<typeof useColumnWindow> | null } = { current: null };

  function Harness() {
    const result = useColumnWindow({
      columnCount: COLUMN_COUNT,
      cumulativeColumnLefts: lefts,
      getScrollLeft: () => state.scrollLeft,
      setScrollLeft: (px: number) => {
        state.scrollLeft = px;
      },
      getViewportWidth: () => VIEWPORT,
      subscribeScroll: (cb: () => void) => {
        listeners.add(cb);
        return () => listeners.delete(cb);
      },
      overscan: 2,
      enabled: true,
      thresholdMet: true,
      columnIdToIndex: (id: string) => {
        const n = Number(id.replace('col', ''));
        return Number.isFinite(n) ? n : null;
      },
    });
    api.current = result;
    return (
      <div
        ref={(el) => {
          rowRef.current = el;
          result.registerRowElement(0, el);
        }}
      >
        {Array.from({ length: result.slotCount }, (_, i) => (
          <div key={i} data-slot-index={i} />
        ))}
      </div>
    );
  }

  /**
   * Move the scroller and fire the subscribed handler WITHOUT `act()`.
   *
   * This is load-bearing. The cover pass only engages when the COMMITTED band no longer
   * overlaps the viewport — i.e. when the gesture has outrun React. Wrapping the event in
   * `act()` flushes `setScrollLeftSnapshot`, the window re-commits covering the viewport, and
   * the pass never fires: the defect becomes unobservable and the test passes against the
   * unfixed source. Driving the handler raw is what reproduces a real fast drag.
   */
  const scrollTo = (px: number) => {
    state.scrollLeft = px;
    listeners.forEach((cb) => cb());
  };

  /**
   * Content-space extents of every visible slot. A slot is written as
   * `translateX(absLeft - origin + delta)` inside a row parked at `origin`, so its content-space
   * left edge is `absLeft + delta`. We recover `delta` from the slot's own column assignment.
   */
  const slotExtents = () => {
    const row = rowRef.current;
    if (!row) return [];
    const slots = api.current!.slotAssignments;
    const origin = api.current!.columnWindowStart * COLUMN_WIDTH;
    const out: Array<{ col: number; left: number; right: number }> = [];
    row.querySelectorAll<HTMLElement>('[data-slot-index]').forEach((el) => {
      if (el.style.visibility === 'hidden') return;
      const slotIdx = Number(el.getAttribute('data-slot-index'));
      const col = slots[slotIdx];
      if (col == null || col < 0) return;
      const m = /translateX\((-?[\d.]+)px\)/.exec(el.style.transform || '');
      if (!m) return;
      const contentLeft = Number(m[1]) + origin;
      out.push({ col, left: contentLeft, right: contentLeft + COLUMN_WIDTH });
    });
    return out;
  };

  return { Harness, state, api, scrollTo, slotExtents };
}

describe('useColumnWindow — cover pass is clamped to the content extent', () => {
  it('never translates a slot past the last column, however far the gesture runs', () => {
    const { Harness, scrollTo, slotExtents } = makeHarness();
    render(<Harness />);

    // A single event that lands hard against the right edge. React has not committed a new
    // window, so the committed band no longer overlaps the viewport and the cover pass fires.
    noAct(() => scrollTo(TOTAL_WIDTH - VIEWPORT));

    const extents = slotExtents();
    expect(extents.length, 'expected visible slots to measure').toBeGreaterThan(0);
    const overshoot = extents.filter((e) => e.right > TOTAL_WIDTH + 0.5);
    expect(
      overshoot,
      `slots translated past the last column: ${JSON.stringify(overshoot)}`
    ).toEqual([]);
  });

  it('keeps re-firing scroll events from pushing the band further out', () => {
    const { Harness, scrollTo, slotExtents } = makeHarness();
    render(<Harness />);

    // The reported symptom is repetition: each further event re-fires the uncovered condition
    // and parks the band further out again. Drive several events at the edge and assert the
    // invariant holds throughout, not just after the first.
    const max = TOTAL_WIDTH - VIEWPORT;
    for (const px of [max - 300, max - 100, max, max, max]) {
      noAct(() => scrollTo(px));
      const worst = slotExtents().reduce((a, e) => Math.max(a, e.right), 0);
      expect(worst, `band right edge at scrollLeft=${px}`).toBeLessThanOrEqual(TOTAL_WIDTH + 0.5);
    }
  });

  it('never translates a slot before column 0 either', () => {
    const { Harness, scrollTo, slotExtents } = makeHarness();
    render(<Harness />);

    // Mirror of the same defect at the other end, reachable by an overscrolling trackpad.
    noAct(() => scrollTo(TOTAL_WIDTH - VIEWPORT));
    noAct(() => scrollTo(0));

    const leftmost = slotExtents().reduce((a, e) => Math.min(a, e.left), Infinity);
    expect(leftmost).toBeGreaterThanOrEqual(-0.5);
  });

  it('still covers the viewport mid-content — the clamp must not disable the pass', () => {
    const { Harness, scrollTo, slotExtents } = makeHarness();
    render(<Harness />);

    // Well inside the content, where the clamp is inert: the band must still be dragged over
    // the viewport. This is the blank-during-drag guard.
    const viewLeft = 4500;
    noAct(() => scrollTo(viewLeft));

    const extents = slotExtents();
    const bandLeft = Math.min(...extents.map((e) => e.left));
    const bandRight = Math.max(...extents.map((e) => e.right));
    expect(bandRight, 'band must reach the viewport').toBeGreaterThan(viewLeft);
    expect(bandLeft, 'band must not start past the viewport').toBeLessThan(viewLeft + VIEWPORT);
  });
});
