import { describe, it, expect, vi, afterEach } from 'vitest';
import React from 'react';
import { render, act, cleanup, fireEvent } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn, GridRef } from '@gridforge/react-core';
import { installRectMocksAuto, getHeaderCell } from './test-utils/column-reorder-harness';

/**
 * Integration tests for `onColumnOrderChanged` callback semantics
 * (spec tests #23–#27 plus Observation #5 — pinnedColumns prop must not
 * be mutated by drag).
 *
 * Drag-source pointer events use the synthesized `MouseEvent('pointerdown')`
 * pattern from `__tests__/integration/Grid.columnResize.test.tsx` because
 * jsdom lacks PointerEvent.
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

// Rect mocks are delegated to the shared harness — see
// `./test-utils/column-reorder-harness.ts`. The harness pins each pane root
// (including the unified-scroll fallback at `.gf-unified-scroll.gf-scrollable-section`)
// and the per-column header rects to a coherent x-coordinate model derived
// from the pin configuration.

describe('onColumnOrderChanged (column-reorder-api)', () => {
  it('fires on user-gesture drop', () => {
    const onColumnOrderChanged = vi.fn();
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        onColumnOrderChanged={onColumnOrderChanged}
        config={{ columnReorder: { enabled: true } }}
        style={{ width: 400, height: 200 }}
      />
    );
    installRectMocksAuto(container, { columns });
    // The pane root rect is computed from header cells; the hit-test queries
    // `[data-column-id]` selectors inside the pane root. Build a synthetic
    // gesture from header 'a' to header 'c'.
    const sourceHeader = getHeaderCell(container, 'a');
    // Synthesized pointer events. The hook reads e.clientX from React events
    // and from document events; pointerId via Object.defineProperty fallback
    // is not needed here because jsdom emits MouseEvent with default values.
    act(() => {
      // pointerdown on the header (React event)
      sourceHeader.dispatchEvent(
        Object.assign(
          new MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 50 }),
          {}
        )
      );
      // React handler isn't on the bubbling path for jsdom's synthetic
      // events — we have to invoke the hook's react-attached handler
      // directly. The React-onto-DOM bridge calls dispatchEvent('pointerdown')
      // which fires the synthetic React event on the `<th>`. React's
      // synthetic system DOES respond, so the hook's `onPointerDown` fires.
    });
    act(() => {
      document.dispatchEvent(
        new MouseEvent('pointermove', { clientX: 250, clientY: 5, bubbles: true })
      );
    });
    act(() => {
      document.dispatchEvent(
        new MouseEvent('pointerup', { clientX: 250, clientY: 5, bubbles: true })
      );
    });
    // The callback should fire once if the implementation visibly reorders.
    // (If the implementation has a visible-order bug, the callback may not
    // fire and this test will fail — surfacing the bug.)
    expect(onColumnOrderChanged).toHaveBeenCalledTimes(1);
    const [newOrder, prevOrder] = onColumnOrderChanged.mock.calls[0];
    expect(newOrder).not.toEqual(prevOrder);
    expect(newOrder.length).toBe(prevOrder.length);
  });

  it('fires on programmatic setColumnOrder', () => {
    const ref = React.createRef<GridRef>();
    const onColumnOrderChanged = vi.fn();
    render(
      <GridForge
        ref={ref}
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        onColumnOrderChanged={onColumnOrderChanged}
        config={{ columnReorder: { enabled: true } }}
        style={{ width: 400, height: 200 }}
      />
    );
    act(() => {
      ref.current!.setColumnOrder(['c', 'a', 'b']);
    });
    expect(onColumnOrderChanged).toHaveBeenCalledTimes(1);
  });

  it('fires on Ctrl+Shift+Right keyboard move', () => {
    const onColumnOrderChanged = vi.fn();
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        onColumnOrderChanged={onColumnOrderChanged}
        config={{ columnReorder: { enabled: true } }}
        style={{ width: 400, height: 200 }}
      />
    );
    const header = getHeaderCell(container, 'a');
    header.focus();
    fireEvent.keyDown(header, { key: 'ArrowRight', ctrlKey: true, shiftKey: true });
    expect(onColumnOrderChanged).toHaveBeenCalledTimes(1);
  });

  it('suppressed on initial mount', () => {
    const onColumnOrderChanged = vi.fn();
    render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        onColumnOrderChanged={onColumnOrderChanged}
        config={{ columnReorder: { enabled: true } }}
        style={{ width: 400, height: 200 }}
      />
    );
    expect(onColumnOrderChanged).not.toHaveBeenCalled();
  });

  it('suppressed on no-op transitions', () => {
    const ref = React.createRef<GridRef>();
    const onColumnOrderChanged = vi.fn();
    render(
      <GridForge
        ref={ref}
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        onColumnOrderChanged={onColumnOrderChanged}
        config={{ columnReorder: { enabled: true } }}
        style={{ width: 400, height: 200 }}
      />
    );
    // Establish baseline (one emission).
    act(() => {
      ref.current!.setColumnOrder(['c', 'a', 'b']);
    });
    onColumnOrderChanged.mockClear();
    // Re-apply same order — no emission.
    act(() => {
      ref.current!.setColumnOrder(['c', 'a', 'b']);
    });
    expect(onColumnOrderChanged).not.toHaveBeenCalled();
  });

  // Observation #5 — auto-pin/unpin contract must NOT mutate the consumer's
  // `pinnedColumns` prop. The implementation maintains an additive delta layer;
  // the prop reference passed in by the consumer should be identical (by
  // `===`) before and after the drag.
  it('Observation #5 — consumer pinnedColumns prop is not mutated by cross-pane drop', () => {
    const pinnedColumns = { left: ['a'] };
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
          pinnedColumns,
        }}
        style={{ width: 400, height: 200 }}
      />
    );
    const leftBefore = pinnedColumns.left;
    const leftRefBefore = pinnedColumns;
    // Programmatic write that simulates a cross-pane drop (move 'a' from
    // left-pinned to center). The pinnedColumns prop reference should be
    // identical, and its `left` array reference should be identical.
    act(() => {
      ref.current!.setColumnOrder(['b', 'a', 'c']);
    });
    expect(pinnedColumns).toBe(leftRefBefore);
    expect(pinnedColumns.left).toBe(leftBefore);
    expect(pinnedColumns.left).toEqual(['a']);
  });
});
