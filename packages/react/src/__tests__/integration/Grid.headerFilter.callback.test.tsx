/**
 * Integration tests — `onFilterChanged(newModel, prevModel)` callback.
 *
 * Test cases:
 *
 *   - "Grid.headerFilter.onFilterChanged — fires on user mutation"
 *   - "Grid.headerFilter.onFilterChanged — fires on programmatic setFilterModel"
 *   - "Grid.headerFilter.onFilterChanged — suppresses on initial mount"
 *   - "Grid.headerFilter.onFilterChanged — suppresses on structurally-equal no-op"
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, act, fireEvent } from '@testing-library/react';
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
  { id: 'id', accessorKey: 'id', header: 'ID' },
  { id: 'name', accessorKey: 'name', header: 'Name', headerFilter: true },
  {
    id: 'amount',
    accessorKey: 'amount',
    header: 'Amount',
    headerFilter: true,
    meta: { format: { type: 'number' } },
  } as GridColumn<Row>,
];

const getCellValue = (rowIndex: number, columnId: string) =>
  (makeRows(20)[rowIndex] as Record<string, unknown>)?.[columnId];

function Hosted(props: {
  gridRef?: React.RefObject<GridRef | null>;
  onFilterChanged?: (n: FilterExpression, p: FilterExpression) => void;
}): React.ReactElement {
  return (
    <GridForge
      ref={props.gridRef}
      rows={makeRows(20)}
      columns={columns}
      getCellValue={getCellValue}
      onCellChange={() => {}}
      onFilterChanged={props.onFilterChanged}
    />
  );
}

describe('Grid.headerFilter.onFilterChanged — mount and no-op suppression', () => {
  it('does NOT fire on initial mount', async () => {
    const onChanged = vi.fn();
    render(<Hosted onFilterChanged={onChanged} />);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('does NOT fire on structurally-equal no-op transitions', () => {
    const onChanged = vi.fn();
    const ref = React.createRef<GridRef | null>();
    render(<Hosted gridRef={ref} onFilterChanged={onChanged} />);
    const tree: FilterExpression = {
      type: 'and',
      children: [
        { type: 'filter', columnId: 'name', operator: 'contains', value: 'foo' } as FilterLeaf,
      ],
    };
    act(() => {
      (ref.current as unknown as { setFilterModel: (t: FilterExpression) => void })
        .setFilterModel(tree);
    });
    expect(onChanged).toHaveBeenCalledTimes(1);
    // Set the same tree shape again — structurally equal — no second call.
    act(() => {
      (ref.current as unknown as { setFilterModel: (t: FilterExpression) => void })
        .setFilterModel({
          type: 'and',
          children: [
            { type: 'filter', columnId: 'name', operator: 'contains', value: 'foo' } as FilterLeaf,
          ],
        });
    });
    expect(onChanged).toHaveBeenCalledTimes(1);
  });
});

describe('Grid.headerFilter.onFilterChanged — fires per gesture-commit', () => {
  it('fires on programmatic setFilterModel with new + previous models passed', () => {
    const onChanged = vi.fn();
    const ref = React.createRef<GridRef | null>();
    render(<Hosted gridRef={ref} onFilterChanged={onChanged} />);
    const tree: FilterExpression = {
      type: 'and',
      children: [
        { type: 'filter', columnId: 'amount', operator: 'gt', value: 50 } as FilterLeaf,
      ],
    };
    act(() => {
      (ref.current as unknown as { setFilterModel: (t: FilterExpression) => void })
        .setFilterModel(tree);
    });
    expect(onChanged).toHaveBeenCalledTimes(1);
    const [newModel, prevModel] = onChanged.mock.calls[0]!;
    // newModel reflects the just-set tree (the leaf is present).
    const newLeaves = (newModel as { children: FilterExpression[] }).children;
    expect(newLeaves.length).toBe(1);
    // prevModel was the empty tree (no leaves before the set).
    const prevLeaves = (prevModel as { children: FilterExpression[] }).children;
    expect(prevLeaves.length).toBe(0);
  });

  it('fires once per user inline-row commit (operator change + value blur)', async () => {
    const onChanged = vi.fn();
    const { container } = render(<Hosted onFilterChanged={onChanged} />);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    // Find the name column's inline input.
    const inputs = container.querySelectorAll<HTMLInputElement>(
      '.gf-floating-filter-cell input'
    );
    // First activated column is 'name' (text). Type + blur to commit.
    const nameInput = inputs[0]!;
    fireEvent.change(nameInput, { target: { value: 'n5' } });
    // Mid-typing must NOT trigger onFilterChanged (commit is on blur).
    expect(onChanged).not.toHaveBeenCalled();
    act(() => {
      fireEvent.blur(nameInput);
    });
    // After the blur, one onFilterChanged call.
    expect(onChanged).toHaveBeenCalledTimes(1);
  });
});
