import { describe, it, expect } from 'vitest';
import React, { useRef } from 'react';
import { render } from '@testing-library/react';
import { useVirtualization } from '@gridforge/react-core';

/**
 * The virtual body spacer must measure the ROWS, nothing else.
 *
 * `totalRowSize` sizes `.gf-virtualized-body` in every virtualized layout
 * (`UnifiedScrollLayout` once, `PinnedPaneLayout` per pane). In all of them the
 * header is a separate sibling that already occupies its own height inside the
 * same scroll container, so a `headerHeight + rows` total counted the header
 * twice and left exactly `headerHeight` px of blank space under the last row —
 * one phantom row, because the default header height equals the default row
 * height. Measured live on 1,000 rows before the fix: body 40,040 px for
 * 40,000 px of rows, with row 0 at `translateY(0px)` flush against the header,
 * i.e. the whole surplus was trailing.
 */

function readTotalRowSize(config: {
  enabled?: boolean;
  rowHeight?: number;
  headerHeight?: number;
}): number {
  let captured = -1;
  function Harness(): React.ReactElement {
    const ref = useRef<HTMLDivElement>(null);
    const { totalRowSize } = useVirtualization({
      config: { ...config, rowCount: 1000 },
      containerRef: ref,
      rowCount: 1000,
    });
    captured = totalRowSize;
    return <div ref={ref} />;
  }
  render(<Harness />);
  return captured;
}

describe('useVirtualization totalRowSize', () => {
  it('equals rowCount × rowHeight — the header is NOT included', () => {
    expect(readTotalRowSize({ rowHeight: 40, headerHeight: 40 })).toBe(1000 * 40);
  });

  it('does not move when only the header height changes', () => {
    // The load-bearing assertion: under the old `headerHeight + rows` formula these
    // two differed by 60px, which is precisely the trailing-gap defect. A test that
    // only checked the default 40/40 case would have passed before the fix too,
    // because 40 + 1000×40 ≠ 1000×40 is the only thing it could catch — this pair
    // pins the shape of the formula, not one arithmetic result.
    const a = readTotalRowSize({ rowHeight: 32, headerHeight: 32 });
    const b = readTotalRowSize({ rowHeight: 32, headerHeight: 92 });
    expect(a).toBe(1000 * 32);
    expect(b).toBe(a);
  });

  it('is zero when virtualization is disabled', () => {
    expect(readTotalRowSize({ enabled: false, rowHeight: 40, headerHeight: 40 })).toBe(0);
  });
});

/**
 * `totalRowSize` must follow the `rowCount` argument (the grid passes the
 * FILTERED display count).
 */
type VConfig = Parameters<typeof useVirtualization>[0]['config'];

function trackTotalRowSize(config: VConfig, firstRowCount: number) {
  const captured: Array<{ rowCount: number; total: number }> = [];
  function Harness({ rowCount }: { rowCount: number }): React.ReactElement {
    const ref = useRef<HTMLDivElement>(null);
    const { totalRowSize } = useVirtualization({ config, containerRef: ref, rowCount });
    captured.push({ rowCount, total: totalRowSize });
    return <div ref={ref} />;
  }
  const utils = render(<Harness rowCount={firstRowCount} />);
  return {
    rerenderWith: (rowCount: number) => utils.rerender(<Harness rowCount={rowCount} />),
    /** totalRowSize on the FIRST render that saw `rowCount`. */
    firstFor: (rowCount: number) => captured.find((c) => c.rowCount === rowCount)?.total,
    last: () => captured[captured.length - 1]?.total,
  };
}

describe('useVirtualization totalRowSize follows the rowCount argument', () => {
  // Contract guard (passes before the fix).
  it('useVirtualization sizes from the rowCount argument when config.rowCount is absent', () => {
    const h = trackTotalRowSize({ rowHeight: 40 }, 1000);
    expect(h.last()).toBe(40000);
    h.rerenderWith(10);
    expect(h.last()).toBe(400);
  });

  // Pinned to the status quo for `virtualization.rowCount`.
  it('useVirtualization explicit config.rowCount still wins', () => {
    const h = trackTotalRowSize({ rowHeight: 40, rowCount: 1000 }, 10);
    expect(h.last()).toBe(40000);
  });

  it('useVirtualization dynamic mode: totalRowSize follows a row-count drop without a new measurement', () => {
    const h = trackTotalRowSize({ rowHeight: 40, enableDynamicRowHeight: true }, 1000);
    expect(h.last()).toBe(40000);
    h.rerenderWith(10);
    expect(h.firstFor(10)).toBe(400);
  });
});
