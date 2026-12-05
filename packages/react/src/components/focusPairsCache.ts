export type FocusPair = [wrapper: HTMLElement, cell: HTMLElement];

/**
 * Per-slot cache of the [wrapper, .gf-cell] pairs a focus sweep walks.
 * The sweep runs on every focus change and pool advance; querying `.gf-cell` per
 * wrapper cost `slots × columns` DOM queries per event (~5,400 per range-drag step on
 * Path 1 at 1,000 rows × 30 columns). Slot divs are stable across pool advances, so the
 * pairs are cached per slot.
 *
 * Revalidated on every call without per-cell queries: each wrapper from the single
 * `querySelectorAll` must be the same node at the same index as the cached one, and
 * each cached `.gf-cell` must still sit inside its wrapper. A count + first-node check
 * was not enough — a column reorder or same-count swap keeps both.
 */
export function createFocusPairsGetter(): (slotEl: HTMLElement) => FocusPair[] {
  const cache = new WeakMap<HTMLElement, { wrappers: HTMLElement[]; pairs: FocusPair[] }>();
  return (slotEl) => {
    const wrappers = slotEl.querySelectorAll<HTMLElement>('[data-column-id]');
    const cached = cache.get(slotEl);
    if (cached && cached.wrappers.length === wrappers.length) {
      let valid = true;
      for (let i = 0; i < wrappers.length && valid; i++) valid = cached.wrappers[i] === wrappers[i];
      for (let i = 0; i < cached.pairs.length && valid; i++) {
        const [wrapper, cellEl] = cached.pairs[i];
        valid = cellEl.parentNode !== null && wrapper.contains(cellEl);
      }
      if (valid) return cached.pairs;
    }
    const pairs: FocusPair[] = [];
    for (let i = 0; i < wrappers.length; i++) {
      const cellEl = wrappers[i].querySelector('.gf-cell') as HTMLElement | null;
      if (cellEl) pairs.push([wrappers[i], cellEl]);
    }
    cache.set(slotEl, { wrappers: Array.from(wrappers), pairs });
    return pairs;
  };
}

/**
 * The focus-NEIGHBOUR marks (`gf-cell-above-focused` / `gf-cell-left-of-focused`)
 * are added to a `.gf-cell` by `Grid.tsx` on focus changes only. A pool
 * advance recycles that cell for another row and the mark rode along. `Grid.tsx`
 * records the two target cells on the container (`data-gf-focus-above` /
 * `data-gf-focus-left-of`, `"rowIndex:columnId"`), and each pool's focus sweep, which
 * already runs on every advance, re-checks the marks against the slot's new row.
 */
export interface NeighbourTargets {
  above: string | null;
  leftOf: string | null;
}

export function readNeighbourTargets(el: HTMLElement | null | undefined): NeighbourTargets {
  const root = el?.closest<HTMLElement>('.gf-container');
  return {
    above: root?.getAttribute('data-gf-focus-above') ?? null,
    leftOf: root?.getAttribute('data-gf-focus-left-of') ?? null,
  };
}

export function syncNeighbourMarks(
  cellEl: HTMLElement,
  key: string,
  targets: NeighbourTargets
): void {
  const above = key === targets.above;
  if (cellEl.classList.contains('gf-cell-above-focused') !== above) {
    cellEl.classList.toggle('gf-cell-above-focused', above);
  }
  const leftOf = key === targets.leftOf;
  if (cellEl.classList.contains('gf-cell-left-of-focused') !== leftOf) {
    cellEl.classList.toggle('gf-cell-left-of-focused', leftOf);
  }
}
