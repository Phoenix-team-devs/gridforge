/**
 * Changed-cells feature module. Tracks which cells have been edited (dirty)
 * and exposes isCellChanged, addChangedCell, clearChangedCells, removeChangedCell.
 * Refactored out of useGridSelection so selection and changed-cells are separate
 * engine concerns composed via the feature system.
 */
import { useRef, useReducer, useCallback, useMemo } from 'react';
import type { FeatureContribution, GridEngineFeatureHook } from './types';

function cellKey(rowIndex: number, columnId: string): string {
  return `${rowIndex}-${columnId}`;
}

export const CHANGED_CELLS_FEATURE_ID = 'changedCells';

/**
 * Feature hook: provides state and commands for changed-cells tracking.
 * Composed into the engine by useGridEngine.
 */
export const useChangedCellsFeature: GridEngineFeatureHook = (): FeatureContribution => {
  /*
   * The set is held in a ref and mutated in place, with a version counter driving re-renders.
   *
   * It used to be `useState<Set<string>>` updated with `new Set(prev).add(key)`. That clones the
   * whole set once per cell, so marking N cells copies 1 + 2 + ... + N elements — O(N²). A 10K-cell
   * paste or its undo replays 10,000 tuples through `addChangedCell` in a single synchronous
   * dispatch loop, which meant ~50M element copies for one keystroke. React's batching does not
   * help: it batches the *renders*, while every queued updater still runs and still clones.
   *
   * Mutating a ref makes each mark O(1) and the whole replay O(N). The version bumps are batched
   * into a single re-render by React, and `isCellChanged` depends on the version so its identity
   * still changes exactly when the set does — the invalidation contract downstream memoization
   * relies on is unchanged.
   */
  const changedCellsRef = useRef<Set<string>>(new Set());
  const [version, bumpVersion] = useReducer((v: number) => v + 1, 0);

  const addChangedCell = useCallback((rowIndex: number, columnId: string) => {
    const key = cellKey(rowIndex, columnId);
    if (changedCellsRef.current.has(key)) return;
    changedCellsRef.current.add(key);
    bumpVersion();
  }, []);

  const clearChangedCells = useCallback(() => {
    if (changedCellsRef.current.size === 0) return;
    changedCellsRef.current = new Set();
    bumpVersion();
  }, []);

  const removeChangedCell = useCallback((rowIndex: number, columnId: string) => {
    if (!changedCellsRef.current.delete(cellKey(rowIndex, columnId))) return;
    bumpVersion();
  }, []);

  const isCellChanged = useCallback(
    (rowIndex: number, columnId: string) => {
      // `version` is a real dependency: it is what makes this callback's identity change when the
      // mutable set changes, standing in for the state object the set used to be.
      void version;
      return changedCellsRef.current.has(cellKey(rowIndex, columnId));
    },
    [version]
  );

  return useMemo(
    () => ({
      state: { isCellChanged },
      commands: { addChangedCell, clearChangedCells, removeChangedCell },
    }),
    [isCellChanged, addChangedCell, clearChangedCells, removeChangedCell]
  );
};
