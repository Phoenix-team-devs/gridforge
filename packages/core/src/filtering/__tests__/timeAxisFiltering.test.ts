/**
 * Time-axis end-to-end filter-evaluator tests. Covers `toComparableDateMs` (engine fix).
 *
 * Regression annotation: Pre-fix (before the bare-time-string branch added
 * to `toComparableDateMs`), `Date.parse('14:30')` returned NaN and every
 * time-axis filter operator silently no-op'd (returned false for every
 * row). The fix anchors bare 'HH:mm' / 'HH:mm:ss' strings to 1970-01-01 UTC
 * so that ordering is commensurate within the time axis.
 *
 * These tests exercise the full `evaluateFilterExpression` path against
 * rows whose cell values are bare time strings (the wire shape committed
 * by `HeaderFilterDatePicker` for `kind='time'` columns).
 */
import { describe, it, expect } from 'vitest';
import type { FilterExpression } from '../types';
import { evaluateFilterExpression } from '../evaluator';
// Side-effect import — registers built-in operators.
import '../builtins';

interface Row {
  shiftTime?: string;
}

function getterFor(row: Row): (id: string) => unknown {
  return (id) => (row as Record<string, unknown>)[id];
}

function timeLeaf(operator: string, value: unknown): FilterExpression {
  return {
    type: 'and',
    children: [
      {
        type: 'filter',
        columnId: 'shiftTime',
        operator: operator as never,
        value: value as never,
      } as FilterExpression,
    ],
  };
}

function evalWith(tree: FilterExpression, row: Row): boolean {
  return evaluateFilterExpression(tree, row, getterFor(row));
}

describe('time-axis filter evaluator (regression: bare-time-string engine fix)', () => {
  it("equals('14:30') matches a row whose value is '14:30'", () => {
    // Pre-fix: returned false for every row (NaN-vs-NaN equality).
    expect(evalWith(timeLeaf('equals', '14:30'), { shiftTime: '14:30' })).toBe(true);
  });

  it("equals('14:30') does NOT match a row whose value is '15:00'", () => {
    expect(evalWith(timeLeaf('equals', '14:30'), { shiftTime: '15:00' })).toBe(false);
  });

  it("after('14:30') matches '15:00' and rejects '13:00'", () => {
    // Pre-fix: both returned false. Now the ordering is real.
    expect(evalWith(timeLeaf('after', '14:30'), { shiftTime: '15:00' })).toBe(true);
    expect(evalWith(timeLeaf('after', '14:30'), { shiftTime: '13:00' })).toBe(false);
  });

  it("before('14:30') filters '13:00' in, '15:00' out", () => {
    expect(evalWith(timeLeaf('before', '14:30'), { shiftTime: '13:00' })).toBe(true);
    expect(evalWith(timeLeaf('before', '14:30'), { shiftTime: '15:00' })).toBe(false);
  });

  it("between(['09:00', '17:00']) filters '12:30' in", () => {
    // Pre-fix: silent no-op (between's range comparison resolves NaN both
    // ways → false for every row). Now the range is honored.
    expect(
      evalWith(timeLeaf('between', ['09:00', '17:00']), { shiftTime: '12:30' }),
    ).toBe(true);
  });

  it("between(['09:00', '17:00']) filters '08:00' out (below lower bound)", () => {
    expect(
      evalWith(timeLeaf('between', ['09:00', '17:00']), { shiftTime: '08:00' }),
    ).toBe(false);
  });

  it("between(['09:00', '17:00']) filters '17:30' out (above upper bound)", () => {
    expect(
      evalWith(timeLeaf('between', ['09:00', '17:00']), { shiftTime: '17:30' }),
    ).toBe(false);
  });

  it("between(['09:00', '17:00']) is inclusive at the bounds", () => {
    expect(
      evalWith(timeLeaf('between', ['09:00', '17:00']), { shiftTime: '09:00' }),
    ).toBe(true);
    expect(
      evalWith(timeLeaf('between', ['09:00', '17:00']), { shiftTime: '17:00' }),
    ).toBe(true);
  });
});
