/**
 * Integration test — Dirty-marker reversibility on undo / re-application on redo.
 *
 * Test case:
 *   - "Dirty-marker reversibility — undo removes the marker when prior-dirty
 *      was false; redo re-applies"
 *
 * On forward dispatch every tuple's cell becomes dirty (`addChangedCell`).
 * On undo, tuples whose `prevDirty === false` have `removeChangedCell` called;
 * tuples whose `prevDirty === true` remain dirty (the cell was already dirty
 * before the mutation). On redo every tuple's cell becomes dirty again.
 *
 * DOM surface: the `.gf-cell-changed` class is applied to the cell's inner
 * `.gf-cell` element when the cell is in the changedCells set and not currently
 * editing.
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

function hasDirtyClass(container: HTMLElement, rowIndex: number, columnId: string): boolean {
  const host = container.querySelector(
    `[data-row-index="${rowIndex}"][data-column-id="${columnId}"]`
  );
  if (!host) return false;
  // The `.gf-cell-changed` may be on the inner `.gf-cell` OR on the host (older
  // EditorHost layer). Check both.
  return (
    host.querySelector('.gf-cell-changed') != null ||
    (host as HTMLElement).classList.contains('gf-cell-changed')
  );
}

describe('Dirty-marker reversibility on undo/redo', () => {
  it('Before commit: no dirty marker; after commit: dirty; after undo: marker removed (prior-dirty=false)', async () => {
    const onCellChange = vi.fn();
    const ref = React.createRef<GridRef>();
    const { container } = render(<HostedGrid onCellChange={onCellChange} gridRef={ref} />);

    expect(hasDirtyClass(container, 0, 'name')).toBe(false);

    // Commit edit.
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
      fireEvent.change(input, { target: { value: 'NEW' } });
      fireEvent.keyDown(input, { key: 'Enter' });
    });
    await flushMicrotasks();
    act(() => {
      ref.current!.cancelEdit();
    });
    await flushMicrotasks();

    await waitFor(() => {
      expect(hasDirtyClass(container, 0, 'name')).toBe(true);
    });

    // Undo — prior-dirty was false, so marker is removed.
    act(() => {
      ref.current!.undo();
    });
    await flushMicrotasks();
    await waitFor(() => {
      expect(hasDirtyClass(container, 0, 'name')).toBe(false);
    });

    // Redo — marker is re-applied.
    act(() => {
      ref.current!.redo();
    });
    await flushMicrotasks();
    await waitFor(() => {
      expect(hasDirtyClass(container, 0, 'name')).toBe(true);
    });
  });

  it('When prior-dirty was true: undo does NOT remove the marker (cell stays dirty)', async () => {
    const onCellChange = vi.fn();
    const ref = React.createRef<GridRef>();
    const { container } = render(<HostedGrid onCellChange={onCellChange} gridRef={ref} />);

    // First commit makes the cell dirty.
    let cell = container.querySelector(
      '[data-row-index="0"][data-column-id="name"] .gf-cell'
    ) as HTMLElement;
    act(() => {
      fireEvent.doubleClick(cell);
    });
    let input = container.querySelector(
      '[data-row-index="0"][data-column-id="name"] input'
    ) as HTMLInputElement;
    act(() => {
      fireEvent.change(input, { target: { value: 'FIRST' } });
      fireEvent.keyDown(input, { key: 'Enter' });
    });
    await flushMicrotasks();
    act(() => {
      ref.current!.cancelEdit();
    });
    await flushMicrotasks();
    expect(hasDirtyClass(container, 0, 'name')).toBe(true);

    // Second commit on the same cell — prior-dirty IS true for this mutation.
    cell = container.querySelector(
      '[data-row-index="0"][data-column-id="name"] .gf-cell'
    ) as HTMLElement;
    act(() => {
      fireEvent.doubleClick(cell);
    });
    input = container.querySelector(
      '[data-row-index="0"][data-column-id="name"] input'
    ) as HTMLInputElement;
    act(() => {
      fireEvent.change(input, { target: { value: 'SECOND' } });
      fireEvent.keyDown(input, { key: 'Enter' });
    });
    await flushMicrotasks();
    act(() => {
      ref.current!.cancelEdit();
    });
    await flushMicrotasks();
    expect(hasDirtyClass(container, 0, 'name')).toBe(true);

    // Undo the second commit — prior-dirty was true, so cell stays dirty.
    act(() => {
      ref.current!.undo();
    });
    await flushMicrotasks();
    expect(hasDirtyClass(container, 0, 'name')).toBe(true);

    // Undo the first commit — prior-dirty was false, marker removed.
    act(() => {
      ref.current!.undo();
    });
    await flushMicrotasks();
    await waitFor(() => {
      expect(hasDirtyClass(container, 0, 'name')).toBe(false);
    });
  });
});
