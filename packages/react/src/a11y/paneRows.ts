import type React from 'react';

/**
 * One accessible row per logical row when columns are pinned.
 *
 * With pinned columns each logical row is drawn as up to three DOM rows (left, centre, right
 * pane). If every one were `role="row"`, a screen reader would count every pane's rows; if the
 * pinned ones were `role="presentation"`, their cells would have no row and could not be read
 * across the row. So exactly one pane's row is the accessible row: the first pane present (left
 * if drawn, else centre). It lists the other panes' parts of the same row in `aria-owns`; those
 * parts are `role="none"`, so their cells become the owner row's cells, in visual order.
 *
 * Only the owner pane sits inside the `role="grid"` element (PaneLayout), so the owned panes are
 * not also DOM children of the grid: a grid may own only rows and rowgroups, and checkers that
 * walk the DOM would otherwise see their cells directly under the grid.
 *
 * Ids are keyed by something every pane shares for the same logical row (the row-pool slot on
 * the virtual path, the display row index on the non-virtual path, the header row position in
 * the header), so the attributes do not change while scrolling.
 */
export type PaneSide = 'left' | 'center' | 'right';

export interface PaneRowLink {
  /** Grid-unique id prefix. */
  idPrefix: string;
  /** The pane this renderer draws. */
  side: PaneSide;
  /** Sides whose rows this pane's rows own; empty when this pane's rows are owned. */
  owns: readonly PaneSide[];
}

export interface PaneRowAttrs {
  role: 'row' | 'none';
  id?: string;
  'aria-owns'?: string;
}

const ROW: PaneRowAttrs = { role: 'row' };

/** Row attributes for the row `key` of a pane; an owned row (`role="none"`) gets no row state. */
export function paneRowAttrs(link: PaneRowLink | undefined, key: string): PaneRowAttrs {
  if (link == null) return ROW;
  if (link.owns.length === 0) return { role: 'none', id: `${link.idPrefix}-${link.side}-${key}` };
  return {
    role: 'row',
    'aria-owns': link.owns.map((s) => `${link.idPrefix}-${s}-${key}`).join(' '),
  };
}

/**
 * The three pane links for a pinned layout, or `null` when only the centre pane is drawn. The
 * owner is the first pane present: left, else centre.
 */
export function buildPaneRowLinks(
  idPrefix: string,
  hasLeft: boolean,
  hasRight: boolean
): Record<PaneSide, PaneRowLink> | null {
  if (!hasLeft && !hasRight) return null;
  const owner: PaneSide = hasLeft ? 'left' : 'center';
  const owned: PaneSide[] = hasLeft ? (hasRight ? ['center', 'right'] : ['center']) : ['right'];
  const link = (side: PaneSide): PaneRowLink => ({
    idPrefix,
    side,
    owns: side === owner ? owned : [],
  });
  return { left: link('left'), center: link('center'), right: link('right') };
}

/** `role="grid"` and its attributes; on the scroll container `.gf-unified-scroll`, or on the owner pane when pinned. */
export type GridAriaAttributes = React.AriaAttributes & { role: 'grid' };
