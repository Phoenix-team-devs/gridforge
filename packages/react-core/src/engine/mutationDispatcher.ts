/**
 * Mutation dispatcher — the GridMutation intercept seam.
 *
 * Every cell-mutating gesture in the grid (cell-edit commit, paste, cut, and
 * future fill / batch) produces exactly one `GridMutation` envelope describing
 * what changed. The envelope is dispatched through this module's
 * `dispatch` function, which:
 *
 *   1. Pushes the mutation onto a per-grid-instance undo stack (and drops the
 *      redo stack at the same time — standard editor convention).
 *   2. Issues `onCellChange(rowIndex, columnId, nextValue, rowRef)` for every
 *      tuple inside the mutation (preserving the existing public callback
 *      signature; the consumer's prop is unchanged).
 *   3. Calls `addChangedCell(rowIndex, columnId)` for every tuple (existing
 *      dirty-marker behaviour).
 *
 * `undo` pops the top mutation, iterates tuples, invokes `onCellChange` with
 * each tuple's `prevValue`, reverses the dirty marker (calls
 * `removeChangedCell` for tuples whose `prevDirty === false`), then pushes the
 * mutation onto the redo stack. `redo` mirrors `undo` in the `nextValue`
 * direction with `addChangedCell` re-applied to every tuple.
 *
 * Depth: `config.undoRedo.depth` (default 50) is the per-direction cap. One
 * paste gesture = one slot regardless of cell count. Beyond the cap the oldest
 * mutation is dropped from the bottom; the new mutation lands at the top.
 * Negative or zero values are coerced to the default (50); values are clamped
 * to a soft cap (1000) to prevent unbounded memory.
 *
 * Tier: Basic. No license gate. Opt-out is via
 * `config.undoRedo.enabled: false` — that flag is consumed by ref-method and
 * keyboard-handler wrappers in the Grid/keyboard layer; the dispatcher itself
 * does NOT consult config and is therefore safe to call unconditionally from
 * `commitEdit` / `handlePaste` / `handleCut`.
 */
import { useCallback, useMemo, useRef } from 'react';

/** Per-cell change record carried inside a `GridMutation`. */
export interface CellTuple {
  rowIndex: number;
  columnId: string;
  /** Cell value at envelope-build time (read via `getCellValue` BEFORE the mutation). */
  prevValue: unknown;
  /** Cell value committed by the mutation (what `onCellChange` receives on forward dispatch). */
  nextValue: unknown;
  /**
   * Whether the cell was already in the `changedCells` (dirty) set BEFORE the
   * mutation. On undo, tuples with `prevDirty === false` get `removeChangedCell`
   * called; tuples with `prevDirty === true` are left dirty.
   */
  prevDirty: boolean;
  /**
   * Row reference object captured at envelope-build time, forwarded as the
   * fourth argument of `onCellChange(rowIndex, columnId, value, rowRef)` on
   * forward dispatch, undo, and redo. Preserves the existing public callback
   * signature.
   */
  rowRef?: unknown;
}

/**
 * Common fields shared by every `GridMutation` variant. Intersected into the
 * discriminated union below so additive forward-compatible fields can be added
 * here without touching each variant.
 *
 * `GridMutation.originCell?`:
 *   - `originCell?` is the gesture's source-anchor cell — the cell the user
 *     was on (or the corner the handle was attached to, for fill) at gesture
 *     start. Optional and forward-compatible: existing producers (cell-edit,
 *     paste, cut, direct-toggle) leave it undefined; the fill producer
 *     populates it with the source-range bottom-right corner. The render-layer
 *     undo/redo wrappers read it as `mutation.originCell ?? mutation.cells[0]`
 *     for focus restoration.
 *   - Internal to the dispatcher → render-layer pathway only; not surfaced
 *     through the public ref API or any consumer callback.
 */
interface GridMutationBase {
  cells: CellTuple[];
  /**
   * Optional gesture anchor — the cell the user was on (or the corner the fill
   * handle was attached to) at gesture start. Producers MAY populate it;
   * consumers MUST NOT rely on its presence. When undefined, the focus-
   * restoration fallback uses `cells[0]`.
   */
  originCell?: { rowIndex: number; columnId: string };
}

/**
 * Typed mutation envelope. One envelope per gesture (one cell-edit commit, one
 * paste gesture, one cut gesture, one fill gesture; future variants for batch
 * slot in as additional discriminants). The `kind` is informational
 * metadata — the replay loop is variant-agnostic and iterates `cells`
 * identically across all variants.
 *
 * The `'fill'` variant carries one extra field beyond the base shape:
 *   - `mode` — `'repeat'` at Path A (v1) and the multi-cell Path-C-subset;
 *     reserved `'series'` slot for Path B (series detection).
 *
 * The `direction` field was removed from the
 * `'fill'` variant. With 2D rectangular fill
 * for multi-cell sources, a single-axis direction enum can no longer express
 * the target geometry. Consumers that need direction information derive it
 * from `cells` + `originCell` (single-axis case) or accept that there is no
 * single direction (multi-axis case).
 */
export type GridMutation = GridMutationBase &
  (
    | { kind: 'cell-edit'; source: 'commit' }
    | { kind: 'paste'; source: 'paste' }
    | { kind: 'cut'; source: 'cut' }
    | {
        kind: 'fill';
        source: 'fill';
        mode: 'repeat' | 'series';
      }
  );

/** Default per-direction depth when `config.undoRedo.depth` is unset. */
export const DEFAULT_UNDO_REDO_DEPTH = 50;
/** Soft cap to prevent unbounded memory if a consumer mis-configures. */
export const UNDO_REDO_DEPTH_SOFT_CAP = 1000;

/**
 * Normalize a configured depth value into the effective per-direction cap:
 *   - `undefined` → DEFAULT (50)
 *   - non-finite → DEFAULT (50)
 *   - <= 0 → DEFAULT (50; "disable" is via `enabled: false`, not `depth: 0`)
 *   - > SOFT_CAP → SOFT_CAP (1000)
 *   - otherwise → the floored integer value
 */
export function resolveUndoRedoDepth(depth: number | undefined): number {
  if (depth === undefined) return DEFAULT_UNDO_REDO_DEPTH;
  if (!Number.isFinite(depth)) return DEFAULT_UNDO_REDO_DEPTH;
  if (depth <= 0) return DEFAULT_UNDO_REDO_DEPTH;
  const clamped = Math.min(UNDO_REDO_DEPTH_SOFT_CAP, Math.floor(depth));
  return clamped;
}

/**
 * Late-bound callbacks the dispatcher invokes on forward dispatch, undo, and
 * redo. Wired by the engine/Grid layer via `attach`. Until `attach` is called
 * with concrete callbacks, the dispatcher's `dispatch` / `undo` / `redo` are
 * still safe to call — they simply no-op the side effects (the stack push
 * still happens so the in-memory shape is consistent if `attach` arrives later).
 */
export interface MutationDispatcherCallbacks {
  onCellChange: (rowIndex: number, columnId: string, value: unknown, rowRef?: unknown) => void;
  addChangedCell: (rowIndex: number, columnId: string) => void;
  removeChangedCell: (rowIndex: number, columnId: string) => void;
}

/**
 * Public surface exposed by `useMutationDispatcher`. All methods have stable
 * identity across renders so they can safely back ref-API entries and effect
 * dependencies.
 */
export interface MutationDispatcher {
  /**
   * Records the mutation on the undo stack (clearing the redo stack), then
   * loops the tuples invoking `onCellChange(nextValue)` + `addChangedCell`
   * per tuple. Safe to call before `attach` (the push still happens; side
   * effects are skipped until callbacks are wired).
   */
  dispatch: (mutation: GridMutation) => void;
  /**
   * Pops the top mutation off the undo stack, replays per tuple in the
   * `prevValue` direction, reverses the dirty marker, and pushes the
   * mutation onto the redo stack. Returns `true` if a mutation was undone,
   * `false` when the stack is empty (no `onCellChange`, no focus change).
   */
  undo: () => boolean;
  /**
   * Pops the top mutation off the redo stack, replays per tuple in the
   * `nextValue` direction, re-applies the dirty marker, and pushes
   * the mutation onto the undo stack. Returns `true` if a mutation was
   * redone, `false` when the stack is empty.
   */
  redo: () => boolean;
  /** Pure read — `true` iff the undo stack has at least one entry. */
  canUndo: () => boolean;
  /** Pure read — `true` iff the redo stack has at least one entry. */
  canRedo: () => boolean;
  /**
   * Returns the top mutation of the undo stack without mutating either
   * stack. Used by the Grid render layer to read `cells[0]` for the
   * focus-restoration anchor AFTER calling `undo` (the dispatcher
   * pops the mutation onto the redo stack; the caller peeks the redo stack
   * to identify the just-undone mutation). The two peek helpers exist as
   * pure reads to keep the dispatcher's contract side-effect-free.
   */
  peekUndo: () => GridMutation | null;
  /** Pure read — top of the redo stack, or `null`. */
  peekRedo: () => GridMutation | null;
  /**
   * Wire concrete callbacks for forward / undo / redo side effects. Stable
   * identity is preserved across `attach` calls — the consumer can re-call
   * this on every render with fresh closures without invalidating the
   * dispatcher object's own identity.
   */
  attach: (callbacks: MutationDispatcherCallbacks) => void;
}

interface UseMutationDispatcherOptions {
  /** Per-direction stack depth. Negative/zero/non-finite coerced to default (50). */
  depth?: number;
}

const NOOP_CALLBACKS: MutationDispatcherCallbacks = {
  onCellChange: () => {},
  addChangedCell: () => {},
  removeChangedCell: () => {},
};

/**
 * Hook that owns the per-grid-instance undo + redo stacks and returns a stable
 * `MutationDispatcher` interface. It is a per-grid-instance
 * in-memory ring buffer of GridMutation envelopes. Stacks are reset on
 * unmount/remount; persistence is out of scope.
 *
 * The returned object's method identities are stable across renders; the
 * underlying stacks live in refs and are mutated in place. Depth is read at
 * dispatch time so consumer config changes take effect without re-mounting.
 */
export function useMutationDispatcher(
  options: UseMutationDispatcherOptions = {}
): MutationDispatcher {
  const undoStackRef = useRef<GridMutation[]>([]);
  const redoStackRef = useRef<GridMutation[]>([]);
  const callbacksRef = useRef<MutationDispatcherCallbacks>(NOOP_CALLBACKS);
  // Track configured depth in a ref so it's read at dispatch time (config can
  // change between renders; the latest value is what governs the next push).
  const depthRef = useRef<number>(resolveUndoRedoDepth(options.depth));
  depthRef.current = resolveUndoRedoDepth(options.depth);

  const attach = useCallback((callbacks: MutationDispatcherCallbacks) => {
    callbacksRef.current = callbacks;
  }, []);

  const dispatch = useCallback((mutation: GridMutation) => {
    const cb = callbacksRef.current;
    // Push first (and clear redo) so the in-memory shape is consistent even if
    // a callback throws below (the consumer-visible stack reflects the gesture
    // that was attempted).
    undoStackRef.current.push(mutation);
    // Enforce depth: drop the oldest entry when over cap.
    const cap = depthRef.current;
    while (undoStackRef.current.length > cap) {
      undoStackRef.current.shift();
    }
    // Standard editor convention: any new dispatch clears the redo stack.
    redoStackRef.current.length = 0;
    // Forward side effects per tuple.
    for (const tuple of mutation.cells) {
      cb.onCellChange(tuple.rowIndex, tuple.columnId, tuple.nextValue, tuple.rowRef);
      cb.addChangedCell(tuple.rowIndex, tuple.columnId);
    }
  }, []);

  const undo = useCallback((): boolean => {
    if (undoStackRef.current.length === 0) return false;
    const mutation = undoStackRef.current.pop()!;
    const cb = callbacksRef.current;
    // Replay tuples in the prevValue direction: reverse the dirty marker
    // for tuples whose prevDirty was false; leave tuples whose prevDirty was
    // true unchanged (the cell was already dirty before the mutation).
    for (const tuple of mutation.cells) {
      cb.onCellChange(tuple.rowIndex, tuple.columnId, tuple.prevValue, tuple.rowRef);
      if (tuple.prevDirty === false) {
        cb.removeChangedCell(tuple.rowIndex, tuple.columnId);
      }
    }
    // Push onto redo stack with the same depth cap (independent per direction).
    redoStackRef.current.push(mutation);
    const cap = depthRef.current;
    while (redoStackRef.current.length > cap) {
      redoStackRef.current.shift();
    }
    return true;
  }, []);

  const redo = useCallback((): boolean => {
    if (redoStackRef.current.length === 0) return false;
    const mutation = redoStackRef.current.pop()!;
    const cb = callbacksRef.current;
    // Replay tuples in the nextValue direction: every tuple's cell becomes
    // dirty again on redo.
    for (const tuple of mutation.cells) {
      cb.onCellChange(tuple.rowIndex, tuple.columnId, tuple.nextValue, tuple.rowRef);
      cb.addChangedCell(tuple.rowIndex, tuple.columnId);
    }
    // Push back onto undo stack with depth enforcement.
    undoStackRef.current.push(mutation);
    const cap = depthRef.current;
    while (undoStackRef.current.length > cap) {
      undoStackRef.current.shift();
    }
    return true;
  }, []);

  const canUndo = useCallback(() => undoStackRef.current.length > 0, []);
  const canRedo = useCallback(() => redoStackRef.current.length > 0, []);
  const peekUndo = useCallback(
    () => (undoStackRef.current.length === 0 ? null : undoStackRef.current[undoStackRef.current.length - 1]),
    []
  );
  const peekRedo = useCallback(
    () => (redoStackRef.current.length === 0 ? null : redoStackRef.current[redoStackRef.current.length - 1]),
    []
  );

  return useMemo(
    () => ({ dispatch, undo, redo, canUndo, canRedo, peekUndo, peekRedo, attach }),
    [dispatch, undo, redo, canUndo, canRedo, peekUndo, peekRedo, attach]
  );
}

/**
 * Imperative `dispatchMutation` helper for callers who already hold a
 * `MutationDispatcher` instance (the test surface and the call sites in
 * `commitEdit` / `handlePaste` / `handleCut`).
 */
export function dispatchMutation(dispatcher: MutationDispatcher, mutation: GridMutation): void {
  dispatcher.dispatch(mutation);
}
