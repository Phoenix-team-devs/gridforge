import { useMemo } from 'react';
import type { GridColumn, PinnedColumnConfig } from '../types';
import { getColumnId } from '../engine/descriptors';
import { warnConfigOnce } from '../diagnostics/warnConfigOnce';

/**
 * Internal column IDs that must never be user-pinnable. The row-selection checkbox
 * column is a system column added by useColumnPipeline; it has its own fixed natural
 * position (first in the prepended column array) and its ID is not part of the public
 * configuration API. If a user passes this ID via `pinnedColumns.left/right`, we silently
 * ignore it.
 */
const NON_PINNABLE_SYSTEM_COLUMN_IDS = new Set<string>(['__gf_row_select__']);

interface UsePinnedColumnsOptions<TData = any> {
  columns: GridColumn<TData>[];
  pinnedColumns?: PinnedColumnConfig;
}

interface ColumnGroup<TData = any> {
  columns: GridColumn<TData>[];
  startIndex: number;
  totalWidth: number;
}

export interface PinnedColumnsResult<TData = any> {
  pinnedLeft: ColumnGroup<TData>;
  pinnedRight: ColumnGroup<TData>;
  scrollable: ColumnGroup<TData>;
  hasPinnedLeft: boolean;
  hasPinnedRight: boolean;
  hasPinnedColumns: boolean;
}

export function usePinnedColumns<TData = any>(
  options: UsePinnedColumnsOptions<TData>
): PinnedColumnsResult<TData> {
  const { columns, pinnedColumns } = options;

  return useMemo(() => {
    const pinnedLeftIds = pinnedColumns?.left ?? [];
    const pinnedRightIds = pinnedColumns?.right ?? [];
    const pinnedLeft: GridColumn<TData>[] = [];
    const pinnedRight: GridColumn<TData>[] = [];
    const scrollable: GridColumn<TData>[] = [];

    columns.forEach((column, index) => {
      const columnId = getColumnId(column, index);
      // System columns (e.g. row-selection checkbox) are never user-pinnable —
      // they always go to the scrollable group regardless of pinnedColumns config
      // or a per-column `pinned` field.
      if (NON_PINNABLE_SYSTEM_COLUMN_IDS.has(columnId)) {
        scrollable.push(column);
        return;
      }
      const isPinnedLeft = pinnedLeftIds.includes(columnId) || column.pinned === 'left';
      const isPinnedRight = pinnedRightIds.includes(columnId) || column.pinned === 'right';
      if (isPinnedLeft) pinnedLeft.push(column);
      else if (isPinnedRight) pinnedRight.push(column);
      else scrollable.push(column);
    });

    // Dev-only diagnostic: warn when pinnedColumns.{left,right} references an id
    // that does not match any column's resolved id. Tree-shakes from production
    // via the static NODE_ENV gate.
    if (process.env.NODE_ENV !== 'production') {
      const resolvedIds = new Set<string>();
      columns.forEach((column, index) => {
        const id = getColumnId(column, index);
        if (!NON_PINNABLE_SYSTEM_COLUMN_IDS.has(id)) {
          resolvedIds.add(id);
        }
      });
      const resolvedIdList = Array.from(resolvedIds).join(', ');
      const checkSide = (side: 'left' | 'right', ids: string[]): void => {
        for (const id of ids) {
          // System ids (e.g. row-selection checkbox) are silently ignored when
          // passed via pinnedColumns config. They are
          // intentionally excluded from `resolvedIds` above, so we must
          // short-circuit here to avoid a spurious unmatched-id warning.
          if (NON_PINNABLE_SYSTEM_COLUMN_IDS.has(id)) continue;
          if (!resolvedIds.has(id)) {
            warnConfigOnce(
              `[GridForge] pinnedColumns.${side} references id "${id}" which does not match any column. Resolved column ids: [${resolvedIdList}]. Check that the pinned id matches a column's \`id\` or \`accessorKey\`, or that the column is present in the columns array. (This warning fires only in development and is removed in production builds.)`,
              `config:unmatched-pinned-id:${side}:${id}`
            );
          }
        }
      };
      checkSide('left', pinnedLeftIds);
      checkSide('right', pinnedRightIds);
    }

    const calculateTotalWidth = (cols: GridColumn<TData>[]): number =>
      cols.reduce((total, col) => total + ((col as any).size || 150), 0);

    return {
      pinnedLeft: {
        columns: pinnedLeft,
        startIndex: 0,
        totalWidth: calculateTotalWidth(pinnedLeft),
      },
      pinnedRight: {
        columns: pinnedRight,
        startIndex: pinnedLeft.length + scrollable.length,
        totalWidth: calculateTotalWidth(pinnedRight),
      },
      scrollable: {
        columns: scrollable,
        startIndex: pinnedLeft.length,
        totalWidth: calculateTotalWidth(scrollable),
      },
      hasPinnedLeft: pinnedLeft.length > 0,
      hasPinnedRight: pinnedRight.length > 0,
      hasPinnedColumns: pinnedLeft.length > 0 || pinnedRight.length > 0,
    };
  }, [columns, pinnedColumns]);
}
