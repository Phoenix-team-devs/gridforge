/**
 * Compile-time + runtime shape assertions for the filtering type surface
 * (`FilterExpression`, `FilterGroup`, `FilterLeaf`, `FilterOperator`,
 * `FilterLeafValue`, `ColumnFilterConfig`, `HeaderFilterConfig`,
 * `OperatorDefinition`, `OperatorTypeAxis`, `ValueInputKind`).
 */
import { describe, it, expectTypeOf, expect } from 'vitest';
import type {
  ColumnFilterConfig,
  FilterExpression,
  FilterGroup,
  FilterLeaf,
  FilterLeafValue,
  FilterOperator,
  HeaderFilterConfig,
  OperatorDefinition,
  OperatorTypeAxis,
  ValueInputKind,
} from '../types';

describe('FilterExpression discriminated union', () => {
  it('FilterExpression accepts a group node', () => {
    const tree: FilterExpression = { type: 'and', children: [] };
    expect(tree.type).toBe('and');
  });

  it('FilterExpression accepts a leaf node', () => {
    const leaf: FilterExpression = {
      type: 'filter',
      columnId: 'name',
      operator: 'contains',
      value: 'foo',
    };
    expect(leaf.type).toBe('filter');
  });

  it('FilterGroup.type is "and" | "or"', () => {
    expectTypeOf<FilterGroup['type']>().toEqualTypeOf<'and' | 'or'>();
  });

  it('FilterGroup.children is a readonly array', () => {
    expectTypeOf<FilterGroup['children']>().toEqualTypeOf<readonly FilterExpression[]>();
  });

  it('FilterLeaf has required fields columnId/operator/value and optional caseSensitive', () => {
    expectTypeOf<FilterLeaf['columnId']>().toBeString();
    expectTypeOf<FilterLeaf['value']>().toEqualTypeOf<FilterLeafValue>();
    // caseSensitive is optional boolean.
    expectTypeOf<FilterLeaf['caseSensitive']>().toEqualTypeOf<boolean | undefined>();
  });
});

describe('FilterOperator string union accepts v1 keys + arbitrary strings', () => {
  it('accepts each v1 built-in key', () => {
    const ops: FilterOperator[] = [
      'contains',
      'not-contains',
      'equals',
      'not-equals',
      'starts-with',
      'ends-with',
      'gt',
      'gte',
      'lt',
      'lte',
      'between',
      'before',
      'after',
      'is-empty',
      'is-not-empty',
    ];
    expect(ops.length).toBe(15);
  });

  it('accepts an arbitrary string (consumer-defined custom operator)', () => {
    // Note: `(string & {})` widening admits custom keys at the
    // type level — the runtime registry enforces uniqueness.
    const custom: FilterOperator = 'fuzzy';
    expect(typeof custom).toBe('string');
  });
});

describe('FilterLeafValue admits scalars and tuple shapes', () => {
  it('admits string / number / boolean / Date / null scalar shapes', () => {
    const a: FilterLeafValue = 'text';
    const b: FilterLeafValue = 1;
    const c: FilterLeafValue = true;
    const d: FilterLeafValue = new Date();
    const e: FilterLeafValue = null;
    expect([typeof a, typeof b, typeof c, d instanceof Date, e]).toEqual([
      'string',
      'number',
      'boolean',
      true,
      null,
    ]);
  });

  it('admits 2-tuple shapes for between', () => {
    const numPair: FilterLeafValue = [10, 100];
    const datePair: FilterLeafValue = ['2026-01-01', '2026-01-31'];
    const mixedNullablePair: FilterLeafValue = [null, 100];
    expect(numPair).toHaveLength(2);
    expect(datePair).toHaveLength(2);
    expect(mixedNullablePair).toHaveLength(2);
  });
});

describe('ColumnFilterConfig / HeaderFilterConfig shape', () => {
  it('ColumnFilterConfig accepts optional defaultOperator / allowOperators / defaultCaseSensitive', () => {
    const cfg: ColumnFilterConfig = {};
    expect(cfg).toBeDefined();
    const fullCfg: ColumnFilterConfig = {
      defaultOperator: 'equals',
      allowOperators: ['equals', 'not-equals'],
      defaultCaseSensitive: true,
    };
    expect(fullCfg.defaultCaseSensitive).toBe(true);
  });

  it('HeaderFilterConfig accepts optional enabled / layout / defaultCaseSensitive', () => {
    const cfg: HeaderFilterConfig = {};
    expect(cfg).toBeDefined();
    const fullCfg: HeaderFilterConfig = {
      enabled: false,
      layout: 'both',
      defaultCaseSensitive: true,
    };
    expect(fullCfg.layout).toBe('both');
  });

  it('HeaderFilterConfig.layout is constrained to "popover" | "inline" | "both"', () => {
    expectTypeOf<NonNullable<HeaderFilterConfig['layout']>>().toEqualTypeOf<
      'popover' | 'inline' | 'both'
    >();
  });
});

describe('OperatorDefinition / OperatorTypeAxis / ValueInputKind shape', () => {
  it('OperatorTypeAxis is constrained to known axes', () => {
    expectTypeOf<OperatorTypeAxis>().toEqualTypeOf<
      'text' | 'number' | 'date' | 'boolean' | 'universal'
    >();
  });

  it('ValueInputKind covers documented control kinds + "none"', () => {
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
  });

  it('OperatorDefinition.applies is callable with (cellValue, leafValue, { caseSensitive })', () => {
    const def: OperatorDefinition = {
      key: 'k',
      label: 'L',
      appliesToTypes: ['text'],
      valueInputKind: 'text',
      caseSensitive: false,
      ignoresValue: false,
      isValueEmpty: () => false,
      applies: (cellValue: unknown, leafValue: FilterLeafValue, opts: { caseSensitive: boolean }) =>
        cellValue === leafValue && opts.caseSensitive !== undefined,
    };
    expect(def.applies('x', 'x', { caseSensitive: false })).toBe(true);
  });
});
