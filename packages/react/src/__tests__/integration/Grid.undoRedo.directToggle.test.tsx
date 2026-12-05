/**
 * Integration tests — Direct-toggle (boolean) undo / redo via Cmd+Z.
 *
 * Test cases:
 *   - "Direct-toggle (read-state checkbox click) — Cmd+Z reverts the boolean toggle"
 *   - "Direct-toggle (Space-on-boolean) — Cmd+Z reverts the boolean toggle"
 *
 * Two boolean direct-toggle code paths now route through the `MutationDispatcher`
 * so the toggle enters the undo stack:
 *
 *   (a) `useEditCallbacks.commitCellWithChangedTracking` direct-commit branch
 *       (`!engineState.isEditing`) — fires when a read-state checkbox on an
 *       editable boolean cell is clicked (no editor opens; the toggle commits
 *       in-place).
 *   (b) `keyboard.ts` Space-on-boolean handler — fires when Space is pressed
 *       on a focused, editable boolean cell that does not have an active
 *       editor open.
 *
 * Both sites build a `kind: 'cell-edit'` `GridMutation` with `cells.length === 1`
 * (mirroring `useGridEditing.commitEdit`); `prevValue`, `prevDirty`, `nextValue`
 * are captured. On `undo()` the boolean reverts and
 * the dirty marker reverses; on `redo()` the toggle is re-applied.
 *
 * Each test also asserts the `config.undoRedo.enabled === false` opt-out:
 * the toggle still happens (the dispatch is NOT structurally short-circuited
 * per spec Behavior section), but the public ref methods return `false` and
 * the keyboard `Cmd+Z` is a `preventDefault`-then-no-op (no `onCellChange`
 * replay).
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import React, { useCallback, useState } from 'react';
import { render, fireEvent, cleanup, act, waitFor } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn, GridRef } from '@gridforge/react-core';

afterEach(() => {
  cleanup();
});

interface Row {
  id: number;
  active: boolean;
  name: string;
}

const baseRows: Row[] = [
  { id: 1, active: false, name: 'A' },
  { id: 2, active: true, name: 'B' },
  { id: 3, active: false, name: 'C' },
];

const columns: GridColumn<Row>[] = [
  { id: 'id', accessorKey: 'id', header: 'ID', size: 80 },
  {
    id: 'active',
    accessorKey: 'active',
    header: 'Active',
    size: 100,
    meta: { format: { type: 'boolean' } },
  },
  { id: 'name', accessorKey: 'name', header: 'Name', size: 140 },
];

/**
 * Stateful host with a mutable row array. Wraps GridForge so undo replays
 * (which fire `onCellChange(prevValue)`) actually update the cell display.
 * Mirrors the pattern in `Grid.undoRedo.cellEdit.test.tsx` /
 * `Grid.undoRedo.dirty.test.tsx` / `Grid.undoRedo.focus.test.tsx`.
 */
function HostedGrid({
  onCellChange,
  gridRef,
  undoRedoEnabled,
  initialRows = baseRows,
}: {
  onCellChange?: (rowIndex: number, columnId: string, value: any, row: any) => void;
  gridRef?: React.RefObject<GridRef | null>;
  undoRedoEnabled?: boolean;
  initialRows?: Row[];
}) {
  const [rows, setRows] = useState<Row[]>(() => initialRows.map((r) => ({ ...r })));
  const getCellValue = useCallback(
    (rowIndex: number, columnId: string) => (rows[rowIndex] as any)?.[columnId],
    [rows]
  );
  const handleCellChange = useCallback(
    (rowIndex: number, columnId: string, value: any, row: any) => {
      onCellChange?.(rowIndex, columnId, value, row);
      setRows((current) => {
        const next = current.slice();
        next[rowIndex] = { ...next[rowIndex], [columnId]: value };
        return next;
      });
    },
    [onCellChange]
  );
  return (
    <GridForge
      ref={gridRef ?? undefined}
      rows={rows}
      columns={columns}
      getCellValue={getCellValue}
      onCellChange={handleCellChange}
      config={{
        editing: { enabled: true, mode: 'inline', activation: ['double-click', 'enter', 'typing'] },
        ...(undoRedoEnabled !== undefined ? { undoRedo: { enabled: undoRedoEnabled } } : {}),
      }}
    />
  );
}

async function flushMicrotasks() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

function hasDirtyClass(container: HTMLElement, rowIndex: number, columnId: string): boolean {
  const host = container.querySelector(
    `[data-row-index="${rowIndex}"][data-column-id="${columnId}"]`
  );
  if (!host) return false;
  return (
    host.querySelector('.gf-cell-changed') != null ||
    (host as HTMLElement).classList.contains('gf-cell-changed')
  );
}

function activeRowColumn(): { rowIndex: number | null; columnId: string | null } {
  const ae = document.activeElement;
  const host = ae?.closest('[data-row-index][data-column-id]') as HTMLElement | null;
  if (!host) return { rowIndex: null, columnId: null };
  const rowAttr = host.getAttribute('data-row-index');
  const colAttr = host.getAttribute('data-column-id');
  return {
    rowIndex: rowAttr != null ? Number.parseInt(rowAttr, 10) : null,
    columnId: colAttr,
  };
}

describe('Direct-toggle undo / redo', () => {
  describe('(a) Read-state checkbox click', () => {
    it('Cmd+Z reverts the boolean toggle (value, dirty marker, focus, redo)', async () => {
      const onCellChange = vi.fn();
      const ref = React.createRef<GridRef>();
      const { container } = render(
        <HostedGrid onCellChange={onCellChange} gridRef={ref} />
      );

      // Pre-condition — clean cell, empty stacks.
      expect(hasDirtyClass(container, 0, 'active')).toBe(false);
      expect(ref.current!.canUndo()).toBe(false);
      expect(ref.current!.canRedo()).toBe(false);

      // Toggle via read-state checkbox click. The interactive checkbox is
      // rendered by `CheckboxReadView` inside the editable boolean cell; the
      // `onChange` handler routes through `EditorHost.handleBooleanReadToggle`
      // → `commitCellWithChangedTracking` direct-commit branch → dispatcher.
      const checkbox = container.querySelector(
        '[data-row-index="0"][data-column-id="active"] input[type="checkbox"]'
      ) as HTMLInputElement;
      expect(checkbox).toBeInTheDocument();
      expect(checkbox.disabled).toBe(false);

      act(() => {
        fireEvent.click(checkbox);
      });
      await flushMicrotasks();

      // The dispatcher's `dispatch` fires `onCellChange` once with nextValue.
      expect(onCellChange).toHaveBeenCalledTimes(1);
      expect(onCellChange.mock.calls[0][0]).toBe(0);
      expect(onCellChange.mock.calls[0][1]).toBe('active');
      expect(onCellChange.mock.calls[0][2]).toBe(true);

      // Cell is now dirty.
      await waitFor(() => {
        expect(hasDirtyClass(container, 0, 'active')).toBe(true);
      });
      expect(ref.current!.canUndo()).toBe(true);
      expect(ref.current!.canRedo()).toBe(false);

      // Cmd+Z reverts via onCellChange(prevValue=false).
      act(() => {
        fireEvent.keyDown(document, { key: 'z', metaKey: true });
      });
      await flushMicrotasks();

      expect(onCellChange).toHaveBeenCalledTimes(2);
      const undoCall = onCellChange.mock.calls[1];
      expect(undoCall[0]).toBe(0);
      expect(undoCall[1]).toBe('active');
      expect(undoCall[2]).toBe(false);

      // Dirty marker removed (prior-dirty was false).
      await waitFor(() => {
        expect(hasDirtyClass(container, 0, 'active')).toBe(false);
      });

      // Focus restored to the toggled cell (cells[0]).
      await waitFor(() => {
        const { rowIndex, columnId } = activeRowColumn();
        expect(rowIndex).toBe(0);
        expect(columnId).toBe('active');
      });

      // Cmd+Shift+Z re-applies the toggle.
      act(() => {
        fireEvent.keyDown(document, { key: 'z', metaKey: true, shiftKey: true });
      });
      await flushMicrotasks();
      expect(onCellChange).toHaveBeenCalledTimes(3);
      expect(onCellChange.mock.calls[2][2]).toBe(true);
      await waitFor(() => {
        expect(hasDirtyClass(container, 0, 'active')).toBe(true);
      });
    });

    it('Opt-out (config.undoRedo.enabled: false) — toggle happens; Cmd+Z is preventDefault-then-no-op', async () => {
      const onCellChange = vi.fn();
      const ref = React.createRef<GridRef>();
      const { container } = render(
        <HostedGrid onCellChange={onCellChange} gridRef={ref} undoRedoEnabled={false} />
      );

      const checkbox = container.querySelector(
        '[data-row-index="0"][data-column-id="active"] input[type="checkbox"]'
      ) as HTMLInputElement;

      act(() => {
        fireEvent.click(checkbox);
      });
      await flushMicrotasks();

      // Toggle still fires (dispatch is NOT structurally short-circuited).
      expect(onCellChange).toHaveBeenCalledTimes(1);
      expect(onCellChange.mock.calls[0][2]).toBe(true);

      // Public ref methods return false in opt-out mode.
      expect(ref.current!.canUndo()).toBe(false);
      expect(ref.current!.canRedo()).toBe(false);

      // Cmd+Z is preventDefault-then-no-op — onCellChange is not invoked again.
      onCellChange.mockClear();
      act(() => {
        fireEvent.keyDown(document, { key: 'z', metaKey: true });
      });
      await flushMicrotasks();
      expect(onCellChange).not.toHaveBeenCalled();
    });
  });

  describe('(b) Space-on-boolean (keyboard)', () => {
    it('Cmd+Z reverts the boolean toggle (value, dirty marker, focus, redo)', async () => {
      const onCellChange = vi.fn();
      const ref = React.createRef<GridRef>();
      const { container } = render(
        <HostedGrid onCellChange={onCellChange} gridRef={ref} />
      );

      // Pre-condition — row-1 (`active: true`) is clean.
      expect(hasDirtyClass(container, 1, 'active')).toBe(false);

      // Focus the boolean cell so the engine's `getFocusedCell()` resolves to
      // it. The cell host accepts focus (it's a `<div role="gridcell">` with
      // a `data-row-index` / `data-column-id`); clicking it both sets DOM
      // focus and updates the engine's focusedCellRef via the BaseCell
      // onFocus handler.
      const cellHost = container.querySelector(
        '[data-row-index="1"][data-column-id="active"]'
      ) as HTMLElement;
      expect(cellHost).toBeInTheDocument();
      act(() => {
        cellHost.focus();
        fireEvent.click(cellHost);
      });
      await flushMicrotasks();

      // Press Space on the focused boolean cell — engine's Space-on-boolean
      // branch (`keyboard.ts:387-450`) dispatches a `cell-edit` mutation
      // through the MutationDispatcher, flipping `true → false`.
      act(() => {
        fireEvent.keyDown(document, { key: ' ' });
      });
      await flushMicrotasks();

      expect(onCellChange).toHaveBeenCalledTimes(1);
      expect(onCellChange.mock.calls[0][0]).toBe(1);
      expect(onCellChange.mock.calls[0][1]).toBe('active');
      expect(onCellChange.mock.calls[0][2]).toBe(false);

      await waitFor(() => {
        expect(hasDirtyClass(container, 1, 'active')).toBe(true);
      });
      expect(ref.current!.canUndo()).toBe(true);
      expect(ref.current!.canRedo()).toBe(false);

      // Cmd+Z reverts via onCellChange(prevValue=true).
      act(() => {
        fireEvent.keyDown(document, { key: 'z', metaKey: true });
      });
      await flushMicrotasks();

      expect(onCellChange).toHaveBeenCalledTimes(2);
      const undoCall = onCellChange.mock.calls[1];
      expect(undoCall[0]).toBe(1);
      expect(undoCall[1]).toBe('active');
      expect(undoCall[2]).toBe(true);

      // Dirty marker removed (prior-dirty was false).
      await waitFor(() => {
        expect(hasDirtyClass(container, 1, 'active')).toBe(false);
      });

      // Focus restored to the toggled cell (cells[0]).
      await waitFor(() => {
        const { rowIndex, columnId } = activeRowColumn();
        expect(rowIndex).toBe(1);
        expect(columnId).toBe('active');
      });

      // Cmd+Shift+Z re-applies the toggle (back to false).
      act(() => {
        fireEvent.keyDown(document, { key: 'z', metaKey: true, shiftKey: true });
      });
      await flushMicrotasks();
      expect(onCellChange).toHaveBeenCalledTimes(3);
      expect(onCellChange.mock.calls[2][2]).toBe(false);
      await waitFor(() => {
        expect(hasDirtyClass(container, 1, 'active')).toBe(true);
      });
    });

    it('Opt-out (config.undoRedo.enabled: false) — Space toggle still fires; Cmd+Z is preventDefault-then-no-op', async () => {
      const onCellChange = vi.fn();
      const ref = React.createRef<GridRef>();
      const { container } = render(
        <HostedGrid onCellChange={onCellChange} gridRef={ref} undoRedoEnabled={false} />
      );

      const cellHost = container.querySelector(
        '[data-row-index="1"][data-column-id="active"]'
      ) as HTMLElement;
      act(() => {
        cellHost.focus();
        fireEvent.click(cellHost);
      });
      await flushMicrotasks();

      act(() => {
        fireEvent.keyDown(document, { key: ' ' });
      });
      await flushMicrotasks();

      // Toggle still fires (dispatcher is unconditionally threaded; the
      // opt-out enforces at the public ref/keyboard surface only).
      expect(onCellChange).toHaveBeenCalledTimes(1);
      expect(onCellChange.mock.calls[0][2]).toBe(false);

      // Public ref methods return false.
      expect(ref.current!.canUndo()).toBe(false);
      expect(ref.current!.canRedo()).toBe(false);

      // Cmd+Z is preventDefault-then-no-op.
      onCellChange.mockClear();
      act(() => {
        fireEvent.keyDown(document, { key: 'z', metaKey: true });
      });
      await flushMicrotasks();
      expect(onCellChange).not.toHaveBeenCalled();
    });
  });
});
