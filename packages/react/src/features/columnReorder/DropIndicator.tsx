/**
 * 2px vertical insertion-line drop indicator. Positioned at the predicted drop
 * location (computed by `useColumnDragReorder.computeIndicator`).
 *
 * Insertion-line variant, matching the Excel / Numbers / Google Sheets / ag-Grid
 * convention.
 *
 * The indicator is portalled into `document.body` and positioned in fixed
 * coordinates so the line tracks the pointer regardless of which pane the
 * pointer is over.
 */
import React from 'react';
import { createPortal } from 'react-dom';
import type { ColumnDragRenderState } from './useColumnDragReorder';

interface DropIndicatorProps {
  renderState: ColumnDragRenderState;
}

export function DropIndicator({ renderState }: DropIndicatorProps): React.ReactPortal | null {
  if (!renderState.active || !renderState.indicator) return null;
  if (typeof document === 'undefined') return null;
  const ind = renderState.indicator;
  return createPortal(
    <div
      className="gf-drop-indicator"
      style={{
        position: 'fixed',
        left: ind.clientX - 1,
        top: ind.top,
        width: 2,
        height: ind.height,
        pointerEvents: 'none',
        zIndex: 1999,
      }}
      aria-hidden
    />,
    document.body
  );
}
