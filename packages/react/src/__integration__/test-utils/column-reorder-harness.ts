/**
 * Shared test harness for the column-reorder integration tests.
 *
 * jsdom does not lay elements out (every `getBoundingClientRect()` returns
 * `{0,0,0,0}` by default). The reorder hook performs hit-testing in two
 * phases:
 *   1. Determine which pane the pointer is over by checking each pane root's
 *      `getBoundingClientRect()` against the pointer's `clientX`/`clientY`.
 *   2. Within the resolved pane root, query header cells (`[data-column-id]`
 *      filtered by `.gf-header-cell`) and pick the column whose midpoint is
 *      closest to `clientX`.
 *
 * To make either phase deterministic in jsdom we mock both pane-root rects
 * and per-header rects to a coherent x-coordinate model. `installRectMocks`
 * derives a consistent layout from the pin configuration so the pane-root
 * rect always envelopes the rects of the headers it contains.
 *
 * The helper also covers the unified-scroll (Path 2 / Path 3) DOM in which
 * the center "pane root" is actually the scrollable container at
 * `.gf-unified-scroll.gf-scrollable-section` rather than a `.gf-pane-center`
 * child of `.gf-pane-row`.
 *
 * All the selectors the reorder hook may reach as a pane root via the Grid's
 * `getPaneRootForReorder` (i.e., `leftPaneRef`, `centerPaneRef`, `rightPaneRef`,
 * or — fallback — `scrollableRef`) are accounted for here.
 */

export interface HeaderRectMockEntry {
  /** Column id (matches `data-column-id` on the header). */
  id: string;
  /** Left edge of the column header in client coordinates. */
  left: number;
  /** Width of the column header. */
  width: number;
}

export interface PaneRectMockEntry {
  /** CSS selector for the pane DOM root. */
  selector: string;
  /** Left/right edges in client coordinates. */
  left: number;
  right: number;
}

const DEFAULT_HEADER_HEIGHT = 30;
const DEFAULT_COLUMN_WIDTH = 100;

/** Apply a `getBoundingClientRect()` override to an element. */
function stubRect(
  el: HTMLElement,
  rect: { left: number; right: number; top: number; bottom: number }
): void {
  (el as unknown as { getBoundingClientRect: () => DOMRect }).getBoundingClientRect = () =>
    ({
      left: rect.left,
      right: rect.right,
      width: rect.right - rect.left,
      top: rect.top,
      bottom: rect.bottom,
      height: rect.bottom - rect.top,
      x: rect.left,
      y: rect.top,
      toJSON: () => ({}),
    }) as DOMRect;
}

/**
 * Auto-derive a coherent rect layout from the columns + pin configuration and
 * install mocks for every relevant pane-root selector and every visible
 * header cell.
 *
 * Pin layout:
 *   left-pinned columns:  left edge at -300 going right, width 100 each
 *   center columns:       left edge at 0 going right, width 100 each
 *   right-pinned columns: left edge at center.right going right, width 100 each
 *
 * Pane rect envelopes are widened (left rect extends further left;
 * right rect extends further right) so pointer hits near the outside
 * boundaries still resolve to the intended pane.
 */
export function installRectMocksAuto(
  container: HTMLElement,
  opts: {
    columns: ReadonlyArray<{ id?: string; accessorKey?: string }>;
    leftPinned?: string[];
    rightPinned?: string[];
    columnWidth?: number;
    headerHeight?: number;
  }
): void {
  const cw = opts.columnWidth ?? DEFAULT_COLUMN_WIDTH;
  const hh = opts.headerHeight ?? DEFAULT_HEADER_HEIGHT;
  const left = opts.leftPinned ?? [];
  const right = opts.rightPinned ?? [];
  // `GridColumn<TData>.id` is optional in the public type — fall back to
  // `accessorKey` when present (every test that exercises the harness sets
  // one of the two). Throws if neither is supplied.
  const allIds = opts.columns.map((c) => {
    const cid = c.id ?? c.accessorKey;
    if (!cid) {
      throw new Error('column-reorder-harness: column missing both id and accessorKey');
    }
    return cid;
  });
  const center = allIds.filter((id) => !left.includes(id) && !right.includes(id));

  // Header rects, left → right per pane.
  const headerRects: Record<string, { left: number; width: number }> = {};
  // Left pane: x ∈ [-(left.length * cw), 0]
  left.forEach((id, idx) => {
    headerRects[id] = { left: -(left.length - idx) * cw, width: cw };
  });
  // Center: x ∈ [0, center.length * cw]
  center.forEach((id, idx) => {
    headerRects[id] = { left: idx * cw, width: cw };
  });
  // Right: x ∈ [center.length * cw, (center.length + right.length) * cw]
  const rightStart = center.length * cw;
  right.forEach((id, idx) => {
    headerRects[id] = { left: rightStart + idx * cw, width: cw };
  });
  // Optional system-column position (always immediately to the left of any
  // user column). Tests don't always render it; if present, mock to width 40.
  headerRects['__gf_row_select__'] = { left: -(left.length * cw) - 40, width: 40 };

  // Apply header rects.
  container
    .querySelectorAll<HTMLElement>('.gf-header-cell[data-column-id]')
    .forEach((el) => {
      const cid = el.getAttribute('data-column-id') ?? '';
      const rect = headerRects[cid];
      if (!rect) return;
      stubRect(el, {
        left: rect.left,
        right: rect.left + rect.width,
        top: 0,
        bottom: hh,
      });
    });

  // Pane-root rects. Each pane envelope is widened well beyond its visible
  // column footprint so pointer-x values past the rightmost column still
  // resolve to the intended pane. The pane scan order is left → center → right
  // (in `useColumnDragReorder.computeIndicator`); pane envelopes are
  // non-overlapping at the boundaries so the scan resolves the correct pane.
  //
  //   left:   [-10_000, 0)               (only if leftPinned non-empty)
  //   center: [0, rightStart)            (always exists unless no center cols AND pinned cols on both sides — then center envelope is empty)
  //   right:  [rightStart, +10_000)      (only if rightPinned non-empty)
  //
  // When `rightPinned` is empty the center envelope extends to +10_000 so
  // drops past the rightmost center column still resolve to center.
  const leftRect = { left: -10_000, right: 0 };
  const centerRect = {
    left: 0,
    right: right.length > 0 ? rightStart : 10_000,
  };
  const rightRect = { left: rightStart, right: 10_000 };
  // When no left pinned columns exist, the center envelope may extend left of 0
  // for pointer values during the candidate gesture. Keep center at [0, …]; the
  // hook resolves the source pane via `getPaneForColumn(sourceColumnId)`, not
  // the pointer-down clientX.

  const paneSelectors: PaneRectMockEntry[] = [
    { selector: '.gf-pane-left', left: leftRect.left, right: leftRect.right },
    { selector: '.gf-pane-center', left: centerRect.left, right: centerRect.right },
    { selector: '.gf-pane-right', left: rightRect.left, right: rightRect.right },
    // Unified-scroll fallback containers (Path 2/3 — no pinned columns).
    // The scrollable element holds CLASSES `gf-unified-scroll gf-scrollable-section`,
    // NOT `.gf-scrollable`. Both are listed for robustness.
    { selector: '.gf-unified-scroll', left: centerRect.left, right: centerRect.right },
    { selector: '.gf-scrollable-section', left: centerRect.left, right: centerRect.right },
    // Path-4 outer wrapper (when present).
    { selector: '.gf-table-wrapper', left: centerRect.left, right: centerRect.right },
  ];

  for (const entry of paneSelectors) {
    container.querySelectorAll<HTMLElement>(entry.selector).forEach((el) => {
      stubRect(el, {
        left: entry.left,
        right: entry.right,
        top: 0,
        bottom: hh,
      });
    });
  }
}

/**
 * Synthesize a pointer-driven drag from a source column to a target clientX.
 * Uses MouseEvent (jsdom lacks PointerEvent) and dispatches `pointerdown`
 * on the source header, then `pointermove` and `pointerup` at the document
 * level (matching the hook's document-level listeners).
 *
 * `targetClientX` is the final pointer x. The start x is computed from the
 * source header's mocked rect midpoint.
 *
 * The optional `act` arg is the testing-library `act` function; passing it
 * wraps each step in act() so React updates flush.
 */
export function dispatchPointerDrag(
  container: HTMLElement,
  sourceColumnId: string,
  targetClientX: number,
  options: {
    act?: (cb: () => void) => void;
    intermediateClientX?: number;
    clientY?: number;
  } = {}
): void {
  const wrap = options.act ?? ((cb: () => void) => cb());
  const clientY = options.clientY ?? 5;
  const sourceEl = container.querySelector<HTMLElement>(
    `.gf-header-cell[data-column-id="${sourceColumnId}"]`
  );
  if (!sourceEl) {
    throw new Error(`column-reorder-harness: source header not found for ${sourceColumnId}`);
  }
  const r = sourceEl.getBoundingClientRect();
  const startX = (r.left + r.right) / 2;
  wrap(() => {
    sourceEl.dispatchEvent(
      new MouseEvent('pointerdown', {
        bubbles: true,
        cancelable: true,
        clientX: startX,
        clientY,
        button: 0,
      })
    );
  });
  // First pointermove crosses the 5px promotion threshold.
  const intermediateX = options.intermediateClientX ?? startX + 6;
  wrap(() => {
    document.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: intermediateX,
        clientY,
      })
    );
  });
  // Second pointermove lands at the drop position.
  wrap(() => {
    document.dispatchEvent(
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: targetClientX,
        clientY,
      })
    );
  });
  wrap(() => {
    document.dispatchEvent(
      new MouseEvent('pointerup', {
        bubbles: true,
        clientX: targetClientX,
        clientY,
      })
    );
  });
}

/** Convenience: locate a header cell by column id, throwing if missing. */
export function getHeaderCell(container: HTMLElement, columnId: string): HTMLElement {
  const el = container.querySelector<HTMLElement>(
    `.gf-header-cell[data-column-id="${columnId}"]`
  );
  if (!el) throw new Error(`column-reorder-harness: no header cell for ${columnId}`);
  return el;
}
