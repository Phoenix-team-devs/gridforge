/**
 * Integration test — Cell-edit undo focus chrome single-cell invariant
 * (regression baseline for the focus triplet alignment).
 *
 * Confirms the triplet (`engineCommands.focusCell` +
 * `setFocusVersion` + `focusCellDom`) added to `handleUndo`
 * does NOT break the simpler case where `cells[0]` of the popped mutation
 * already equals engine focus (cell-edit). In that case the triplet is a
 * no-op on engine focus position but must still leave exactly one cell
 * chromed.
 *
 * `.gf-cell-focused` is
 * written exclusively by `useCellFocusManager.applyFocusClass`, lockstepped
 * with engine focus. Count === 1 on this surface IS the single-cell-chrome
 * invariant.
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
        selection: { cell: 'multi', row: 'none' },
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

describe('Grid.cellEdit.undoFocus — single-cell chrome invariant (baseline)', () => {
  it('cell-edit undo: single cell focused after Cmd+Z (regression baseline for triplet alignment)', async () => {
    const onCellChange = vi.fn();
    const ref = React.createRef<GridRef>();
    const { container } = render(<HostedGrid onCellChange={onCellChange} gridRef={ref} />);

    // Edit cell (2, 'name'), commit via Enter.
    const cell = container.querySelector(
      '[data-row-index="2"][data-column-id="name"] .gf-cell'
    ) as HTMLElement;
    act(() => {
      fireEvent.doubleClick(cell);
    });
    const input = container.querySelector(
      '[data-row-index="2"][data-column-id="name"] input'
    ) as HTMLInputElement;
    act(() => {
      fireEvent.change(input, { target: { value: 'EDITED' } });
      fireEvent.keyDown(input, { key: 'Enter' });
    });
    await flushMicrotasks();
    // Enter-commit auto-opens next row's editor; close before Cmd+Z so
    // `state.isEditing` is false (otherwise the mid-edit guard intercepts).
    act(() => {
      ref.current!.cancelEdit();
    });
    await flushMicrotasks();

    // Cmd+Z reverts the edit.
    act(() => {
      fireEvent.keyDown(document, { key: 'z', metaKey: true });
    });
    await flushMicrotasks();

    // Single-cell chrome invariant — exactly one .gf-cell-focused.
    const focused = Array.from(container.querySelectorAll('.gf-cell-focused')) as HTMLElement[];
    expect(focused.length).toBe(1);

    // The surviving chromed cell is cells[0] of the cell-edit mutation = (2, 'name').
    const host = focused[0].closest('[data-row-index][data-column-id]') as HTMLElement;
    expect(host).not.toBeNull();
    expect(host.getAttribute('data-row-index')).toBe('2');
    expect(host.getAttribute('data-column-id')).toBe('name');
  });
});
