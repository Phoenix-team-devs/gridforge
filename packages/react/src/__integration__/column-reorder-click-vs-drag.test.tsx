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
 * Click-vs-drag disambiguation (spec tests #44–#46).
 */

afterEach(() => {
  cleanup();
  document.body.style.cursor = '';
  document.body.style.userSelect = '';
});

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
  { id: 'a', accessorKey: 'a', header: 'A', size: 100, sortable: true },
  { id: 'b', accessorKey: 'b', header: 'B', size: 100, sortable: true },
  { id: 'c', accessorKey: 'c', header: 'C', size: 100, sortable: true },
];

const getCellValue = (rowIndex: number, columnId: string) => {
  const row = rows[rowIndex];
  return row ? (row as Record<string, unknown>)[columnId] : undefined;
};

describe('column-reorder-click-vs-drag', () => {
  it('pointerdown + pointerup without movement fires sort', () => {
    const onSortChanged = vi.fn();
    const onColumnOrderChanged = vi.fn();
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        onSortChanged={onSortChanged}
        onColumnOrderChanged={onColumnOrderChanged}
        config={{ columnReorder: { enabled: true } }}
        style={{ width: 500, height: 200 }}
      />
    );
    installRectMocksAuto(container, { columns });
    const headerA = getHeaderCell(container, 'a');
    act(() => {
      headerA.dispatchEvent(
        new MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 50, clientY: 5 })
      );
    });
    act(() => {
      // No movement.
      document.dispatchEvent(
        new MouseEvent('pointerup', { bubbles: true, clientX: 50, clientY: 5 })
      );
    });
    // Native click follows for jsdom — fire it.
    fireEvent.click(headerA);
    expect(onSortChanged).toHaveBeenCalledTimes(1);
    expect(onColumnOrderChanged).not.toHaveBeenCalled();
  });

  it('pointerdown + 5px+ movement commits reorder and does NOT fire sort', () => {
    const onSortChanged = vi.fn();
    const onColumnOrderChanged = vi.fn();
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        onSortChanged={onSortChanged}
        onColumnOrderChanged={onColumnOrderChanged}
        config={{ columnReorder: { enabled: true } }}
        style={{ width: 500, height: 200 }}
      />
    );
    installRectMocksAuto(container, { columns });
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
    // jsdom doesn't auto-fire trailing click, but if it did, the synthesized
    // click would be consumed by `consumeTrailingClick`. Fire it to verify.
    fireEvent.click(headerA);
    expect(onColumnOrderChanged).toHaveBeenCalledTimes(1);
    expect(onSortChanged).not.toHaveBeenCalled();
  });

  it('pointerdown on resize handle does not initiate drag', () => {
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
          columnResize: { enabled: true },
        }}
        style={{ width: 500, height: 200 }}
      />
    );
    installRectMocksAuto(container, { columns });
    const resizeHandle = container.querySelector<HTMLElement>(
      '[data-resize-handle="true"][data-column-id="a"]'
    );
    if (!resizeHandle) throw new Error('no resize handle');
    act(() => {
      resizeHandle.dispatchEvent(
        new MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 95, clientY: 5 })
      );
    });
    // Movement that would otherwise promote.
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
    expect(onColumnOrderChanged).not.toHaveBeenCalled();
  });
});
