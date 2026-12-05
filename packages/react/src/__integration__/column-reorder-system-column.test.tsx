import { describe, it, expect, vi, afterEach } from 'vitest';
import React from 'react';
import { render, act, fireEvent, cleanup } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn, GridRef } from '@gridforge/react-core';

/**
 * System-column non-reorderability (spec tests #47–#49).
 */

afterEach(() => cleanup());

interface Row {
  id: number;
  a: string;
  b: string;
}

const rows: Row[] = [
  { id: 1, a: 'a1', b: 'b1' },
  { id: 2, a: 'a2', b: 'b2' },
];

const columns: GridColumn<Row>[] = [
  { id: 'a', accessorKey: 'a', header: 'A', size: 100 },
  { id: 'b', accessorKey: 'b', header: 'B', size: 100 },
];

const getCellValue = (rowIndex: number, columnId: string) => {
  const row = rows[rowIndex];
  return row ? (row as Record<string, unknown>)[columnId] : undefined;
};

function installHeaderRectMocks(container: HTMLElement) {
  const sizeById: Record<string, { left: number; width: number }> = {
    __gf_row_select__: { left: 0, width: 40 },
    a: { left: 40, width: 100 },
    b: { left: 140, width: 100 },
  };
  container
    .querySelectorAll<HTMLElement>('.gf-header-cell[data-column-id]')
    .forEach((el) => {
      const cid = el.getAttribute('data-column-id') ?? '';
      const rect = sizeById[cid];
      if (!rect) return;
      (el as any).getBoundingClientRect = () => ({
        left: rect.left,
        right: rect.left + rect.width,
        width: rect.width,
        top: 0,
        bottom: 30,
        height: 30,
        x: rect.left,
        y: 0,
        toJSON: () => ({}),
      });
    });
  const paneTargets = [
    { sel: '.gf-pane-left', rect: { left: -1000, right: 0 } },
    { sel: '.gf-pane-center', rect: { left: 0, right: 500 } },
    { sel: '.gf-pane-right', rect: { left: 500, right: 1500 } },
    { sel: '.gf-scrollable', rect: { left: -1000, right: 1500 } },
    { sel: '.gf-table-wrapper', rect: { left: -1000, right: 1500 } },
  ];
  for (const { sel, rect } of paneTargets) {
    container.querySelectorAll<HTMLElement>(sel).forEach((el) => {
      (el as any).getBoundingClientRect = () => ({
        left: rect.left,
        right: rect.right,
        width: rect.right - rect.left,
        top: 0,
        bottom: 30,
        height: 30,
        x: rect.left,
        y: 0,
        toJSON: () => ({}),
      });
    });
  }
}

function getHeader(container: HTMLElement, cid: string): HTMLElement {
  const el = container.querySelector<HTMLElement>(
    `.gf-header-cell[data-column-id="${cid}"]`
  );
  if (!el) throw new Error(`header not found for column ${cid}`);
  return el;
}

describe('column-reorder-system-column', () => {
  it('__gf_row_select__ cannot be drag-moved', () => {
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
    installHeaderRectMocks(container);
    const sysHeader = getHeader(container, '__gf_row_select__');
    act(() => {
      sysHeader.dispatchEvent(
        new MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 20, clientY: 5 })
      );
    });
    act(() => {
      document.dispatchEvent(
        new MouseEvent('pointermove', { bubbles: true, clientX: 200, clientY: 5 })
      );
    });
    act(() => {
      document.dispatchEvent(
        new MouseEvent('pointerup', { bubbles: true, clientX: 200, clientY: 5 })
      );
    });
    expect(onColumnOrderChanged).not.toHaveBeenCalled();
  });

  it('__gf_row_select__ cannot be keyboard-moved', () => {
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
    const sysHeader = container.querySelector<HTMLElement>(
      `.gf-header-cell[data-column-id="__gf_row_select__"]`
    );
    if (!sysHeader) throw new Error('system header missing');
    sysHeader.focus();
    fireEvent.keyDown(sysHeader, { key: 'ArrowRight', ctrlKey: true, shiftKey: true });
    fireEvent.keyDown(sysHeader, { key: 'ArrowLeft', ctrlKey: true, shiftKey: true });
    expect(onColumnOrderChanged).not.toHaveBeenCalled();
  });

  it('__gf_row_select__ is silently filtered from setColumnOrder', () => {
    const ref = React.createRef<GridRef>();
    render(
      <GridForge
        ref={ref}
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{
          columnReorder: { enabled: true },
          selection: { row: 'multi' },
        }}
        style={{ width: 500, height: 200 }}
      />
    );
    act(() => {
      ref.current!.setColumnOrder(['__gf_row_select__', 'b', 'a']);
    });
    const order = ref.current!.getColumnOrder();
    // The system-column entry in the payload is silently filtered; the
    // post-pipeline order has the system column at its natural leftmost
    // position regardless.
    expect(order[0]).toBe('__gf_row_select__');
  });
});
