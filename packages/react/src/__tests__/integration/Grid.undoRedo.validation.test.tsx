/**
 * Integration test — Validation-failed commits do NOT enter the undo stack.
 *
 * Test case:
 *   - "Validation-failed commit — does not enter the undo stack"
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import React, { useCallback, useState } from 'react';
import { render, fireEvent, cleanup, act, waitFor } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn, GridRef, Validator } from '@gridforge/react-core';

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

// Validator that rejects any 'INVALID' value. Returns `true` on pass and an
// error string on fail (per `Validator` contract in
// `packages/core/src/contracts.ts:316` — `boolean | string`).
const rejectInvalid: Validator = (value) => {
  if (value === 'INVALID') return 'Not allowed';
  return true;
};

const columns: GridColumn<Row>[] = [
  { id: 'id', accessorKey: 'id', header: 'ID', size: 80 },
  {
    id: 'name',
    accessorKey: 'name',
    header: 'Name',
    size: 140,
    validators: [rejectInvalid],
  },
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

describe('Validation-failed commit', () => {
  it('A failed validation does NOT push onto the undo stack', async () => {
    const onCellChange = vi.fn();
    const ref = React.createRef<GridRef>();
    const { container } = render(<HostedGrid onCellChange={onCellChange} gridRef={ref} />);

    expect(ref.current!.canUndo()).toBe(false);

    // Attempt to commit 'INVALID' — validator rejects.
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
      fireEvent.change(input, { target: { value: 'INVALID' } });
      fireEvent.keyDown(input, { key: 'Enter' });
    });
    await flushMicrotasks();
    // Validation message visible; commit blocked; editor stays open.
    await waitFor(() => {
      expect(container.querySelector('[data-row-index="0"][data-column-id="name"] input')).toBeInTheDocument();
    });
    expect(onCellChange).not.toHaveBeenCalled();
    // Stack stayed empty — the failed commit did NOT push.
    expect(ref.current!.canUndo()).toBe(false);

    // Now type a valid value into the still-open editor and commit — the stack
    // gains exactly one entry.
    const input2 = container.querySelector(
      '[data-row-index="0"][data-column-id="name"] input'
    ) as HTMLInputElement;
    act(() => {
      fireEvent.change(input2, { target: { value: 'GOOD' } });
    });
    act(() => {
      fireEvent.keyDown(input2, { key: 'Enter' });
    });
    await flushMicrotasks();
    act(() => {
      ref.current!.cancelEdit();
    });
    await flushMicrotasks();

    expect(onCellChange).toHaveBeenCalledTimes(1);
    expect(onCellChange.mock.calls[0][2]).toBe('GOOD');
    expect(ref.current!.canUndo()).toBe(true);

    // Single Cmd+Z reverts to 'A' (NOT to 'INVALID').
    act(() => {
      fireEvent.keyDown(document, { key: 'z', metaKey: true });
    });
    await flushMicrotasks();
    expect(onCellChange).toHaveBeenCalledTimes(2);
    expect(onCellChange.mock.calls[1][2]).toBe('A');
    expect(ref.current!.canUndo()).toBe(false);
  });
});
