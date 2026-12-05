/**
 * Header/body alignment under column virtualization.
 *
 * jsdom has no layout, so x positions are read from the inline styles the
 * column window writes. Header x = the header slot's `translateX` (headers keep
 * absolute content coordinates). Body x = the row's window offset (`translateX`
 * on a non-virtual row, `--gf-col-x` on a pooled virtual row) + the cell slot's
 * `translateX`. A body cell sits under its header when the two are equal.
 */

const translateX = (el: Element | null): number => {
  const m = /translateX\((-?[\d.]+)px\)/.exec((el as HTMLElement | null)?.style.transform ?? '');
  return m ? parseFloat(m[1]) : 0;
};

const rowOffset = (row: HTMLElement): number => {
  const colX = row.style.getPropertyValue('--gf-col-x');
  return colX ? parseFloat(colX) : translateX(row);
};

export interface Alignment {
  /** Column ids present in both the header and row 0 of the body. */
  compared: string[];
  /** `id:bodyX-headerX` for every compared column whose difference is not 0. */
  offsets: string[];
}

/**
 * Compare row 0 of the body with the header inside `scope` (the centre pane on
 * the pinned paths, the unified scroll element on the unified paths).
 */
export function measureAlignment(scope: Element, headerSelector: string): Alignment {
  const headerX = new Map<string, number>();
  scope.querySelectorAll(`${headerSelector} [role="columnheader"][data-column-id]`).forEach((h) => {
    const slot = h.closest('[data-slot-index]');
    if (slot) headerX.set(h.getAttribute('data-column-id') ?? '', translateX(slot));
  });
  const compared: string[] = [];
  const offsets: string[] = [];
  scope
    .querySelectorAll('[role="gridcell"][data-row-index="0"][data-column-id]')
    .forEach((cell) => {
      const id = cell.getAttribute('data-column-id') ?? '';
      const slot = cell.closest('[data-slot-index]');
      const row = cell.closest<HTMLElement>('.gf-non-virtual-row, .gf-virtual-row');
      if (!slot || !row || !headerX.has(id)) return;
      compared.push(id);
      const diff = rowOffset(row) + translateX(slot) - (headerX.get(id) ?? 0);
      if (diff !== 0) offsets.push(`${id}:${diff}`);
    });
  return { compared, offsets };
}
