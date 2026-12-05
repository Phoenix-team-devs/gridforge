/**
 * Column drag-resize state and handlers. Basic tier; no license gating.
 * Updates base column size so existing fill layout (computeFillWidths) continues to work.
 */
import { useCallback, useRef, useState } from 'react';
import type { GridColumn } from '@gridforge/react-core';
import {
  getEffectiveWidth,
  getEffectiveMinMax,
  clampWidth,
  type ColumnResizeConfig,
} from './columnResizeUtils';

export interface UseColumnResizeOptions {
  columns: GridColumn<any>[];
  config?: ColumnResizeConfig | null;
  /** Called on double-click resize handle; return desired width to apply auto-fit. */
  onAutoFitRequest?: (columnId: string) => number | void;
  /**
   * True for right-pinned columns. Resize handle flips to the left edge and
   * pointer-move math inverts so dragging left grows the column (consuming
   * space from the center pane) and dragging right shrinks it.
   */
  getIsRightPinned?: (columnId: string) => boolean;
}

export interface ResizeHandleProps {
  'data-column-id': string;
  'data-resize-handle': string;
  'aria-hidden': true;
  style: React.CSSProperties;
  onPointerDown: (e: React.PointerEvent) => void;
  onDoubleClick?: (e: React.MouseEvent) => void;
  onClick: (e: React.MouseEvent) => void;
}

export function useColumnResize(options: UseColumnResizeOptions): {
  columnWidthOverrides: Record<string, number>;
  setColumnWidth: (columnId: string, width: number) => void;
  getResizeHandleProps: (columnId: string, column: GridColumn<any>, index: number) => ResizeHandleProps;
} {
  const { config, onAutoFitRequest, getIsRightPinned } = options;
  const enabled = config?.enabled !== false;

  const [columnWidthOverrides, setColumnWidthOverrides] = useState<Record<string, number>>({});
  const setColumnWidth = useCallback((columnId: string, width: number) => {
    setColumnWidthOverrides((prev) => ({ ...prev, [columnId]: width }));
  }, []);

  const resizeStateRef = useRef<{
    columnId: string;
    startX: number;
    startWidth: number;
    min: number;
    max: number | undefined;
    /** When true (right-pinned columns), drag-left grows the column and drag-right shrinks it. */
    inverted: boolean;
    /** The column's override before the drag, restored if the drag is cancelled. */
    prevOverride: number | undefined;
  } | null>(null);

  const handlePointerMove = useCallback(
    (e: PointerEvent) => {
      const state = resizeStateRef.current;
      if (!state) return;
      const deltaX = e.clientX - state.startX;
      const adjustedDelta = state.inverted ? -deltaX : deltaX;
      const newWidth = clampWidth(state.startWidth + adjustedDelta, state.min, state.max);
      setColumnWidthOverrides((prev) => ({ ...prev, [state.columnId]: newWidth }));
    },
    []
  );

  // Declared before use so endResize / handleContextMenu can reference each other.
  const contextMenuListenerRef = useRef<(e: MouseEvent) => void>(() => {});

  const handlePointerUp = useCallback(() => {
    resizeStateRef.current = null;
    document.removeEventListener('pointermove', handlePointerMove);
    document.removeEventListener('pointerup', handlePointerUp);
    document.removeEventListener('pointercancel', handlePointerUp);
    document.removeEventListener('contextmenu', contextMenuListenerRef.current, true);
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
  }, [handlePointerMove]);

  // A context menu opening means this press was a secondary click, not a drag.
  // macOS Control+click arrives as a PRIMARY press (`button === 0`, `ctrlKey: true`) and
  // only then fires `contextmenu`, so the button guard in onPointerDown cannot see it.
  // Cancel the drag here instead — on every platform — and put the width back, so moving
  // the pointer to dismiss the menu no longer resizes the column. The menu itself is left
  // to open (whether the handle should suppress it is an open question).
  const handleContextMenu = useCallback(() => {
    const state = resizeStateRef.current;
    if (!state) return;
    const { columnId, prevOverride } = state;
    setColumnWidthOverrides((prev) => {
      const next = { ...prev };
      if (prevOverride === undefined) delete next[columnId];
      else next[columnId] = prevOverride;
      return next;
    });
    handlePointerUp();
  }, [handlePointerUp]);
  contextMenuListenerRef.current = handleContextMenu;

  const startResize = useCallback(
    (columnId: string, column: GridColumn<any>, index: number, clientX: number) => {
      if (!enabled) return;
      const currentOverride = columnWidthOverrides[columnId];
      const startWidth = getEffectiveWidth(column, index, currentOverride, config);
      const { min, max } = getEffectiveMinMax(column, index, config);
      const inverted = getIsRightPinned?.(columnId) === true;
      resizeStateRef.current = {
        columnId,
        startX: clientX,
        startWidth,
        min,
        max,
        inverted,
        prevOverride: currentOverride,
      };
      document.addEventListener('pointermove', handlePointerMove);
      document.addEventListener('pointerup', handlePointerUp);
      document.addEventListener('pointercancel', handlePointerUp);
      document.addEventListener('contextmenu', handleContextMenu, true);
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
    },
    [
      enabled,
      config,
      columnWidthOverrides,
      getIsRightPinned,
      handlePointerMove,
      handlePointerUp,
      handleContextMenu,
    ]
  );

  const handleAutoFit = useCallback(
    (columnId: string, column: GridColumn<any>, index: number) => {
      if (!onAutoFitRequest) return;
      const width = onAutoFitRequest(columnId);
      if (typeof width === 'number' && width > 0) {
        const { min, max } = getEffectiveMinMax(column, index, config);
        const clamped = clampWidth(width, min, max);
        setColumnWidthOverrides((prev) => ({ ...prev, [columnId]: clamped }));
      }
    },
    [onAutoFitRequest, config]
  );

  const getResizeHandleProps = useCallback(
    (columnId: string, column: GridColumn<any>, index: number): ResizeHandleProps => {
      // Right-pinned columns: handle on the LEFT edge (the boundary where the pinned pane
      // meets the center pane). Drag-left grows the column leftward into the center; drag-right
      // shrinks it. All other columns: handle on the RIGHT edge with conventional drag math.
      const isRightPinned = getIsRightPinned?.(columnId) === true;
      const positionStyle: React.CSSProperties = isRightPinned
        ? { position: 'absolute', top: 0, left: 0, width: 8, height: '100%', cursor: 'col-resize' }
        : { position: 'absolute', top: 0, right: 0, width: 8, height: '100%', cursor: 'col-resize' };
      return {
        'data-column-id': columnId,
        'data-resize-handle': 'true',
        // Pointer-only (no focus, no keys), so hidden from assistive tech;
        // otherwise its name joins the header's accessible name.
        'aria-hidden': true,
        style: { ...positionStyle, zIndex: 1 },
        onPointerDown: (e: React.PointerEvent) => {
          // Primary button only: `pointerdown` fires for EVERY button,
          // so a right-click used to start a drag underneath the native context
          // menu, and dismissing the menu moved the pointer and resized the column.
          // The early return leaves the event untouched for non-primary buttons, so
          // the handle behaves like the header around it (native menu opens).
          // `button === 0` also covers touch and pen taps (PointerEvent spec).
          // NOT covered here: macOS Control+click reports `button === 0` with
          // `ctrlKey` — that drag is cancelled by handleContextMenu instead.
          if (e.button !== 0) return;
          e.preventDefault();
          e.stopPropagation();
          (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
          startResize(columnId, column, index, e.clientX);
        },
        // Stop the synthesized click from bubbling to the parent <th> after a drag —
        // sortable headers register onClick={...toggleSorting()} on the <th>, and stopping
        // pointerdown propagation does NOT stop the subsequent click event (separate event).
        // Without this, every resize on a sortable column would also toggle sort.
        onClick: (e: React.MouseEvent) => {
          e.stopPropagation();
        },
        // Position 2: `onDoubleClick` is gated only by `onAutoFitRequest` presence,
        // independent of `enabled`. The upstream `useColumnPipeline` returns `undefined`
        // from the callback when `autoSize === false`, so dblclick fires but
        // `handleAutoFit` short-circuits in that case. When `enabled === false` AND
        // `autoSize === true`, dblclick still fires and autosize works.
        onDoubleClick: onAutoFitRequest
          ? (e: React.MouseEvent) => {
              e.preventDefault();
              e.stopPropagation();
              handleAutoFit(columnId, column, index);
            }
          : undefined,
      };
    },
    [startResize, onAutoFitRequest, handleAutoFit, getIsRightPinned]
  );

  return {
    columnWidthOverrides,
    setColumnWidth,
    getResizeHandleProps,
  };
}
