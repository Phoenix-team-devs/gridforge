/**
 * Unit tests for `computeColumnAssignments` and `useColumnWindow` —
 * the column-axis analog of `useVirtualRowPool`'s slot-stealing pattern.
 *
 * Unit tests (`useColumnWindow` and `computeColumnAssignments`).
 *
 * Critical invariant for the active-edit column (`pinnedColumnId`)
 * reservation (island reservation): the natural window's count of
 * rendered cells (`columnWindowEnd - columnWindowStart`) is INVARIANT under
 * `pinnedColumnIndex` — the pinned column renders at its TRUE coordinate via a
 * standalone island, NOT by stretching the window to span hundreds of columns.
 */
import { describe, it, expect } from 'vitest';
import { computeColumnAssignments, useColumnWindow } from '../useColumnWindow';
import React, { act } from 'react';
import { render } from '@testing-library/react';

// ---------------------------------------------------------------------------
// Pure helper — `computeColumnAssignments`
// ---------------------------------------------------------------------------

/**
 * Build a uniform `cumulativeColumnLefts` array for `count` columns of equal
 * `width`. Length is `count + 1`; the last entry equals `count * width`.
 */
function uniformLefts(count: number, width: number): number[] {
  const out = new Array<number>(count + 1);
  for (let i = 0; i <= count; i++) out[i] = i * width;
  return out;
}

describe('computeColumnAssignments — natural window covers visible columns plus overscan', () => {
  it('returns the natural window for the visible viewport plus overscan each side (Test 1)', () => {
    // 60 columns × 150px each = 9000px total; viewport 900px starting at
    // scrollLeft = 3000 covers columns [20, 26). With overscan=2 each side,
    // the natural window expands to [18, 28). leftSpacerPx covers columns 0..17,
    // rightSpacerPx covers columns 28..59.
    const lefts = uniformLefts(60, 150);
    const result = computeColumnAssignments(
      lefts,
      60,
      /* scrollLeft */ 3000,
      /* viewportWidth */ 900,
      /* overscan */ 2,
      /* pinnedColumnIndex */ null,
      /* enabled */ true,
      /* thresholdMet */ true
    );
    expect(result.columnWindowStart).toBe(18);
    expect(result.columnWindowEnd).toBe(28);
    expect(result.leftSpacerPx).toBe(lefts[18]);
    expect(result.rightSpacerPx).toBe(lefts[60] - lefts[28]);
    expect(result.pinnedColumnIndex).toBeNull();
    expect(result.pinIslandWidthPx).toBe(0);
    expect(result.midSpacerPx).toBe(0);
    expect(result.leftSpacerBeforePinPx).toBe(0);
    expect(result.rightSpacerAfterPinPx).toBe(0);
  });
});

describe('computeColumnAssignments — overscan defaults to 2 and respects custom values (Test 2)', () => {
  it('with overscan=0, the window contains only strictly-visible columns', () => {
    const lefts = uniformLefts(60, 150);
    const result = computeColumnAssignments(lefts, 60, 3000, 900, 0, null, true, true);
    // Visible range at scrollLeft=3000, viewportWidth=900: columns [20, 26).
    expect(result.columnWindowStart).toBe(20);
    expect(result.columnWindowEnd).toBe(26);
  });

  it('with overscan=5, the window extends 5 columns each side (clamped at array bounds)', () => {
    const lefts = uniformLefts(60, 150);
    const result = computeColumnAssignments(lefts, 60, 3000, 900, 5, null, true, true);
    expect(result.columnWindowStart).toBe(15); // 20 - 5
    expect(result.columnWindowEnd).toBe(31); // 26 + 5
  });

  it('overscan=0 and overscan=5 produce different windows for the same scrollLeft', () => {
    const lefts = uniformLefts(60, 150);
    const a = computeColumnAssignments(lefts, 60, 3000, 900, 0, null, true, true);
    const b = computeColumnAssignments(lefts, 60, 3000, 900, 5, null, true, true);
    expect(a.columnWindowStart).not.toBe(b.columnWindowStart);
    expect(a.columnWindowEnd).not.toBe(b.columnWindowEnd);
  });

  it('clamps the window start to 0 and end to columnCount at array bounds', () => {
    const lefts = uniformLefts(10, 150);
    // scrollLeft=0 with overscan=5 should clamp the leading edge at 0.
    const start = computeColumnAssignments(lefts, 10, 0, 900, 5, null, true, true);
    expect(start.columnWindowStart).toBe(0);
    // scrollLeft far right with overscan=5 should clamp the trailing edge at columnCount.
    const end = computeColumnAssignments(lefts, 10, 1500, 900, 5, null, true, true);
    expect(end.columnWindowEnd).toBe(10);
  });
});

describe('computeColumnAssignments — direction-biased overscan', () => {
  // Visible range at scrollLeft=3000, viewportWidth=900: columns [20, 26).
  it('direction 0 (default) is symmetric — identical to the pre-parameter behavior', () => {
    const lefts = uniformLefts(60, 150);
    const explicit = computeColumnAssignments(lefts, 60, 3000, 900, 6, null, true, true, 0);
    const omitted = computeColumnAssignments(lefts, 60, 3000, 900, 6, null, true, true);
    expect(explicit).toEqual(omitted);
    expect(explicit.columnWindowStart).toBe(14); // 20 - 6
    expect(explicit.columnWindowEnd).toBe(32); // 26 + 6
  });

  it('direction 1 (right): same total overscan budget, reallocated ahead (2 behind, 10 ahead)', () => {
    const lefts = uniformLefts(60, 150);
    const r = computeColumnAssignments(lefts, 60, 3000, 900, 6, null, true, true, 1);
    expect(r.columnWindowStart).toBe(18); // 20 - 2
    expect(r.columnWindowEnd).toBe(36); // 26 + 10
    // Window size invariant vs symmetric: the slot pool's stable capacity
    // depends on the total window size not changing with direction.
    const sym = computeColumnAssignments(lefts, 60, 3000, 900, 6, null, true, true, 0);
    expect(r.columnWindowEnd - r.columnWindowStart).toBe(
      sym.columnWindowEnd - sym.columnWindowStart
    );
  });

  it('direction -1 (left): mirror of direction 1', () => {
    const lefts = uniformLefts(60, 150);
    const l = computeColumnAssignments(lefts, 60, 3000, 900, 6, null, true, true, -1);
    expect(l.columnWindowStart).toBe(10); // 20 - 10
    expect(l.columnWindowEnd).toBe(28); // 26 + 2
  });

  it('spacer invariant holds under bias: spacers + window widths sum to totalWidth', () => {
    const lefts = uniformLefts(60, 150);
    for (const dir of [-1, 0, 1] as const) {
      const r = computeColumnAssignments(lefts, 60, 3000, 900, 6, null, true, true, dir);
      const windowPx = lefts[r.columnWindowEnd] - lefts[r.columnWindowStart];
      expect(r.leftSpacerPx + windowPx + r.rightSpacerPx).toBe(r.totalWidth);
    }
  });
});

describe('computeColumnAssignments — pinnedColumnId renders as island outside natural window (slot-stealing semantics) (Test 3)', () => {
  it('left case: pinned column precedes the natural window — natural window unchanged', () => {
    // 60 columns, scrollLeft=3000 → natural window [20, 26) + overscan 2 = [18, 28).
    // Pin column 0 (way before window). The natural window MUST NOT stretch.
    const lefts = uniformLefts(60, 150);
    const result = computeColumnAssignments(lefts, 60, 3000, 900, 2, 0, true, true);
    // Natural window: UNCHANGED (slot-stealing critical assertion).
    expect(result.columnWindowStart).toBe(18);
    expect(result.columnWindowEnd).toBe(28);
    expect(result.pinnedColumnIndex).toBe(0);
    expect(result.leftSpacerBeforePinPx).toBe(0); // lefts[0]
    expect(result.pinIslandWidthPx).toBe(150); // widths[0]
    expect(result.midSpacerPx).toBe(lefts[18] - lefts[1]); // from col 1 end to col 18 start
    expect(result.rightSpacerPx).toBe(lefts[60] - lefts[28]);
    // Simple-layout fields are zero in island case (left side).
    expect(result.leftSpacerPx).toBe(0);
    expect(result.rightSpacerAfterPinPx).toBe(0);
  });

  it('right case: pinned column follows the natural window — natural window unchanged', () => {
    // scrollLeft=750 → first visible column 5, window roughly [5, 11) + overscan 2 = [3, 13).
    const lefts = uniformLefts(60, 150);
    const result = computeColumnAssignments(lefts, 60, 750, 900, 2, 30, true, true);
    // Natural window: UNCHANGED.
    expect(result.columnWindowStart).toBe(3);
    expect(result.columnWindowEnd).toBe(13);
    expect(result.pinnedColumnIndex).toBe(30);
    expect(result.leftSpacerPx).toBe(lefts[3]);
    expect(result.midSpacerPx).toBe(lefts[30] - lefts[13]);
    expect(result.pinIslandWidthPx).toBe(150);
    expect(result.rightSpacerAfterPinPx).toBe(lefts[60] - lefts[31]);
    // Simple-layout fields are zero in island case (right side).
    expect(result.rightSpacerPx).toBe(0);
    expect(result.leftSpacerBeforePinPx).toBe(0);
  });

  it('pinned column inside the natural window: no island; pinnedColumnIndex returned as null', () => {
    // Natural window [18, 28) at scrollLeft=3000. Pin column 22 — INSIDE the window.
    const lefts = uniformLefts(60, 150);
    const result = computeColumnAssignments(lefts, 60, 3000, 900, 2, 22, true, true);
    expect(result.columnWindowStart).toBe(18);
    expect(result.columnWindowEnd).toBe(28);
    // Critical: when in-window, the column is rendered by the natural iteration; no island.
    expect(result.pinnedColumnIndex).toBeNull();
    expect(result.pinIslandWidthPx).toBe(0);
    expect(result.midSpacerPx).toBe(0);
    expect(result.leftSpacerBeforePinPx).toBe(0);
    expect(result.rightSpacerAfterPinPx).toBe(0);
    expect(result.leftSpacerPx).toBe(lefts[18]);
    expect(result.rightSpacerPx).toBe(lefts[60] - lefts[28]);
  });

  it('critical: natural window cell count is INVARIANT under pinnedColumnIndex (slot-stealing)', () => {
    // The defining property of island reservation vs window-stretching: the
    // natural window never expands to "cover" the pinned column. Tested at three
    // positions of the pinned column relative to the natural window.
    const lefts = uniformLefts(60, 150);
    const noPin = computeColumnAssignments(lefts, 60, 3000, 900, 2, null, true, true);
    const leftPin = computeColumnAssignments(lefts, 60, 3000, 900, 2, 0, true, true);
    const rightPin = computeColumnAssignments(lefts, 60, 3000, 900, 2, 59, true, true);
    const inPin = computeColumnAssignments(lefts, 60, 3000, 900, 2, 22, true, true);

    const naturalCount = noPin.columnWindowEnd - noPin.columnWindowStart;
    expect(leftPin.columnWindowEnd - leftPin.columnWindowStart).toBe(naturalCount);
    expect(rightPin.columnWindowEnd - rightPin.columnWindowStart).toBe(naturalCount);
    expect(inPin.columnWindowEnd - inPin.columnWindowStart).toBe(naturalCount);
  });
});

describe('computeColumnAssignments — width-invariant: spacers + visible widths sum to totalWidth (Test 5)', () => {
  /** Sum `widths[i]` for `i ∈ [start, end)` from a cumulative-lefts array. */
  const visibleSum = (lefts: ReadonlyArray<number>, start: number, end: number) =>
    (lefts[end] ?? 0) - (lefts[start] ?? 0);

  it('no-island layout: leftSpacerPx + visibleColumnWidths + rightSpacerPx === totalWidth', () => {
    const lefts = uniformLefts(60, 150);
    const cases: Array<[number, number, number]> = [
      [0, 900, 2],
      [600, 900, 2],
      [3000, 900, 2],
      [7500, 900, 2],
      [9000, 900, 0],
      // scroll past total: also valid.
      [12000, 900, 2],
    ];
    for (const [scrollLeft, viewportWidth, overscan] of cases) {
      const r = computeColumnAssignments(lefts, 60, scrollLeft, viewportWidth, overscan, null, true, true);
      const sumVisible = visibleSum(lefts, r.columnWindowStart, r.columnWindowEnd);
      expect(r.leftSpacerPx + sumVisible + r.rightSpacerPx).toBe(r.totalWidth);
      expect(r.totalWidth).toBe(60 * 150);
    }
  });

  it('left-island layout: leftSpacerBeforePinPx + pinIslandWidthPx + midSpacerPx + visibleWindow + rightSpacerPx === totalWidth', () => {
    const lefts = uniformLefts(60, 150);
    const r = computeColumnAssignments(lefts, 60, 3000, 900, 2, 0, true, true);
    const sumVisible = visibleSum(lefts, r.columnWindowStart, r.columnWindowEnd);
    expect(
      r.leftSpacerBeforePinPx + r.pinIslandWidthPx + r.midSpacerPx + sumVisible + r.rightSpacerPx
    ).toBe(r.totalWidth);
  });

  it('right-island layout: leftSpacerPx + visibleWindow + midSpacerPx + pinIslandWidthPx + rightSpacerAfterPinPx === totalWidth', () => {
    const lefts = uniformLefts(60, 150);
    const r = computeColumnAssignments(lefts, 60, 750, 900, 2, 30, true, true);
    const sumVisible = visibleSum(lefts, r.columnWindowStart, r.columnWindowEnd);
    expect(
      r.leftSpacerPx + sumVisible + r.midSpacerPx + r.pinIslandWidthPx + r.rightSpacerAfterPinPx
    ).toBe(r.totalWidth);
  });

  it('disabled / threshold-not-met returns degenerate full window with zero spacers', () => {
    const lefts = uniformLefts(60, 150);
    const disabled = computeColumnAssignments(lefts, 60, 3000, 900, 2, null, false, true);
    const noThreshold = computeColumnAssignments(lefts, 60, 3000, 900, 2, null, true, false);
    for (const r of [disabled, noThreshold]) {
      expect(r.columnWindowStart).toBe(0);
      expect(r.columnWindowEnd).toBe(60);
      expect(r.leftSpacerPx).toBe(0);
      expect(r.rightSpacerPx).toBe(0);
      expect(r.pinnedColumnIndex).toBeNull();
    }
  });

  it('viewport wider than total content: window covers everything; right spacer is 0', () => {
    const lefts = uniformLefts(5, 100); // total = 500
    const r = computeColumnAssignments(lefts, 5, 0, 1000, 2, null, true, true);
    expect(r.columnWindowStart).toBe(0);
    expect(r.columnWindowEnd).toBe(5);
    expect(r.leftSpacerPx).toBe(0);
    expect(r.rightSpacerPx).toBe(0);
  });

  it('single column wider than viewport: window covers that column; invariant holds', () => {
    const lefts = [0, 2000, 2300]; // col 0 is 2000px; col 1 is 300px; viewport 500
    const r = computeColumnAssignments(lefts, 2, 0, 500, 2, null, true, true);
    const sumVisible = visibleSum(lefts, r.columnWindowStart, r.columnWindowEnd);
    expect(r.leftSpacerPx + sumVisible + r.rightSpacerPx).toBe(r.totalWidth);
  });
});

// ---------------------------------------------------------------------------
// React hook — `useColumnWindow.ensureColumnWindowCoversCell` (Test 4)
// ---------------------------------------------------------------------------

/**
 * Test harness — exposes the hook's `ensureColumnWindowCoversCell` plus its
 * current window result through a ref so the test can drive it imperatively
 * after the mount. Mirrors the testing pattern used by `useVirtualRowPool`'s
 * tests.
 */
function makeHookHarness(initial: {
  scrollLeft: number;
  viewportWidth: number;
  columnCount: number;
  columnWidth: number;
  enabled: boolean;
  thresholdMet: boolean;
}) {
  const state = { scrollLeft: initial.scrollLeft };
  const cumulativeColumnLefts = uniformLefts(initial.columnCount, initial.columnWidth);
  const columnIdsByIndex = Array.from({ length: initial.columnCount }, (_, i) => `col${i}`);
  const indexById = new Map<string, number>();
  columnIdsByIndex.forEach((id, i) => indexById.set(id, i));

  const apiRef: { current: ReturnType<typeof useColumnWindow> | null } = { current: null };

  function Harness() {
    const result = useColumnWindow({
      columnCount: initial.columnCount,
      cumulativeColumnLefts,
      getScrollLeft: () => state.scrollLeft,
      setScrollLeft: (px: number) => {
        state.scrollLeft = px;
      },
      getViewportWidth: () => initial.viewportWidth,
      overscan: 2,
      enabled: initial.enabled,
      thresholdMet: initial.thresholdMet,
      columnIdToIndex: (id: string) => indexById.get(id) ?? null,
    });
    apiRef.current = result;
    return null;
  }

  return { Harness, state, apiRef, columnIdsByIndex };
}

describe('ensureColumnWindowCoversCell — sets scrollLeft and expands window when target is outside (Test 4)', () => {
  it('out-of-window target: sets scrollLeft so target is fully visible; next snapshot includes it', () => {
    const { Harness, state, apiRef } = makeHookHarness({
      scrollLeft: 0,
      viewportWidth: 900,
      columnCount: 60,
      columnWidth: 150,
      enabled: true,
      thresholdMet: true,
    });
    render(React.createElement(Harness));
    expect(apiRef.current).not.toBeNull();
    // Initial window covers [0, 6+overscan); target col15 is outside.
    expect(apiRef.current!.columnWindowStart).toBe(0);
    // Snapshot the start; after the call it must shift to cover col15.
    act(() => {
      apiRef.current!.ensureColumnWindowCoversCell(0, 'col15');
    });
    // The hook synchronously mutated scrollLeft via the writer; verify.
    expect(state.scrollLeft).toBeGreaterThan(0);
    const col15Left = 15 * 150;
    const col15Right = col15Left + 150;
    // The new scrollLeft must place col15 fully inside the viewport.
    expect(state.scrollLeft).toBeLessThanOrEqual(col15Left);
    expect(state.scrollLeft + 900).toBeGreaterThanOrEqual(col15Right);
    // After the next render, the natural window must include col15.
    expect(apiRef.current!.columnWindowStart).toBeLessThanOrEqual(15);
    expect(apiRef.current!.columnWindowEnd).toBeGreaterThan(15);
  });

  it('in-window target: scrollLeft is unchanged and the call is an observable no-op', () => {
    const { Harness, state, apiRef } = makeHookHarness({
      scrollLeft: 0,
      viewportWidth: 900,
      columnCount: 60,
      columnWidth: 150,
      enabled: true,
      thresholdMet: true,
    });
    render(React.createElement(Harness));
    const before = state.scrollLeft;
    const windowStartBefore = apiRef.current!.columnWindowStart;
    const windowEndBefore = apiRef.current!.columnWindowEnd;
    // col3 is inside the initial natural window.
    act(() => {
      apiRef.current!.ensureColumnWindowCoversCell(0, 'col3');
    });
    expect(state.scrollLeft).toBe(before);
    expect(apiRef.current!.columnWindowStart).toBe(windowStartBefore);
    expect(apiRef.current!.columnWindowEnd).toBe(windowEndBefore);
  });

  it('disabled or threshold-not-met: call is a no-op regardless of target', () => {
    const { Harness, state, apiRef } = makeHookHarness({
      scrollLeft: 0,
      viewportWidth: 900,
      columnCount: 60,
      columnWidth: 150,
      enabled: false,
      thresholdMet: true,
    });
    render(React.createElement(Harness));
    const before = state.scrollLeft;
    act(() => {
      apiRef.current!.ensureColumnWindowCoversCell(0, 'col30');
    });
    // Disabled mode: scrollLeft is never mutated.
    expect(state.scrollLeft).toBe(before);
  });

  it('unknown columnId: call is a no-op', () => {
    const { Harness, state, apiRef } = makeHookHarness({
      scrollLeft: 0,
      viewportWidth: 900,
      columnCount: 60,
      columnWidth: 150,
      enabled: true,
      thresholdMet: true,
    });
    render(React.createElement(Harness));
    const before = state.scrollLeft;
    act(() => {
      apiRef.current!.ensureColumnWindowCoversCell(0, 'colDOES_NOT_EXIST');
    });
    expect(state.scrollLeft).toBe(before);
  });
});

describe('registerRowElement — an unassigned slot is parked', () => {
  it('a slot left at its old column x is moved off and zeroed, so it adds no scroll width', () => {
    const { Harness, apiRef } = makeHookHarness({
      scrollLeft: 0,
      viewportWidth: 900,
      columnCount: 60,
      columnWidth: 150,
      enabled: true,
      thresholdMet: true,
    });
    render(React.createElement(Harness));
    const slots = apiRef.current!.slotAssignments;
    // The pool's spare (island) slot is unassigned without a pinned column: -1.
    const row = document.createElement('div');
    const unassigned = slots.indexOf(-1);
    expect(unassigned).toBeGreaterThanOrEqual(0);
    for (let s = 0; s < slots.length; s++) {
      const el = document.createElement('div');
      el.setAttribute('data-slot-index', String(s));
      // Stale geometry from a previous assignment.
      el.style.transform = 'translateX(4000px)';
      el.style.width = '150px';
      row.appendChild(el);
    }
    act(() => {
      apiRef.current!.registerRowElement(0, row);
    });
    const parked = row.querySelector(`[data-slot-index="${unassigned}"]`) as HTMLElement;
    expect(parked.style.visibility).toBe('hidden');
    expect(parked.style.transform).toBe('translateX(-9999px)');
    expect(parked.style.width).toBe('0px');
  });
});
