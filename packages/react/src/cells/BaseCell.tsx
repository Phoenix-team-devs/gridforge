import React, { memo, useContext } from 'react';
import { InsideGridcellContext } from '@gridforge/react-core';
import { CellConditionalFormattingContext } from '../components/CellConditionalFormattingContext';

interface BaseCellProps {
  className?: string;
  style?: React.CSSProperties;
  onClick?: (e: React.MouseEvent) => void;
  onDoubleClick?: (e?: React.MouseEvent) => void;
  onFocus?: (e: React.FocusEvent<HTMLDivElement>) => void;
  onMouseEnter?: (e: React.MouseEvent) => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLDivElement>) => void;
  onBlur?: (e: React.FocusEvent<HTMLDivElement>) => void;
  onContextMenu?: (e: React.MouseEvent) => void;
  children?: React.ReactNode;
  isEditing?: boolean;
  isFocused?: boolean;
  isInRange?: boolean;
  /** When true, applies invalid/error styling (e.g. red outline). */
  isInvalid?: boolean;
  /**
   * When set, controls `gf-cell-editing` only. `tabIndex` still follows `isEditing`
   * (e.g. overlay stub: editing session but no inline editing chrome).
   */
  editingChrome?: boolean;
  /** When set, controls `gf-cell-focused` only (useful for overlay stubs). */
  focusChrome?: boolean;
  /** When set, controls `gf-cell-in-range` only (useful for overlay stubs). */
  rangeChrome?: boolean;
  /** Sheets-style perimeter ring: range-edge classes this cell contributes
   *  (`gf-cell-range-top` etc.). Applied only while the range
   *  chrome shows. */
  rangeEdgeClassName?: string;
  /** When set, controls `gf-cell-invalid` only (defaults to `isInvalid`). */
  invalidChrome?: boolean;
  /** For grid to find cell input (e.g. after digit-key start edit) */
  dataRowIndex?: number;
  dataColumnId?: string;
  /** Native title (tooltip) for the cell. */
  title?: string;
  /**
   * Optional prefix slot rendered BEFORE `children` inside the cell content
   * area. The slot sits on `BaseCell`, NOT
   * `GridBodyCell`.
   *
   * Phase C — the Pro module's icon set lands here through the cell context. The slot
   * is INTERNAL at v1; consumers cannot inject icons directly through this
   * prop (no top-level prop wires it from `<GridForge>`). The slot exists
   * for forward-compat with future features that need a prefix area.
   *
   * When `iconPrefix` is set, it renders inside a `<span class="gf-cf-icon-prefix">`
   * wrapper so the CSS positioning rules apply uniformly.
   *
   * NOTE: when `CellConditionalFormattingContext` provides an `iconPrefix`,
   * the context value takes precedence over this prop. The prop remains for
   * any direct callers that pass an icon outside the CF pipeline.
   */
  iconPrefix?: React.ReactNode;
}

export const BaseCell = memo<BaseCellProps>(
  ({
    isEditing,
    isFocused,
    isInRange,
    isInvalid,
    editingChrome,
    focusChrome,
    rangeChrome,
    rangeEdgeClassName,
    invalidChrome,
    className = '',
    style,
    onClick,
    onDoubleClick,
    onFocus,
    onMouseEnter,
    onKeyDown,
    onBlur,
    onContextMenu,
    children,
    dataRowIndex,
    dataColumnId,
    title,
    iconPrefix,
  }) => {
    // Read the per-cell context from `GridBodyCell`: the module's decoration and the Community
    // `getCellClass` result apply to THIS inner `.gf-cell` (see
    // `CellConditionalFormattingContext.tsx`).
    const cfData = useContext(CellConditionalFormattingContext);
    // This element is the gridcell only inside a body cell and not already inside one
    // (a public cell returned from `renderCell` sits in the custom shell's gridcell).
    const insideGridcell = useContext(InsideGridcellContext);
    const isGridcell = cfData?.ariaColIndex != null && !insideGridcell;

    // Class-list assembly for the canonical interaction-state classes. Pattern is
    // `(<chrome-override> ?? <computed-flag>) && '<class>'`: explicit `*Chrome`
    // props let overlay stubs (non-DOM cells) render chrome without going through
    // full state propagation. When the override prop is undefined, the computed
    // flag wins. Class names are part of the public CSS-override surface; do NOT
    // rename without a major-version migration. Note: `gf-cell-focused`
    // ALSO has imperative writers (`useCellFocusManager.applyFocusClass` for
    // non-virt, `PooledVirtualRowRenderer.applyFocus` for virt). `gf-cell-readonly` and
    // `gf-cell-changed` are NOT in this assembly; they are mutually
    // exclusive and assembled in `ReadOnlyCell.tsx`'s ternary.
    const showEditingClass = editingChrome ?? isEditing;
    const showFocusClass = focusChrome ?? isFocused;
    const showRangeClass = rangeChrome ?? isInRange;
    const showInvalidClass = invalidChrome ?? isInvalid;

    const decoration = cfData?.decoration;
    // The context value wins over the prop when both are set (unchanged precedence).
    const effectiveIconPrefix = decoration?.iconPrefix ?? iconPrefix;

    const cellClassName = [
      'gf-cell',
      showRangeClass && 'gf-cell-in-range',
      // Edge/neighbour classes are NOT gated on the range chrome: `gf-cell-above-range`
      // and `gf-cell-above-focused` sit on cells OUTSIDE the selection.
      rangeEdgeClassName,
      showFocusClass && 'gf-cell-focused',
      showEditingClass && 'gf-cell-editing',
      showInvalidClass && 'gf-cell-invalid',
      decoration?.className,
      // Basic-tier consumer `getCellClass` result threaded through the
      // CF context. Lives on the INNER `.gf-cell` (not the outer
      // `.gf-virtualized-cell` wrapper) so text-style properties
      // (font-weight, color) the consumer authors take effect — the
      // outer wrapper's font/color would be shadowed by `.gf-cell`'s
      // own explicit declarations in `base.css`. This follows the
      // "merge into the gf-cell / row chain"
      // contract.
      cfData?.basicCellClassName,
      className,
    ]
      .filter(Boolean)
      .join(' ');

    // Style precedence: interaction-state `style` first, then the module's decoration style (which
    // carries its own order).
    const composedStyle: React.CSSProperties = { ...style, ...decoration?.style };

    return (
      <div
        className={cellClassName}
        style={composedStyle}
        onClick={onClick}
        onDoubleClick={(e) => onDoubleClick?.(e)}
        onFocus={onFocus}
        onMouseEnter={onMouseEnter}
        onKeyDown={onKeyDown}
        onBlur={onBlur}
        onContextMenu={onContextMenu}
        // Inside the custom shell the shell is the one focusable gridcell: a click on this nested cell
        // focuses the shell, not an unnamed inner element.
        tabIndex={insideGridcell ? undefined : isEditing ? -1 : 0}
        // The focused element IS the gridcell, so a screen reader reads it as a cell with
        // its value (not "empty group"). Column and row are not spoken on keyboard focus today.
        // Set only inside a body cell.
        {...(isGridcell && {
          role: 'gridcell',
          'aria-colindex': cfData?.ariaColIndex,
          'aria-selected': cfData?.ariaSelected,
        })}
        {...(dataRowIndex != null && { 'data-row-index': dataRowIndex })}
        {...(dataColumnId != null && { 'data-column-id': dataColumnId })}
        {...(title != null && title !== '' && { title })}
      >
        {/* The module's underlay renders first, behind the text and the icon. */}
        {decoration?.underlay ?? null}
        {effectiveIconPrefix != null ? (
          <span className="gf-cf-icon-prefix">{effectiveIconPrefix}</span>
        ) : null}
        {children}
      </div>
    );
  }
);

BaseCell.displayName = 'BaseCell';
