/**
 * Module-level singletons for editor session tracking.
 *
 * These persist across React mount/unmount cycles by design — they track
 * cursor position and focus state so that re-opening the same cell restores
 * the user's previous position within that edit session.
 *
 * Scoped here rather than inline in EditableCell to make the shared mutable
 * state explicit and to let TextEditor import the selection map directly
 * without circular dependencies.
 */

export interface SelectionSnapshot {
  start: number;
  end: number;
  direction?: 'forward' | 'backward' | 'none';
  value: string;
}

/** Session keys for which the initial selection has been applied. */
export const appliedInitialSelectionSessions = new Set<string>();

/** Session keys for which the editor input has received focus at least once. */
export const focusedEditSessions = new Set<string>();

/** Persisted cursor/selection state keyed by session key. */
export const selectionBySession = new Map<string, SelectionSnapshot>();

let counter = 0;
/** Returns a unique monotonic id for each EditorHost mount. */
export function nextEditorInstanceId(): number {
  return ++counter;
}

// ---------------------------------------------------------------------------
// Shared editor contract
// ---------------------------------------------------------------------------

export interface InitializeOpts {
  value: any;
  editValue: string;
  formatter?: (value: any) => string;
  formatType?: string;
}

export interface FocusSelectOpts {
  sessionKey: string | null;
  snapshot?: SelectionSnapshot;
  hasFocusedThisSession: boolean;
  editActivationSource?: 'pointer' | 'typing' | 'keyboard' | null;
  editingCellVisibleInViewport?: boolean;
  editStartMode?: 'select-all' | 'caret-end';
}

/**
 * Imperative handle exposed by each editor (TextEditor, DateEditor,
 * BooleanEditor) via useImperativeHandle. EditorHost calls these to
 * coordinate the edit lifecycle without knowing which editor is active.
 */
export interface EditorHandle {
  /** Synchronously initialise internal state when editing starts. */
  initialize(opts: InitializeOpts): void;
  /** Focus and apply initial selection. Called in setTimeout(0) after initialize. */
  focusAndSelect(opts: FocusSelectOpts): void;
  /** Returns the current parsed value for commit (blur / Enter / Tab). */
  getValue(): any;
  /** Returns the DOM element used as the validation overlay anchor. */
  getAnchorElement(): HTMLElement | null;
  /** Persists cursor selection before unmount. No-op for date / boolean. */
  persistSelection(): void;
  /** Blurs the active editor input. */
  blur(): void;
}
