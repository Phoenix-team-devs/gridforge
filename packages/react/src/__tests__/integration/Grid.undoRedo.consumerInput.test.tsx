/**
 * Integration test — Consumer Cmd+Z on an INPUT outside `.gf-cell` retains
 * native browser undo (the grid's keyboard handler short-circuits per the
 * lines-158-168 early-return in `keyboard.ts`).
 *
 * Test case:
 *   - "Consumer Cmd+Z on an INPUT outside .gf-cell — native browser undo preserved"
 *
 * The grid's handler only intercepts `Cmd+Z` when the event target is NOT an
 * INPUT/TEXTAREA/SELECT/contenteditable outside `.gf-cell`. When the target IS
 * such a form control outside `.gf-cell`, the handler returns early and
 * `onCellChange` is NOT fired by an undo replay. Native browser undo (which
 * jsdom does not simulate, but the absence of `preventDefault` is the testable
 * proxy) is preserved.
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

function HostedShell({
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
    <div>
      {/* Consumer-rendered INPUT lives in the same document, OUTSIDE any
          `.gf-cell` ancestor. Its `Cmd+Z` must not trigger a grid undo. */}
      <input data-testid="consumer-input" />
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
    </div>
  );
}

async function flushMicrotasks() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe('Consumer INPUT outside .gf-cell', () => {
  it('Cmd+Z on a consumer-rendered INPUT does NOT trigger the grid undo handler', async () => {
    const onCellChange = vi.fn();
    const ref = React.createRef<GridRef>();
    const { container, getByTestId } = render(
      <HostedShell onCellChange={onCellChange} gridRef={ref} />
    );

    // Prime the undo stack: commit one cell-edit so there IS a mutation to
    // (potentially) undo if the handler routes through.
    const cell = container.querySelector(
      '[data-row-index="0"][data-column-id="name"] .gf-cell'
    ) as HTMLElement;
    act(() => {
      fireEvent.doubleClick(cell);
    });
    const cellInput = container.querySelector(
      '[data-row-index="0"][data-column-id="name"] input'
    ) as HTMLInputElement;
    act(() => {
      fireEvent.change(cellInput, { target: { value: 'EDITED' } });
      fireEvent.keyDown(cellInput, { key: 'Enter' });
    });
    await flushMicrotasks();
    act(() => {
      ref.current!.cancelEdit();
    });
    await flushMicrotasks();

    expect(onCellChange).toHaveBeenCalledTimes(1);
    expect(ref.current!.canUndo()).toBe(true);

    // Fire Cmd+Z while the consumer INPUT is the event target.
    onCellChange.mockClear();
    const consumerInput = getByTestId('consumer-input') as HTMLInputElement;
    consumerInput.focus();
    act(() => {
      fireEvent.keyDown(consumerInput, { key: 'z', metaKey: true });
    });
    await flushMicrotasks();

    // The grid's undo handler did NOT fire — onCellChange remains untouched,
    // and the undo stack still has the mutation (canUndo true).
    expect(onCellChange).not.toHaveBeenCalled();
    expect(ref.current!.canUndo()).toBe(true);
  });
});
