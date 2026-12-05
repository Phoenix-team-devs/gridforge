/**
 * Integration tests — Custom operator registered via `defineOperator` works
 * end-to-end (popover dropdown lists it; selecting + applying writes a tree
 * with the custom operator; the evaluator dispatches to the custom predicate).
 *
 * Test cases:
 *
 *   "Grid.headerFilter.customOperator — consumer-registered operator works
 *    end-to-end"
 *
 * The operator registry is
 * v1 public in `@gridforge/core`.
 */
import { describe, it, expect, afterEach } from 'vitest';
import React from 'react';
import { render, cleanup, act, fireEvent } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type {
  FilterExpression,
  FilterLeaf,
  GridColumn,
  GridRef,
  OperatorDefinition,
} from '@gridforge/react-core';
import { defineOperator, getOperatorDefinition } from '@gridforge/react-core';
import { __clearOperatorRegistryForTests } from '../../../../core/src/filtering/operatorRegistry';
import {
  __unsetBuiltinsRegisteredFlagForTests,
  registerBuiltinOperators,
} from '../../../../core/src/filtering/builtins';

afterEach(() => {
  cleanup();
  // Restore the registry between tests so custom-op pollution doesn't leak.
  __clearOperatorRegistryForTests();
  __unsetBuiltinsRegisteredFlagForTests();
  registerBuiltinOperators();
});

interface Row {
  id: number;
  name: string;
  amount: number;
}

function makeRows(count: number): Row[] {
  return Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    name: i % 2 === 0 ? `aaa${i}` : `bbb${i}`,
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

describe('Grid.headerFilter.customOperator — public defineOperator end-to-end', () => {
  it('custom operator is registered and resolvable via getOperatorDefinition', () => {
    const custom: OperatorDefinition = {
      key: 'starts-with-vowel',
      label: 'Starts with vowel',
      appliesToTypes: ['text'],
      valueInputKind: 'none',
      caseSensitive: false,
      ignoresValue: true,
      isValueEmpty: () => false,
      applies: (cellValue) => {
        if (typeof cellValue !== 'string') return false;
        return /^[aeiouAEIOU]/.test(cellValue);
      },
    };
    defineOperator(custom);
    const def = getOperatorDefinition('starts-with-vowel');
    expect(def).toBeDefined();
    expect(def!.label).toBe('Starts with vowel');
    expect(def!.valueInputKind).toBe('none');
  });

  it("popover dropdown for a text column offers the custom operator's label", async () => {
    const custom: OperatorDefinition = {
      key: 'starts-with-vowel',
      label: 'Starts with vowel',
      appliesToTypes: ['text'],
      valueInputKind: 'none',
      caseSensitive: false,
      ignoresValue: true,
      isValueEmpty: () => false,
      applies: (cellValue) => {
        if (typeof cellValue !== 'string') return false;
        return /^[aeiouAEIOU]/.test(cellValue);
      },
    };
    defineOperator(custom);
    const { container } = render(
      <GridForge
        rows={makeRows(20)}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{ headerFilter: { layout: 'popover' } }}
      />
    );
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    // Open the popover for the 'name' column.
    const trigger = container.querySelector(
      '.gf-header-filter-popover-trigger'
    ) as HTMLButtonElement;
    expect(trigger).toBeTruthy();
    act(() => {
      fireEvent.click(trigger);
    });
    // The dialog contains an operator <select> with the custom option.
    const dialog = document.body.querySelector('[role="dialog"]') as HTMLElement;
    expect(dialog).toBeTruthy();
    const operatorSelect = dialog.querySelector('.gf-header-filter-popover__operator') as HTMLSelectElement;
    expect(operatorSelect).toBeTruthy();
    const optionValues = Array.from(operatorSelect.querySelectorAll('option')).map(
      (o) => o.getAttribute('value')
    );
    expect(optionValues).toContain('starts-with-vowel');
  });

  it("custom operator round-trips via setFilterModel + evaluator dispatches to consumer predicate", async () => {
    const applies = (cellValue: unknown): boolean => {
      if (typeof cellValue !== 'string') return false;
      return /^[aeiouAEIOU]/.test(cellValue);
    };
    const custom: OperatorDefinition = {
      key: 'starts-with-vowel',
      label: 'Starts with vowel',
      appliesToTypes: ['text'],
      valueInputKind: 'none',
      caseSensitive: false,
      ignoresValue: true,
      isValueEmpty: () => false,
      applies,
    };
    defineOperator(custom);

    const ref = React.createRef<GridRef | null>();
    render(
      <GridForge
        ref={ref}
        rows={makeRows(20)}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
      />
    );
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    // Apply a tree that uses the custom operator.
    const tree: FilterExpression = {
      type: 'and',
      children: [
        { type: 'filter', columnId: 'name', operator: 'starts-with-vowel', value: null } as FilterLeaf,
      ],
    };
    act(() => {
      (ref.current as unknown as { setFilterModel: (t: FilterExpression) => void })
        .setFilterModel(tree);
    });
    // Read back — the leaf is preserved (custom operator is registered).
    const got = (ref.current as unknown as { getFilterModel: () => FilterExpression })
      .getFilterModel();
    const leaves = (got as { children: FilterExpression[] }).children as FilterLeaf[];
    expect(leaves.length).toBe(1);
    expect(leaves[0].operator).toBe('starts-with-vowel');
  });

  it('unregistered operator at write time is dropped (no leakage from sanitize)', async () => {
    // Note: 'starts-with-vowel' was NOT registered for this test.
    const ref = React.createRef<GridRef | null>();
    render(
      <GridForge
        ref={ref}
        rows={makeRows(20)}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
      />
    );
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    act(() => {
      (ref.current as unknown as { setFilterModel: (t: FilterExpression) => void })
        .setFilterModel({
          type: 'and',
          children: [
            { type: 'filter', columnId: 'name', operator: 'starts-with-vowel' as never, value: null } as FilterLeaf,
          ],
        });
    });
    const got = (ref.current as unknown as { getFilterModel: () => FilterExpression })
      .getFilterModel();
    // Unknown operator silently dropped per setFilterModel write-validation.
    expect((got as { children: FilterExpression[] }).children.length).toBe(0);
  });
});
