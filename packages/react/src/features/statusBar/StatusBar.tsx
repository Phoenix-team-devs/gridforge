/**
 * Status / aggregation bar root component.
 *
 * Layout slot: rendered as a sibling of `.gf-table-wrapper` inside `.gf-container`
 * (the host slot is in `Grid.tsx`).
 *
 * Composition:
 *   <div class="gf-status-bar" role="region" aria-label="gf-status-bar">
 *     <div class="gf-status-bar__indicators">{indicators}</div>
 *     <div class="gf-status-bar__aggregation-panels">{panels}</div>
 *   </div>
 *
 * Empty-bar rule: when no indicators are visible AND no
 * aggregation panels would render, the bar still renders the wrapper `<div>`
 * (zero-height, preserves the layout slot, avoids mid-session layout shift
 * when state flips). The bar root component is mounted/unmounted by the parent
 * Grid based on `config.statusBar.enabled` — when `enabled === false`, the
 * parent does not render `<StatusBar>` at all.
 */
import React from 'react';
import type { Row } from '@tanstack/react-table';
import type { RangeSelection, StatusBarConfig, GridColumn } from '@gridforge/react-core';
import type { AnnounceOptions } from '../../a11y/useGridStatus';
import { RowCountIndicator } from './indicators/RowCountIndicator';
import { SelectedCountIndicator } from './indicators/SelectedCountIndicator';
import { FilterActiveIndicator } from './indicators/FilterActiveIndicator';
import { SortActiveIndicator } from './indicators/SortActiveIndicator';
import { PageIndicator } from './indicators/PageIndicator';
import { getGridModule } from '../../modules/gridModule';

export interface StatusBarProps<TData> {
  statusBarConfig: StatusBarConfig | undefined;
  /** Post-filter visible row count. */
  displayRowCount: number;
  /** Total logical row count (`aria-rowcount` source). */
  totalRowCount: number;
  /** Selected-row set size. */
  selectedRowCount: number;
  /** Active range selection, if any. */
  rangeSelection: RangeSelection | null;
  /**
   * Whether any filter is currently active. Derived by the parent from
   * `isFilterActive(filterModel)`. Replaces the v1
   * pre-advanced-filtering `columnFilterCount: number` prop — the
   * `FilterActiveIndicator` only cares about the boolean transition.
   */
  filterActive: boolean;
  /** Number of active sort entries. */
  sortColumnCount: number;
  /** Resolved column array (post column-order — same shape Grid.tsx already uses). */
  columns: GridColumn<TData>[];
  /** Filtered + sorted TanStack rows; consumed by aggregation panels per engine D.5. */
  aggregationRows: readonly Row<TData>[];
  /** Locale for the column display formatter. */
  defaultLocale?: string;
  /** Screen-reader announce channel from `useGridStatus()`. */
  announce?: (message: string, options?: AnnounceOptions) => void;
}

export function StatusBar<TData>({
  statusBarConfig,
  displayRowCount,
  totalRowCount,
  selectedRowCount,
  rangeSelection,
  filterActive,
  sortColumnCount,
  columns,
  aggregationRows,
  defaultLocale,
  announce,
}: StatusBarProps<TData>): React.JSX.Element {
  // Per-indicator opt-out (default `true`).
  const indicatorsConfig = statusBarConfig?.indicators;
  const showRowCount = indicatorsConfig?.rowCount !== false;
  const showSelectedCount = indicatorsConfig?.selectedCount !== false;
  const showFilterActive = indicatorsConfig?.filterActive !== false;
  const showSortActive = indicatorsConfig?.sortActive !== false;
  const showPageIndicator = indicatorsConfig?.pageIndicator !== false;

  // Aggregation panels master switch (default `true`). The panels are the module's
  // (`GridModule.AggregationPanels`, `@gridforge/react-pro`); without it the wrapper stays empty.
  // Not named `AggregationPanels`: the mirror audit flags any free-package declaration that
  // shares a Pro export's name.
  const ModuleAggregationPanels = getGridModule()?.AggregationPanels;
  const showAggregationPanels =
    statusBarConfig?.aggregationPanels !== false && ModuleAggregationPanels != null;

  return (
    <div className="gf-status-bar" role="region" aria-label="gf-status-bar">
      <div className="gf-status-bar__indicators">
        {showRowCount && (
          <RowCountIndicator
            displayRowCount={displayRowCount}
            totalRowCount={totalRowCount}
          />
        )}
        {showSelectedCount && (
          <SelectedCountIndicator
            selectedRowCount={selectedRowCount}
            rangeSelection={rangeSelection}
          />
        )}
        {showFilterActive && (
          <FilterActiveIndicator
            filterActive={filterActive}
            announce={announce}
          />
        )}
        {showSortActive && (
          <SortActiveIndicator
            sortColumnCount={sortColumnCount}
            announce={announce}
          />
        )}
        {showPageIndicator && <PageIndicator />}
      </div>
      <div className="gf-status-bar__aggregation-panels">
        {showAggregationPanels && ModuleAggregationPanels ? (
          <ModuleAggregationPanels
            columns={columns as GridColumn<any>[]}
            rows={aggregationRows as readonly Row<any>[]}
            defaultLocale={defaultLocale}
          />
        ) : null}
      </div>
    </div>
  );
}
