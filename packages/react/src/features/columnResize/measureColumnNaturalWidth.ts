/**
 * DOM-based natural-width measurement for a single column (Path A).
 *
 * By default, measures both the column header AND currently-rendered (visible) body
 * cells; takes the max. Pass `skipHeader: true` to exclude the header (matches
 * ag-Grid's `skipHeader` semantics). The editing cell is always skipped.
 *
 * Cells are deep-cloned into an off-screen detached container so the measurement
 * is not constrained by the row's flex layout (which reclaims a `width: max-content`
 * applied in-place because the wrapper has default `flex-shrink: 1`). The container
 * is `display: block` and the clones use `flex-shrink: 0; flex-grow: 0` so the
 * natural width is preserved regardless of the original render path.
 *
 * **Column-virtualization quirk (v1).**
 * Whenever column virtualization is active (by default once the scrollable column
 * count reaches `config.columnVirtualization.activationColumnCount`, default 20;
 * `enabled: false` opts out), only currently-rendered (in-window) cells
 * contribute to the measurement. Columns scrolled outside the
 * window have no `[data-column-id]` DOM and are not measured. Single-column
 * `autoSizeColumn(columnId)` on an out-of-window column is therefore a no-op at
 * v1 (the column's width is unchanged); the full-grid `autoSizeColumns()`
 * measures only the visible window. Full-grid autosize with a synthetic
 * full-render is deferred to a post-launch found file.
 */
export function measureColumnNaturalWidth(
  paneRoot: HTMLElement | null,
  columnId: string,
  editingCell: { rowIndex: number; columnId: string } | null,
  skipHeader: boolean = false
): number | null {
  if (paneRoot == null) return null;
  const escaped =
    typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
      ? CSS.escape(columnId)
      : columnId.replace(/"/g, '\\"');

  // When skipHeader is true, restrict to body cells only (must have data-row-index).
  // When skipHeader is false (default), match all elements with data-column-id and
  // filter out the resize handle ([data-resize-handle="true"]) and the inner .gf-cell;
  // what remains is the outer body wrapper (with data-row-index) and the column
  // header <th> (without data-row-index). Both contribute to the max-width measurement.
  const matches = skipHeader
    ? paneRoot.querySelectorAll<HTMLElement>(`[data-column-id="${escaped}"][data-row-index]`)
    : paneRoot.querySelectorAll<HTMLElement>(`[data-column-id="${escaped}"]`);
  if (matches.length === 0) return null;

  // The selector matches both the outer wrapper and the inner `.gf-cell`
  // (which inherits `data-column-id`). Deduplicate to outer wrappers / headers only;
  // the deep clone preserves the inner cell + content for measurement.
  const wrappers: HTMLElement[] = [];
  for (let i = 0; i < matches.length; i++) {
    const el = matches[i];
    if (el.classList.contains('gf-cell')) continue;
    // The resize handle also has data-column-id (no data-row-index, no .gf-cell class)
    // — exclude it explicitly when skipHeader is false.
    if (el.getAttribute('data-resize-handle') === 'true') continue;
    if (
      editingCell != null &&
      editingCell.columnId === columnId &&
      Number(el.dataset.rowIndex) === editingCell.rowIndex
    ) {
      continue;
    }
    wrappers.push(el);
  }
  if (wrappers.length === 0) return null;

  const container = document.createElement('div');
  container.style.cssText =
    'position: absolute;' +
    'visibility: hidden;' +
    'left: -99999px;' +
    'top: 0;' +
    'pointer-events: none;' +
    'display: block;';

  const clones: HTMLElement[] = [];

  try {
    document.body.appendChild(container);

    for (let i = 0; i < wrappers.length; i++) {
      const clone = wrappers[i].cloneNode(true) as HTMLElement;
      clone.style.width = 'max-content';
      clone.style.minWidth = '0';
      clone.style.maxWidth = 'none';
      clone.style.whiteSpace = 'nowrap';
      clone.style.overflow = 'visible';
      clone.style.flexShrink = '0';
      clone.style.flexGrow = '0';

      const inner = clone.querySelectorAll<HTMLElement>('.gf-cell, .gf-cell-text');
      for (let j = 0; j < inner.length; j++) {
        const node = inner[j];
        node.style.width = 'max-content';
        node.style.minWidth = '0';
        node.style.maxWidth = 'none';
        node.style.whiteSpace = 'nowrap';
        node.style.overflow = 'visible';
        node.style.flexShrink = '0';
        node.style.flexGrow = '0';
        node.style.flexBasis = 'auto';
      }

      container.appendChild(clone);
      clones.push(clone);
    }

    let max = 0;
    for (let i = 0; i < clones.length; i++) {
      const w = clones[i].getBoundingClientRect().width;
      if (w > max) max = w;
    }

    if (max <= 0) return null;
    return Math.ceil(max);
  } finally {
    if (container.parentNode != null) {
      container.parentNode.removeChild(container);
    }
  }
}
