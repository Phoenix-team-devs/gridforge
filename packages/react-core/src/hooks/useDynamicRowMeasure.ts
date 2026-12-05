import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Tracks measured row heights for dynamic-row-height virtualization.
 *
 * Replacement for `useVirtualizer.measureElement`.
 * Mirrors that contract: a ref-callback that records each row's measured height,
 * keyed by the `data-index` attribute on the element. The version bumps on every
 * size change so the consuming virtualization hook can recompute its `virtualRows`
 * positions.
 *
 * Lifecycle notes:
 * - The pool renderer reuses slot DOM nodes across row reassignments (see
 *   `useVirtualRowPool`). Re-measuring on every callback invocation handles the
 *   case where the same DOM node now represents a different `data-index`.
 * - ResizeObserver continues to observe slot DOM until the grid unmounts; this
 *   is fine because slot DOM is stable for the lifetime of the virtualized view.
 *   The cleanup effect disconnects all observers on unmount.
 */
export interface UseDynamicRowMeasureResult {
  /** Ref callback for row DOM elements. Reads `data-index` to identify which row. */
  measureRowElement: (node: HTMLElement | null | undefined) => void;
  /** Lookup measured height by row index. Returns `undefined` if unmeasured. */
  getMeasuredHeight: (rowIndex: number) => number | undefined;
  /** Bumps on any size change. Use as a useMemo/useEffect dep to recompute derived state. */
  version: number;
}

export function useDynamicRowMeasure(): UseDynamicRowMeasureResult {
  const [version, setVersion] = useState(0);
  const heightsRef = useRef<Map<number, number>>(new Map());
  const observersRef = useRef<Map<HTMLElement, ResizeObserver>>(new Map());

  const recordCurrentSize = useCallback((el: HTMLElement) => {
    const indexAttr = el.getAttribute('data-index');
    if (indexAttr == null) return;
    const rowIndex = Number(indexAttr);
    if (Number.isNaN(rowIndex)) return;
    const newHeight = el.getBoundingClientRect().height;
    if (newHeight <= 0) return;
    const prev = heightsRef.current.get(rowIndex);
    if (prev !== newHeight) {
      heightsRef.current.set(rowIndex, newHeight);
      setVersion((v) => v + 1);
    }
  }, []);

  const measureRowElement = useCallback(
    (node: HTMLElement | null | undefined) => {
      if (!node) return;
      // Re-record current size on every call. Slot recycling rebinds the SAME DOM node
      // to a different `data-index`; ResizeObserver only fires on size changes, so a
      // recycled slot whose new row happens to be the same height as the previous row
      // would otherwise leave the heights cache stale.
      recordCurrentSize(node);
      if (observersRef.current.has(node)) return;
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(() => recordCurrentSize(node));
      observer.observe(node);
      observersRef.current.set(node, observer);
    },
    [recordCurrentSize]
  );

  useEffect(() => {
    const observers = observersRef.current;
    return () => {
      observers.forEach((obs) => obs.disconnect());
      observers.clear();
    };
  }, []);

  const getMeasuredHeight = useCallback(
    (rowIndex: number): number | undefined => heightsRef.current.get(rowIndex),
    []
  );

  return { measureRowElement, getMeasuredHeight, version };
}
