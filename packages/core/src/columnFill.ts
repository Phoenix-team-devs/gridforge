import type { GridLayoutConfig, GridLayoutMode } from './contracts';

export type ColumnWidthMap = Record<string, number>;

export interface ComputeFillWidthsInput {
  columnIds: string[];
  baseWidths: ColumnWidthMap;
  availableWidth: number;
  layout?: GridLayoutConfig;
}

export interface ComputeFillWidthsResult {
  widths: ColumnWidthMap;
  totalWidth: number;
  baseTotalWidth: number;
  remaining: number;
  mode: GridLayoutMode;
  filledColumnId?: string;
}

function clampIntPx(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.floor(n));
}

function sumWidths(columnIds: string[], widths: ColumnWidthMap): number {
  return columnIds.reduce((sum, id) => sum + clampIntPx(widths[id] ?? 0), 0);
}

function pickLastEligible(columnIds: string[]): string | null {
  for (let i = columnIds.length - 1; i >= 0; i -= 1) {
    const id = columnIds[i];
    if (id) return id;
  }
  return null;
}

export function computeFillWidths(input: ComputeFillWidthsInput): ComputeFillWidthsResult {
  const { columnIds, baseWidths, availableWidth, layout } = input;
  const mode: GridLayoutMode = layout?.mode ?? 'fill-last-column';
  const safeAvailable = clampIntPx(availableWidth);
  const baseTotalWidth = sumWidths(columnIds, baseWidths);
  const remaining = Math.max(0, safeAvailable - baseTotalWidth);
  const widths: ColumnWidthMap = {};
  for (const id of columnIds) widths[id] = clampIntPx(baseWidths[id] ?? 0);

  if (remaining <= 0 || columnIds.length === 0) {
    return { widths, totalWidth: baseTotalWidth, baseTotalWidth, remaining: safeAvailable - baseTotalWidth, mode };
  }
  if (mode === 'fit-content') {
    return { widths, totalWidth: baseTotalWidth, baseTotalWidth, remaining, mode };
  }
  if (mode === 'fill-all-columns') {
    const n = columnIds.length;
    const addEach = Math.floor(remaining / n);
    const rem = remaining - addEach * n;
    for (let i = 0; i < n; i += 1) {
      const id = columnIds[i];
      widths[id] = clampIntPx(widths[id] + addEach + (i < rem ? 1 : 0));
    }
    const fillTarget = pickLastEligible(columnIds);
    if (fillTarget != null) widths[fillTarget] = Math.max(0, widths[fillTarget] - 1);
    return { widths, totalWidth: sumWidths(columnIds, widths), baseTotalWidth, remaining, mode };
  }
  if (mode === 'fill-specific-column') {
    const target = layout?.fillColumnId;
    const eligible = target && columnIds.includes(target) ? target : pickLastEligible(columnIds);
    if (eligible) {
      widths[eligible] = clampIntPx(widths[eligible] + remaining);
      widths[eligible] = Math.max(0, widths[eligible] - 1);
      return {
        widths,
        totalWidth: sumWidths(columnIds, widths),
        baseTotalWidth,
        remaining,
        mode,
        filledColumnId: eligible,
      };
    }
    return { widths, totalWidth: baseTotalWidth, baseTotalWidth, remaining, mode };
  }
  const last = pickLastEligible(columnIds);
  if (last) {
    widths[last] = clampIntPx(widths[last] + remaining);
    widths[last] = Math.max(0, widths[last] - 1);
  }
  return {
    widths,
    totalWidth: sumWidths(columnIds, widths),
    baseTotalWidth,
    remaining,
    mode,
    filledColumnId: last ?? undefined,
  };
}
