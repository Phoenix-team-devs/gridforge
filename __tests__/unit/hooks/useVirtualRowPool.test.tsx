import { describe, it, expect, vi, afterEach } from 'vitest';
import React, { act } from 'react';
import { render } from '@testing-library/react';
import {
  computePoolSize,
  computeSlotAssignments,
  useVirtualRowPool,
  type UseVirtualRowPoolResult,
} from '@gridforge/react-core';

// --- Pure function tests ---

describe('computePoolSize', () => {
  // With overscan, the pool is the visible rows plus overscan each side.
  it('sizes the pool as visible + 1 + 2 × overscan when overscan is given', () => {
    // 400 / 40 = 10 visible, + 1 partial, + 2 × 10
    expect(computePoolSize(1000, 40, 400, 10)).toBe(31);
    expect(computePoolSize(1000, 40, 400, 0)).toBe(11);
    expect(computePoolSize(1000, 40, 400, -3)).toBe(11);
    expect(computePoolSize(1000, 40, 400, 2.7)).toBe(15);
    expect(computePoolSize(20, 40, 400, 10)).toBe(20);
  });

  // With overscan 0 an out-of-window edited row must not cost a visible row its slot
  // (a pinned row appends a slot for it), so every visible row (200..210 here) stays assigned.
  it('keeps every visible row assigned with overscan 0 while an edited row is out of the window', () => {
    const slotCount = computePoolSize(1000, 40, 400, 0);
    const a = computeSlotAssignments(200, slotCount, 1000, 900);
    for (let row = 200; row <= 210; row++) expect(a, `row ${row}`).toContain(row);
    expect(a).toContain(900);
  });

  it('returns 3× visible rows clamped to rowCount', () => {
    // viewportRowAreaHeight=400, rowHeight=40 → 10 visible → 30 pool, clamped to min(100,30)=30
    expect(computePoolSize(100, 40, 400)).toBe(30);
  });

  it('clamps to rowCount when rowCount < 3× visible', () => {
    expect(computePoolSize(5, 40, 400)).toBe(5);
  });

  it('returns 0 for empty grid', () => {
    expect(computePoolSize(0, 40, 400)).toBe(0);
  });

  it('returns 0 when rowHeight is 0', () => {
    expect(computePoolSize(100, 0, 400)).toBe(0);
  });

  it('falls back to 3 slots (1 row height) when viewportRowAreaHeight is 0', () => {
    // Unmeasured viewport — still renders at least 3 slots so content is visible on first paint.
    expect(computePoolSize(100, 40, 0)).toBe(3);
  });

  it('rounds up fractional visible row count', () => {
    // 410/40 = 10.25 → ceil = 11 visible → 33 pool
    expect(computePoolSize(100, 40, 410)).toBe(33);
  });
});

describe('computeSlotAssignments', () => {
  it('maps slots to rows starting from poolStart', () => {
    const result = computeSlotAssignments(0, 5, 100, null);
    expect(result).toEqual([0, 1, 2, 3, 4]);
  });

  it('respects poolStart offset', () => {
    const result = computeSlotAssignments(10, 5, 100, null);
    expect(result).toEqual([10, 11, 12, 13, 14]);
  });

  it('fills unused slots with -1 when rowCount < slotCount', () => {
    const result = computeSlotAssignments(0, 5, 3, null);
    expect(result).toEqual([0, 1, 2, -1, -1]);
  });

  it('fills all -1 when poolStart >= rowCount', () => {
    const result = computeSlotAssignments(100, 5, 100, null);
    expect(result).toEqual([-1, -1, -1, -1, -1]);
  });

  it('includes pinnedRowIndex naturally when it falls inside the pool window', () => {
    const result = computeSlotAssignments(0, 5, 100, 3);
    // Row 3 is in [0..4] naturally; the extra pinned slot stays empty.
    expect(result).toEqual([0, 1, 2, 3, 4, -1]);
  });

  it('puts an out-of-window pinned row in its home slot and the displaced row in the extra slot', () => {
    // Row 50 takes its home slot (50 % 5 = 0); row 0 moves to the extra slot 5.
    expect(computeSlotAssignments(0, 5, 100, 50)).toEqual([50, 1, 2, 3, 4, 0]);
  });

  it('does not add a slot when pinnedRowIndex is null', () => {
    const result = computeSlotAssignments(0, 5, 100, null);
    expect(result).toEqual([0, 1, 2, 3, 4]);
  });

  it('does not add a slot when pinnedRowIndex is out of rowCount bounds', () => {
    const result = computeSlotAssignments(0, 5, 100, 200);
    expect(result).toEqual([0, 1, 2, 3, 4]);
  });

  // While a row is pinned no row changes slot on a pool advance, neither the
  // pinned (editing) row nor any window row, and every window row stays rendered.
  describe('pinned row keeps its home slot', () => {
    it('keeps the pinned row in pinnedRowIndex % slotCount across advances', () => {
      const slots = [10, 11, 12, 25, 40].map((start) =>
        computeSlotAssignments(start, 10, 100, 2).indexOf(2)
      );
      expect(slots).toEqual([2, 2, 2, 2, 2]);
    });

    it('never moves a window row to another slot between consecutive advances', () => {
      for (let start = 10; start < 60; start++) {
        const before = computeSlotAssignments(start, 10, 100, 2);
        const after = computeSlotAssignments(start + 1, 10, 100, 2);
        for (let s = 0; s < before.length; s++) {
          const row = before[s];
          if (row >= 0 && after.includes(row)) expect(after.indexOf(row), `row ${row}`).toBe(s);
        }
      }
    });

    it('renders every window row, including the last row when the window is clamped at the end', () => {
      const clamped = computeSlotAssignments(90, 10, 100, 2);
      for (let row = 90; row < 100; row++) expect(clamped).toContain(row);
      expect(clamped[2]).toBe(2);
    });
  });
});

// --- Hook tests ---

function Harness({
  rowCount = 100,
  rowHeight = 40,
  viewportHeight = 440,
  headerHeight = 40,
  overscan = 5,
  pinnedRowIndex = null as number | null,
  onResult,
}: {
  rowCount?: number;
  rowHeight?: number;
  viewportHeight?: number;
  headerHeight?: number;
  overscan?: number;
  pinnedRowIndex?: number | null;
  onResult: (r: UseVirtualRowPoolResult) => void;
}) {
  const result = useVirtualRowPool({ rowCount, rowHeight, viewportHeight, headerHeight, overscan, pinnedRowIndex });
  React.useLayoutEffect(() => {
    onResult(result);
  });
  return null;
}

describe('useVirtualRowPool', () => {
  it('returns correct slotCount for given viewport and rowHeight', () => {
    let captured: UseVirtualRowPoolResult | null = null;
    // viewportRowAreaHeight = 440-40=400, rowHeight=40 → 10 visible + 1 partial + 2 × overscan 5 = 21
    render(<Harness rowCount={100} rowHeight={40} viewportHeight={440} headerHeight={40} overscan={5} onResult={r => { captured = r; }} />);
    expect(captured!.slotCount).toBe(21);
  });

  it('initial slotAssignments cover rows 0..slotCount-1', () => {
    let captured: UseVirtualRowPoolResult | null = null;
    render(<Harness rowCount={100} rowHeight={40} viewportHeight={440} headerHeight={40} overscan={5} onResult={r => { captured = r; }} />);
    const assignments = captured!.slotAssignments;
    expect(assignments[0]).toBe(0);
    expect(assignments[assignments.length - 1]).toBe(assignments.length - 1);
  });

  it('syncAssignmentsForScrollTop returns assignments covering the visible area', () => {
    let captured: UseVirtualRowPoolResult | null = null;
    render(<Harness rowCount={100} rowHeight={40} viewportHeight={440} headerHeight={40} overscan={5} onResult={r => { captured = r; }} />);
    // Scroll to row 50: scrollTop = 50*40 + headerHeight = 2040
    const { assignments } = captured!.syncAssignmentsForScrollTop(2040);
    expect(assignments.length).toBeGreaterThan(0);
    // Row 50 should be in the assignments
    expect(assignments).toContain(50);
  });

  it('syncAssignmentsForScrollTop returns the same window for the same scroll position', () => {
    let captured: UseVirtualRowPoolResult | null = null;
    render(<Harness rowCount={100} rowHeight={40} viewportHeight={440} headerHeight={40} overscan={5} onResult={r => { captured = r; }} />);
    // Row 8 at the top (scrollTop = 8*40+40 = 360): the window starts overscan (5) rows above.
    const a1 = captured!.syncAssignmentsForScrollTop(360);
    const a2 = captured!.syncAssignmentsForScrollTop(360);
    expect(a1.poolStart).toBe(3);
    expect(a2.poolStart).toBe(3);
  });

  // The window follows the scroll row by row (firstVisible - overscan) instead of
  // staying put until the viewport nears an edge and then jumping by a third of the pool.
  it('syncAssignmentsForScrollTop advances the window by exactly the rows scrolled', () => {
    let captured: UseVirtualRowPoolResult | null = null;
    render(<Harness rowCount={1000} rowHeight={40} viewportHeight={440} headerHeight={40} overscan={5} onResult={r => { captured = r; }} />);
    // scrollTop = row * 40 + header 40; the window starts overscan (5) rows above the top row.
    const starts = [20, 21, 22, 25].map(
      (row) => captured!.syncAssignmentsForScrollTop(row * 40 + 40).poolStart
    );
    expect(starts).toEqual([15, 16, 17, 20]);
  });

  it('syncAssignmentsForScrollTop advances pool for fast scroll beyond buffer zone', () => {
    let captured: UseVirtualRowPoolResult | null = null;
    render(<Harness rowCount={100} rowHeight={40} viewportHeight={440} headerHeight={40} overscan={5} onResult={r => { captured = r; }} />);
    // Scroll to row 80: far beyond initial pool [0..29]
    const { assignments, poolStart } = captured!.syncAssignmentsForScrollTop(80 * 40 + 40);
    expect(assignments).toContain(80);
    expect(poolStart).toBeGreaterThan(0);
  });

  it('updatePoolStart triggers React re-render when pool advanced', () => {
    vi.useFakeTimers();
    try {
      let captured: UseVirtualRowPoolResult | null = null;
      const { rerender } = render(<Harness rowCount={100} rowHeight={40} viewportHeight={440} headerHeight={40} overscan={5} onResult={r => { captured = r; }} />);
      // Advance pool via syncAssignmentsForScrollTop
      act(() => captured!.syncAssignmentsForScrollTop(80 * 40 + 40));
      // Trigger content update — updatePoolStart schedules a rAF (fake timer).
      // The window start is carried by the pool, not derived from the assignments
      // array (a pinned row above the window would read as the smallest entry).
      const newStart = captured!.syncAssignmentsForScrollTop(80 * 40 + 40).poolStart;
      act(() => {
        captured!.updatePoolStart(newStart);
        vi.runAllTimers(); // flush the rAF → fires setPoolStart
      });
      rerender(<Harness rowCount={100} rowHeight={40} viewportHeight={440} headerHeight={40} overscan={5} onResult={r => { captured = r; }} />);
      // React slotAssignments should now cover the new position
      expect(captured!.slotAssignments).toContain(80);
    } finally {
      vi.useRealTimers();
    }
  });

  it('updatePoolStart is a no-op when pool window has not changed', () => {
    vi.useFakeTimers();
    try {
      let captured: UseVirtualRowPoolResult | null = null;
      const { rerender } = render(<Harness rowCount={100} rowHeight={40} viewportHeight={440} headerHeight={40} overscan={5} onResult={r => { captured = r; }} />);
      const initialAssignments = captured!.slotAssignments;
      act(() => {
        captured!.updatePoolStart(0); // same start — rAF fires but setPoolStart is no-op
        vi.runAllTimers();
      });
      rerender(<Harness rowCount={100} rowHeight={40} viewportHeight={440} headerHeight={40} overscan={5} onResult={r => { captured = r; }} />);
      expect(captured!.slotAssignments).toBe(initialAssignments); // same reference = no re-render
    } finally {
      vi.useRealTimers();
    }
  });

  // ── Regression: a pinned row ABOVE the pool window must not mask the window start.
  //
  // `pinnedRowIndex` is the row being edited (`engineState.editingCell?.rowIndex`).
  // Open an editor near the top, scroll down past the pool window, and
  // `computeSlotAssignments` steals a slot for that row — so under modulo mapping the
  // SMALLEST entry in the array is the pinned row, not the window start.
  //
  // Consumers derived `prevStart`/`newStart` from the array and compared them to decide
  // `poolAdvanced`. With the pinned row masking both, `poolAdvanced` was permanently
  // false: `updatePoolStart` never fired, so transforms kept moving the slots while
  // React never re-rendered their content — rows scrolled showing stale data.
  // The window start is therefore carried by the pool, never derived.
  it('reports the window start, not the pinned row, when a pinned row sits above the window', () => {
    let captured: UseVirtualRowPoolResult | null = null;
    render(<Harness rowCount={1000} rowHeight={40} viewportHeight={440} headerHeight={40} overscan={5} pinnedRowIndex={5} onResult={r => { captured = r; }} />);

    const { assignments, poolStart } = captured!.syncAssignmentsForScrollTop(500 * 40 + 40);

    expect(assignments).toContain(5); // the edited row is held in a stolen slot
    expect(assignments).toContain(500); // the window really did move to row 500

    // The pre-fix derivation, spelled out so the regression cannot silently return:
    // `poolStartOf` read the smallest non-negative entry, which here is the PINNED row.
    const smallestEntry = Math.min(...assignments.filter((r) => r >= 0));
    expect(smallestEntry).toBe(5);
    expect(poolStart).not.toBe(smallestEntry);
    expect(poolStart).toBeGreaterThan(5);
  });

  it('window start keeps advancing while a pinned row sits above the window', () => {
    let captured: UseVirtualRowPoolResult | null = null;
    render(<Harness rowCount={1000} rowHeight={40} viewportHeight={440} headerHeight={40} overscan={5} pinnedRowIndex={5} onResult={r => { captured = r; }} />);

    // Successive scroll positions, each far enough to advance the pool window.
    const first = captured!.syncAssignmentsForScrollTop(500 * 40 + 40).poolStart;
    const second = captured!.syncAssignmentsForScrollTop(700 * 40 + 40).poolStart;

    // `poolAdvanced = newStart !== prevStart` in both pool consumers. If these compare
    // equal the React content update never fires and the slots go stale.
    expect(second).not.toBe(first);
  });

  it('syncAssignmentsForScrollTop and updatePoolStart are stable references', () => {
    let captured: UseVirtualRowPoolResult | null = null;
    const { rerender } = render(<Harness rowCount={100} rowHeight={40} viewportHeight={440} headerHeight={40} overscan={5} onResult={r => { captured = r; }} />);
    const firstSync = captured!.syncAssignmentsForScrollTop;
    const firstUpdate = captured!.updatePoolStart;
    rerender(<Harness rowCount={100} rowHeight={40} viewportHeight={440} headerHeight={40} overscan={5} onResult={r => { captured = r; }} />);
    expect(captured!.syncAssignmentsForScrollTop).toBe(firstSync);
    expect(captured!.updatePoolStart).toBe(firstUpdate);
  });

  it('clamps poolStart so pool does not extend past rowCount', () => {
    let captured: UseVirtualRowPoolResult | null = null;
    render(<Harness rowCount={40} rowHeight={40} viewportHeight={440} headerHeight={40} overscan={5} onResult={r => { captured = r; }} />);
    // Scroll to near the end
    const { assignments } = captured!.syncAssignmentsForScrollTop(38 * 40 + 40);
    const validAssignments = assignments.filter(r => r >= 0);
    expect(Math.max(...validAssignments)).toBeLessThan(40);
  });
});

describe('computeSlotAssignments — modulo recycling', () => {
  it('keeps row r in slot r % slotCount', () => {
    const a = computeSlotAssignments(10, 30, 1000, null);
    for (const row of a) {
      if (row >= 0) expect(a[row % 30]).toBe(row);
    }
  });

  it('an advance by d rows reassigns exactly d slots — the recycling contract', () => {
    // This is the regression: the old sequential mapping
    // reassigned EVERY slot on EVERY advance, which forced the renderer to
    // rebuild the whole pool through React (the measured 118–148 ms commits).
    const before = computeSlotAssignments(100, 30, 1000, null);
    const after = computeSlotAssignments(103, 30, 1000, null);
    let changed = 0;
    for (let s = 0; s < 30; s++) {
      if (before[s] !== after[s]) changed++;
    }
    expect(changed).toBe(3);
  });

  it('keeps an out-of-window pinned row in its home slot and the displaced row in the extra slot', () => {
    const a = computeSlotAssignments(100, 30, 1000, 5);
    // Row 5 stays in slot 5 % 30 = 5; slot 5's natural row (125) goes to the extra
    // slot 30, and every window row (100..129) is still rendered.
    expect(a[5]).toBe(5);
    expect(a[30]).toBe(125);
    expect(a).toContain(129);
  });
});

