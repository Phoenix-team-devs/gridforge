/**
 * Status-bar selected-count indicator.
 *
 * Precedence: row count wins when both row and range
 * selection are active simultaneously — matches the clipboard-copy precedence
 * (`selectedRows > rangeSelection > focusedCell`).
 *
 * Rendering rules:
 *   - `selectedRows.size > 0`            → "K rows selected" (singular at K === 1)
 *   - else `rangeSelection != null`      → "K cells selected" (singular at K === 1)
 *   - else (neither)                     → component returns `null`
 */
import React from 'react';
import type { RangeSelection } from '@gridforge/react-core';

export interface SelectedCountIndicatorProps {
  selectedRowCount: number;
  rangeSelection: RangeSelection | null;
}

export function SelectedCountIndicator({
  selectedRowCount,
  rangeSelection,
}: SelectedCountIndicatorProps): React.JSX.Element | null {
  if (selectedRowCount > 0) {
    const text =
      selectedRowCount === 1 ? '1 row selected' : `${selectedRowCount} rows selected`;
    return (
      <span className="gf-status-bar__indicator gf-status-bar__indicator--selected-count">
        {text}
      </span>
    );
  }
  if (rangeSelection != null) {
    const rows = Math.abs(rangeSelection.endRow - rangeSelection.startRow) + 1;
    const cols = Math.abs(rangeSelection.endCol - rangeSelection.startCol) + 1;
    const cells = rows * cols;
    const text = cells === 1 ? '1 cell selected' : `${cells} cells selected`;
    return (
      <span className="gf-status-bar__indicator gf-status-bar__indicator--selected-count">
        {text}
      </span>
    );
  }
  return null;
}
