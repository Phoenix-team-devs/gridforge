import { describe, it, expect, vi, afterEach } from 'vitest';
import React from 'react';
import { render, fireEvent, cleanup } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';

/**
 * Keyboard reorder (spec tests #38–#43 plus Observation #4: Ctrl+Shift+Right
 * when enabled === false is a no-op).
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
  { id: 'a', accessorKey: 'a', header: 'A', size: 100 },
  { id: 'b', accessorKey: 'b', header: 'B', size: 100 },
  { id: 'c', accessorKey: 'c', header: 'C', size: 100 },
];

const getCellValue = (rowIndex: number, columnId: string) => {
  const row = rows[rowIndex];
  return row ? (row as Record<string, unknown>)[columnId] : undefined;
};

function getHeader(container: HTMLElement, cid: string): HTMLElement {
  const el = container.querySelector<HTMLElement>(
    `.gf-header-cell[data-column-id="${cid}"]`
  );
  if (!el) throw new Error(`header not found for column ${cid}`);
  return el;
}

describe('column-reorder-keyboard', () => {
  it('Ctrl+Shift+Right moves one position right within pane', () => {
    const onColumnOrderChanged = vi.fn();
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        onColumnOrderChanged={onColumnOrderChanged}
        config={{ columnReorder: { enabled: true } }}
        style={{ width: 500, height: 200 }}
      />
    );
    const headerA = getHeader(container, 'a');
    headerA.focus();
    fireEvent.keyDown(headerA, { key: 'ArrowRight', ctrlKey: true, shiftKey: true });
    expect(onColumnOrderChanged).toHaveBeenCalledTimes(1);
  });

  it('Ctrl+Shift+Left moves one position left within pane', () => {
    const onColumnOrderChanged = vi.fn();
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        onColumnOrderChanged={onColumnOrderChanged}
        config={{ columnReorder: { enabled: true } }}
        style={{ width: 500, height: 200 }}
      />
    );
    const headerB = getHeader(container, 'b');
    headerB.focus();
    fireEvent.keyDown(headerB, { key: 'ArrowLeft', ctrlKey: true, shiftKey: true });
    expect(onColumnOrderChanged).toHaveBeenCalledTimes(1);
  });

  it('boundary at first pane position is a no-op (Ctrl+Shift+Left)', () => {
    const onColumnOrderChanged = vi.fn();
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        onColumnOrderChanged={onColumnOrderChanged}
        config={{ columnReorder: { enabled: true } }}
        style={{ width: 500, height: 200 }}
      />
    );
    const headerA = getHeader(container, 'a');
    headerA.focus();
    fireEvent.keyDown(headerA, { key: 'ArrowLeft', ctrlKey: true, shiftKey: true });
    expect(onColumnOrderChanged).not.toHaveBeenCalled();
  });

  it('boundary at last pane position is a no-op (Ctrl+Shift+Right)', () => {
    const onColumnOrderChanged = vi.fn();
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        onColumnOrderChanged={onColumnOrderChanged}
        config={{ columnReorder: { enabled: true } }}
        style={{ width: 500, height: 200 }}
      />
    );
    const headerC = getHeader(container, 'c');
    headerC.focus();
    fireEvent.keyDown(headerC, { key: 'ArrowRight', ctrlKey: true, shiftKey: true });
    expect(onColumnOrderChanged).not.toHaveBeenCalled();
  });

  it('does not cross pane boundaries', () => {
    const onColumnOrderChanged = vi.fn();
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        onColumnOrderChanged={onColumnOrderChanged}
        config={{
          columnReorder: { enabled: true },
          pinnedColumns: { left: ['a'] },
        }}
        style={{ width: 500, height: 200 }}
      />
    );
    // Press Ctrl+Shift+Right on the rightmost left-pinned header ('a') —
    // there is no other left-pinned column to swap with, and the binding does
    // NOT cross into the center pane. Expect a no-op.
    const headerA = getHeader(container, 'a');
    headerA.focus();
    fireEvent.keyDown(headerA, { key: 'ArrowRight', ctrlKey: true, shiftKey: true });
    expect(onColumnOrderChanged).not.toHaveBeenCalled();
  });

  it('system column __gf_row_select__ is never moved', () => {
    const onColumnOrderChanged = vi.fn();
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        onColumnOrderChanged={onColumnOrderChanged}
        config={{
          columnReorder: { enabled: true },
          selection: { row: 'multi' },
        }}
        style={{ width: 500, height: 200 }}
      />
    );
    const headerSys = container.querySelector<HTMLElement>(
      `.gf-header-cell[data-column-id="__gf_row_select__"]`
    );
    if (!headerSys) {
      throw new Error('expected the system row-selection header to render');
    }
    headerSys.focus();
    fireEvent.keyDown(headerSys, { key: 'ArrowRight', ctrlKey: true, shiftKey: true });
    fireEvent.keyDown(headerSys, { key: 'ArrowLeft', ctrlKey: true, shiftKey: true });
    expect(onColumnOrderChanged).not.toHaveBeenCalled();
  });

  it('non-reorderable column (reorderable: false) is never moved', () => {
    const columnsWithFlag: GridColumn<Row>[] = [
      { id: 'a', accessorKey: 'a', header: 'A', size: 100, reorderable: false } as any,
      { id: 'b', accessorKey: 'b', header: 'B', size: 100 },
      { id: 'c', accessorKey: 'c', header: 'C', size: 100 },
    ];
    const onColumnOrderChanged = vi.fn();
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columnsWithFlag}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        onColumnOrderChanged={onColumnOrderChanged}
        config={{ columnReorder: { enabled: true } }}
        style={{ width: 500, height: 200 }}
      />
    );
    const headerA = getHeader(container, 'a');
    headerA.focus();
    fireEvent.keyDown(headerA, { key: 'ArrowRight', ctrlKey: true, shiftKey: true });
    expect(onColumnOrderChanged).not.toHaveBeenCalled();
  });

  // Observation #4 — keyboard binding when the master switch is OFF must be
  // a no-op (must not commit, must not preventDefault on the keystroke).
  it('Observation #4 — Ctrl+Shift+Right when enabled === false is a no-op', () => {
    const onColumnOrderChanged = vi.fn();
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        onColumnOrderChanged={onColumnOrderChanged}
        config={{ columnReorder: { enabled: false } }}
        style={{ width: 500, height: 200 }}
      />
    );
    // When enabled is false, headers should not get tabIndex/onKeyDown for
    // reorder. If the header still receives keyDown events, the handler must
    // be a no-op.
    const headerA = getHeader(container, 'a');
    headerA.focus();
    fireEvent.keyDown(headerA, { key: 'ArrowRight', ctrlKey: true, shiftKey: true });
    expect(onColumnOrderChanged).not.toHaveBeenCalled();
  });
});
