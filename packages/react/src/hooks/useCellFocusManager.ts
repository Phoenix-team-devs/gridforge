import type { GridDomRef } from '@gridforge/react-core';
import { useRef, useCallback, useEffect } from 'react';

interface UseCellFocusManagerOptions {
  containerRef: GridDomRef<HTMLDivElement>;
  scrollableRef: GridDomRef<HTMLElement>;
  engineState: { editingCell: { rowIndex: number; columnId: string } | null };
  virtualizationEnabled: boolean | undefined;
  setFocusVersion: React.Dispatch<React.SetStateAction<number>>;
  /** Set true while .focus() runs so the cell's onFocus handler can skip the engine round-trip. */
  programmaticFocusActiveRef: React.MutableRefObject<boolean>;
  /** Cell selection mode — when 'none', focus chrome is suppressed (matches getCellRenderFlags). */
  cellSelectionMode: 'none' | 'single' | 'multi';
  /**
   * Imperative column-window expander. Called before every DOM query that
   * targets a cell by `[data-row-index][data-column-id]` so the target column
   * is guaranteed rendered. No-op when column virtualization is disabled or
   * when the target column is already in-window.
   *
   * Optional for backward compatibility: callers that have not yet wired
   * column virtualization can omit it (treated as no-op).
   */
  ensureColumnWindowCoversCell?: (rowIndex: number, columnId: string) => void;
}

export function useCellFocusManager({
  containerRef,
  scrollableRef,
  engineState,
  virtualizationEnabled,
  setFocusVersion,
  programmaticFocusActiveRef,
  cellSelectionMode,
  ensureColumnWindowCoversCell,
}: UseCellFocusManagerOptions) {
  // Stable no-op fallback so the dep array doesn't churn when the caller omits
  // the column-window expander (pre-v1 paths and tests).
  const ensureColumnWindowCoversCellSafe = useCallback(
    (rowIndex: number, columnId: string) => {
      if (ensureColumnWindowCoversCell) {
        ensureColumnWindowCoversCell(rowIndex, columnId);
      }
    },
    [ensureColumnWindowCoversCell]
  );
  const commitNavigateDomFocusTargetRef = useRef<{
    rowIndex: number;
    columnId: string;
  } | null>(null);

  // Holds the current pinned band state so revealCellHorizontallyInScrollViewport can read it
  // without being defined after fixedGroupWidths / unifiedLayout (which come later in the body).
  // Updated synchronously on every render after those values are available (see below).
  const pinnedLayoutRef = useRef({
    leftPinnedIds: new Set<string>(),
    rightPinnedIds: new Set<string>(),
    leftPaneWidth: 0,
    rightPaneWidth: 0,
  });

  // Imperatively toggles gf-cell-focused on the target cell and clears it from any
  // previously-focused cell. Bypasses React's render path so the visual update is synchronous
  // with the focus change — necessary because:
  //   1. Held keyboard navigation re-renders the row tree at ~30 Hz, throttling browser
  //      repaints; an imperative class apply lets the chrome track engine state immediately.
  //   2. NonVirtualRowRenderer is React.memo'd — pure focus changes (focusedCell is a useRef)
  //      don't invalidate its props, so React-rendered className updates don't reach BaseCell
  //      on focus changes alone. The keyboard handler's mousedown / arrow / tab handlers all
  //      route through this so chrome stays in sync regardless of React commit timing.
  //
  // Skipped when:
  //   - cellSelectionMode is 'none' (matches getCellRenderFlags suppression rule)
  //   - virtualizationEnabled is true (the pool renderer's own applyFocus owns chrome there;
  //     querySelector here may target the wrong slot DOM during pool advances because
  //     data-row-index lags slotAssignmentsRef by one React commit)
  //
  // **Imperative-vs-React synchronization rule**: for non-virtualized grids, both the imperative
  // writer (this function) and the React-rendered class-list assembly in
  // `BaseCell.tsx` write `gf-cell-focused`. Imperative runs first
  // (synchronously inside the `focusVersion`-bump useEffect in `Grid.tsx`); React
  // commits next with an identical class string. The imperative writer is a
  // **latency optimization**, not the sole authority. For virtualized grids, the
  // pool renderer's `applyFocus` is the sole authority and React does not commit
  // pool cells on focus change. **`aria-selected` mirroring is REQUIRED** in any
  // imperative writer (ARIA grid pattern); see the rule above.
  const applyFocusClass = useCallback(
    (rowIndex: number, columnId: string) => {
      if (cellSelectionMode === 'none' || virtualizationEnabled === true) return;
      // Ensure the column
      // window covers the target before the DOM query. On Path 2 (`virtualizationEnabled
      // === true`) the early-return above already fired, so this site only runs for
      // Path 3 / Path 4 (`virtualizationEnabled === false`) — the call is added for
      // forward compatibility with Path 3's eventual column-virt activation.
      ensureColumnWindowCoversCellSafe(rowIndex, columnId);
      const root = containerRef.current;
      if (!root) return;
      const host = root.querySelector(
        `[data-row-index="${rowIndex}"][data-column-id="${columnId}"]`
      ) as HTMLElement | null;
      if (!host) return;
      const el = host.querySelector('.gf-cell') as HTMLElement | null;
      if (!el) return;
      const previouslyFocused = root.querySelectorAll('.gf-cell.gf-cell-focused');
      for (let i = 0; i < previouslyFocused.length; i++) {
        if (previouslyFocused[i] !== el) {
          previouslyFocused[i].classList.remove('gf-cell-focused');
        }
      }
      el.classList.add('gf-cell-focused');
      // ARIA grid pattern: mirror the imperative focus-class update with `aria-selected` on
      // the gridcell, which is the inner `.gf-cell` (the element that takes focus).
      // The row renderers are React.memo'd against pure focus changes, so the React-rendered
      // `aria-selected` value would otherwise stay stale on the previously-focused cell. We
      // walk all gridcells carrying `[aria-selected="true"]`, set them to `false` (except the
      // new target), then set the new target to `true`. Only runs when `cellSelectionMode`
      // is enabled — we've already early-returned when 'none'.
      const previouslySelectedCells = root.querySelectorAll(
        '[role="gridcell"][aria-selected="true"]'
      );
      for (let i = 0; i < previouslySelectedCells.length; i++) {
        if (previouslySelectedCells[i] !== el) {
          previouslySelectedCells[i].setAttribute('aria-selected', 'false');
        }
      }
      el.setAttribute('aria-selected', 'true');
    },
    [cellSelectionMode, virtualizationEnabled, containerRef, ensureColumnWindowCoversCellSafe]
  );

  // Read `engineState` through a ref. Depending on the object itself gave
  // `focusCellDom` — and `onFocusCell`, passed to every cell — a new identity on every
  // grid render, so each range-drag step re-rendered every pooled cell.
  const engineStateRef = useRef(engineState);
  engineStateRef.current = engineState;

  // Counts the times focus left the grid for another element. A cell focus that
  // is deferred (an animation frame, a retry) reads the count when it is scheduled and does
  // nothing if it changed: a Tab that moved focus out of the grid (`tabExitsGrid`), or any other
  // move away, wins over a cell focus scheduled before it. One listener on the container, in the
  // capture phase so a widget in a cell that stops `focusout` propagation cannot hide the move.
  // Only a move to an element OUTSIDE the grid counts: focus that was already outside, e.g.
  // `ref.focus()` from a toolbar or a dialog, fires no `focusout` here, so the cell still gets it
  // (as on `dev`); an editor input that unmounts (Ctrl+Z, cancel) blurs to nowhere, which does not
  // count either, so the cell takes focus back.
  const focusExitCountRef = useRef(0);
  useEffect(() => {
    const root = containerRef.current;
    if (!root) return;
    const onFocusOut = (e: FocusEvent) => {
      // A blur to nowhere has no `relatedTarget` in browsers; jsdom reports the document or
      // `body`. Neither is a move to another control.
      // The grid's own portal (context menu via Shift+F10, popovers) is part of the grid, as in
      // `focusOutsideGrid` and the document keydown filter.
      const next = e.relatedTarget as Node | null;
      const doc = root.ownerDocument;
      if (
        next &&
        next !== doc &&
        next !== doc.body &&
        !root.contains(next) &&
        (next as Element).closest?.('[data-gf-portal-root]') == null
      ) {
        focusExitCountRef.current += 1;
      }
    };
    root.addEventListener('focusout', onFocusOut, true);
    return () => root.removeEventListener('focusout', onFocusOut, true);
    // ponytail: the container element is assumed stable (Grid.tsx always renders it); if it ever remounts, key this effect on the element so the listener re-attaches.
  }, [containerRef]);
  /** The current exit count; pass it as `focusCellDom`'s `exitCount` when deferring the call. */
  const getFocusExitCount = useCallback(() => focusExitCountRef.current, []);

  const focusCellDom = useCallback(
    (
      rowIndex: number,
      columnId: string,
      opts?: { editCancelled?: boolean; exitCount?: number }
    ) => {
      // A caller that deferred this call passes the count it read when it
      // scheduled it; focus that left the grid since then wins. Checked in each frame below.
      const exitCount = opts?.exitCount ?? focusExitCountRef.current;
      const leftGrid = () => focusExitCountRef.current !== exitCount;
      const isPostCommitNavigateTarget = (() => {
        const t = commitNavigateDomFocusTargetRef.current;
        return t?.rowIndex === rowIndex && t?.columnId === columnId;
      })();
      // The guard below exists so focus is not yanked out of a LIVE editor. After
      // Escape, `engineState.editingCell` still names the cancelled cell until React re-renders,
      // so the restore call from `afterCancelEdit` matched the guard and was a no-op — the
      // editor input then unmounted and focus fell to `document.body`. The caller knows the
      // edit is cancelled; treat it as not editing.
      const editing = opts?.editCancelled
        ? null
        : engineStateRef.current.editingCell;

      if (
        editing &&
        editing.rowIndex === rowIndex &&
        editing.columnId === columnId &&
        !isPostCommitNavigateTarget
      ) {
        return;
      }
      // Bring the target column into the rendered window BEFORE the DOM query. When the column
      // was out-of-window this mutates `scrollLeft` synchronously and bumps
      // the React snapshot; the host won't be in the DOM until the next React
      // commit lands. The existing rAF-guarded `safeFocus(el)` at the bottom
      // of this function covers the commit-gap for the focus call. The
      // synchronous host lookup below may fail in this case — when it does,
      // we defer the whole DOM-dependent body to the next animation frame so
      // the freshly-rendered host can be looked up there.
      ensureColumnWindowCoversCellSafe(rowIndex, columnId);
      const queryHostAndCell = (): { host: HTMLElement; el: HTMLElement } | null => {
        const h = containerRef.current?.querySelector(
          `[data-row-index="${rowIndex}"][data-column-id="${columnId}"]`
        ) as HTMLElement | null;
        if (!h) return null;
        const e = h.querySelector('.gf-cell') as HTMLElement | null;
        if (!e) return null;
        return { host: h, el: e };
      };
      const hostCell = queryHostAndCell();
      if (!hostCell) {
        // Host not in DOM yet — likely because `ensureColumnWindowCoversCell`
        // just expanded the column window and the new render hasn't committed.
        // Retry on the next frame. If still missing (e.g., row also virtualized
        // out and outside the row pool), the retry no-ops gracefully.
        if (typeof requestAnimationFrame !== 'undefined') {
          requestAnimationFrame(() => {
            if (leftGrid()) return;
            const retry = queryHostAndCell();
            if (!retry) return;
            const { el } = retry;
            programmaticFocusActiveRef.current = true;
            try {
              el.focus({ preventScroll: true });
            } finally {
              programmaticFocusActiveRef.current = false;
            }
            applyFocusClass(rowIndex, columnId);
          });
        }
        return;
      }
      const { host, el } = hostCell;

      // All .focus() calls below run inside this guard. .focus() dispatches the
      // focus event synchronously, so the cell's onFocus handler runs while
      // programmaticFocusActiveRef is true and can skip its engine round-trip.
      const safeFocus = (node: HTMLElement, cell: HTMLElement = el): void => {
        // A consumer control inside a custom renderCell cell (an input, a button) keeps the focus
        // the user's click gave it: the shell is focusable, and taking focus back to
        // it would make the control unusable (typing stays with the control). The same for a
        // control next to `renderDefaultCell` content (`gf-cell-app-content`), but not the grid's own
        // read-view checkbox inside that content: it is treated as in a plain cell.
        const active = typeof document !== 'undefined' ? document.activeElement : null;
        const appOwned =
          cell.classList.contains('gf-cell-custom') ||
          (cell.classList.contains('gf-cell-app-content') &&
            !active?.classList.contains('gf-cell-boolean-checkbox'));
        if (appOwned && active && active !== cell && cell.contains(active)) {
          return;
        }
        programmaticFocusActiveRef.current = true;
        try {
          node.focus({ preventScroll: true });
        } finally {
          programmaticFocusActiveRef.current = false;
        }
      };

      const tryFocusInlineInput = (): boolean => {
        // `select` too: a developer's dropdown editor is the editor on the next row.
        const candidates = host.querySelectorAll('input, textarea, select');
        for (let i = 0; i < candidates.length; i++) {
          const node = candidates[i] as HTMLInputElement;
          if (node.classList.contains('gf-selection-checkbox')) continue;
          if (node.type === 'checkbox') continue;
          safeFocus(node);
          return true;
        }
        const dateInput = host.querySelector(
          '.gf-datepicker-input'
        ) as HTMLInputElement | null;
        if (dateInput) {
          safeFocus(dateInput);
          return true;
        }
        return false;
      };

      if (isPostCommitNavigateTarget) {
        if (tryFocusInlineInput()) {
          setFocusVersion((v) => v + 1);
          return;
        }
        const runRetry = () => {
          if (leftGrid()) return;
          if (tryFocusInlineInput()) {
            setFocusVersion((v) => v + 1);
          }
        };
        if (typeof requestAnimationFrame !== 'undefined') {
          requestAnimationFrame(runRetry);
        } else {
          runRetry();
        }
      }

      if (
        virtualizationEnabled === true &&
        editing?.rowIndex === rowIndex &&
        editing?.columnId === columnId
      ) {
        if (tryFocusInlineInput()) {
          setFocusVersion((v) => v + 1);
          return;
        }
      }

      applyFocusClass(rowIndex, columnId);

      // Look the cell up again when the frame runs. Closing an editor can replace
      // the cell element (a custom renderCell cell is a different element in edit mode), and a
      // detached element cannot take focus, which dropped it to the page body.
      const runFocus = () => {
        const hit = queryHostAndCell();
        const current = hit?.el ?? el;
        // The guard at the top runs when the call is made, not when the frame runs. The second
        // click of a double-click schedules this frame, then the double-click opens the editor
        // and the editor takes focus: leave focus in that editor. An editor that took no focus
        // (nothing focusable in it) still gets the cell, so focus never falls to the page body.
        // A cancelled edit is not editing here either (see the guard at the top).
        const nowEditing = opts?.editCancelled ? null : engineStateRef.current.editingCell;
        const active = typeof document !== 'undefined' ? document.activeElement : null;
        if (
          nowEditing?.rowIndex === rowIndex &&
          nowEditing.columnId === columnId &&
          active &&
          (hit?.host ?? current).contains(active)
        ) {
          return;
        }
        safeFocus(current, current);
      };
      if (typeof requestAnimationFrame !== 'undefined') {
        requestAnimationFrame(() => {
          if (leftGrid()) return;
          runFocus();
        });
      } else {
        runFocus();
      }
    },
    [virtualizationEnabled, containerRef, setFocusVersion, programmaticFocusActiveRef, applyFocusClass, ensureColumnWindowCoversCellSafe]
  );

  const focusCellDomAfterCommit = useCallback(
    (rowIndex: number, columnId: string, opts?: { exitCount?: number }) => {
      commitNavigateDomFocusTargetRef.current = { rowIndex, columnId };
      focusCellDom(rowIndex, columnId, opts);
      if (typeof requestAnimationFrame !== 'undefined') {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            commitNavigateDomFocusTargetRef.current = null;
          });
        });
      } else {
        commitNavigateDomFocusTargetRef.current = null;
      }
    },
    [focusCellDom]
  );

  /** Reveal the cell in the horizontal scroll viewport (nearest visibility).
   *  - Pinned cells are always visible — returns immediately without scrolling.
   *  - Center cells: the effective visible window is inset by the sticky band widths so a cell
   *    hiding behind a pinned column is correctly detected and scrolled into view. */
  const revealCellHorizontallyInScrollViewport = useCallback(
    (rowIndex: number, columnId: string) => {
      const scrollEl = scrollableRef.current;
      if (!scrollEl) return;

      // Pinned cells are always on screen; no horizontal scroll is ever needed.
      const { leftPinnedIds, rightPinnedIds, leftPaneWidth, rightPaneWidth } =
        pinnedLayoutRef.current;
      if (leftPinnedIds.has(columnId) || rightPinnedIds.has(columnId)) return;

      // Ensure the column is in the rendered window before reading its
      // `getBoundingClientRect()`. When the column was out-of-window the call
      // mutates `scrollLeft` synchronously to a position where the column
      // becomes visible — which IS the reveal we'd otherwise compute below.
      // When the column is already in-window (or virtualization is disabled),
      // the call is a no-op and the existing rect-driven math runs unchanged.
      ensureColumnWindowCoversCellSafe(rowIndex, columnId);

      const cellEl = containerRef.current?.querySelector(
        `[data-row-index="${rowIndex}"][data-column-id="${columnId}"]`
      ) as HTMLElement | null;
      if (!cellEl) return;
      if (!scrollEl.contains(cellEl)) return;

      const containerRect = scrollEl.getBoundingClientRect();
      const cellRect = cellEl.getBoundingClientRect();
      const cellLeftInContent = scrollEl.scrollLeft + (cellRect.left - containerRect.left);
      const cellRightInContent = cellLeftInContent + cellRect.width;

      // The visible window for center columns is narrowed by the sticky band widths: the left
      // band overlays the left edge of the viewport and the right band overlays the right edge.
      const viewportLeft  = scrollEl.scrollLeft + leftPaneWidth;
      const viewportRight = scrollEl.scrollLeft + scrollEl.clientWidth - rightPaneWidth;

      if (cellLeftInContent < viewportLeft) {
        scrollEl.scrollLeft = cellLeftInContent - leftPaneWidth;
      } else if (cellRightInContent > viewportRight) {
        scrollEl.scrollLeft = cellRightInContent - scrollEl.clientWidth + rightPaneWidth;
      }
    },
    [containerRef, scrollableRef, ensureColumnWindowCoversCellSafe]
  );

  return {
    focusCellDom,
    focusCellDomAfterCommit,
    getFocusExitCount,
    applyFocusClass,
    pinnedLayoutRef,
    revealCellHorizontallyInScrollViewport,
  };
}
