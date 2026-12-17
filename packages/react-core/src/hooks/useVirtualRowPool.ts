import { useState, useMemo, useCallback, useRef } from 'react';

export interface UseVirtualRowPoolOptions {
  rowCount: number;
  rowHeight: number;
  /** Full height of the scroll container element (includes header area). */
  viewportHeight: number;
  headerHeight: number;
  overscan: number;
  pinnedRowIndex: number | null;
}

/** A pool window: the slot->row mapping plus the window start it was computed from. */
export interface PoolWindow {
  /** assignments[s] = rowIndex (≥0) or -1 (slot unused/hidden). */
  assignments: ReadonlyArray<number>;
  /** First row of the window. NOT derivable from `assignments` — see `UseVirtualRowPoolResult.poolStart`. */
  poolStart: number;
}

export interface UseVirtualRowPoolResult {
  slotCount: number;
  /** slotAssignments[s] = rowIndex (≥0) or -1 (slot unused/hidden). React state — reflects last
   *  committed pool window. One longer than `slotCount` while a row is pinned, so
   *  renderers render `slotAssignments.length` slots. */
  slotAssignments: ReadonlyArray<number>;
  /**
   * Window start of `slotAssignments` — i.e. of the last COMMITTED (React-rendered)
   * pool window.
   *
   * The window start is carried explicitly, never re-derived from the assignments
   * array. Under modulo slot assignment a `pinnedRowIndex` that sits
   * ABOVE the window sits in a slot, so the smallest entry in the array is
   * the pinned row, not the window start. See `computeSlotAssignments`.
   */
  poolStart: number;
  /**
   * Synchronous: compute the correct pool window for the given scrollTop.
   * Updates poolStartRef immediately so the next call sees the latest position.
   * Does NOT trigger a React render — call updatePoolStart after applying transforms.
   *
   * Returns the window start alongside the assignments precisely because the
   * caller cannot recover it from the array (see `poolStart` above). Callers
   * that cache `assignments` in a ref must cache `poolStart` in lockstep.
   */
  syncAssignmentsForScrollTop: (scrollTop: number) => PoolWindow;
  /**
   * Schedule a React re-render to update slot content when poolStart has changed.
   * Batches multiple calls within the same animation frame into a single render,
   * capping the stale-content window at 1 frame (~16 ms) regardless of scroll speed.
   * Safe to call on every scroll event.
   */
  updatePoolStart: (poolStart: number) => void;
}

/** Pure: number of pool slots to allocate. Exported for unit tests.
 *
 * With `overscan` (the hook always passes it): the rows a viewport can show (`ceil` of the
 * height, plus one for a row cut at the top and bottom) and `overscan` rows above and below, so `virtualization.overscan` is the buffer it documents. Without it: the legacy three viewports. */
export function computePoolSize(
  rowCount: number,
  rowHeight: number,
  viewportRowAreaHeight: number,
  overscan?: number
): number {
  if (rowCount <= 0 || rowHeight <= 0) return 0;
  // When viewport is unmeasured (0) treat it as 1 row high to guarantee at least 3 slots.
  const effectiveViewport = Math.max(viewportRowAreaHeight, rowHeight);
  const visible = Math.ceil(effectiveViewport / rowHeight);
  if (overscan === undefined) return Math.min(rowCount, visible * 3);
  // +1 for a row cut at the top and bottom. An out-of-window edited row takes no window slot
  // (one is appended for it), so even `overscan: 0` keeps every visible row.
  return Math.min(rowCount, visible + 1 + 2 * clampOverscan(overscan));
}

/** Negative or non-numeric overscan reads as 0; fractions round down. */
function clampOverscan(overscan: number): number {
  return Number.isFinite(overscan) ? Math.max(0, Math.floor(overscan)) : 0;
}

/** Pure: maps slot indices to row indices. Exported for unit tests.
 *
 * MODULO assignment: row `r` always occupies slot `r % slotCount`.
 * The previous sequential mapping (`slot s = poolStart + s`) reassigned EVERY
 * slot on EVERY pool advance — a one-row scroll advance handed all ~60 slots a
 * new row, so the React content update rebuilt the entire pool (~3,100 fibers,
 * 118–148 ms commits — the measured jank). With modulo assignment an
 * advance by `d` rows changes exactly `d` slots; the other `slotCount - d`
 * keep the same row and the renderer's per-slot element cache turns them into
 * React bailouts. Slot order in the DOM is no longer visual order — that is
 * fine: slots are absolutely positioned by `translateY(rowIndex * rowHeight)`
 * and screen-reader order is carried by `aria-rowindex`, which was already the
 * contract (pinned panes' rows are owned by the first pane's row through
 * `aria-owns`).
 */
export function computeSlotAssignments(
  poolStart: number,
  slotCount: number,
  rowCount: number,
  pinnedRowIndex: number | null
): number[] {
  // While a row is pinned (being edited) the array is one slot LONGER. The pinned
  // row keeps its own modulo slot (`pinnedRowIndex % slotCount`) and the natural row that slot
  // would hold goes to the extra slot at index `slotCount`, so no row ever changes slot on a
  // pool advance: the editing row keeps its DOM, and so does every visible row. (Stealing a
  // window row's slot instead moved a row to a different slot on every advance: first the
  // editing row, a frame of stale content under the focus paint; with a home slot plus a
  // moving victim slot, the displaced row, which can be on screen.) The length changes only
  // when an edit starts or ends, never mid-scroll, so the renderers' structural-change path
  // is not hit during a scroll. Same pattern as the column window's appended island slot.
  const pin = pinnedRowIndex ?? -1;
  const pinned = pin >= 0 && pin < rowCount && slotCount > 0;
  const assignments = new Array<number>(pinned ? slotCount + 1 : slotCount).fill(-1);
  const poolEnd = Math.min(rowCount, poolStart + slotCount);
  for (let row = poolStart; row < poolEnd; row++) {
    assignments[row % slotCount] = row;
  }
  if (pinned && !(pin >= poolStart && pin < poolEnd)) {
    const home = pin % slotCount;
    assignments[slotCount] = assignments[home];
    assignments[home] = pin;
  }
  return assignments;
}

export function useVirtualRowPool(options: UseVirtualRowPoolOptions): UseVirtualRowPoolResult {
  const { rowCount, rowHeight, viewportHeight, headerHeight, overscan, pinnedRowIndex } = options;

  const viewportRowAreaHeight = Math.max(0, viewportHeight - headerHeight);
  const slotCount = computePoolSize(rowCount, rowHeight, viewportRowAreaHeight, overscan);

  const [poolStart, setPoolStart] = useState(0);

  // All mutable values in refs — written synchronously during render.
  // syncAssignmentsForScrollTop reads from these so it always uses current values.
  const poolStartRef = useRef(0);
  const slotCountRef = useRef(slotCount);
  const rowCountRef = useRef(rowCount);
  const rowHeightRef = useRef(rowHeight);
  const headerHeightRef = useRef(headerHeight);
  const viewportRowAreaHeightRef = useRef(viewportRowAreaHeight);
  const overscanRef = useRef(overscan);
  const pinnedRowIndexRef = useRef(pinnedRowIndex);

  poolStartRef.current = poolStart;
  slotCountRef.current = slotCount;
  rowCountRef.current = rowCount;
  rowHeightRef.current = rowHeight;
  headerHeightRef.current = headerHeight;
  viewportRowAreaHeightRef.current = viewportRowAreaHeight;
  overscanRef.current = overscan;
  pinnedRowIndexRef.current = pinnedRowIndex;

  const slotAssignments = useMemo(
    () => computeSlotAssignments(poolStart, slotCount, rowCount, pinnedRowIndex),
    [poolStart, slotCount, rowCount, pinnedRowIndex]
  );

  // Synchronous assignment computation for the scroll event handler.
  // Computes the correct pool window for scrollTop, updates poolStartRef immediately,
  // and returns the new slot assignments — all without triggering a React render.
  // The caller is responsible for applying transforms and then calling updatePoolStart
  // to schedule the React content update.
  const syncAssignmentsForScrollTop = useCallback((scrollTop: number): PoolWindow => {
    const sc = slotCountRef.current;
    const rh = rowHeightRef.current;
    // Degenerate pool (no slots / unmeasured row height): report window start 0, so a
    // consumer whose committed window is past the (now shorter) row list is driven back
    // to 0 by `updatePoolStart` instead of being stranded on an all-'-1' window. This is
    // what the previous array-derived code did via `poolStartOf([]) === -1 -> 0`.
    if (sc <= 0 || rh <= 0) return { assignments: [], poolStart: 0 };

    const hh = headerHeightRef.current;
    const rc = rowCountRef.current;
    const pin = pinnedRowIndexRef.current;
    const current = poolStartRef.current;

    const rowAreaOffset = Math.max(0, scrollTop - hh);
    const firstVisible = Math.floor(rowAreaOffset / rh);

    // Advance CONTINUOUSLY, by exactly the rows scrolled, instead of
    // waiting for the viewport to reach the window edge and then jumping by a
    // third of the pool. Under modulo assignment a k-row advance rebuilds k rows,
    // so the same total work is spread across frames (~3 rows per wheel tick)
    // rather than concentrated into one commit of ~sc/3 rows every few frames —
    // measured at 30 columns as 25 commits of ~450 cells each, one 40–150 ms
    // frame per commit. The window starts `overscan` rows above the first
    // visible row, so `overscan` is the buffer above and below (the pool is sized
    // to match in `computePoolSize`).
    const newStart = Math.min(
      Math.max(0, firstVisible - clampOverscan(overscanRef.current)),
      Math.max(0, rc - sc)
    );

    if (newStart === current) {
      // Pool window is still valid — recompute to get correct pinnedRowIndex handling
      return { assignments: computeSlotAssignments(current, sc, rc, pin), poolStart: current };
    }

    // Pool window needs to advance — update ref immediately so next scroll event
    // sees the new position without waiting for a React render.
    poolStartRef.current = newStart;
    return { assignments: computeSlotAssignments(newStart, sc, rc, pin), poolStart: newStart };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Trigger a React content update for the new pool window. Synchronous setState —
  // React 18's per-event auto-batching handles batching within a single scroll event.
  // Cross-event batching is not needed: at typical scroll rates one event maps to one
  // frame, and the pool's no-blank-rows-on-fast-scroll guarantee comes from imperative
  // applyTransforms (run synchronously by the scroll handler), not from React commit
  // timing. Sync also keeps tests sync — fireEvent.scroll → DOM updated immediately.
  const updatePoolStart = useCallback((newStart: number) => {
    setPoolStart((prev) => (prev === newStart ? prev : newStart));
  }, []);

  return { slotCount, slotAssignments, poolStart, syncAssignmentsForScrollTop, updatePoolStart };
}
