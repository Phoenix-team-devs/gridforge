import { useMemo } from 'react';
import type React from 'react';
import {
  useGridKeyboard,
  canEditCell,
  getColumnId,
} from '@gridforge/react-core';
// Internal cross-package helper — deep-imported.
import { createRevealAndFocusAfterNavigate } from '@gridforge/react-core/engine/imperative';
import type {
  GridKeyboardContext,
  GridEngineState,
  GridEngineCommands,
  GridConfig,
  GridColumn,
  NormalizedSelection,
} from '@gridforge/react-core';
// `MutationDispatcher` is internal cross-package contract — deep-imported.
// The top-level barrel intentionally
// does NOT re-export it to keep the public surface narrow.
import type { MutationDispatcher } from '@gridforge/react-core/engine/mutationDispatcher';
import { gridMessages } from '../a11y/gridMessages';
import type { AnnounceOptions } from '../a11y/useGridStatus';

interface UseKeyboardContextOptions {
  engineState: GridEngineState;
  engineCommands: GridEngineCommands;
  unifiedNavColumnIds: string[];
  rowCount: number;
  config: GridConfig<any>;
  isCellEditableProp: ((rowIndex: number, columnId: string, rowRef?: any) => boolean) | undefined;
  getCellValue: (rowIndex: number, columnId: string) => any;
  onCellChange: (rowIndex: number, columnId: string, value: any, rowRef: any) => void;
  rows: number | readonly any[];
  isVirtualized: boolean;
  handleScrollToCell: (
    rowIndex: number,
    columnId: string,
    options?: { align?: 'auto' | 'start' | 'end' | 'center' }
  ) => void;
  focusCellDom: (
    rowIndex: number,
    columnId: string,
    opts?: { editCancelled?: boolean; exitCount?: number }
  ) => void;
  /**
   * How many times focus has left the grid (`useCellFocusManager`). Read when a
   * cell focus is deferred, so a Tab out of the grid before the frame runs wins. Optional for
   * fixtures (no guard).
   */
  getFocusExitCount?: () => number;
  handleCopy: () => void;
  handleCut: () => void;
  handlePaste: () => void;
  /**
   * Routes `(ctrl||meta)+z` (no shift) outside of an active edit session to
   * the undo middleware. The mid-edit
   * guard lives in the engine's keyboard handler — by the time `handleUndo`
   * is invoked, the grid is NOT in an active edit session. Optional; when
   * omitted (or when `config.undoRedo?.enabled === false`), the keyboard
   * binding is a `preventDefault`-then-no-op. The render layer is expected
   * to perform focus restoration on the just-undone mutation's first tuple
   * inside `handleUndo`.
   */
  handleUndo?: () => void;
  /**
   * Routes `(ctrl||meta)+shift+z` to the redo middleware. Optional; when
   * omitted (or when `config.undoRedo?.enabled === false`), the keyboard
   * binding is a `preventDefault`-then-no-op.
   */
  handleRedo?: () => void;
  /**
   * MutationDispatcher reference, threaded into `GridKeyboardContext.dispatcher`
   * so the engine's Space-on-boolean handler can build a `cell-edit`
   * `GridMutation` and dispatch through the seam — making the toggle
   * undoable. Optional for backward compatibility with consumers of
   * this hook that do not have a Grid-level dispatcher (the engine handler
   * falls back to direct `onCellChange` + `addChangedCell` when omitted).
   */
  mutationDispatcher?: MutationDispatcher;
  setFocusVersion: React.Dispatch<React.SetStateAction<number>>;
  effectiveSelectionConfig: NormalizedSelection;
  editActivationSourceRef: React.MutableRefObject<'pointer' | 'keyboard' | 'typing' | null>;
  editStartKeyRef?: React.MutableRefObject<{ key: string; rowIndex: number; columnId: string } | null>;
  enhancedColumns: GridColumn<any>[];
  /** Scrolls cell into view only if fully outside the viewport; no-op for partially-visible cells. */
  scrollCellIntoViewIfHidden: (rowIndex: number, columnId: string) => void;
  /**
   * Ref that is true during (and briefly after) a commit+navigate scroll. When set,
   * afterKeyWhileEditing skips its rAF scroll so it cannot undo the commit-navigate scroll.
   */
  isCommitNavigateScrollRef: React.MutableRefObject<boolean>;
  /**
   * Column ID of the row-selection checkbox column. Forwarded to GridKeyboardContext so
   * the engine handler can apply system-column behavior (Enter does not start edit;
   * Space toggles row selection; Backspace/Delete are no-ops on this column).
   */
  rowSelectionCheckboxColumnId?: string;
  /**
   * Ref to the outer grid container DOM element. Used by `getViewportRowCount` to
   * measure viewport height + read the active `--gf-row-height` CSS variable for
   * `PageUp` / `PageDown` step calculation.
   */
  containerRef: React.RefObject<HTMLElement | null>;
  /**
   * Optional: keyboard column resize step. Wired to `useColumnPipeline.onColumnResizeStep`.
   */
  onColumnResizeStep?: (columnId: string, direction: 'increase' | 'decrease') => void;
  /**
   * Screen-reader announcement channel. Used to announce edit start
   * (keyboard-source only — typing-source suppresses to avoid interrupting input)
   * and edit cancel. Optional with a no-op default so unit-test fixtures that
   * consume this hook directly don't need to thread the channel.
   */
  announce?: (message: string, options?: AnnounceOptions) => void;
  /**
   * Resolves a column ID to its display name for announcements (falls back to the
   * column ID when the header is a render function).
   */
  getColumnDisplayName?: (columnId: string) => string;
  /**
   * Canonical DISPLAY → RAW row-index translation helper. The engine keyboard handler calls `ctx.getCellValue` /
   * `ctx.getRowRef` / `ctx.isCellEditable` / `ctx.onCellChange` with the
   * engine's DISPLAY-canonical `rowIndex`; this hook wraps each at the
   * engine/consumer boundary so the unwrapped consumer callbacks receive
   * RAW canonical. Optional — when absent (legacy fixtures), the
   * identity passthrough is used; correct under no-filter/no-sort.
   */
  displayRowIndexToRaw?: (displayIdx: number) => number;
  /** `Ctrl/Cmd+D` keyboard fill down. See `GridKeyboardContext.onFillDown`. */
  onFillDown?: () => void;
  /** `Ctrl/Cmd+Enter` fill the selection. See `GridKeyboardContext.onFillSelection`. */
  onFillSelection?: () => boolean;
  /**
   * `Shift+F10` / `ContextMenu` key opens the cell menu. Undefined when the menu
   * is disabled or has no items. See `GridKeyboardContext.onOpenContextMenu`.
   */
  onOpenContextMenu?: (rowIndex: number, columnId: string) => void;
  /** The cell range Shift-extend (`@gridforge/react-pro`). See `GridKeyboardContext.onExtendCellRange`. */
  onExtendCellRange?: GridKeyboardContext['onExtendCellRange'];
}

// The common elements the browser makes a Tab stop by default, not only form controls
// (not covered: `audio[controls]`, `video[controls]`, `area[href]`, focusable scroll containers).
const TAB_STOP_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), ' +
  'textarea:not([disabled]), iframe, summary, ' +
  '[contenteditable]:not([contenteditable="false"]), [tabindex]';

const isTabStop = (el: HTMLElement): boolean =>
  // An explicit `tabindex` decides; otherwise the element's own default (a `contenteditable`
  // element is a stop even where `tabIndex` reads -1, as in jsdom).
  el.hasAttribute('tabindex')
    ? el.tabIndex >= 0
    : el.tabIndex >= 0 || el.matches('[contenteditable]:not([contenteditable="false"])');

/**
 * The modal dialog around `el`, if any. `:modal` throws a SyntaxError where the
 * browser does not know it (Chrome < 105, Safari < 15.6, Firefox < 103); there only
 * `aria-modal="true"` is a scope.
 */
function closestModal(el: Element): Element | null {
  try {
    return el.closest('dialog:modal, [aria-modal="true"]');
  } catch {
    return el.closest('[aria-modal="true"]');
  }
}

/**
 * The header Tab stops of the grid in walk order: header row before filter row, then visual
 * column. This is the order Tab walks them going in (`Grid.tsx`, found-074 / found-253), so
 * Shift+Tab from the first body cell uses it too (found-hsn-325). `container.querySelectorAll`
 * is in DOM order, which puts each pinned pane's body right after its own filter row.
 */
export function headerTabStops(container: HTMLElement, columnIds: string[]): HTMLElement[] {
  const isHeaderStop = (el: Element) =>
    !el.closest('.gf-cell') && !el.closest('[data-row-index]') && el.closest('[data-column-id]') != null;
  const rank = (el: Element) =>
    (el.closest('.gf-floating-filter-row') ? 1 : 0) * 1_000_000 +
    columnIds.indexOf(el.closest('[data-column-id]')?.getAttribute('data-column-id') ?? '');
  // `tabIndex >= 0`: the browser skips tabindex="-1" controls (e.g. the date filter's picker icon button).
  return Array.from(
    container.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )
  )
    .filter((el) => el.tabIndex >= 0 && isHeaderStop(el))
    .map((el, dom) => ({ el, dom, rank: rank(el) }))
    .sort((a, b) => a.rank - b.rank || a.dom - b.dom)
    .map((s) => s.el);
}

/**
 * Every cell is a Tab stop, so at the grid edge the browser's own Tab would land
 * on another cell. Moves focus to the page's next (or, with `shift`, previous) focusable
 * element outside `containerEl`. Returns `true` when the key must be kept: focus moved out,
 * or the browser's next stop would still be a cell. Also used by the edit path, where Tab at
 * the edge commits and then leaves the grid.
 *
 * Inside a modal dialog (`<dialog>` opened with `showModal()`, or
 * `aria-modal="true"`) only stops in that dialog count. A non-modal `<dialog open>` is part of
 * the page and is not a scope. With no stop that way inside an `aria-modal` element the key is
 * kept (focus stays in the grid), because `aria-modal` does not make the page behind inert and
 * the browser's own Tab could go there. A real modal `<dialog>` makes the page inert, so it
 * falls through to the same rule as the page below (the browser's Tab cannot reach behind it).
 *
 * With nothing that way outside a dialog the key is kept only when the browser's next stop is
 * still a cell; this keeps today's behaviour.
 */
export function focusOutsideGrid(
  containerEl: HTMLElement,
  shift: boolean,
  columnIds?: string[]
): boolean {
  const doc = containerEl.ownerDocument;
  // Backwards, the stops before the first body cell are the header controls: the mirror of
  // forward Tab entering through them. Only when the grid has none does Shift+Tab leave the grid.
  if (shift && columnIds) {
    const stops = headerTabStops(containerEl, columnIds);
    const last = stops[stops.length - 1];
    if (last) {
      last.focus();
      if (doc.activeElement === last) return true;
    }
  }
  const dialog = closestModal(containerEl);
  const stops = Array.from((dialog ?? doc).querySelectorAll<HTMLElement>(TAB_STOP_SELECTOR)).filter(
    isTabStop
  );
  const outside = stops.filter(
    (el) => !containerEl.contains(el) && el.closest('[data-gf-portal-root]') == null
  );
  const after = (el: HTMLElement) =>
    (containerEl.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
  const candidates = shift ? outside.filter((el) => !after(el)).reverse() : outside.filter(after);
  // A hidden element does not take focus; try the next one.
  if (
    candidates.some((el) => {
      el.focus();
      return doc.activeElement === el;
    })
  ) {
    return true;
  }
  if (dialog?.matches('[aria-modal="true"]')) return true;
  // Nothing on the page that way. If the browser's next stop is still a cell, keep
  // the key (the cell stays); otherwise let the browser take focus out of the page.
  const from = doc.activeElement;
  if (!(from instanceof HTMLElement) || !containerEl.contains(from)) return false;
  const inner = stops.filter((el) => containerEl.contains(el));
  const i = inner.indexOf(from);
  return shift ? i > 0 : i !== -1 && i < inner.length - 1;
}

const NOOP_ANNOUNCE: NonNullable<UseKeyboardContextOptions['announce']> = () => {};
const FALLBACK_COLUMN_DISPLAY_NAME: NonNullable<UseKeyboardContextOptions['getColumnDisplayName']> = (
  id
) => id;

export function useKeyboardContext({
  engineState,
  engineCommands,
  unifiedNavColumnIds,
  rowCount,
  config,
  isCellEditableProp,
  getCellValue,
  onCellChange,
  rows,
  isVirtualized,
  handleScrollToCell,
  focusCellDom,
  getFocusExitCount,
  handleCopy,
  handleCut,
  handlePaste,
  handleUndo,
  handleRedo,
  mutationDispatcher,
  setFocusVersion,
  effectiveSelectionConfig,
  editActivationSourceRef,
  editStartKeyRef,
  enhancedColumns,
  scrollCellIntoViewIfHidden,
  isCommitNavigateScrollRef,
  rowSelectionCheckboxColumnId,
  containerRef,
  onColumnResizeStep,
  announce = NOOP_ANNOUNCE,
  getColumnDisplayName = FALLBACK_COLUMN_DISPLAY_NAME,
  displayRowIndexToRaw,
  onFillDown,
  onFillSelection,
  onOpenContextMenu,
  onExtendCellRange,
}: UseKeyboardContextOptions) {
  // Function-entry translation: wrap consumer-facing
  // callbacks once at the engine/consumer boundary so every engine site
  // (keyboard.ts:372, 412, 476, 493, 444 — edit-start value capture +
  // Space-on-boolean dispatch; cellInteractions equivalents elsewhere)
  // sees the canonical DISPLAY → RAW translation. Identity passthrough
  // when no map is supplied (legacy fixtures, no-filter/no-sort case).
  const toRaw = useMemo(
    () =>
      displayRowIndexToRaw
        ? displayRowIndexToRaw
        : (displayIdx: number) => displayIdx,
    [displayRowIndexToRaw]
  );
  const keyboardContext: GridKeyboardContext = useMemo(
    () => ({
      state: engineState,
      commands: engineCommands,
      // Use unified column order (left-pinned → center → right-pinned) so that colIdx
      // values passed into navigate/navigateByEnter/navigateByTab are indices into the
      // same visual sequence that useGridNavigation now operates on.
      getColumnIndex: (columnId: string) =>
        unifiedNavColumnIds.indexOf(columnId),
      getColumnIdByIndex: (colIdx: number) =>
        unifiedNavColumnIds[colIdx] ?? `col-${colIdx}`,
      rowCount,
      // Function-entry translation: the engine calls
      // `ctx.isCellEditable(rowIndex, …)` where `rowIndex` is DISPLAY; the
      // consumer's `isCellEditableProp` expects RAW. The
      // `rowRef` argument flows through unchanged — engine handlers
      // already constructed `rowRef` via `ctx.getRowRef(rowIndex)` (also
      // wrapped below).
      isCellEditable: (rowIndex, columnId, rowRef) =>
        canEditCell(config, isCellEditableProp, toRaw(rowIndex), columnId, rowRef),
      // Wrap `getCellValue` so engine edit-start value capture
      // (keyboard.ts:372, 412, 476, 493) seeds the editor buffer with the
      // RAW record's current value.
      getCellValue: (rowIndex: number, columnId: string) =>
        getCellValue(toRaw(rowIndex), columnId),
      getColumnFormatType: (columnId: string) => {
        const col = enhancedColumns.find((c, idx) => getColumnId(c, idx) === columnId);
        return ((col as any)?.meta?.format?.type as string | undefined) ?? undefined;
      },
      // Wrap `onCellChange` so the engine's Space-on-boolean
      // direct-commit dispatch (keyboard.ts:444) emits RAW `rowIndex` to
      // the consumer.
      onCellChange: (rowIndex: number, columnId: string, value: any, rowRef: any) =>
        onCellChange(toRaw(rowIndex), columnId, value, rowRef),
      // Wrap `getRowRef` so engine sites that compute
      // `isCellEditable(rowIndex, columnId, rowRef)` pass a RAW-indexed
      // record to the consumer's predicate.
      getRowRef: (rowIndex) => {
        const rawIndex = toRaw(rowIndex);
        return typeof rows === 'number' ? undefined : (rows as readonly any[])[rawIndex];
      },
      // On a virtualized grid the reveal focuses the cell on the next frame; the
      // exit count is read now, at the key, so a Tab out of the grid in between wins.
      afterNavigate: (newRow: number, newColId: string) => {
        const exitCount = getFocusExitCount?.();
        createRevealAndFocusAfterNavigate(
          {
            scrollToCell: handleScrollToCell,
            focusRenderedCell: (r, c) => focusCellDom(r, c, { exitCount }),
          },
          isVirtualized
        )(newRow, newColId);
      },
      // When the consumer
      // disables a clipboard action via `config.clipboard.<action>.enabled: false`, the
      // keyboard handler is undefined, making the hotkey a no-op. Composes with the
      // tier-violation layer: the violation only fires when the action runs.
      onCopy: config?.clipboard?.copy?.enabled === false ? undefined : handleCopy,
      onCut: config?.clipboard?.cut?.enabled === false ? undefined : handleCut,
      onPaste: config?.clipboard?.paste?.enabled === false ? undefined : handlePaste,
      // Mirror the
      // clipboard opt-out shape. When `config.undoRedo.enabled === false`, the
      // keyboard handler still calls `preventDefault` (so native browser Cmd+Z is
      // suppressed inside the grid) but does no further work.
      onUndo: config?.undoRedo?.enabled === false ? undefined : handleUndo,
      onRedo: config?.undoRedo?.enabled === false ? undefined : handleRedo,
      // Thread the dispatcher into the engine's keyboard context so the
      // Space-on-boolean handler can build and dispatch a `cell-edit`
      // `GridMutation` (making the toggle undoable). The dispatcher is passed
      // unconditionally — the `config.undoRedo.enabled === false` opt-out is
      // honored at the public ref-method / undo-keyboard-binding surface
      // (`dispatchMutation` is NOT structurally
      // short-circuited in opt-out mode; the stack just stays user-inert
      // because the public ref/keyboard wrappers no-op).
      dispatcher: mutationDispatcher,
      afterStartEditWithKey: (
        rowIndex: number,
        columnId: string,
        source: 'typing' | 'keyboard',
        key?: string
      ) => {
        editActivationSourceRef.current = source;
        if (editStartKeyRef) editStartKeyRef.current = key ? { key, rowIndex, columnId } : null;
        // Reveal editing cell only if fully outside the viewport.
        // focus({ preventScroll: true }) suppresses browser auto-scroll; we reveal
        // explicitly. Partially-visible cells are left in place per product decision.
        scrollCellIntoViewIfHidden(rowIndex, columnId);
        // Announce only the keyboard source — for `'typing'` the user has already
        // begun typing the value, and an announcement would interrupt mid-input.
        if (source === 'keyboard') {
          announce(gridMessages.editStarted(getColumnDisplayName(columnId), rowIndex));
        }
      },
      afterCancelEdit: (rowIndex: number, columnId: string) => {
        // Restore DOM focus to the originating cell after Esc cancel — without this, the
        // editor input's removal drops focus to `document.body` and subsequent keyboard
        // navigation is broken.
        // WCAG 2.4.3 (Focus Order, Level A).
        focusCellDom(rowIndex, columnId, { editCancelled: true });
        announce(gridMessages.editCancelled());
      },
      afterKeyWhileEditing: (rowIndex: number, columnId: string) => {
        // Reveal editing cell on every keypress while editing (Paths 5 & 6).
        // align:'auto': vertical scrolls only when row is out of view; horizontal reveal
        // has its own in-view check. Both axes are idempotent — no-op when already visible.
        //
        // Skip if a commit+navigate scroll is in progress: the Enter commit queues this rAF
        // for the OLD editing row, but the commit+navigate scroll fires synchronously before
        // the rAF runs. Without the guard the rAF undoes the commit-navigate scroll.
        const scrollOpts = { align: 'auto' as const };
        if (typeof requestAnimationFrame !== 'undefined') {
          requestAnimationFrame(() => {
            if (isCommitNavigateScrollRef.current) return;
            handleScrollToCell(rowIndex, columnId, scrollOpts);
          });
        } else {
          handleScrollToCell(rowIndex, columnId, scrollOpts);
        }
      },
      requestFocusVersionUpdate: () => setFocusVersion((v) => v + 1),
      isVirtualized,
      editingActivation: config.editing?.activation,
      cancelOnEscape: config.editing?.cancelOnEscape,
      editingClearBehavior: config.editing?.clearBehavior,
      rowSelectionCheckboxColumnId,
      selection: effectiveSelectionConfig,
      // Default on: so Tab / Shift+Tab leave the grid where
      // there is no next cell (WCAG 2.1.2 No Keyboard Trap). Only an explicit `false` keeps
      // focus on that cell (Excel/Sheets convention).
      tabExitsGrid: config?.navigation?.tabExitsGrid !== false,
      // Every cell is a Tab stop, so at the edge the browser's own Tab would land
      // on another cell; move to the page's next focusable element outside the grid instead.
      focusOutsideGrid: (shift: boolean) => {
        const containerEl = containerRef?.current;
        return containerEl ? focusOutsideGrid(containerEl, shift, unifiedNavColumnIds) : false;
      },
      // Keyboard column
      // resize via `Alt+Left/Right` on the focused cell's column. Pointer-target
      // alternative for the narrow drag handle (WCAG 2.5.8 Equivalent exception).
      onColumnResizeStep,
      // Keyboard fill (`Ctrl/Cmd+D`, `Ctrl/Cmd+Enter`) and keyboard context menu
      // (`Shift+F10` / `ContextMenu`). Render-layer actions behind optional engine seams.
      onFillDown,
      onFillSelection,
      onOpenContextMenu,
      onExtendCellRange,
      // PageUp/PageDown step
      // is the viewport's visible row count, density-aware. Compute lazily so the engine
      // reads the active value at keypress time (not a stale memoized value).
      getViewportRowCount: () => {
        const containerEl = containerRef?.current;
        if (!containerEl) return 10;
        // Use the scroll container's clientHeight when available; fall back to the
        // outer container. The engine doesn't care which scroll body it's measuring
        // — both are within the same density-determined row sizing.
        const wrapper = containerEl.querySelector('.gf-table-wrapper') as HTMLElement | null;
        const viewportPx = (wrapper ?? containerEl).clientHeight;
        // Read the active rowHeight from the resolved CSS variable; this honors
        // `config.density`.
        const rowHeightVar = getComputedStyle(containerEl).getPropertyValue('--gf-row-height').trim();
        const rowHeightPx = parseInt(rowHeightVar, 10);
        if (!Number.isFinite(rowHeightPx) || rowHeightPx <= 0 || !Number.isFinite(viewportPx) || viewportPx <= 0) {
          return 10;
        }
        return Math.max(1, Math.floor(viewportPx / rowHeightPx));
      },
    }),
    [
      engineState,
      engineCommands,
      unifiedNavColumnIds,
      rowCount,
      config,
      isCellEditableProp,
      getCellValue,
      onCellChange,
      rows,
      isVirtualized,
      handleScrollToCell,
      focusCellDom,
      getFocusExitCount,
      handleCopy,
      handleCut,
      handlePaste,
      handleUndo,
      handleRedo,
      mutationDispatcher,
      setFocusVersion,
      effectiveSelectionConfig,
      scrollCellIntoViewIfHidden,
      isCommitNavigateScrollRef,
      rowSelectionCheckboxColumnId,
      onColumnResizeStep,
      announce,
      getColumnDisplayName,
      toRaw,
      onFillDown,
      onFillSelection,
      onOpenContextMenu,
      onExtendCellRange,
    ]
  );

  const { onKeyDown } = useGridKeyboard(keyboardContext);

  return { onKeyDown };
}
