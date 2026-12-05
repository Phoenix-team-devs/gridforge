/**
 * Status-bar sort-active indicator.
 *
 * Visual text:
 *   - `sortColumnCount === 1` → "Sort active (1 column)"
 *   - `sortColumnCount > 1`   → "Sort active (N columns)"
 *   - `sortColumnCount === 0` → component returns `null`
 *
 * Announces the boolean-predicate toggle via `useGridStatus.announce()` on
 * the polite channel (key `'status-bar-sort-active'`). Per-column sort-applied
 * announcements remain owned by the existing `gridMessages.sortApplied` /
 * `sortCleared` surface elsewhere in the grid — this indicator emits only the
 * structural-state-toggle announcement.
 */
import React, { useEffect, useRef } from 'react';
import type { AnnounceOptions } from '../../../a11y/useGridStatus';

export interface SortActiveIndicatorProps {
  sortColumnCount: number;
  announce?: (message: string, options?: AnnounceOptions) => void;
}

export function SortActiveIndicator({
  sortColumnCount,
  announce,
}: SortActiveIndicatorProps): React.JSX.Element | null {
  const prevActiveRef = useRef<boolean>(sortColumnCount > 0);
  const mountedRef = useRef(false);
  useEffect(() => {
    const isActive = sortColumnCount > 0;
    const wasActive = prevActiveRef.current;
    if (!mountedRef.current) {
      mountedRef.current = true;
      prevActiveRef.current = isActive;
      return;
    }
    if (isActive === wasActive) return;
    prevActiveRef.current = isActive;
    if (!announce) return;
    announce(isActive ? 'Sort active' : 'Sort cleared', {
      key: 'status-bar-sort-active',
    });
  }, [sortColumnCount, announce]);

  if (sortColumnCount === 0) return null;
  const text =
    sortColumnCount === 1
      ? 'Sort active (1 column)'
      : `Sort active (${sortColumnCount} columns)`;
  return (
    <span className="gf-status-bar__indicator gf-status-bar__indicator--sort-active">{text}</span>
  );
}
