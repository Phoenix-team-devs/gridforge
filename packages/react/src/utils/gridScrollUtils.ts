/** Pixel deltas for wheel — avoids layout reads in the hot wheel handler (see cached scroll metrics + rAF flush). */
export function normalizeWheelDeltaPixel(delta: number, deltaMode: number, clientHeight: number): number {
  if (deltaMode === WheelEvent.DOM_DELTA_LINE) return delta * 16;
  if (deltaMode === WheelEvent.DOM_DELTA_PAGE) return delta * clientHeight;
  return delta;
}

export type ScrollLayoutMetrics = {
  clientWidth: number;
  clientHeight: number;
  scrollWidth: number;
  scrollHeight: number;
};

export function emptyScrollLayoutMetrics(): ScrollLayoutMetrics {
  return { clientWidth: 0, clientHeight: 0, scrollWidth: 0, scrollHeight: 0 };
}

export function parseDataRowIndexFromElement(el: Element | null | undefined): number | null {
  if (!el) return null;
  const raw = el.getAttribute('data-row-index');
  if (raw == null) return null;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) ? n : null;
}

/** Escape a column id for use inside `[data-column-id="..."]` (attribute selector). */
export function escapeColumnIdForAttrSelector(columnId: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(columnId);
  }
  return columnId.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

/** Whether a cell intersects the effective scroll-center viewport.
 *  leftPinnedWidth / rightPinnedWidth shrink the horizontal visible window to exclude the sticky
 *  band areas, so cells hiding behind pinned columns are correctly reported as not visible. */
export function isDataCellVisibleInScrollCenter(
  el: Element,
  scrollCenter: HTMLElement,
  leftPinnedWidth = 0,
  rightPinnedWidth = 0,
): boolean {
  const rect = el.getBoundingClientRect();
  const parentRect = scrollCenter.getBoundingClientRect();
  const effectiveLeft  = parentRect.left  + leftPinnedWidth;
  const effectiveRight = parentRect.right - rightPinnedWidth;
  return (
    rect.width  > 0 &&
    rect.height > 0 &&
    rect.bottom > parentRect.top  &&
    rect.top    < parentRect.bottom &&
    rect.right  > effectiveLeft &&
    rect.left   < effectiveRight
  );
}

/** Whether a cell lies wholly inside the horizontal scroll-center window (pinned bands excluded).
 *  A cell wider than the window never qualifies. 0.5px slack absorbs sub-pixel rounding. */
export function isDataCellWhollyVisibleHorizontally(
  el: Element,
  scrollCenter: HTMLElement,
  leftPinnedWidth = 0,
  rightPinnedWidth = 0,
): boolean {
  const rect = el.getBoundingClientRect();
  const parentRect = scrollCenter.getBoundingClientRect();
  return (
    rect.left >= parentRect.left + leftPinnedWidth - 0.5 &&
    rect.right <= parentRect.right - rightPinnedWidth + 0.5
  );
}
