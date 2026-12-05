/**
 * Unit tests for `useMutationDispatcher` / `dispatchMutation`.
 *
 * Tests exercise the dispatcher hook directly via `renderHook` so the in-memory
 * stack semantics, depth-limit eviction, redo-clear-on-new-dispatch, empty-stack
 * no-throw, variant-agnostic replay loop, depth coercion, and CellTuple capture
 * shape are all verified in isolation from the editing / paste / cut pipelines.
 *
 * The integration-level coverage (cell-edit, paste, cut, opt-out, focus
 * restoration, etc.) lives in
 * `packages/react/src/__tests__/integration/Grid.undoRedo.*.test.tsx`.
 */
import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import {
  useMutationDispatcher,
  dispatchMutation,
  resolveUndoRedoDepth,
  DEFAULT_UNDO_REDO_DEPTH,
  UNDO_REDO_DEPTH_SOFT_CAP,
  type CellTuple,
  type GridMutation,
  type MutationDispatcherCallbacks,
} from '../mutationDispatcher';

function attachSpies(
  dispatcher: ReturnType<typeof useMutationDispatcher>
): {
  onCellChange: ReturnType<typeof vi.fn>;
  addChangedCell: ReturnType<typeof vi.fn>;
  removeChangedCell: ReturnType<typeof vi.fn>;
} {
  const onCellChange = vi.fn();
  const addChangedCell = vi.fn();
  const removeChangedCell = vi.fn();
  const callbacks: MutationDispatcherCallbacks = {
    onCellChange,
    addChangedCell,
    removeChangedCell,
  };
  act(() => {
    dispatcher.attach(callbacks);
  });
  return { onCellChange, addChangedCell, removeChangedCell };
}

function makeTuple(
  partial: Partial<CellTuple> & { rowIndex: number; columnId: string }
): CellTuple {
  return {
    prevValue: 'PREV',
    nextValue: 'NEXT',
    prevDirty: false,
    rowRef: undefined,
    ...partial,
  };
}

function makeCellEdit(tuples: CellTuple[]): GridMutation {
  return { kind: 'cell-edit', source: 'commit', cells: tuples };
}

function makePaste(tuples: CellTuple[]): GridMutation {
  return { kind: 'paste', source: 'paste', cells: tuples };
}

function makeCut(tuples: CellTuple[]): GridMutation {
  return { kind: 'cut', source: 'cut', cells: tuples };
}

describe('mutationDispatcher — dispatchMutation push pops onto undo stack and clears redo stack', () => {
  it('push lands the envelope on the undo stack and empties the redo stack', () => {
    const { result } = renderHook(() => useMutationDispatcher());
    const dispatcher = result.current;
    attachSpies(dispatcher);

    // Prime the redo stack: dispatch + undo so redo has one entry.
    act(() => {
      dispatcher.dispatch(makeCellEdit([makeTuple({ rowIndex: 0, columnId: 'a' })]));
    });
    expect(dispatcher.canUndo()).toBe(true);
    act(() => {
      expect(dispatcher.undo()).toBe(true);
    });
    expect(dispatcher.canRedo()).toBe(true);

    // Now dispatch a new mutation — redo must clear, undo must gain one entry.
    act(() => {
      dispatcher.dispatch(makeCellEdit([makeTuple({ rowIndex: 1, columnId: 'b' })]));
    });
    expect(dispatcher.canUndo()).toBe(true);
    expect(dispatcher.canRedo()).toBe(false);
  });
});

describe('mutationDispatcher — replays per-tuple onCellChange in nextValue direction', () => {
  it('forward dispatch invokes onCellChange(nextValue, rowRef) and addChangedCell per tuple in order', () => {
    const { result } = renderHook(() => useMutationDispatcher());
    const dispatcher = result.current;
    const { onCellChange, addChangedCell } = attachSpies(dispatcher);

    const rowRef0 = { id: 0 };
    const rowRef1 = { id: 1 };
    const tuples: CellTuple[] = [
      { rowIndex: 0, columnId: 'a', prevValue: 'p0', nextValue: 'n0', prevDirty: false, rowRef: rowRef0 },
      { rowIndex: 1, columnId: 'b', prevValue: 'p1', nextValue: 'n1', prevDirty: true, rowRef: rowRef1 },
    ];
    act(() => {
      dispatcher.dispatch(makePaste(tuples));
    });

    expect(onCellChange).toHaveBeenCalledTimes(2);
    expect(onCellChange.mock.calls[0]).toEqual([0, 'a', 'n0', rowRef0]);
    expect(onCellChange.mock.calls[1]).toEqual([1, 'b', 'n1', rowRef1]);
    expect(addChangedCell).toHaveBeenCalledTimes(2);
    expect(addChangedCell.mock.calls[0]).toEqual([0, 'a']);
    expect(addChangedCell.mock.calls[1]).toEqual([1, 'b']);
  });
});

describe('mutationDispatcher — CellTuple capture shape (prevValue + prevDirty pass through)', () => {
  it('undo replays the recorded prevValue per tuple and reverses dirty only where prevDirty === false', () => {
    // The dispatcher does not "capture" tuples — callers build them. This test
    // verifies that the dispatcher honors the tuple shape it received: prevValue
    // on undo, and dirty-marker reversal driven by prevDirty.
    const { result } = renderHook(() => useMutationDispatcher());
    const dispatcher = result.current;
    const { onCellChange, removeChangedCell } = attachSpies(dispatcher);

    const tuples: CellTuple[] = [
      { rowIndex: 0, columnId: 'a', prevValue: 'OLD-A', nextValue: 'NEW-A', prevDirty: false },
      { rowIndex: 1, columnId: 'b', prevValue: 'OLD-B', nextValue: 'NEW-B', prevDirty: true },
    ];
    act(() => {
      dispatcher.dispatch(makeCellEdit([tuples[0]]));
      dispatcher.dispatch(makePaste(tuples));
    });
    onCellChange.mockClear();
    removeChangedCell.mockClear();

    act(() => {
      expect(dispatcher.undo()).toBe(true);
    });

    // The most recent mutation (paste) is replayed in the prevValue direction.
    expect(onCellChange.mock.calls).toEqual([
      [0, 'a', 'OLD-A', undefined],
      [1, 'b', 'OLD-B', undefined],
    ]);
    // prevDirty===false → removeChangedCell fires; prevDirty===true → no removal.
    expect(removeChangedCell).toHaveBeenCalledTimes(1);
    expect(removeChangedCell.mock.calls[0]).toEqual([0, 'a']);
  });
});

describe('mutationDispatcher — depth limit: N+1 push drops oldest, redo capacity tracked independently', () => {
  it('with depth: 5, six pushes leave the oldest dropped and the latest five present', () => {
    const { result } = renderHook(() => useMutationDispatcher({ depth: 5 }));
    const dispatcher = result.current;
    attachSpies(dispatcher);

    // Six dispatches with identifiable values.
    act(() => {
      for (let i = 0; i < 6; i++) {
        dispatcher.dispatch(
          makeCellEdit([{ rowIndex: i, columnId: 'a', prevValue: `p${i}`, nextValue: `n${i}`, prevDirty: false }])
        );
      }
    });
    // First should have been dropped; top of undo is mutation #5 (rowIndex 5).
    const top = dispatcher.peekUndo();
    expect(top).not.toBeNull();
    expect(top!.cells[0].rowIndex).toBe(5);

    // Drain the undo stack — exactly 5 undos should succeed.
    const results: boolean[] = [];
    act(() => {
      for (let i = 0; i < 6; i++) {
        results.push(dispatcher.undo());
      }
    });
    expect(results.slice(0, 5).every((v) => v === true)).toBe(true);
    expect(results[5]).toBe(false);
    expect(dispatcher.canUndo()).toBe(false);
  });

  it('redo stack also enforces the depth cap', () => {
    // Dispatch 10 then undo 10 → redo stack capped at 5 (depth = 5).
    const { result } = renderHook(() => useMutationDispatcher({ depth: 5 }));
    const dispatcher = result.current;
    attachSpies(dispatcher);

    act(() => {
      for (let i = 0; i < 5; i++) {
        dispatcher.dispatch(
          makeCellEdit([{ rowIndex: i, columnId: 'a', prevValue: `p${i}`, nextValue: `n${i}`, prevDirty: false }])
        );
      }
    });
    act(() => {
      for (let i = 0; i < 5; i++) {
        dispatcher.undo();
      }
    });
    // Redo stack now has 5 entries — exactly the cap.
    const redoResults: boolean[] = [];
    act(() => {
      for (let i = 0; i < 6; i++) {
        redoResults.push(dispatcher.redo());
      }
    });
    expect(redoResults.slice(0, 5).every((v) => v === true)).toBe(true);
    expect(redoResults[5]).toBe(false);
  });
});

describe('mutationDispatcher — redo stack cleared on every new dispatch', () => {
  it('after two pushes and one undo, a third dispatch empties the redo stack', () => {
    const { result } = renderHook(() => useMutationDispatcher());
    const dispatcher = result.current;
    attachSpies(dispatcher);

    act(() => {
      dispatcher.dispatch(makeCellEdit([makeTuple({ rowIndex: 0, columnId: 'a' })]));
      dispatcher.dispatch(makeCellEdit([makeTuple({ rowIndex: 1, columnId: 'b' })]));
    });
    act(() => {
      dispatcher.undo();
    });
    expect(dispatcher.canRedo()).toBe(true);
    act(() => {
      dispatcher.dispatch(makeCellEdit([makeTuple({ rowIndex: 2, columnId: 'c' })]));
    });
    expect(dispatcher.canRedo()).toBe(false);
  });
});

describe('mutationDispatcher — empty stack: undo()/redo() return false, do not throw, do not call onCellChange', () => {
  it('on a freshly-created dispatcher, undo / redo are no-ops returning false', () => {
    const { result } = renderHook(() => useMutationDispatcher());
    const dispatcher = result.current;
    const { onCellChange, addChangedCell, removeChangedCell } = attachSpies(dispatcher);

    let undoResult = true;
    let redoResult = true;
    expect(() =>
      act(() => {
        undoResult = dispatcher.undo();
        redoResult = dispatcher.redo();
      })
    ).not.toThrow();

    expect(undoResult).toBe(false);
    expect(redoResult).toBe(false);
    expect(onCellChange).not.toHaveBeenCalled();
    expect(addChangedCell).not.toHaveBeenCalled();
    expect(removeChangedCell).not.toHaveBeenCalled();
    expect(dispatcher.canUndo()).toBe(false);
    expect(dispatcher.canRedo()).toBe(false);
  });
});

describe('mutationDispatcher — depth coercion: negative or zero falls back to default 50', () => {
  it('resolveUndoRedoDepth: undefined/non-finite/<=0 → DEFAULT, > soft cap → soft cap', () => {
    expect(resolveUndoRedoDepth(undefined)).toBe(DEFAULT_UNDO_REDO_DEPTH);
    expect(resolveUndoRedoDepth(0)).toBe(DEFAULT_UNDO_REDO_DEPTH);
    expect(resolveUndoRedoDepth(-1)).toBe(DEFAULT_UNDO_REDO_DEPTH);
    expect(resolveUndoRedoDepth(Number.NaN)).toBe(DEFAULT_UNDO_REDO_DEPTH);
    expect(resolveUndoRedoDepth(Number.POSITIVE_INFINITY)).toBe(DEFAULT_UNDO_REDO_DEPTH);
    expect(resolveUndoRedoDepth(7)).toBe(7);
    expect(resolveUndoRedoDepth(UNDO_REDO_DEPTH_SOFT_CAP + 100)).toBe(UNDO_REDO_DEPTH_SOFT_CAP);
  });

  it('depth: -1 and depth: 0 behave identically to depth: 50 (effective default)', () => {
    function pushN(d: number | undefined, n: number) {
      const { result } = renderHook(() => useMutationDispatcher({ depth: d }));
      const dispatcher = result.current;
      attachSpies(dispatcher);
      act(() => {
        for (let i = 0; i < n; i++) {
          dispatcher.dispatch(
            makeCellEdit([{ rowIndex: i, columnId: 'a', prevValue: `p${i}`, nextValue: `n${i}`, prevDirty: false }])
          );
        }
      });
      let undoCount = 0;
      act(() => {
        while (dispatcher.undo()) undoCount++;
      });
      return undoCount;
    }

    // Default (50): pushing 60 retains exactly 50.
    expect(pushN(undefined, 60)).toBe(50);
    // Zero coerced → 50: same retention.
    expect(pushN(0, 60)).toBe(50);
    // Negative coerced → 50: same retention.
    expect(pushN(-1, 60)).toBe(50);
  });
});

describe('mutationDispatcher — variant-agnostic replay loop (cell-edit, paste, cut)', () => {
  it('all three GridMutation variants iterate cells identically on undo/redo', () => {
    const cellEditTuples: CellTuple[] = [
      { rowIndex: 0, columnId: 'a', prevValue: 'old0', nextValue: 'new0', prevDirty: false },
    ];
    const pasteTuples: CellTuple[] = [
      { rowIndex: 0, columnId: 'a', prevValue: 'old0', nextValue: 'new0', prevDirty: false },
      { rowIndex: 1, columnId: 'b', prevValue: 'old1', nextValue: 'new1', prevDirty: false },
    ];
    const cutTuples: CellTuple[] = [
      { rowIndex: 0, columnId: 'a', prevValue: 'pre-cut-0', nextValue: null, prevDirty: false },
      { rowIndex: 1, columnId: 'b', prevValue: 'pre-cut-1', nextValue: null, prevDirty: false },
    ];

    function expectVariant(mutation: GridMutation, expectedTupleCount: number) {
      const { result } = renderHook(() => useMutationDispatcher());
      const dispatcher = result.current;
      const { onCellChange } = attachSpies(dispatcher);

      act(() => {
        dispatcher.dispatch(mutation);
      });
      expect(onCellChange).toHaveBeenCalledTimes(expectedTupleCount);
      onCellChange.mockClear();

      act(() => {
        expect(dispatcher.undo()).toBe(true);
      });
      // Undo replays once per tuple, in prevValue direction.
      expect(onCellChange).toHaveBeenCalledTimes(expectedTupleCount);
      mutation.cells.forEach((tuple, idx) => {
        expect(onCellChange.mock.calls[idx][0]).toBe(tuple.rowIndex);
        expect(onCellChange.mock.calls[idx][1]).toBe(tuple.columnId);
        expect(onCellChange.mock.calls[idx][2]).toBe(tuple.prevValue);
      });
      onCellChange.mockClear();

      act(() => {
        expect(dispatcher.redo()).toBe(true);
      });
      expect(onCellChange).toHaveBeenCalledTimes(expectedTupleCount);
      mutation.cells.forEach((tuple, idx) => {
        expect(onCellChange.mock.calls[idx][2]).toBe(tuple.nextValue);
      });
    }

    expectVariant(makeCellEdit(cellEditTuples), 1);
    expectVariant(makePaste(pasteTuples), 2);
    expectVariant(makeCut(cutTuples), 2);
  });
});

describe('mutationDispatcher — dispatchMutation helper delegates to dispatcher.dispatch', () => {
  it('dispatchMutation(dispatcher, mutation) is equivalent to dispatcher.dispatch(mutation)', () => {
    const { result } = renderHook(() => useMutationDispatcher());
    const dispatcher = result.current;
    const { onCellChange } = attachSpies(dispatcher);

    act(() => {
      dispatchMutation(
        dispatcher,
        makeCellEdit([
          { rowIndex: 0, columnId: 'a', prevValue: 'p', nextValue: 'n', prevDirty: false },
        ])
      );
    });
    expect(onCellChange).toHaveBeenCalledTimes(1);
    expect(onCellChange.mock.calls[0]).toEqual([0, 'a', 'n', undefined]);
    expect(dispatcher.canUndo()).toBe(true);
  });
});
