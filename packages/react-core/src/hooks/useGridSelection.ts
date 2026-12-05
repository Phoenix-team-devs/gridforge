import { useState, useCallback, useRef } from 'react';
import type { CellPosition } from '../types';
import type { NormalizedSelection } from '../engine/selectionConfig';
import type { GridCellRangeSlot, RowRangeSelectionMode } from '../engine/types';

interface UseGridSelectionOptions {
  config: NormalizedSelection;
  /**
   * Strict DISPLAY → RAW row-index translation; `-1` when the display index has
   * no row in the current model. Absent → identity (no filter / no sort).
   * See `UseGridEngineOptions.displayRowIndexToRawStrict` for why strictness is
   * load-bearing here.
   */
  displayRowIndexToRawStrict?: (displayIdx: number) => number;
  /** Live RAW → DISPLAY map getter. Absent → identity. */
  getRawToDisplay?: () => ReadonlyMap<number, number>;
  /**
   * The module's cell range slot, implemented by
   * `@gridforge/react-pro`. Absent: no range exists and the range commands are no-ops.
   */
  range?: GridCellRangeSlot;
}

// Range command without a slot: stable no-op.
const NO_RANGE_END = (): void => {};

export function useGridSelection(options: UseGridSelectionOptions) {
  const { config, displayRowIndexToRawStrict, getRawToDisplay, range } = options;
  const focusedCellRef = useRef<CellPosition | null>(null);
  // The cell range lives in the module's slot (read once per render); none without one.
  const rangeSelection = range?.rangeSelection ?? null;
  const isSelecting = range?.isSelecting ?? false;
  const getRange = range?.getRangeSelection;
  const clearRange = range?.clearRange;
  const endRange = range?.endRangeSelection;
  /**
   * Checkbox row selection in **RAW** space — the key is the row's index in the
   * consumer's `rows` array, not its position on screen. This hook is
   * the single owner of the DISPLAY ↔ RAW selection boundary, and every command
   * and query below translates at its own edge so callers stay DISPLAY-only.
   */
  const [selectedRowKeys, setSelectedRowKeys] = useState<Set<number>>(new Set());
  /** RAW key of the shift+click anchor. Resolved to DISPLAY on read. */
  const rowSelectionAnchorRef = useRef<number | null>(null);

  /** DISPLAY → RAW, strict: `-1` for a display index outside the row model. */
  const toRawStrict = useCallback(
    (displayIdx: number): number =>
      displayRowIndexToRawStrict ? displayRowIndexToRawStrict(displayIdx) : displayIdx,
    [displayRowIndexToRawStrict]
  );

  /** RAW → DISPLAY; `null` when the record is not in the current row model. */
  const toDisplay = useCallback(
    (rawIdx: number): number | null => {
      if (!getRawToDisplay) return rawIdx;
      const displayIdx = getRawToDisplay().get(rawIdx);
      return displayIdx === undefined ? null : displayIdx;
    },
    [getRawToDisplay]
  );

  const focusCell = useCallback(
    (rowIndex: number, columnId: string, colIdx?: number) => {
      focusedCellRef.current = { rowIndex, columnId, colIdx };
    },
    []
  );

  /**
   * Clear the focused-cell ref. Used by render-layer selection-clear paths
   * (sort/filter row-space mutations) so
   * the fill handle's position-derivation effect cannot fall back to a stale
   * focused-cell index after the visible row sequence has changed. Mirrors
   * `focusCell`'s style: the ref mutates synchronously; any focus-version bump
   * or render-layer re-evaluation is the caller's responsibility (the caller
   * bumps the same `focusVersion` state it bumps after `focusCell`).
   */
  const clearFocusedCell = useCallback(() => {
    focusedCellRef.current = null;
  }, []);

  const getFocusedCell = useCallback((): CellPosition | null => focusedCellRef.current, []);

  const endRangeSelection = endRange ?? NO_RANGE_END;

  const clearSelection = useCallback(() => {
    clearRange?.();
  }, [clearRange]);

  /** Genuine clear-all — drops preserved off-screen keys too, by design. */
  const clearRowSelection = useCallback(() => {
    setSelectedRowKeys(new Set());
    rowSelectionAnchorRef.current = null;
  }, []);

  /** DISPLAY-in (see `GridEngineCommands.selectRow`). */
  const selectRow = useCallback(
    (rowIndex: number) => {
      if (config.row === 'none') return;
      const rawIdx = toRawStrict(rowIndex);
      if (rawIdx < 0) return;
      setSelectedRowKeys(new Set([rawIdx]));
      rowSelectionAnchorRef.current = rawIdx;
      endRange?.();
    },
    [config, toRawStrict, endRange]
  );

  /** DISPLAY-in (see `GridEngineCommands.toggleRow`). */
  const toggleRow = useCallback(
    (rowIndex: number) => {
      if (config.row !== 'multi') return;
      const rawIdx = toRawStrict(rowIndex);
      if (rawIdx < 0) return;
      setSelectedRowKeys((prev) => {
        const next = new Set(prev);
        if (next.has(rawIdx)) next.delete(rawIdx);
        else next.add(rawIdx);
        return next;
      });
      rowSelectionAnchorRef.current = rawIdx;
      endRange?.();
    },
    [config, toRawStrict, endRange]
  );

  /** DISPLAY-in (see `GridEngineCommands.setRowRangeSelection`). */
  const setRowRangeSelection = useCallback(
    (startRow: number, endRow: number, mode: RowRangeSelectionMode) => {
      if (config.row === 'none') return;
      const minRow = Math.min(startRow, endRow);
      const maxRow = Math.max(startRow, endRow);
      setSelectedRowKeys((prev) => {
        // 'replace' starts empty; 'add' / 'remove' build on the existing keys so
        // preserved off-screen records survive a header gesture.
        const next = mode === 'replace' ? new Set<number>() : new Set(prev);
        for (let row = minRow; row <= maxRow; row++) {
          // Enumerate DISPLAY positions and store their RAW keys. Positions with
          // no row (an over-long range) are skipped rather than passed through.
          const rawIdx = toRawStrict(row);
          if (rawIdx < 0) continue;
          if (mode === 'remove') next.delete(rawIdx);
          else next.add(rawIdx);
        }
        return next;
      });
      const anchorRaw = toRawStrict(startRow);
      rowSelectionAnchorRef.current = anchorRaw < 0 ? null : anchorRaw;
      endRange?.();
    },
    [config, toRawStrict, endRange]
  );

  // `isCellInRange` / `getSelectedCells` read the range through the slot's stable
  // getter (a render-written mirror in `@gridforge/react-pro`), so they keep their identity while
  // a drag extends the range. Cells still re-render on a range change through
  // `engineState.rangeSelection`.
  const isCellInRange = useCallback(
    (rowIndex: number, colIdx: number): boolean => {
      if (config.cell !== 'multi') return false;
      const rangeSelection = getRange?.() ?? null;
      if (!rangeSelection) return false;
      const minRow = Math.min(rangeSelection.startRow, rangeSelection.endRow);
      const maxRow = Math.max(rangeSelection.startRow, rangeSelection.endRow);
      const minCol = Math.min(rangeSelection.startCol, rangeSelection.endCol);
      const maxCol = Math.max(rangeSelection.startCol, rangeSelection.endCol);
      return rowIndex >= minRow && rowIndex <= maxRow && colIdx >= minCol && colIdx <= maxCol;
    },
    [config, getRange]
  );

  const getSelectedCells = useCallback((): CellPosition[] => {
    const rangeSelection = getRange?.() ?? null;
    // Even when cell selection is 'none', focus/navigation still exist. Treat the focused cell
    // as the effective single target for clipboard-like behaviors.
    if (!rangeSelection) {
      const focused = focusedCellRef.current;
      return focused ? [focused] : [];
    }
    const cells: CellPosition[] = [];
    const minRow = Math.min(rangeSelection.startRow, rangeSelection.endRow);
    const maxRow = Math.max(rangeSelection.startRow, rangeSelection.endRow);
    const minCol = Math.min(rangeSelection.startCol, rangeSelection.endCol);
    const maxCol = Math.max(rangeSelection.startCol, rangeSelection.endCol);
    for (let row = minRow; row <= maxRow; row++) {
      for (let col = minCol; col <= maxCol; col++) {
        cells.push({ rowIndex: row, columnId: `col-${col}`, colIdx: col });
      }
    }
    return cells;
  }, [getRange]);

  /** DISPLAY-out (see `GridEngineState.getRowSelectionAnchor`). */
  const getRowSelectionAnchor = useCallback((): number | null => {
    const rawAnchor = rowSelectionAnchorRef.current;
    if (rawAnchor === null) return null;
    // `null` when the anchored record is filtered out — callers then fall back
    // to the clicked row via their existing `?? rowIndex` path.
    return toDisplay(rawAnchor);
  }, [toDisplay]);

  /** DISPLAY-in (see `GridEngineCommands.isRowSelected`). */
  const isRowSelected = useCallback(
    (rowIndex: number): boolean => {
      if (config.row === 'none') return false;
      const rawIdx = toRawStrict(rowIndex);
      return rawIdx >= 0 && selectedRowKeys.has(rawIdx);
    },
    [config, selectedRowKeys, toRawStrict]
  );

  return {
    getFocusedCell,
    rangeSelection,
    selectedRowKeys,
    isSelecting,
    focusCell,
    clearFocusedCell,
    selectRow,
    toggleRow,
    setRowRangeSelection,
    clearRowSelection,
    getRowSelectionAnchor,
    endRangeSelection,
    clearSelection,
    isCellInRange,
    isRowSelected,
    getSelectedCells,
  };
}
