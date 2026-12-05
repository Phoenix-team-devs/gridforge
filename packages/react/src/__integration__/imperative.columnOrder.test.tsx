import { describe, it, expect, vi, afterEach } from 'vitest';
import React from 'react';
import { render, act, cleanup } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn, GridRef } from '@gridforge/react-core';

/**
 * Programmatic-API unit tests for `setColumnOrder` / `getColumnOrder`.
 *
 * Covers spec tests #13–#22. The tests exercise the imperative ref API
 * directly; the integration semantics (commit triggers `onColumnOrderChanged`,
 * selection-clear effect fires, drag DOM updates) are covered in the
 * integration suite under `packages/react/src/__integration__/`.
 *
 * The imperative methods are gated by
 * `config.columnReorder.enabled === true`. Every test in this file enables the
 * master switch unless explicitly testing the disabled path.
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

function renderEnabledGrid(overrides: Partial<React.ComponentProps<typeof GridForge>> = {}) {
  const ref = React.createRef<GridRef>();
  const onColumnOrderChanged = vi.fn();
  const utils = render(
    <GridForge
      ref={ref}
      rows={rows}
      columns={columns}
      getCellValue={getCellValue}
      onCellChange={() => {}}
      onColumnOrderChanged={onColumnOrderChanged}
      config={{ columnReorder: { enabled: true } }}
      style={{ width: 400, height: 200 }}
      {...overrides}
    />
  );
  return { ref, onColumnOrderChanged, ...utils };
}

describe('imperative setColumnOrder / getColumnOrder', () => {
  it('setColumnOrder — unknown ids are silently filtered', () => {
    const { ref } = renderEnabledGrid();
    expect(() =>
      act(() => {
        ref.current!.setColumnOrder(['a', 'doesNotExist', 'c']);
      })
    ).not.toThrow();
    const order = ref.current!.getColumnOrder();
    // The unknown id is filtered; the omitted-but-extant id `b` is appended.
    // Order: ['a', 'c', 'b'] (a, c kept; b appended in natural position past c).
    expect(order).toEqual(['a', 'c', 'b']);
  });

  it('setColumnOrder — null and undefined are runtime no-ops', () => {
    const { ref, onColumnOrderChanged } = renderEnabledGrid();
    // Establish a baseline order, then capture the call count.
    act(() => {
      ref.current!.setColumnOrder(['c', 'a', 'b']);
    });
    onColumnOrderChanged.mockClear();
    const beforeOrder = ref.current!.getColumnOrder();
    act(() => {
      ref.current!.setColumnOrder(null);
    });
    act(() => {
      ref.current!.setColumnOrder(undefined);
    });
    expect(ref.current!.getColumnOrder()).toEqual(beforeOrder);
    expect(onColumnOrderChanged).not.toHaveBeenCalled();
  });

  it('setColumnOrder — empty array resets to natural column-prop order', () => {
    const { ref, onColumnOrderChanged } = renderEnabledGrid();
    act(() => {
      ref.current!.setColumnOrder(['c', 'a', 'b']);
    });
    onColumnOrderChanged.mockClear();
    act(() => {
      ref.current!.setColumnOrder([]);
    });
    expect(ref.current!.getColumnOrder()).toEqual(['a', 'b', 'c']);
    expect(onColumnOrderChanged).toHaveBeenCalledTimes(1);
  });

  it('setColumnOrder — payload omitting extant ids appends them in natural position', () => {
    const { ref } = renderEnabledGrid();
    act(() => {
      ref.current!.setColumnOrder(['c', 'a']);
    });
    // `b` was omitted from the payload but exists in the column set — appended
    // in its natural array-order position past the supplied ids.
    expect(ref.current!.getColumnOrder()).toEqual(['c', 'a', 'b']);
  });

  it('setColumnOrder — system column __gf_row_select__ is silently filtered', () => {
    const { ref } = render(
      <GridForge
        ref={(React.createRef<GridRef>() as any)}
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{
          columnReorder: { enabled: true },
          selection: { row: 'multi' },
        }}
        style={{ width: 400, height: 200 }}
      />
    ) as any;
    // Re-render via a real ref we can read.
    cleanup();
    const realRef = React.createRef<GridRef>();
    render(
      <GridForge
        ref={realRef}
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{
          columnReorder: { enabled: true },
          selection: { row: 'multi' },
        }}
        style={{ width: 400, height: 200 }}
      />
    );
    act(() => {
      realRef.current!.setColumnOrder(['__gf_row_select__', 'a', 'b']);
    });
    const order = realRef.current!.getColumnOrder();
    // System column always at index 0 in post-pipeline order; the payload's
    // system-column entry is silently filtered; `c` (omitted) is appended.
    expect(order[0]).toBe('__gf_row_select__');
    expect(order.slice(1)).toEqual(['a', 'b', 'c']);
    // `ref` parameter from the prior render was a dummy; reference the var
    // so eslint does not complain.
    void ref;
  });

  it('setColumnOrder — structurally-equal payload is a no-op', () => {
    const { ref, onColumnOrderChanged } = renderEnabledGrid();
    act(() => {
      ref.current!.setColumnOrder(['c', 'a', 'b']);
    });
    onColumnOrderChanged.mockClear();
    // Re-applying the same order (post-filter) emits nothing.
    act(() => {
      ref.current!.setColumnOrder(['c', 'a', 'b']);
    });
    expect(onColumnOrderChanged).not.toHaveBeenCalled();
  });

  it('setColumnOrder — runtime no-op when config.columnReorder.enabled === false', () => {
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
        config={{ columnReorder: { enabled: false } }}
        style={{ width: 400, height: 200 }}
      />
    );
    const initial = ref.current!.getColumnOrder();
    act(() => {
      ref.current!.setColumnOrder(['c', 'a', 'b']);
    });
    expect(ref.current!.getColumnOrder()).toEqual(initial);
    expect(onColumnOrderChanged).not.toHaveBeenCalled();
  });

  it('getColumnOrder — returns fresh array on each call', () => {
    const { ref } = renderEnabledGrid();
    const first = ref.current!.getColumnOrder();
    const second = ref.current!.getColumnOrder();
    expect(first).not.toBe(second);
    expect(first).toEqual(second);
    // Mutating the returned array does not mutate internal state.
    first.push('mutated');
    first[0] = 'mutated';
    const third = ref.current!.getColumnOrder();
    expect(third).toEqual(['a', 'b', 'c']);
  });

  it('getColumnOrder — includes __gf_row_select__ at leftmost position when row selection is on', () => {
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
        style={{ width: 400, height: 200 }}
      />
    );
    const order = ref.current!.getColumnOrder();
    expect(order[0]).toBe('__gf_row_select__');
  });

  it('getColumnOrder — returns natural order when state.columnOrder is empty', () => {
    const { ref } = renderEnabledGrid();
    // Without any call to setColumnOrder, the visible order equals the natural
    // column-prop order.
    expect(ref.current!.getColumnOrder()).toEqual(['a', 'b', 'c']);
  });
});
