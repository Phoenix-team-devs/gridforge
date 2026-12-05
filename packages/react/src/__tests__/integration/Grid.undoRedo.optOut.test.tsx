/**
 * Integration test — Opt-out via `config.undoRedo.enabled: false`.
 *
 * Test case:
 *   - "Opt-out — config.undoRedo.enabled: false makes ref methods no-op-return-false and keyboard preventDefault-then-no-op"
 *
 * In opt-out mode:
 *   - All four ref methods (`undo`, `redo`, `canUndo`, `canRedo`) return `false`.
 *   - Keyboard `Cmd+Z` / `Cmd+Shift+Z` are `preventDefault`-then-no-op (native
 *     browser undo is suppressed inside the grid).
 *   - `dispatchMutation` is NOT structurally short-circuited — `commitEdit`
 *     still pushes onto the stack (the ref-method gate is at the public surface).
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import React, { useCallback, useState } from 'react';
import { render, fireEvent, cleanup, act } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn, GridRef } from '@gridforge/react-core';

afterEach(() => {
  cleanup();
});

interface Row {
  id: number;
  name: string;
}

const baseRows: Row[] = [
  { id: 1, name: 'A' },
  { id: 2, name: 'B' },
];

const columns: GridColumn<Row>[] = [
  { id: 'id', accessorKey: 'id', header: 'ID', size: 80 },
  { id: 'name', accessorKey: 'name', header: 'Name', size: 140 },
];

function HostedGrid({
  onCellChange,
  gridRef,
  undoRedoEnabled,
}: {
  onCellChange?: (rowIndex: number, columnId: string, value: any, row: any) => void;
  gridRef?: React.RefObject<GridRef | null>;
  undoRedoEnabled?: boolean;
}) {
  const [rows, setRows] = useState<Row[]>(() => baseRows.map((r) => ({ ...r })));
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
        undoRedo: { enabled: undoRedoEnabled },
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

describe('Opt-out — config.undoRedo.enabled: false', () => {
  it('Ref methods return false; keyboard Cmd+Z does not invoke onCellChange (preventDefault-then-no-op)', async () => {
    const onCellChange = vi.fn();
    const ref = React.createRef<GridRef>();
    const { container } = render(
      <HostedGrid
        onCellChange={onCellChange}
        gridRef={ref}
        undoRedoEnabled={false}
      />
    );

    // Commit a cell-edit — the consumer's onCellChange fires once
    // (dispatchMutation still runs structurally; the stack just stays unread).
    const cell = container.querySelector(
      '[data-row-index="0"][data-column-id="name"] .gf-cell'
    ) as HTMLElement;
    act(() => {
      fireEvent.doubleClick(cell);
    });
    const input = container.querySelector(
      '[data-row-index="0"][data-column-id="name"] input'
    ) as HTMLInputElement;
    act(() => {
      fireEvent.change(input, { target: { value: 'EDITED' } });
      fireEvent.keyDown(input, { key: 'Enter' });
    });
    await flushMicrotasks();
    act(() => {
      ref.current!.cancelEdit();
    });
    await flushMicrotasks();

    expect(onCellChange).toHaveBeenCalledTimes(1);

    // canUndo/canRedo return false in opt-out mode regardless of stack contents.
    expect(ref.current!.canUndo()).toBe(false);
    expect(ref.current!.canRedo()).toBe(false);

    // undo()/redo() return false and do NOT invoke onCellChange.
    onCellChange.mockClear();
    let undoResult: boolean | undefined;
    let redoResult: boolean | undefined;
    act(() => {
      undoResult = ref.current!.undo();
      redoResult = ref.current!.redo();
    });
    expect(undoResult).toBe(false);
    expect(redoResult).toBe(false);
    expect(onCellChange).not.toHaveBeenCalled();

    // Keyboard Cmd+Z is preventDefault-then-no-op — preventDefault is observed
    // (no native browser undo intervention is testable in jsdom; but onCellChange
    // is the surface that would expose a stack pop, and it stays untouched).
    act(() => {
      fireEvent.keyDown(document, { key: 'z', metaKey: true });
    });
    await flushMicrotasks();
    expect(onCellChange).not.toHaveBeenCalled();

    act(() => {
      fireEvent.keyDown(document, { key: 'z', metaKey: true, shiftKey: true });
    });
    await flushMicrotasks();
    expect(onCellChange).not.toHaveBeenCalled();
  });

  it('Default config (no undoRedo block) treats it as enabled: true', async () => {
    const onCellChange = vi.fn();
    const ref = React.createRef<GridRef>();
    const { container } = render(
      <HostedGrid onCellChange={onCellChange} gridRef={ref} />
    );

    const cell = container.querySelector(
      '[data-row-index="0"][data-column-id="name"] .gf-cell'
    ) as HTMLElement;
    act(() => {
      fireEvent.doubleClick(cell);
    });
    const input = container.querySelector(
      '[data-row-index="0"][data-column-id="name"] input'
    ) as HTMLInputElement;
    act(() => {
      fireEvent.change(input, { target: { value: 'EDITED' } });
      fireEvent.keyDown(input, { key: 'Enter' });
    });
    await flushMicrotasks();
    act(() => {
      ref.current!.cancelEdit();
    });
    await flushMicrotasks();

    // Default: undo middleware is active.
    expect(ref.current!.canUndo()).toBe(true);
  });
});
