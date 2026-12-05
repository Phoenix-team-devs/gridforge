/**
 * Column resize utilities: clamp width to min/max and merge user overrides into column definitions.
 * Used so that drag-resize updates base column size and existing fill logic continues to work.
 */
import type { GridColumn, ColumnResizeConfig } from '@gridforge/react-core';
import { getColumnId } from '@gridforge/react-core';

export type { ColumnResizeConfig };

const DEFAULT_MIN_WIDTH = 40;

export function clampWidth(
  width: number,
  min: number,
  max: number | undefined
): number {
  let result = Math.max(min, Math.round(width));
  if (max != null && Number.isFinite(max)) {
    result = Math.min(result, max);
  }
  return result;
}

export function getEffectiveMinMax(
  column: GridColumn<any>,
  index: number,
  config?: ColumnResizeConfig | null
): { min: number; max: number | undefined } {
  const minWidth = config?.minWidth ?? DEFAULT_MIN_WIDTH;
  const col = column as { minSize?: number; maxSize?: number };
  return {
    min: Math.max(minWidth, col.minSize ?? 0),
    max: col.maxSize,
  };
}

export function getBaseColumnWidth(column: GridColumn<any>, index: number): number {
  const col = column as { size?: number };
  const size = col.size;
  return typeof size === 'number' && Number.isFinite(size) ? size : 150;
}

/**
 * Returns effective width for a column: override if present, otherwise column.size or default.
 * Clamped to column min/max and config minWidth.
 */
export function getEffectiveWidth(
  column: GridColumn<any>,
  index: number,
  override: number | undefined,
  config?: ColumnResizeConfig | null
): number {
  const base = override ?? getBaseColumnWidth(column, index);
  const { min, max } = getEffectiveMinMax(column, index, config);
  return clampWidth(base, min, max);
}

/**
 * Merges columnWidthOverrides into columns so that each column has an effective `size`.
 * Used before passing columns to the table and to computeFillWidths; fill logic runs after resize.
 */
export function applyColumnWidthOverrides<TData>(
  columns: GridColumn<TData>[],
  columnWidthOverrides: Record<string, number>,
  config?: ColumnResizeConfig | null
): GridColumn<TData>[] {
  return columns.map((column, index) => {
    const columnId = getColumnId(column, index);
    const override = columnWidthOverrides[columnId];
    const effectiveWidth = getEffectiveWidth(column, index, override, config);
    return {
      ...column,
      size: effectiveWidth,
    } as GridColumn<TData>;
  });
}
