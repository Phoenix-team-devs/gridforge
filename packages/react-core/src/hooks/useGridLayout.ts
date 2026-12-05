import { useCallback, useMemo } from 'react';
import type { Table } from '@tanstack/react-table';
import { computeFillWidths, type ColumnWidthMap, type ComputeFillWidthsResult } from '@gridforge/core';
import type { GridColumn, GridLayoutConfig } from '../types';
import type { PinnedColumnsResult } from './usePinnedColumns';
import { getColumnId, getColumnIdsFromGroup } from '../engine/descriptors';

export interface UseGridLayoutResult {
  pinnedGroupWidths: {
    left: ComputeFillWidthsResult;
    center: ComputeFillWidthsResult;
    right: ComputeFillWidthsResult;
  } | null;
  unifiedLayout: {
    hasPinned: boolean;
    unifiedColumns: GridColumn<any>[];
    unifiedColumnIds: string[];
    widths: ColumnWidthMap;
    totalWidth: number;
    pinnedLeftStickyOffsets: Record<string, number>;
    pinnedRightStickyOffsets: Record<string, number>;
    lastLeftPinnedColumnId: string | null;
    firstRightPinnedColumnId: string | null;
    leftPinnedIds: Set<string>;
    rightPinnedIds: Set<string>;
  };
  isFitContentMode: boolean;
  fitContentContainerStyle: { width: 'fit-content'; maxWidth: '100%' } | undefined;
}

export function useGridLayout(
  table: Table<any>,
  enhancedColumns: GridColumn<any>[],
  pinnedColumnsResult: PinnedColumnsResult<any>,
  scrollableWidth: number,
  containerWidth: number,
  layoutConfig: GridLayoutConfig | undefined,
  styleWidth: string | number | undefined,
): UseGridLayoutResult {
  const effectiveLayoutConfig = useMemo(
    () => ({ mode: 'fill-last-column' as const, ...layoutConfig }),
    [layoutConfig]
  );

  const getGroupColumnIdsAndBaseWidths = useCallback(
    (columnGroup: GridColumn<any>[]) => {
      const columnIds = getColumnIdsFromGroup(columnGroup);
      // Set lookup, not `columnIds.includes` — the linear scan inside the
      // filter made this O(columns²) on wide grids.
      const columnIdSet = new Set(columnIds);
      const headers = table.getHeaderGroups()[0]?.headers.filter((h) =>
        columnIdSet.has(h.column.id)
      );
      const orderedIds = headers?.map((h) => h.column.id) ?? [];
      const baseWidths: ColumnWidthMap = {};
      (headers ?? []).forEach((h) => {
        baseWidths[h.column.id] = h.getSize();
      });
      return { orderedIds, baseWidths };
    },
    [table]
  );

  const standardGroupWidths = useMemo(() => {
    const { orderedIds, baseWidths } = getGroupColumnIdsAndBaseWidths(enhancedColumns);
    const availableWidth =
      scrollableWidth > 0
        ? scrollableWidth
        : containerWidth > 0
          ? containerWidth
          : 0;
    return computeFillWidths({
      columnIds: orderedIds,
      baseWidths,
      availableWidth,
      layout: effectiveLayoutConfig,
    });
  }, [
    enhancedColumns,
    getGroupColumnIdsAndBaseWidths,
    scrollableWidth,
    containerWidth,
    effectiveLayoutConfig,
  ]);

  const pinnedGroupWidths = useMemo(() => {
    if (!pinnedColumnsResult.hasPinnedColumns) return null;

    const left = getGroupColumnIdsAndBaseWidths(pinnedColumnsResult.pinnedLeft.columns);
    const center = getGroupColumnIdsAndBaseWidths(pinnedColumnsResult.scrollable.columns);
    const right = getGroupColumnIdsAndBaseWidths(pinnedColumnsResult.pinnedRight.columns);

    const leftWidths = computeFillWidths({
      columnIds: left.orderedIds,
      baseWidths: left.baseWidths,
      availableWidth: 0,
      layout: { mode: 'fit-content' },
    });

    const rightWidths = computeFillWidths({
      columnIds: right.orderedIds,
      baseWidths: right.baseWidths,
      availableWidth: 0,
      layout: { mode: 'fit-content' },
    });

    // `scrollableWidth` is measured on the element `scrollableRef` points at, and
    // in the pinned layout that ref is the CENTRE PANE itself (`Grid.tsx`'s
    // `centerPaneRefCallback` assigns it) — its width already excludes the
    // pinned panes, which are siblings. Subtracting them again handed the
    // centre `centreWidth - left - right`, so `fill-last-column` saw less
    // available width than its columns already occupied, found no slack to
    // distribute, and left the columns at their natural widths. The remainder
    // showed as dead space at the right edge of the centre pane: measured 254 px
    // with 294 px of pinned columns.
    const centerAvailableWidth = Math.max(0, scrollableWidth);

    return {
      left: leftWidths,
      center: computeFillWidths({
        columnIds: center.orderedIds,
        baseWidths: center.baseWidths,
        availableWidth: centerAvailableWidth,
        layout: effectiveLayoutConfig,
      }),
      right: rightWidths,
    };
  }, [
    pinnedColumnsResult.hasPinnedColumns,
    pinnedColumnsResult.pinnedLeft.columns,
    pinnedColumnsResult.scrollable.columns,
    pinnedColumnsResult.pinnedRight.columns,
    getGroupColumnIdsAndBaseWidths,
    scrollableWidth,
    effectiveLayoutConfig,
  ]);

  const unifiedLayout = useMemo(() => {
    const hasPinned = pinnedColumnsResult.hasPinnedColumns;
    const leftCols = hasPinned ? pinnedColumnsResult.pinnedLeft.columns : [];
    const centerCols = hasPinned ? pinnedColumnsResult.scrollable.columns : enhancedColumns;
    const rightCols = hasPinned ? pinnedColumnsResult.pinnedRight.columns : [];
    const unifiedColumns = hasPinned ? [...leftCols, ...centerCols, ...rightCols] : enhancedColumns;

    const widths: ColumnWidthMap =
      hasPinned && pinnedGroupWidths
        ? {
            ...pinnedGroupWidths.left.widths,
            ...pinnedGroupWidths.center.widths,
            ...pinnedGroupWidths.right.widths,
          }
        : standardGroupWidths.widths;

    const totalWidth =
      hasPinned && pinnedGroupWidths
        ? pinnedGroupWidths.left.totalWidth +
          pinnedGroupWidths.center.totalWidth +
          pinnedGroupWidths.right.totalWidth
        : standardGroupWidths.totalWidth;

    const unifiedColumnIds = unifiedColumns.map((c, i) => getColumnId(c, i));

    const pinnedLeftStickyOffsets: Record<string, number> = {};
    let leftAcc = 0;
    leftCols.forEach((c, i) => {
      const id = getColumnId(c, i);
      pinnedLeftStickyOffsets[id] = leftAcc;
      leftAcc += widths[id] ?? (c as { size?: number }).size ?? 150;
    });

    const pinnedRightStickyOffsets: Record<string, number> = {};
    let rightAcc = 0;
    for (let i = rightCols.length - 1; i >= 0; i--) {
      const c = rightCols[i];
      const id = getColumnId(c, i);
      pinnedRightStickyOffsets[id] = rightAcc;
      rightAcc += widths[id] ?? (c as { size?: number }).size ?? 150;
    }

    const lastLeftPinnedColumnId =
      leftCols.length > 0 ? getColumnId(leftCols[leftCols.length - 1], leftCols.length - 1) : null;
    const firstRightPinnedColumnId =
      rightCols.length > 0 ? getColumnId(rightCols[0], 0) : null;

    return {
      hasPinned,
      unifiedColumns,
      unifiedColumnIds,
      widths,
      totalWidth,
      pinnedLeftStickyOffsets,
      pinnedRightStickyOffsets,
      lastLeftPinnedColumnId,
      firstRightPinnedColumnId,
      leftPinnedIds: new Set(getColumnIdsFromGroup(leftCols)),
      rightPinnedIds: new Set(getColumnIdsFromGroup(rightCols)),
    };
  }, [
    pinnedColumnsResult.hasPinnedColumns,
    pinnedColumnsResult.pinnedLeft.columns,
    pinnedColumnsResult.scrollable.columns,
    pinnedColumnsResult.pinnedRight.columns,
    enhancedColumns,
    pinnedGroupWidths,
    standardGroupWidths,
  ]);

  const isFitContentMode = effectiveLayoutConfig.mode === 'fit-content';

  const fitContentContainerStyle = useMemo(() => {
    if (!isFitContentMode) return undefined;
    if (styleWidth != null) return undefined;
    return { width: 'fit-content' as const, maxWidth: '100%' as const };
  }, [isFitContentMode, styleWidth]);

  return { pinnedGroupWidths, unifiedLayout, isFitContentMode, fitContentContainerStyle };
}
