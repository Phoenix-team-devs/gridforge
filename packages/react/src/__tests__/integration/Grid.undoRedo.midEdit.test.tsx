/**
 * Integration test — Mid-edit Cmd+Z cancels the active edit and does NOT pop
 * the undo stack.
 *
 * Test case:
 *   - "Mid-edit Cmd+Z — cancels the active edit and does NOT pop the undo stack"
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

function HostedGrid({
  onCellChange,
  gridRef,
}: {
  onCellChange?: (rowIndex: number, columnId: string, value: any, row: any) => void;
  gridRef?: React.RefObject<GridRef | null>;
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

describe('Mid-edit Cmd+Z', () => {
  it('Mid-edit Cmd+Z — cancels the active edit and does NOT pop the undo stack', async () => {
    const onCellChange = vi.fn();
    const ref = React.createRef<GridRef>();
    const { container } = render(<HostedGrid onCellChange={onCellChange} gridRef={ref} />);

    // First commit so the undo stack has one entry (the cell-edit mutation).
    const cell = container.querySelector(
      '[data-row-index="0"][data-column-id="name"] .gf-cell'
    ) as HTMLElement;
    act(() => {
      fireEvent.doubleClick(cell);
    });
    let input = container.querySelector(
      '[data-row-index="0"][data-column-id="name"] input'
    ) as HTMLInputElement;
    act(() => {
      fireEvent.change(input, { target: { value: 'FIRSTEDIT' } });
      fireEvent.keyDown(input, { key: 'Enter' });
    });
    await flushMicrotasks();
    // Close the auto-opened next-row editor so the stack has exactly 1 entry.
    act(() => {
      ref.current!.cancelEdit();
    });
    await flushMicrotasks();
    expect(onCellChange).toHaveBeenCalledTimes(1);
    expect(ref.current!.canUndo()).toBe(true);

    // Now open a NEW edit session in (1, name) and press Cmd+Z while editing.
    const cell1 = container.querySelector(
      '[data-row-index="1"][data-column-id="name"] .gf-cell'
    ) as HTMLElement;
    act(() => {
      fireEvent.doubleClick(cell1);
    });
    input = container.querySelector(
      '[data-row-index="1"][data-column-id="name"] input'
    ) as HTMLInputElement;
    expect(input).toBeInTheDocument();
    act(() => {
      fireEvent.change(input, { target: { value: 'DRAFT' } });
    });

    // Cmd+Z mid-edit: should cancel the edit, NOT pop the stack.
    onCellChange.mockClear();
    act(() => {
      fireEvent.keyDown(input, { key: 'z', metaKey: true });
    });
    await flushMicrotasks();

    // Editor is closed (no input present).
    const inputAfter = container.querySelector(
      '[data-row-index="1"][data-column-id="name"] input'
    );
    expect(inputAfter).toBeNull();
    // Stack still has the prior commit — undo is still available.
    expect(ref.current!.canUndo()).toBe(true);
    // No onCellChange was fired by the mid-edit Cmd+Z (cancelEdit only).
    expect(onCellChange).not.toHaveBeenCalled();

    // A subsequent Cmd+Z (now NOT editing) reverts the previous commit.
    act(() => {
      fireEvent.keyDown(document, { key: 'z', metaKey: true });
    });
    await flushMicrotasks();
    expect(onCellChange).toHaveBeenCalledTimes(1);
    expect(onCellChange.mock.calls[0][0]).toBe(0);
    expect(onCellChange.mock.calls[0][1]).toBe('name');
    expect(onCellChange.mock.calls[0][2]).toBe('A');
    expect(ref.current!.canUndo()).toBe(false);
  });
});
