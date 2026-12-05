/**
 * Unit tests for `evaluateFilterExpression`.
 *
 * Covers the pure evaluator,
 * operator semantics (one positive + one negative per operator), and
 * the integration-points degradation rule (unknown operator → pass).
 */
import { describe, it, expect, vi } from 'vitest';
import type { FilterExpression } from '../types';
import { evaluateFilterExpression, isFilterActive, isFilterExpressionEqual } from '../evaluator';
import { defineOperator, getOperatorDefinition } from '../operatorRegistry';
// Side-effect import — ensures built-ins are registered.
import '../builtins';

interface Row {
  name?: unknown;
  amount?: unknown;
  flag?: unknown;
  when?: unknown;
}

function getterFor(row: Row): (id: string) => unknown {
  return (id) => (row as Record<string, unknown>)[id];
}

function evalWith(tree: FilterExpression, row: Row): boolean {
  return evaluateFilterExpression(tree, row, getterFor(row));
}

function textLeaf(
  operator: string,
  value: unknown,
  caseSensitive?: boolean
): FilterExpression {
  const leaf: FilterExpression =
    typeof caseSensitive === 'boolean'
      ? ({
          type: 'filter',
          columnId: 'name',
          operator: operator as never,
          value: value as never,
          caseSensitive,
        } as FilterExpression)
      : ({
          type: 'filter',
          columnId: 'name',
          operator: operator as never,
          value: value as never,
        } as FilterExpression);
  return { type: 'and', children: [leaf] };
}

function numberLeaf(operator: string, value: unknown): FilterExpression {
  return {
    type: 'and',
    children: [
      {
        type: 'filter',
        columnId: 'amount',
        operator: operator as never,
        value: value as never,
      } as FilterExpression,
    ],
  };
}

function dateLeaf(operator: string, value: unknown): FilterExpression {
  return {
    type: 'and',
    children: [
      {
        type: 'filter',
        columnId: 'when',
        operator: operator as never,
        value: value as never,
      } as FilterExpression,
    ],
  };
}

describe('evaluator — text operators (case-sensitivity axis)', () => {
  it('text contains case-insensitive matches substring (default)', () => {
    const tree = textLeaf('contains', 'foo');
    expect(evalWith(tree, { name: 'BARFOO' })).toBe(true);
    expect(evalWith(tree, { name: 'baz' })).toBe(false);
  });

  it('text contains case-sensitive honors caseSensitive flag', () => {
    const tree = textLeaf('contains', 'foo', true);
    expect(evalWith(tree, { name: 'BARFOO' })).toBe(false);
    expect(evalWith(tree, { name: 'barfoo' })).toBe(true);
  });

  it('text not-contains: positive + negative', () => {
    const tree = textLeaf('not-contains', 'foo');
    expect(evalWith(tree, { name: 'bar' })).toBe(true);
    expect(evalWith(tree, { name: 'foobar' })).toBe(false);
  });

  it('text equals: positive + negative', () => {
    const tree = textLeaf('equals', 'foo');
    expect(evalWith(tree, { name: 'foo' })).toBe(true);
    expect(evalWith(tree, { name: 'foobar' })).toBe(false);
  });

  it('text not-equals: positive + negative', () => {
    const tree = textLeaf('not-equals', 'foo');
    expect(evalWith(tree, { name: 'foobar' })).toBe(true);
    expect(evalWith(tree, { name: 'foo' })).toBe(false);
  });

  it('text starts-with: positive + negative', () => {
    const tree = textLeaf('starts-with', 'fo');
    expect(evalWith(tree, { name: 'foobar' })).toBe(true);
    expect(evalWith(tree, { name: 'barfo' })).toBe(false);
  });

  it('text ends-with: positive + negative', () => {
    const tree = textLeaf('ends-with', 'oo');
    expect(evalWith(tree, { name: 'barfoo' })).toBe(true);
    expect(evalWith(tree, { name: 'foobar' })).toBe(false);
  });
});

describe('evaluator — number operators', () => {
  it('number equals: positive + negative; NaN matches nothing', () => {
    const tree = numberLeaf('equals', 42);
    expect(evalWith(tree, { amount: 42 })).toBe(true);
    expect(evalWith(tree, { amount: 41 })).toBe(false);
    expect(evalWith(tree, { amount: Number.NaN })).toBe(false);
  });

  it('number not-equals: positive + negative', () => {
    const tree = numberLeaf('not-equals', 42);
    expect(evalWith(tree, { amount: 41 })).toBe(true);
    expect(evalWith(tree, { amount: 42 })).toBe(false);
  });

  it('number gt: positive + negative', () => {
    const tree = numberLeaf('gt', 10);
    expect(evalWith(tree, { amount: 11 })).toBe(true);
    expect(evalWith(tree, { amount: 10 })).toBe(false);
  });

  it('number gte: positive + negative', () => {
    const tree = numberLeaf('gte', 10);
    expect(evalWith(tree, { amount: 10 })).toBe(true);
    expect(evalWith(tree, { amount: 9 })).toBe(false);
  });

  it('number lt: positive + negative', () => {
    const tree = numberLeaf('lt', 10);
    expect(evalWith(tree, { amount: 9 })).toBe(true);
    expect(evalWith(tree, { amount: 10 })).toBe(false);
  });

  it('number lte: positive + negative', () => {
    const tree = numberLeaf('lte', 10);
    expect(evalWith(tree, { amount: 10 })).toBe(true);
    expect(evalWith(tree, { amount: 11 })).toBe(false);
  });

  it('number between is inclusive both ends, order canonicalized', () => {
    const ascending = numberLeaf('between', [10, 100]);
    expect(evalWith(ascending, { amount: 10 })).toBe(true);
    expect(evalWith(ascending, { amount: 50 })).toBe(true);
    expect(evalWith(ascending, { amount: 100 })).toBe(true);
    expect(evalWith(ascending, { amount: 9 })).toBe(false);
    expect(evalWith(ascending, { amount: 101 })).toBe(false);
    // Order swap canonicalizes.
    const swapped = numberLeaf('between', [100, 10]);
    expect(evalWith(swapped, { amount: 10 })).toBe(true);
    expect(evalWith(swapped, { amount: 50 })).toBe(true);
    expect(evalWith(swapped, { amount: 9 })).toBe(false);
  });
});

describe('evaluator — date operators (ISO + Date inputs)', () => {
  it('date equals: ISO string + Date support', () => {
    const treeIso = dateLeaf('equals', '2026-01-01');
    expect(evalWith(treeIso, { when: '2026-01-01' })).toBe(true);
    expect(evalWith(treeIso, { when: new Date('2026-01-01T00:00:00Z') })).toBe(true);
    expect(evalWith(treeIso, { when: '2026-01-02' })).toBe(false);
  });

  it('date not-equals: positive + negative', () => {
    const tree = dateLeaf('not-equals', '2026-01-01');
    expect(evalWith(tree, { when: '2026-01-02' })).toBe(true);
    expect(evalWith(tree, { when: '2026-01-01' })).toBe(false);
  });

  it('date before: positive + negative', () => {
    const tree = dateLeaf('before', '2026-01-15');
    expect(evalWith(tree, { when: '2026-01-01' })).toBe(true);
    expect(evalWith(tree, { when: '2026-02-01' })).toBe(false);
  });

  it('date after: positive + negative', () => {
    const tree = dateLeaf('after', '2026-01-15');
    expect(evalWith(tree, { when: '2026-02-01' })).toBe(true);
    expect(evalWith(tree, { when: '2026-01-01' })).toBe(false);
  });

  it('date between: positive + negative', () => {
    const tree = dateLeaf('between', ['2026-01-01', '2026-01-31']);
    expect(evalWith(tree, { when: '2026-01-15' })).toBe(true);
    expect(evalWith(tree, { when: '2025-12-31' })).toBe(false);
    expect(evalWith(tree, { when: '2026-02-01' })).toBe(false);
  });
});

describe('evaluator — boolean operators', () => {
  it('boolean equals true matches true, rejects false', () => {
    const tree: FilterExpression = {
      type: 'and',
      children: [
        { type: 'filter', columnId: 'flag', operator: 'equals', value: true } as FilterExpression,
      ],
    };
    expect(evalWith(tree, { flag: true })).toBe(true);
    expect(evalWith(tree, { flag: false })).toBe(false);
  });

  it('boolean equals false matches false, rejects true', () => {
    const tree: FilterExpression = {
      type: 'and',
      children: [
        { type: 'filter', columnId: 'flag', operator: 'equals', value: false } as FilterExpression,
      ],
    };
    expect(evalWith(tree, { flag: false })).toBe(true);
    expect(evalWith(tree, { flag: true })).toBe(false);
  });
});

describe('evaluator — universal empty-axis operators per type', () => {
  it('is-empty matches text empty string', () => {
    const tree = textLeaf('is-empty', null);
    expect(evalWith(tree, { name: '' })).toBe(true);
    expect(evalWith(tree, { name: 'x' })).toBe(false);
  });

  it('is-empty matches number NaN + null/undefined', () => {
    const tree = numberLeaf('is-empty', null);
    expect(evalWith(tree, { amount: Number.NaN })).toBe(true);
    expect(evalWith(tree, { amount: null })).toBe(true);
    expect(evalWith(tree, { amount: undefined })).toBe(true);
    expect(evalWith(tree, { amount: 0 })).toBe(false);
  });

  it('is-empty matches unparseable date', () => {
    const tree = dateLeaf('is-empty', null);
    expect(evalWith(tree, { when: new Date('not-a-date') })).toBe(true);
    expect(evalWith(tree, { when: '2026-01-01' })).toBe(false);
  });

  it('is-not-empty is symmetric (rejects null, accepts populated)', () => {
    const tree = textLeaf('is-not-empty', null);
    expect(evalWith(tree, { name: 'x' })).toBe(true);
    expect(evalWith(tree, { name: '' })).toBe(false);
    expect(evalWith(tree, { name: null })).toBe(false);
  });
});

describe('evaluator — group composition + short-circuit semantics', () => {
  it('AND group short-circuits on first false', () => {
    const spyDef = getOperatorDefinition('equals')!;
    const spy = vi.spyOn(spyDef, 'applies');
    try {
      const tree: FilterExpression = {
        type: 'and',
        children: [
          { type: 'filter', columnId: 'amount', operator: 'gt', value: 100 } as FilterExpression,
          { type: 'filter', columnId: 'name', operator: 'equals', value: 'foo' } as FilterExpression,
        ],
      };
      spy.mockClear();
      // amount=1 < 100 → first leaf is false; second leaf (equals) must not run.
      const ok = evalWith(tree, { amount: 1, name: 'foo' });
      expect(ok).toBe(false);
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });

  it('OR group short-circuits on first true', () => {
    const spyDef = getOperatorDefinition('equals')!;
    const spy = vi.spyOn(spyDef, 'applies');
    try {
      const tree: FilterExpression = {
        type: 'or',
        children: [
          { type: 'filter', columnId: 'amount', operator: 'gt', value: 0 } as FilterExpression,
          { type: 'filter', columnId: 'name', operator: 'equals', value: 'foo' } as FilterExpression,
        ],
      };
      spy.mockClear();
      // First leaf succeeds (1>0); second must not run.
      const ok = evalWith(tree, { amount: 1, name: 'foo' });
      expect(ok).toBe(true);
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });

  it('empty AND tree returns true (no filter active)', () => {
    const tree: FilterExpression = { type: 'and', children: [] };
    expect(evalWith(tree, { name: 'anything' })).toBe(true);
  });

  it('empty OR tree returns false (vacuous OR)', () => {
    const tree: FilterExpression = { type: 'or', children: [] };
    expect(evalWith(tree, { name: 'anything' })).toBe(false);
  });

  it('nested mixed tree (A AND B) OR C evaluates per boolean composition', () => {
    const tree: FilterExpression = {
      type: 'or',
      children: [
        {
          type: 'and',
          children: [
            { type: 'filter', columnId: 'amount', operator: 'gt', value: 10 } as FilterExpression,
            { type: 'filter', columnId: 'name', operator: 'contains', value: 'foo' } as FilterExpression,
          ],
        },
        { type: 'filter', columnId: 'flag', operator: 'equals', value: true } as FilterExpression,
      ],
    };
    // First branch true: amount>10 AND name contains 'foo'.
    expect(evalWith(tree, { amount: 11, name: 'foobar', flag: false })).toBe(true);
    // Both branches false.
    expect(evalWith(tree, { amount: 1, name: 'bar', flag: false })).toBe(false);
    // Only second branch true.
    expect(evalWith(tree, { amount: 1, name: 'bar', flag: true })).toBe(true);
  });

  it('unknown operator passes (no constraint) — degradation rule', () => {
    const tree: FilterExpression = {
      type: 'and',
      children: [
        { type: 'filter', columnId: 'name', operator: 'no-such-op', value: 'x' } as FilterExpression,
      ],
    };
    expect(evalWith(tree, { name: 'anything' })).toBe(true);
  });
});

describe('evaluator — isFilterActive predicate', () => {
  it('empty tree returns false', () => {
    expect(isFilterActive({ type: 'and', children: [] })).toBe(false);
    expect(isFilterActive({ type: 'or', children: [] })).toBe(false);
  });

  it('leaf with empty text value returns false (4A rationale)', () => {
    expect(
      isFilterActive({
        type: 'and',
        children: [
          { type: 'filter', columnId: 'name', operator: 'contains', value: '' } as FilterExpression,
        ],
      })
    ).toBe(false);
  });

  it('leaf with non-empty value returns true', () => {
    expect(
      isFilterActive({
        type: 'and',
        children: [
          { type: 'filter', columnId: 'name', operator: 'contains', value: 'x' } as FilterExpression,
        ],
      })
    ).toBe(true);
  });

  it('is-empty / is-not-empty leaves always return true (ignoresValue)', () => {
    expect(
      isFilterActive({
        type: 'and',
        children: [
          { type: 'filter', columnId: 'name', operator: 'is-empty', value: null } as FilterExpression,
        ],
      })
    ).toBe(true);
    expect(
      isFilterActive({
        type: 'and',
        children: [
          { type: 'filter', columnId: 'name', operator: 'is-not-empty', value: null } as FilterExpression,
        ],
      })
    ).toBe(true);
  });

  it('between with one-side-null counts as inactive', () => {
    expect(
      isFilterActive({
        type: 'and',
        children: [
          {
            type: 'filter',
            columnId: 'amount',
            operator: 'between',
            value: [null, 100],
          } as FilterExpression,
        ],
      })
    ).toBe(false);
  });

  it('nested group with at least one active leaf returns true', () => {
    expect(
      isFilterActive({
        type: 'or',
        children: [
          { type: 'filter', columnId: 'name', operator: 'contains', value: '' } as FilterExpression,
          { type: 'filter', columnId: 'name', operator: 'contains', value: 'foo' } as FilterExpression,
        ],
      })
    ).toBe(true);
  });
});

describe('evaluator — isFilterExpressionEqual predicate', () => {
  it('identical-by-shape trees compare equal', () => {
    const a: FilterExpression = {
      type: 'and',
      children: [
        { type: 'filter', columnId: 'name', operator: 'contains', value: 'foo' } as FilterExpression,
      ],
    };
    const b: FilterExpression = {
      type: 'and',
      children: [
        { type: 'filter', columnId: 'name', operator: 'contains', value: 'foo' } as FilterExpression,
      ],
    };
    expect(isFilterExpressionEqual(a, b)).toBe(true);
  });

  it('different operator returns false', () => {
    const a: FilterExpression = {
      type: 'and',
      children: [
        { type: 'filter', columnId: 'name', operator: 'contains', value: 'foo' } as FilterExpression,
      ],
    };
    const b: FilterExpression = {
      type: 'and',
      children: [
        { type: 'filter', columnId: 'name', operator: 'starts-with', value: 'foo' } as FilterExpression,
      ],
    };
    expect(isFilterExpressionEqual(a, b)).toBe(false);
  });

  it('different value returns false', () => {
    const a: FilterExpression = {
      type: 'and',
      children: [
        { type: 'filter', columnId: 'name', operator: 'contains', value: 'foo' } as FilterExpression,
      ],
    };
    const b: FilterExpression = {
      type: 'and',
      children: [
        { type: 'filter', columnId: 'name', operator: 'contains', value: 'bar' } as FilterExpression,
      ],
    };
    expect(isFilterExpressionEqual(a, b)).toBe(false);
  });

  it('reordered AND children returns false (order-sensitive)', () => {
    const a: FilterExpression = {
      type: 'and',
      children: [
        { type: 'filter', columnId: 'name', operator: 'contains', value: 'a' } as FilterExpression,
        { type: 'filter', columnId: 'name', operator: 'contains', value: 'b' } as FilterExpression,
      ],
    };
    const b: FilterExpression = {
      type: 'and',
      children: [
        { type: 'filter', columnId: 'name', operator: 'contains', value: 'b' } as FilterExpression,
        { type: 'filter', columnId: 'name', operator: 'contains', value: 'a' } as FilterExpression,
      ],
    };
    expect(isFilterExpressionEqual(a, b)).toBe(false);
  });

  it('Date instances compare by getTime()', () => {
    const a: FilterExpression = {
      type: 'and',
      children: [
        {
          type: 'filter',
          columnId: 'when',
          operator: 'equals',
          value: new Date('2026-01-01T00:00:00Z'),
        } as FilterExpression,
      ],
    };
    const b: FilterExpression = {
      type: 'and',
      children: [
        {
          type: 'filter',
          columnId: 'when',
          operator: 'equals',
          value: new Date('2026-01-01T00:00:00Z'),
        } as FilterExpression,
      ],
    };
    expect(isFilterExpressionEqual(a, b)).toBe(true);
  });

  it('caseSensitive default coerces (undefined === false)', () => {
    const a: FilterExpression = {
      type: 'and',
      children: [
        { type: 'filter', columnId: 'name', operator: 'contains', value: 'x' } as FilterExpression,
      ],
    };
    const b: FilterExpression = {
      type: 'and',
      children: [
        {
          type: 'filter',
          columnId: 'name',
          operator: 'contains',
          value: 'x',
          caseSensitive: false,
        } as FilterExpression,
      ],
    };
    expect(isFilterExpressionEqual(a, b)).toBe(true);
  });
});

/* ------------------------------------------------------------------ */
/* columnContext threading                                             */
/*                                                                     */
/* `evaluateFilterExpression` accepts an optional `columnContext`    */
/* map; `evalLeaf` resolves the per-column context for the leaf's      */
/* `columnId` and threads `columnFormat` + `defaultLocale` into the    */
/* `opts` object passed to `def.applies(...)`.                          */
/* ------------------------------------------------------------------ */
describe('evaluator — columnContext threading', () => {
  // A mock operator that records the `opts` it receives on each
  // `applies` call. Registered under a unique key per test so the
  // built-in registry isn't perturbed.
  function registerProbeOperator(key: string): {
    receivedOpts: Array<{
      caseSensitive: boolean;
      columnFormat?: unknown;
      defaultLocale?: string;
    }>;
  } {
    const receivedOpts: Array<{
      caseSensitive: boolean;
      columnFormat?: unknown;
      defaultLocale?: string;
    }> = [];
    defineOperator({
      key,
      label: `Probe ${key}`,
      appliesToTypes: ['universal'],
      valueInputKind: 'text',
      caseSensitive: false,
      ignoresValue: false,
      isValueEmpty: () => false,
      applies: (_cellValue, _leafValue, opts) => {
        receivedOpts.push({
          caseSensitive: opts.caseSensitive,
          columnFormat: opts.columnFormat,
          defaultLocale: opts.defaultLocale,
        });
        return true;
      },
    });
    return { receivedOpts };
  }

  it('when columnContext is provided, operator receives the resolved columnFormat + defaultLocale', () => {
    const probe = registerProbeOperator('probe-context-1');
    const tree: FilterExpression = {
      type: 'and',
      children: [
        { type: 'filter', columnId: 'when', operator: 'probe-context-1', value: 'x' } as FilterExpression,
      ],
    };
    const columnContext = new Map([
      ['when', {
        columnFormat: { type: 'date' as const, dateStyle: 'short' as const },
        defaultLocale: 'en-US',
      }],
    ]);
    evaluateFilterExpression(tree, {}, () => null, { columnContext });
    expect(probe.receivedOpts).toHaveLength(1);
    expect(probe.receivedOpts[0].columnFormat).toEqual({
      type: 'date',
      dateStyle: 'short',
    });
    expect(probe.receivedOpts[0].defaultLocale).toBe('en-US');
  });

  it('when no columnContext is provided, operator receives columnFormat=undefined, defaultLocale=undefined', () => {
    const probe = registerProbeOperator('probe-context-2');
    const tree: FilterExpression = {
      type: 'and',
      children: [
        { type: 'filter', columnId: 'when', operator: 'probe-context-2', value: 'x' } as FilterExpression,
      ],
    };
    evaluateFilterExpression(tree, {}, () => null);
    expect(probe.receivedOpts).toHaveLength(1);
    expect(probe.receivedOpts[0].columnFormat).toBeUndefined();
    expect(probe.receivedOpts[0].defaultLocale).toBeUndefined();
  });

  it('per-column context is resolved per leaf — different columns receive different context', () => {
    const probe = registerProbeOperator('probe-context-3');
    const tree: FilterExpression = {
      type: 'and',
      children: [
        { type: 'filter', columnId: 'colA', operator: 'probe-context-3', value: 'x' } as FilterExpression,
        { type: 'filter', columnId: 'colB', operator: 'probe-context-3', value: 'y' } as FilterExpression,
      ],
    };
    const columnContext = new Map([
      ['colA', {
        columnFormat: { type: 'date' as const, dateStyle: 'short' as const },
        defaultLocale: 'en-US',
      }],
      ['colB', {
        columnFormat: { type: 'date' as const, dateStyle: 'short' as const, locale: 'de-DE' },
        defaultLocale: 'en-US',
      }],
    ]);
    evaluateFilterExpression(tree, {}, () => null, { columnContext });
    expect(probe.receivedOpts).toHaveLength(2);
    expect(probe.receivedOpts[0].defaultLocale).toBe('en-US');
    expect(probe.receivedOpts[0].columnFormat).toEqual({ type: 'date', dateStyle: 'short' });
    expect(probe.receivedOpts[1].columnFormat).toEqual({
      type: 'date', dateStyle: 'short', locale: 'de-DE',
    });
  });

  it('columnContext missing the leaf columnId — operator receives undefined context', () => {
    const probe = registerProbeOperator('probe-context-4');
    const tree: FilterExpression = {
      type: 'and',
      children: [
        { type: 'filter', columnId: 'missing-col', operator: 'probe-context-4', value: 'x' } as FilterExpression,
      ],
    };
    const columnContext = new Map([
      ['some-other-col', {
        columnFormat: { type: 'date' as const, dateStyle: 'short' as const },
        defaultLocale: 'en-US',
      }],
    ]);
    evaluateFilterExpression(tree, {}, () => null, { columnContext });
    expect(probe.receivedOpts).toHaveLength(1);
    expect(probe.receivedOpts[0].columnFormat).toBeUndefined();
    expect(probe.receivedOpts[0].defaultLocale).toBeUndefined();
  });
});

// Silence "defineOperator imported but unused" — kept here in case future
// negative cases extend the file with a custom op registration before each.
void defineOperator;
