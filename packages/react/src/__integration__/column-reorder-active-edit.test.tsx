import { describe, it, expect, vi, afterEach } from 'vitest';
import React from 'react';
import { render, act, fireEvent, cleanup } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';
import {
  installRectMocksAuto,
  getHeaderCell,
} from './test-utils/column-reorder-harness';

/**
 * Active-edit commit-then-reorder behavior (spec tests #50, #51).
 *
 * Spec §4 "Pointer-down during an active edit" — the header's pointer-down
 * dispatches the existing `commitEditingCellFromInteraction` (the same
 * blur-commit path used by the sort header click). If commit succeeds, the
 * candidate gesture begins. If commit fails (validation error), the
 * candidate gesture is dropped and the active edit remains open.
 */

afterEach(() => cleanup());

interface Row {
  id: number;
  a: string;
  b: string;
  c: string;
}

const rows: Row[] = [
  { id: 1, a: 'a1', b: 'b1', c: 'c1' },
  { id: 2, a: 'a2', b: 'b2', c: 'c2' },
];

const columns: GridColumn<Row>[] = [
  { id: 'a', accessorKey: 'a', header: 'A', size: 100, editor: 'text' as any },
  { id: 'b', accessorKey: 'b', header: 'B', size: 100, editor: 'text' as any },
  { id: 'c', accessorKey: 'c', header: 'C', size: 100, editor: 'text' as any },
];

// Rect mocks delegated to the shared harness. The harness covers the
// unified-scroll fallback (`.gf-unified-scroll.gf-scrollable-section`) and
// the per-column rects derived from the pin configuration.

function getBodyCell(container: HTMLElement, rowIndex: number, cid: string): HTMLElement {
  const el = container.querySelector<HTMLElement>(
    `[data-column-id="${cid}"][data-row-index="${rowIndex}"]`
  );
  if (!el) throw new Error(`body cell not found for ${rowIndex}/${cid}`);
  return el;
}

describe('column-reorder-active-edit', () => {
  it('commit-then-reorder on successful commit', () => {
    const onCellChange = vi.fn();
    const onColumnOrderChanged = vi.fn();
    const localRows = rows.map((r) => ({ ...r }));
    const { container } = render(
      <GridForge
        rows={localRows}
        columns={columns}
        getCellValue={(i, cid) =>
          (localRows[i] as Record<string, unknown>)[cid]
        }
        onCellChange={(rowIndex: number, columnId: string, value: unknown) => {
          onCellChange(rowIndex, columnId, value);
          (localRows[rowIndex] as Record<string, unknown>)[columnId] = value;
        }}
        onColumnOrderChanged={onColumnOrderChanged}
        config={{
          columnReorder: { enabled: true },
          // Editing activation is grid-level: per-column `editor` only declares
          // which editor renders. Without `config.editing.activation` containing
          // a trigger, no double-click / single-click opens the editor.
          editing: { enabled: true, activation: ['double-click'] },
        }}
        style={{ width: 500, height: 200 }}
      />
    );
    installRectMocksAuto(container, { columns });
    // Open an edit on the body cell at (row 0, col 'a') by double-clicking.
    const cell = getBodyCell(container, 0, 'a');
    fireEvent.doubleClick(cell);
    // The cell should now contain an input (the editor).
    const input = container.querySelector<HTMLInputElement>('input.gf-cell-edit-input, input.gf-text-editor, input');
    if (input) {
      fireEvent.change(input, { target: { value: 'committed' } });
    }
    // Pointerdown on the header 'a' — per spec, this commits the edit then
    // begins the candidate drag.
    const headerA = getHeaderCell(container, 'a');
    act(() => {
      headerA.dispatchEvent(
        new MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 50, clientY: 5 })
      );
    });
    // Promote and drop.
    act(() => {
      document.dispatchEvent(
        new MouseEvent('pointermove', { bubbles: true, clientX: 250, clientY: 5 })
      );
    });
    act(() => {
      document.dispatchEvent(
        new MouseEvent('pointerup', { bubbles: true, clientX: 250, clientY: 5 })
      );
    });
    // Both the edit commit AND the reorder commit should have fired.
    expect(onCellChange).toHaveBeenCalled();
    expect(onColumnOrderChanged).toHaveBeenCalledTimes(1);
  });

  it('drag dropped when commit fails validation', () => {
    const onCellChange = vi.fn();
    const onColumnOrderChanged = vi.fn();
    const localRows = rows.map((r) => ({ ...r }));
    const columnsWithValidation: GridColumn<Row>[] = columns.map((c) => ({
      ...c,
      // Mark every value as invalid so commit always rejects. Per-column field
      // is `validators` (plural array), each returning either `true` (valid)
      // or an error message string.
      validators: [() => 'always invalid'],
    })) as any;
    const { container } = render(
      <GridForge
        rows={localRows}
        columns={columnsWithValidation}
        getCellValue={(i, cid) =>
          (localRows[i] as Record<string, unknown>)[cid]
        }
        onCellChange={onCellChange}
        onColumnOrderChanged={onColumnOrderChanged}
        config={{
          columnReorder: { enabled: true },
          editing: { enabled: true, activation: ['double-click'] },
        }}
        style={{ width: 500, height: 200 }}
      />
    );
    installRectMocksAuto(container, { columns });
    const cell = getBodyCell(container, 0, 'a');
    fireEvent.doubleClick(cell);
    const input = container.querySelector<HTMLInputElement>(
      'input.gf-cell-edit-input, input.gf-text-editor, input'
    );
    if (input) {
      fireEvent.change(input, { target: { value: 'invalid' } });
    }
    const headerA = getHeaderCell(container, 'a');
    act(() => {
      headerA.dispatchEvent(
        new MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 50, clientY: 5 })
      );
    });
    act(() => {
      document.dispatchEvent(
        new MouseEvent('pointermove', { bubbles: true, clientX: 250, clientY: 5 })
      );
    });
    act(() => {
      document.dispatchEvent(
        new MouseEvent('pointerup', { bubbles: true, clientX: 250, clientY: 5 })
      );
    });
    // Per spec: commit failed → drag dropped → no reorder commit.
    expect(onColumnOrderChanged).not.toHaveBeenCalled();
  });
});
