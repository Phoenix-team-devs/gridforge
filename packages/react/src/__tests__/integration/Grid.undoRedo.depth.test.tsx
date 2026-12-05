/**
 * Integration test — Depth-limit eviction at the public-API level.
 *
 * Test case:
 *   - "Depth-limit eviction — depth: 3, four mutations, undo three then canUndo false"
 *
 * One paste gesture = one slot; this test uses cell-edit commits as the simplest
 * way to produce N distinct mutations.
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
  { id: 3, name: 'C' },
  { id: 4, name: 'D' },
  { id: 5, name: 'E' },
];

const columns: GridColumn<Row>[] = [
  { id: 'id', accessorKey: 'id', header: 'ID', size: 80 },
  { id: 'name', accessorKey: 'name', header: 'Name', size: 140 },
];

function HostedGrid({
  onCellChange,
  gridRef,
  depth,
}: {
  onCellChange?: (rowIndex: number, columnId: string, value: any, row: any) => void;
  gridRef?: React.RefObject<GridRef | null>;
  depth?: number;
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
        undoRedo: { depth },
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

async function commit(
  container: HTMLElement,
  ref: React.RefObject<GridRef | null>,
  rowIndex: number,
  value: string
) {
  const cell = container.querySelector(
    `[data-row-index="${rowIndex}"][data-column-id="name"] .gf-cell`
  ) as HTMLElement;
  act(() => {
    fireEvent.doubleClick(cell);
  });
  const input = container.querySelector(
    `[data-row-index="${rowIndex}"][data-column-id="name"] input`
  ) as HTMLInputElement;
  act(() => {
    fireEvent.change(input, { target: { value } });
    fireEvent.keyDown(input, { key: 'Enter' });
  });
  await flushMicrotasks();
  act(() => {
    ref.current!.cancelEdit();
  });
  await flushMicrotasks();
}

describe('Depth-limit eviction', () => {
  it('depth: 3 — four mutations, undo three times, then canUndo false; oldest mutation unreachable', async () => {
    const onCellChange = vi.fn();
    const ref = React.createRef<GridRef>();
    const { container } = render(
      <HostedGrid onCellChange={onCellChange} gridRef={ref} depth={3} />
    );

    // Four cell-edit commits.
    await commit(container, ref, 0, 'V0');
    await commit(container, ref, 1, 'V1');
    await commit(container, ref, 2, 'V2');
    await commit(container, ref, 3, 'V3');

    expect(onCellChange).toHaveBeenCalledTimes(4);
    expect(ref.current!.canUndo()).toBe(true);

    // Three undos succeed.
    const undoResults: boolean[] = [];
    for (let i = 0; i < 3; i++) {
      act(() => {
        undoResults.push(ref.current!.undo());
      });
      await flushMicrotasks();
    }
    expect(undoResults).toEqual([true, true, true]);

    // Fourth undo fails — the oldest (depth-3 cap dropped row 0's commit).
    let fourthUndoResult: boolean | undefined;
    act(() => {
      fourthUndoResult = ref.current!.undo();
    });
    await flushMicrotasks();
    expect(fourthUndoResult).toBe(false);
    expect(ref.current!.canUndo()).toBe(false);
  });
});
