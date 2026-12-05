import { useCallback } from 'react';
import type { NavigationConfig, GridColumn } from '../types';
import { getColumnId } from '../engine/descriptors';

interface UseGridNavigationOptions<TData = any> {
  config?: NavigationConfig;
  columns: GridColumn<TData>[];
  /**
   * Canonical row count for navigation arithmetic. This
   * is the DISPLAY row count (`[0, displayRowCount)`, post-filter/sort) —
   * the same space the engine arithmetic operates in. Under no filter/sort
   * it equals the consumer's RAW `rows.length`.
   *
   * Accepts either a numeric value (legacy / test-fixture callers without a
   * TanStack row-model) or a getter — the getter is read on each navigation
   * gesture and is the production path from `useGridTable.displayRowCount`.
   * The getter form avoids re-creating navigation callbacks every render
   * when `displayRowCount` changes (filter/sort) — values are read at call
   * time.
   */
  rowCount: number | (() => number);
  isCellEditable?: (rowIndex: number, columnId: string) => boolean;
  /**
   * Returns false for columns that should NOT be Enter stops (but remain
   * Tab- and arrow-key navigable). The canonical case is the row-selection
   * checkbox column — Enter skips it (Enter on the checkbox is meaningless;
   * Space toggles instead), Tab and arrow keys still reach it.
   *
   * Default (undefined): all columns are Enter stops — no behavior change for
   * existing consumers.
   *
   * Naming history: this predicate was originally called `isTabStop`
   * because Tab also skipped the checkbox; that was reversed — Tab navigates
   * to the checkbox normally — so the predicate now only gates Enter.
   */
  isEnterStop?: (columnId: string) => boolean;
}

export function useGridNavigation<TData = any>(options: UseGridNavigationOptions<TData>) {
  const { config, columns, rowCount, isCellEditable, isEnterStop } = options;

  const effectiveConfig: NavigationConfig = {
    enabled: config?.enabled ?? true,
    skipNonEditable: config?.skipNonEditable ?? true,
    arrowKeyBehavior: config?.arrowKeyBehavior ?? 'stay',
    enterEdgeBehavior: config?.enterEdgeBehavior ?? 'stay',
    tabEdgeBehavior: config?.tabEdgeBehavior ?? 'wrap-next-row',
  };

  const shouldSkipNonEditable = Boolean(effectiveConfig.skipNonEditable && isCellEditable);

  // Resolve canonical DISPLAY row count at call time: navigation
  // arithmetic operates uniformly in DISPLAY (`[0, displayRowCount)`); under
  // filter/sort the value diverges from the consumer's RAW `rows.length` and
  // the getter form reflects the live DISPLAY count without requiring
  // navigation callbacks to be re-created (which would cascade through the
  // engine's `useMemo` graph). The numeric form is the legacy / test-fixture
  // path. NOTE: callers must NOT include `rowCount` in their own deps when
  // passing a stable getter — the getter handles freshness itself.
  const getRowCount = useCallback((): number => {
    return typeof rowCount === 'function' ? rowCount() : rowCount;
  }, [rowCount]);

  const findNextEditableRowInColumn = useCallback(
    (currentRow: number, col: number, direction: 'up' | 'down'): number | null => {
      const total = getRowCount();
      if (!shouldSkipNonEditable || !isCellEditable) {
        if (direction === 'down') {
          return currentRow + 1 < total ? currentRow + 1 : null;
        }
        return currentRow - 1 >= 0 ? currentRow - 1 : null;
      }
      if (direction === 'down') {
        for (let r = currentRow + 1; r < total; r++) {
          const colId = getColumnId(columns[col], col);
          if (isCellEditable(r, colId)) return r;
        }
      } else {
        for (let r = currentRow - 1; r >= 0; r--) {
          const colId = getColumnId(columns[col], col);
          if (isCellEditable(r, colId)) return r;
        }
      }
      return null;
    },
    [shouldSkipNonEditable, isCellEditable, getRowCount, columns]
  );

  const findFirstEditableRowInColumn = useCallback(
    (col: number): number | null => {
      const total = getRowCount();
      if (!shouldSkipNonEditable || !isCellEditable) {
        return total > 0 ? 0 : null;
      }
      for (let r = 0; r < total; r++) {
        const colId = getColumnId(columns[col], col);
        if (isCellEditable(r, colId)) return r;
      }
      return null;
    },
    [shouldSkipNonEditable, isCellEditable, getRowCount, columns]
  );

  const findLastEditableRowInColumn = useCallback(
    (col: number): number | null => {
      const total = getRowCount();
      if (!shouldSkipNonEditable || !isCellEditable) {
        return total > 0 ? total - 1 : null;
      }
      for (let r = total - 1; r >= 0; r--) {
        const colId = getColumnId(columns[col], col);
        if (isCellEditable(r, colId)) return r;
      }
      return null;
    },
    [shouldSkipNonEditable, isCellEditable, getRowCount, columns]
  );

  const findNextEditableColInRow = useCallback(
    (row: number, currentCol: number, direction: 'left' | 'right'): number | null => {
      const totalCols = columns.length;
      if (!shouldSkipNonEditable || !isCellEditable) {
        if (direction === 'right') {
          return currentCol + 1 < totalCols ? currentCol + 1 : null;
        }
        return currentCol - 1 >= 0 ? currentCol - 1 : null;
      }
      if (direction === 'right') {
        for (let c = currentCol + 1; c < totalCols; c++) {
          const colId = getColumnId(columns[c], c);
          if (isCellEditable(row, colId)) return c;
        }
      } else {
        for (let c = currentCol - 1; c >= 0; c--) {
          const colId = getColumnId(columns[c], c);
          if (isCellEditable(row, colId)) return c;
        }
      }
      return null;
    },
    [columns, shouldSkipNonEditable, isCellEditable]
  );

  const findFirstEditableColInRow = useCallback(
    (row: number): number | null => {
      const totalCols = columns.length;
      if (!shouldSkipNonEditable || !isCellEditable) {
        return totalCols > 0 ? 0 : null;
      }
      for (let c = 0; c < totalCols; c++) {
        const colId = getColumnId(columns[c], c);
        if (isCellEditable(row, colId)) return c;
      }
      return null;
    },
    [columns, shouldSkipNonEditable, isCellEditable]
  );

  const findLastEditableColInRow = useCallback(
    (row: number): number | null => {
      const totalCols = columns.length;
      if (!shouldSkipNonEditable || !isCellEditable) {
        return totalCols > 0 ? totalCols - 1 : null;
      }
      for (let c = totalCols - 1; c >= 0; c--) {
        const colId = getColumnId(columns[c], c);
        if (isCellEditable(row, colId)) return c;
      }
      return null;
    },
    [columns, shouldSkipNonEditable, isCellEditable]
  );

  // -------------------------------------------------------------------------
  // Enter-stop helper — used ONLY by getNextPositionForEnter to gate which
  // columns Enter is allowed to land on. Tab does NOT use this; Tab navigates
  // to all editable columns (including the checkbox column for accessibility
  // and to keep keyboard-flow consistent with arrow-key navigation).
  // -------------------------------------------------------------------------

  const isColumnAllowedAsEnterStop = useCallback(
    (col: number): boolean => {
      if (!isEnterStop) return true;
      const colId = getColumnId(columns[col], col);
      return isEnterStop(colId);
    },
    [columns, isEnterStop]
  );

  const getNextCellPosition = useCallback(
    (
      currentRow: number,
      currentCol: number,
      direction: 'up' | 'down' | 'left' | 'right'
    ): { row: number; col: number } | null => {
      const totalRows = getRowCount();
      const totalCols = columns.length;
      const arrowKeyBehavior = effectiveConfig.arrowKeyBehavior ?? 'stay';

      let nextRow = currentRow;
      let nextCol = currentCol;
      switch (direction) {
        case 'up':
          nextRow = Math.max(0, currentRow - 1);
          break;
        case 'down':
          nextRow = Math.min(totalRows - 1, currentRow + 1);
          break;
        case 'left':
          nextCol = Math.max(0, currentCol - 1);
          break;
        case 'right':
          nextCol = Math.min(totalCols - 1, currentCol + 1);
          break;
      }

      if (nextRow === currentRow && nextCol === currentCol) {
        if (arrowKeyBehavior !== 'wrap') return null;
        switch (direction) {
          case 'right': {
            const firstCol = findFirstEditableColInRow(currentRow);
            if (firstCol == null) return null;
            return { row: currentRow, col: firstCol };
          }
          case 'left': {
            const lastCol = findLastEditableColInRow(currentRow);
            if (lastCol == null) return null;
            return { row: currentRow, col: lastCol };
          }
          case 'down': {
            const firstRow = findFirstEditableRowInColumn(currentCol);
            if (firstRow == null) return null;
            return { row: firstRow, col: currentCol };
          }
          case 'up': {
            const lastRow = findLastEditableRowInColumn(currentCol);
            if (lastRow == null) return null;
            return { row: lastRow, col: currentCol };
          }
        }
      }

      if (shouldSkipNonEditable && isCellEditable) {
        const nextColumnId = getColumnId(columns[nextCol], nextCol);
        if (!isCellEditable(nextRow, nextColumnId)) {
          const maxAttempts = totalRows * totalCols;
          let attempts = 0;
          while (attempts < maxAttempts) {
            switch (direction) {
              case 'up':
                if (nextRow === 0) {
                  if (arrowKeyBehavior === 'wrap') {
                    const lastRow = findLastEditableRowInColumn(currentCol);
                    if (lastRow != null) return { row: lastRow, col: currentCol };
                  }
                  return null;
                }
                nextRow = Math.max(0, nextRow - 1);
                break;
              case 'down':
                if (nextRow === totalRows - 1) {
                  if (arrowKeyBehavior === 'wrap') {
                    const firstRow = findFirstEditableRowInColumn(currentCol);
                    if (firstRow != null) return { row: firstRow, col: currentCol };
                  }
                  return null;
                }
                nextRow = Math.min(totalRows - 1, nextRow + 1);
                break;
              case 'left':
                if (nextCol === 0) {
                  if (arrowKeyBehavior === 'wrap') {
                    const lastCol = findLastEditableColInRow(currentRow);
                    if (lastCol != null) return { row: currentRow, col: lastCol };
                  }
                  return null;
                }
                nextCol = Math.max(0, nextCol - 1);
                break;
              case 'right':
                if (nextCol === totalCols - 1) {
                  if (arrowKeyBehavior === 'wrap') {
                    const firstCol = findFirstEditableColInRow(currentRow);
                    if (firstCol != null) return { row: currentRow, col: firstCol };
                  }
                  return null;
                }
                nextCol = Math.min(totalCols - 1, nextCol + 1);
                break;
            }
            const col = columns[nextCol];
            const colId = getColumnId(col, nextCol);
            if (isCellEditable(nextRow, colId)) {
              return { row: nextRow, col: nextCol };
            }
            attempts++;
          }
          return null;
        }
      }
      return { row: nextRow, col: nextCol };
    },
    [
      getRowCount,
      columns,
      shouldSkipNonEditable,
      isCellEditable,
      effectiveConfig.arrowKeyBehavior,
      findFirstEditableColInRow,
      findLastEditableColInRow,
      findFirstEditableRowInColumn,
      findLastEditableRowInColumn,
    ]
  );

  const getNextPositionForEnter = useCallback(
    (currentRow: number, currentCol: number, options: { shift?: boolean } = {}) => {
      const behavior = effectiveConfig.enterEdgeBehavior ?? 'stay';
      const goingUp = options.shift === true;
      const direction: 'up' | 'down' = goingUp ? 'up' : 'down';
      const totalCols = columns.length;

      if (behavior === 'stay') {
        const nextRow = findNextEditableRowInColumn(currentRow, currentCol, direction);
        if (nextRow == null) return null;
        return { row: nextRow, col: currentCol };
      }

      if (behavior === 'wrap-next-column') {
        const nextRow = findNextEditableRowInColumn(currentRow, currentCol, direction);
        if (nextRow != null) return { row: nextRow, col: currentCol };

        // When wrapping to a different column via Enter, gate the column
        // selection on isEnterStop — non-Enter-stop columns (e.g. checkbox) are
        // not valid Enter targets even when there's an editable row in them.
        if (goingUp) {
          for (let col = currentCol - 1; col >= 0; col--) {
            if (!isColumnAllowedAsEnterStop(col)) continue;
            const candidateRow = findLastEditableRowInColumn(col);
            if (candidateRow != null) {
              return { row: candidateRow, col };
            }
          }
        } else {
          for (let col = currentCol + 1; col < totalCols; col++) {
            if (!isColumnAllowedAsEnterStop(col)) continue;
            const candidateRow = findFirstEditableRowInColumn(col);
            if (candidateRow != null) {
              return { row: candidateRow, col };
            }
          }
        }
        return null;
      }

      return null;
    },
    [
      columns,
      effectiveConfig.enterEdgeBehavior,
      findFirstEditableRowInColumn,
      findLastEditableRowInColumn,
      findNextEditableRowInColumn,
      isColumnAllowedAsEnterStop,
    ]
  );

  const getNextPositionForTab = useCallback(
    (currentRow: number, currentCol: number, options: { shift?: boolean } = {}) => {
      const behavior = effectiveConfig.tabEdgeBehavior ?? 'wrap-next-row';
      const goingBackward = options.shift === true;
      const totalRows = getRowCount();

      const horizontalDirection: 'left' | 'right' = goingBackward ? 'left' : 'right';

      // Tab uses the editable-only variants — does NOT consult isEnterStop.
      // Tab is allowed to land on the checkbox column.
      if (behavior === 'stay') {
        const nextCol = findNextEditableColInRow(currentRow, currentCol, horizontalDirection);
        if (nextCol == null) return null;
        return { row: currentRow, col: nextCol };
      }

      if (behavior === 'wrap-next-row') {
        const nextCol = findNextEditableColInRow(currentRow, currentCol, horizontalDirection);
        if (nextCol != null) {
          return { row: currentRow, col: nextCol };
        }

        if (goingBackward) {
          for (let row = currentRow - 1; row >= 0; row--) {
            const lastCol = findLastEditableColInRow(row);
            if (lastCol != null) {
              return { row, col: lastCol };
            }
          }
        } else {
          for (let row = currentRow + 1; row < totalRows; row++) {
            const firstCol = findFirstEditableColInRow(row);
            if (firstCol != null) {
              return { row, col: firstCol };
            }
          }
        }
        return null;
      }

      return null;
    },
    [
      columns,
      effectiveConfig.tabEdgeBehavior,
      findFirstEditableColInRow,
      findLastEditableColInRow,
      findNextEditableColInRow,
      getRowCount,
    ]
  );

  const navigate = useCallback(
    (
      currentRow: number,
      currentCol: number,
      direction: 'up' | 'down' | 'left' | 'right',
      onNavigate: (rowIndex: number, columnId: string) => void
    ) => {
      if (effectiveConfig.enabled === false) return;
      const nextPos = getNextCellPosition(currentRow, currentCol, direction);
      if (nextPos) {
        const columnId = getColumnId(columns[nextPos.col], nextPos.col);
        onNavigate(nextPos.row, columnId);
      }
    },
    [effectiveConfig.enabled, getNextCellPosition, columns]
  );

  const navigateByEnter = useCallback(
    (
      currentRow: number,
      currentCol: number,
      options: { shift?: boolean },
      onNavigate: (rowIndex: number, columnId: string) => void
    ) => {
      if (effectiveConfig.enabled === false) return;
      const nextPos = getNextPositionForEnter(currentRow, currentCol, options);
      if (!nextPos) return;
      const columnId = getColumnId(columns[nextPos.col], nextPos.col);
      onNavigate(nextPos.row, columnId);
    },
    [columns, effectiveConfig.enabled, getNextPositionForEnter]
  );

  const navigateByTab = useCallback(
    (
      currentRow: number,
      currentCol: number,
      options: { shift?: boolean },
      onNavigate: (rowIndex: number, columnId: string) => void
    ) => {
      if (effectiveConfig.enabled === false) return;
      const nextPos = getNextPositionForTab(currentRow, currentCol, options);
      if (!nextPos) return;
      const columnId = getColumnId(columns[nextPos.col], nextPos.col);
      onNavigate(nextPos.row, columnId);
    },
    [columns, effectiveConfig.enabled, getNextPositionForTab]
  );

  return { navigate, navigateByEnter, navigateByTab, getNextCellPosition, config: effectiveConfig };
}
