import { useRef, useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { useVirtualRowPool } from '@gridforge/react-core';
import type { GridEngineCommands, GridEngineState, GridDomRef } from '@gridforge/react-core';
import type { PaneApi, PooledRendererApi } from '../components/PooledVirtualRowRenderer';
import {
  createFocusPairsGetter,
  readNeighbourTargets,
  syncNeighbourMarks,
} from '../components/focusPairsCache';

/**
 * Shared pool coordinator for Path 1 (virtualization on, with pinned columns).
 *
 * Owns one `useVirtualRowPool` invocation whose slot assignments drive all three
 * `PooledVirtualRowRenderer` instances (left pinned, center scrollable, right pinned).
 * Same row index → same slot index → same Y position in every pane, by construction.
 *
 * Owns the scroll handler (attached to the center pane — the scroll authority) and the
 * `useLayoutEffect`-driven imperative ops. Each pane's renderer registers its slot DOM
 * refs via `paneApiRef`; the coordinator iterates all three sets when applying transforms,
 * focus chrome, row-selection chrome, hover, and browser-focus rebinding.
 *
 * Aggregate `PooledRendererApi` is published to the parent's `poolApiRef` so the existing
 * `Grid.tsx` `useEffect([focusVersion]) → poolApiRef.current?.applyFocus()` wiring works
 * for Path 1 without modification.
 */
export interface UseSharedPoolCoordinatorOptions {
  rowCount: number;
  rowHeight: number;
  /** Fallback when scroll container hasn't been measured yet (initial render). */
  viewportHeightFallback: number;
  headerHeight: number;
  overscan: number;
  pinnedRowIndex: number | null;

  engineState: GridEngineState;
  /** Needed for `applyRowSelection`'s DISPLAY-in `isRowSelected` query — the
   *  engine's selection set is RAW-keyed, so it cannot be read directly against
   *  slot assignments. */
  engineCommands: GridEngineCommands;
  cellSelectionMode: 'none' | 'single' | 'multi';

  /** Center pane's scroll container — the authority for vertical scroll AND the measurement source. */
  scrollContainerRef: GridDomRef<HTMLElement>;

  /** Left pinned pane body — for cross-pane hover (mousemove). Optional: when no left pinned columns, omit. */
  leftPaneBodyRef?: React.RefObject<HTMLElement | HTMLDivElement | null>;
  /** Right pinned pane body — for cross-pane hover (mousemove). Optional: when no right pinned columns, omit. */
  rightPaneBodyRef?: React.RefObject<HTMLElement | HTMLDivElement | null>;

  /** Aggregate API the parent (Grid.tsx) consumes. Coordinator populates it on mount. */
  poolApiRef?: React.MutableRefObject<PooledRendererApi | null>;

  /** Clears `data-cell-pointer-hovered` from every cell in the grid container. Called on
   *  pool advance: a slot's underlying cell DOM is recycled to display a different
   *  (rowIndex, colId), so any attribute set before the advance points at the wrong cell.
   *  Next mouseenter re-establishes correct state. */
  clearAllCellPointerHovered?: () => void;
}

export interface UseSharedPoolCoordinatorResult {
  slotCount: number;
  slotAssignments: ReadonlyArray<number>;
  leftPaneApiRef: React.MutableRefObject<PaneApi | null>;
  centerPaneApiRef: React.MutableRefObject<PaneApi | null>;
  rightPaneApiRef: React.MutableRefObject<PaneApi | null>;
}

export function useSharedPoolCoordinator(
  options: UseSharedPoolCoordinatorOptions
): UseSharedPoolCoordinatorResult {
  const {
    rowCount,
    rowHeight,
    viewportHeightFallback,
    headerHeight,
    overscan,
    pinnedRowIndex,
    engineState,
    engineCommands,
    cellSelectionMode,
    scrollContainerRef,
    leftPaneBodyRef,
    rightPaneBodyRef,
    poolApiRef,
    clearAllCellPointerHovered,
  } = options;

  // Self-measured viewport. Avoids depending on the parent's useElementSize, which can
  // race or get stale-overwritten during reconciles when refs are reassigned via inline
  // ref callbacks. Updates via ResizeObserver attached directly to scrollContainerRef.
  const [measuredViewportHeight, setMeasuredViewportHeight] = useState<number>(0);
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const update = () => {
      const h = el.clientHeight;
      setMeasuredViewportHeight((prev) => (prev === h ? prev : h));
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => update());
    ro.observe(el);
    return () => ro.disconnect();
  }, [scrollContainerRef]);
  const effectiveViewportHeight = measuredViewportHeight || viewportHeightFallback;

  const { slotCount, slotAssignments, poolStart, syncAssignmentsForScrollTop, updatePoolStart } =
    useVirtualRowPool({
      rowCount,
      rowHeight,
      viewportHeight: effectiveViewportHeight,
      headerHeight,
      overscan,
      pinnedRowIndex,
    });


  // Per-pane API refs — each pane's PooledVirtualRowRenderer populates `current` with its
  // slot DOM refs via the paneApiRef prop. Coordinator iterates these for all imperative ops.
  const leftPaneApiRef = useRef<PaneApi | null>(null);
  const centerPaneApiRef = useRef<PaneApi | null>(null);
  const rightPaneApiRef = useRef<PaneApi | null>(null);

  // Live state refs — read from synchronous handlers and stable useCallbacks below.
  const slotAssignmentsRef = useRef<ReadonlyArray<number>>(slotAssignments);
  // Window start of whatever `slotAssignmentsRef.current` currently holds. Kept in
  // LOCKSTEP with that ref — it cannot be recovered from the array, because a
  // `pinnedRowIndex` above the window sits in a slot and would read as the
  // smallest entry.
  const refPoolStartRef = useRef<number>(poolStart);
  // Row count the layout effect last saw; written only inside that effect.
  const committedRowCountRef = useRef(rowCount);
  const engineStateRef = useRef(engineState);
  engineStateRef.current = engineState;
  const engineCommandsRef = useRef(engineCommands);
  engineCommandsRef.current = engineCommands;
  const rowHeightRef = useRef(rowHeight);
  rowHeightRef.current = rowHeight;
  const cellSelectionModeRef = useRef(cellSelectionMode);
  cellSelectionModeRef.current = cellSelectionMode;

  // Set true on pool advance; useLayoutEffect picks it up after React commits the matching
  // pool position. Browser-focus rebinding deferred for the same closure-staleness reason
  // documented in PooledVirtualRowRenderer (Path 2).
  const needsRebindFocusRef = useRef(false);

  // Stable iterator over all currently-registered panes.
  const forEachPane = useCallback((fn: (pane: PaneApi) => void) => {
    if (leftPaneApiRef.current) fn(leftPaneApiRef.current);
    if (centerPaneApiRef.current) fn(centerPaneApiRef.current);
    if (rightPaneApiRef.current) fn(rightPaneApiRef.current);
  }, []);

  // ---------------------------------------------------------------------------
  // applyTransforms — repositions every slot in every pane to rowIndex × rowHeight.
  // Iterates all three panes' slot div refs; same row index → same Y in all panes.
  // ---------------------------------------------------------------------------
  const applyTransforms = useCallback(() => {
    const assignments = slotAssignmentsRef.current;
    const rh = rowHeightRef.current;
    forEachPane((pane) => {
      const refs = pane.slotDivRefs.current;
      for (let s = 0; s < assignments.length; s++) {
        const el = refs[s];
        if (!el) continue;
        const rowIdx = assignments[s];
        if (rowIdx < 0) {
          // X comes from `--gf-col-x`, the column-window origin the renderer
          // sets on the row.
          // Path 1 writes row transforms HERE, not in the renderer, so writing a
          // bare `translateY` left the pinned row box at content-x 0 while the
          // slot writer used the real origin — cells landed ~52,600 px to the
          // left of the pane and it rendered blank.
          el.style.transform = 'translate(var(--gf-col-x, 0px), -9999px)';
          el.style.visibility = 'hidden';
        } else {
          el.style.transform = `translate(var(--gf-col-x, 0px), ${rowIdx * rh}px)`;
          el.style.visibility = '';
        }
      }
    });
  }, [forEachPane]);

  // ---------------------------------------------------------------------------
  // applyFocus — toggles gf-cell-focused on whichever pane/cell holds the
  // engine's focused (rowIndex, columnId). Skipped when cell selection is 'none'
  // (matches getCellRenderFlags suppression).
  // ---------------------------------------------------------------------------
  // Cached [wrapper, .gf-cell] pairs — see `focusPairsCache.ts`.
  const getFocusPairs = useState(createFocusPairsGetter)[0];

  const applyFocus = useCallback(() => {
    if (cellSelectionModeRef.current === 'none') return;
    const focused = engineStateRef.current.getFocusedCell();
    const focusedRow = focused?.rowIndex ?? -1;
    const focusedCol = focused?.columnId ?? '';
    const assignments = slotAssignmentsRef.current;
    let targets: ReturnType<typeof readNeighbourTargets> | null = null;

    forEachPane((pane) => {
      const refs = pane.slotDivRefs.current;
      for (let s = 0; s < assignments.length; s++) {
        const slotEl = refs[s];
        if (!slotEl) continue;
        const pairs = getFocusPairs(slotEl);
        targets ??= readNeighbourTargets(slotEl);
        const slotIsFocusedRow = assignments[s] === focusedRow && focusedRow >= 0;
        for (let i = 0; i < pairs.length; i++) {
          const [wrapper, cellEl] = pairs[i];
          const columnId = wrapper.getAttribute('data-column-id');
          syncNeighbourMarks(cellEl, `${assignments[s]}:${columnId}`, targets);
          const isFocusedCell = slotIsFocusedRow && columnId === focusedCol;
          // Write only on change. This runs per pool advance across all
          // three panes and visits every pooled cell, while at most one is focused —
          // unconditional writes made the per-scroll DOM cost scale with column count.
          if (cellEl.classList.contains('gf-cell-focused') !== isFocusedCell) {
            if (isFocusedCell) {
              cellEl.classList.add('gf-cell-focused');
            } else {
              cellEl.classList.remove('gf-cell-focused');
            }
          }
        }
      }
    });
  }, [forEachPane, getFocusPairs]);

  // ---------------------------------------------------------------------------
  // applyRowSelection — toggles gf-row-selected on the slot row div in every
  // pane whose current assignment is a selected row. Cross-pane row tints stay
  // aligned across pinned + scrollable columns by construction.
  // ---------------------------------------------------------------------------
  // ---------------------------------------------------------------------------
  // applyHover — toggles data-row-hovered="true" on the slot row div in every
  // pane whose current assignment matches `rowIndex`. -1 clears across all panes.
  // Drives cross-pane row hover so pointing at any cell highlights the row in the
  // pinned + scrollable panes simultaneously.
  // ---------------------------------------------------------------------------
  const currentHoveredRowRef = useRef<number>(-1);
  // `force` skips the row-equality early-return so the slot iteration runs
  // even when rowIndex is unchanged. Required when slot assignments shift
  // (pool advance during scroll, or React commit after a pool advance) —
  // the previously-marked slot may now display a different row at a
  // different viewport position.
  const applyHover = useCallback((rowIndex: number, force: boolean = false) => {
    if (!force && currentHoveredRowRef.current === rowIndex) return;
    currentHoveredRowRef.current = rowIndex;
    const assignments = slotAssignmentsRef.current;
    forEachPane((pane) => {
      const refs = pane.slotDivRefs.current;
      for (let s = 0; s < assignments.length; s++) {
        const slotEl = refs[s];
        if (!slotEl) continue;
        if (assignments[s] === rowIndex && rowIndex >= 0) {
          slotEl.setAttribute('data-row-hovered', 'true');
        } else {
          slotEl.removeAttribute('data-row-hovered');
        }
      }
    });
  }, [forEachPane]);

  const applyRowSelection = useCallback(() => {
    const isRowSelected = engineCommandsRef.current.isRowSelected;
    const assignments = slotAssignmentsRef.current;
    forEachPane((pane) => {
      const refs = pane.slotDivRefs.current;
      for (let s = 0; s < assignments.length; s++) {
        const slotEl = refs[s];
        if (!slotEl) continue;
        // DISPLAY index — query through the command, which owns the translation.
        const rowIdx = assignments[s];
        // `isRowSelected` is dev's identity-keyed predicate; the write-on-change guard
        // below limits DOM writes. Both are needed.
        const isSelected = rowIdx >= 0 && isRowSelected(rowIdx);
        // Write only on change — same rationale as applyFocus above.
        if (slotEl.classList.contains('gf-row-selected') !== isSelected) {
          if (isSelected) {
            slotEl.classList.add('gf-row-selected');
          } else {
            slotEl.classList.remove('gf-row-selected');
          }
        }
      }
    });
  }, [forEachPane]);

  // ---------------------------------------------------------------------------
  // rebindFocusAfterPoolAdvance — when pool advances and the slot containing the
  // engine's focused cell is reassigned, browser focus is stuck on a recycled DOM
  // node displaying the wrong row. Walk the three pane slot ref maps to find which
  // pane currently owns document.activeElement; if its slot's current row no longer
  // matches engine focus, re-target browser focus to the slot now holding the
  // focused row (could be any pane — focused column may live in left/center/right).
  // Skipped while editing (editor input owns focus during edit session).
  // ---------------------------------------------------------------------------
  const rebindFocusAfterPoolAdvance = useCallback(() => {
    const state = engineStateRef.current;
    if (state.editingCell != null) return;
    const focused = state.getFocusedCell();
    if (!focused) return;
    const activeEl = (typeof document !== 'undefined' ? document.activeElement : null) as
      | HTMLElement
      | null;
    if (!activeEl) return;

    const assignments = slotAssignmentsRef.current;
    let activeSlotIdx = -1;
    const allPanes: Array<PaneApi | null> = [
      leftPaneApiRef.current,
      centerPaneApiRef.current,
      rightPaneApiRef.current,
    ];
    for (const pane of allPanes) {
      if (!pane) continue;
      for (let s = 0; s < pane.slotDivRefs.current.length; s++) {
        const slotEl = pane.slotDivRefs.current[s];
        if (slotEl && slotEl.contains(activeEl)) {
          activeSlotIdx = s;
          break;
        }
      }
      if (activeSlotIdx >= 0) break;
    }
    if (activeSlotIdx < 0) return;
    const activeRowIdx = assignments[activeSlotIdx];
    if (activeRowIdx === focused.rowIndex) return;

    // Find which slot now holds the focused row.
    let targetSlotIdx = -1;
    for (let s = 0; s < assignments.length; s++) {
      if (assignments[s] === focused.rowIndex) {
        targetSlotIdx = s;
        break;
      }
    }
    if (targetSlotIdx < 0) {
      activeEl.blur();
      return;
    }

    // Focused column may be in any pane (left pinned, center scrollable, right pinned).
    // Walk panes' target slot until we find a wrapper for the focused column.
    for (const pane of allPanes) {
      if (!pane) continue;
      const slotEl = pane.slotDivRefs.current[targetSlotIdx];
      if (!slotEl) continue;
      const wrapper = slotEl.querySelector(
        `[data-column-id="${focused.columnId}"]`
      ) as HTMLElement | null;
      if (wrapper) {
        const cellEl = (wrapper.querySelector('.gf-cell') ?? wrapper) as HTMLElement | null;
        cellEl?.focus({ preventScroll: true });
        return;
      }
    }
  }, []);

  // ---------------------------------------------------------------------------
  // useLayoutEffect — same guard rationale as the Path 2 pool: only overwrite
  // slotAssignmentsRef when React's committed pool start matches the live ref.
  // Apply transforms always (positions are correct even during guard=FAIL because
  // the ref reflects the latest scroll). Apply focus/row-selection/rebind only
  // when guard passed (cell content matches the ref window).
  //
  // Structural-change carve-out: when slotCount changes (viewport
  // reflow or virtualization-activation transition under pinned columns), the
  // length-mismatch path adopts React's state unconditionally — the in-flight-
  // scroll guard only applies when slotCount is stable. Without this, the
  // coordinator (which is mounted unconditionally by PinnedPaneLayout to satisfy
  // Rules of Hooks) carries a `[]` ref from Path 4 (rowCount=0) into Path 1,
  // the guard fails (refPool=-1 vs reactPool=0), and applyTransforms runs over
  // the empty ref — leaving every slot at translateY(0) until the first scroll.
  // ---------------------------------------------------------------------------
  useLayoutEffect(() => {
    const sameLength = slotAssignmentsRef.current.length === slotAssignments.length;
    const rowCountChanged = committedRowCountRef.current !== rowCount;
    committedRowCountRef.current = rowCount;
    // Both window starts are carried, never derived from the arrays — see
    // `refPoolStartRef`. `poolStart` is the window React just rendered.
    const reactPool = poolStart;
    const refPool = refPoolStartRef.current;
    const guardPassed = sameLength && reactPool === refPool;
    const adoptReact = !sameLength || guardPassed;
    // Slot content matches the ref: React's state was adopted and not replaced below.
    let contentCurrent = adoptReact;
    if (adoptReact) {
      slotAssignmentsRef.current = slotAssignments;
      refPoolStartRef.current = poolStart;
    }
    // The pool size follows `overscan`, but the window start is only recomputed on
    // scroll. When the size changes without a scroll (overscan changed at runtime), re-derive
    // the window from the live scroll position, or the committed start (`firstVisible - old
    // overscan`) can leave visible rows outside a smaller pool until the next scroll event.
    // Same for a row-count change (a filter) that keeps the slot count; the
    // committed start can sit past the new last row, leaving every slot empty.
    if (!sameLength || rowCountChanged) {
      const scrollEl = scrollContainerRef.current;
      if (scrollEl) {
        const live = syncAssignmentsForScrollTop(scrollEl.scrollTop);
        if (live.poolStart !== poolStart) {
          slotAssignmentsRef.current = live.assignments;
          refPoolStartRef.current = live.poolStart;
          updatePoolStart(live.poolStart);
          // The ref now holds a window React has not rendered yet: chrome waits for that
          // commit (which passes the guard), and the focus rebind is due once it lands.
          contentCurrent = false;
          needsRebindFocusRef.current = true;
        }
      }
    }
    applyTransforms();
    // Content is current whenever the ref holds React's state (`adoptReact`): guard passed, or
    // a length change, which includes every edit start and end.
    if (contentCurrent) {
      applyFocus();
      applyRowSelection();
      // Re-apply hover after React commits new slot content. force=true
      // bypasses the row-equality early-return: slot assignments may have
      // shifted since the last applyHover call, so the previously-marked
      // slot may now display a different row. Mirrors PooledVirtualRowRenderer's
      // post-commit re-apply (its applyHover has no early-return; ours does,
      // hence the explicit force).
      applyHover(currentHoveredRowRef.current, true);
    }
    if (contentCurrent && needsRebindFocusRef.current) {
      needsRebindFocusRef.current = false;
      rebindFocusAfterPoolAdvance();
    }
  });

  // ---------------------------------------------------------------------------
  // Scroll handler — single attachment to the center pane (scroll authority).
  // Left/right pinned panes are mirrored via existing usePaneScrollSync; this
  // coordinator only needs to react to the authority's scroll position.
  // ---------------------------------------------------------------------------
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;

    const onScroll = () => {
      // Window starts come from the pool, never from the assignment arrays: a
      // `pinnedRowIndex` above the window sits in a slot and would read as
      // the smallest entry, pinning `prevStart === newStart` forever and freezing
      // the React content update.
      const prevStart = refPoolStartRef.current;
      const { assignments: newAssignments, poolStart: newStart } =
        syncAssignmentsForScrollTop(el.scrollTop);
      const poolAdvanced = newStart !== prevStart;
      slotAssignmentsRef.current = newAssignments;
      refPoolStartRef.current = newStart;
      applyTransforms();
      if (poolAdvanced) {
        updatePoolStart(newStart);
        applyFocus();
        applyRowSelection();
        needsRebindFocusRef.current = true;
        // Pool advance reassigns cell DOM to new (rowIndex, colId) — clear cell-pointer
        // hover so a stale attribute doesn't paint on the recycled slot's cells. The
        // next mouseenter re-establishes the correct cell.
        clearAllCellPointerHovered?.();
      }
      // Re-evaluate hover on scroll: the row under the cursor changes as content
      // scrolls beneath it. Without this, the hover highlight stays on whatever row
      // got it last and only updates on the next mousemove. Use center pane's rect
      // (stable across scroll) — all panes are vertically aligned, so the same
      // clientY maps to the same row index regardless of which pane the cursor is over.
      // `force = poolAdvanced`: when the pool reassigns slots, the slot that previously
      // held the hovered row is now showing a different row at a different position;
      // the attribute must be re-applied even if the row index under the cursor is
      // unchanged.
      const lastY = lastMouseYRef.current;
      if (lastY >= 0) {
        const rect = el.getBoundingClientRect();
        const relativeY = lastY - rect.top;
        const hh = headerHeight;
        if (relativeY < hh || relativeY > rect.height) {
          applyHover(-1, poolAdvanced);
        } else {
          const rowAreaY = relativeY - hh + el.scrollTop;
          const idx = Math.floor(rowAreaY / rowHeight);
          const newRow = idx >= 0 && idx < rowCount ? idx : -1;
          applyHover(newRow, poolAdvanced);
        }
      }
    };

    el.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      el.removeEventListener('scroll', onScroll);
    };
  }, [
    scrollContainerRef,
    applyTransforms,
    applyFocus,
    applyRowSelection,
    applyHover,
    syncAssignmentsForScrollTop,
    updatePoolStart,
    headerHeight,
    rowHeight,
    rowCount,
    clearAllCellPointerHovered,
  ]);

  // Last cursor Y (clientY) — kept in a ref so the scroll handler can recompute
  // which row is now under the cursor after slot positions shift. -1 = cursor
  // is outside the grid (mouseleave or never entered).
  const lastMouseYRef = useRef<number>(-1);

  // ---------------------------------------------------------------------------
  // Cross-pane hover: attach mousemove on each pane element so cursor over any
  // pane highlights the row in all three. Without this, only the pane the cursor
  // is directly over gets the hover styling — pinned cells for the same row stay
  // un-highlighted, breaking visual row continuity.
  //
  // Two coordinate systems:
  //   - Center pane is a real scroll container: cursor → row needs +scrollTop and
  //     -headerHeight (sticky header inside the scroll container).
  //   - Left/right pane bodies are NOT scrolled — `usePaneScrollSync` translates
  //     them via CSS transform: translate3d(0, -scrollTop, 0). So the body's
  //     getBoundingClientRect().top already includes the scroll offset, and the
  //     body's layout doesn't include the sticky header. The row index is simply
  //     relativeY / rowHeight. (Adding scrollTop again would double-count it,
  //     which is why early attempts hovered "no row" for cursors over pinned panes.)
  // ---------------------------------------------------------------------------
  useEffect(() => {
    type PaneTarget = { el: HTMLElement; isScrollContainer: boolean };
    const targets: PaneTarget[] = [];
    if (scrollContainerRef.current)
      targets.push({ el: scrollContainerRef.current, isScrollContainer: true });
    if (leftPaneBodyRef?.current)
      targets.push({ el: leftPaneBodyRef.current as HTMLElement, isScrollContainer: false });
    if (rightPaneBodyRef?.current)
      targets.push({ el: rightPaneBodyRef.current as HTMLElement, isScrollContainer: false });
    if (targets.length === 0) return;

    const scrollEl = scrollContainerRef.current;

    const handlerFor = (target: PaneTarget) => (e: MouseEvent) => {
      lastMouseYRef.current = e.clientY;
      const rect = target.el.getBoundingClientRect();
      const relativeY = e.clientY - rect.top;
      const rh = rowHeight;
      const rc = rowCount;
      let rowAreaY: number;
      if (target.isScrollContainer) {
        // Center pane: subtract sticky header, add scroll offset.
        const hh = headerHeight;
        if (relativeY < hh) {
          applyHover(-1);
          return;
        }
        const scrollTop = scrollEl ? scrollEl.scrollTop : 0;
        rowAreaY = relativeY - hh + scrollTop;
      } else {
        // Pinned pane body: transform already encodes scrollTop; relativeY IS the
        // in-content position. Body has no sticky header, so no header offset.
        if (relativeY < 0) {
          applyHover(-1);
          return;
        }
        rowAreaY = relativeY;
      }
      const idx = Math.floor(rowAreaY / rh);
      const newRow = idx >= 0 && idx < rc ? idx : -1;
      applyHover(newRow);
    };
    const handleMouseLeave = () => {
      lastMouseYRef.current = -1;
      applyHover(-1);
    };

    const cleanups: Array<() => void> = [];
    for (const target of targets) {
      const onMove = handlerFor(target);
      target.el.addEventListener('mousemove', onMove);
      target.el.addEventListener('mouseleave', handleMouseLeave);
      cleanups.push(() => {
        target.el.removeEventListener('mousemove', onMove);
        target.el.removeEventListener('mouseleave', handleMouseLeave);
      });
    }
    return () => cleanups.forEach((fn) => fn());
  }, [scrollContainerRef, leftPaneBodyRef, rightPaneBodyRef, applyHover, headerHeight, rowHeight, rowCount]);

  // ---------------------------------------------------------------------------
  // Aggregate API — expose applyFocus to Grid.tsx via the existing poolApiRef
  // contract so the focusVersion useEffect works unchanged for Path 1.
  // ---------------------------------------------------------------------------
  useEffect(() => {
    if (!poolApiRef) return;
    poolApiRef.current = { applyFocus };
    return () => {
      if (poolApiRef.current?.applyFocus === applyFocus) {
        poolApiRef.current = null;
      }
    };
  }, [poolApiRef, applyFocus]);

  return {
    slotCount,
    slotAssignments,
    leftPaneApiRef,
    centerPaneApiRef,
    rightPaneApiRef,
  };
}
