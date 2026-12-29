import { useCallback, useMemo, useRef } from 'react';
import type React from 'react';
import {
  useGridInteractions,
} from '@gridforge/react-core';
import type {
  GridEngineState,
  GridEngineCommands,
  GridConfig,
  GridCellInteractionContext,
  NormalizedSelection,
  CellPosition,
} from '@gridforge/react-core';
import { SYNTHETIC_DBLCLICK_MS } from './useInteractionRefs';

interface UseGridEventHandlersOptions {
  engineState: GridEngineState;
  engineCommands: GridEngineCommands;
  getCellValue: (rowIndex: number, columnId: string) => any;
  getRowRef: (rowIndex: number) => any;
  commitEditingCellFromInteraction: (rowIndex: number, columnId: string) => boolean;
  getCanEditCell: (rowIndex: number, columnId: string) => boolean;
  focusCellDom: (rowIndex: number, columnId: string) => void;
  focusCell: (rowIndex: number, columnId: string, colIdx?: number) => void;
  containerRef: React.RefObject<HTMLDivElement | null>;
  lastMouseDownCellRef: React.MutableRefObject<{ rowIndex: number; colIdx: number } | null>;
  /** The cell range pointer gestures (`@gridforge/react-pro`), forwarded by the grid; stable. */
  cellRangePointer: NonNullable<GridCellInteractionContext['cellRangePointer']>;
  editActivationSourceRef: React.MutableRefObject<'pointer' | 'keyboard' | 'typing' | null>;
  editOpenedByInteractionIdRef: React.MutableRefObject<number | null>;
  lastClickForSyntheticDblclickRef: React.MutableRefObject<{
    rowIndex: number;
    columnId: string;
    time: number;
  } | null>;
  /** True between right-click mousedown and contextmenu; used to suppress an interim browser-fired focus event. */
  rightClickInProgressRef: React.MutableRefObject<boolean>;
  effectiveSelectionConfig: NormalizedSelection;
  getFocusedCell: () => CellPosition | null;
  setFocusVersion: React.Dispatch<React.SetStateAction<number>>;
  config: GridConfig<any>;
  editingCell: CellPosition | null;
  /** Called after pointer-activated edit starts; scrolls cell into view only if fully outside viewport. */
  afterStartEdit?: (rowIndex: number, columnId: string) => void;
  /**
   * Same scroll-into-view helper, called by `handleCellFocus` so browser-native focus
   * paths (Tab from a header filter input, Tab from any non-cell focusable, programmatic
   * focus from outside the engine) reveal the cell when it's offscreen. Idempotent
   * (a partly visible cell is left alone after a pointer press, and in a grid without
   * pinned columns; otherwise it is revealed whole).
   * Engine-driven focus paths already scroll via `afterNavigate` and
   * skip `handleCellFocus` via `programmaticFocusActiveRef`, so this never double-fires.
   */
  scrollCellIntoViewIfHidden?: (
    rowIndex: number,
    columnId: string,
    opts?: { whole?: boolean }
  ) => void;
  /** True while focusCellDom is firing a programmatic .focus(); handleCellFocus uses it to skip the engine round-trip. */
  programmaticFocusActiveRef: React.MutableRefObject<boolean>;
  /** Imperatively toggles gf-cell-focused; called by mousedown so chrome moves before click/up fires. */
  applyFocusClass: (rowIndex: number, columnId: string) => void;
}

export function useGridEventHandlers({
  engineState,
  engineCommands,
  getCellValue,
  getRowRef,
  commitEditingCellFromInteraction,
  getCanEditCell,
  focusCellDom,
  focusCell,
  containerRef,
  lastMouseDownCellRef,
  cellRangePointer,
  editActivationSourceRef,
  editOpenedByInteractionIdRef,
  lastClickForSyntheticDblclickRef,
  rightClickInProgressRef,
  effectiveSelectionConfig,
  getFocusedCell,
  setFocusVersion,
  config,
  editingCell,
  afterStartEdit,
  scrollCellIntoViewIfHidden,
  programmaticFocusActiveRef,
  applyFocusClass,
}: UseGridEventHandlersOptions) {
  const cellInteractionContext: GridCellInteractionContext = useMemo(
    () => ({
      state: engineState,
      commands: engineCommands,
      getCellValue,
      getRowRef,
      commitEditingCell: commitEditingCellFromInteraction,
      getLastMouseDown: () => lastMouseDownCellRef.current,
      setLastMouseDown: (cell: { rowIndex: number; colIdx: number } | null) => {
        lastMouseDownCellRef.current = cell;
      },
      onCommitFailed: () => {
        const ec = engineState.editingCell;
        if (!ec) return;
        focusCellDom(ec.rowIndex, ec.columnId);
        const cellEl = containerRef.current?.querySelector(
          `[data-row-index="${ec.rowIndex}"][data-column-id="${ec.columnId}"]`
        );
        // A developer's editor may be a select or textarea, not an input.
        const input = cellEl?.querySelector('input, textarea, select');
        (input as HTMLElement | null)?.focus();
      },
      cellRangePointer,
      selection: effectiveSelectionConfig,
    }),
    [
      engineState,
      engineCommands,
      getCellValue,
      getRowRef,
      focusCellDom,
      commitEditingCellFromInteraction,
      cellRangePointer,
      effectiveSelectionConfig,
    ]
  );

  const { onCellMouseDown: cellMouseDownBehavior, onCellClick: cellClickBehavior, onStartEdit } =
    useGridInteractions(cellInteractionContext);

  const handleStartEdit = useCallback(
    (rowIndex: number, columnId: string, interactionId?: number) => {
      cellRangePointer.cancelPendingStart();
      editActivationSourceRef.current = 'pointer';
      // Store the interaction that opened edit so blur/onCalendarClose from the same interaction can be ignored.
      if (interactionId != null) editOpenedByInteractionIdRef.current = interactionId;
      const getCanEditCellResult = getCanEditCell(rowIndex, columnId);
      if (!getCanEditCellResult) return;
      onStartEdit(rowIndex, columnId);
      afterStartEdit?.(rowIndex, columnId);
    },
    [getCanEditCell, onStartEdit, cellRangePointer, afterStartEdit]
  );

  // True between a mousedown and the end of its task, so the focus event the browser fires for
  // that press is told apart from focus that arrives without a pointer (screen reader, Tab).
  // Set in the capture phase on the grid root: a control inside a cell may stop mousedown (the
  // checkbox cell, a custom renderer), and its focus still comes from the pointer.
  const pointerPressRef = useRef(false);
  const handlePointerPressCapture = useCallback(() => {
    pointerPressRef.current = true;
    setTimeout(() => {
      pointerPressRef.current = false;
    }, 0);
  }, []);

  // DOM wrapper: only call engine behavior after button/target checks. Pass detail so second
  // mousedown of double-click still sets lastMouseDown (click then sees same-cell, dblclick can start edit).
  const handleCellMouseDown = useCallback(
    (rowIndex: number, columnId: string, globalColIdx: number, e: React.MouseEvent) => {
      if (e.button !== 0) {
        // Right-click: arm the suppression ref so a browser-fired focus event between now
        // and the cell's onContextMenu handler does NOT clear an existing range selection.
        // The ref is reset at the top of Grid's handleContextMenuTrigger; the setTimeout
        // is a fallback in case contextmenu never fires (e.g. cell unmounted, no menu wired).
        if (e.button === 2) {
          rightClickInProgressRef.current = true;
          setTimeout(() => {
            rightClickInProgressRef.current = false;
          }, 0);
        }
        return;
      }
      const target = e.target as HTMLElement;
      const inEditingCell =
        !!editingCell && editingCell.rowIndex === rowIndex && editingCell.columnId === columnId;
      const earlyReturnInsideEditor =
        inEditingCell &&
        !!target.closest('input, textarea, [contenteditable], .react-datepicker-wrapper');
      if (earlyReturnInsideEditor) return;
      // A press on the editing cell outside its control (the space around a checkbox) would
      // focus the cell element itself: the editor stays open but no longer has the keyboard.
      // Like a press on the control, it starts no cell gesture: the one-cell range a press
      // schedules would be drawn around the open editor as a second, thin ring.
      if (inEditingCell) {
        // Only on the grid's own boxes: a developer's content (a `renderEditCell` editor, or
        // what it puts around `renderDefaultEditor()`) keeps the default, so its text can be
        // selected. And only when the editor has focus; an editor that took none lets the press
        // focus the cell, so the keyboard never stays outside the grid.
        // The icon prefix is matched with its children: the press lands on the icon's `svg`.
        const onGridBox =
          target.matches('.gf-cell, .gf-cell-boolean-editor, .gf-datepicker-editor, [data-gf-text-editor]') ||
          !!target.closest('.gf-cf-icon-prefix');
        if (onGridBox && target.closest('.gf-cell')?.contains(document.activeElement)) {
          e.preventDefault();
        }
        return;
      }
      cellMouseDownBehavior(
        rowIndex,
        columnId,
        globalColIdx,
        e.detail,
        e.shiftKey,
        e
      );
      // Engine focus is stored in a ref; ensure focus chrome updates on mousedown-driven focus
      // changes even if the gesture turns into a drag and no click fires. With NonVirtualRowRenderer
      // memoized, this React state bump alone won't reach the row tree (engineState reference is
      // stable for pure focus changes) — so we also imperatively move the focus class here.
      // Paint the class on whatever cell the engine actually focused, rather than on the
      // clicked coordinates. `cellMouseDownBehavior` deliberately keeps focus on the anchor
      // when a shift+click extends a cell range, and moves it to the clicked cell in every
      // other case — including a shift+click in the row-checkbox column, which never reaches
      // range logic at all. The previous `if (!e.shiftKey)` guard approximated that by
      // skipping *all* shift-mousedowns, so those non-range shift+clicks stranded the class
      // on the old cell while the browser gave the clicked one native focus: two cells
      // painted with byte-identical chrome. Reading engine truth removes the guesswork.
      setFocusVersion((v) => v + 1);
      const focusedAfterMouseDown = getFocusedCell();
      if (focusedAfterMouseDown) {
        applyFocusClass(focusedAfterMouseDown.rowIndex, focusedAfterMouseDown.columnId);
      }
    },
    [
      cellMouseDownBehavior,
      editingCell,
      applyFocusClass,
      setFocusVersion,
      rightClickInProgressRef,
      getFocusedCell,
    ]
  );

  const handleFocusCell = useCallback(
    (rowIndex: number, columnId: string, globalColIdx: number) => {
      focusCell(rowIndex, columnId, globalColIdx);
      // Engine focus is stored in a ref; ensure render-layer focus chrome updates even when
      // no selection state changes (e.g. cell:'single' / cell:'none').
      setFocusVersion((v) => v + 1);
      focusCellDom(rowIndex, columnId);
    },
    [focusCell, focusCellDom, setFocusVersion]
  );

  /** After body cell click: the range gestures may keep DOM focus on the range anchor; otherwise focus the clicked cell. */
  const handleFocusCellAfterBodyClick = useCallback(
    (
      rowIndex: number,
      columnId: string,
      globalColIdx: number,
      event?: React.MouseEvent
    ) => {
      if (cellRangePointer.focusAfterClick(event?.shiftKey)) return;
      handleFocusCell(rowIndex, columnId, globalColIdx);
    },
    [cellRangePointer, handleFocusCell]
  );

  const handleClearSelectionBeforeEdit = useCallback(() => {
    engineCommands.clearSelection();
  }, [engineCommands]);

  const handleCellClick = useCallback(
    (rowIndex: number, columnId: string, colIdx: number, event?: React.MouseEvent) => {
      const activation = config?.editing?.activation;
      const useSyntheticDblclick =
        Array.isArray(activation) && activation.includes('double-click');
      if (useSyntheticDblclick) {
        const now = Date.now();
        const last = lastClickForSyntheticDblclickRef.current;
        if (
          last &&
          last.rowIndex === rowIndex &&
          last.columnId === columnId &&
          now - last.time < SYNTHETIC_DBLCLICK_MS
        ) {
          handleStartEdit(rowIndex, columnId);
        }
        lastClickForSyntheticDblclickRef.current = { rowIndex, columnId, time: now };
      }
      cellClickBehavior(
        rowIndex,
        columnId,
        colIdx,
        event?.shiftKey,
        !!(event?.ctrlKey || event?.metaKey)
      );
    },
    [cellClickBehavior, config?.editing?.activation, handleStartEdit]
  );

  /** Focus on inner BaseCell: sync engine click/focus state only — never synthetic double-click (avoids focus+click double count). */
  const handleCellFocus = useCallback(
    (
      rowIndex: number,
      columnId: string,
      colIdx: number,
      event?: React.MouseEvent | React.FocusEvent,
      fromPointer?: boolean
    ) => {
      // Skip when this focus event was triggered by focusCellDom's programmatic .focus().
      // Without this guard, queued rAF-scheduled focus calls for stale rows fire after the
      // engine has moved on (e.g. held arrow key) and route back through cellClickBehavior →
      // focusCell, dragging engine state backwards. The engine has already been updated by
      // the keyboard/click handler that triggered the focusCellDom call in the first place.
      if (programmaticFocusActiveRef.current) return;
      // Suppress focus updates during a right-click. Some browsers (Chromium) fire
      // a focus event on a tabIndex=0 div as part of the right-click sequence; without
      // this guard, that interim focus would clear the range before handleContextMenuTrigger
      // can apply the "preserve range when right-click is inside" rule.
      if (rightClickInProgressRef.current) return;
      // When Tab moves DOM focus from a non-cell focusable inside
      // the grid (header filter input, etc.) into the body, focus restoration is
      // handled by the document-level capture-phase keydown listener in `Grid.tsx`,
      // NOT here. By the time this React onFocus runs, the browser-native Tab focus
      // has already set up an auto-scroll for the wrong target — running a redirect
      // here loses the race against virt slot reassignment (cycle-3 diagnosis).
      // The keydown listener `preventDefault()`s the Tab before the browser focuses
      // anything, so the redirect is structurally race-free.
      const shiftKey =
        event && 'shiftKey' in event ? (event as React.MouseEvent).shiftKey : undefined;
      cellClickBehavior(rowIndex, columnId, colIdx, shiftKey, false);
      // When focus enters via the bubble path (e.g. clicking a boolean
      // read-state checkbox, where the checkbox's onChange consumes the click and the
      // cell-level mousedown chrome-update branch in `handleCellMouseDown` doesn't fire
      // its own setFocusVersion+applyFocusClass for the new cell), the engine focus is
      // updated by `cellClickBehavior` but the React render tree never re-renders
      // because `engineState` is a stable reference for pure focus changes (see
      // handleCellMouseDown comment). Mirror the chrome-update pattern from
      // `handleCellMouseDown` here — but only when engine focus actually moved to the
      // announced cell. `cellClickBehavior` early-returns without moving focus in the
      // shift-range-active / shift-range-handled-by-mousedown paths
      // (`cellInteractions.ts:181-183` and `:192-193`); in those cases the focus chrome
      // must stay on the preserved anchor, not jump to the bubble target.
      const focusedAfter = getFocusedCell();
      if (
        focusedAfter != null &&
        focusedAfter.rowIndex === rowIndex &&
        focusedAfter.columnId === columnId
      ) {
        setFocusVersion((v) => v + 1);
        applyFocusClass(rowIndex, columnId);
      }
      // When focus arrives via a path that bypasses the engine
      // (Tab from header filter, Tab from any non-cell focusable, etc.), the engine's
      // `afterNavigate` scroll-reveal hasn't run. Invoke the same scroll helper here
      // so the focused cell is brought into view if it's offscreen. No-op for a wholly
      // visible cell, so mouse clicks on visible cells don't re-scroll.
      // Engine-driven focus skipped via the `programmaticFocusActiveRef` early return
      // above, so no double-scroll. WCAG 2.4.11 (Focus Not Obscured).
      // A cell the pointer pressed is left in place when partly visible; focus that arrives
      // without a pointer press reveals the whole cell, so its focus ring is not cut off.
      scrollCellIntoViewIfHidden?.(rowIndex, columnId, { whole: !(fromPointer || pointerPressRef.current) });
    },
    [
      cellClickBehavior,
      programmaticFocusActiveRef,
      rightClickInProgressRef,
      scrollCellIntoViewIfHidden,
      getFocusedCell,
      setFocusVersion,
      applyFocusClass,
    ]
  );

  return {
    handleStartEdit,
    handlePointerPressCapture,
    handleCellMouseDown,
    handleFocusCell,
    handleFocusCellAfterBodyClick,
    handleClearSelectionBeforeEdit,
    handleCellClick,
    handleCellFocus,
  };
}
