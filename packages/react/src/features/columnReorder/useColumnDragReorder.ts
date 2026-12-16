/**
 * Column drag-and-drop reorder state machine. Basic tier; no license gating.
 *
 * Implementation pattern mirrors `packages/react/src/features/columnResize/useColumnResize.ts:60-153`:
 *   - Pointer-down on the header (`<th>` or `<div role="columnheader">`) registers a
 *     "candidate" gesture. The gesture is promoted to "drag" only after the pointer
 *     moves 5px from the start position (click-vs-drag disambiguation).
 *   - Promoted drag uses `setPointerCapture()` + document-level `pointermove`/
 *     `pointerup`/`pointercancel`/`keydown` listeners.
 *   - On `pointerup` past the source column's drop position, the hook computes a
 *     new column-id sequence and calls the `commit` callback (the table model's
 *     `setColumnOrder`). On ESC / `pointercancel` / no-movement, the drop is a
 *     no-op (no commit, no callback emission).
 *
 * The hook owns ephemeral drag state (drag-state ref + a single `tick` `useState`
 * to drive overlay/indicator re-renders during pointermove). The table model's
 * `state.columnOrder` is NOT mutated mid-drag — the `columnOrderKey`
 * selection-clear effect at `Grid.tsx:658-673` only fires on commit.
 *
 * Custom pointer-based DnD, auto-pin/unpin on drop, minimal-required keyboard.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

/** Pixel threshold for click-vs-drag disambiguation. */
const DRAG_PROMOTION_THRESHOLD_PX = 5;

/** Auto-scroll trigger zone (30px from a pane edge). */
const AUTO_SCROLL_TRIGGER_ZONE_PX = 30;
/** Linear-with-distance speed coefficient. */
const AUTO_SCROLL_SPEED_COEF = 0.5;
const AUTO_SCROLL_MIN_PX_PER_FRAME = 1;
const AUTO_SCROLL_MAX_PX_PER_FRAME = 15;

const ROW_SELECTION_CHECKBOX_COLUMN_ID = '__gf_row_select__';

/**
 * Model-driven indicator computation.
 *
 * Computes the drop target from `cumulativeColumnLefts` + the current column
 * order WITHOUT reading the DOM. Used as a fallback when the DOM-driven
 * hit-test cannot find a candidate (e.g., the pointer is over a spacer in the
 * column-virtualization window, or every header is virtualized out).
 *
 * Returns the same shape as the DOM-driven path; `top` / `height` are sourced
 * from any in-window header (passed in by the caller).
 */
function computeModelDrivenIndicator(
  modelHitTest: NonNullable<UseColumnDragReorderOptions['modelHitTest']>,
  opts: UseColumnDragReorderOptions,
  resolvedPane: DragPane,
  paneRoot: HTMLElement,
  pointerClientX: number,
  topReference: number,
  heightReference: number
): (NonNullable<ColumnDragRenderState['indicator']> & {
  targetIndex: number;
  targetPane: DragPane;
}) | null {
  const lefts = modelHitTest.getCumulativeColumnLefts();
  if (lefts.length < 2) return null;
  const order = opts.getCurrentOrder();
  const scrollEl = opts.getCenterScrollContainer();
  const containerRect = paneRoot.getBoundingClientRect();
  const scrollLeft = scrollEl?.scrollLeft ?? 0;
  const pointerXInContent = pointerClientX - containerRect.left + scrollLeft;

  // Binary search: largest i with lefts[i] <= pointerXInContent.
  let lo = 0;
  let hi = Math.max(0, lefts.length - 2);
  while (lo < hi) {
    const mid = (lo + hi + 1) >>> 1;
    if ((lefts[mid] ?? 0) <= pointerXInContent) lo = mid;
    else hi = mid - 1;
  }
  const candidateColIdx = lo;
  const colLeft = lefts[candidateColIdx] ?? 0;
  const colRight = lefts[candidateColIdx + 1] ?? colLeft;
  const colMidContent = (colLeft + colRight) / 2;
  const dropBefore = pointerXInContent < colMidContent;

  // Resolve the column id at `candidateColIdx`. We walk `order` to find the
  // id whose model index equals `candidateColIdx`; this is the analogue of
  // `headerEls[i].getAttribute('data-column-id')` from the DOM-driven path.
  let candidateCid: string | null = null;
  for (let i = 0; i < order.length; i++) {
    if (modelHitTest.getColumnIndex(order[i]) === candidateColIdx) {
      candidateCid = order[i];
      break;
    }
  }
  if (candidateCid == null) return null;

  const isValidTarget = (cid: string) =>
    cid !== ROW_SELECTION_CHECKBOX_COLUMN_ID && opts.isColumnReorderable(cid);

  let resolvedCid = candidateCid;
  let resolvedIdxOrder = order.indexOf(candidateCid);
  if (!isValidTarget(candidateCid)) {
    // Walk past non-reorderable columns toward the requested direction to
    // find the next valid boundary (mirrors the DOM-driven path's behavior).
    const dir = dropBefore ? -1 : 1;
    let step = resolvedIdxOrder + dir;
    while (step >= 0 && step < order.length && !isValidTarget(order[step])) {
      step += dir;
    }
    if (step < 0 || step >= order.length) return null;
    resolvedCid = order[step];
    resolvedIdxOrder = step;
  }
  const targetIndex = dropBefore ? resolvedIdxOrder : resolvedIdxOrder + 1;
  // Indicator clientX — derive from cumulative offsets so the indicator
  // positions at the model-derived boundary regardless of DOM presence.
  const targetModelIdx = modelHitTest.getColumnIndex(resolvedCid);
  let indicatorClientX = pointerClientX;
  if (targetModelIdx != null) {
    const boundaryLeft = dropBefore
      ? (lefts[targetModelIdx] ?? 0)
      : (lefts[targetModelIdx + 1] ?? 0);
    indicatorClientX = containerRect.left - scrollLeft + boundaryLeft;
  }
  return {
    pane: resolvedPane,
    targetPane: resolvedPane,
    clientX: indicatorClientX,
    top: topReference,
    height: heightReference,
    targetIndex,
  };
}

export type DragPane = 'left' | 'center' | 'right';

export interface ColumnReorderCommitContext {
  /** Source column id (the one being dragged). */
  sourceId: string;
  /** Source pane membership at gesture start. */
  sourcePane: DragPane;
  /** Target pane membership where the drop landed. */
  targetPane: DragPane;
  /** New column-id sequence after the move. */
  newOrder: string[];
}

export interface UseColumnDragReorderOptions {
  /** Master switch: `config.columnReorder.enabled`. When falsy, the gesture is fully off. */
  enabled: boolean;
  /**
   * Returns the per-column `reorderable` flag for the given id. Returning `false`
   * blocks the source from initiating a drag AND treats the column as a non-drop-target
   * (the indicator skips it).
   */
  isColumnReorderable: (columnId: string) => boolean;
  /** Returns the pane membership of a column id (computed by the renderer from pinned-config + state.columnOrder). */
  getPaneForColumn: (columnId: string) => DragPane;
  /** Returns the current visible order (left-pinned → center → right-pinned). System column included at index 0 if present. */
  getCurrentOrder: () => string[];
  /** Commit callback — applies the new order. */
  commit: (ctx: ColumnReorderCommitContext) => void;
  /** Looks up the DOM root for a pane (used for hit-testing and overlay positioning). */
  getPaneRoot: (pane: DragPane) => HTMLElement | null;
  /** Scroll container for the center pane (used by auto-scroll). */
  getCenterScrollContainer: () => HTMLElement | null;
  /**
   * Optional blur-commit hook invoked on `onPointerDown` (BEFORE the candidate
   * gesture is registered) so an active edit on a body cell is committed first
   * — symmetric with the sort header click path which routes through
   * `useGridEventHandlers.handleCellMouseDown` → `commitEditingCellFromInteraction`.
   * Returns `true` (or `undefined`) when the commit succeeded (or no edit was
   * open); returns `false` when commit failed validation, in which case the
   * candidate gesture is dropped and the edit remains open.
   */
  commitEditingCellFromInteraction?: () => boolean;
  /**
   * Model-driven hit-test inputs. When provided, the hit-test computes drop position from
   * `cumulativeColumnLefts` + the current order (DOM-less). Headers virtualized
   * out of the current column window have no `[data-column-id]` in the DOM, so
   * the legacy DOM-driven hit-test cannot resolve them. When omitted the hit-
   * test falls back to the original DOM-driven path.
   */
  modelHitTest?: {
    /** Cumulative left offsets, length `columnCount + 1`. */
    getCumulativeColumnLefts: () => ReadonlyArray<number>;
    /** Maps a column id to its index in the unified-center array. */
    getColumnIndex: (columnId: string) => number | null;
  };
}

export interface DragHandleProps {
  onPointerDown: (e: React.PointerEvent) => void;
  onClick: (e: React.MouseEvent) => void;
}

/** Live drag state read by `<DragOverlay/>` / `<DropIndicator/>` via `useColumnDragReorderState`. */
export interface ColumnDragRenderState {
  active: boolean;
  /** Source header rectangle snapshot, captured at promotion time. */
  sourceRect: DOMRect | null;
  /** Source column id (the dragged column). */
  sourceId: string | null;
  /** Source label snapshot (the header's textContent at promotion). */
  sourceLabel: string | null;
  /** Current pointer x in client coordinates. */
  pointerClientX: number;
  pointerClientY: number;
  /** Resolved drop indicator position: pane + clientX (or null when no valid target). */
  indicator:
    | {
        pane: DragPane;
        clientX: number;
        top: number;
        height: number;
      }
    | null;
}

export interface UseColumnDragReorderResult {
  /** Builds the pointer-down props applied to the header `<th>` / `<div role="columnheader">`. */
  getDragHandleProps: (columnId: string) => DragHandleProps;
  /** Live render state for overlay / indicator portals. */
  renderState: ColumnDragRenderState;
  /** Returns true if the most recent pointer-up consumed the drag and the trailing click should be suppressed. */
  consumeTrailingClick: (columnId: string) => boolean;
}

interface DragStateRef {
  columnId: string;
  startX: number;
  startY: number;
  pointerId: number;
  sourceEl: HTMLElement | null;
  sourcePane: DragPane;
  /** False until the 5px threshold is crossed; once true, the drag is "promoted". */
  promoted: boolean;
  /** Source header rect snapshot, captured at promotion. */
  sourceRect: DOMRect | null;
  /** Source label snapshot for the overlay ghost. */
  sourceLabel: string | null;
  /** Last pointer client position. */
  pointerClientX: number;
  pointerClientY: number;
  /** Last hit-test result (cached for commit). */
  lastIndicator: ColumnDragRenderState['indicator'];
}

const initialRenderState: ColumnDragRenderState = {
  active: false,
  sourceRect: null,
  sourceId: null,
  sourceLabel: null,
  pointerClientX: 0,
  pointerClientY: 0,
  indicator: null,
};

export function useColumnDragReorder(options: UseColumnDragReorderOptions): UseColumnDragReorderResult {
  // The hook reads its option callbacks through `optionsRef` so the
  // long-lived document-level listeners always see the latest values.
  const dragRef = useRef<DragStateRef | null>(null);
  // `tick` is bumped on pointermove / promotion / teardown so the overlay / indicator
  // re-renders against fresh state. The mutable `renderStateRef` is the source of
  // truth — `tick` is only used to schedule a render.
  const [tick, setTick] = useState(0);
  const renderStateRef = useRef<ColumnDragRenderState>(initialRenderState);

  // Auto-scroll loop state.
  const autoScrollFrameRef = useRef<number | null>(null);

  // Trailing-click suppression: when a promoted drag completes, the trailing
  // synthesized `click` event on the source `<th>` must be consumed (so sort
  // does not also fire). Matches the resize precedent at `useColumnResize.ts:135-137`.
  const dragJustCompletedForRef = useRef<string | null>(null);

  // Refs for the live option callbacks so the document-level event handlers
  // (attached once per drag) always see the latest values without re-binding.
  const optionsRef = useRef(options);
  optionsRef.current = options;

  // Build the latest `renderState` snapshot from the drag ref + indicator.
  const bumpRender = useCallback(() => {
    const d = dragRef.current;
    if (!d || !d.promoted) {
      renderStateRef.current = initialRenderState;
    } else {
      renderStateRef.current = {
        active: true,
        sourceRect: d.sourceRect,
        sourceId: d.columnId,
        sourceLabel: d.sourceLabel,
        pointerClientX: d.pointerClientX,
        pointerClientY: d.pointerClientY,
        indicator: d.lastIndicator,
      };
    }
    setTick((t) => t + 1);
  }, []);

  const stopAutoScroll = useCallback(() => {
    if (autoScrollFrameRef.current != null) {
      cancelAnimationFrame(autoScrollFrameRef.current);
      autoScrollFrameRef.current = null;
    }
  }, []);

  const startAutoScrollFromPointerX = useCallback(
    (clientX: number) => {
      const scrollEl = optionsRef.current.getCenterScrollContainer();
      if (!scrollEl) return;
      const rect = scrollEl.getBoundingClientRect();
      const fromLeft = clientX - rect.left;
      const fromRight = rect.right - clientX;
      let direction = 0;
      let distance = 0;
      if (fromLeft < AUTO_SCROLL_TRIGGER_ZONE_PX && fromLeft >= 0) {
        direction = -1;
        distance = AUTO_SCROLL_TRIGGER_ZONE_PX - fromLeft;
      } else if (fromRight < AUTO_SCROLL_TRIGGER_ZONE_PX && fromRight >= 0) {
        direction = 1;
        distance = AUTO_SCROLL_TRIGGER_ZONE_PX - fromRight;
      }
      if (direction === 0) {
        stopAutoScroll();
        return;
      }
      const speedUnclamped = distance * AUTO_SCROLL_SPEED_COEF;
      const speed = Math.max(
        AUTO_SCROLL_MIN_PX_PER_FRAME,
        Math.min(AUTO_SCROLL_MAX_PX_PER_FRAME, speedUnclamped)
      );
      if (autoScrollFrameRef.current != null) return; // already scheduled
      const tick = () => {
        const el = optionsRef.current.getCenterScrollContainer();
        if (!el) {
          autoScrollFrameRef.current = null;
          return;
        }
        el.scrollLeft = el.scrollLeft + direction * speed;
        autoScrollFrameRef.current = requestAnimationFrame(tick);
      };
      autoScrollFrameRef.current = requestAnimationFrame(tick);
    },
    [stopAutoScroll]
  );

  // Hit-test the pointer against the visible header column rects of the
  // pane the pointer is over. Returns the resolved indicator position +
  // target index (in the current order).
  const computeIndicator = useCallback(
    (
      pointerClientX: number,
      pointerClientY: number
    ):
      | (NonNullable<ColumnDragRenderState['indicator']> & {
          targetIndex: number;
          targetPane: DragPane;
        })
      | null => {
      const opts = optionsRef.current;
      // Determine which pane the pointer is over by checking each pane root's bounding rect.
      const panes: DragPane[] = ['left', 'center', 'right'];
      let resolvedPane: DragPane | null = null;
      let paneRoot: HTMLElement | null = null;
      for (const p of panes) {
        const el = opts.getPaneRoot(p);
        if (!el) continue;
        const r = el.getBoundingClientRect();
        if (
          pointerClientX >= r.left &&
          pointerClientX <= r.right &&
          pointerClientY >= r.top &&
          pointerClientY <= r.bottom
        ) {
          resolvedPane = p;
          paneRoot = el;
          break;
        }
      }
      if (!resolvedPane || !paneRoot) return null;

      // Capture any rendered header cell's top/height for the indicator's
      // vertical position. Always available: even under column virtualization
      // some headers in the window are rendered.
      const anyHeaderEl = paneRoot.querySelector<HTMLElement>('.gf-header-cell');
      const anyHeaderRect = anyHeaderEl?.getBoundingClientRect();
      const fallbackTop = anyHeaderRect?.top ?? 0;
      const fallbackHeight = anyHeaderRect?.height ?? 0;

      // Model-driven hit-test fallback.
      // The DOM-driven path is preserved for in-window candidates
      // (sub-pixel precision); the model-driven path is the fallback when the
      // DOM-driven hit-test cannot find a candidate — typically because the
      // pointer's column is virtualized out. The model-driven path uses
      // `cumulativeColumnLefts` and is DOM-less, so it works even when the
      // target header has no DOM presence. Variables captured here are used
      // after the DOM path returns null.
      const modelHitTest = opts.modelHitTest;

      // DOM-driven hit-test (preserved for in-window candidates).
      const headerEls = Array.from(
        paneRoot.querySelectorAll<HTMLElement>('[data-column-id]')
      )
        .filter(
          (el) =>
            // Only the header-row column cells; skip body cells that also carry `data-column-id`
            // (the header cells live inside header rows; we identify them by class).
            el.classList.contains('gf-header-cell')
        )
        // The loop below stops at the first header right of the pointer,
        // so it needs visual order. Column virtualization recycles header slots
        // modulo the pool size; once scrolled, DOM order is not left-to-right and
        // the drop landed on an off-screen column.
        .map((el) => ({ el, left: el.getBoundingClientRect().left }))
        .sort((a, b) => a.left - b.left)
        .map(({ el }) => el);
      if (headerEls.length === 0) {
        // Pane has zero header DOM (column virtualization narrowed the window
        // away from the entire pane, or initial-mount race). Try model fallback.
        if (modelHitTest && resolvedPane === 'center') {
          return computeModelDrivenIndicator(
            modelHitTest,
            opts,
            resolvedPane,
            paneRoot,
            pointerClientX,
            fallbackTop,
            fallbackHeight
          );
        }
        return null;
      }
      // Resolve insertion target: find the column whose midpoint is closest to the pointer.
      const order = opts.getCurrentOrder();
      let bestTargetIndex = -1;
      let bestClientX = 0;
      let topReference = 0;
      let heightReference = 0;
      for (let i = 0; i < headerEls.length; i++) {
        const el = headerEls[i];
        const r = el.getBoundingClientRect();
        const cid = el.getAttribute('data-column-id') ?? '';
        // Skip non-reorderable / system column as drop targets (the indicator
        // is positioned to the next reorderable boundary past them, handled
        // by the loop's continuation).
        if (cid === ROW_SELECTION_CHECKBOX_COLUMN_ID || !opts.isColumnReorderable(cid)) {
          // We still track the top/height reference from any header cell.
          if (heightReference === 0) {
            topReference = r.top;
            heightReference = r.height;
          }
          continue;
        }
        if (heightReference === 0) {
          topReference = r.top;
          heightReference = r.height;
        }
        const mid = (r.left + r.right) / 2;
        const indexInOrder = order.indexOf(cid);
        if (indexInOrder < 0) continue;
        if (pointerClientX < mid) {
          // Drop before this column.
          bestTargetIndex = indexInOrder;
          bestClientX = r.left;
          break;
        }
        // Otherwise drop after this column.
        bestTargetIndex = indexInOrder + 1;
        bestClientX = r.right;
      }
      if (bestTargetIndex < 0) {
        // No DOM-driven match — pointer is over a virtualized-out (spacer)
        // region between in-window headers. Fall through to model-driven.
        if (modelHitTest && resolvedPane === 'center') {
          return computeModelDrivenIndicator(
            modelHitTest,
            opts,
            resolvedPane,
            paneRoot,
            pointerClientX,
            topReference || fallbackTop,
            heightReference || fallbackHeight
          );
        }
        return null;
      }
      return {
        pane: resolvedPane,
        targetPane: resolvedPane,
        clientX: bestClientX,
        top: topReference,
        height: heightReference,
        targetIndex: bestTargetIndex,
      };
    },
    []
  );

  const teardown = useCallback(() => {
    const d = dragRef.current;
    if (!d) return;
    document.removeEventListener('pointermove', handlePointerMove);
    document.removeEventListener('pointerup', handlePointerUp);
    document.removeEventListener('pointercancel', handlePointerCancel);
    document.removeEventListener('keydown', handleKeyDown);
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
    if (d.sourceEl) {
      d.sourceEl.classList.remove('gf-column-drag-source');
      try {
        d.sourceEl.releasePointerCapture?.(d.pointerId);
      } catch {
        /* noop */
      }
    }
    stopAutoScroll();
    dragRef.current = null;
    bumpRender();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bumpRender, stopAutoScroll]);

  const handlePointerMove = useCallback((e: PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    d.pointerClientX = e.clientX;
    d.pointerClientY = e.clientY;
    if (!d.promoted) {
      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      const distance = Math.hypot(dx, dy);
      if (distance < DRAG_PROMOTION_THRESHOLD_PX) return;
      // Promote.
      d.promoted = true;
      if (d.sourceEl) {
        try {
          d.sourceEl.setPointerCapture?.(d.pointerId);
        } catch {
          /* noop */
        }
        d.sourceRect = d.sourceEl.getBoundingClientRect();
        d.sourceLabel = d.sourceEl.textContent ?? null;
        d.sourceEl.classList.add('gf-column-drag-source');
      }
      document.body.style.cursor = 'grabbing';
      document.body.style.userSelect = 'none';
    }
    // Promoted: compute indicator & schedule render + auto-scroll.
    const indicator = computeIndicator(e.clientX, e.clientY);
    d.lastIndicator = indicator
      ? {
          pane: indicator.pane,
          clientX: indicator.clientX,
          top: indicator.top,
          height: indicator.height,
        }
      : null;
    startAutoScrollFromPointerX(e.clientX);
    bumpRender();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bumpRender, computeIndicator, startAutoScrollFromPointerX]);

  const handlePointerUp = useCallback(() => {
    const d = dragRef.current;
    if (!d) return;
    if (!d.promoted) {
      // Candidate gesture — never crossed the 5px threshold; resolve as click.
      teardown();
      return;
    }
    // Resolve commit.
    const indicator = computeIndicator(d.pointerClientX, d.pointerClientY);
    const order = optionsRef.current.getCurrentOrder();
    const sourceIndex = order.indexOf(d.columnId);
    let suppressTrailingClick = false;
    if (indicator && sourceIndex >= 0) {
      // Build new order: remove source from its position, insert at target index.
      const next = order.slice();
      next.splice(sourceIndex, 1);
      // Adjust target index for the removal if source was before target.
      const adjustedTarget =
        indicator.targetIndex > sourceIndex ? indicator.targetIndex - 1 : indicator.targetIndex;
      next.splice(adjustedTarget, 0, d.columnId);
      // No-op transition?
      const same = next.every((id, idx) => id === order[idx]);
      if (!same) {
        const targetPane = indicator.targetPane;
        optionsRef.current.commit({
          sourceId: d.columnId,
          sourcePane: d.sourcePane,
          targetPane,
          newOrder: next,
        });
        suppressTrailingClick = true;
      }
    }
    if (suppressTrailingClick) {
      dragJustCompletedForRef.current = d.columnId;
    }
    teardown();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [computeIndicator, teardown]);

  const handlePointerCancel = useCallback(() => {
    // Same as ESC — no commit.
    teardown();
  }, [teardown]);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        teardown();
      }
    },
    [teardown]
  );

  // Clean up on unmount.
  useEffect(() => {
    return () => {
      if (dragRef.current) {
        teardown();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const getDragHandleProps = useCallback(
    (columnId: string): DragHandleProps => {
      return {
        onPointerDown: (e: React.PointerEvent) => {
          if (!optionsRef.current.enabled) return;
          if (columnId === ROW_SELECTION_CHECKBOX_COLUMN_ID) return;
          if (!optionsRef.current.isColumnReorderable(columnId)) return;
          // Resize-handle propagation guard: the resize handle calls
          // e.stopPropagation() on pointerdown, so its events never bubble to
          // the header. But the resize handle is a DOM descendant of the
          // header — additionally guard by inspecting the target's
          // `data-resize-handle` attribute, in case future changes alter the
          // propagation contract.
          const target = e.target as HTMLElement | null;
          if (target && target.closest('[data-resize-handle="true"]')) return;
          // Header-filter input + nested controls — skip drag initiation if the
          // pointerdown originates inside an input, button, or contenteditable.
          if (
            target &&
            target.closest(
              'input, textarea, button, select, [contenteditable="true"]'
            )
          ) {
            return;
          }
          if (e.button !== 0) return; // primary mouse only
          if (dragRef.current) return; // ignore re-entrant
          // Active-edit commit-then-reorder. Symmetric with the sort header
          // click path (which routes through
          // `useGridEventHandlers.handleCellMouseDown` →
          // `commitEditingCellFromInteraction`). If commit succeeds (or no
          // edit is open), proceed with the candidate gesture. If commit
          // fails validation, drop the candidate; the edit remains open.
          const commitFn = optionsRef.current.commitEditingCellFromInteraction;
          if (commitFn) {
            const committed = commitFn();
            if (committed === false) return;
          }
          // The pointerdown target may be a child of the header — climb to the header element.
          let headerEl: HTMLElement | null = (e.currentTarget as HTMLElement) ?? null;
          if (!headerEl && target) {
            headerEl =
              target.closest<HTMLElement>('th[data-column-id], [role="columnheader"][data-column-id]') ?? null;
          }
          dragRef.current = {
            columnId,
            startX: e.clientX,
            startY: e.clientY,
            pointerId: e.pointerId,
            sourceEl: headerEl,
            sourcePane: optionsRef.current.getPaneForColumn(columnId),
            promoted: false,
            sourceRect: null,
            sourceLabel: null,
            pointerClientX: e.clientX,
            pointerClientY: e.clientY,
            lastIndicator: null,
          };
          document.addEventListener('pointermove', handlePointerMove);
          document.addEventListener('pointerup', handlePointerUp);
          document.addEventListener('pointercancel', handlePointerCancel);
          document.addEventListener('keydown', handleKeyDown);
        },
        onClick: (_e: React.MouseEvent) => {
          // No-op here — `consumeTrailingClick` is consulted by the header's
          // own onClick handler (sort path) to decide whether to suppress.
        },
      };
    },
    [handleKeyDown, handlePointerCancel, handlePointerMove, handlePointerUp]
  );

  const consumeTrailingClick = useCallback((columnId: string): boolean => {
    if (dragJustCompletedForRef.current === columnId) {
      dragJustCompletedForRef.current = null;
      return true;
    }
    return false;
  }, []);

  return {
    getDragHandleProps,
    renderState: renderStateRef.current,
    consumeTrailingClick,
    // `tick` is intentionally read here so React tracks the state change and
    // re-renders consumers when overlay/indicator data updates.
    // (Treating the `tick` variable as a hidden read suffices because
    // returning `renderStateRef.current` is identity-stable; the render is
    // forced by the parent component reading `renderState` after a setState bump.)
    _tick: tick,
  } as UseColumnDragReorderResult & { _tick: number };
}

export { DRAG_PROMOTION_THRESHOLD_PX };
