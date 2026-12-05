import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useGridNavigation } from '@gridforge/react-core';

const columns = [
  { id: 'a', accessorKey: 'a' },
  { id: 'b', accessorKey: 'b' },
  { id: 'c', accessorKey: 'c' },
];

describe('useGridNavigation', () => {
  it('getNextCellPosition returns next cell down', () => {
    const { result } = renderHook(() =>
      useGridNavigation({ columns, rowCount: 5 })
    );
    const next = result.current.getNextCellPosition(0, 0, 'down');
    expect(next).toEqual({ row: 1, col: 0 });
  });

  it('getNextCellPosition returns next cell up', () => {
    const { result } = renderHook(() =>
      useGridNavigation({ columns, rowCount: 5 })
    );
    const next = result.current.getNextCellPosition(1, 0, 'up');
    expect(next).toEqual({ row: 0, col: 0 });
  });

  it('getNextCellPosition returns next cell right', () => {
    const { result } = renderHook(() =>
      useGridNavigation({ columns, rowCount: 5 })
    );
    const next = result.current.getNextCellPosition(0, 0, 'right');
    expect(next).toEqual({ row: 0, col: 1 });
  });

  it('getNextCellPosition returns next cell left', () => {
    const { result } = renderHook(() =>
      useGridNavigation({ columns, rowCount: 5 })
    );
    const next = result.current.getNextCellPosition(0, 1, 'left');
    expect(next).toEqual({ row: 0, col: 0 });
  });

  it('getNextCellPosition returns null when at top and going up', () => {
    const { result } = renderHook(() =>
      useGridNavigation({ columns, rowCount: 5 })
    );
    const next = result.current.getNextCellPosition(0, 0, 'up');
    expect(next).toBeNull();
  });

  it('getNextCellPosition clamps at last row when going down', () => {
    const { result } = renderHook(() =>
      useGridNavigation({ columns, rowCount: 3 })
    );
    const next = result.current.getNextCellPosition(2, 0, 'down');
    expect(next).toBeNull();
  });

  it('navigate calls onNavigate with next position when config.enabled', () => {
    const onNavigate = vi.fn();
    const { result } = renderHook(() =>
      useGridNavigation({
        columns,
        rowCount: 5,
        config: { enabled: true },
      })
    );
    result.current.navigate(0, 0, 'down', onNavigate);
    expect(onNavigate).toHaveBeenCalledWith(1, 'a');
  });

  it('navigate calls onNavigate when config is undefined (enabled by default)', () => {
    const onNavigate = vi.fn();
    const { result } = renderHook(() =>
      useGridNavigation({ columns, rowCount: 5 })
    );
    result.current.navigate(0, 0, 'down', onNavigate);
    expect(onNavigate).toHaveBeenCalledWith(1, 'a');
  });

  it('navigate does not call onNavigate when config.enabled is false', () => {
    const onNavigate = vi.fn();
    const { result } = renderHook(() =>
      useGridNavigation({
        columns,
        rowCount: 5,
        config: { enabled: false },
      })
    );
    result.current.navigate(0, 0, 'down', onNavigate);
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it('getNextCellPosition returns null when at first col and going left (stay default)', () => {
    const { result } = renderHook(() => useGridNavigation({ columns, rowCount: 5 }));
    const next = result.current.getNextCellPosition(0, 0, 'left');
    expect(next).toBeNull();
  });

  it('getNextCellPosition returns null when at last col and going right (stay default)', () => {
    const { result } = renderHook(() => useGridNavigation({ columns, rowCount: 5 }));
    const next = result.current.getNextCellPosition(0, 2, 'right');
    expect(next).toBeNull();
  });

  describe('arrowKeyBehavior', () => {
    it('default is stay: boundaries do not wrap', () => {
      const { result } = renderHook(() => useGridNavigation({ columns, rowCount: 3 }));
      expect(result.current.getNextCellPosition(0, 0, 'up')).toBeNull();
      expect(result.current.getNextCellPosition(2, 0, 'down')).toBeNull();
      expect(result.current.getNextCellPosition(0, 0, 'left')).toBeNull();
      expect(result.current.getNextCellPosition(0, 2, 'right')).toBeNull();
    });

    it("arrowKeyBehavior stay: explicit stay at boundaries", () => {
      const { result } = renderHook(() =>
        useGridNavigation({ columns, rowCount: 3, config: { arrowKeyBehavior: 'stay' } })
      );
      expect(result.current.getNextCellPosition(0, 2, 'right')).toBeNull();
      expect(result.current.getNextCellPosition(0, 0, 'left')).toBeNull();
      expect(result.current.getNextCellPosition(0, 0, 'up')).toBeNull();
      expect(result.current.getNextCellPosition(2, 0, 'down')).toBeNull();
    });

    it("arrowKeyBehavior wrap: ArrowRight at last col wraps to first col in same row", () => {
      const onNavigate = vi.fn();
      const { result } = renderHook(() =>
        useGridNavigation({ columns, rowCount: 3, config: { arrowKeyBehavior: 'wrap' } })
      );
      result.current.navigate(0, 2, 'right', onNavigate);
      expect(onNavigate).toHaveBeenCalledWith(0, 'a');
    });

    it("arrowKeyBehavior wrap: ArrowLeft at first col wraps to last col in same row", () => {
      const onNavigate = vi.fn();
      const { result } = renderHook(() =>
        useGridNavigation({ columns, rowCount: 3, config: { arrowKeyBehavior: 'wrap' } })
      );
      result.current.navigate(0, 0, 'left', onNavigate);
      expect(onNavigate).toHaveBeenCalledWith(0, 'c');
    });

    it("arrowKeyBehavior wrap: ArrowDown at last row wraps to first row in same column", () => {
      const onNavigate = vi.fn();
      const { result } = renderHook(() =>
        useGridNavigation({ columns, rowCount: 3, config: { arrowKeyBehavior: 'wrap' } })
      );
      result.current.navigate(2, 0, 'down', onNavigate);
      expect(onNavigate).toHaveBeenCalledWith(0, 'a');
    });

    it("arrowKeyBehavior wrap: ArrowUp at first row wraps to last row in same column", () => {
      const onNavigate = vi.fn();
      const { result } = renderHook(() =>
        useGridNavigation({ columns, rowCount: 3, config: { arrowKeyBehavior: 'wrap' } })
      );
      result.current.navigate(0, 0, 'up', onNavigate);
      expect(onNavigate).toHaveBeenCalledWith(2, 'a');
    });

    it("arrowKeyBehavior wrap with skipNonEditable: wraps to first/last reachable editable", () => {
      const isCellEditable = (rowIndex: number, colId: string) => colId === 'b';
      const onNavigate = vi.fn();
      const { result } = renderHook(() =>
        useGridNavigation({
          columns,
          rowCount: 3,
          config: { arrowKeyBehavior: 'wrap', skipNonEditable: true },
          isCellEditable,
        })
      );
      result.current.navigate(0, 2, 'right', onNavigate);
      expect(onNavigate).toHaveBeenCalledWith(0, 'b');
      onNavigate.mockClear();
      result.current.navigate(0, 0, 'left', onNavigate);
      expect(onNavigate).toHaveBeenCalledWith(0, 'b');
    });

    it("arrowKeyBehavior wrap with skipNonEditable false: wraps to first/last positional", () => {
      const onNavigate = vi.fn();
      const { result } = renderHook(() =>
        useGridNavigation({
          columns,
          rowCount: 3,
          config: { arrowKeyBehavior: 'wrap', skipNonEditable: false },
        })
      );
      result.current.navigate(0, 2, 'right', onNavigate);
      expect(onNavigate).toHaveBeenCalledWith(0, 'a');
      onNavigate.mockClear();
      result.current.navigate(0, 0, 'left', onNavigate);
      expect(onNavigate).toHaveBeenCalledWith(0, 'c');
    });
  });

  describe('navigateByEnter / enterEdgeBehavior', () => {
    it('enterEdgeBehavior stay: forward moves down in same column', () => {
      const onNavigate = vi.fn();
      const { result } = renderHook(() =>
        useGridNavigation({ columns, rowCount: 5, config: { enterEdgeBehavior: 'stay' } })
      );
      result.current.navigateByEnter(0, 0, { shift: false }, onNavigate);
      expect(onNavigate).toHaveBeenCalledWith(1, 'a');
    });

    it('enterEdgeBehavior stay: shift moves up in same column', () => {
      const onNavigate = vi.fn();
      const { result } = renderHook(() =>
        useGridNavigation({ columns, rowCount: 5, config: { enterEdgeBehavior: 'stay' } })
      );
      result.current.navigateByEnter(1, 0, { shift: true }, onNavigate);
      expect(onNavigate).toHaveBeenCalledWith(0, 'a');
    });

    it('enterEdgeBehavior stay: at last row forward does not call onNavigate', () => {
      const onNavigate = vi.fn();
      const { result } = renderHook(() =>
        useGridNavigation({ columns, rowCount: 3, config: { enterEdgeBehavior: 'stay' } })
      );
      result.current.navigateByEnter(2, 0, { shift: false }, onNavigate);
      expect(onNavigate).not.toHaveBeenCalled();
    });

    it('enterEdgeBehavior stay: at first row shift does not call onNavigate', () => {
      const onNavigate = vi.fn();
      const { result } = renderHook(() =>
        useGridNavigation({ columns, rowCount: 3, config: { enterEdgeBehavior: 'stay' } })
      );
      result.current.navigateByEnter(0, 0, { shift: true }, onNavigate);
      expect(onNavigate).not.toHaveBeenCalled();
    });

    it('enterEdgeBehavior wrap-next-column: at last row forward wraps to first row of next column', () => {
      const onNavigate = vi.fn();
      const { result } = renderHook(() =>
        useGridNavigation({ columns, rowCount: 3, config: { enterEdgeBehavior: 'wrap-next-column' } })
      );
      result.current.navigateByEnter(2, 0, { shift: false }, onNavigate);
      expect(onNavigate).toHaveBeenCalledWith(0, 'b');
    });

    it('enterEdgeBehavior wrap-next-column: at first row shift wraps to last row of previous column', () => {
      const onNavigate = vi.fn();
      const { result } = renderHook(() =>
        useGridNavigation({ columns, rowCount: 3, config: { enterEdgeBehavior: 'wrap-next-column' } })
      );
      result.current.navigateByEnter(0, 1, { shift: true }, onNavigate);
      expect(onNavigate).toHaveBeenCalledWith(2, 'a');
    });

    it('enterEdgeBehavior wrap-next-column: at last cell in table does not call onNavigate', () => {
      const onNavigate = vi.fn();
      const { result } = renderHook(() =>
        useGridNavigation({ columns, rowCount: 3, config: { enterEdgeBehavior: 'wrap-next-column' } })
      );
      result.current.navigateByEnter(2, 2, { shift: false }, onNavigate);
      expect(onNavigate).not.toHaveBeenCalled();
    });

    it('enterEdgeBehavior default is stay', () => {
      const onNavigate = vi.fn();
      const { result } = renderHook(() => useGridNavigation({ columns, rowCount: 5 }));
      result.current.navigateByEnter(0, 0, { shift: false }, onNavigate);
      expect(onNavigate).toHaveBeenCalledWith(1, 'a');
    });

    it('navigateByEnter does not call onNavigate when config.enabled is false', () => {
      const onNavigate = vi.fn();
      const { result } = renderHook(() =>
        useGridNavigation({ columns, rowCount: 5, config: { enabled: false, enterEdgeBehavior: 'stay' } })
      );
      result.current.navigateByEnter(0, 0, { shift: false }, onNavigate);
      expect(onNavigate).not.toHaveBeenCalled();
    });

    it('skipNonEditable: stay skips non-editable rows', () => {
      const onNavigate = vi.fn();
      const isCellEditable = (rowIndex: number, colId: string) => colId === 'a' && rowIndex === 1;
      const { result } = renderHook(() =>
        useGridNavigation({
          columns,
          rowCount: 5,
          config: { enterEdgeBehavior: 'stay', skipNonEditable: true },
          isCellEditable,
        })
      );
      result.current.navigateByEnter(0, 0, { shift: false }, onNavigate);
      expect(onNavigate).toHaveBeenCalledWith(1, 'a');
      onNavigate.mockClear();
      result.current.navigateByEnter(1, 0, { shift: false }, onNavigate);
      expect(onNavigate).not.toHaveBeenCalled();
    });
  });

  describe('navigateByTab / tabEdgeBehavior', () => {
    it('tabEdgeBehavior default is wrap-next-row', () => {
      const onNavigate = vi.fn();
      const { result } = renderHook(() => useGridNavigation({ columns, rowCount: 5 }));
      result.current.navigateByTab(0, 0, { shift: false }, onNavigate);
      expect(onNavigate).toHaveBeenCalledWith(0, 'b');
    });

    it('tabEdgeBehavior wrap-next-row: forward moves right in row', () => {
      const onNavigate = vi.fn();
      const { result } = renderHook(() =>
        useGridNavigation({ columns, rowCount: 5, config: { tabEdgeBehavior: 'wrap-next-row' } })
      );
      result.current.navigateByTab(0, 0, { shift: false }, onNavigate);
      expect(onNavigate).toHaveBeenCalledWith(0, 'b');
    });

    it('tabEdgeBehavior wrap-next-row: at last col forward moves to first col of next row', () => {
      const onNavigate = vi.fn();
      const { result } = renderHook(() =>
        useGridNavigation({ columns, rowCount: 5, config: { tabEdgeBehavior: 'wrap-next-row' } })
      );
      result.current.navigateByTab(0, 2, { shift: false }, onNavigate);
      expect(onNavigate).toHaveBeenCalledWith(1, 'a');
    });

    it('tabEdgeBehavior wrap-next-row: at last cell in table does not call onNavigate', () => {
      const onNavigate = vi.fn();
      const { result } = renderHook(() =>
        useGridNavigation({ columns, rowCount: 3, config: { tabEdgeBehavior: 'wrap-next-row' } })
      );
      result.current.navigateByTab(2, 2, { shift: false }, onNavigate);
      expect(onNavigate).not.toHaveBeenCalled();
    });

    it('tabEdgeBehavior wrap-next-row: Shift+Tab moves left in row', () => {
      const onNavigate = vi.fn();
      const { result } = renderHook(() =>
        useGridNavigation({ columns, rowCount: 5, config: { tabEdgeBehavior: 'wrap-next-row' } })
      );
      result.current.navigateByTab(0, 1, { shift: true }, onNavigate);
      expect(onNavigate).toHaveBeenCalledWith(0, 'a');
    });

    it('tabEdgeBehavior wrap-next-row: Shift+Tab at first col moves to last col of previous row', () => {
      const onNavigate = vi.fn();
      const { result } = renderHook(() =>
        useGridNavigation({ columns, rowCount: 5, config: { tabEdgeBehavior: 'wrap-next-row' } })
      );
      result.current.navigateByTab(1, 0, { shift: true }, onNavigate);
      expect(onNavigate).toHaveBeenCalledWith(0, 'c');
    });

    it('tabEdgeBehavior wrap-next-row: Shift+Tab at first cell does not call onNavigate', () => {
      const onNavigate = vi.fn();
      const { result } = renderHook(() =>
        useGridNavigation({ columns, rowCount: 3, config: { tabEdgeBehavior: 'wrap-next-row' } })
      );
      result.current.navigateByTab(0, 0, { shift: true }, onNavigate);
      expect(onNavigate).not.toHaveBeenCalled();
    });

    it('tabEdgeBehavior stay: forward moves right', () => {
      const onNavigate = vi.fn();
      const { result } = renderHook(() =>
        useGridNavigation({ columns, rowCount: 5, config: { tabEdgeBehavior: 'stay' } })
      );
      result.current.navigateByTab(0, 0, { shift: false }, onNavigate);
      expect(onNavigate).toHaveBeenCalledWith(0, 'b');
    });

    it('tabEdgeBehavior stay: at last col forward does not call onNavigate', () => {
      const onNavigate = vi.fn();
      const { result } = renderHook(() =>
        useGridNavigation({ columns, rowCount: 5, config: { tabEdgeBehavior: 'stay' } })
      );
      result.current.navigateByTab(0, 2, { shift: false }, onNavigate);
      expect(onNavigate).not.toHaveBeenCalled();
    });

    it('tabEdgeBehavior stay: Shift+Tab moves left', () => {
      const onNavigate = vi.fn();
      const { result } = renderHook(() =>
        useGridNavigation({ columns, rowCount: 5, config: { tabEdgeBehavior: 'stay' } })
      );
      result.current.navigateByTab(0, 1, { shift: true }, onNavigate);
      expect(onNavigate).toHaveBeenCalledWith(0, 'a');
    });

    it('tabEdgeBehavior stay: Shift+Tab at first col does not call onNavigate', () => {
      const onNavigate = vi.fn();
      const { result } = renderHook(() =>
        useGridNavigation({ columns, rowCount: 5, config: { tabEdgeBehavior: 'stay' } })
      );
      result.current.navigateByTab(0, 0, { shift: true }, onNavigate);
      expect(onNavigate).not.toHaveBeenCalled();
    });

    it('navigateByTab does not call onNavigate when config.enabled is false', () => {
      const onNavigate = vi.fn();
      const { result } = renderHook(() =>
        useGridNavigation({ columns, rowCount: 5, config: { enabled: false, tabEdgeBehavior: 'wrap-next-row' } })
      );
      result.current.navigateByTab(0, 0, { shift: false }, onNavigate);
      expect(onNavigate).not.toHaveBeenCalled();
    });

    it('skipNonEditable: wrap-next-row skips non-editable cells in row', () => {
      const onNavigate = vi.fn();
      const isCellEditable = (rowIndex: number, colId: string) => colId === 'b';
      const { result } = renderHook(() =>
        useGridNavigation({
          columns,
          rowCount: 5,
          config: { tabEdgeBehavior: 'wrap-next-row', skipNonEditable: true },
          isCellEditable,
        })
      );
      result.current.navigateByTab(0, 0, { shift: false }, onNavigate);
      expect(onNavigate).toHaveBeenCalledWith(0, 'b');
      onNavigate.mockClear();
      result.current.navigateByTab(0, 1, { shift: false }, onNavigate);
      expect(onNavigate).toHaveBeenCalledWith(1, 'b');
    });

    it('skipNonEditable false: wrap-next-row can land on non-editable cell', () => {
      const onNavigate = vi.fn();
      const isCellEditable = () => false;
      const { result } = renderHook(() =>
        useGridNavigation({
          columns,
          rowCount: 5,
          config: { tabEdgeBehavior: 'wrap-next-row', skipNonEditable: false },
          isCellEditable,
        })
      );
      result.current.navigateByTab(0, 0, { shift: false }, onNavigate);
      expect(onNavigate).toHaveBeenCalledWith(0, 'b');
    });
  });

  // -------------------------------------------------------------------------
  // isEnterStop predicate
  //
  // The predicate gates ENTER navigation ONLY. Tab and arrow keys ignore it
  // and navigate via the editable-only logic. Used to keep the row-selection
  // checkbox column reachable by Tab and arrow keys while having Enter skip
  // it (Enter on the checkbox is meaningless; Space toggles instead).
  //
  // Naming history: originally `isTabStop` which gated both Tab and
  // Enter. The Tab gate was reversed
  // — Tab should navigate to the checkbox normally. Predicate renamed to
  // `isEnterStop` to reflect the narrower scope.
  // -------------------------------------------------------------------------

  describe('isEnterStop', () => {
    it('arrow nav (getNextCellPosition) does NOT consult isEnterStop', () => {
      const isEnterStop = (cid: string) => cid !== 'b';
      const { result } = renderHook(() =>
        useGridNavigation({ columns, rowCount: 5, isEnterStop })
      );
      const next = result.current.getNextCellPosition(0, 0, 'right');
      // Arrow keys still land on 'b' — isEnterStop is irrelevant here.
      expect(next).toEqual({ row: 0, col: 1 });
    });

    it('Tab nav (navigateByTab) does NOT consult isEnterStop — Tab lands on the column', () => {
      const onNavigate = vi.fn();
      const isEnterStop = (cid: string) => cid !== 'b';
      const { result } = renderHook(() =>
        useGridNavigation({
          columns,
          rowCount: 5,
          config: { tabEdgeBehavior: 'stay' },
          isEnterStop,
        })
      );
      result.current.navigateByTab(0, 0, { shift: false }, onNavigate);
      // Tab still lands on 'b' (the original "Tab skips" behavior was reverted in
      // playground verification).
      expect(onNavigate).toHaveBeenCalledWith(0, 'b');
    });

    it('Enter nav (navigateByEnter) wrap-next-column respects isEnterStop', () => {
      const onNavigate = vi.fn();
      const isEnterStop = (cid: string) => cid !== 'b';
      const { result } = renderHook(() =>
        useGridNavigation({
          columns,
          rowCount: 5,
          config: { enterEdgeBehavior: 'wrap-next-column' },
          isEnterStop,
        })
      );
      // From last row of col 'a' going down → wraps to next column. 'b' is
      // non-Enter-stop, so Enter should land in 'c' instead.
      result.current.navigateByEnter(4, 0, { shift: false }, onNavigate);
      expect(onNavigate).toHaveBeenCalledWith(0, 'c');
    });

    it('Enter nav wrap-next-column going up (Shift+Enter) respects isEnterStop', () => {
      const onNavigate = vi.fn();
      const isEnterStop = (cid: string) => cid !== 'b';
      const { result } = renderHook(() =>
        useGridNavigation({
          columns,
          rowCount: 5,
          config: { enterEdgeBehavior: 'wrap-next-column' },
          isEnterStop,
        })
      );
      // From row 0 of col 'c' going up → wraps to previous column. 'b' is
      // non-Enter-stop, so Shift+Enter should land in 'a' instead.
      result.current.navigateByEnter(0, 2, { shift: true }, onNavigate);
      expect(onNavigate).toHaveBeenCalledWith(4, 'a');
    });

    it('isEnterStop undefined (default): Enter nav unchanged — backwards compatibility', () => {
      const onNavigate = vi.fn();
      const { result } = renderHook(() =>
        useGridNavigation({
          columns,
          rowCount: 5,
          config: { enterEdgeBehavior: 'wrap-next-column' },
          // No isEnterStop — defaults to all columns being Enter stops.
        })
      );
      result.current.navigateByEnter(4, 0, { shift: false }, onNavigate);
      // Without the predicate, Enter wraps to 'b' (the next column).
      expect(onNavigate).toHaveBeenCalledWith(0, 'b');
    });
  });
});
