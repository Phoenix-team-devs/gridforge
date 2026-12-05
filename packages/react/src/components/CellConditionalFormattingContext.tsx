/**
 * Per-cell React context that threads conditional-formatting data from the
 * outer `GridBodyCell` wrapper down to the inner `BaseCell` element where the
 * actual cell surface paints.
 *
 * Background — the cell DOM is nested:
 *
 *   <div class="gf-virtualized-cell gf-table-cell">  ← GridBodyCell (outer)
 *     <div class="gf-cell">                          ← BaseCell (inner)
 *       …content…
 *     </div>
 *   </div>
 *
 * The inner `.gf-cell` is `width:100%; height:100%; background:var(--gf-cell-background)`
 * which opaquely covers any styles placed on the outer wrapper. So the
 * decoration supplied by the grid module (classes, inline style, an underlay
 * node, an icon) is applied INSIDE the `.gf-cell` element.
 *
 * Threading the CF data through every consumer `cellRenderer` / column-def
 * `cell:` function would require a public-API change for every existing custom
 * column renderer. Context lets us deliver the data without altering call
 * signatures: `GridBodyCell` provides; `BaseCell` consumes.
 */
import React from 'react';
import type { GridInteractionResult } from '../modules/gridModule';

type CellDecoration = NonNullable<ReturnType<NonNullable<GridInteractionResult['decorateCell']>>>;

export interface CellConditionalFormattingData {
  /** The module's decoration for this cell (`GridInteractionResult.decorateCell`); `null` when none. */
  decoration?: CellDecoration | null;
  /**
   * Basic-tier `getCellClass` callback result. Applied on the INNER
   * `<div class="gf-cell">` alongside the CF marker / payload classes so
   * text-style properties (font-weight, color) authored by the consumer's
   * class are not shadowed by `.gf-cell`'s own explicit `font-weight` /
   * `color` declarations in `base.css`. Mirrors the threading pattern used
   * for Pro CF inputs — the inner `.gf-cell` is the consistent
   * rendering target for ALL consumer-class injection. `null`/`undefined`
   * → no callback class.
   */
  basicCellClassName?: string | null;
  /**
   * The cell's ARIA grid position and selection state. `BaseCell` puts
   * `role="gridcell"`, `aria-colindex` and `aria-selected` on the inner `.gf-cell`, the element
   * that takes DOM focus, so a screen reader reads it as a cell with its value, not an
   * unnamed group (column and row are not spoken on keyboard focus today). `GridBodyCell` always provides them; absent outside a body cell.
   */
  ariaColIndex?: number;
  ariaSelected?: boolean;
}

/**
 * Default `null`: outside a body cell `BaseCell` renders no decoration and no gridcell role.
 */
export const CellConditionalFormattingContext =
  React.createContext<CellConditionalFormattingData | null>(null);
