/**
 * Integration tests — Header filter under column reorder.
 *
 * Test cases:
 *
 *   "Grid.headerFilter.columnReorder — filter survives column reorder"
 *
 * Leaf
 * `columnId`s are stable across reorders; the tree is held in React state
 * (the table model's `globalFilter`) and is unaffected by column reorder/pin.
 */
import { describe, it, expect, afterEach } from 'vitest';
import React from 'react';
import { render, cleanup, act } from '@testing-library/react';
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

const baseColumns: GridColumn<Row>[] = [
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
  gridRef: React.RefObject<GridRef | null>;
  columns: GridColumn<Row>[];
}): React.ReactElement {
  return (
    <GridForge
      ref={props.gridRef}
      rows={makeRows(20)}
      columns={props.columns}
      getCellValue={getCellValue}
      onCellChange={() => {}}
    />
  );
}

describe('Grid.headerFilter.columnReorder — filter state survives column reorder', () => {
  it('reordering columns does not change the filter tree (columnId stable)', () => {
    const ref = React.createRef<GridRef | null>();
    const { rerender } = render(<Hosted gridRef={ref} columns={baseColumns} />);
    const tree: FilterExpression = {
      type: 'and',
      children: [
        { type: 'filter', columnId: 'name', operator: 'contains', value: 'n5' } as FilterLeaf,
        { type: 'filter', columnId: 'amount', operator: 'gt', value: 50 } as FilterLeaf,
      ],
    };
    act(() => {
      (ref.current as unknown as { setFilterModel: (t: FilterExpression) => void })
        .setFilterModel(tree);
    });
    const beforeReorder = (ref.current as unknown as { getFilterModel: () => FilterExpression })
      .getFilterModel();
    const beforeLeaves = (beforeReorder as { children: FilterExpression[] }).children as FilterLeaf[];
    expect(beforeLeaves.length).toBe(2);

    // Reorder columns — same column set, new visual order.
    const reorderedColumns: GridColumn<Row>[] = [
      baseColumns[2]!, // amount
      baseColumns[0]!, // id
      baseColumns[1]!, // name
    ];
    rerender(<Hosted gridRef={ref} columns={reorderedColumns} />);

    const afterReorder = (ref.current as unknown as { getFilterModel: () => FilterExpression })
      .getFilterModel();
    const afterLeaves = (afterReorder as { children: FilterExpression[] }).children as FilterLeaf[];
    // Tree is preserved; column ids unchanged.
    expect(afterLeaves.length).toBe(2);
    const colIds = afterLeaves.map((l) => l.columnId).sort();
    expect(colIds).toEqual(['amount', 'name']);
    // Operator / value preserved per leaf.
    const nameLeaf = afterLeaves.find((l) => l.columnId === 'name')!;
    expect(nameLeaf.operator).toBe('contains');
    expect(nameLeaf.value).toBe('n5');
    const amountLeaf = afterLeaves.find((l) => l.columnId === 'amount')!;
    expect(amountLeaf.operator).toBe('gt');
    expect(amountLeaf.value).toBe(50);
  });
});
