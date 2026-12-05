import type { GridDomRef } from '@gridforge/react-core';
import { useRef, useCallback } from 'react';

export const SYNTHETIC_DBLCLICK_MS = 400;

export function useInteractionRefs(containerRef: GridDomRef<HTMLDivElement>) {
  // Pointer gesture state
  const lastMouseDownCellRef = useRef<{ rowIndex: number; colIdx: number } | null>(null);
  /** Checkbox-only row range gesture guard (Shift+mousedown handled range; ignore subsequent change). */
  const shiftCheckboxRowRangeActiveRef = useRef(false);
  /**
   * Checkbox row-range anchor (checkbox-only UX).
   * - set on normal checkbox clicks (multi + single)
   * - NOT updated during shift-range extension
   * - reset on header select-all / clear-all
   */
  const checkboxRowAnchorRef = useRef<number | null>(null);
  /** For synthetic double-click: last click cell + time so we can start edit on two clicks within window. */
  const lastClickForSyntheticDblclickRef = useRef<{
    rowIndex: number;
    columnId: string;
    time: number;
  } | null>(null);
  /**
   * True between a right-click mousedown and the cell's `onContextMenu` handler.
   * Some browsers (Chromium) fire a `focus` event on a `tabIndex=0` div as part of
   * the right-click sequence (mousedown → focus → mouseup → contextmenu). That focus
   * routes through `handleCellFocus` → `cellClickBehavior` → `clearSelection() + focusCell()`,
   * which would clear an existing range and re-focus the right-clicked cell BEFORE
   * `handleContextMenuTrigger` gets a chance to apply the Excel "preserve range when
   * inside" rule. The trigger uses this ref to suppress that interim focus update.
   */
  const rightClickInProgressRef = useRef(false);

  // Interaction session tracking
  /** Monotonic pointer interaction id: incremented on every mousedown. Used to ignore blur from the same interaction that opened edit. */
  const interactionIdRef = useRef(0);
  const editOpenedByInteractionIdRef = useRef<number | null>(null);
  const editActivationSourceRef = useRef<'pointer' | 'typing' | 'keyboard' | null>(null);
  /**
   * The key that opened an edit and the cell it opened (`eventKey`). It applies only to
   * that cell's edit session, so a later edit elsewhere (the next row Enter opens) never inherits it.
   */
  const editStartKeyRef = useRef<{ key: string; rowIndex: number; columnId: string } | null>(null);
  const editSessionIdRef = useRef(0);
  const lastEditingCellKeyRef = useRef<string | null>(null);
  const editingVisibilityRef = useRef({ rowInVirtualItems: false, isVisibleInViewport: false });

  // Row hover (kept in refs to avoid full re-render on pointer move)
  const hoveredRowIndexRef = useRef<number | null>(null);

  const setRowHoveredAttribute = useCallback((rowIndex: number, hovered: boolean) => {
    const container = containerRef.current;
    if (!container) return;
    const rows = container.querySelectorAll(`.gf-table-row[data-row-index="${rowIndex}"]`);
    rows.forEach((row) => {
      if (hovered) {
        row.setAttribute('data-row-hovered', 'true');
      } else {
        row.removeAttribute('data-row-hovered');
      }
    });
  }, [containerRef]);

  const handleVirtualRowMouseEnter = useCallback((rowIndex: number) => {
    const prev = hoveredRowIndexRef.current;
    if (prev === rowIndex) return;
    if (prev != null) setRowHoveredAttribute(prev, false);
    hoveredRowIndexRef.current = rowIndex;
    setRowHoveredAttribute(rowIndex, true);
  }, [setRowHoveredAttribute]);

  const handleVirtualRowMouseLeave = useCallback((rowIndex: number) => {
    if (hoveredRowIndexRef.current !== rowIndex) return;
    setRowHoveredAttribute(rowIndex, false);
    hoveredRowIndexRef.current = null;
  }, [setRowHoveredAttribute]);

  // Cell-pointer hover — same JS-driven model as row hover. CSS row/cell-band
  // rules consume `data-cell-pointer-hovered` only (no `:hover` fallback) so
  // virtualized scroll never paints stale `:hover` on a recycled cell DOM.
  //
  // **Constraint**: hover stays encoded as a data-attribute, NOT as a `:hover` pseudo. The pool
  // renderer's slot-DOM reassignment under fast scroll is the
  // structural reason. Reverting to `:hover` would re-introduce stale-hover paint
  // on recycled cells. Any future CSS precedence rewrite MUST
  // preserve this attribute as the sole hover source of truth.
  const hoveredCellRef = useRef<{ rowIndex: number; colId: string } | null>(null);

  const setCellPointerHoveredAttribute = useCallback(
    (rowIndex: number, colId: string, hovered: boolean) => {
      const container = containerRef.current;
      if (!container) return;
      const wrappers = container.querySelectorAll(
        `[data-row-index="${rowIndex}"][data-column-id="${colId}"]`
      );
      wrappers.forEach((wrapper) => {
        const cell = (wrapper.querySelector('.gf-cell') ?? wrapper) as HTMLElement;
        if (hovered) {
          cell.setAttribute('data-cell-pointer-hovered', 'true');
        } else {
          cell.removeAttribute('data-cell-pointer-hovered');
        }
      });
    },
    [containerRef]
  );

  const handleCellPointerEnter = useCallback(
    (rowIndex: number, colId: string) => {
      const prev = hoveredCellRef.current;
      if (prev && prev.rowIndex === rowIndex && prev.colId === colId) return;
      if (prev) setCellPointerHoveredAttribute(prev.rowIndex, prev.colId, false);
      hoveredCellRef.current = { rowIndex, colId };
      setCellPointerHoveredAttribute(rowIndex, colId, true);
    },
    [setCellPointerHoveredAttribute]
  );

  const handleCellPointerLeave = useCallback(
    (rowIndex: number, colId: string) => {
      const prev = hoveredCellRef.current;
      if (!prev || prev.rowIndex !== rowIndex || prev.colId !== colId) return;
      setCellPointerHoveredAttribute(rowIndex, colId, false);
      hoveredCellRef.current = null;
    },
    [setCellPointerHoveredAttribute]
  );

  /**
   * Clear `data-cell-pointer-hovered` from every cell in the container and reset
   * the tracking ref. Called by virtualized pool scroll handlers on pool advance:
   * a slot's underlying cell DOM is recycled to display a different (rowIndex,
   * colId), so any attribute set before the advance points at the wrong cell.
   * The next mouseenter from the user re-establishes correct state.
   */
  const clearAllCellPointerHovered = useCallback(() => {
    const container = containerRef.current;
    if (!container) {
      hoveredCellRef.current = null;
      return;
    }
    const cells = container.querySelectorAll('.gf-cell[data-cell-pointer-hovered="true"]');
    cells.forEach((cell) => cell.removeAttribute('data-cell-pointer-hovered'));
    hoveredCellRef.current = null;
  }, [containerRef]);

  const getNextInteractionId = useCallback(() => {
    interactionIdRef.current += 1;
    return interactionIdRef.current;
  }, []);

  return {
    lastMouseDownCellRef,
    shiftCheckboxRowRangeActiveRef,
    checkboxRowAnchorRef,
    lastClickForSyntheticDblclickRef,
    rightClickInProgressRef,
    interactionIdRef,
    editOpenedByInteractionIdRef,
    editActivationSourceRef,
    editStartKeyRef,
    editSessionIdRef,
    lastEditingCellKeyRef,
    editingVisibilityRef,
    hoveredRowIndexRef,
    setRowHoveredAttribute,
    handleVirtualRowMouseEnter,
    handleVirtualRowMouseLeave,
    hoveredCellRef,
    setCellPointerHoveredAttribute,
    handleCellPointerEnter,
    handleCellPointerLeave,
    clearAllCellPointerHovered,
    getNextInteractionId,
  };
}
