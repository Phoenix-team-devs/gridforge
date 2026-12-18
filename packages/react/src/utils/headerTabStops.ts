/** The elements the browser makes a Tab stop inside the grid's header (sort headers, filter controls). */
export const HEADER_TAB_STOP_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** An element in the header or filter row: in a column, but not in a body cell. */
export const isHeaderElement = (el: Element): boolean =>
  !el.closest('.gf-cell') &&
  !el.closest('[data-row-index]') &&
  el.closest('[data-column-id]') != null;

/**
 * The header Tab stops of the grid in walk order: header row before filter row, then visual
 * column. Tab walks them in this order going in (`Grid.tsx`), so Shift+Tab from the first
 * body cell uses it too. `querySelectorAll` is in DOM order, which puts each pinned pane's
 * body right after its own filter row.
 */
export function headerTabStops(container: HTMLElement, columnIds: string[]): HTMLElement[] {
  const rank = (el: Element) =>
    (el.closest('.gf-floating-filter-row') ? 1 : 0) * 1_000_000 +
    columnIds.indexOf(el.closest('[data-column-id]')?.getAttribute('data-column-id') ?? '');
  // `tabIndex >= 0`: the browser skips tabindex="-1" controls (e.g. the date filter's picker icon button).
  return Array.from(container.querySelectorAll<HTMLElement>(HEADER_TAB_STOP_SELECTOR))
    .filter((el) => el.tabIndex >= 0 && isHeaderElement(el))
    .map((el, dom) => ({ el, dom, rank: rank(el) }))
    .sort((a, b) => a.rank - b.rank || a.dom - b.dom)
    .map((s) => s.el);
}
