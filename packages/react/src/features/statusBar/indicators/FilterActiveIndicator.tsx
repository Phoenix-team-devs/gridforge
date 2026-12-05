/**
 * Status-bar filter-active indicator. Consumes a
 * boolean `filterActive` prop derived by the parent from
 * `isFilterActive(filterModel)`.
 *
 * Renders the text `"Filter active"` when `filterActive` is `true`. Returns
 * `null` when no filter is active. Announces the boolean-predicate toggle via
 * `useGridStatus.announce()` on the polite channel (key
 * `'status-bar-filter-active'`); does NOT announce on filter-value-only changes
 * that leave the boolean unchanged.
 */
import React, { useEffect, useRef } from 'react';
import type { AnnounceOptions } from '../../../a11y/useGridStatus';

export interface FilterActiveIndicatorProps {
  /**
   * Whether any filter is currently active — derived by the parent from
   * `isFilterActive(filterModel)`. Replaces the v1 pre-advanced-filtering
   * `columnFilterCount: number` prop (only the boolean transition matters here).
   */
  filterActive: boolean;
  announce?: (message: string, options?: AnnounceOptions) => void;
}

export function FilterActiveIndicator({
  filterActive,
  announce,
}: FilterActiveIndicatorProps): React.JSX.Element | null {
  const prevActiveRef = useRef<boolean>(filterActive);
  const mountedRef = useRef(false);
  useEffect(() => {
    const wasActive = prevActiveRef.current;
    if (!mountedRef.current) {
      mountedRef.current = true;
      prevActiveRef.current = filterActive;
      return;
    }
    if (filterActive === wasActive) return;
    prevActiveRef.current = filterActive;
    if (!announce) return;
    announce(filterActive ? 'Filter active' : 'Filter cleared', {
      key: 'status-bar-filter-active',
    });
  }, [filterActive, announce]);

  if (!filterActive) return null;
  return (
    <span className="gf-status-bar__indicator gf-status-bar__indicator--filter-active">
      Filter active
    </span>
  );
}
