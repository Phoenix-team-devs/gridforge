/**
 * Compile-time type-surface assertions for the advanced-filtering public
 * surface on `@gridforge/react-core`:
 *
 * - `GridColumn<TData>.filter?: ColumnFilterConfig`
 * - `GridConfig<TData>.headerFilter?: HeaderFilterConfig`
 * - `GridForgeProps<TData>.onFilterChanged?: (new, prev) => void`
 * - `setFilterModel` / `getFilterModel` ref methods (via `GridRef`)
 * - The filtering re-exports (types + runtime helpers from `@gridforge/core`)
 *
 * Compile-time type surface tests.
 */
import { describe, it, expectTypeOf, expect } from 'vitest';
import type {
  ColumnFilterConfig,
  FilterExpression,
  FilterLeafValue,
  FilterOperator,
  GridColumn,
  GridConfig,
  GridForgeProps,
  GridRef,
  HeaderFilterConfig,
  OperatorDefinition,
  OperatorTypeAxis,
  ValueInputKind,
} from '../index';
import {
  defineOperator,
  evaluateFilterExpression,
  getOperatorDefinition,
  isFilterActive,
  isFilterExpressionEqual,
  listOperators,
  operatorRegistry,
} from '../index';

interface DemoRow {
  id: string;
  name: string;
  amount: number;
}

describe('GridColumn.filter — advanced-filtering surface', () => {
  it('admits a ColumnFilterConfig on column.filter', () => {
    const col: GridColumn<DemoRow> = {
      id: 'name',
      accessorKey: 'name',
      header: 'Name',
      filter: {
        defaultOperator: 'starts-with',
        allowOperators: ['contains', 'starts-with', 'ends-with'],
        defaultCaseSensitive: true,
      },
    };
    expect(col.filter?.defaultOperator).toBe('starts-with');
  });

  it('column.filter is optional (undefined admissible)', () => {
    const col: GridColumn<DemoRow> = {
      id: 'name',
      accessorKey: 'name',
      header: 'Name',
    };
    expect(col.filter).toBeUndefined();
  });

  it('column.filter type matches the ColumnFilterConfig contract', () => {
    expectTypeOf<NonNullable<GridColumn<DemoRow>['filter']>>().toEqualTypeOf<ColumnFilterConfig>();
  });
});

describe('GridConfig.headerFilter — global config slot', () => {
  it('admits a HeaderFilterConfig with enabled / layout / defaultCaseSensitive', () => {
    const cfg: GridConfig<DemoRow> = {
      headerFilter: {
        enabled: true,
        layout: 'both',
        defaultCaseSensitive: true,
      },
    };
    expect(cfg.headerFilter?.layout).toBe('both');
  });

  it('GridConfig.headerFilter type matches the HeaderFilterConfig contract', () => {
    expectTypeOf<NonNullable<GridConfig<DemoRow>['headerFilter']>>().toEqualTypeOf<HeaderFilterConfig>();
  });

  it('layout values constrained to "popover" | "inline" | "both"', () => {
    expectTypeOf<NonNullable<NonNullable<GridConfig<DemoRow>['headerFilter']>['layout']>>().toEqualTypeOf<
      'popover' | 'inline' | 'both'
    >();
  });
});

describe('GridForgeProps.onFilterChanged — change callback', () => {
  it('admits the (newModel, prevModel) => void signature', () => {
    const props: Partial<GridForgeProps<DemoRow>> = {
      onFilterChanged: (newModel, prevModel) => {
        // Type narrowing: both args are FilterExpression.
        const _n: FilterExpression = newModel;
        const _p: FilterExpression = prevModel;
        void _n;
        void _p;
      },
    };
    expect(typeof props.onFilterChanged).toBe('function');
  });

  it('onFilterChanged is optional', () => {
    const props: Partial<GridForgeProps<DemoRow>> = {};
    expect(props.onFilterChanged).toBeUndefined();
  });
});

describe('GridRef — setFilterModel / getFilterModel methods', () => {
  it('GridRef exposes setFilterModel + getFilterModel imperative methods', () => {
    // Compile-time check only — runtime ref is provided by Grid.tsx.
    type SetSig = NonNullable<GridRef<DemoRow>['setFilterModel']>;
    type GetSig = NonNullable<GridRef<DemoRow>['getFilterModel']>;
    expectTypeOf<SetSig>().toBeFunction();
    expectTypeOf<GetSig>().toBeFunction();
    // setFilterModel admits null / undefined by the write-validation
    // contract.
    expectTypeOf<Parameters<SetSig>[0]>().toEqualTypeOf<
      FilterExpression | null | undefined
    >();
    // getFilterModel returns FilterExpression (never null).
    expectTypeOf<ReturnType<GetSig>>().toEqualTypeOf<FilterExpression>();
  });
});

describe('Re-exports — types + runtime helpers from @gridforge/core', () => {
  it('re-exports the filtering type set from @gridforge/core', () => {
    // Compile-time presence. If any of these were missing the import would
    // fail to type-check.
    expectTypeOf<FilterOperator>().not.toBeNever();
    expectTypeOf<FilterLeafValue>().not.toBeNever();
    expectTypeOf<OperatorTypeAxis>().toEqualTypeOf<
      'text' | 'number' | 'date' | 'boolean' | 'universal'
    >();
    expectTypeOf<ValueInputKind>().toEqualTypeOf<
      | 'text'
      | 'number'
      | 'date'
      | 'datetime'
      | 'time'
      | 'boolean'
      | 'range-number'
      | 'range-date'
      | 'none'
    >();
    expectTypeOf<OperatorDefinition>().toHaveProperty('key');
  });

  it('re-exports runtime helpers (functions exist at runtime)', () => {
    expect(typeof evaluateFilterExpression).toBe('function');
    expect(typeof isFilterActive).toBe('function');
    expect(typeof isFilterExpressionEqual).toBe('function');
    expect(typeof defineOperator).toBe('function');
    expect(typeof getOperatorDefinition).toBe('function');
    expect(typeof listOperators).toBe('function');
    expect(typeof operatorRegistry).toBe('object');
    expect(typeof operatorRegistry.define).toBe('function');
  });

  it('isFilterActive identifies an empty tree as inactive', () => {
    const tree: FilterExpression = { type: 'and', children: [] };
    expect(isFilterActive(tree)).toBe(false);
  });
});
