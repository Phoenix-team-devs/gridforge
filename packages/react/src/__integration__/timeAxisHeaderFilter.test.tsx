/**
 * End-to-end time-axis filter integration test. Picker + HeaderFilterCell +
 * filter evaluator wired together, exercising the wire-shape contract
 * (`'HH:mm'`) the picker commits and the engine's time-of-day projection
 * for ms-timestamp cell values.
 *
 * The engine unit tests at
 * `packages/core/src/filtering/__tests__/timeAxisFiltering.test.ts` exercise
 * the engine in isolation against bare-time-string ROW values, but the
 * playground row data is a ms-timestamp `number`, not a bare time string.
 * Without the equality/comparison dispatcher's bare-time-string detection
 * (added with this test), the picker commits `'09:15'` but the row
 * `cellValue = 1704096900000` text-compares as `'1704096900000' !== '09:15'`
 * and silently no-ops every row.
 *
 * This file asserts the picker-committed wire shape and the evaluator's
 * behavior against ms-timestamp row data — the exact end-to-end path
 * that broke before the fix.
 */
import { describe, it, expect } from 'vitest';
import { evaluateFilterExpression } from '@gridforge/core/filtering';
import type { FilterExpression } from '@gridforge/core/filtering';
// Side-effect import: register built-ins.
import '@gridforge/core/filtering';
import {
  dateToWireString,
  wireStringToDate,
} from '@gridforge/core';

interface Row {
  shiftTime: number; // ms-timestamp (playground shape)
}

function getterFor(row: Row): (id: string) => unknown {
  return (id) => (row as unknown as Record<string, unknown>)[id];
}

function leaf(operator: string, value: unknown): FilterExpression {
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

describe('time-axis end-to-end (picker wire shape + ms-timestamp cell values)', () => {
  // Anchor: a known ms-timestamp at local 09:15:00 on 2024-01-01 (matches
  // playground `defaultState.ts:14 — shiftTime: new Date('2024-01-01T09:15:00').getTime()`).
  const cellMs = new Date(2024, 0, 1, 9, 15, 0, 0).getTime();

  it("dateToWireString({kind:'time'}) round-trips through wireStringToDate", () => {
    const d = new Date(2024, 0, 1, 9, 15, 0, 0);
    const wire = dateToWireString({ value: d, kind: 'time' });
    expect(wire).toBe('09:15');
    const back = wireStringToDate({ value: wire, kind: 'time' });
    expect(back).toBeInstanceOf(Date);
    expect(back!.getHours()).toBe(9);
    expect(back!.getMinutes()).toBe(15);
  });

  it("equals('09:15') matches an ms-timestamp cell whose local-time HH:mm is 09:15", () => {
    // Before the fix the engine text-compared '1704096900000' !== '09:15'
    // and silently no-op'd. Post-fix: bare-time-string detection projects
    // both sides onto the 1970-01-01 anchor.
    expect(evaluateFilterExpression(leaf('equals', '09:15'), { shiftTime: cellMs }, getterFor({ shiftTime: cellMs }))).toBe(true);
  });

  it("equals('09:16') does NOT match the same ms-timestamp cell", () => {
    expect(evaluateFilterExpression(leaf('equals', '09:16'), { shiftTime: cellMs }, getterFor({ shiftTime: cellMs }))).toBe(false);
  });

  it("after('09:00') matches a 09:15 ms-timestamp; before('09:00') does not", () => {
    expect(evaluateFilterExpression(leaf('after', '09:00'), { shiftTime: cellMs }, getterFor({ shiftTime: cellMs }))).toBe(true);
    expect(evaluateFilterExpression(leaf('before', '09:00'), { shiftTime: cellMs }, getterFor({ shiftTime: cellMs }))).toBe(false);
  });

  it("between(['09:00','10:00']) includes the 09:15 ms-timestamp", () => {
    expect(
      evaluateFilterExpression(
        leaf('between', ['09:00', '10:00']),
        { shiftTime: cellMs },
        getterFor({ shiftTime: cellMs }),
      ),
    ).toBe(true);
  });

  it("between(['10:00','11:00']) excludes the 09:15 ms-timestamp", () => {
    expect(
      evaluateFilterExpression(
        leaf('between', ['10:00', '11:00']),
        { shiftTime: cellMs },
        getterFor({ shiftTime: cellMs }),
      ),
    ).toBe(false);
  });

  it("not-equals('09:15') rejects the 09:15 ms-timestamp", () => {
    expect(evaluateFilterExpression(leaf('not-equals', '09:15'), { shiftTime: cellMs }, getterFor({ shiftTime: cellMs }))).toBe(false);
    expect(evaluateFilterExpression(leaf('not-equals', '10:00'), { shiftTime: cellMs }, getterFor({ shiftTime: cellMs }))).toBe(true);
  });

  it("equals('09:15') still matches a bare-time-string row value (regression: bare-time contract preserved)", () => {
    // The original test at timeAxisFiltering.test.ts passed
    // bare 'HH:mm' on BOTH sides. The fix MUST NOT regress that path.
    const row = { shiftTime: '09:15' as unknown as number };
    expect(evaluateFilterExpression(leaf('equals', '09:15'), row, getterFor(row))).toBe(true);
  });
});

// `starts-with` is not offered on date-axis columns and `setFilterModel`
// drops such a leaf, but a direct evaluator call still reaches it and must not throw
// for any cell value or needle.
describe('starts-with called directly on a time column never throws', () => {
  const cells: Array<[string, unknown]> = [
    ['epoch number', new Date(2024, 0, 1, 18, 30).getTime()],
    ['Date', new Date(2024, 0, 1, 18, 30)],
    ['invalid Date', new Date(NaN)],
    ['ISO string', '2024-01-01T18:30:00'],
    ['HH:mm string', '18:30'],
    ['NaN', NaN],
    ['null', null],
    ['undefined', undefined],
    ['object', { a: 1 }],
  ];
  const needles: Array<[string, unknown]> = [
    ['text', '6'],
    ['number', 6],
    ['empty', ''],
    ['null', null],
    ['undefined', undefined],
    ['array', ['6', '7']],
    ['object', { a: 1 }],
  ];
  for (const [cn, cell] of cells) {
    for (const [nn, needle] of needles) {
      it(`cell ${cn}, needle ${nn}`, () => {
        const row = { shiftTime: cell as number };
        expect(() =>
          evaluateFilterExpression(leaf('starts-with', needle), row, getterFor(row)),
        ).not.toThrow();
      });
    }
  }
});
