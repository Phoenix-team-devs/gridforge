/**
 * Column-window state machine for column virtualization (all four Render Paths;
 * activation by threshold).
 *
 * Mirrors the row-pool slot-stealing pattern in `useVirtualRowPool.ts`:
 *   - `computeColumnAssignments` is the pure, unit-testable helper that derives
 *     the visible window and (when an edit is active outside the natural
 *     window) the pinned-column "island" reservation. The natural window's
 *     count of rendered cells is INVARIANT regardless of pinned-column position
 *     — the pinned column renders at its TRUE coordinate via a standalone
 *     island, NOT by stretching the window to span hundreds of columns.
 *   - `useColumnWindow` wraps the helper in a React hook with `useState` for
 *     the current window, a setter for `pinnedColumnId`, and an imperative
 *     `ensureColumnWindowCoversCell(rowIndex, columnId)` that mutates the
 *     scroll container's `scrollLeft` synchronously and schedules a render so
 *     the next commit renders the target column.
 *   - `useColumnWindow` also publishes a
 *     `slotAssignments: ReadonlyArray<number>` mapping `slotIndex → columnIndex`,
 *     a stable `slotCount`, and an imperative `applyColumnTransforms` writer.
 *     Together these implement the column-axis analog of
 *     `useSharedPoolCoordinator`: cell slot DOM never unmounts during
 *     horizontal scroll; only inline `transform: translateX(...)` and width
 *     change. React's reconciliation does not gate scroll fluidity.
 */
import { useState, useMemo, useCallback, useRef, useEffect, useLayoutEffect } from 'react';

/**
 * Result of `computeColumnAssignments`. Lockstep contract: when the natural
 * window covers the pinned column (or no pinned column is set), the layout is
 * the simpler `[leftSpacerPx, ...windowCells, rightSpacerPx]` shape; otherwise
 * the pinned column is rendered as a standalone island flanking the natural
 * window with three spacer fields (left case: before pin, mid, right; right
 * case: left, mid, after pin).
 */
export interface ColumnAssignments {
  /** Start index (inclusive) of the natural scroll-driven window. */
  columnWindowStart: number;
  /** End index (exclusive) of the natural scroll-driven window. */
  columnWindowEnd: number;
  /** Total content width across all columns (mirrors `unifiedLayout.totalWidth`). */
  totalWidth: number;
  /**
   * Index of the pinned column when it is OUTSIDE the natural window
   * (left case `< columnWindowStart` or right case `>= columnWindowEnd`).
   * `null` when no pinned column is set OR the pinned column is naturally
   * inside the window (in which case it renders via the standard window
   * iteration; no island).
   */
  pinnedColumnIndex: number | null;
  /**
   * Spacer widths for the simple "no out-of-window pin" layout. Both are zero
   * when `pinnedColumnIndex !== null` (island case uses the three
   * `*BeforePin*` / `mid*` / `*AfterPin*` fields instead — see below).
   */
  leftSpacerPx: number;
  rightSpacerPx: number;
  /**
   * Width of the pinned-island cell. Non-zero only when `pinnedColumnIndex` is
   * non-null. Equals `widths[pinnedColumnIndex]`.
   */
  pinIslandWidthPx: number;
  /**
   * Left-case spacer fields (`pinnedColumnIndex < columnWindowStart`):
   *   - `leftSpacerBeforePinPx`: 0 to the start of the pinned column.
   *   - `midSpacerPx`: from end of pinned column to start of natural window.
   *   - `rightSpacerPx` (above): from end of natural window to total width.
   * Zero when right case applies or no island.
   */
  leftSpacerBeforePinPx: number;
  midSpacerPx: number;
  /**
   * Right-case spacer field (`pinnedColumnIndex >= columnWindowEnd`):
   *   - `leftSpacerPx` (above): 0 to start of natural window.
   *   - `midSpacerPx` (above): from end of natural window to start of pinned column.
   *   - `rightSpacerAfterPinPx`: from end of pinned column to total width.
   * Zero when left case applies or no island.
   */
  rightSpacerAfterPinPx: number;
}

/**
 * Pure helper — computes the column window, spacers, and island reservation.
 *
 * Invariant: the assembled row layout always sums to `totalWidth`. Concretely:
 *   - No island, threshold not met:
 *     `leftSpacerPx === 0`, `rightSpacerPx === 0`, window covers all columns.
 *   - No island, threshold met:
 *     `leftSpacerPx + sum(widths[i] for i in [start,end)) + rightSpacerPx === totalWidth`.
 *   - Left-island case:
 *     `leftSpacerBeforePinPx + pinIslandWidthPx + midSpacerPx + sum(visibleWindow) + rightSpacerPx === totalWidth`.
 *   - Right-island case:
 *     `leftSpacerPx + sum(visibleWindow) + midSpacerPx + pinIslandWidthPx + rightSpacerAfterPinPx === totalWidth`.
 *
 * @param cumulativeColumnLefts Cumulative left offsets; `cumulativeColumnLefts[i]`
 *   is the x-coordinate of column `i`'s leading edge. Length is
 *   `columnCount + 1` (last entry equals `totalWidth`).
 * @param columnCount Number of columns. Equals `cumulativeColumnLefts.length - 1`.
 * @param scrollLeft Current horizontal scroll offset of the scroll container.
 * @param viewportWidth Visible width of the scroll container (clientWidth).
 * @param overscan Number of overscan columns each side of the visible window.
 * @param pinnedColumnIndex Index of the active-edit pinned column, or `null`.
 * @param enabled When `false`, returns the degenerate full window
 *   (`[0, columnCount)`, both spacers zero) regardless of other inputs.
 * @param thresholdMet When `false`, returns the degenerate full window
 *   regardless of `scrollLeft`/`viewportWidth`. Caller pre-computes
 *   `columnCount >= activationColumnCount`.
 */
export function computeColumnAssignments(
  cumulativeColumnLefts: ReadonlyArray<number>,
  columnCount: number,
  scrollLeft: number,
  viewportWidth: number,
  overscan: number,
  pinnedColumnIndex: number | null,
  enabled: boolean,
  thresholdMet: boolean,
  /**
   * Scroll direction for overscan biasing.
   * `0` (default): symmetric overscan — behavior identical to before this
   * parameter existed. `1` (scrolling right) / `-1` (left): the SAME total
   * overscan budget (2 x overscan columns) is reallocated toward the scroll
   * direction (2 behind, the rest ahead), so each commit buys roughly twice
   * the runway in the direction of travel without mounting a single extra
   * cell. Total window size is unchanged, so the slot pool's stable-capacity
   * invariant (modulo recycling) is unaffected.
   */
  direction: -1 | 0 | 1 = 0
): ColumnAssignments {
  const totalWidth =
    columnCount > 0 ? (cumulativeColumnLefts[columnCount] ?? 0) : 0;

  // Provisional viewport for the FIRST render, before the scroll container has been
  // measured. `viewportWidthSnapshot` starts at 0 and only becomes real once the ref is
  // attached and an effect reads `clientWidth`, so without this every mount rendered the
  // DEGENERATE FULL WINDOW once — every column, for every pooled row. That is the
  // "1,000 columns + 100 rows explodes" report: measured mount cost in jsdom was 14.6 s
  // at 51 rows and 56.2 s at 100 rows, while the steady-state horizontal shifts were a
  // healthy ~175 ms. The blow-up was entirely the first paint.
  //
  // A provisional width keeps that first render bounded; the real width lands on the very
  // next render and corrects the window. Mirrors `config.virtualization.initialRect`,
  // which exists for exactly this reason on the row axis.
  const PROVISIONAL_VIEWPORT_PX = 1200;
  const effectiveViewportWidth =
    viewportWidth > 0 ? viewportWidth : enabled && thresholdMet ? PROVISIONAL_VIEWPORT_PX : 0;

  // Degenerate full-window output: disabled, threshold not met, or empty.
  if (!enabled || !thresholdMet || columnCount <= 0 || effectiveViewportWidth <= 0) {
    return {
      columnWindowStart: 0,
      columnWindowEnd: columnCount,
      totalWidth,
      pinnedColumnIndex: null,
      leftSpacerPx: 0,
      rightSpacerPx: 0,
      pinIslandWidthPx: 0,
      leftSpacerBeforePinPx: 0,
      midSpacerPx: 0,
      rightSpacerAfterPinPx: 0,
    };
  }

  const safeOverscan =
    Number.isFinite(overscan) && Number.isInteger(overscan) && overscan > 0
      ? overscan
      : 0;
  const clampedScroll = Math.max(0, scrollLeft);
  const viewportEnd = clampedScroll + effectiveViewportWidth;

  // First visible column: largest i with cumulativeColumnLefts[i] <= clampedScroll.
  // Linear scan suffices for typical column counts (≤ a few hundred); switch to
  // binary search only if profiling shows it's a hot path.
  let firstVisible = 0;
  for (let i = 0; i < columnCount; i++) {
    if (cumulativeColumnLefts[i + 1] > clampedScroll) {
      firstVisible = i;
      break;
    }
    firstVisible = i + 1;
  }
  if (firstVisible >= columnCount) firstVisible = columnCount - 1;

  // Last visible column (exclusive end): smallest i with cumulativeColumnLefts[i] >= viewportEnd.
  let lastVisibleEnd = columnCount;
  for (let i = firstVisible; i <= columnCount; i++) {
    if (cumulativeColumnLefts[i] >= viewportEnd) {
      lastVisibleEnd = i;
      break;
    }
  }

  // Direction-biased overscan split: same 2 x overscan total, reallocated
  // toward the scroll direction. Symmetric when direction === 0.
  const trailing = Math.min(2, safeOverscan);
  const overscanBefore =
    direction > 0 ? trailing : direction < 0 ? 2 * safeOverscan - trailing : safeOverscan;
  const overscanAfter =
    direction > 0 ? 2 * safeOverscan - trailing : direction < 0 ? trailing : safeOverscan;
  const columnWindowStart = Math.max(0, firstVisible - overscanBefore);
  const columnWindowEnd = Math.min(columnCount, lastVisibleEnd + overscanAfter);

  // Pinned column inside natural window: no island; standard layout iterates
  // through it via the window.
  const pinIsOutside =
    pinnedColumnIndex !== null &&
    pinnedColumnIndex >= 0 &&
    pinnedColumnIndex < columnCount &&
    (pinnedColumnIndex < columnWindowStart || pinnedColumnIndex >= columnWindowEnd);

  if (!pinIsOutside) {
    const leftSpacerPx = cumulativeColumnLefts[columnWindowStart] ?? 0;
    const rightSpacerPx = totalWidth - (cumulativeColumnLefts[columnWindowEnd] ?? totalWidth);
    return {
      columnWindowStart,
      columnWindowEnd,
      totalWidth,
      pinnedColumnIndex: null,
      leftSpacerPx,
      rightSpacerPx: Math.max(0, rightSpacerPx),
      pinIslandWidthPx: 0,
      leftSpacerBeforePinPx: 0,
      midSpacerPx: 0,
      rightSpacerAfterPinPx: 0,
    };
  }

  // Island case — natural window UNCHANGED. The pinned column is reserved at
  // its true coordinate via three spacer fields (left or right symmetric).
  const pinIdx = pinnedColumnIndex as number;
  const pinIslandWidthPx =
    (cumulativeColumnLefts[pinIdx + 1] ?? 0) - (cumulativeColumnLefts[pinIdx] ?? 0);

  if (pinIdx < columnWindowStart) {
    // Left case: pinned column precedes the natural window.
    const leftSpacerBeforePinPx = cumulativeColumnLefts[pinIdx] ?? 0;
    const midSpacerPx =
      (cumulativeColumnLefts[columnWindowStart] ?? 0) -
      (cumulativeColumnLefts[pinIdx + 1] ?? 0);
    const rightSpacerPx = totalWidth - (cumulativeColumnLefts[columnWindowEnd] ?? totalWidth);
    return {
      columnWindowStart,
      columnWindowEnd,
      totalWidth,
      pinnedColumnIndex: pinIdx,
      leftSpacerPx: 0,
      rightSpacerPx: Math.max(0, rightSpacerPx),
      pinIslandWidthPx,
      leftSpacerBeforePinPx: Math.max(0, leftSpacerBeforePinPx),
      midSpacerPx: Math.max(0, midSpacerPx),
      rightSpacerAfterPinPx: 0,
    };
  }

  // Right case: pinned column follows the natural window.
  const leftSpacerPx = cumulativeColumnLefts[columnWindowStart] ?? 0;
  const midSpacerPx =
    (cumulativeColumnLefts[pinIdx] ?? 0) -
    (cumulativeColumnLefts[columnWindowEnd] ?? 0);
  const rightSpacerAfterPinPx =
    totalWidth - (cumulativeColumnLefts[pinIdx + 1] ?? totalWidth);
  return {
    columnWindowStart,
    columnWindowEnd,
    totalWidth,
    pinnedColumnIndex: pinIdx,
    leftSpacerPx: Math.max(0, leftSpacerPx),
    rightSpacerPx: 0,
    pinIslandWidthPx,
    leftSpacerBeforePinPx: 0,
    midSpacerPx: Math.max(0, midSpacerPx),
    rightSpacerAfterPinPx: Math.max(0, rightSpacerAfterPinPx),
  };
}

/**
 * Pure helper — derives the column-axis slot pool size and the per-slot
 * `slotIndex → columnIndex` assignment for the shared-pool body/header
 * rendering.
 *
 * Semantics mirror `computeSlotAssignments` in `useVirtualRowPool.ts`:
 *   - The natural window's columns occupy slots `0..(naturalCount - 1)` in
 *     order.
 *   - When `pinnedColumnIndex` is outside the natural window (left or right
 *     island case from `computeColumnAssignments`), one ADDITIONAL slot at
 *     index `naturalCount` carries the pinned column. The slot count grows by
 *     one in that case (the row pool also appends one slot while a row is
 *     pinned; on the column axis the natural window ALREADY caps
 *     DOM at `naturalCount` cells, so there is no overscan buffer to borrow
 *     from either).
 *   - Unused slots are filled with `-1` (only relevant when the caller
 *     allocates a stable pool size larger than the current natural window;
 *     `useColumnWindow` allocates exactly `naturalCount + island` so `-1`
 *     does not occur in the in-pool case, but the helper supports it for
 *     symmetry with the row pool and for future window-shrinking flows).
 *
 * @param columnWindowStart Natural window start, from `computeColumnAssignments`.
 * @param columnWindowEnd Natural window end (exclusive).
 * @param pinnedColumnIndex Pin index when the pin is OUTSIDE the natural
 *   window (left or right case); `null` when the pin is in-window or absent.
 * @param slotCount Pool size to fill. Either exactly `columnWindowEnd - columnWindowStart`
 *   (full-span / degenerate case — no island slot exists) or the stable natural capacity
 *   **plus one reserved island slot at the last index** (narrowed case). The hook derives
 *   this in `slotCount` below; see the capacity high-water-mark rationale there.
 *
 * Assignment is MODULO the natural capacity, keyed on the COLUMN INDEX — mirroring
 * `useVirtualRowPool`'s row assignment. Sequential filling gave every slot a different
 * column on every one-column shift, so the entire pool re-rendered per shift (measured:
 * 324 of 324 mounted cells, ~74ms per shift vs ~37ms for a vertical step). With modulo,
 * a shift of k columns reassigns exactly k slots; the rest keep their column and React
 * can skip them. Correct only because the pool capacity is STABLE while scrolling — a
 * capacity that tracked the window's own size remapped every slot whenever the window's
 * cell count wobbled ±1 mid-scroll, which visibly interleaved stale columns.
 */
export function computeColumnSlotAssignments(
  columnWindowStart: number,
  columnWindowEnd: number,
  pinnedColumnIndex: number | null,
  slotCount: number
): number[] {
  const assignments = new Array<number>(slotCount).fill(-1);
  const naturalCount = Math.max(0, columnWindowEnd - columnWindowStart);
  // Full-span pool has no reserved island slot; narrowed pool reserves the last index.
  const naturalSlots = slotCount === naturalCount ? slotCount : Math.max(0, slotCount - 1);
  if (naturalSlots > 0) {
    for (let i = 0; i < naturalCount && i < naturalSlots; i++) {
      const colIdx = columnWindowStart + i;
      assignments[colIdx % naturalSlots] = colIdx;
    }
  }
  if (pinnedColumnIndex !== null && pinnedColumnIndex >= 0 && naturalSlots < slotCount) {
    // Reserved island slot — always the last index, so it can never collide with a
    // modulo slot and never moves while the pin is active.
    assignments[naturalSlots] = pinnedColumnIndex;
  }
  return assignments;
}

export interface UseColumnWindowOptions {
  /** Total column count (after pin partitioning, in unified center order). */
  columnCount: number;
  /**
   * Cumulative left offsets, length `columnCount + 1`. Computed by the caller
   * from `unifiedLayout.widths` + `unifiedLayout.unifiedColumnIds`. The last
   * entry equals `unifiedLayout.totalWidth`.
   */
  cumulativeColumnLefts: ReadonlyArray<number>;
  /** Synchronous accessor for the scroll container's current `scrollLeft`. */
  getScrollLeft: () => number;
  /**
   * Synchronous writer — mutates the scroll container's `scrollLeft` so the
   * target column becomes visible. Called only from
   * `ensureColumnWindowCoversCell` inside an event-handler call stack.
   * No-op if the caller cannot resolve the scroll container.
   */
  setScrollLeft: (px: number) => void;
  /** Synchronous accessor for the scroll container's `clientWidth`. */
  getViewportWidth: () => number;
  /**
   * Subscribe to scroll events on the scroll container. The hook uses this
   * to recompute the column window when `scrollLeft` changes without an
   * unrelated React render (e.g., row virtualization off, or TanStack Virtual
   * filtering horizontal-only scrolls). Returns an unsubscribe function.
   * If omitted, the hook still works but only updates the window when the
   * Grid happens to re-render for another reason.
   */
  subscribeScroll?: (callback: () => void) => () => void;
  /** Overscan columns each side of the visible window. */
  overscan: number;
  /** Master switch (`config.columnVirtualization.enabled`). */
  enabled: boolean;
  /** `columnCount >= activationColumnCount` (caller pre-computes). */
  thresholdMet: boolean;
  /**
   * Maps a `columnId` to its index in the unified-center column array. Used by
   * `ensureColumnWindowCoversCell` to translate a column id (engine state) to
   * the index space `computeColumnAssignments` operates on.
   */
  columnIdToIndex: (columnId: string) => number | null;
  /**
   * Late-bound override for `cumulativeColumnLefts`, read at call time by the
   * imperative writers rather than at render time.
   *
   * `cumulativeColumnLefts` is derived from each column's raw `size`, i.e. the
   * PRE-fill width. Under a fill layout mode the rendered geometry comes from the
   * post-fill width map instead, which only exists later in the owning component's
   * render pass — so it cannot be passed as `cumulativeColumnLefts` without a
   * circular dependency. Without this seam `applyColumnTransforms` overwrites each
   * slot's React-rendered width with the pre-fill value, which is what broke
   * fill-all-columns and fill-specific-column.
   *
   * Window SELECTION still uses `cumulativeColumnLefts`; a few pixels of drift there
   * only shifts which columns are considered visible, never their painted geometry.
   */
  cumulativeColumnLeftsOverrideRef?: { current: ReadonlyArray<number> | null };
}

export interface UseColumnWindowResult {
  /** Start index (inclusive) of the natural scroll-driven window. */
  columnWindowStart: number;
  /** End index (exclusive) of the natural scroll-driven window. */
  columnWindowEnd: number;
  /** Left spacer width in pixels (simple layout; zero in left-island case). */
  leftSpacerPx: number;
  /** Right spacer width in pixels (simple layout; zero in right-island case). */
  rightSpacerPx: number;
  /**
   * Pinned column index when out-of-window; `null` otherwise (in-window or
   * no edit). The renderer keys the island reservation off this value.
   */
  pinnedColumnIndex: number | null;
  /** Width of the pinned-island cell. Zero when no island. */
  pinIslandWidthPx: number;
  /** Mid spacer (between island and natural window). Zero when no island. */
  midSpacerPx: number;
  /** Left-case island: spacer from 0 to start of pinned column. Zero otherwise. */
  leftSpacerBeforePinPx: number;
  /** Right-case island: spacer from end of pinned column to total width. Zero otherwise. */
  rightSpacerAfterPinPx: number;
  /**
   * Imperative — bring `columnId` into the visible window. Mutates
   * `scrollLeft` synchronously inside an event-handler call stack and
   * schedules a render so the next commit renders the target column. Caller
   * must wait one frame (`requestAnimationFrame`) for the DOM commit before
   * a DOM read. No-op when virtualization is disabled or the target is
   * already in-window.
   */
  ensureColumnWindowCoversCell: (rowIndex: number, columnId: string) => void;
  /**
   * Setter for the pinned column id. Called by the edit-lifecycle wire on
   * `startEdit` (with the editing cell's `columnId`) and `commitEdit` /
   * `cancelEdit` (with `null`).
   */
  setPinnedColumnId: (columnId: string | null) => void;
  // ─── Shared-pool surface ───────────────────────────
  /**
   * Number of cell slot `<div>`s the row/header renderer allocates. Equal to
   * `(columnWindowEnd - columnWindowStart) + (pinnedColumnIndex != null ? 1 : 0)`.
   * Stable across scrolls within the same window; changes only on window resize
   * or pin transitions, which already trigger a React re-render.
   */
  slotCount: number;
  /**
   * Per-slot column-index map. `slotAssignments[slotIdx]` is the column index
   * currently rendered at slot `slotIdx`, or `-1` if the slot is unused.
   * Stable React state — reflects the last committed window. The imperative
   * `applyColumnTransforms` reads from the live ref mirror maintained inside
   * the hook, so scroll-time mutations see the latest value even before React
   * commits.
   */
  slotAssignments: ReadonlyArray<number>;
  /**
   * Imperatively apply `transform: translateX(...)` and `width` to every
   * registered row's slot `<div>`s, using the live slot-assignment ref. Bypasses
   * React reconciliation — the trade-off the row-axis
   * `useSharedPoolCoordinator` documented. Call sites:
   *   - the scroll-event handler installed inside `useColumnWindow` itself
   *     (synchronous, same paint frame as the user's scroll input);
   *   - a `useLayoutEffect` after every React commit (so newly-mounted slot
   *     `<div>`s pick up the latest transform without waiting for the next
   *     scroll).
   *
   * This function does NOT mutate React state (the
   * setState bump is a separate call inside the scroll handler). It only
   * mutates DOM inline style. Cell content updates (`data-column-id`, the
   * inner cell DOM with its `aria-colindex`) happen via React's normal commit on
   * the state bump.
   *
   * @param scrollLeft Current `scrollLeft` of the scroll container. Reserved
   *   for callers that want to forward an event-handler-captured value; not
   *   used internally because column positions are absolute in content
   *   coordinates, not viewport coordinates.
   */
  applyColumnTransforms: (scrollLeft: number) => void;
  /**
   * Register a row's DOM element (`<div role="row">` for body rows;
   * `<div role="row">` inside the header for header rows) with the hook's
   * slot-pool coordinator. The coordinator iterates registered elements when
   * applying transforms.
   *
   * The integer key is the row's pool/render slot identity:
   *   - For body rows: the row's pool slot index (NOT the data rowIndex —
   *     the slot index is stable across pool advances; the data rowIndex
   *     shifts under the slot).
   *   - For the header row: a negative sentinel (`-1`). Callers may use any
   *     negative value to distinguish multiple header rows if needed.
   *
   * Returns an unregister function. Call from a `useLayoutEffect`'s setup
   * with the row element; the cleanup function unregisters. Idempotent
   * re-registration with the same key replaces the prior element.
   */
  registerRowElement: (key: number, el: HTMLElement | null) => () => void;
}

export function useColumnWindow(options: UseColumnWindowOptions): UseColumnWindowResult {
  const {
    columnCount,
    cumulativeColumnLefts,
    getScrollLeft,
    setScrollLeft,
    getViewportWidth,
    overscan,
    enabled,
    thresholdMet,
    columnIdToIndex,
    cumulativeColumnLeftsOverrideRef,
  } = options;

  // Render-bumping state — increments on scroll/resize so the natural window
  // recomputes on the next render. Initial value 0 covers the first paint
  // (which uses `scrollLeft === 0`).
  // An OBJECT, not a number, deliberately: React skips the re-render when a state
  // value is Object.is-equal, and the scroll position can legitimately repeat (path
  // switch remounts the pane at 0, a wheel burst lands on the exact previous value).
  // That combination poisoned the hysteresis below once: the bump fired, updated
  // `lastBumpedWindowRef`, but the identical number produced no re-render — leaving
  // the committed window frozen while the tracker believed it was current. A fresh
  // object identity per bump makes every accepted bump commit.
  const [scrollLeftSnapshot, setScrollLeftSnapshot] = useState({ sl: 0 });
  const [viewportWidthSnapshot, setViewportWidthSnapshot] = useState(0);
  const [pinnedColumnId, setPinnedColumnIdState] = useState<string | null>(null);
  /** Window of the last React snapshot bump — the hysteresis in the scroll
   *  subscription below compares against this. */
  const lastBumpedWindowRef = useRef<{ start: number; end: number; pin: number | null } | null>(null);
  // Scroll-direction tracking for overscan biasing.
  const scrollDirectionRef = useRef<-1 | 0 | 1>(0);
  const lastScrollLeftRef = useRef(0);
  // Teleport mode. Overscan is a RUNWAY for
  // incremental movement: it keeps the viewport inside committed content
  // between commits. When the fresh window does not overlap the committed one
  // at all — a scrollbar-thumb drag across a 1,000,000 px surface moves
  // thousands of px per event — that runway buys nothing, because the next
  // event jumps clear of it again. Rendering it anyway is what made those
  // commits expensive: ~1,480 cells for a viewport that shows ~230.
  // In teleport mode the window is recomputed with ZERO overscan (the pool's
  // slot COUNT is unchanged — surplus slots take -1 and hide, so the stable-
  // capacity invariant that modulo recycling depends on still holds), and a
  // settle commit restores the full runway as soon as the gesture stops.
  const teleportRef = useRef(false);
  // Content-x of the committed window's first column. Body rows are
  // positioned at this offset and are only as wide as the window, so the
  // layout tree no longer holds one million-pixel-wide box per pooled row;
  // slot offsets inside a row are relative to it. The header row keeps
  // absolute content coordinates, and alignment is preserved because a
  // slot's absolute position is still `origin + (colLeft - origin)`.
  const windowOriginRef = useRef(0);
  // Synchronous cover offset. The ROW axis moves
  // its slots inside the scroll handler itself, so the viewport is filled on
  // the very next paint — with briefly stale rows, never with nothing. That is
  // the entire reason vertical thumb drags look perfect. Measured on the column
  // axis before this: right after a scroll event and before React commits, the
  // slots covered the viewport 0 times out of 10 (gaps up to 59,704 px), while
  // the row axis covered it 10 times out of 10.
  //
  // While the committed band does not cover the viewport, every slot — body and
  // header alike — is shifted by the same delta so the band lands under the
  // viewport. Content is stale but COHERENT (headers move with their cells),
  // exactly like a stale row on the vertical axis, and the commit replaces it a
  // frame or two later. Reset to 0 by the post-commit layout effect.
  const coverDeltaRef = useRef(0);
  // Right edge (content px) of the window that is actually RENDERED. Distinct
  // from `lastBumpedWindowRef`, which is set the instant a commit is
  // DISPATCHED — the DOM still shows the previous window until React lands it,
  // and the cover pass has to reason about what is on screen.
  const renderedBandRightPxRef = useRef(0);

  // Refs mirror the latest inputs so the imperative
  // `ensureColumnWindowCoversCell` callback never reads stale values from a
  // closure (mirrors the `useVirtualRowPool` ref pattern at lines 81-97).
  const cumulativeColumnLeftsRef = useRef(cumulativeColumnLefts);
  cumulativeColumnLeftsRef.current = cumulativeColumnLefts;
  // The override is filled in by the owner AFTER this hook renders (it depends on
  // layout widths computed later in the same pass), so every imperative reader
  // dereferences it at call time — reading it during render would always be one
  // commit stale. Falls back to the render-time array when absent.
  const overrideRef = useRef(cumulativeColumnLeftsOverrideRef);
  overrideRef.current = cumulativeColumnLeftsOverrideRef;
  const readCumulativeLefts = useCallback(
    (): ReadonlyArray<number> =>
      overrideRef.current?.current ?? cumulativeColumnLeftsRef.current,
    []
  );
  const columnCountRef = useRef(columnCount);
  columnCountRef.current = columnCount;
  const getScrollLeftRef = useRef(getScrollLeft);
  getScrollLeftRef.current = getScrollLeft;
  const setScrollLeftRef = useRef(setScrollLeft);
  setScrollLeftRef.current = setScrollLeft;
  const getViewportWidthRef = useRef(getViewportWidth);
  getViewportWidthRef.current = getViewportWidth;
  const columnIdToIndexRef = useRef(columnIdToIndex);
  columnIdToIndexRef.current = columnIdToIndex;
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const thresholdMetRef = useRef(thresholdMet);
  thresholdMetRef.current = thresholdMet;
  const overscanRef = useRef(overscan);
  overscanRef.current = overscan;
  // pinnedColumnIndexRef is updated below after `pinnedColumnIndex` is computed.
  const pinnedColumnIndexRef = useRef<number | null>(null);

  // Sync initial viewport width on mount and whenever the accessor reports a
  // non-zero value (the scroll container is null on the first render before
  // ref attachment). Cheap to call; only mutates state if the value changed.
  useEffect(() => {
    const w = getViewportWidth();
    if (w > 0 && w !== viewportWidthSnapshot) {
      setViewportWidthSnapshot(w);
    }
    const sl = getScrollLeft();
    if (sl !== scrollLeftSnapshot.sl) {
      setScrollLeftSnapshot({ sl });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  });

  // Subscribe to the scroll container's `scroll` event so horizontal scroll
  // triggers a window recomputation even when no other state change causes a
  // Grid re-render. Without this, row-virt-off + col-virt-on freezes the
  // visible window at its initial state (the host hook never re-renders).
  useEffect(() => {
    if (!options.subscribeScroll) return;
    let settleTimer: number | null = null;
    const onScroll = () => {
      const sl = getScrollLeftRef.current();
      const w = getViewportWidthRef.current();
      // Track scroll direction for overscan biasing. Updated before the window
      // computation so handler and the subsequent committed render agree.
      const lastSl = lastScrollLeftRef.current;
      if (sl > lastSl) scrollDirectionRef.current = 1;
      else if (sl < lastSl) scrollDirectionRef.current = -1;
      lastScrollLeftRef.current = sl;
      if (w > 0) {
        setViewportWidthSnapshot((prev) => (w !== prev ? w : prev));
      }
      // Bump the React snapshot only when the committed window is about to run out
      // of runway — NOT on every scroll event, and not even on every column-boundary
      // crossing. A bump re-renders the boundary's subtree (this hook is called by
      // `<ColumnWindowBoundary>`;
      // before that it re-rendered the whole Grid, measured ~85ms per commit at
      // 1,000 columns). The imperative transform pass in the
      // subscription below keeps every committed column pixel-correct between
      // commits, and the overscan runway (default 6 columns per side) keeps the
      // visible edge inside committed content. So:
      // re-commit only once the fresh window has drifted within HYST columns of the
      // committed band's edge (or a pin appears/moves, or we hit either extreme).
      // With overscan 6 / HYST 3, commits fire every ~3 scrolled columns and the
      // visible edge still has ≥3 committed columns of runway at each commit.
      // Read layout ONCE per scroll event and reuse it — every extra
      // `scrollLeft` / `clientWidth` read after a style write forces a
      // synchronous layout.
      const viewportWidthForEvent = w > 0 ? w : getViewportWidthRef.current();
      let win = computeColumnAssignments(
        cumulativeColumnLeftsRef.current,
        columnCountRef.current,
        sl,
        viewportWidthForEvent,
        overscanRef.current,
        pinnedColumnIndexRef.current,
        enabledRef.current,
        thresholdMetRef.current,
        scrollDirectionRef.current
      );
      // Commit policy. A commit re-renders the scroll-layout subtree under
      // `<ColumnWindowBoundary>` (the whole Grid previously, when this was
      // measured) and its cost scales with the ROW count, not the column count —
      // measured: 10 window shifts produce zero long tasks at 100 rows and ~150ms
      // tasks at 1,000 rows. So the goal is the fewest commits that still never
      // expose uncommitted area.
      //
      // Committed slots are positioned at absolute offsets and scroll natively, so
      // the only hard requirement is that the visible viewport stays inside the
      // COMMITTED window. Commit when that runway is nearly spent; otherwise defer
      // to when scrolling pauses. Continuous fast scrolling therefore commits about
      // once per overscan-width travelled instead of once every couple of columns,
      // and a pause always lands the exact window.
      // Commit policy — deliberately the SAME SHAPE as the row axis
      // (`PooledVirtualRowRenderer`: `if (poolAdvanced) updatePoolStart(...)`):
      // if the window moved, commit; otherwise do nothing. No timers, no rate
      // limiting, no hysteresis, no velocity model.
      //
      // Every earlier variant deferred the commit to a `setTimeout` whenever it
      // judged the moment "too soon" (runway hysteresis, then a rate limiter).
      // The handler clears that timer at the top of EVERY scroll event, and a
      // scrollbar-thumb drag emits scroll events at pointer rate — so the
      // deferred commit was cancelled and rescheduled forever and NEVER RAN.
      // After the first commit the window stopped following the viewport, and
      // because slots sit at absolute offsets inside the scroll content, the
      // viewport then pointed at empty space: the entire grid, headers
      // included, stayed blank for the whole drag and snapped back only on
      // release. That was observed in a real browser, reproduced frame-by-frame from
      // their screen recording.
      //
      // The row axis never had any of this machinery and has always been fluid
      // at the same per-commit cost, because React coalesces these updates to
      // the latest window and time-slices the render. Matching it is the fix.
      const last = lastBumpedWindowRef.current;

      // Teleport detection: the fresh window shares no column with the
      // committed one. Recompute it without overscan so the commit renders
      // only what is actually on screen.
      const teleport =
        last !== null &&
        (win.columnWindowStart >= last.end || win.columnWindowEnd <= last.start);
      if (teleport) {
        win = computeColumnAssignments(
          cumulativeColumnLeftsRef.current,
          columnCountRef.current,
          sl,
          viewportWidthForEvent,
          0,
          pinnedColumnIndexRef.current,
          enabledRef.current,
          thresholdMetRef.current,
          scrollDirectionRef.current
        );
      }

      const sameWindow =
        last !== null &&
        last.start === win.columnWindowStart &&
        last.end === win.columnWindowEnd &&
        last.pin === win.pinnedColumnIndex;
      if (!sameWindow) {
        teleportRef.current = teleport;
        lastBumpedWindowRef.current = {
          start: win.columnWindowStart,
          end: win.columnWindowEnd,
          pin: win.pinnedColumnIndex,
        };
        setScrollLeftSnapshot({ sl });
      }

      // Synchronous cover pass — the row axis's behaviour, ported. If the band
      // that is currently COMMITTED (and therefore actually rendered) no longer
      // overlaps the viewport, slide every slot so it does, right now, in this
      // event, before the browser paints. Without this the viewport is blank
      // from the moment the gesture outruns the committed columns until the
      // commit lands — which at thumb-drag speed is the whole gesture.
      const bandLeft = windowOriginRef.current;
      const bandRight = renderedBandRightPxRef.current;
      if (bandRight > bandLeft) {
        const viewLeft = sl;
        const viewRight = sl + viewportWidthForEvent;
        // Uncovered = the RENDERED band and the viewport no longer overlap.
        const rawDelta =
          bandRight + coverDeltaRef.current <= viewLeft ||
          bandLeft + coverDeltaRef.current >= viewRight
            ? viewLeft - bandLeft
            : coverDeltaRef.current;
        // Clamp to the content extent. The raw delta parks the band's LEFT edge at
        // `viewLeft`, which is right in the middle of the content and wrong near either end:
        // within one band-width of the last column there is no longer a full band's room, so the
        // band's tail is translated PAST the last column into space that has nothing to cover.
        // Those translated boxes also enlarge the pane's scrollable overflow region, which is
        // what creates the empty space the user can then scroll into, which re-fires this
        // condition — the self-feeding loop.
        //
        // The band occupies `[bandLeft + delta, bandRight + delta]`, so staying inside
        // `[0, contentWidth]` means `-bandLeft <= delta <= contentWidth - bandRight`. Both bounds
        // are needed; the lower one is the same defect mirrored at column 0.
        //
        // This narrows the pass ONLY where there is nothing to cover. Inside the content the
        // clamp is inert and behaviour is byte-identical, which is required: without
        // the pass, a scrollbar-thumb drag leaves the grid blank for the whole gesture.
        //
        // `contentWidth` is read from the LAST entry, not `lefts[columnCount]`. A cumulative-lefts
        // array always ends with the total width, so this is correct by construction for whichever
        // array `readCumulativeLefts()` returns — including the fill-aware override,
        // whose length is not guaranteed to match `columnCount`. Indexing by
        // `columnCount` would read `undefined` on any mismatch and fall back to `bandRight`, making
        // `maxDelta` zero — which does not merely disable the clamp, it pins the delta at or below
        // zero so the pass can never drag the band RIGHT, blanking the grid on a fast rightward
        // drag. That is precisely the regression this fix must not reintroduce.
        const lefts = readCumulativeLefts();
        const contentWidth = lefts.length > 0 ? (lefts[lefts.length - 1] ?? bandRight) : bandRight;
        const maxDelta = contentWidth - bandRight;
        const minDelta = -bandLeft;
        const nextDelta = Math.max(minDelta, Math.min(maxDelta, rawDelta));
        if (nextDelta !== coverDeltaRef.current) {
          coverDeltaRef.current = nextDelta;
          applyColumnTransforms(0);
        }
      }

      // Settle commit — restores the full overscan runway once the gesture
      // stops. Clearing and re-arming this per event is CORRECT here (that is
      // what "when events stop" means); the bug this replaces was using the
      // same mechanism for the mid-gesture commits above, which therefore
      // never ran while the pointer kept moving.
      if (settleTimer !== null) clearTimeout(settleTimer);
      settleTimer = setTimeout(() => {
        settleTimer = null;
        if (!teleportRef.current) return;
        teleportRef.current = false;
        lastBumpedWindowRef.current = null;
        setScrollLeftSnapshot({ sl: getScrollLeftRef.current() });
      }, 120) as unknown as number;
    };
    const unsubscribe = options.subscribeScroll(onScroll);
    return () => {
      if (settleTimer !== null) clearTimeout(settleTimer);
      unsubscribe();
    };
  }, [options.subscribeScroll]);

  const pinnedColumnIndex = useMemo(() => {
    if (pinnedColumnId == null) return null;
    return columnIdToIndex(pinnedColumnId);
  }, [pinnedColumnId, columnIdToIndex]);
  pinnedColumnIndexRef.current = pinnedColumnIndex;

  const assignments = useMemo(
    () =>
      computeColumnAssignments(
        cumulativeColumnLefts,
        columnCount,
        scrollLeftSnapshot.sl,
        viewportWidthSnapshot,
        // Teleport commits render the visible window only — see teleportRef.
        teleportRef.current ? 0 : overscan,
        pinnedColumnIndex,
        enabled,
        thresholdMet,
        // Ref read inside a memo: safe because every direction change that
        // matters is accompanied by a `scrollLeftSnapshot` bump (the commit),
        // which is in the dependency list.
        scrollDirectionRef.current
      ),
    [
      cumulativeColumnLefts,
      columnCount,
      scrollLeftSnapshot,
      viewportWidthSnapshot,
      overscan,
      pinnedColumnIndex,
      enabled,
      thresholdMet,
    ]
  );

  // ───────────────────────────────────────────────────────────────────────────
  // Shared-pool slot count + assignments.
  //
  // Pool size. The renderer keys slots by stable `slot-${slotIdx}`.
  //
  // The pool capacity must be STABLE while scrolling, not derived from the window's
  // current cell count: the window wobbles ±1 as partial columns enter/leave the
  // viewport, and under modulo assignment a capacity change remaps EVERY slot at once
  // (React keeps the `slot-${i}` keys, `applyColumnTransforms` reads a ref one step
  // behind, and stale columns visibly interleave). So the natural capacity
  // is a HIGH-WATER MARK of the narrowed window's cell count: it grows the first few
  // shifts after activation, then stays put. It resets when the column geometry
  // (`cumulativeColumnLefts` identity) changes — resize, reorder, add/remove.
  //
  // A narrowed pool also always reserves ONE island slot at the last index, whether or
  // not a pin is currently outside the window — so the pool size does not change when
  // an edit starts or the pin scrolls in/out of the window. The full-span (degenerate)
  // pool is exactly the column count, as before; its window never shifts, so stability
  // is moot there.
  const naturalWindowSize = Math.max(
    0,
    assignments.columnWindowEnd - assignments.columnWindowStart
  );
  const isFullSpan =
    assignments.columnWindowStart === 0 && assignments.columnWindowEnd === columnCount;
  const naturalCapacityRef = useRef(0);
  const capacityGeometryRef = useRef(cumulativeColumnLefts);
  if (capacityGeometryRef.current !== cumulativeColumnLefts) {
    capacityGeometryRef.current = cumulativeColumnLefts;
    naturalCapacityRef.current = 0;
  }
  if (!isFullSpan && naturalWindowSize > naturalCapacityRef.current) {
    naturalCapacityRef.current = naturalWindowSize;
  }
  const slotCount = isFullSpan
    ? naturalWindowSize
    : (naturalWindowSize > 0 || naturalCapacityRef.current > 0
        ? Math.max(naturalCapacityRef.current, naturalWindowSize) + 1
        : 0);

  const slotAssignments = useMemo(
    () =>
      computeColumnSlotAssignments(
        assignments.columnWindowStart,
        assignments.columnWindowEnd,
        assignments.pinnedColumnIndex,
        slotCount
      ),
    [
      assignments.columnWindowStart,
      assignments.columnWindowEnd,
      assignments.pinnedColumnIndex,
      slotCount,
    ]
  );

  // Live mirror — read by the imperative `applyColumnTransforms` (called from
  // the scroll handler before React commits the React-state update). Mirrors
  // the `slotAssignmentsRef` pattern in `useSharedPoolCoordinator.ts:118` and
  // the same in `useVirtualRowPool.ts`. Updated synchronously inside the
  // scroll handler AND in a layout effect after every commit.
  const slotAssignmentsRef = useRef<ReadonlyArray<number>>(slotAssignments);
  // Live mirror of cumulativeColumnLefts so applyColumnTransforms can read
  // width/offset for a column index without depending on stale closure state.
  cumulativeColumnLeftsRef.current = cumulativeColumnLefts;

  // ───────────────────────────────────────────────────────────────────────────
  // Row-element registry — coordinates imperative transform writes across
  // every body row (and the header row) in the current render pass.
  //
  // Mirrors the multi-pane pattern in `useSharedPoolCoordinator.ts` where the
  // coordinator iterates `leftPaneApiRef`, `centerPaneApiRef`, `rightPaneApiRef`.
  // Here the "panes" are individual rows of the body + the header row(s); the
  // map key is the row's pool slot index (for body rows) or a negative
  // sentinel (for the header row). The values are the row `<div>`s; each
  // contains `data-slot-index="..."` children whose inline style we mutate.
  // ───────────────────────────────────────────────────────────────────────────
  const rowRegistryRef = useRef<Map<number, HTMLElement>>(new Map());

  // Per-row transform applier. Used by both `registerRowElement` (so newly-
  // mounted rows during fast scroll get transforms immediately, not after the
  // next React commit) and `applyColumnTransforms` (full-registry sweep).
  //
  // Slot elements are cached per row element (a residual commit cost):
  // the sweep runs on every scroll event and after every commit, and
  // `querySelectorAll` + `getAttribute` per row per sweep dominated the cost.
  // Slot wrapper divs are keyed by slot index so the same DOM nodes persist
  // across commits; the cache invalidates when the slot count changes or the
  // first cached node is no longer connected (a React re-creation).
  const slotElsCacheRef = useRef(
    new WeakMap<HTMLElement, { count: number; entries: Array<{ el: HTMLElement; idx: number }> }>()
  );
  const applyTransformsToRow = useCallback(
    (rowEl: HTMLElement, originPx: number, deltaPx: number): void => {
    const lefts = readCumulativeLefts();
    const slots = slotAssignmentsRef.current;
    let cached = slotElsCacheRef.current.get(rowEl);
    if (
      cached == null ||
      cached.count !== slots.length ||
      (cached.entries.length > 0 && !cached.entries[0].el.isConnected)
    ) {
      const slotEls = rowEl.querySelectorAll<HTMLElement>('[data-slot-index]');
      const entries: Array<{ el: HTMLElement; idx: number }> = [];
      for (let i = 0; i < slotEls.length; i++) {
        const idx = Number(slotEls[i].getAttribute('data-slot-index'));
        if (Number.isFinite(idx)) entries.push({ el: slotEls[i], idx });
      }
      cached = { count: slots.length, entries };
      slotElsCacheRef.current.set(rowEl, cached);
    }
    for (let i = 0; i < cached.entries.length; i++) {
      const { el: slotEl, idx: slotIdx } = cached.entries[i];
      if (slotIdx < 0 || slotIdx >= slots.length) {
        continue;
      }
      const colIdx = slots[slotIdx];
      if (colIdx < 0 || colIdx >= lefts.length - 1) {
        if (slotEl.style.visibility !== 'hidden') slotEl.style.visibility = 'hidden';
        // Park it like the renderer's empty slot. A hidden box still
        // counts toward scrollWidth, so one left at its old column's x past the
        // body grew the scroll range on every scroll to the end.
        if (slotEl.style.transform !== 'translateX(-9999px)') {
          slotEl.style.transform = 'translateX(-9999px)';
        }
        if (slotEl.style.width !== '0px') slotEl.style.width = '0px';
        continue;
      }
      const absLeftPx = lefts[colIdx] ?? 0;
      const rightPx = lefts[colIdx + 1] ?? absLeftPx;
      const widthPx = Math.max(0, rightPx - absLeftPx);
      const leftPx = absLeftPx - originPx + deltaPx;
      // Write-if-changed: a k-column shift moves exactly k slots, so the other
      // slots' values are already correct. Unconditional writes invalidated
      // style on every mounted slot per sweep.
      const nextTransform = `translateX(${leftPx}px)`;
      if (slotEl.style.transform !== nextTransform) slotEl.style.transform = nextTransform;
      const nextWidth = `${widthPx}px`;
      if (slotEl.style.width !== nextWidth) slotEl.style.width = nextWidth;
      if (slotEl.style.visibility !== '') slotEl.style.visibility = '';
    }
  }, []);

  const registerRowElement = useCallback(
    (key: number, el: HTMLElement | null): (() => void) => {
      const reg = rowRegistryRef.current;
      if (el) {
        reg.set(key, el);
        // Apply transforms immediately so newly-mounted rows during fast
        // scroll don't briefly render with React-state-derived positions
        // (which are one commit behind the live scroll). Without this, fast
        // scroll shows empty space until the next React commit lands.
        // Negative keys are the header row, which keeps absolute coordinates.
        applyTransformsToRow(el, key >= 0 ? windowOriginRef.current : 0, coverDeltaRef.current);
      } else {
        reg.delete(key);
      }
      return () => {
        const r = rowRegistryRef.current;
        if (r.get(key) === el || el == null) {
          r.delete(key);
        }
      };
    },
    [applyTransformsToRow]
  );

  /**
   * Imperative — set `transform: translateX(...)` + `width` on every
   * registered row's child slot `<div>`s, using the live ref of assignments
   * and cumulative lefts. No React state mutation.
   *
   * Path: scroll handler (synchronous, same task) and a `useLayoutEffect`
   * after each commit (so slots picking up a new column show at the right
   * x-offset on the next paint without waiting for the next scroll).
   */
  const applyColumnTransforms = useCallback((_scrollLeft: number): void => {
    const reg = rowRegistryRef.current;
    if (reg.size === 0) return;
    reg.forEach((rowEl, key) => {
      applyTransformsToRow(rowEl, key >= 0 ? windowOriginRef.current : 0, coverDeltaRef.current);
    });
  }, [applyTransformsToRow]);

  // Update the live mirror + reapply transforms after every commit. This is
  // necessary on first mount (no scroll event has fired yet) and after every
  // commit that adds new slot DOM (window resize, pin toggle, structural
  // changes). The mirror is updated inside this same effect so a subsequent
  // scroll handler reads the latest React-committed value.
  useLayoutEffect(() => {
    slotAssignmentsRef.current = slotAssignments;
    // Origin = content-x of the LEFTMOST ASSIGNED slot, not of
    // `columnWindowStart`. The two are the same on the unified path, but the
    // pinned path never receives `columnWindowStart` as a prop, so its
    // renderers placed the row box at 0 while this writer subtracted the real
    // window origin — the cells landed a whole window to the left and the
    // visible area went blank. Deriving both sides from
    // the assignments that are actually rendered makes them agree in every
    // path, with no prop plumbing to keep in sync.
    {
      const leftsNow = readCumulativeLefts();
      let originIdx = -1;
      for (let i = 0; i < slotAssignments.length; i++) {
        const c = slotAssignments[i];
        if (c >= 0 && (originIdx < 0 || c < originIdx)) originIdx = c;
      }
      windowOriginRef.current =
        leftsNow[originIdx >= 0 ? originIdx : assignments.columnWindowStart] ?? 0;
    }
    renderedBandRightPxRef.current =
      readCumulativeLefts()[assignments.columnWindowEnd] ?? windowOriginRef.current;
    // The freshly rendered window covers the viewport by construction.
    coverDeltaRef.current = 0;
    // 0, not a live read: `applyColumnTransforms` ignores its argument (slots
    // sit at content offsets), and reading `scrollLeft` right after a commit
    // forces a synchronous layout — measured at 12.5% of a commit's samples.
    applyColumnTransforms(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slotAssignments, applyColumnTransforms, assignments.columnWindowStart]);

  // Scroll handler. Subscribes to the scroll container's `scroll` event via
  // the caller-supplied `subscribeScroll`. On scroll:
  //   1. Read new `scrollLeft`.
  //   2. Bump React state snapshot so the next render recomputes the natural
  //      window (which may shift `slotAssignments`).
  //   3. Imperatively apply transforms NOW — before React commits — so the
  //      visible slots move with the scroll on the same paint frame. The
  //      transforms use the live ref; when the window shifts, the *content*
  //      (data-column-id, inner cell DOM with aria-colindex) updates one commit
  //      later, but the slot positions are correct immediately.
  //
  // The `useLayoutEffect` above re-applies transforms after the commit so the
  // newly-assigned columns also land at the right x-offset.
  useEffect(() => {
    if (!options.subscribeScroll) return;
    const onScroll = () => {
      // SYNCHRONOUS, mirroring the row axis (`useSharedPoolCoordinator`'s scroll
      // handler). This used to be deferred to requestAnimationFrame, which put the
      // slot transforms one frame behind the browser's own scroll paint — under a
      // fast horizontal scroll the freshly exposed band rendered blank for that
      // frame, the exact white-flash already fixed on the vertical axis. Scroll
      // events already arrive at most once per paint in modern browsers, so the
      // batching bought nothing and cost a frame.
      {
        // Deliberately does NOT reassign slots or re-apply transforms.
        //
        // `applyColumnTransforms` positions each slot at its column's ABSOLUTE
        // offset inside the scroll content (`translateX(cumulativeLefts[col])`) —
        // it ignores `scrollLeft` entirely (see its `_scrollLeft` parameter). The
        // browser already scrolls that content natively, so a slot showing a
        // committed column is at the right place at every scroll position with no
        // work from us.
        //
        // This block used to recompute assignments and re-apply transforms on every
        // scroll event, ahead of React. That moved a slot to the position of its
        // NEXT column while it still displayed its PREVIOUS column's content, so
        // every window drift painted stale cells at wrong offsets until the commit
        // landed — visible as the content jumping around during horizontal scroll.
        // Repositioning ahead of the commit buys nothing (positions are absolute)
        // and costs a full registry sweep per scroll event on top.
        //
        // Slots are repositioned exactly once per commit, by the layout effect
        // above, so content and position always change together — atomically.
        // The newly exposed edge is covered by the overscan runway, and the
        // hysteresis above re-commits before that runway is spent.
      }
    };
    const unsubscribe = options.subscribeScroll(onScroll);
    return () => {
      unsubscribe();
    };
  }, [options.subscribeScroll, applyColumnTransforms]);

  /**
   * Imperative — mutate `scrollLeft` synchronously to bring the target column
   * into the visible portion of the natural window, then bump the snapshot
   * state so the next render returns a window that includes the target.
   *
   * No-op when:
   *   - virtualization is disabled or the threshold is unmet (the window
   *     already covers every column).
   *   - the target columnId is unknown to `columnIdToIndex`.
   *   - the target column is currently inside the natural window.
   */
  const ensureColumnWindowCoversCell = useCallback(
    (_rowIndex: number, columnId: string) => {
      if (!enabledRef.current || !thresholdMetRef.current) return;
      // Painted geometry, not the pre-fill array — this computes a scroll target
      // against where the column actually is on screen.
      const lefts = readCumulativeLefts();
      const count = columnCountRef.current;
      if (count <= 0 || lefts.length < count + 1) return;
      const idx = columnIdToIndexRef.current(columnId);
      if (idx == null || idx < 0 || idx >= count) return;
      const scrollLeft = getScrollLeftRef.current();
      const viewportWidth = getViewportWidthRef.current();
      if (viewportWidth <= 0) return;
      const colLeft = lefts[idx] ?? 0;
      const colRight = lefts[idx + 1] ?? colLeft;
      const colWidth = Math.max(0, colRight - colLeft);

      // Already in the visible portion: no-op.
      if (colLeft >= scrollLeft && colRight <= scrollLeft + viewportWidth) {
        return;
      }

      // Compute new scrollLeft. Prefer minimum movement: align nearest edge.
      let newScrollLeft: number;
      if (colLeft < scrollLeft) {
        // Target is to the left of the visible viewport; align its leading edge.
        newScrollLeft = colLeft;
      } else {
        // Target is to the right; align its trailing edge to the viewport's right edge.
        newScrollLeft = colRight - viewportWidth;
      }
      // Clamp to non-negative and below total scroll range.
      const totalWidth = lefts[count] ?? 0;
      const maxScroll = Math.max(0, totalWidth - viewportWidth);
      newScrollLeft = Math.max(0, Math.min(newScrollLeft, maxScroll));

      // Wider than viewport: align leading edge.
      if (colWidth > viewportWidth) newScrollLeft = colLeft;

      // Mutate scrollLeft synchronously via the writer. The caller is
      // responsible for resolving the scroll container element. After
      // mutation we bump our snapshot so the window recomputes against the
      // new value on the next render.
      setScrollLeftRef.current(newScrollLeft);
      setScrollLeftSnapshot({ sl: newScrollLeft });
    },
    []
  );

  const setPinnedColumnId = useCallback((columnId: string | null) => {
    setPinnedColumnIdState((prev) => (prev === columnId ? prev : columnId));
  }, []);

  return {
    columnWindowStart: assignments.columnWindowStart,
    columnWindowEnd: assignments.columnWindowEnd,
    leftSpacerPx: assignments.leftSpacerPx,
    rightSpacerPx: assignments.rightSpacerPx,
    pinnedColumnIndex: assignments.pinnedColumnIndex,
    pinIslandWidthPx: assignments.pinIslandWidthPx,
    midSpacerPx: assignments.midSpacerPx,
    leftSpacerBeforePinPx: assignments.leftSpacerBeforePinPx,
    rightSpacerAfterPinPx: assignments.rightSpacerAfterPinPx,
    ensureColumnWindowCoversCell,
    setPinnedColumnId,
    slotCount,
    slotAssignments,
    applyColumnTransforms,
    registerRowElement,
  };
}
