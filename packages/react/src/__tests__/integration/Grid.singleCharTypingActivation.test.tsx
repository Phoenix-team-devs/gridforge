/**
 * Integration tests — Single-character typing-to-activate edit commits.
 *
 * The bug was that when `editing.activation` includes
 * `'typing'`, typing exactly ONE character into a focused (non-editing) cell
 * activated the editor with the typed character as the initial value but the
 * commit-path no-op suppression in `useEditCallbacks.commitCellWithChangedTracking`
 * compared the editor value to `getEditInitialBuffer()` (which had been
 * primed with the typed character) and short-circuited the commit on the
 * (false) basis that "nothing changed".
 *
 * The fix plumbs a `fromTyping` flag through the same shape as the existing
 * `fromClear` flag: `keyboard.ts` typing branch sets it on
 * `startEdit`, useGridEditing stores it in a session-local ref,
 * useEditCallbacks reads it via `getEditFromTyping()` and uses it to extend
 * the Layer 1 no-op gate to `!wasOpenedByClear && !wasOpenedByTyping`.
 *
 * Tests cover: Enter commit, Tab commit, blur commit, parser-applied commit,
 * undo of single-char commit, and a 2+-char partner test to assert no
 * regression on the established multi-char path.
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
  other: string;
}

const baseRows: Row[] = [
  { id: 1, name: 'Alpha', other: 'Bravo' },
  { id: 2, name: 'Charlie', other: 'Delta' },
];

function makeColumns(opts: { parser?: (s: string) => string } = {}): GridColumn<Row>[] {
  return [
    { id: 'id', accessorKey: 'id', header: 'ID', size: 60 },
    {
      id: 'name',
      accessorKey: 'name',
      header: 'Name',
      size: 140,
      ...(opts.parser
        ? { meta: { format: { type: 'string', parse: opts.parser } } }
        : {}),
    },
    { id: 'other', accessorKey: 'other', header: 'Other', size: 140 },
  ];
}

/**
 * Stateful host with mutable row array. Wraps GridForge so undo replays
 * (which fire `onCellChange(prevValue)`) actually update the cell display.
 * Mirrors the HostedGrid pattern in `Grid.undoRedo.cellEdit.test.tsx`.
 */
function HostedGrid({
  onCellChange,
  gridRef,
  initialRows = baseRows,
  columns,
}: {
  onCellChange?: (rowIndex: number, columnId: string, value: any, row: any) => void;
  gridRef?: React.RefObject<GridRef | null>;
  initialRows?: Row[];
  columns: GridColumn<Row>[];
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
      isCellEditable={() => true}
    />
  );
}

async function flushMicrotasks() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

/** Focus a cell (not via double-click — typing-to-activate requires a focused
 * non-editing cell, not an already-open editor). */
function focusCell(container: HTMLElement, rowIndex: number, columnId: string) {
  const cell = container.querySelector(
    `[data-row-index="${rowIndex}"][data-column-id="${columnId}"] .gf-cell`
  ) as HTMLElement;
  act(() => {
    fireEvent.mouseDown(cell);
    fireEvent.click(cell);
  });
  return cell;
}

/** Dispatch a keydown on `document` that the engine's keyboard handler routes
 * through the typing-activation branch. Mirrors the pattern used in
 * `Grid.keyboardNav.test.tsx` for focused-cell key events. */
function typeKeyOnGrid(_container: HTMLElement, key: string) {
  act(() => {
    fireEvent.keyDown(document, { key, bubbles: true });
  });
}

async function getActiveEditorInput(
  container: HTMLElement,
  rowIndex: number,
  columnId: string
): Promise<HTMLInputElement> {
  let input: HTMLInputElement | null = null;
  await waitFor(() => {
    input = container.querySelector(
      `[data-row-index="${rowIndex}"][data-column-id="${columnId}"] input`
    ) as HTMLInputElement | null;
    expect(input).toBeInTheDocument();
  });
  return input!;
}

describe('Single-character typing-to-activate edit commits', () => {
  it('single-char typing-to-activate + Enter commits the typed character with onCellChange', async () => {
    const onCellChange = vi.fn();
    const ref = React.createRef<GridRef>();
    const columns = makeColumns();
    const { container } = render(
      <HostedGrid onCellChange={onCellChange} gridRef={ref} columns={columns} />
    );

    focusCell(container, 0, 'name');
    typeKeyOnGrid(container, 'x');
    const input = await getActiveEditorInput(container, 0, 'name');

    // The keyboard typing branch primes the editor draft to the typed character.
    expect(input.value).toBe('x');

    act(() => {
      fireEvent.keyDown(input, { key: 'Enter' });
    });
    await flushMicrotasks();

    expect(onCellChange).toHaveBeenCalledTimes(1);
    const call = onCellChange.mock.calls[0];
    expect(call[0]).toBe(0);
    expect(call[1]).toBe('name');
    expect(call[2]).toBe('x');
    expect(call[3]).toEqual(expect.objectContaining({ name: 'Alpha' }));

    // Dirty marker applied.
    await waitFor(() => {
      const dirty = container.querySelectorAll(
        '[data-row-index="0"][data-column-id="name"] .gf-cell-changed, [data-row-index="0"][data-column-id="name"].gf-cell-changed'
      );
      expect(dirty.length).toBeGreaterThan(0);
    });
  });

  it('single-char typing-to-activate + Tab commits the typed character and navigates right', async () => {
    const onCellChange = vi.fn();
    const ref = React.createRef<GridRef>();
    const columns = makeColumns();
    const { container } = render(
      <HostedGrid onCellChange={onCellChange} gridRef={ref} columns={columns} />
    );

    focusCell(container, 0, 'name');
    typeKeyOnGrid(container, 'x');
    const input = await getActiveEditorInput(container, 0, 'name');

    act(() => {
      fireEvent.keyDown(input, { key: 'Tab' });
    });
    await flushMicrotasks();

    expect(onCellChange).toHaveBeenCalledTimes(1);
    const call = onCellChange.mock.calls[0];
    expect(call[0]).toBe(0);
    expect(call[1]).toBe('name');
    expect(call[2]).toBe('x');
  });

  it('single-char typing-to-activate + blur (click another cell) commits the typed character', async () => {
    const onCellChange = vi.fn();
    const ref = React.createRef<GridRef>();
    const columns = makeColumns();
    const { container } = render(
      <HostedGrid onCellChange={onCellChange} gridRef={ref} columns={columns} />
    );

    focusCell(container, 0, 'name');
    typeKeyOnGrid(container, 'x');
    const input = await getActiveEditorInput(container, 0, 'name');
    expect(input.value).toBe('x');

    const otherCell = container.querySelector(
      '[data-row-index="1"][data-column-id="other"] .gf-cell'
    ) as HTMLElement;
    act(() => {
      fireEvent.blur(input);
      fireEvent.mouseDown(otherCell);
      fireEvent.click(otherCell);
    });
    await flushMicrotasks();

    expect(onCellChange).toHaveBeenCalledTimes(1);
    const call = onCellChange.mock.calls[0];
    expect(call[0]).toBe(0);
    expect(call[1]).toBe('name');
    expect(call[2]).toBe('x');
  });

  it('single-char typing-to-activate with custom parser commits the parsed typed character', async () => {
    const onCellChange = vi.fn();
    const ref = React.createRef<GridRef>();
    const columns = makeColumns({ parser: (s: string) => s.toUpperCase() });
    const { container } = render(
      <HostedGrid onCellChange={onCellChange} gridRef={ref} columns={columns} />
    );

    focusCell(container, 0, 'name');
    typeKeyOnGrid(container, 'x');
    const input = await getActiveEditorInput(container, 0, 'name');

    act(() => {
      fireEvent.keyDown(input, { key: 'Enter' });
    });
    await flushMicrotasks();

    expect(onCellChange).toHaveBeenCalledTimes(1);
    const call = onCellChange.mock.calls[0];
    expect(call[0]).toBe(0);
    expect(call[1]).toBe('name');
    expect(call[2]).toBe('X');
  });

  it('single-char typing-to-activate undo reverts the cell to original value', async () => {
    const onCellChange = vi.fn();
    const ref = React.createRef<GridRef>();
    const columns = makeColumns();
    const { container } = render(
      <HostedGrid onCellChange={onCellChange} gridRef={ref} columns={columns} />
    );

    focusCell(container, 0, 'name');
    typeKeyOnGrid(container, 'x');
    const input = await getActiveEditorInput(container, 0, 'name');

    act(() => {
      fireEvent.keyDown(input, { key: 'Enter' });
    });
    await flushMicrotasks();

    expect(onCellChange).toHaveBeenCalledTimes(1);
    expect(onCellChange.mock.calls[0][2]).toBe('x');
    expect(ref.current!.canUndo()).toBe(true);

    // Enter-commit auto-opens the next row's editor via the commit-navigate
    // effect; close it explicitly so the undo branch fires (per the mid-edit
    // guard pattern in Grid.undoRedo.cellEdit.test.tsx).
    act(() => {
      ref.current!.cancelEdit();
    });
    await flushMicrotasks();

    let undoResult: boolean | undefined;
    act(() => {
      undoResult = ref.current!.undo();
    });
    await flushMicrotasks();
    expect(undoResult).toBe(true);

    expect(onCellChange).toHaveBeenCalledTimes(2);
    const undoCall = onCellChange.mock.calls[1];
    expect(undoCall[0]).toBe(0);
    expect(undoCall[1]).toBe('name');
    expect(undoCall[2]).toBe('Alpha');

    // Dirty marker removed when prior-dirty was false.
    await waitFor(() => {
      const dirty = container.querySelectorAll(
        '[data-row-index="0"][data-column-id="name"] .gf-cell-changed, [data-row-index="0"][data-column-id="name"].gf-cell-changed'
      );
      expect(dirty.length).toBe(0);
    });
  });

  // -------------------------------------------------------------------------
  // Regression Coverage row 4 of the Investigation: 2+-char partner control.
  // -------------------------------------------------------------------------
  it('2+-char typing-to-activate + Enter still commits, and undo reverts (no regression)', async () => {
    const onCellChange = vi.fn();
    const ref = React.createRef<GridRef>();
    const columns = makeColumns();
    const { container } = render(
      <HostedGrid onCellChange={onCellChange} gridRef={ref} columns={columns} />
    );

    focusCell(container, 0, 'name');
    typeKeyOnGrid(container, 'x');
    const input = await getActiveEditorInput(container, 0, 'name');
    // Append a second character — the typed-char editor draft is 'x' from the
    // typing branch; React's controlled input mirrors that. Typing the second
    // char is modeled here by setting the value to 'xy' via fireEvent.change.
    act(() => {
      fireEvent.change(input, { target: { value: 'xy' } });
    });

    act(() => {
      fireEvent.keyDown(input, { key: 'Enter' });
    });
    await flushMicrotasks();

    expect(onCellChange).toHaveBeenCalledTimes(1);
    expect(onCellChange.mock.calls[0][2]).toBe('xy');

    act(() => {
      ref.current!.cancelEdit();
    });
    await flushMicrotasks();

    let undoResult: boolean | undefined;
    act(() => {
      undoResult = ref.current!.undo();
    });
    await flushMicrotasks();
    expect(undoResult).toBe(true);
    expect(onCellChange).toHaveBeenCalledTimes(2);
    expect(onCellChange.mock.calls[1][2]).toBe('Alpha');
  });
});
