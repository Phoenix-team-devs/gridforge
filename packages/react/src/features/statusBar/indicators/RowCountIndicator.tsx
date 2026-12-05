/**
 * Status-bar row-count indicator.
 *
 * Visual text rules:
 *   - `M === 0`        → "No rows"
 *   - `N === M`        → "N rows" (singular "1 row" at M === 1)
 *   - `N < M`          → "Showing N of M rows"
 *
 * Returns `null` when `config.statusBar.indicators.rowCount === false`.
 */
import React from 'react';

export interface RowCountIndicatorProps {
  /** Post-filter visible row count (`displayRowCount`). */
  displayRowCount: number;
  /** Total logical row count (matches `aria-rowcount` source). */
  totalRowCount: number;
}

export function RowCountIndicator({
  displayRowCount,
  totalRowCount,
}: RowCountIndicatorProps): React.JSX.Element {
  let text: string;
  if (totalRowCount === 0) {
    text = 'No rows';
  } else if (displayRowCount === totalRowCount) {
    text = totalRowCount === 1 ? '1 row' : `${totalRowCount} rows`;
  } else {
    text = `Showing ${displayRowCount} of ${totalRowCount} rows`;
  }
  return (
    <span className="gf-status-bar__indicator gf-status-bar__indicator--row-count">{text}</span>
  );
}
