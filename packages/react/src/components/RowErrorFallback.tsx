import React from 'react';
import { gridMessages } from '../a11y/gridMessages';

export interface RowErrorFallbackProps {
  rowIndex: number;
  columnCount: number;
}

/**
 * Per-row fallback used when `<GridErrorBoundary scope="row">` trips. Renders
 * a single full-row cell that spans the row's columns so the row-index
 * navigation surface is uninterrupted.
 */
export function RowErrorFallback({ rowIndex, columnCount }: RowErrorFallbackProps): React.ReactElement {
  return (
    <div
      role="cell"
      aria-colspan={columnCount}
      className="gf-row-error-fallback gf-table-cell"
      style={{
        flex: 1,
        display: 'flex',
        alignItems: 'center',
        padding: '0 8px',
        boxSizing: 'border-box',
      }}
    >
      {gridMessages.rowRenderError(rowIndex)}
    </div>
  );
}
