import { formatValue } from '@gridforge/core';
import type { ColumnFormat, FormatValueOptions } from '@gridforge/core';
import type { GridColumn } from '../../types';
import { getColumnId } from '../../engine/descriptors';

/**
 * Pure quick-filter predicate factory.
 *
 * Builds a row predicate for the quick-filter (single global search) feature.
 * The predicate is AND-composed with the column-filter `FilterExpression` tree
 * inside `filterExpressionGlobalFilterFn` (`@gridforge/react`'s
 * `useGridTable.ts`); this module owns ONLY the matcher logic and is fully
 * pure — no React, no DOM, no side effects.
 *
 * Match semantics (DISPLAY + RAW, engineer-confirmed 2026-06-05): for a
 * non-empty normalized query, a row passes iff the query is a case-insensitive
 * substring of EITHER candidate string of AT LEAST ONE column (OR across
 * columns, first-match short-circuit). Per cell, two candidates are tested:
 *
 *  1. **Display string** — `formatValue(rawValue, optionsFromColumnMetaFormat)`
 *     lowercased, when the column declares `meta.format`. This makes a number /
 *     currency column match its FORMATTED display (e.g. `1,200` / `$1,200.00`).
 *  2. **Raw string** — `String(rawValue)` lowercased, ALWAYS tested in addition
 *     to the display string, so the underlying value matches even when its
 *     display differs (e.g. a `currency` cell raw `1200` matches a typed
 *     `1200`). A column with no `meta.format` (or a custom `renderCell`, which
 *     `formatValue` cannot observe) has display === raw, so it is effectively
 *     matched on the raw string alone — the v1 documented limitation
 *     (`column.quickFilterMatcher` deep-match is a planned Pro feature).
 *
 * `null` / `undefined` cells coerce to `''` and contribute no match.
 *
 * @param query        Raw quick-filter query. Normalized here via
 *                     `trim().toLowerCase()`. A normalized-empty query yields a
 *                     pass-through predicate (`() => true`) — the quick filter
 *                     is inactive and the column-filter tree alone decides
 *                     visibility.
 * @param columns      The enhanced grid columns. Each column's id is resolved
 *                     via `getColumnId` (matching the rest of the engine) so
 *                     the predicate's `getValue(columnId)` lookups align with
 *                     the row model.
 * @param defaultLocale Grid-level default locale
 *                     (`config.formatting.defaultLocale`), threaded into
 *                     `formatValue` options exactly as the per-column filter
 *                     context derives it.
 * @returns A predicate `(rowOriginal, getValue) => boolean`. `rowOriginal` is
 *          accepted for signature symmetry with the filter pipeline but the
 *          matcher reads values exclusively through `getValue(columnId)`.
 */
export function createQuickFilterPredicate(
  query: string,
  columns: readonly GridColumn<any>[],
  defaultLocale?: string,
): (rowOriginal: unknown, getValue: (columnId: string) => unknown) => boolean {
  const normalized = query.trim().toLowerCase();

  // Empty / whitespace-only query → pass-through (quick filter inactive).
  if (normalized.length === 0) {
    return () => true;
  }

  // Precompute the per-column lookup ONCE (id + derived format options), so the
  // returned predicate does no column-shape work per row. Mirrors the
  // `meta.format`→options derivation used by the per-column filter context
  // (`useGridTable.ts`) and the aggregation bar.
  const columnDescriptors: Array<{
    columnId: string;
    formatOptions: FormatValueOptions | null;
  }> = [];

  for (let i = 0; i < columns.length; i++) {
    const col = columns[i];
    const columnId = getColumnId(col, i);
    const colMeta = (col as { meta?: { format?: ColumnFormat } }).meta;
    const columnFormat = colMeta?.format;
    // `FormatValueOptions extends ColumnFormat` — the derivation is simply the
    // column's declarative format plus the grid-level default locale fallback.
    const formatOptions: FormatValueOptions | null = columnFormat
      ? { ...columnFormat, defaultLocale }
      : null;
    columnDescriptors.push({ columnId, formatOptions });
  }

  return (_rowOriginal, getValue): boolean => {
    for (let i = 0; i < columnDescriptors.length; i++) {
      const { columnId, formatOptions } = columnDescriptors[i];
      const rawValue = getValue(columnId);

      // null / undefined → '' (no match contribution).
      const rawString = rawValue == null ? '' : String(rawValue).toLowerCase();
      if (rawString.length > 0 && rawString.includes(normalized)) {
        return true;
      }

      // Display candidate — only when the column declares a `meta.format`.
      if (formatOptions != null) {
        const displayString = formatValue(rawValue, formatOptions).toLowerCase();
        // Skip a redundant compare when display === raw (already tested).
        if (
          displayString.length > 0 &&
          displayString !== rawString &&
          displayString.includes(normalized)
        ) {
          return true;
        }
      }
    }
    return false;
  };
}
