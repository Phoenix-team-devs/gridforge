/**
 * Unit tests for `resolveColumnAxis` / `resolveOperatorSetForColumn` /
 * `resolveDefaultOperator` / `resolveLeafCaseSensitive`.
 */
import { describe, it, expect } from 'vitest';
import type { GridColumn } from '@gridforge/react-core';
import {
  resolveColumnAxis,
  resolveDefaultOperator,
  resolveLeafCaseSensitive,
  resolveOperatorSetForColumn,
} from '../typeInference';

interface Row {
  k: unknown;
}

function col(
  meta: Record<string, unknown> | undefined,
  filter?: Record<string, unknown>
): GridColumn<Row> {
  const base: Record<string, unknown> = {
    id: 'k',
    accessorKey: 'k',
    header: 'K',
  };
  if (meta) base.meta = meta;
  if (filter) base.filter = filter;
  return base as unknown as GridColumn<Row>;
}

describe('resolveColumnAxis (axis mapping)', () => {
  it("'number' / 'currency' / 'percent' → number axis", () => {
    expect(resolveColumnAxis(col({ format: { type: 'number' } }))).toBe('number');
    expect(resolveColumnAxis(col({ format: { type: 'currency' } }))).toBe('number');
    expect(resolveColumnAxis(col({ format: { type: 'percent' } }))).toBe('number');
  });

  it("'date' / 'datetime' / 'time' → date axis", () => {
    expect(resolveColumnAxis(col({ format: { type: 'date' } }))).toBe('date');
    expect(resolveColumnAxis(col({ format: { type: 'datetime' } }))).toBe('date');
    expect(resolveColumnAxis(col({ format: { type: 'time' } }))).toBe('date');
  });

  it("'boolean' → boolean axis", () => {
    expect(resolveColumnAxis(col({ format: { type: 'boolean' } }))).toBe('boolean');
  });

  it('unknown / unset / "string" → text axis (fallback)', () => {
    expect(resolveColumnAxis(col(undefined))).toBe('text');
    expect(resolveColumnAxis(col({}))).toBe('text');
    expect(resolveColumnAxis(col({ format: { type: 'string' } }))).toBe('text');
    expect(resolveColumnAxis(col({ format: { type: 'no-such-type' } }))).toBe('text');
  });
});

describe('resolveOperatorSetForColumn', () => {
  it('text column → text operators + universal empty-axis', () => {
    const ops = resolveOperatorSetForColumn(col(undefined));
    expect(ops).toEqual(
      expect.arrayContaining([
        'contains',
        'not-contains',
        'starts-with',
        'ends-with',
        'equals',
        'not-equals',
        'is-empty',
        'is-not-empty',
      ])
    );
    // Numeric / date keys absent for a text column.
    expect(ops).not.toContain('gt');
    expect(ops).not.toContain('before');
  });

  it('number column → number operators + universal', () => {
    const ops = resolveOperatorSetForColumn(col({ format: { type: 'number' } }));
    expect(ops).toEqual(
      expect.arrayContaining([
        'equals',
        'not-equals',
        'gt',
        'gte',
        'lt',
        'lte',
        'between',
        'is-empty',
        'is-not-empty',
      ])
    );
    expect(ops).not.toContain('contains');
    // `startsWithOp.appliesToTypes` was widened to include `'number'`, so
    // a number column's operator set now includes `'starts-with'`.
    expect(ops).toContain('starts-with');
  });

  it('date column → date operators + universal', () => {
    const ops = resolveOperatorSetForColumn(col({ format: { type: 'date' } }));
    expect(ops).toEqual(
      expect.arrayContaining([
        'equals',
        'not-equals',
        'before',
        'after',
        'between',
        'is-empty',
        'is-not-empty',
      ])
    );
    expect(ops).not.toContain('gt');
    expect(ops).not.toContain('contains');
    expect(ops).not.toContain('starts-with');
  });

  // No `starts-with` on date, datetime or time.
  it.each(['date', 'datetime', 'time'])('%s column offers the 7 date operators, no starts-with', (type) => {
    const ops = resolveOperatorSetForColumn(col({ format: { type } }));
    expect([...ops].sort()).toEqual(
      ['after', 'before', 'between', 'equals', 'is-empty', 'is-not-empty', 'not-equals']
    );
  });

  it('text and number columns keep starts-with', () => {
    expect(resolveOperatorSetForColumn(col(undefined))).toContain('starts-with');
    expect(resolveOperatorSetForColumn(col({ format: { type: 'number' } }))).toContain('starts-with');
  });

  it('date column: allowOperators listing only starts-with is ignored (full date list)', () => {
    const column = col({ format: { type: 'date' } }, { allowOperators: ['starts-with'] });
    expect(resolveOperatorSetForColumn(column)).toHaveLength(7);
  });

  it('date column: allowOperators naming starts-with does not bring it back', () => {
    const mixed = resolveOperatorSetForColumn(
      col({ format: { type: 'date' } }, { allowOperators: ['starts-with', 'equals'] })
    );
    expect(mixed).toEqual(['equals']);
  });

  it('boolean column → boolean operators (equals + universal)', () => {
    const ops = resolveOperatorSetForColumn(col({ format: { type: 'boolean' } }));
    expect(ops).toEqual(
      expect.arrayContaining(['equals', 'is-empty', 'is-not-empty'])
    );
    expect(ops).not.toContain('gt');
    expect(ops).not.toContain('contains');
  });

  it('column.filter.allowOperators restricts the set', () => {
    const c = col({ format: { type: 'text' } }, { allowOperators: ['equals'] });
    const ops = resolveOperatorSetForColumn(c);
    expect(ops).toEqual(['equals']);
  });

  it('column.filter.allowOperators with empty array falls back to full set (degenerate)', () => {
    const c = col({ format: { type: 'text' } }, { allowOperators: [] });
    const ops = resolveOperatorSetForColumn(c);
    expect(ops.length).toBeGreaterThan(0);
  });
});

describe('resolveDefaultOperator', () => {
  it('text column → "contains" (preserves today\'s behavior)', () => {
    expect(resolveDefaultOperator(col(undefined))).toBe('contains');
  });

  it('number column → "starts-with"', () => {
    expect(resolveDefaultOperator(col({ format: { type: 'number' } }))).toBe('starts-with');
  });

  it('date column → "equals"', () => {
    // The date axis reverted to
    // `'equals'` because the calendar picker swallows mid-typing values, so
    // `'starts-with'` could never narrow as the user types, and it is not offered on dates.
    expect(resolveDefaultOperator(col({ format: { type: 'date' } }))).toBe('equals');
  });

  it('boolean column → "equals"', () => {
    expect(resolveDefaultOperator(col({ format: { type: 'boolean' } }))).toBe('equals');
  });

  it('column.filter.defaultOperator overrides when valid for the column type', () => {
    expect(
      resolveDefaultOperator(col(undefined, { defaultOperator: 'starts-with' }))
    ).toBe('starts-with');
  });

  it('column.filter.defaultOperator override still wins over new number default', () => {
    // The per-column override beats the (new) per-axis default.
    expect(
      resolveDefaultOperator(
        col({ format: { type: 'number' } }, { defaultOperator: 'equals' })
      )
    ).toBe('equals');
  });

  it.each(['date', 'datetime', 'time'])(
    '%s column: defaultOperator starts-with falls back to equals',
    (type) => {
      expect(
        resolveDefaultOperator(col({ format: { type } }, { defaultOperator: 'starts-with' }))
      ).toBe('equals');
    }
  );

  it('column.filter.defaultOperator silently falls back when invalid for the type', () => {
    // 'gt' is not in text column's set → fall back to text default ('contains').
    expect(
      resolveDefaultOperator(col(undefined, { defaultOperator: 'gt' }))
    ).toBe('contains');
  });
});

describe('resolveLeafCaseSensitive (per-leaf > per-column > global default)', () => {
  it('per-leaf override wins when provided', () => {
    const c = col(undefined, { defaultCaseSensitive: false });
    expect(resolveLeafCaseSensitive(c, true, false)).toBe(true);
    expect(resolveLeafCaseSensitive(c, false, true)).toBe(false);
  });

  it('per-column override wins when per-leaf undefined', () => {
    const c = col(undefined, { defaultCaseSensitive: true });
    expect(resolveLeafCaseSensitive(c, undefined, false)).toBe(true);
  });

  it('global default applies when per-leaf and per-column both unset', () => {
    const c = col(undefined);
    expect(resolveLeafCaseSensitive(c, undefined, true)).toBe(true);
    expect(resolveLeafCaseSensitive(c, undefined, false)).toBe(false);
  });
});
