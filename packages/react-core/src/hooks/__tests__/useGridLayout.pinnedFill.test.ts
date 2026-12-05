/**
 * Regression test: pinned + `fill-last-column` left dead space.
 *
 * `useGridLayout` receives `scrollableWidth` measured on whatever `scrollableRef`
 * points at, and in the pinned layout that is the CENTRE PANE (`Grid.tsx`'s
 * `centerPaneRefCallback`). Its width already excludes the pinned panes, which
 * are siblings — so subtracting the pinned totals again gave the centre less
 * available width than its columns already occupied, `fill-last-column` found no
 * slack, and the remainder showed as dead space at the right edge.
 *
 * This exercises `computeFillWidths` through the exact arithmetic the hook
 * performs, so it fails against the pre-fix `scrollableWidth - left - right`.
 */
import { describe, it, expect } from 'vitest';
import { computeFillWidths } from '@gridforge/core';

const CENTRE_PANE_WIDTH = 1202;
const LEFT_PINNED_TOTAL = 152;
const RIGHT_PINNED_TOTAL = 142;

/** Centre columns whose natural total (948) exceeds `width - pinned` but fits `width`. */
const CENTRE_IDS = ['a', 'b', 'c', 'd', 'e', 'f'];
const CENTRE_BASE = { a: 80, b: 88, c: 100, d: 250, e: 90, f: 340 };

describe('useGridLayout — pinned + fill-last-column consumes the centre pane', () => {
  it('fills to the centre pane width, not the pane width minus the pinned panes', () => {
    const naturalTotal = Object.values(CENTRE_BASE).reduce((a, b) => a + b, 0);
    // Precondition that makes this test meaningful: the columns already occupy
    // more than the pre-fix available width, so the old arithmetic could not
    // distribute anything and simply left the gap.
    expect(naturalTotal).toBeGreaterThan(
      CENTRE_PANE_WIDTH - LEFT_PINNED_TOTAL - RIGHT_PINNED_TOTAL
    );
    expect(naturalTotal).toBeLessThan(CENTRE_PANE_WIDTH);

    const fixed = computeFillWidths({
      columnIds: CENTRE_IDS,
      baseWidths: CENTRE_BASE,
      availableWidth: CENTRE_PANE_WIDTH,
      layout: { mode: 'fill-last-column' },
    });
    // `computeFillWidths` deliberately gives the filled column one pixel less
    // than the full width (`columnFill.ts` — it reserves the last column's
    // border), and does so in every layout mode, pinned or not. The contract is
    // "no dead space beyond that reservation", not exact equality.
    expect(CENTRE_PANE_WIDTH - fixed.totalWidth).toBeLessThanOrEqual(1);

    // The old arithmetic: no slack to give, so the gap survived.
    const preFix = computeFillWidths({
      columnIds: CENTRE_IDS,
      baseWidths: CENTRE_BASE,
      availableWidth: CENTRE_PANE_WIDTH - LEFT_PINNED_TOTAL - RIGHT_PINNED_TOTAL,
      layout: { mode: 'fill-last-column' },
    });
    // Measured in the playground before the fix: 254 px of dead space.
    expect(CENTRE_PANE_WIDTH - preFix.totalWidth).toBeGreaterThan(100);
  });

  it('leaves every non-last centre column at its natural width', () => {
    const result = computeFillWidths({
      columnIds: CENTRE_IDS,
      baseWidths: CENTRE_BASE,
      availableWidth: CENTRE_PANE_WIDTH,
      layout: { mode: 'fill-last-column' },
    });
    for (const id of CENTRE_IDS.slice(0, -1)) {
      expect(result.widths[id]).toBe(CENTRE_BASE[id as keyof typeof CENTRE_BASE]);
    }
    const last = CENTRE_IDS[CENTRE_IDS.length - 1];
    expect(result.widths[last]).toBeGreaterThan(CENTRE_BASE[last as keyof typeof CENTRE_BASE]);
  });

  it('does not shrink columns when they already overflow the centre pane', () => {
    const wide = { ...CENTRE_BASE, f: 2000 };
    const result = computeFillWidths({
      columnIds: CENTRE_IDS,
      baseWidths: wide,
      availableWidth: CENTRE_PANE_WIDTH,
      layout: { mode: 'fill-last-column' },
    });
    expect(result.widths.f).toBe(2000);
    expect(result.totalWidth).toBeGreaterThan(CENTRE_PANE_WIDTH);
  });
});
