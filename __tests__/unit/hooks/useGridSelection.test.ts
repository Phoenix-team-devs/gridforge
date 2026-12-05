import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useGridSelection, type GridCellRangeSlot } from '@gridforge/react-core';
import type { RangeSelection } from '@gridforge/react-core';

describe('useGridSelection', () => {
  it('focusCell still updates focused cell when selection is disabled', () => {
    const { result } = renderHook(() =>
      useGridSelection({ config: { cell: 'none', row: 'none' } })
    );
    act(() => {
      result.current.focusCell(1, 'col1');
    });
    expect(result.current.getFocusedCell()).toEqual({ rowIndex: 1, columnId: 'col1', colIdx: undefined });
  });

  it('focusCell updates focused cell when config.enabled', () => {
    const { result } = renderHook(() =>
      useGridSelection({ config: { cell: 'single', row: 'none' } })
    );
    act(() => {
      result.current.focusCell(2, 'col2', 2);
    });
    expect(result.current.getFocusedCell()).toEqual({
      rowIndex: 2,
      columnId: 'col2',
      colIdx: 2,
    });
  });

  it('getSelectedCells returns focused cell when no range', () => {
    const { result } = renderHook(() =>
      useGridSelection({ config: { cell: 'single', row: 'none' } })
    );
    act(() => {
      result.current.focusCell(1, 'col1');
    });
    const cells = result.current.getSelectedCells();
    expect(cells).toHaveLength(1);
    expect(cells[0]).toEqual({ rowIndex: 1, columnId: 'col1', colIdx: undefined });
  });

  // The range cases (start / update, rectangle, isCellInRange, clear, the non-`multi` no-op)
  // moved to `@gridforge/react-pro`'s tests.

  it('row selection supports setRowRangeSelection (checkbox-backed)', () => {
    // Same intent as the old `selectRowRange(1, 3, false)` case: an inclusive
    // range fill from a header/shift gesture. Renamed to `setRowRangeSelection`
    // with an explicit mode —
    // `'replace'` is the exact equivalent of the removed `keepExisting = false`.
    // With no translation getters injected the hook is an identity passthrough,
    // so the stored RAW keys equal the DISPLAY positions.
    const { result } = renderHook(() =>
      useGridSelection({ config: { cell: 'single', row: 'multi' } })
    );
    act(() => {
      result.current.setRowRangeSelection(1, 3, 'replace');
    });
    expect(result.current.selectedRowKeys.has(1)).toBe(true);
    expect(result.current.selectedRowKeys.has(2)).toBe(true);
    expect(result.current.selectedRowKeys.has(3)).toBe(true);
    expect(result.current.selectedRowKeys.size).toBe(3);
  });

  /**
   * Direct guard on the mechanism behind a duplicate-copy
   * bug: the LENIENT DISPLAY→RAW helper returns its
   * input unchanged for an out-of-range display index, so an out-of-domain
   * entry resolved onto an unrelated raw row. The selection boundary must use
   * the STRICT helper and treat `-1` as "no such row" rather than falling
   * through to a passthrough lookup.
   *
   * Fixture: 3 visible rows out of 5 raw rows — display 0,1,2 → raw 0,2,4.
   */
  describe('identity-keyed row selection', () => {
    const DISPLAY_TO_RAW = [0, 2, 4];
    const RAW_TO_DISPLAY = new Map<number, number>([
      [0, 0],
      [2, 1],
      [4, 2],
    ]);
    const translators = {
      displayRowIndexToRawStrict: (displayIdx: number) => DISPLAY_TO_RAW[displayIdx] ?? -1,
      getRawToDisplay: () => RAW_TO_DISPLAY,
    };

    it('isRowSelected rejects out-of-domain display indices', () => {
      const { result } = renderHook(() =>
        useGridSelection({ config: { cell: 'single', row: 'multi' }, ...translators })
      );
      act(() => {
        result.current.setRowRangeSelection(0, 2, 'replace');
      });
      // Stored in RAW space — the records behind the 3 visible positions.
      expect(Array.from(result.current.selectedRowKeys).sort((a, b) => a - b)).toEqual([0, 2, 4]);
      // In-domain display indices read back true...
      expect(result.current.isRowSelected(0)).toBe(true);
      expect(result.current.isRowSelected(1)).toBe(true);
      expect(result.current.isRowSelected(2)).toBe(true);
      // ...and every out-of-domain index is false, NOT a passthrough hit on the
      // same-numbered raw key. Display 4 would have hit raw key 4 under the
      // lenient helper — that is the duplication mechanism.
      expect(result.current.isRowSelected(3)).toBe(false);
      expect(result.current.isRowSelected(4)).toBe(false);
      expect(result.current.isRowSelected(-1)).toBe(false);
    });

    it('setRowRangeSelection skips display positions with no row', () => {
      const { result } = renderHook(() =>
        useGridSelection({ config: { cell: 'single', row: 'multi' }, ...translators })
      );
      act(() => {
        // Over-long range: positions 3..5 do not exist under the filter.
        result.current.setRowRangeSelection(0, 5, 'replace');
      });
      expect(Array.from(result.current.selectedRowKeys).sort((a, b) => a - b)).toEqual([0, 2, 4]);
    });

    it("mode 'add' keeps preserved off-screen keys; 'remove' drops only the named range", () => {
      const { result } = renderHook(() =>
        useGridSelection({ config: { cell: 'single', row: 'multi' }, ...translators })
      );
      act(() => {
        result.current.setRowRangeSelection(0, 0, 'replace');
      });
      act(() => {
        result.current.setRowRangeSelection(1, 2, 'add');
      });
      expect(Array.from(result.current.selectedRowKeys).sort((a, b) => a - b)).toEqual([0, 2, 4]);
      act(() => {
        result.current.setRowRangeSelection(1, 2, 'remove');
      });
      expect(Array.from(result.current.selectedRowKeys)).toEqual([0]);
    });

    it('getRowSelectionAnchor returns the anchor DISPLAY position, or null when filtered out', () => {
      // Anchor on display 1 → RAW 2, which IS in the map.
      const { result, rerender } = renderHook(
        (props: { visible: boolean }) =>
          useGridSelection({
            config: { cell: 'single', row: 'multi' },
            displayRowIndexToRawStrict: translators.displayRowIndexToRawStrict,
            getRawToDisplay: () => (props.visible ? RAW_TO_DISPLAY : new Map<number, number>()),
          }),
        { initialProps: { visible: true } }
      );
      act(() => {
        result.current.toggleRow(1);
      });
      expect(result.current.getRowSelectionAnchor()).toBe(1);
      // Row model changes so the anchored record is no longer visible.
      rerender({ visible: false });
      expect(result.current.getRowSelectionAnchor()).toBeNull();
    });

    it('isRowSelected is false under row: none regardless of stored keys', () => {
      const { result } = renderHook(() =>
        useGridSelection({ config: { cell: 'single', row: 'none' }, ...translators })
      );
      act(() => {
        result.current.setRowRangeSelection(0, 2, 'replace');
      });
      expect(result.current.isRowSelected(0)).toBe(false);
    });
  });
});

// The range lives in the module's slot; `useGridSelection` reads
// it and forwards the range commands to it.
describe('T51 useGridSelection delegates the range to its slot', () => {
  const RANGE: RangeSelection = { startRow: 1, startCol: 1, endRow: 2, endCol: 2 };
  function makeSlot(over: Partial<GridCellRangeSlot> = {}): GridCellRangeSlot {
    return {
      rangeSelection: RANGE,
      isSelecting: true,
      getRangeSelection: vi.fn(() => RANGE),
      clearRange: vi.fn(),
      endRangeSelection: vi.fn(),
      ...over,
    };
  }

  it('state and range commands come from the slot', () => {
    const slot = makeSlot();
    const { result } = renderHook(() =>
      useGridSelection({ config: { cell: 'multi', row: 'multi' }, range: slot })
    );
    expect(result.current.rangeSelection).toBe(RANGE);
    expect(result.current.isSelecting).toBe(true);
    expect(result.current.endRangeSelection).toBe(slot.endRangeSelection);
    // The range writers are the module's own, not engine commands.
    for (const k of ['startRangeSelection', 'updateRangeSelection', 'setCellRangeRectangle']) {
      expect(k in result.current, k).toBe(false);
    }
  });

  it('clearSelection calls clearRange once', () => {
    const slot = makeSlot();
    const { result } = renderHook(() =>
      useGridSelection({ config: { cell: 'multi', row: 'multi' }, range: slot })
    );
    act(() => {
      result.current.clearSelection();
    });
    expect(slot.clearRange).toHaveBeenCalledTimes(1);
  });

  for (const [name, run] of [
    ['selectRow', (r: ReturnType<typeof useGridSelection>) => r.selectRow(0)],
    ['toggleRow', (r: ReturnType<typeof useGridSelection>) => r.toggleRow(0)],
    [
      'setRowRangeSelection',
      (r: ReturnType<typeof useGridSelection>) => r.setRowRangeSelection(0, 2, 'replace'),
    ],
  ] as const) {
    it(`${name} calls endRangeSelection once`, () => {
      const slot = makeSlot();
      const { result } = renderHook(() =>
        useGridSelection({ config: { cell: 'multi', row: 'multi' }, range: slot })
      );
      act(() => {
        run(result.current);
      });
      expect(slot.endRangeSelection).toHaveBeenCalledTimes(1);
      expect(slot.clearRange).not.toHaveBeenCalled();
    });
  }

  it('isCellInRange and getSelectedCells read getRangeSelection', () => {
    const slot = makeSlot();
    const { result } = renderHook(() =>
      useGridSelection({ config: { cell: 'multi', row: 'none' }, range: slot })
    );
    expect(result.current.isCellInRange(1, 1)).toBe(true);
    expect(result.current.isCellInRange(2, 2)).toBe(true);
    expect(result.current.isCellInRange(0, 1)).toBe(false);
    expect(result.current.isCellInRange(3, 2)).toBe(false);
    expect(slot.getRangeSelection).toHaveBeenCalled();
    (slot.getRangeSelection as ReturnType<typeof vi.fn>).mockClear();
    // No column ids are known to the hook; it reports the 2x2 rectangle by index.
    expect(result.current.getSelectedCells()).toHaveLength(4);
    expect(slot.getRangeSelection).toHaveBeenCalled();
  });

  it('a new slot object with the same functions and a new range keeps the helpers’ identities', () => {
    const slot = makeSlot();
    // One config object for every render: the helpers key on it too.
    const config = { cell: 'multi', row: 'multi' } as const;
    const { result, rerender } = renderHook(
      ({ range }: { range: GridCellRangeSlot }) => useGridSelection({ config, range }),
      { initialProps: { range: slot } }
    );
    const first = result.current;
    const next: GridCellRangeSlot = {
      ...slot,
      rangeSelection: { startRow: 0, startCol: 0, endRow: 4, endCol: 3 },
      isSelecting: false,
    };
    rerender({ range: next });
    expect(result.current.rangeSelection).toBe(next.rangeSelection);
    for (const k of [
      'isCellInRange',
      'getSelectedCells',
      'clearSelection',
      'selectRow',
      'toggleRow',
      'setRowRangeSelection',
    ] as const) {
      expect(result.current[k], k).toBe(first[k]);
    }
  });

  it('without a slot: no range, no-op end, focused cell as the selection, no setters or writers', () => {
    const { result } = renderHook(() =>
      useGridSelection({ config: { cell: 'multi', row: 'multi' } })
    );
    act(() => {
      result.current.focusCell(1, 'col1', 1);
    });
    act(() => {
      result.current.endRangeSelection();
      result.current.clearSelection();
      result.current.selectRow(0);
    });
    expect(result.current.rangeSelection).toBeNull();
    expect(result.current.isSelecting).toBe(false);
    expect(result.current.isCellInRange(0, 0)).toBe(false);
    expect(result.current.isCellInRange(1, 1)).toBe(false);
    expect(result.current.getSelectedCells()).toEqual([
      { rowIndex: 1, columnId: 'col1', colIdx: 1 },
    ]);
    expect('setRangeSelection' in result.current).toBe(false);
    expect('setIsSelecting' in result.current).toBe(false);
    for (const k of ['startRangeSelection', 'updateRangeSelection', 'setCellRangeRectangle']) {
      expect(k in result.current, k).toBe(false);
    }
  });
});
