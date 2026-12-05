/**
 * Unit tests for the public operator registry.
 *
 * The registry is a v1 public-API surface in @gridforge/core.
 */
import { describe, it, expect, afterEach } from 'vitest';
import type {
  FilterExpression,
  FilterLeafValue,
  OperatorDefinition,
} from '../types';
import {
  defineOperator,
  getOperatorDefinition,
  listOperators,
  operatorRegistry,
  __clearOperatorRegistryForTests,
} from '../operatorRegistry';
// Side-effect import — registers the 26 v1 built-ins at module load.
import '../builtins';
import {
  registerBuiltinOperators,
  __unsetBuiltinsRegisteredFlagForTests,
} from '../builtins';
import { evaluateFilterExpression } from '../evaluator';

const BUILT_IN_KEYS = [
  'contains',
  'not-contains',
  'starts-with',
  'ends-with',
  'equals',
  'not-equals',
  'gt',
  'gte',
  'lt',
  'lte',
  'between',
  'before',
  'after',
  'is-empty',
  'is-not-empty',
] as const;

afterEach(() => {
  // Cleanup any custom operators added by individual tests, then re-register
  // the built-ins so subsequent tests / file teardown see a populated registry.
  __clearOperatorRegistryForTests();
  __unsetBuiltinsRegisteredFlagForTests();
  registerBuiltinOperators();
});

describe('operatorRegistry — built-ins at module load', () => {
  it('every documented v1 built-in key resolves via getOperatorDefinition', () => {
    for (const key of BUILT_IN_KEYS) {
      const def = getOperatorDefinition(key);
      expect(def, `built-in '${key}' missing from registry`).toBeDefined();
      expect(def!.key).toBe(key);
    }
  });

  it('listOperators returns at least the built-in count and includes each key', () => {
    const list = listOperators();
    expect(list.length).toBeGreaterThanOrEqual(BUILT_IN_KEYS.length);
    const keys = new Set(list.map((d) => d.key));
    for (const key of BUILT_IN_KEYS) {
      expect(keys.has(key)).toBe(true);
    }
  });

  it('operatorRegistry mutable instance exposes define / get / list', () => {
    expect(typeof operatorRegistry.define).toBe('function');
    expect(typeof operatorRegistry.get).toBe('function');
    expect(typeof operatorRegistry.list).toBe('function');
    // The methods are referentially-equal to the named exports.
    expect(operatorRegistry.define).toBe(defineOperator);
    expect(operatorRegistry.get).toBe(getOperatorDefinition);
    expect(operatorRegistry.list).toBe(listOperators);
  });
});

describe('operatorRegistry — defineOperator validation', () => {
  it('throws on duplicate key (cannot override built-in)', () => {
    const definition: OperatorDefinition = {
      key: 'contains',
      label: 'override',
      appliesToTypes: ['text'],
      valueInputKind: 'text',
      caseSensitive: false,
      ignoresValue: false,
      isValueEmpty: () => false,
      applies: () => true,
    };
    expect(() => defineOperator(definition)).toThrow(/already registered/);
  });

  it('throws on empty-string key', () => {
    const definition: OperatorDefinition = {
      key: '',
      label: 'broken',
      appliesToTypes: ['text'],
      valueInputKind: 'text',
      caseSensitive: false,
      ignoresValue: false,
      isValueEmpty: () => false,
      applies: () => true,
    };
    expect(() => defineOperator(definition)).toThrow(/non-empty string/);
  });

  it('throws on non-string key', () => {
    const definition = {
      key: 123 as unknown as string,
      label: 'broken',
      appliesToTypes: ['text'],
      valueInputKind: 'text',
      caseSensitive: false,
      ignoresValue: false,
      isValueEmpty: () => false,
      applies: () => true,
    } as OperatorDefinition;
    expect(() => defineOperator(definition)).toThrow(/non-empty string/);
  });
});

describe('operatorRegistry — custom operator end-to-end with evaluator', () => {
  it('registers a custom operator usable by evaluateFilterExpression', () => {
    const custom: OperatorDefinition = {
      key: 'between-exclusive',
      label: 'Between (exclusive)',
      appliesToTypes: ['number'],
      valueInputKind: 'range-number',
      caseSensitive: false,
      ignoresValue: false,
      isValueEmpty: (v: FilterLeafValue) => {
        if (!Array.isArray(v)) return true;
        const [a, b] = v as readonly [unknown, unknown];
        return a == null || b == null;
      },
      applies: (cellValue, leafValue) => {
        if (!Array.isArray(leafValue) || leafValue.length !== 2) return false;
        const [a, b] = leafValue as readonly [number, number];
        if (typeof cellValue !== 'number') return false;
        const lo = Math.min(a, b);
        const hi = Math.max(a, b);
        return cellValue > lo && cellValue < hi;
      },
    };
    defineOperator(custom);
    const tree: FilterExpression = {
      type: 'and',
      children: [
        {
          type: 'filter',
          columnId: 'amount',
          operator: 'between-exclusive',
          value: [10, 100],
        } as FilterExpression,
      ],
    };
    const getter = (id: string) => (rowFor(id) as Record<string, unknown>)[id];
    let rowFor = (_id: string): Record<string, unknown> => ({ amount: 50 });
    expect(evaluateFilterExpression(tree, {}, getter)).toBe(true);
    rowFor = (_id) => ({ amount: 10 });
    expect(evaluateFilterExpression(tree, {}, getter)).toBe(false); // strict
    rowFor = (_id) => ({ amount: 100 });
    expect(evaluateFilterExpression(tree, {}, getter)).toBe(false);
    rowFor = (_id) => ({ amount: 5 });
    expect(evaluateFilterExpression(tree, {}, getter)).toBe(false);
  });

  it('listOperators returns custom operators in registration order after built-ins', () => {
    const custom: OperatorDefinition = {
      key: 'starts-with-strict',
      label: 'Starts with (strict)',
      appliesToTypes: ['text'],
      valueInputKind: 'text',
      caseSensitive: true,
      ignoresValue: false,
      isValueEmpty: (v) => v == null || v === '',
      applies: (cellValue, leafValue) => {
        if (typeof cellValue !== 'string' || typeof leafValue !== 'string') return false;
        return cellValue.startsWith(leafValue);
      },
    };
    defineOperator(custom);
    const list = listOperators();
    expect(list[list.length - 1]?.key).toBe('starts-with-strict');
  });
});

describe('operatorRegistry — getOperatorDefinition for unknown keys', () => {
  it('returns undefined for unknown key (no throw)', () => {
    expect(getOperatorDefinition('does-not-exist')).toBeUndefined();
  });
});

describe('operatorRegistry — multi-axis appliesToTypes', () => {
  it('definition with multi-axis appliesToTypes resolves under each axis', () => {
    const custom: OperatorDefinition = {
      key: 'fuzzy',
      label: 'Fuzzy match',
      appliesToTypes: ['text', 'number'],
      valueInputKind: 'text',
      caseSensitive: false,
      ignoresValue: false,
      isValueEmpty: (v) => v == null || v === '',
      applies: () => true,
    };
    defineOperator(custom);
    const def = getOperatorDefinition('fuzzy');
    expect(def).toBeDefined();
    expect(def!.appliesToTypes).toEqual(['text', 'number']);
  });
});
