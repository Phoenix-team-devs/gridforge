/**
 * Body-level portal rendering the ghost preview of a column being dragged.
 * Mounted only while a drag is promoted; positioned via fixed coordinates
 * centered on the pointer (both X and Y) so the ghost floats freely with the
 * cursor across the viewport. Drop resolution is X-only (hit-test against
 * header rects), so pointer-Y position has no effect on the resolved drop
 * target.
 *
 * Virtualization-safe: the overlay is NEVER inside the virtualized row pool; it
 * sits in a body-level portal.
 */
import React from 'react';
import { createPortal } from 'react-dom';
import type { ColumnDragRenderState } from './useColumnDragReorder';

interface DragOverlayProps {
  renderState: ColumnDragRenderState;
}

export function DragOverlay({ renderState }: DragOverlayProps): React.ReactPortal | null {
  if (!renderState.active || !renderState.sourceRect) return null;
  if (typeof document === 'undefined') return null;
  const rect = renderState.sourceRect;
  const halfWidth = rect.width / 2;
  const halfHeight = rect.height / 2;
  const left = renderState.pointerClientX - halfWidth;
  const top = renderState.pointerClientY - halfHeight;
  return createPortal(
    <div
      className="gf-drag-overlay"
      style={{
        position: 'fixed',
        left,
        top,
        width: rect.width,
        height: rect.height,
        pointerEvents: 'none',
        zIndex: 2000,
      }}
      aria-hidden
    >
      <div className="gf-drag-overlay-content">{renderState.sourceLabel ?? ''}</div>
    </div>,
    document.body
  );
}
