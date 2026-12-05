import React from 'react';
import type { GridColumn } from '@gridforge/react-core';
import { getColumnIdsFromGroup } from '@gridforge/react-core';
import type { ColumnWidthMap } from '@gridforge/core';

interface TableColgroupProps {
  columnGroup: GridColumn<any>[];
  computedWidths: ColumnWidthMap;
}

export function TableColgroup({ columnGroup, computedWidths }: TableColgroupProps): React.ReactElement | null {
  const columnIds = getColumnIdsFromGroup(columnGroup);
  if (!columnIds.length) return null;
  return (
    <colgroup>
      {columnIds.map((columnId) => {
        const size = computedWidths[columnId] ?? 0;
        return (
          <col
            key={columnId}
            style={{ width: size, minWidth: size }}
          />
        );
      })}
    </colgroup>
  );
}
