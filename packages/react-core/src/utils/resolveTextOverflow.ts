import type { GridTextOverflowMode } from '@gridforge/core';
import type { GridColumn, GridConfig } from '../types';

export type TextOverflowAxis = 'header' | 'cell';

/**
 * Per-column `meta.textOverflow` wins, then `config.textOverflow`, else `'truncate'`.
 */
export function resolveEffectiveTextOverflow(
  axis: TextOverflowAxis,
  column: GridColumn<any>,
  gridConfig?: GridConfig<any> | null
): GridTextOverflowMode {
  const fromCol = column.meta?.textOverflow?.[axis];
  if (fromCol === 'wrap' || fromCol === 'truncate') return fromCol;
  const fromGrid = gridConfig?.textOverflow?.[axis];
  if (fromGrid === 'wrap' || fromGrid === 'truncate') return fromGrid;
  return 'truncate';
}
