/**
 * Renders a single body cell (td or div) with shared focus/edit/selection behavior.
 * Used by both virtualized (div) and non-virtualized (td) row rendering to avoid
 * duplicating getCellRenderFlags, handlers, and flexRender logic.
 */
import React, { useMemo } from 'react';
import { flexRender } from '@gridforge/react-core/table/flexRender';
import type { Cell } from '@gridforge/react-core';
import { getCellRenderFlags } from '@gridforge/react-core';
import type {
  GridEngineState,
  GridEngineCommands,
  EditingActivation,
} from '@gridforge/react-core';
import type { GridInteractionResult } from '../modules/gridModule';
import {
  CellConditionalFormattingContext,
  type CellConditionalFormattingData,
} from './CellConditionalFormattingContext';

export interface GridBodyCellProps {
  as: 'td' | 'div';
  cell: Cell<any, unknown>;
  rowIndex: number;
  columnId: string;
  globalColIdx: number;
  size: number;
  engineState: GridEngineState;
  engineCommands: GridEngineCommands;
  config:
    | {
        editing?: { enabled?: boolean };
        selection?: { cell?: 'none' | 'single' | 'multi'; row?: 'none' | 'single' | 'multi' };
        styles?: { row?: React.CSSProperties };
      }
    | undefined;
  isCellEditable: ((rowIndex: number, columnId: string, rowRef?: any) => boolean) | undefined;
  rowOriginal?: any;
  onCellMouseDown: (rowIndex: number, columnId: string, globalColIdx: number, e: React.MouseEvent) => void;
  onFocusCell: (rowIndex: number, columnId: string, globalColIdx: number, event?: React.MouseEvent) => void;
  /** Engine click handler: commit editing cell if different, clear selection, focus clicked cell. Called on click so click-away commits. */
  onCellClick?: (rowIndex: number, columnId: string, globalColIdx: number, e?: React.MouseEvent) => void;
  /** Called before starting edit from single-click so prior selection is cleared before focus/range update. */
  onClearSelectionBeforeEdit?: () => void;
  onStartEdit: (rowIndex: number, columnId: string, interactionId?: number) => void;
  /** Called at start of mousedown to get the current pointer interaction id (for blur guard). */
  getNextInteractionId: () => number;
  /**
   * Basic-tier consumer `getCellClass` callback result. Threaded
   * through `CellConditionalFormattingContext` and applied on the INNER
   * `<div class="gf-cell">` — NOT on the outer `.gf-virtualized-cell`
   * wrapper rendered by this component. The inner cell is the consistent
   * rendering target for ALL consumer-class injection so text-style
   * properties (font-weight, color) the consumer authors take effect
   * (the outer wrapper's font/color would be shadowed by `.gf-cell`'s
   * own explicit declarations in `base.css`).
   */
  cellClassName?: string;
  /** Merged onto the cell wrapper (e.g. position: sticky for unified pinned columns). */
  extraCellStyle?: React.CSSProperties;
  /** Explicit activation triggers only; empty/undefined = no click/dblclick starts edit. single-click is immediate; dblclick only when 'double-click' in list. */
  editingActivation?: EditingActivation[];
  /** Cell-pointer hover (set/clear `data-cell-pointer-hovered`). Single source of truth for
   *  cell-band paint — CSS rules consume only this attribute, no `:hover` fallback. */
  onCellPointerEnter?: (rowIndex: number, colId: string) => void;
  onCellPointerLeave?: (rowIndex: number, colId: string) => void;
  /**
   * The module's per-cell decoration (`GridInteractionResult.decorateCell`), called on every render
   * with this cell's row, column and value; the result reaches `BaseCell` through the cell context
   * and is painted on the inner `.gf-cell`. Absent: no decoration.
   */
  decorateCell?: GridInteractionResult['decorateCell'];
}

function GridBodyCellInner({
  as: Component,
  cell,
  rowIndex,
  columnId,
  globalColIdx,
  size,
  engineState,
  engineCommands,
  config,
  isCellEditable,
  rowOriginal,
  onCellMouseDown,
  onFocusCell,
  onCellClick,
  onClearSelectionBeforeEdit,
  onStartEdit,
  getNextInteractionId,
  cellClassName = '',
  extraCellStyle,
  editingActivation,
  onCellPointerEnter,
  onCellPointerLeave,
  decorateCell,
}: GridBodyCellProps): React.ReactElement {
  const cellFlags = getCellRenderFlags(
    engineState,
    engineCommands,
    config,
    rowIndex,
    columnId,
    globalColIdx,
    isCellEditable ?? undefined,
    rowOriginal
  );

  // Outer wrapper carries only the base layout class. The consumer's
  // `getCellClass` slot (carried in `cellClassName`) is threaded through
  // `CellConditionalFormattingContext` and applied on the INNER `.gf-cell`
  // alongside CF marker/payload classes — see the rationale on the
  // context type. This makes the inner cell the single, consistent target
  // for ALL consumer-injected classes.
  // `gf-cell-host-in-range` marks the OUTER wrapper while the inner cell is in a
  // selected range. The wrapper owns the vertical gridline
  // borders, and every wrapper carries BOTH border-left and border-right — between
  // two columns that stacks two 1px lines. Invisible seam on a white background,
  // but inside the selection fill it read as a fat washed-out band. The CSS keyed
  // on this class collapses the pair to one line and tints it for the fill.
  const className =
    (Component === 'td' ? 'gf-table-cell' : 'gf-virtualized-cell gf-table-cell') +
    (cellFlags.isInRange ? ' gf-cell-host-in-range' : '');

  // Outer-wrapper style carries layout-only properties; the module's decoration lands on the inner
  // `.gf-cell` (`CellConditionalFormattingContext`).
  const style: React.CSSProperties = {
    ...(Component === 'div'
      ? { minWidth: size, width: size, maxWidth: size, boxSizing: 'border-box' }
      : { minWidth: size, width: size, maxWidth: size, boxSizing: 'border-box' }),
    ...extraCellStyle,
  };

  // No memo on the decoration: a memo would save no render (`BaseCell`
  // re-renders under its parent anyway); it is recomputed on every render of this cell, a subset
  // of the renders that recomputed it in earlier versions.
  const decoration = decorateCell?.(rowOriginal, columnId, cell.getValue()) ?? null;
  // ARIA grid pattern.
  // `aria-colindex` is 1-indexed per WAI-ARIA spec; `globalColIdx` is the visual column
  // index in `unifiedNavColumnIds` order. `aria-selected` is set only when the active selection
  // mode is enabled (explicit `false` reads as "not selected"; absent means "selectability
  // undefined", which is correct when `selection.cell: 'none'`).
  // These land on the INNER `.gf-cell` (through the context), not on this wrapper:
  // the inner element is the one that takes DOM focus, and a focused element with no role was
  // announced as "empty group" with no column or row.
  const cellSelectionMode = config?.selection?.cell ?? 'single';
  const ariaSelected =
    cellSelectionMode === 'none' ? undefined : cellFlags.isFocused || cellFlags.isInRange;
  const ariaColIndex = globalColIdx + 1;
  const cfContextValue = useMemo<CellConditionalFormattingData>(() => {
    const hasBasicCellClass = cellClassName != null && cellClassName !== '';
    return {
      decoration,
      basicCellClassName: hasBasicCellClass ? cellClassName : null,
      ariaColIndex,
      ariaSelected,
    };
  }, [decoration, cellClassName, ariaColIndex, ariaSelected]);

  const effectiveActivation: EditingActivation[] = Array.isArray(editingActivation)
    ? editingActivation
    : [];

  // Single-click activation: authoritative path is mousedown (reliable); do not use click/capture for single-click.
  const handleMouseDown = (e: React.MouseEvent) => {
    const interactionId = getNextInteractionId();
    const target = e.target as HTMLElement;
    const targetInsideEditor = !!target.closest('input, textarea, [contenteditable], .react-datepicker-wrapper');
    const includesSingleClick = effectiveActivation.includes('single-click');
    if (e.button !== 0 || e.detail !== 1) {
      onCellMouseDown(rowIndex, columnId, globalColIdx, e);
      return;
    }
    if (targetInsideEditor) {
      onCellMouseDown(rowIndex, columnId, globalColIdx, e);
      return;
    }
    if (
      includesSingleClick &&
      !cellFlags.isEditing &&
      cellFlags.canEdit
    ) {
      // Clear prior selection so the previous cell (e.g. post-Enter target) does not remain
      // visually selected; then run the same focus/selection update as normal mousedown.
      onClearSelectionBeforeEdit?.();
      onCellMouseDown(rowIndex, columnId, globalColIdx, e);
      onStartEdit(rowIndex, columnId, interactionId);
      return;
    }
    onCellMouseDown(rowIndex, columnId, globalColIdx, e);
  };

  const handleClick = (e: React.MouseEvent) => {
    if (!(e.currentTarget as HTMLElement).contains(e.target as Node)) return;
    if (cellFlags.isEditing) return;
    onCellClick?.(rowIndex, columnId, globalColIdx, e);
    onFocusCell(rowIndex, columnId, globalColIdx, e);
  };

  // Double-click: start edit when 'double-click' is in activation (native dblclick only).
  const handleDoubleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    if (!effectiveActivation.includes('double-click')) return;
    if (cellFlags.isEditing) return;
    if (cellFlags.canEdit) onStartEdit(rowIndex, columnId);
  };

  // The wrapper carries no cell role (both renderers pass `as="div"`). As a div it is
  // `role="none"`: a generic element between the row and its cell stops VoiceOver
  // moving down a column.
  return (
    <Component
      role={Component === 'div' ? 'none' : undefined}
      data-row-index={rowIndex}
      // The wrapper's 0-based visual column for CSS (the first-column focus and
      // range left line), since `aria-colindex` now sits on the inner gridcell.
      data-col-index={globalColIdx}
      data-column-id={columnId}
      className={className}
      style={style}
      onMouseDown={handleMouseDown}
      onClick={handleClick}
      onDoubleClick={handleDoubleClick}
      onMouseEnter={onCellPointerEnter ? () => onCellPointerEnter(rowIndex, columnId) : undefined}
      onMouseLeave={onCellPointerLeave ? () => onCellPointerLeave(rowIndex, columnId) : undefined}
    >
      <CellConditionalFormattingContext.Provider value={cfContextValue}>
        {flexRender(cell.column.columnDef.cell, cell.getContext() as any)}
      </CellConditionalFormattingContext.Provider>
    </Component>
  );
}

/**
 * Memoised so a column-window shift re-renders only the slots whose column changed.
 *
 * One half of a pair: `computeColumnSlotAssignments` recycles slots modulo a STABLE
 * capacity, so a k-column shift reassigns exactly k slots — this memo is what lets the
 * other slots bail out. (Alone it buys nothing: under the old sequential assignment
 * every slot's column changed every shift and the memo correctly never fired.)
 *
 * The comparator enumerates EVERY field of `GridBodyCellProps`; if a prop is added to
 * the interface it MUST be added here, or cells go stale. `editing`/`selection`/`styles`
 * are nested inside `config` and covered by its identity check.
 * `engineState` is compared field-wise on the same six fields the row-level memos use
 * (`NonVirtualRowRenderer` / `PooledVirtualRowRenderer`): focus and changed-cell chrome
 * are applied imperatively via DOM class/attribute mutation and deliberately do not
 * travel through props (see `useCellFocusManager`).
 */
type Range = { startRow: number; startCol: number; endRow: number; endCol: number } | null | undefined;

/**
 * A cell's range chrome depends only on its own membership and its four
 * neighbours' (`getRangeEdgeClasses`). Comparing `rangeSelection` by identity made
 * EVERY pooled cell re-render on every drag step (measured ~68 ms/step at 45 rows ×
 * 10 columns); this compares that 5-cell neighbourhood instead, so a step re-renders
 * only the cells whose chrome changes.
 */
function rangeSignature(range: Range, r: number, c: number): number {
  if (!range) return 0;
  const r0 = Math.min(range.startRow, range.endRow);
  const r1 = Math.max(range.startRow, range.endRow);
  const c0 = Math.min(range.startCol, range.endCol);
  const c1 = Math.max(range.startCol, range.endCol);
  const inR = (rr: number, cc: number) => rr >= r0 && rr <= r1 && cc >= c0 && cc <= c1;
  return (
    (inR(r, c) ? 1 : 0) |
    (inR(r - 1, c) ? 2 : 0) |
    (inR(r + 1, c) ? 4 : 0) |
    (inR(r, c - 1) ? 8 : 0) |
    (inR(r, c + 1) ? 16 : 0)
  );
}

export const GridBodyCell = React.memo(GridBodyCellInner, (prev, next) =>
  prev.as === next.as &&
  prev.cell === next.cell &&
  prev.rowIndex === next.rowIndex &&
  prev.columnId === next.columnId &&
  prev.globalColIdx === next.globalColIdx &&
  prev.size === next.size &&
  prev.engineState.editingCell === next.engineState.editingCell &&
  prev.engineState.isEditing === next.engineState.isEditing &&
  prev.engineState.validationError === next.engineState.validationError &&
  (prev.engineState.rangeSelection === next.engineState.rangeSelection ||
    rangeSignature(prev.engineState.rangeSelection, prev.rowIndex, prev.globalColIdx) ===
      rangeSignature(next.engineState.rangeSelection, next.rowIndex, next.globalColIdx)) &&
  prev.engineState.selectedRowKeys === next.engineState.selectedRowKeys &&
  // `isSelecting` is deliberately absent: no cell reads it in render; the drag extend
  // reads it at event time (`@gridforge/react-pro`). Comparing it re-rendered every pooled
  // cell at the start and end of each drag.
  prev.engineCommands === next.engineCommands &&
  prev.config === next.config &&
  prev.isCellEditable === next.isCellEditable &&
  prev.rowOriginal === next.rowOriginal &&
  prev.onCellMouseDown === next.onCellMouseDown &&
  prev.onFocusCell === next.onFocusCell &&
  prev.onCellClick === next.onCellClick &&
  prev.onClearSelectionBeforeEdit === next.onClearSelectionBeforeEdit &&
  prev.onStartEdit === next.onStartEdit &&
  prev.getNextInteractionId === next.getNextInteractionId &&
  prev.cellClassName === next.cellClassName &&
  prev.extraCellStyle === next.extraCellStyle &&
  prev.editingActivation === next.editingActivation &&
  prev.onCellPointerEnter === next.onCellPointerEnter &&
  prev.onCellPointerLeave === next.onCellPointerLeave &&
  prev.decorateCell === next.decorateCell
);
