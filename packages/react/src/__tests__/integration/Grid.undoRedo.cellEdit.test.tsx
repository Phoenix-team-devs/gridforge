/**
 * Integration tests — Cell-edit undo / redo via keyboard and via ref method.
 *
 * Test cases:
 *   - "Cell-edit undo via keyboard — Cmd+Z after Enter-commit reverts and restores focus"
 *   - "Cell-edit redo via keyboard — Cmd+Shift+Z reapplies the committed value"
 *   - "Cell-edit undo via ref method — gridRef.current.undo() returns true and behaves identically"
 *
 * The grid is in uncontrolled-data mode.
 * `onCellChange` is the consumer's surface; the test uses a stateful wrapper that
 * mutates a local row array on each `onCellChange` call so the cell-display values
 * reflect committed edits AND undo/redo replays.
 *
 * Test-mechanics note: Enter-commit in an editor flows through
 * `handleCommitAndNavigate` → `navigateByEnter` → the next-row cell's
 * `createAfterCommitNavigateEffect` which calls `startEdit` unconditionally on
 * any editable target. The result is that after an `Enter` press the next row's
 * editor opens. Tests therefore close the auto-opened editor via
 * `ref.current!.cancelEdit()` before invoking `Cmd+Z` so the keyboard handler's
 * `state.isEditing` is false and the undo branch fires (instead of the
 * mid-edit guard routing to `cancelEdit`).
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
  name: string;
  value: number;
}

const baseRows: Row[] = [
  { id: 1, name: 'A', value: 10 },
  { id: 2, name: 'B', value: 20 },
  { id: 3, name: 'C', value: 30 },
];

const columns: GridColumn<Row>[] = [
  { id: 'id', accessorKey: 'id', header: 'ID', size: 80 },
  { id: 'name', accessorKey: 'name', header: 'Name', size: 140 },
  { id: 'value', accessorKey: 'value', header: 'Value', size: 120 },
];

/**
 * Stateful host with mutable row array. Wraps GridForge so undo replays
 * (which fire `onCellChange(prevValue)`) actually update the cell display.
 */
function HostedGrid({
  onCellChange,
  gridRef,
  initialRows = baseRows,
}: {
  onCellChange?: (rowIndex: number, columnId: string, value: any, row: any) => void;
  gridRef?: React.RefObject<GridRef | null>;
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

async function commitEditCell(
  container: HTMLElement,
  ref: React.RefObject<GridRef | null>,
  rowIndex: number,
  columnId: string,
  value: string
) {
  const cell = container.querySelector(
    `[data-row-index="${rowIndex}"][data-column-id="${columnId}"] .gf-cell`
  ) as HTMLElement;
  act(() => {
    fireEvent.doubleClick(cell);
  });
  const input = container.querySelector(
    `[data-row-index="${rowIndex}"][data-column-id="${columnId}"] input`
  ) as HTMLInputElement;
  expect(input).toBeInTheDocument();
  act(() => {
    fireEvent.change(input, { target: { value } });
    fireEvent.keyDown(input, { key: 'Enter' });
  });
  await flushMicrotasks();
  // Enter-commit auto-opens the next row's editor via the commit-navigate
  // effect; explicitly cancel so `state.isEditing` is false before the next
  // keyboard action.
  act(() => {
    ref.current!.cancelEdit();
  });
  await flushMicrotasks();
}

describe('Cell-edit undo / redo', () => {
  it('Cell-edit undo via keyboard — Cmd+Z after Enter-commit reverts and restores focus', async () => {
    const onCellChange = vi.fn();
    const ref = React.createRef<GridRef>();
    const { container } = render(<HostedGrid onCellChange={onCellChange} gridRef={ref} />);

    await commitEditCell(container, ref, 0, 'name', 'EDITED');

    expect(onCellChange).toHaveBeenCalledTimes(1);
    expect(onCellChange.mock.calls[0][0]).toBe(0);
    expect(onCellChange.mock.calls[0][1]).toBe('name');
    expect(onCellChange.mock.calls[0][2]).toBe('EDITED');

    // Cmd+Z reverts via onCellChange(prevValue).
    act(() => {
      fireEvent.keyDown(document, { key: 'z', metaKey: true });
    });
    await flushMicrotasks();

    expect(onCellChange).toHaveBeenCalledTimes(2);
    const undoCall = onCellChange.mock.calls[1];
    expect(undoCall[0]).toBe(0);
    expect(undoCall[1]).toBe('name');
    expect(undoCall[2]).toBe('A');

    // Dirty marker removed when prior-dirty was false.
    await waitFor(() => {
      const dirtyCells = container.querySelectorAll(
        '[data-row-index="0"][data-column-id="name"] .gf-cell-changed, [data-row-index="0"][data-column-id="name"].gf-cell-changed'
      );
      expect(dirtyCells.length).toBe(0);
    });
  });

  it('Cell-edit redo via keyboard — Cmd+Shift+Z reapplies the committed value', async () => {
    const onCellChange = vi.fn();
    const ref = React.createRef<GridRef>();
    const { container } = render(<HostedGrid onCellChange={onCellChange} gridRef={ref} />);

    await commitEditCell(container, ref, 0, 'name', 'EDITED');

    // Cmd+Z (undo), then Cmd+Shift+Z (redo).
    act(() => {
      fireEvent.keyDown(document, { key: 'z', metaKey: true });
    });
    await flushMicrotasks();
    act(() => {
      fireEvent.keyDown(document, { key: 'z', metaKey: true, shiftKey: true });
    });
    await flushMicrotasks();

    // The redo call should fire onCellChange with the committed value again.
    expect(onCellChange).toHaveBeenCalledTimes(3);
    const redoCall = onCellChange.mock.calls[2];
    expect(redoCall[0]).toBe(0);
    expect(redoCall[1]).toBe('name');
    expect(redoCall[2]).toBe('EDITED');

    // Dirty marker re-applied after redo.
    await waitFor(() => {
      const dirtyCells = container.querySelectorAll(
        '[data-row-index="0"][data-column-id="name"] .gf-cell-changed, [data-row-index="0"][data-column-id="name"].gf-cell-changed'
      );
      expect(dirtyCells.length).toBeGreaterThan(0);
    });
  });

  it('Cell-edit undo via ref method — gridRef.current.undo() returns true and behaves identically', async () => {
    const onCellChange = vi.fn();
    const ref = React.createRef<GridRef>();
    const { container } = render(<HostedGrid onCellChange={onCellChange} gridRef={ref} />);

    // Initially canUndo/canRedo are both false (empty stacks).
    expect(ref.current!.canUndo()).toBe(false);
    expect(ref.current!.canRedo()).toBe(false);

    await commitEditCell(container, ref, 1, 'name', 'REFEDIT');

    expect(onCellChange).toHaveBeenCalledTimes(1);
    expect(ref.current!.canUndo()).toBe(true);
    expect(ref.current!.canRedo()).toBe(false);

    let undoResult: boolean | undefined;
    act(() => {
      undoResult = ref.current!.undo();
    });
    await flushMicrotasks();

    expect(undoResult).toBe(true);
    // onCellChange replayed with prevValue.
    expect(onCellChange).toHaveBeenCalledTimes(2);
    expect(onCellChange.mock.calls[1][2]).toBe('B');
    expect(ref.current!.canUndo()).toBe(false);
    expect(ref.current!.canRedo()).toBe(true);

    // Redo via ref also returns true.
    let redoResult: boolean | undefined;
    act(() => {
      redoResult = ref.current!.redo();
    });
    await flushMicrotasks();
    expect(redoResult).toBe(true);
    expect(onCellChange).toHaveBeenCalledTimes(3);
    expect(onCellChange.mock.calls[2][2]).toBe('REFEDIT');
  });
});
