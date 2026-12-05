/**
 * Keyboard orchestration for the grid. Decides what to do on keydown and runs
 * engine commands; DOM effects (scroll, focus) and copy/paste are injected by the render layer.
 */
import type { GridEngineState, GridEngineCommands } from './types';
import type { EditingActivation } from '../types';
import type { NormalizedSelection } from './selectionConfig';
import type { MutationDispatcher, GridMutation } from './mutationDispatcher';
import { classifyBooleanCellValue } from '@gridforge/core';

export type NavigateDirection = 'up' | 'down' | 'left' | 'right';
type ClearBehavior = { backspace: 'none' | 'clear'; delete: 'none' | 'clear' };

/** Context required to route keyboard events. Render layer (Grid) provides DOM/commercial callbacks. */
export interface GridKeyboardContext {
  state: GridEngineState;
  commands: GridEngineCommands;
  /** Resolve column index for the focused column id (for navigate/arrow). */
  getColumnIndex: (columnId: string) => number;
  /** Resolve column id from visible column index (range anchor / Shift+arrow extension). */
  getColumnIdByIndex: (colIdx: number) => string;
  rowCount: number;
  isCellEditable: (rowIndex: number, columnId: string, rowRef?: any) => boolean;
  getCellValue: (rowIndex: number, columnId: string) => any;
  /** Optional lookup for column built-in format type. */
  getColumnFormatType?: (columnId: string) => string | undefined;
  onCellChange: (rowIndex: number, columnId: string, value: any, rowRef?: any) => void;
  getRowRef: (rowIndex: number) => any;
  /** Called after navigation (and optionally after focus move); render layer scrolls + focuses DOM. */
  afterNavigate: (rowIndex: number, columnId: string) => void;
  /**
   * Shift-extend of the cell range under `selection.cell: 'multi'`; absent, Shift+key moves
   * focus like the key (the module owns the range). Must keep a stable identity.
   */
  onExtendCellRange?: (
    from: { rowIndex: number; columnId: string; colIdx: number },
    target:
      | { rowIndex: number; colIdx: number; columnId: string }
      | { direction: NavigateDirection },
    ctx: GridKeyboardContext
  ) => void;
  /** Optional: called when Copy is triggered; render layer performs copy. */
  onCopy?: () => void;
  /** Optional: called when Cut is triggered; render layer performs cut. */
  onCut?: () => void;
  /** Optional: called when Paste is triggered; render layer performs paste. */
  onPaste?: () => void;
  /**
   * Optional: called when `(ctrl||meta)+z` is pressed without an active edit
   * session (the mid-edit guard routes editing-active presses to
   * `commands.cancelEdit()` instead). When `undefined`, the keyboard branch
   * still calls `e.preventDefault()` so native browser undo is suppressed but
   * does no further work (the established clipboard opt-out pattern).
   */
  onUndo?: () => void;
  /**
   * Optional: called when `(ctrl||meta)+shift+z` is pressed. Mirrors `onUndo`
   * for the redo direction. The mid-edit guard is undo-direction
   * only — a redo-while-editing is routed to `onRedo` unconditionally.
   */
  onRedo?: () => void;
  /**
   * Optional MutationDispatcher reference, threaded by the render layer via
   * `useKeyboardContext`. When present, the Space-on-boolean handler builds
   * and dispatches a `kind: 'cell-edit'` `GridMutation` so the toggle enters
   * the undo stack.
   * When undefined (legacy fixtures that construct `GridKeyboardContext`
   * directly without a dispatcher), the handler falls back to the original
   * direct `ctx.onCellChange` + `ctx.commands.addChangedCell` pair so non-Grid
   * consumers of this context are not broken.
   */
  dispatcher?: MutationDispatcher;
  /** Optional: called when a key starts edit so render layer can focus the input.
   * `source` distinguishes a character-key start ('typing') from Enter/Backspace starts ('keyboard'). */
  afterStartEditWithKey?: (
    rowIndex: number,
    columnId: string,
    source: 'typing' | 'keyboard',
    /** The key that opened the edit (passed to a custom editor as `eventKey`). */
    key?: string
  ) => void;
  /**
   * Optional: called after Esc cancels an active edit so the render layer can restore DOM
   * focus to the originating cell. Without this, the editor input's removal causes browser
   * focus to fall to `document.body`, breaking subsequent keyboard navigation. WCAG 2.4.3 (Focus Order, Level A).
   */
  afterCancelEdit?: (rowIndex: number, columnId: string) => void;
  /**
   * Optional: called on every non-Escape keydown while editing so the render layer can
   * ensure the editing cell remains visible (handles Paths 5 & 6: continuing to type in an
   * already-active edit session with or without pinned columns).
   */
  afterKeyWhileEditing?: (rowIndex: number, columnId: string) => void;
  /** Optional: request re-render so focus styling updates. */
  requestFocusVersionUpdate?: () => void;
  /** Virtualization enabled: afterNavigate may need to scroll before focusing. */
  isVirtualized?: boolean;
  /** Editing activation triggers; when omitted or empty, no trigger starts editing (no implicit default). */
  editingActivation?: EditingActivation[];
  /** Whether Escape cancels editing. Defaults to true. */
  cancelOnEscape?: boolean;
  /** Explicit clear-key behavior while not editing. */
  editingClearBehavior?: { backspace?: 'none' | 'clear'; delete?: 'none' | 'clear' };
  /**
   * Optional: column ID of the row-selection checkbox column. When set, the keyboard
   * handler treats this column as a system column:
   *   - Enter on this column does NOT start edit mode (just navigates per
   *     navigateByEnter, which the navigation layer's `isTabStop` predicate causes
   *     to skip the checkbox column itself, finding the next tab-stop column).
   *   - Space on this column toggles row selection (calls `commands.toggleRow` /
   *     `selectRow` per the selection mode).
   *   - Backspace/Delete on this column do nothing (the column is not a data cell).
   */
  rowSelectionCheckboxColumnId?: string;
  selection: NormalizedSelection;
  /**
   * Edge-only switch. Tab / Shift+Tab always navigate between cells in visual
   * column order first — that is the only order that includes the pinned panes, since the
   * browser's own order is pane-major. This flag decides what happens when there is no next
   * cell (the grid edge, per `tabEdgeBehavior`): `true` lets the browser move focus out of
   * the grid, `false` keeps focus on the current cell (Excel/Sheets convention). The render
   * layer passes `true` unless the consumer sets `navigation.tabExitsGrid: false`.
   */
  tabExitsGrid?: boolean;
  /**
   * @internal Wired by `@gridforge/react` (`useKeyboardContext`); not part of the public API.
   * With `tabExitsGrid`, moves focus to the page's next (or, with `shift`, previous)
   * focusable element outside the grid. Returns `false` when there is none. Needed because
   * every cell is a Tab stop, so the browser's own Tab would land on another cell.
   */
  focusOutsideGrid?: (shift: boolean) => boolean;
  /**
   * Returns the viewport row count used for `PageUp` / `PageDown` step calculations.
   * Computed by the render layer as `Math.max(1, Math.floor(viewportHeight / rowHeight))`,
   * which is density-aware. When omitted, Page handlers fall back to a 10-row step.
   */
  getViewportRowCount?: () => number;
  /**
   * Optional: invoked when the user presses `Alt+Right` (`'increase'`) or `Alt+Left`
   * (`'decrease'`) on a focused cell. Render layer steps the column width by a fixed
   * amount and clamps to the existing min/max bounds. Pointer-target alternative for
   * the column resize handle (which is intentionally narrow at 8px per industry
   * convention; WCAG 2.5.8 Equivalent exception). When omitted, the engine handler is
   * a no-op for these keys.
   */
  onColumnResizeStep?: (columnId: string, direction: 'increase' | 'decrease') => void;
  /**
   * Optional: `(ctrl||meta)+D` on a focused body cell, not editing — keyboard fill down.
   * The render layer runs the fill handle's commit. The key is
   * `preventDefault`ed whether or not this is defined (the browser's bookmark shortcut must
   * not fire on the grid), the clipboard opt-out pattern.
   */
  onFillDown?: () => void;
  /**
   * Optional: `(ctrl||meta)+Enter` on a focused body cell, not editing — fill the selection
   * with the active cell's value. Returns `true` when it filled; the key is then
   * `preventDefault`ed. `false` (no range, a 1×1 range, fill inactive) falls through to the
   * plain Enter branch unchanged.
   */
  onFillSelection?: () => boolean;
  /**
   * Optional: `Shift+F10` or the `ContextMenu` key on a focused body cell — or, while editing,
   * on the editing cell — opens the cell context menu from the keyboard.
   * When undefined (menu disabled
   * or no items) the key is not intercepted and the browser's default runs.
   */
  onOpenContextMenu?: (rowIndex: number, columnId: string) => void;
}

/**
 * No default activation: if activation is undefined or empty, no trigger starts editing.
 * Double-click must not be used as an implicit fallback.
 */
function hasActivation(ctx: GridKeyboardContext, trigger: EditingActivation): boolean {
  const activation = ctx.editingActivation ?? [];
  return Array.isArray(activation) && activation.length > 0 && activation.includes(trigger);
}

function getDirection(key: string): NavigateDirection | null {
  switch (key) {
    case 'ArrowUp':
      return 'up';
    case 'ArrowDown':
      return 'down';
    case 'ArrowLeft':
      return 'left';
    case 'ArrowRight':
      return 'right';
    default:
      return null;
  }
}

function isTypingKey(e: KeyboardEvent): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  const key = e.key;
  if (key === 'Backspace' || key === 'Delete') return false;
  return key.length === 1;
}

/**
 * Creates a keydown handler that routes to engine commands and optional callbacks.
 * Grid attaches this to document and provides onCopy, onPaste, afterNavigate, etc.
 */
export function createGridKeyDownHandler(ctx: GridKeyboardContext): (e: KeyboardEvent) => void {
  const clearBehavior: ClearBehavior = {
    backspace: ctx.editingClearBehavior?.backspace ?? 'clear',
    delete: ctx.editingClearBehavior?.delete ?? 'clear',
  };
  return function handleKeyDown(e: KeyboardEvent) {
    // Skip when focus is on an external form control that is NOT
    // the cell editor's own input. Without this, typing into a header filter input
    // (or any consumer-rendered <input>/<textarea>/<select>/[contenteditable] inside
    // the grid container) is hijacked by the focused-cell `'typing'` activation path
    // that runs further down in this handler. The cell editor's own input lives
    // inside `.gf-cell`, so it still reaches the editing-mode logic below
    // (Escape commit/cancel, etc.). The focused cell wrapper is a `<div>`, not a form
    // control, so plain cell-focus typing-activation is unaffected.
    //
    // Exception: the grid's OWN header select-all checkbox is not a
    // consumer input. It lives in `.gf-header-cell`, so it fails the `.gf-cell` test above and
    // used to swallow everything — which is why Cmd+C / Cmd+X went silently dead after clicking
    // header select-all, while the row checkboxes (same class, but inside `.gf-cell`) kept
    // working. `preventDefault` was never reached either, so the native copy found nothing to
    // copy and the gesture produced no feedback at all.
    //
    // Only MODIFIER shortcuts are let through. Plain keys must keep hitting the browser: Space
    // has to toggle the checkbox natively, and the handler's own Space branch further down runs
    // against `getFocusedCell()` — it would `preventDefault` the native toggle and flip whatever
    // row happened to be focused instead. Clipboard/undo shortcuts are safe because they sit
    // above the `if (!focusedCell) return` guard and do not read the focused cell.
    const eventTarget = e.target as Element | null;
    // The built-in editor handles its own Escape — it ends the edit and unmounts its
    // input before this listener runs, so the cancel branch below never sees `isEditing` and DOM
    // focus falls to `document.body`. An Escape from a cell's editor that is already gone means
    // that editor just cancelled: put DOM focus back on the cell. The input is detached by then, so
    // `closest` cannot see its cell; the event path recorded at dispatch still can.
    // If the edit is still live here, cancel it as the branch below would; the detached target
    // would otherwise be dropped by the input guard that follows.
    if (
      e.key === 'Escape' &&
      (ctx.cancelOnEscape ?? true) &&
      eventTarget &&
      !eventTarget.isConnected &&
      // Editors only: a button or other control in a custom cell that removes itself on Escape
      // did not cancel an edit.
      (eventTarget.tagName === 'INPUT' ||
        eventTarget.tagName === 'TEXTAREA' ||
        eventTarget.tagName === 'SELECT' ||
        (eventTarget as HTMLElement).isContentEditable) &&
      e.composedPath().some((n) => n instanceof Element && n.classList.contains('gf-cell'))
    ) {
      if (ctx.state.isEditing) {
        e.preventDefault();
        const cancelledCell = ctx.state.editingCell;
        ctx.commands.cancelEdit();
        if (cancelledCell) ctx.afterCancelEdit?.(cancelledCell.rowIndex, cancelledCell.columnId);
      } else {
        const cell = ctx.state.getFocusedCell();
        if (cell) ctx.afterCancelEdit?.(cell.rowIndex, cell.columnId);
      }
      return;
    }
    // Ignore keys during IME composition (like MUI X and Handsontable): a key
    // pressed while an input method is composing (Japanese, Chinese, Korean) belongs to the input method:
    // Enter confirms the candidate, arrows and Space pick one, Escape cancels it. `isComposing` covers it;
    // `keyCode === 229` is the legacy signal that still arrives on the key that ends a composition in Safari,
    // where `isComposing` is already false.
    if (e.isComposing || e.keyCode === 229) return;
    // This guard sits below the Escape branch above. In Safari the Escape that ends a
    // composition in the built-in editor arrives after `compositionend` (keyCode 229), the editor has
    // already closed itself, and that branch must still put focus back on the cell.
    const isGridSelectionCheckbox =
      eventTarget?.classList?.contains('gf-selection-checkbox') === true;
    // A <button> outside a cell (header-filter operator trigger, clear button) is
    // skipped too — Tab on it ran `navigateByTab` from the focused cell instead of moving on.
    // For PLAIN keys only. The MODIFIER rule stated above governs the BUTTON clause
    // exactly as it governs the checkbox: the button clause was first added without the exception, so
    // Cmd/Ctrl+C / +X / +V / +Z / +Shift+Z went silently dead the moment focus sat on a filter
    // button — the identical failure the checkbox exception exists to prevent, for a
    // different tag. The excepted set is deliberately exactly {grid selection checkbox, button}
    // and must not be widened: text-entry targets (INPUT / TEXTAREA / [contenteditable]) keep
    // swallowing modifier shortcuts so that Cmd+C inside a header filter input copies the user's
    // own text selection rather than the grid's.
    if (
      eventTarget &&
      (eventTarget.tagName === 'INPUT' ||
        eventTarget.tagName === 'BUTTON' ||
        eventTarget.tagName === 'TEXTAREA' ||
        eventTarget.tagName === 'SELECT' ||
        (eventTarget as HTMLElement).isContentEditable) &&
      // A target no longer in the document is an editor input the commit just unmounted, still
      // carrying its old `.gf-cell` ancestors (a custom renderCell cell swaps back from the
      // built-in editor to its shell): treat it as outside, so its Enter does not re-open
      // the editor.
      (!eventTarget.closest('.gf-cell') || !eventTarget.isConnected) &&
      !((isGridSelectionCheckbox || eventTarget.tagName === 'BUTTON') && (e.ctrlKey || e.metaKey))
    ) {
      return;
    }
    // Typing and Delete / Backspace in a text control the app
    // put inside a custom cell stay with that control. Other keys (arrows, Tab, Enter) are still the
    // grid's, and `stopPropagation()` in the app's handler is the full opt-out. The grid's own
    // read-view checkbox drawn through `renderDefaultCell` is not an app control.
    if (
      (isTypingKey(e) || e.key === 'Backspace' || e.key === 'Delete') &&
      (eventTarget?.tagName === 'INPUT' ||
        eventTarget?.tagName === 'TEXTAREA' ||
        eventTarget?.tagName === 'SELECT' ||
        (eventTarget as HTMLElement | null)?.isContentEditable) &&
      eventTarget?.closest('.gf-cell-custom, .gf-cell-app-content') &&
      !eventTarget.classList.contains('gf-cell-boolean-checkbox')
    ) {
      return;
    }
    if (ctx.state.isEditing) {
      if (e.key === 'Escape' && (ctx.cancelOnEscape ?? true)) {
        e.preventDefault();
        // Capture the editing cell before cancel — `state.editingCell` is null after.
        const cancelledCell = ctx.state.editingCell;
        ctx.commands.cancelEdit();
        // Restore DOM focus to the originating cell so subsequent keyboard navigation
        // continues to work (the editor input's removal would otherwise drop focus to body).
        if (cancelledCell) {
          ctx.afterCancelEdit?.(cancelledCell.rowIndex, cancelledCell.columnId);
        }
        return;
      }
      // Mid-edit Cmd/Ctrl+Z — guard: cancel the active edit
      // (same semantic as Escape with `cancelOnEscape: true`) instead of popping the
      // undo stack. Prevents the editor input's native text-undo from racing with the
      // grid's undo (the EditorHost's <input> lives inside `.gf-cell`, so the
      // input-target early-return does not match it). `preventDefault` fires
      // regardless so native text-undo is suppressed.
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        const cancelledCell = ctx.state.editingCell;
        ctx.commands.cancelEdit();
        if (cancelledCell) {
          ctx.afterCancelEdit?.(cancelledCell.rowIndex, cancelledCell.columnId);
        }
        return;
      }
      // Mid-edit Cmd/Ctrl+Shift+Z — the redo variant does NOT cancel the
      // active edit; route to `ctx.onRedo?.()` unconditionally. The editor host is
      // the consumer's surface to control text-level redo if needed.
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        ctx.onRedo?.();
        return;
      }
      // Shift+F10 / ContextMenu key while editing
      // opens the grid's cell menu for the editing cell — the same menu a right-click on the
      // editing cell opens. The edit stays open; Escape in the menu closes only the menu.
      if (
        ctx.onOpenContextMenu &&
        ctx.state.editingCell &&
        (e.key === 'ContextMenu' ||
          (e.key === 'F10' && e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey))
      ) {
        e.preventDefault();
        ctx.onOpenContextMenu(ctx.state.editingCell.rowIndex, ctx.state.editingCell.columnId);
        return;
      }
      // EditableCell owns in-editor key behavior (including Escape commit-attempt when
      // cancelOnEscape is false), so the engine exits early while editing.
      // Reveal the editing cell on every non-Escape keypress: focus({ preventScroll: true })
      // suppresses browser auto-scroll, so we must keep the cell visible explicitly.
      if (ctx.afterKeyWhileEditing && ctx.state.editingCell) {
        ctx.afterKeyWhileEditing(ctx.state.editingCell.rowIndex, ctx.state.editingCell.columnId);
      }
      return;
    }

    const focusedCell = ctx.state.getFocusedCell();

    if ((e.ctrlKey || e.metaKey) && e.key === 'c') {
      e.preventDefault();
      ctx.onCopy?.();
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key === 'x') {
      e.preventDefault();
      ctx.onCut?.();
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key === 'v') {
      e.preventDefault();
      ctx.onPaste?.();
      return;
    }

    // Undo / redo bindings. Placed BEFORE the
    // `if (!focusedCell) return;` guard so they fire even when no cell is
    // focused (mirroring the copy/cut/paste pattern above). Opt-out is via
    // `config.undoRedo.enabled === false` making `onUndo` / `onRedo` undefined
    // (wired in `useKeyboardContext.ts`), in which case `preventDefault` still
    // fires so native browser Cmd+Z is suppressed and the keyboard action is a
    // no-op — the same shape as the clipboard opt-out pattern. Shift+Z is the redo
    // direction; both branches lower-case `e.key` so the shift modifier doesn't
    // hide the binding when the OS sends uppercase `'Z'`.
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      ctx.onRedo?.();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      ctx.onUndo?.();
      return;
    }

    if (!focusedCell) return;

    const { rowIndex, columnId } = focusedCell;
    const colIdx =
      ctx.getColumnIndex(columnId) >= 0 ? ctx.getColumnIndex(columnId) : 0;

    // Keyboard fill and keyboard context menu. These run only from a body cell,
    // from `<body>` (the focused cell was unmounted by virtualization; the document listener's
    // containment guard has already decided the key is this grid's), or from `document`
    // itself (engine-level tests). Never from a header cell, a form control, or the
    // BUTTON / selection-checkbox modifier pass-through: a header filter button must keep its
    // own Ctrl+Enter activation and must not fill the body selection. Ahead of the Enter
    // branch below so Ctrl/Cmd+Enter is not absorbed as plain Enter.
    const isBodyCellTarget =
      eventTarget == null ||
      typeof eventTarget.closest !== 'function' ||
      (typeof document !== 'undefined' && eventTarget === document.body) ||
      (eventTarget.tagName !== 'INPUT' &&
        eventTarget.tagName !== 'BUTTON' &&
        eventTarget.tagName !== 'TEXTAREA' &&
        eventTarget.tagName !== 'SELECT' &&
        !(eventTarget as HTMLElement).isContentEditable &&
        eventTarget.closest('.gf-cell') != null);
    if (isBodyCellTarget) {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        ctx.onFillDown?.();
        return;
      }
      if (mod && !e.shiftKey && !e.altKey && e.key === 'Enter') {
        if (ctx.onFillSelection?.() === true) {
          e.preventDefault();
          return;
        }
        // Not handled — fall through to the plain Enter branch.
      }
      if (
        ctx.onOpenContextMenu &&
        (e.key === 'ContextMenu' ||
          (e.key === 'F10' && e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey))
      ) {
        e.preventDefault();
        ctx.onOpenContextMenu(rowIndex, columnId);
        return;
      }
    } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      // A Ctrl/Cmd+Enter from a non-cell target (a header-filter BUTTON let
      // through by the modifier exception) is not the grid's. Without this it fell
      // to the plain Enter branch below, opened an editor on the body's focused cell, and
      // preventDefault blocked the button's own activation.
      return;
    }

    // Alt+Left / Alt+Right — column resize step on the focused cell's column.
    // Pointer-target alternative for the narrow drag handle. WCAG 2.5.8 Equivalent
    // exception: the visible 8px handle remains industry-norm narrow; this keyboard
    // surface satisfies the "Equivalent" clause for pointer accessibility. Must run
    // BEFORE the Arrow navigation handler so the Alt-prefixed combination doesn't
    // navigate. Shift / Ctrl / Meta modifiers are excluded — Alt alone, both arrows.
    if (
      e.altKey &&
      !e.shiftKey &&
      !e.ctrlKey &&
      !e.metaKey &&
      (e.key === 'ArrowLeft' || e.key === 'ArrowRight') &&
      ctx.onColumnResizeStep
    ) {
      e.preventDefault();
      ctx.onColumnResizeStep(columnId, e.key === 'ArrowRight' ? 'increase' : 'decrease');
      return;
    }

    const direction = getDirection(e.key);
    if (direction !== null) {
      e.preventDefault();
      if (e.shiftKey && ctx.selection.cell === 'multi' && ctx.onExtendCellRange) {
        ctx.onExtendCellRange({ rowIndex, columnId, colIdx }, { direction }, ctx);
      } else {
        ctx.commands.navigate(rowIndex, colIdx, direction, (newRow, newColId) => {
          ctx.commands.clearSelection();
          const newColIdx = ctx.getColumnIndex(newColId);
          ctx.commands.focusCell(newRow, newColId, newColIdx >= 0 ? newColIdx : undefined);
          ctx.requestFocusVersionUpdate?.();
          ctx.afterNavigate(newRow, newColId);
        });
      }
      return;
    }

    // Row-selection checkbox column is a system column. Enter does NOT start edit
    // (the column has no editable value); it just navigates per navigateByEnter,
    // which the navigation layer's `isTabStop` predicate skips so focus lands on
    // the next true tab-stop column.
    const isCheckboxColumn =
      ctx.rowSelectionCheckboxColumnId != null && columnId === ctx.rowSelectionCheckboxColumnId;

    if (e.key === 'Enter' && hasActivation(ctx, 'enter')) {
      e.preventDefault();
      const rowRef = ctx.getRowRef(rowIndex);
      const canEdit = !isCheckboxColumn && ctx.isCellEditable(rowIndex, columnId, rowRef);
      if (canEdit) {
        const value = ctx.getCellValue(rowIndex, columnId);
        ctx.commands.startEdit(rowIndex, columnId, value);
        ctx.afterStartEditWithKey?.(rowIndex, columnId, 'keyboard', e.key);
      } else {
        ctx.commands.navigateByEnter(rowIndex, colIdx, { shift: e.shiftKey }, (newRow, newColId) => {
          const newColIdx = ctx.getColumnIndex(newColId);
          ctx.commands.clearSelection();
          ctx.commands.focusCell(newRow, newColId, newColIdx >= 0 ? newColIdx : undefined);
          ctx.requestFocusVersionUpdate?.();
          ctx.afterNavigate(newRow, newColId);
        });
      }
      return;
    }

    if (e.key === ' ') {
      // Checkbox column: Space genuinely toggles row selection in BOTH modes.
      //   - 'multi':  toggleRow already handles add/remove
      //   - 'single': inspect current selection state; selectRow if not selected,
      //               clearRowSelection if currently selected
      // This intentionally diverges from the click handler in single mode (click
      // currently sets, doesn't toggle). The user-reported expectation is that
      // Space genuinely toggles.
      if (isCheckboxColumn) {
        e.preventDefault();
        if (ctx.selection.row === 'multi') {
          ctx.commands.toggleRow(rowIndex);
        } else if (ctx.selection.row === 'single') {
          if (ctx.commands.isRowSelected(rowIndex)) {
            ctx.commands.clearRowSelection();
          } else {
            ctx.commands.selectRow(rowIndex);
          }
        }
        return;
      }
      const rowRef = ctx.getRowRef(rowIndex);
      const canEdit = ctx.isCellEditable(rowIndex, columnId, rowRef);
      const formatType = ctx.getColumnFormatType?.(columnId);
      if (canEdit && formatType === 'boolean') {
        const current = ctx.getCellValue(rowIndex, columnId);
        const kind = classifyBooleanCellValue(current).kind;
        if (kind !== 'unknown') {
          e.preventDefault();
          const next = kind === 'true' ? false : true;
          // When the render layer has threaded a
          // `MutationDispatcher` into this context, build a single-cell
          // `cell-edit` GridMutation and dispatch through the seam so the
          // toggle enters the undo stack. The dispatcher's `dispatch` itself
          // performs the `onCellChange` + `addChangedCell` per tuple. When no
          // dispatcher is present (legacy keyboard-context fixtures), fall
          // back to the original direct `onCellChange` + `addChangedCell`
          // pair (preserves non-Grid consumers).
          if (ctx.dispatcher) {
            const prevDirty = ctx.state.isCellChanged(rowIndex, columnId);
            const mutation: GridMutation = {
              kind: 'cell-edit',
              source: 'commit',
              cells: [
                {
                  rowIndex,
                  columnId,
                  prevValue: current,
                  nextValue: next,
                  prevDirty,
                  rowRef,
                },
              ],
            };
            ctx.dispatcher.dispatch(mutation);
          } else {
            ctx.onCellChange(rowIndex, columnId, next, rowRef);
            ctx.commands.addChangedCell(rowIndex, columnId);
          }
        }
        return;
      }
    }

    // Backspace and Delete are gated by `'typing'` in editing.activation:
    //   - typing not in activation → both keys are full no-ops (regardless of clearBehavior)
    //   - typing in activation → key fires; clearBehavior decides clear-vs-keep value
    //     'clear' (default): enter edit + clear value
    //     'none':            enter edit + keep current value
    // The two configs are orthogonal: activation is the master switch; clearBehavior
    // is the per-key clear-or-not decision.
    // Backspace and Delete are gated by `'typing'` in editing.activation:
    //   - typing not in activation → both keys are full no-ops (regardless of clearBehavior)
    //   - typing in activation → key fires; clearBehavior decides clear-vs-keep value
    //     'clear' (default): enter edit + clear value, marked `fromClear: true` so the
    //                        commit-path no-op suppression skips and the empty value persists
    //                        on commit (Enter / click-away / Tab). Escape still cancels normally.
    //     'none':            enter edit + keep current value
    if (e.key === 'Backspace') {
      if (!hasActivation(ctx, 'typing')) return;
      const rowRef = ctx.getRowRef(rowIndex);
      if (!ctx.isCellEditable(rowIndex, columnId, rowRef)) return;
      e.preventDefault();
      if (clearBehavior.backspace === 'clear') {
        ctx.commands.startEdit(rowIndex, columnId, '', { fromClear: true });
        ctx.commands.updateEditValue('');
      } else {
        // 'none' — enter edit + keep current value (mirrors Enter activation semantics)
        const value = ctx.getCellValue(rowIndex, columnId);
        ctx.commands.startEdit(rowIndex, columnId, value);
      }
      ctx.afterStartEditWithKey?.(rowIndex, columnId, 'keyboard', e.key);
      return;
    }

    if (e.key === 'Delete') {
      if (!hasActivation(ctx, 'typing')) return;
      const rowRef = ctx.getRowRef(rowIndex);
      if (!ctx.isCellEditable(rowIndex, columnId, rowRef)) return;
      e.preventDefault();
      if (clearBehavior.delete === 'clear') {
        ctx.commands.startEdit(rowIndex, columnId, '', { fromClear: true });
        ctx.commands.updateEditValue('');
      } else {
        // 'none' — enter edit + keep current value
        const value = ctx.getCellValue(rowIndex, columnId);
        ctx.commands.startEdit(rowIndex, columnId, value);
      }
      ctx.afterStartEditWithKey?.(rowIndex, columnId, 'keyboard', e.key);
      return;
    }

    if (hasActivation(ctx, 'typing') && isTypingKey(e)) {
      const rowRef = ctx.getRowRef(rowIndex);
      if (ctx.isCellEditable(rowIndex, columnId, rowRef)) {
        e.preventDefault();
        // Mark the session `fromTyping: true` so the commit-path
        // no-op suppression skips. Without this, a single-character typed value
        // that coincidentally equals the original cell value (e.g. typing 'a'
        // when the cell already holds 'a' as a partial match, or any 1-char
        // cell content) is treated as "no change yet" and reverts on commit.
        ctx.commands.startEdit(rowIndex, columnId, e.key, { fromTyping: true });
        ctx.commands.updateEditValue(e.key);
        ctx.afterStartEditWithKey?.(rowIndex, columnId, 'typing', e.key);
      }
      return;
    }

    if (e.key === 'Tab') {
      // Tab walks cells in VISUAL column order, which is the only order that includes
      // the pinned panes. Browser-native Tab cannot: each pane is its own DOM subtree
      // holding all of its rows, so DOM order is pane-major and the pinned columns sit
      // `rows × centre columns` presses away (measured: unreachable in practice).
      // `tabExitsGrid` therefore no longer hands every keystroke to the browser; it
      // only decides what happens at the GRID EDGE, where `navigateByTab` has no next
      // cell: `true` lets the browser move focus out, `false` keeps the cell.
      let navigated = false;
      ctx.commands.navigateByTab(rowIndex, colIdx, { shift: e.shiftKey }, (newRow, newColId) => {
        navigated = true;
        ctx.commands.clearSelection();
        const newColIdx = ctx.getColumnIndex(newColId);
        ctx.commands.focusCell(newRow, newColId, newColIdx >= 0 ? newColIdx : undefined);
        ctx.requestFocusVersionUpdate?.();
        ctx.afterNavigate(newRow, newColId);
      });
      if (navigated || ctx.tabExitsGrid !== true) {
        e.preventDefault();
      } else if (ctx.focusOutsideGrid?.(e.shiftKey)) {
        e.preventDefault();
      }
      return;
    }

    // Home / End / Ctrl+Home / Ctrl+End / PageUp / PageDown — per WAI-ARIA "Data Grid"
    // pattern.
    //
    // Shift+ these keys under `selection.cell === 'multi'` extends the cell range through
    // `onExtendCellRange` (implemented by `@gridforge/react-pro`), as Shift+Arrow does at the
    // top of this handler: the anchor stays on the range start; the end moves to the target.
    // While extending, the target is computed from the range's moving end (`endRow/endCol`),
    // not from the focused cell, which is the anchor; with no range yet, from
    // the focused cell.
    const isHomeEndKey = e.key === 'Home' || e.key === 'End';
    const isPageKey = e.key === 'PageUp' || e.key === 'PageDown';
    if (isHomeEndKey || isPageKey) {
      e.preventDefault();
      const totalRows = ctx.rowCount;
      const totalCols = (() => {
        // Walk forward from index 0 to find the last valid column id. The keyboard
        // context exposes `getColumnIdByIndex` and `getColumnIndex`; total column count
        // can be derived by binary-searching, but the simpler path is to ask
        // `getColumnIdByIndex` until it returns the placeholder. In practice we know the
        // visual column array via the engine; expose `colCount` would be cleaner but
        // would require an API change. Use the focused cell's column array length via
        // a probe: `getColumnIdByIndex(N)` returns the id at N or `col-N` placeholder.
        // For Home/End/Ctrl+End we need the LAST column index — assume callers wire a
        // sensible context, fallback by probing.
        let n = 0;
        // Probe forward until we hit the placeholder pattern.
        while (n < 10000) {
          const id = ctx.getColumnIdByIndex(n);
          if (id === `col-${n}`) break;
          n++;
        }
        return n;
      })();

      const extend = e.shiftKey && ctx.selection.cell === 'multi' && ctx.onExtendCellRange != null;
      const range = extend ? ctx.state.rangeSelection : null;
      // Clamp: a plain `rows` change does not clear the range, so its end can lie past the data.
      const originRow = range ? Math.min(range.endRow, Math.max(0, totalRows - 1)) : rowIndex;
      const originColIdx = range ? Math.min(range.endCol, Math.max(0, totalCols - 1)) : colIdx;

      // Compute the navigation target.
      let targetRow = originRow;
      let targetColIdx = originColIdx;
      if (e.key === 'Home') {
        targetColIdx = 0;
        if (e.ctrlKey || e.metaKey) targetRow = 0;
      } else if (e.key === 'End') {
        targetColIdx = Math.max(0, totalCols - 1);
        if (e.ctrlKey || e.metaKey) targetRow = Math.max(0, totalRows - 1);
      } else if (e.key === 'PageUp' || e.key === 'PageDown') {
        const step = ctx.getViewportRowCount?.() ?? 10;
        targetRow =
          e.key === 'PageUp'
            ? Math.max(0, originRow - step)
            : Math.min(Math.max(0, totalRows - 1), originRow + step);
      }

      const targetColumnId = ctx.getColumnIdByIndex(targetColIdx);

      if (extend && ctx.onExtendCellRange) {
        ctx.onExtendCellRange(
          { rowIndex, columnId, colIdx },
          { rowIndex: targetRow, colIdx: targetColIdx, columnId: targetColumnId },
          ctx
        );
      } else {
        ctx.commands.clearSelection();
        ctx.commands.focusCell(targetRow, targetColumnId, targetColIdx);
        ctx.requestFocusVersionUpdate?.();
        ctx.afterNavigate(targetRow, targetColumnId);
      }
      return;
    }
  };
}
