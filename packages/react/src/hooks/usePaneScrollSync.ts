import { useRef, useCallback, useEffect, useLayoutEffect } from 'react';
import type { VirtualItem, GridDomRef } from '@gridforge/react-core';
import type { GridColumn, ScrollOptions, UseGridLayoutResult } from '@gridforge/react-core';
import { getColumnId } from '@gridforge/react-core';
import {
  normalizeWheelDeltaPixel,
  type ScrollLayoutMetrics,
  emptyScrollLayoutMetrics,
  parseDataRowIndexFromElement,
  escapeColumnIdForAttrSelector,
  isDataCellVisibleInScrollCenter,
} from '../utils/gridScrollUtils';
import { useScrollbarAutoHide } from './useScrollbarAutoHide';

export interface UsePaneScrollSyncOptions {
  centerPaneRef: GridDomRef<HTMLDivElement>;
  leftPaneRef: GridDomRef<HTMLDivElement>;
  rightPaneRef: GridDomRef<HTMLDivElement>;
  leftPaneBodyRef: GridDomRef<HTMLDivElement>;
  rightPaneBodyRef: GridDomRef<HTMLDivElement>;
  leftHeaderRef: GridDomRef<HTMLDivElement>;
  centerHeaderRef: GridDomRef<HTMLDivElement>;
  rightHeaderRef: GridDomRef<HTMLDivElement>;
  scrollableRef: React.RefObject<HTMLElement | null>;
  hasPinnedColumns: boolean;
  virtualizationEnabled: boolean | undefined;
  totalRowSize: number;
  unifiedLayoutTotalWidth: number;
  containerWidth: number;
  containerHeight: number;
  scrollableWidth: number;
  unifiedHeaderHeight: number;
  unifiedHeaderWidth: number;
  pinnedGroupWidths: UseGridLayoutResult['pinnedGroupWidths'];
  virtualRows: VirtualItem[];
  virtualHeaderHeight: number | undefined;
  enhancedColumns: GridColumn<any>[];
  scrollToRowIndex: ((index: number, options?: any) => void) | undefined;
  pinnedLayoutRef: React.MutableRefObject<{
    leftPinnedIds: Set<string>;
    rightPinnedIds: Set<string>;
  }>;
  revealCellHorizontallyInScrollViewport: (rowIndex: number, columnId: string) => void;
}

export interface UsePaneScrollSyncResult {
  syntheticVScrollRef: GridDomRef<HTMLDivElement>;
  syntheticHScrollRef: GridDomRef<HTMLDivElement>;
  handleScrollToRow: (rowIndex: number, options?: ScrollOptions) => void;
  handleScrollToColumn: (columnId: string, options?: ScrollOptions) => void;
  handleScrollToCell: (rowIndex: number, columnId: string, options?: ScrollOptions) => void;
}

export function usePaneScrollSync({
  centerPaneRef,
  leftPaneRef,
  rightPaneRef,
  leftPaneBodyRef,
  rightPaneBodyRef,
  leftHeaderRef,
  centerHeaderRef,
  rightHeaderRef,
  scrollableRef,
  hasPinnedColumns,
  virtualizationEnabled,
  totalRowSize,
  unifiedLayoutTotalWidth,
  containerWidth,
  containerHeight,
  scrollableWidth,
  unifiedHeaderHeight,
  unifiedHeaderWidth,
  pinnedGroupWidths,
  virtualRows,
  virtualHeaderHeight,
  enhancedColumns,
  scrollToRowIndex,
  pinnedLayoutRef,
  revealCellHorizontallyInScrollViewport,
}: UsePaneScrollSyncOptions): UsePaneScrollSyncResult {
  /** Synthetic full-height vertical scrollbar rendered to the right of the three-pane row. */
  const syntheticVScrollRef = useRef<HTMLDivElement>(null);
  /** Synthetic horizontal scrollbar rendered below the three-pane row. */
  const syntheticHScrollRef = useRef<HTMLDivElement>(null);
  /**
   * Set to true immediately before we programmatically assign synthBar.scrollTop so the
   * resulting async scroll event on the synthBar is ignored by onSynthVBarScroll.
   * Without this guard, rapid wheel scrolling causes scroll-fighting: the stale async
   * event fires after center.scrollTop has already advanced, and onSynthVBarScroll snaps
   * center back to the old position (and drags side panes with it).
   */
  const synthBarProgrammaticScrollRef = useRef(false);
  /** Same guard for the horizontal synthetic scrollbar. */
  const synthHBarProgrammaticScrollRef = useRef(false);

  /** Cached layout for scroll clamping — updated by ResizeObserver + layout sync, not on every wheel event. */
  const centerScrollLayoutRef = useRef<ScrollLayoutMetrics>(emptyScrollLayoutMetrics());
  const unifiedScrollLayoutRef = useRef<ScrollLayoutMetrics>(emptyScrollLayoutMetrics());
  /** Accumulates wheel deltas per frame; flushed in one rAF to coalesce burst input. */
  const jsWheelAccumRef = useRef<{ accY: number; accX: number; rafId: number | null }>({
    accY: 0,
    accX: 0,
    rafId: null,
  });

  const refreshCenterScrollLayout = useCallback(() => {
    const el = centerPaneRef.current;
    if (!el) return;
    centerScrollLayoutRef.current = {
      clientWidth: el.clientWidth,
      clientHeight: el.clientHeight,
      scrollWidth: el.scrollWidth,
      scrollHeight: el.scrollHeight,
    };
  }, [centerPaneRef]);

  const refreshUnifiedScrollLayout = useCallback(() => {
    const el = scrollableRef.current;
    if (!el) return;
    unifiedScrollLayoutRef.current = {
      clientWidth: el.clientWidth,
      clientHeight: el.clientHeight,
      scrollWidth: el.scrollWidth,
      scrollHeight: el.scrollHeight,
    };
  }, [scrollableRef]);

  // Phase 2 — Shared vertical scroll state (refs, not state, to avoid re-render per scroll frame).
  /** Canonical vertical scroll offset shared across all three panes. */
  const sharedScrollTopRef = useRef<number>(0);
  /** Tracks the previous value of hasPinnedColumns to detect the false→true transition. */
  const prevHasFixedColumnsRef = useRef<boolean>(false);

  // Center pane is the sole vertical scroll authority; side pane bodies follow by transform.
  const syncSidePaneVerticalOffset = useCallback((y: number) => {
    const translate = `translate3d(0px, ${-y}px, 0px)`;
    if (leftPaneBodyRef.current) {
      leftPaneBodyRef.current.style.transform = translate;
    }
    if (rightPaneBodyRef.current) {
      rightPaneBodyRef.current.style.transform = translate;
    }
  }, [leftPaneBodyRef, rightPaneBodyRef]);

  const handleCenterPaneScroll = useCallback(() => {
    const center = centerPaneRef.current;
    if (!center) return;
    const y = Math.round(center.scrollTop);
    sharedScrollTopRef.current = y;
    syncSidePaneVerticalOffset(y);
    // Mirror vertical scroll position to the synthetic full-height scrollbar.
    // Set the guard BEFORE assigning scrollTop so the resulting async scroll event
    // on the synthBar is recognised as programmatic and ignored by onSynthVBarScroll.
    const synthBar = syntheticVScrollRef.current;
    if (synthBar && synthBar.scrollTop !== y) {
      synthBarProgrammaticScrollRef.current = true;
      synthBar.scrollTop = y;
    }
    // Mirror horizontal scroll position to the synthetic horizontal scrollbar.
    const synthHBar = syntheticHScrollRef.current;
    const x = center.scrollLeft;
    if (synthHBar && synthHBar.scrollLeft !== x) {
      synthHBarProgrammaticScrollRef.current = true;
      synthHBar.scrollLeft = x;
    }
  }, [centerPaneRef, syncSidePaneVerticalOffset]);

  const applyProgrammaticPaneWheel = useCallback((event: WheelEvent) => {
    const center = centerPaneRef.current;
    if (!center) return;
    if (event.deltaY === 0 && event.deltaX === 0) return;
    if (event.deltaY !== 0 || event.deltaX !== 0) {
      event.preventDefault();
    }
    const m = centerScrollLayoutRef.current;
    const pageH = m.clientHeight || 0;
    const acc = jsWheelAccumRef.current;
    acc.accY += normalizeWheelDeltaPixel(event.deltaY, event.deltaMode, pageH);
    acc.accX += normalizeWheelDeltaPixel(event.deltaX, event.deltaMode, pageH);
    if (acc.rafId != null) return;
    acc.rafId = requestAnimationFrame(() => {
      acc.rafId = null;
      const el = centerPaneRef.current;
      if (!el) {
        acc.accY = 0;
        acc.accX = 0;
        return;
      }
      // Read scroll bounds from the live DOM on every frame rather than the cache.
      // The cache (centerScrollLayoutRef) can be stale immediately after the Path 2 → Path 1
      // transition: it is populated in a useLayoutEffect that fires before the center pane's
      // scroll content has fully settled. A non-zero but too-small cached scrollHeight would
      // pass the old "=== 0" guard undetected and permanently cap maxY at a tiny value.
      // Reading el.scrollHeight / el.clientHeight directly inside rAF is always safe — rAF
      // runs between frames after layout is committed.
      const maxY = Math.max(0, el.scrollHeight - el.clientHeight);
      const maxX = Math.max(0, el.scrollWidth - el.clientWidth);
      const targetScrollTop = Math.min(maxY, Math.max(0, el.scrollTop + acc.accY));
      el.scrollTop = targetScrollTop;
      el.scrollLeft = Math.min(maxX, Math.max(0, el.scrollLeft + acc.accX));
      acc.accY = 0;
      acc.accX = 0;
      handleCenterPaneScroll();
    });
  }, [centerPaneRef, handleCenterPaneScroll]);

  const applyProgrammaticScrollWheel = useCallback(
    (event: WheelEvent) => {
      const scrollEl = scrollableRef.current;
      if (!scrollEl) return;
      if (event.deltaY === 0 && event.deltaX === 0) return;
      if (event.deltaY !== 0 || event.deltaX !== 0) {
        event.preventDefault();
      }
      const m = unifiedScrollLayoutRef.current;
      const pageH = m.clientHeight || 0;
      const acc = jsWheelAccumRef.current;
      acc.accY += normalizeWheelDeltaPixel(event.deltaY, event.deltaMode, pageH);
      acc.accX += normalizeWheelDeltaPixel(event.deltaX, event.deltaMode, pageH);
      if (acc.rafId != null) return;
      acc.rafId = requestAnimationFrame(() => {
        acc.rafId = null;
        const el = scrollableRef.current;
        if (!el) {
          acc.accY = 0;
          acc.accX = 0;
          return;
        }
        // Same live-DOM pattern as applyProgrammaticPaneWheel: read bounds directly
        // from the element inside rAF to avoid stale-cache issues.
        const maxY = Math.max(0, el.scrollHeight - el.clientHeight);
        const maxX = Math.max(0, el.scrollWidth - el.clientWidth);
        el.scrollTop = Math.min(maxY, Math.max(0, el.scrollTop + acc.accY));
        el.scrollLeft = Math.min(maxX, Math.max(0, el.scrollLeft + acc.accX));
        sharedScrollTopRef.current = el.scrollTop;
        acc.accY = 0;
        acc.accX = 0;
      });
    },
    [scrollableRef]
  );

  /** Attach center scroll listener and keep side pane transforms in sync. */
  useEffect(() => {
    if (!hasPinnedColumns) return;
    const left = leftPaneRef.current;
    const center = centerPaneRef.current;
    const right = rightPaneRef.current;
    const synthBar = syntheticVScrollRef.current;
    const synthHBar = syntheticHScrollRef.current;
    const onCenterScroll = () => {
      handleCenterPaneScroll();
    };
    const onPaneWheel = (event: WheelEvent) => applyProgrammaticPaneWheel(event);
    // Synthetic vertical scrollbar → center pane vertical sync.
    const onSynthVBarScroll = () => {
      const sb = syntheticVScrollRef.current;
      const c = centerPaneRef.current;
      // Programmatic update from handleCenterPaneScroll: consume the flag and bail out.
      // This prevents scroll-fighting where a stale async event from a previous frame
      // would snap center.scrollTop back to an already-superseded position.
      if (synthBarProgrammaticScrollRef.current) {
        synthBarProgrammaticScrollRef.current = false;
        return;
      }
      if (!sb || !c || c.scrollTop === sb.scrollTop) return;
      c.scrollTop = sb.scrollTop;
      // Explicitly sync side panes — the center 'scroll' event may fire asynchronously
      // or not at all, so drive the transform update immediately.
      handleCenterPaneScroll();
    };
    // Synthetic horizontal scrollbar → center pane horizontal sync.
    const onSynthHBarScroll = () => {
      const shb = syntheticHScrollRef.current;
      const c = centerPaneRef.current;
      if (synthHBarProgrammaticScrollRef.current) {
        synthHBarProgrammaticScrollRef.current = false;
        return;
      }
      if (!shb || !c || c.scrollLeft === shb.scrollLeft) return;
      c.scrollLeft = shb.scrollLeft;
    };
    left?.addEventListener('wheel', onPaneWheel, { passive: false });
    center?.addEventListener('scroll', onCenterScroll, { passive: true });
    center?.addEventListener('wheel', onPaneWheel, { passive: false });
    right?.addEventListener('wheel', onPaneWheel, { passive: false });
    synthBar?.addEventListener('scroll', onSynthVBarScroll, { passive: true });
    synthHBar?.addEventListener('scroll', onSynthHBarScroll, { passive: true });
    // Initial sync for mount / remount / programmatic scroll state restore.
    handleCenterPaneScroll();
    return () => {
      left?.removeEventListener('wheel', onPaneWheel);
      center?.removeEventListener('scroll', onCenterScroll);
      center?.removeEventListener('wheel', onPaneWheel);
      right?.removeEventListener('wheel', onPaneWheel);
      synthBar?.removeEventListener('scroll', onSynthVBarScroll);
      synthHBar?.removeEventListener('scroll', onSynthHBarScroll);
    };
  }, [
    applyProgrammaticPaneWheel,
    handleCenterPaneScroll,
    hasPinnedColumns,
    centerPaneRef,
    leftPaneRef,
    rightPaneRef,
  ]);

  // Unified path (no pinned columns): JS-driven wheel pipeline + synthetic scrollbar sync.
  useEffect(() => {
    if (hasPinnedColumns) return;
    const scrollEl = scrollableRef.current;
    if (!scrollEl) return;
    const synthBar = syntheticVScrollRef.current;
    const synthHBar = syntheticHScrollRef.current;
    const onUnifiedWheel = (event: WheelEvent) => applyProgrammaticScrollWheel(event);
    // Mirror unified element's scroll position to the synthetic scrollbars.
    const onUnifiedScroll = () => {
      const el = scrollableRef.current;
      if (!el) return;
      const y = Math.round(el.scrollTop);
      const x = el.scrollLeft;
      if (synthBar && synthBar.scrollTop !== y) {
        synthBarProgrammaticScrollRef.current = true;
        synthBar.scrollTop = y;
      }
      if (synthHBar && synthHBar.scrollLeft !== x) {
        synthHBarProgrammaticScrollRef.current = true;
        synthHBar.scrollLeft = x;
      }
    };
    // Synthetic vertical scrollbar → unified element vertical sync.
    const onSynthVBarScroll = () => {
      if (synthBarProgrammaticScrollRef.current) {
        synthBarProgrammaticScrollRef.current = false;
        return;
      }
      const el = scrollableRef.current;
      if (!synthBar || !el || el.scrollTop === synthBar.scrollTop) return;
      el.scrollTop = synthBar.scrollTop;
    };
    // Synthetic horizontal scrollbar → unified element horizontal sync.
    const onSynthHBarScroll = () => {
      if (synthHBarProgrammaticScrollRef.current) {
        synthHBarProgrammaticScrollRef.current = false;
        return;
      }
      const el = scrollableRef.current;
      if (!synthHBar || !el || el.scrollLeft === synthHBar.scrollLeft) return;
      el.scrollLeft = synthHBar.scrollLeft;
    };
    scrollEl.addEventListener('wheel', onUnifiedWheel, { passive: false });
    scrollEl.addEventListener('scroll', onUnifiedScroll, { passive: true });
    synthBar?.addEventListener('scroll', onSynthVBarScroll, { passive: true });
    synthHBar?.addEventListener('scroll', onSynthHBarScroll, { passive: true });
    // Initial sync for mount / remount.
    onUnifiedScroll();
    return () => {
      scrollEl.removeEventListener('wheel', onUnifiedWheel);
      scrollEl.removeEventListener('scroll', onUnifiedScroll);
      synthBar?.removeEventListener('scroll', onSynthVBarScroll);
      synthHBar?.removeEventListener('scroll', onSynthHBarScroll);
    };
  }, [applyProgrammaticScrollWheel, hasPinnedColumns, virtualizationEnabled, scrollableRef]);

  /** Per-pane header height synchronization.
   *  Measures all three pane header heights and applies the maximum so rows align visually
   *  across panes when column names have different lengths or wrap differently per pane.
   *
   *  The alignment is a floor (`min-height`), never a cap (`height`), and it is
   *  re-run whenever a header gains or loses a row. The inline floating-filter row is added
   *  to (or removed from) the header long after this effect first ran — under a fixed
   *  `height` it overflowed the sticky header box and covered data row 1, and a stale
   *  maximum left an empty band behind when the filter row went away.
   */
  useLayoutEffect(() => {
    if (!hasPinnedColumns) return;
    const els = [leftHeaderRef.current, centerHeaderRef.current, rightHeaderRef.current];
    const sync = () => {
      // Reset to natural height before measuring.
      for (const el of els) if (el) el.style.minHeight = '';
      const maxH = Math.max(0, ...els.map((el) => el?.offsetHeight ?? 0));
      if (maxH > 0) {
        for (const el of els) if (el) el.style.minHeight = `${maxH}px`;
      }
    };
    sync();
    // No `attributes` — the sync writes `style`, so observing attributes would loop.
    //
    // `subtree` as well. Only the CENTRE pane renders its header as
    // sibling rows (`PaneHeader variant="flex"`), so only there does the filter
    // row arrive as a direct child. The pinned panes use `variant="table"` and
    // add their filter row inside `<thead>`, so without `subtree` their
    // `.gf-pane-header`'s direct children never change and the observer never
    // fires for them.
    const mo = new MutationObserver(sync);
    for (const el of els) if (el) mo.observe(el, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, [hasPinnedColumns, containerWidth, containerHeight, leftHeaderRef, centerHeaderRef, rightHeaderRef]);

  // Restore vertical scroll position when pinned columns are activated at runtime.
  // When the render path switches from Path 2 (virtual, no pinned) to Path 1 (virtual + pinned),
  // the center pane is a newly-mounted element with scrollTop = 0. TanStack's _willUpdate layout
  // effect (which runs before this one) re-establishes scroll observation on the new element and
  // calls _scrollToOffset, but that call can be a no-op if the element's scrollHeight has not
  // yet been computed or if scrollTo fires asynchronously. This effect ensures the center pane's
  // scrollTop is explicitly restored, which fires a native scroll event that TanStack's listener
  // (already registered on the center pane at this point) can catch to update virtualRows.
  useLayoutEffect(() => {
    const wasFixed = prevHasFixedColumnsRef.current;
    prevHasFixedColumnsRef.current = hasPinnedColumns;
    // Only act on the false → true transition with virtualization active.
    if (!hasPinnedColumns || wasFixed) return;
    if (!virtualizationEnabled) return;
    const center = centerPaneRef.current;
    if (!center) return;
    const savedTop = sharedScrollTopRef.current;
    if (savedTop <= 0) return;
    center.scrollTop = savedTop;
  }, [hasPinnedColumns, virtualizationEnabled, centerPaneRef]);

  // A side pane that mounts while the grid is already scrolled (pinning a column at runtime)
  // has no transform yet and would show rows from the top, i.e. an empty column. The effect
  // above runs once per `hasPinnedColumns`, so re-apply the centre offset whenever a side
  // pane appears or goes away. The pane test matches PaneLayout's (`totalWidth > 0`).
  // Declared after the scroll-restore effect above: on the unified-to-pinned switch that effect
  // puts the saved offset back on the new centre pane first, and this one then reads it.
  const hasLeftPane = (pinnedGroupWidths?.left.totalWidth ?? 0) > 0;
  const hasRightPane = (pinnedGroupWidths?.right.totalWidth ?? 0) > 0;
  useLayoutEffect(() => {
    if (hasPinnedColumns) handleCenterPaneScroll();
  }, [hasPinnedColumns, hasLeftPane, hasRightPane, handleCenterPaneScroll]);

  // Keep scroll metric cache in sync when content or viewport changes (not on every wheel tick).
  useLayoutEffect(() => {
    if (hasPinnedColumns) {
      refreshCenterScrollLayout();
    } else {
      refreshUnifiedScrollLayout();
    }
  }, [
    hasPinnedColumns,
    totalRowSize,
    unifiedLayoutTotalWidth,
    containerWidth,
    containerHeight,
    scrollableWidth,
    unifiedHeaderHeight,
    unifiedHeaderWidth,
    pinnedGroupWidths,
    refreshCenterScrollLayout,
    refreshUnifiedScrollLayout,
  ]);

  useEffect(() => {
    const el = hasPinnedColumns ? centerPaneRef.current : scrollableRef.current;
    if (!el) return;
    if (hasPinnedColumns) {
      refreshCenterScrollLayout();
    } else {
      refreshUnifiedScrollLayout();
    }
    const ro = new ResizeObserver(() => {
      if (hasPinnedColumns) {
        refreshCenterScrollLayout();
      } else {
        refreshUnifiedScrollLayout();
      }
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
    };
  }, [
    hasPinnedColumns,
    totalRowSize,
    unifiedLayoutTotalWidth,
    refreshCenterScrollLayout,
    refreshUnifiedScrollLayout,
    virtualizationEnabled,
    containerWidth,
    containerHeight,
    scrollableWidth,
    centerPaneRef,
    scrollableRef,
  ]);

  useEffect(() => {
    return () => {
      const acc = jsWheelAccumRef.current;
      if (acc.rafId != null) {
        cancelAnimationFrame(acc.rafId);
        acc.rafId = null;
      }
      acc.accY = 0;
      acc.accX = 0;
    };
  }, []);

  // Scroll API
  const handleScrollToRow = useCallback(
    (rowIndex: number, options?: ScrollOptions) => {
      if (!scrollToRowIndex) return;

      // TanStack's scrollToIndex is a no-op when virtualization is disabled
      // (enabled:false → Virtualizer._willUpdate sets scrollElement=null → elementScroll
      // early-exits on `instance.scrollElement?.scrollTo`). For non-virtualized grids all
      // rows are always in the DOM — use direct scrollTop assignment instead.
      if (!virtualizationEnabled) {
        const scrollEl = scrollableRef.current;
        if (!scrollEl) return;
        const rowEl = scrollEl.querySelector<HTMLElement>(
          `.gf-table-row[data-row-index="${rowIndex}"]`
        );
        if (!rowEl) return;
        // getBoundingClientRect converts DOM position to scroll-coordinate space correctly
        // regardless of offsetParent nesting or sticky-header geometry.
        const containerRect = scrollEl.getBoundingClientRect();
        const rowRect = rowEl.getBoundingClientRect();
        // rowTopInScroll: the row's position in scroll coordinates (invariant to scrollTop).
        const rowTopInScroll =
          rowRect.top - containerRect.top + scrollEl.scrollTop;
        const rowHeight = rowEl.offsetHeight;
        // Read the actual rendered header height from the DOM so that border-bottom and any
        // other extra pixels are included. Falls back to virtualHeaderHeight (config value) if
        // the element is not found (e.g. headerless grid or jsdom test environment).
        const headerEl = scrollEl.querySelector<HTMLElement>(
          '.gf-unified-header, .gf-pane-header'
        );
        const headerH = headerEl
          ? headerEl.getBoundingClientRect().height
          : (virtualHeaderHeight ?? 0);
        const align = options?.align ?? 'start';
        if (align === 'start') {
          scrollEl.scrollTop = Math.max(0, rowTopInScroll - headerH);
        } else if (align === 'end') {
          scrollEl.scrollTop = Math.max(0, rowTopInScroll + rowHeight - scrollEl.clientHeight);
        } else if (align === 'center') {
          scrollEl.scrollTop = Math.max(
            0,
            rowTopInScroll + rowHeight / 2 - scrollEl.clientHeight / 2
          );
        } else {
          // 'auto': scroll only when the row is not already fully in the visible area.
          // The visible content area starts below the sticky header band.
          const visibleTop = scrollEl.scrollTop + headerH;
          const visibleBottom = scrollEl.scrollTop + scrollEl.clientHeight;
          if (rowTopInScroll < visibleTop) {
            scrollEl.scrollTop = Math.max(0, rowTopInScroll - headerH);
          } else if (rowTopInScroll + rowHeight > visibleBottom) {
            scrollEl.scrollTop = Math.max(0, rowTopInScroll + rowHeight - scrollEl.clientHeight);
          }
        }
        return;
      }

      scrollToRowIndex(rowIndex, {
        align: options?.align ?? 'start',
        behavior: options?.behavior ?? 'auto',
      });
    },
    [scrollToRowIndex, virtualizationEnabled, scrollableRef, virtualHeaderHeight]
  );

  const handleScrollToColumn = useCallback(
    (columnId: string, _options?: ScrollOptions) => {
      const colIdx = enhancedColumns.findIndex((col, idx) => getColumnId(col, idx) === columnId);
      if (colIdx < 0) return;

      // Three-pane path: pinned columns are always visible — their pane has overflow-x:hidden
      // and the column always fills its pane. Return without touching any scroll state.
      if (hasPinnedColumns) {
        const { leftPinnedIds, rightPinnedIds } = pinnedLayoutRef.current;
        if (leftPinnedIds.has(columnId) || rightPinnedIds.has(columnId)) return;
      }

      const scrollCenter = scrollableRef.current;
      let rowIndex: number | null = null;

      // In the three-pane path the center pane is its own container — no sticky band insets.
      // In the unified path, inset by the sticky band widths so only the visible window is checked.
      const leftPx  = hasPinnedColumns ? 0 : (pinnedGroupWidths?.left.totalWidth  ?? 0);
      const rightPx = hasPinnedColumns ? 0 : (pinnedGroupWidths?.right.totalWidth ?? 0);

      // A) First virtual row only if its cell for this column is mounted and visible in the scrollport.
      if (virtualizationEnabled && scrollCenter) {
        const firstVisible = virtualRows[0]?.index;
        if (typeof firstVisible === 'number') {
          const esc = escapeColumnIdForAttrSelector(columnId);
          const probe = scrollCenter.querySelector(
            `[data-row-index="${firstVisible}"][data-column-id="${esc}"]`
          );
          if (probe && isDataCellVisibleInScrollCenter(probe, scrollCenter, leftPx, rightPx)) {
            rowIndex = firstVisible;
          }
        }
      }

      // B) First DOM-visible center cell for the target column (non-virtualized or virtual gap).
      if (rowIndex == null && scrollCenter) {
        const esc = escapeColumnIdForAttrSelector(columnId);
        const candidates = scrollCenter.querySelectorAll(`[data-column-id="${esc}"][data-row-index]`);
        for (let i = 0; i < candidates.length; i++) {
          const el = candidates[i];
          if (!isDataCellVisibleInScrollCenter(el, scrollCenter, leftPx, rightPx)) continue;
          const parsed = parseDataRowIndexFromElement(el);
          if (parsed != null) {
            rowIndex = parsed;
            break;
          }
        }
      }

      // C) First DOM-visible row host in the scrollable center.
      if (rowIndex == null && scrollCenter) {
        const hosts = scrollCenter.querySelectorAll('[data-row-index]');
        for (let i = 0; i < hosts.length; i++) {
          const el = hosts[i];
          if (!isDataCellVisibleInScrollCenter(el, scrollCenter, leftPx, rightPx)) continue;
          const parsed = parseDataRowIndexFromElement(el);
          if (parsed != null) {
            rowIndex = parsed;
            break;
          }
        }
      }

      // D) Last resort only.
      if (rowIndex == null) {
        rowIndex = 0;
      }

      if (typeof requestAnimationFrame !== 'undefined') {
        requestAnimationFrame(() => revealCellHorizontallyInScrollViewport(rowIndex!, columnId));
      } else {
        revealCellHorizontallyInScrollViewport(rowIndex!, columnId);
      }
    },
    [
      enhancedColumns,
      hasPinnedColumns,
      virtualizationEnabled,
      virtualRows,
      pinnedGroupWidths,
      pinnedLayoutRef,
      scrollableRef,
      revealCellHorizontallyInScrollViewport,
    ]
  );

  const handleScrollToCell = useCallback(
    (rowIndex: number, columnId: string, options?: ScrollOptions) => {
      handleScrollToRow(rowIndex, options);
      if (typeof requestAnimationFrame !== 'undefined') {
        requestAnimationFrame(() => revealCellHorizontallyInScrollViewport(rowIndex, columnId));
      } else {
        revealCellHorizontallyInScrollViewport(rowIndex, columnId);
      }
    },
    [handleScrollToRow, revealCellHorizontallyInScrollViewport]
  );

  // The synthetic bars are hidden at rest and shown while they scroll or are dragged.
  useScrollbarAutoHide([syntheticVScrollRef, syntheticHScrollRef], hasPinnedColumns);

  return {
    syntheticVScrollRef,
    syntheticHScrollRef,
    handleScrollToRow,
    handleScrollToColumn,
    handleScrollToCell,
  };
}
