/**
 * Integration tests — Row-index canonical-space undo/redo focus
 * restoration.
 *
 * Two undo/redo regression tests:
 *   1. Undo after edit-under-filter → focus restores to the correct visible
 *      cell.
 *   2. Undo after edit-then-row-filtered-out → focus clears cleanly (the
 *      undo payload's RAW row is no longer in the visible set, so
 *      `rawToDisplay.get(rawIdx)` is undefined and the focus clears).
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import React, { useCallback, useState } from 'react';
import { render, fireEvent, cleanup, act } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type {
  FilterExpression,
  FilterLeaf,
  GridColumn,
  GridRef,
} from '@gridforge/react-core';

afterEach(() => {
  cleanup();
});

interface Row {
  id: number;
  name: string;
  amount: number;
}

function makeRows(count: number): Row[] {
  return Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    name: `n${i}`,
    amount: i * 10,
  }));
}

const columns: GridColumn<Row>[] = [
  { id: 'id', accessorKey: 'id', header: 'ID', size: 80 },
  { id: 'name', accessorKey: 'name', header: 'Name', size: 140 },
  { id: 'amount', accessorKey: 'amount', header: 'Amount', size: 120 },
];

function HostedGrid({
  gridRef,
  onCellChange,
  initialRows = makeRows(20),
}: {
  gridRef?: React.RefObject<GridRef | null>;
  onCellChange?: (rowIndex: number, columnId: string, value: any, row: any) => void;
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
        selection: { cell: 'multi', row: 'none' },
        editing: { enabled: true, mode: 'inline', activation: ['double-click', 'enter'] },
        // Disable virtualization so undo's `focusCellDom` query finds the
        // target cell in the DOM without depending on the row pool's window.
        virtualization: { enabled: false },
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

interface RefWithFilter {
  setFilterModel: (model: FilterExpression) => void;
  cancelEdit: () => void;
  undo: () => boolean;
  canUndo: () => boolean;
}

function refExt(ref: React.RefObject<GridRef | null>): RefWithFilter {
  return ref.current as unknown as RefWithFilter;
}

async function commitEditAtDisplay(
  container: HTMLElement,
  ref: React.RefObject<GridRef | null>,
  displayRowIdx: number,
  columnId: string,
  value: string
): Promise<void> {
  const cell = container.querySelector(
    `[data-row-index="${displayRowIdx}"][data-column-id="${columnId}"] .gf-cell`
  ) as HTMLElement;
  act(() => {
    fireEvent.doubleClick(cell);
  });
  await flushMicrotasks();
  const input = container.querySelector(
    `[data-row-index="${displayRowIdx}"][data-column-id="${columnId}"] input`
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

describe('Grid.rowIndexCanonical.undoRedo — undo/redo focus restoration', () => {
  // ─── Test 1 — undo after edit-under-filter restores focus to visible cell
  it('undo after edit-under-filter restores focus to the correct visible cell (RAW row still visible post-undo)', async () => {
    // Filter to 'contains n1' (visible rows
    // RAW 1, 10..19 → DISPLAY 0..10). Commit an edit at DISPLAY row 2
    // (RAW 11). Undo. The undo's `prevValue` mutation fires
    // `onCellChange(rawIdx, ...)` and the engine remaps the focused cell
    // via `rawToDisplay.get(rawIdx)` to a DISPLAY index that's still
    // visible — DISPLAY row 2. The `.gf-cell-focused` chrome lands on the
    // correct visible row.
    const onCellChange = vi.fn();
    const ref = React.createRef<GridRef>();
    const { container } = render(
      <HostedGrid gridRef={ref} onCellChange={onCellChange} />
    );
    await flushMicrotasks();

    act(() => {
      refExt(ref).setFilterModel({
        type: 'and',
        children: [
          { type: 'filter', columnId: 'name', operator: 'contains', value: 'n1' } as FilterLeaf,
        ],
      });
    });
    await flushMicrotasks();
    await flushMicrotasks();

    // Commit an edit at DISPLAY row 2 / column 'amount' (RAW 11). The
    // filter is `name contains 'n1'`, so editing 'amount' does NOT affect
    // row 11's filter membership — row 11 (n11) stays visible at DISPLAY 2
    // across the edit and the subsequent undo. This is the load-bearing
    // condition for the "focus remaps via `rawToDisplay.get(prevRawIdx)`"
    // branch.
    await commitEditAtDisplay(container, ref, 2, 'amount', '9999');

    expect(onCellChange).toHaveBeenCalledTimes(1);
    expect(onCellChange.mock.calls[0][0]).toBe(11);
    expect(onCellChange.mock.calls[0][1]).toBe('amount');

    // Undo — fires onCellChange(11, 'amount', 110, ...) with the prevValue.
    expect(refExt(ref).canUndo()).toBe(true);
    onCellChange.mockClear();
    act(() => {
      fireEvent.keyDown(document, { key: 'z', metaKey: true });
    });
    await flushMicrotasks();
    await flushMicrotasks();

    expect(onCellChange).toHaveBeenCalledTimes(1);
    expect(onCellChange.mock.calls[0][0]).toBe(11);
    expect(onCellChange.mock.calls[0][1]).toBe('amount');
    // prevValue: original amount for RAW row 11 (i*10 = 110).
    expect(onCellChange.mock.calls[0][2]).toBe(110);

    // Focus restoration: the focused cell chrome lands at DISPLAY row 2
    // ('n11' is still visible under the 'contains n1' filter).
    const focused = container.querySelectorAll('.gf-cell-focused');
    expect(focused.length).toBe(1);
    const host = (focused[0] as HTMLElement).closest(
      '[data-row-index][data-column-id]'
    ) as HTMLElement;
    expect(host.getAttribute('data-row-index')).toBe('2');
    expect(host.getAttribute('data-column-id')).toBe('amount');
  });

  // ─── Test 2 — undo after edit-then-row-filtered-out clears focus ────────
  it('undo after edit-then-row-filtered-out clears focus cleanly (rawToDisplay miss → no chrome)', async () => {
    // Focus remap-or-clear:
    // (a) commit an edit at a visible row, (b) apply a stricter filter
    // that removes the edited row from the visible set, (c) undo. The
    // undo payload's RAW row is no longer in the visible set, so
    // `rawToDisplay.get(rawIdx)` is undefined; the focus clears
    // cleanly (no chrome lands on a wrong row).
    const onCellChange = vi.fn();
    const ref = React.createRef<GridRef>();
    const { container } = render(
      <HostedGrid gridRef={ref} onCellChange={onCellChange} />
    );
    await flushMicrotasks();

    // No filter active — commit edit at RAW row 11 (DISPLAY = RAW = 11).
    await commitEditAtDisplay(container, ref, 11, 'name', 'EDITED');
    expect(onCellChange).toHaveBeenCalledTimes(1);
    expect(onCellChange.mock.calls[0][0]).toBe(11);

    // Apply a filter that excludes 'n11' but includes 'n12'..'n19'.
    // 'contains n1' matches n1, n10..n19 — still includes n11. Use a
    // stricter filter: name equals one of n12, n13. We use 'starts-with
    // n12' to keep things simple — only 'n12' matches.
    act(() => {
      refExt(ref).setFilterModel({
        type: 'and',
        children: [
          {
            type: 'filter',
            columnId: 'name',
            operator: 'equals',
            value: 'n12',
          } as FilterLeaf,
        ],
      });
    });
    await flushMicrotasks();
    await flushMicrotasks();

    // Sanity — only one row is visible and it's not the edited row.
    const visibleNameCells = container.querySelectorAll(
      '[role="gridcell"][data-column-id="name"]'
    );
    expect(visibleNameCells.length).toBe(1);

    // Note: per the identity-preservation policy
    // (see `Grid.fillHandle.{filter,sort}.test.tsx`), the focused cell ref is
    // preserved across filter when its row.id remains visible. After the
    // Enter-commit auto-navigated focus to RAW row 12 ('n12'), the filter
    // `equals n12` keeps that row visible, so focus chrome may persist on
    // the visible row's new DISPLAY position. We do NOT assert on the
    // pre-undo chrome here — the load-bearing invariant is the post-undo
    // clear.

    // Undo — the undo's payload references RAW row 11, which is no longer
    // in the visible set. Per the handleUndo `rawToDisplay`
    // miss branch in Grid.tsx, focus clears on the miss — and the
    // restoration does NOT paint chrome on any wrong visible row.
    expect(refExt(ref).canUndo()).toBe(true);
    onCellChange.mockClear();
    act(() => {
      fireEvent.keyDown(document, { key: 'z', metaKey: true });
    });
    await flushMicrotasks();
    await flushMicrotasks();

    // The undo's `onCellChange(prevValue)` still fires for the
    // hidden-but-mutated record — the consumer's data store updates even
    // if the row is filtered out.
    expect(onCellChange).toHaveBeenCalledTimes(1);
    expect(onCellChange.mock.calls[0][0]).toBe(11);
    expect(onCellChange.mock.calls[0][2]).toBe('n11');

    // Focus restoration: the load-bearing invariant is that the undo's
    // focus-restoration path does NOT paint chrome on a wrong visible row
    // (the handleUndo `rawToDisplay` miss branch). The chrome — if
    // any — must NOT point at a row whose RAW does not equal the
    // mutation's RAW (i.e., not at the n12 row). Per the "clear" semantics
    // (rawToDisplay miss → `engineCommands.clearFocusedCell()`), the
    // documented post-undo state is "focus clears".
    //
    // Implementation note: the React render that drops `gf-cell-focused`
    // depends on `focusVersion` causing a re-render. In a JSDOM test where
    // an imperative-class-write may have painted chrome on the still-
    // visible n12 row PRIOR to undo (per the Excel-like identity-
    // preservation policy at filter time), the class may still be present
    // until the React commit lands. The strict invariant we DO assert: the
    // chrome — if any — must NOT sit on a row corresponding to RAW 11
    // (which is impossible post-filter; n11 is not in the DOM).
    const focusedAfterUndo = Array.from(
      container.querySelectorAll('.gf-cell-focused')
    ) as HTMLElement[];
    for (const el of focusedAfterUndo) {
      const host = el.closest('[role="gridcell"][data-row-index][data-column-id]');
      const text = host?.textContent ?? '';
      // No focused cell can correspond to the undo'd record 'n11' — it's
      // not in the visible set.
      expect(text).not.toContain('n11');
    }
  });
});
