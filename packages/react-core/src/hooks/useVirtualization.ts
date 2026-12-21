import type { GridDomRef } from '../types';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { VirtualizationConfig, VirtualItem } from '../types';
import { useDynamicRowMeasure } from './useDynamicRowMeasure';

/**
 * GridForge-native row virtualization. Replaces `@tanstack/react-virtual`. The DOM recycling layer (slot management, fast-scroll
 * smoothness) is owned by `useVirtualRowPool` + `PooledVirtualRowRenderer`; this
 * hook owns the metadata layer the pool, scroll-sync, and editing-overlay code
 * read: total scrollable size, virtual items list, scroll-to-index, dynamic-row
 * measurement.
 *
 * Cascade-removal mechanism: a single rAF-throttled scroll listener bumps a
 * `scrollTop` state at most once per animation frame, instead of TanStack
 * Virtual's per-scroll-event setState.
 */

export interface ScrollToRowOptions {
  align?: 'start' | 'end' | 'center' | 'auto';
  behavior?: 'smooth' | 'auto';
}

interface UseVirtualizationOptions {
  /** The grid's resolved config: `rowHeight` and `headerHeight` come from `config.layout` (theme fallback). */
  config?: VirtualizationConfig & { rowHeight?: number; headerHeight?: number };
  containerRef: GridDomRef<HTMLElement>;
  rowCount: number;
  estimateSize?: (index: number) => number;
  /** Optional row index to keep in the virtual range (e.g. editing row). */
  pinnedRowIndex?: number | null;
}

export interface UseVirtualizationResult {
  virtualRows: VirtualItem[];
  totalRowSize: number;
  scrollToRowIndex: (index: number, options?: ScrollToRowOptions) => void;
  measureRowElement: (node: HTMLElement | null | undefined) => void;
  headerHeight: number;
}

export function useVirtualization(options: UseVirtualizationOptions): UseVirtualizationResult {
  const { config, containerRef, rowCount, estimateSize, pinnedRowIndex = null } = options;

  const enabled = config?.enabled !== false;
  const enableDynamicRowHeight = config?.enableDynamicRowHeight ?? false;
  const rowHeight = config?.rowHeight ?? 40;
  const headerHeight = config?.headerHeight ?? 40;
  const overscan = config?.overscan ?? 10;
  const effectiveRowCount = config?.rowCount ?? rowCount;
  const initialRectHeight = config?.initialRect?.height ?? 400;
  const externalEstimateSize = estimateSize ?? config?.estimateSize;

  const { measureRowElement, getMeasuredHeight, version: measureVersion } = useDynamicRowMeasure();

  // Per-row size resolver. Dynamic mode uses measured > estimate > rowHeight; static
  // mode is uniform rowHeight.
  const sizeForRowIndex = useCallback(
    (rowIndex: number): number => {
      if (!enableDynamicRowHeight) return rowHeight;
      const measured = getMeasuredHeight(rowIndex);
      if (measured != null && measured > 0) return measured;
      if (externalEstimateSize) return externalEstimateSize(rowIndex);
      return rowHeight;
    },
    [enableDynamicRowHeight, getMeasuredHeight, externalEstimateSize, rowHeight]
  );

  // Cumulative top-offset per row in dynamic mode (prefix sum). Static mode uses
  // `rowIndex * rowHeight` directly. Computed in render, so a row-count change (a filter)
  // reaches `totalRowSize` on the same render, not one effect later.
  const dynamicLayout = useMemo(() => {
    if (!enableDynamicRowHeight) return null;
    const offsets = new Array<number>(effectiveRowCount);
    let total = 0;
    for (let i = 0; i < effectiveRowCount; i++) {
      offsets[i] = total;
      total += sizeForRowIndex(i);
    }
    return { offsets, total };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enableDynamicRowHeight, effectiveRowCount, sizeForRowIndex, measureVersion]);

  const rowTopOffset = useCallback(
    (rowIndex: number): number => dynamicLayout?.offsets[rowIndex] ?? rowIndex * rowHeight,
    [dynamicLayout, rowHeight]
  );

  const totalRowSize = useMemo(() => {
    if (!enabled) return 0;
    // ROWS ONLY. This value sizes the `.gf-virtualized-body` spacer in
    // every layout (`UnifiedScrollLayout` once, `PinnedPaneLayout` per pane), and in
    // all of them the header is a SEPARATE sibling element that already occupies its
    // own height inside the same scroll container. The previous
    // `headerHeight + rowsContentSize` therefore counted the header twice and left
    // exactly `headerHeight` px of blank space below the last row — one phantom row,
    // because the default header height equals the default row height (40px).
    // Measured on 1,000 rows: body 40,040 px for 40,000 px of rows, with row 0 at
    // `translateY(0px)` flush against the header — i.e. the surplus was all trailing.
    //
    // The pool positions rows from 0 (`translateY(rowIndex * rowHeight)`), so rows
    // occupy `[0, rowsContentSize)` inside the spacer; the header contributes nothing
    // to that range. The prior comment here defended the header term as TanStack
    // `paddingStart` parity, but no consumer reads this as "header + rows" — the four
    // spacer sites are the only consumers, and all four want rows only.
    //
    // `virtualRows[i].start` keeps its `+ headerHeight` offset: that is a different
    // coordinate space (scroll-container coordinates, used by scroll-into-view and
    // the editing overlay), not the spacer's.
    return dynamicLayout ? dynamicLayout.total : effectiveRowCount * rowHeight;
  }, [enabled, dynamicLayout, effectiveRowCount, rowHeight]);

  // Scroll position state. Updated at most once per animation frame so the row
  // tree memos see at most one bump per frame regardless of scroll-event burst rate.
  const [scrollTop, setScrollTop] = useState(0);
  // Track the element this hook is currently bound to, plus its cleanup. The
  // scrollable ref is a callback ref that gets re-pointed when layout switches
  // between unified-scroll and three-pane (PinnedPaneLayout assigns scrollableRef
  // to a different DOM node than UnifiedScrollLayout). A `useEffect` keyed on
  // `[containerRef, enabled]` would only run once per layout change attempt and
  // miss the swap because the ref OBJECT identity is stable. Run on every render
  // and only re-bind when the actual element identity changes — cheap when
  // unchanged because we early-return.
  const boundElRef = useRef<HTMLElement | null>(null);
  const boundCleanupRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    const el = enabled ? containerRef.current : null;
    if (boundElRef.current === el) return;
    if (boundCleanupRef.current) {
      boundCleanupRef.current();
      boundCleanupRef.current = null;
    }
    boundElRef.current = el;
    if (!el) return;
    let lastScrollTop = el.scrollTop;
    let rafId: number | null = null;
    const onScroll = () => {
      if (rafId != null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        const next = el.scrollTop;
        // Filter out horizontal-only scrolls — they don't change which rows are visible
        // and don't need to bump our derived state. Avoids re-renders during horizontal
        // scroll, which can interact badly with editor lifecycle (date picker close logic
        // also does this comparison via `lastScrollTop` in Grid.tsx).
        if (next === lastScrollTop) return;
        lastScrollTop = next;
        setScrollTop((prev) => (prev === next ? prev : next));
      });
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    boundCleanupRef.current = () => {
      el.removeEventListener('scroll', onScroll);
      if (rafId != null) cancelAnimationFrame(rafId);
    };
  });
  // Final cleanup on unmount.
  useEffect(() => {
    return () => {
      if (boundCleanupRef.current) {
        boundCleanupRef.current();
        boundCleanupRef.current = null;
      }
      boundElRef.current = null;
    };
  }, []);

  // Stable reference for `virtualRows` when the visible item list hasn't changed.
  // Without this, every 1-pixel scroll bump produces a new array (useMemo has scrollTop
  // in its deps), which cascades through `editingVisibilityInfo` → runtimeRef → cell
  // props → EditorHost re-render, occasionally clobbering the editor's selection.
  // We compare the new list to the previous by index/start/size and reuse the prior
  // reference when they match.
  const virtualRowsCacheRef = useRef<VirtualItem[]>([]);

  const virtualRows = useMemo<VirtualItem[]>(() => {
    if (!enabled || effectiveRowCount === 0) {
      if (virtualRowsCacheRef.current.length === 0) return virtualRowsCacheRef.current;
      virtualRowsCacheRef.current = [];
      return virtualRowsCacheRef.current;
    }

    const rowAreaOffset = Math.max(0, scrollTop - headerHeight);
    // Fall back to `initialRect.height` whenever `clientHeight` is unmeasured (0). This
    // matches TanStack's `initialRect` semantics — without it, jsdom (and any pre-layout
    // render) would compute a zero viewport, collapse `lastVisible` to -1, and produce a
    // virtualRows window that excludes rows whose visibility consumers later check.
    const measuredHeight = containerRef.current?.clientHeight ?? 0;
    const viewportHeight = measuredHeight > 0 ? measuredHeight : initialRectHeight;
    const viewportRowAreaHeight = Math.max(0, viewportHeight - headerHeight);

    let firstVisible: number;
    let lastVisible: number;
    if (!enableDynamicRowHeight) {
      firstVisible = Math.max(0, Math.floor(rowAreaOffset / rowHeight));
      lastVisible = Math.min(
        effectiveRowCount - 1,
        Math.ceil((rowAreaOffset + viewportRowAreaHeight) / rowHeight) - 1
      );
    } else {
      // Binary search the first row whose top-offset >= rowAreaOffset, back up by 1.
      const offsets = dynamicLayout?.offsets ?? [];
      let lo = 0;
      let hi = effectiveRowCount - 1;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if ((offsets[mid] ?? mid * rowHeight) < rowAreaOffset) lo = mid + 1;
        else hi = mid;
      }
      firstVisible = Math.max(0, lo - 1);
      let end = firstVisible;
      while (
        end < effectiveRowCount - 1 &&
        rowTopOffset(end) + sizeForRowIndex(end) < rowAreaOffset + viewportRowAreaHeight
      ) {
        end++;
      }
      lastVisible = end;
    }

    const start = Math.max(0, firstVisible - overscan);
    const endIdx = Math.min(effectiveRowCount - 1, lastVisible + overscan);

    const items: VirtualItem[] = [];
    for (let i = start; i <= endIdx; i++) {
      const size = sizeForRowIndex(i);
      const itemStart = rowTopOffset(i) + headerHeight;
      items.push({ key: i, index: i, start: itemStart, end: itemStart + size, size, lane: 0 });
    }

    // Pinned-row "always include" semantics — matches the prior TanStack rangeExtractor
    // (preserved at `useVirtualization.ts:43–53` before this rewrite).
    if (
      pinnedRowIndex != null &&
      pinnedRowIndex >= 0 &&
      pinnedRowIndex < effectiveRowCount &&
      (pinnedRowIndex < start || pinnedRowIndex > endIdx)
    ) {
      const size = sizeForRowIndex(pinnedRowIndex);
      const itemStart = rowTopOffset(pinnedRowIndex) + headerHeight;
      const item: VirtualItem = {
        key: pinnedRowIndex,
        index: pinnedRowIndex,
        start: itemStart,
        end: itemStart + size,
        size,
        lane: 0,
      };
      const insertAt = items.findIndex((it) => it.index > pinnedRowIndex);
      if (insertAt < 0) items.push(item);
      else items.splice(insertAt, 0, item);
    }

    // Reference stability: if the new list matches the cached one (same indices,
    // start, size, lane in the same order), reuse the cached reference. This keeps
    // `virtualRows` referentially stable across fine-grained scroll updates that don't
    // change the visible row set, preventing spurious downstream re-renders that can
    // clobber editor input selection.
    const prev = virtualRowsCacheRef.current;
    if (prev.length === items.length) {
      let same = true;
      for (let i = 0; i < items.length; i++) {
        const a = prev[i];
        const b = items[i];
        if (a.index !== b.index || a.start !== b.start || a.size !== b.size || a.lane !== b.lane) {
          same = false;
          break;
        }
      }
      if (same) return prev;
    }
    virtualRowsCacheRef.current = items;
    return items;
  }, [
    enabled,
    effectiveRowCount,
    scrollTop,
    headerHeight,
    overscan,
    enableDynamicRowHeight,
    rowHeight,
    rowTopOffset,
    dynamicLayout,
    sizeForRowIndex,
    pinnedRowIndex,
    containerRef,
    initialRectHeight,
  ]);

  const scrollToRowIndex = useCallback(
    (index: number, opts?: ScrollToRowOptions) => {
      if (!enabled) return;
      const el = containerRef.current;
      if (!el) return;
      if (index < 0 || index >= effectiveRowCount) return;

      const align = opts?.align ?? 'auto';
      const behavior = opts?.behavior ?? 'auto';
      const itemTop = rowTopOffset(index) + headerHeight;
      const itemHeight = sizeForRowIndex(index);
      const measuredHeight = el.clientHeight;
      const viewportHeight = measuredHeight > 0 ? measuredHeight : initialRectHeight;
      // Read from the rAF-throttled `scrollTop` state, not `el.scrollTop`. TanStack's
      // scrollToIndex compared against its internal scrollOffset (which lags real DOM
      // by one rAF). Reading live DOM here causes a race: a rAF scheduled at edit-start
      // (when scrollTop was 0 and "row N is visible" was the correct judgment) fires
      // AFTER the user scrolls to a new position; reading live scrollTop then makes it
      // think the row needs scrolling-back, undoing the user's scroll. Matching TanStack's
      // laggy semantics avoids this.
      const currentScrollTop = scrollTop;

      let nextScrollTop: number;
      if (align === 'start') {
        // `scrollPaddingStart: headerHeight` from the prior TanStack config — without
        // it the row lands behind the sticky header at scrollTop = itemStart.
        nextScrollTop = itemTop - headerHeight;
      } else if (align === 'end') {
        nextScrollTop = itemTop + itemHeight - viewportHeight;
      } else if (align === 'center') {
        nextScrollTop = itemTop + itemHeight / 2 - viewportHeight / 2;
      } else {
        const visibleTop = currentScrollTop + headerHeight;
        const visibleBottom = currentScrollTop + viewportHeight;
        if (itemTop < visibleTop) {
          nextScrollTop = itemTop - headerHeight;
        } else if (itemTop + itemHeight > visibleBottom) {
          nextScrollTop = itemTop + itemHeight - viewportHeight;
        } else {
          return;
        }
      }
      nextScrollTop = Math.max(0, nextScrollTop);
      // `scrollTo({ behavior })` is the only path that respects smooth scrolling, but
      // it can throw in some jsdom setups when called with a behavior option. Use direct
      // scrollTop assignment for the default ('auto') case — same pattern as the
      // non-virtualized path in `usePaneScrollSync.handleScrollToRow`.
      if (behavior === 'smooth' && typeof el.scrollTo === 'function') {
        el.scrollTo({ top: nextScrollTop, behavior: 'smooth' });
      } else {
        el.scrollTop = nextScrollTop;
      }
    },
    [enabled, containerRef, effectiveRowCount, headerHeight, rowTopOffset, sizeForRowIndex, initialRectHeight, scrollTop]
  );

  return {
    virtualRows,
    totalRowSize,
    scrollToRowIndex,
    measureRowElement,
    headerHeight,
  };
}
