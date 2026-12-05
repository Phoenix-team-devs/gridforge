/**
 * End-to-end engine integration tests for the per-axis default-operator chain.
 *
 * Asserts that the chain wires through correctly from the resolver
 * (`resolveDefaultOperator`) → the operator-registry (`startsWithOp`
 * `appliesToTypes` + per-axis dispatch in `applies`) → the engine
 * (`evaluateFilterExpression`) so the row-set narrows monotonically as the
 * user types under `commitMode: 'live'`. This file is the integration /
 * engine-level evidence that the unit-level seam choice (per-axis dispatch
 * in `startsWithOp.applies`) produces the consumer-visible behavior. It
 * covers the number axis, the date axis and the text/boolean no-regression
 * invariants, and complements manual playground verification.
 */
import { describe, it, expect } from 'vitest';
import type { GridColumn } from '@gridforge/react-core';
import {
  evaluateFilterExpression,
  type FilterExpression,
} from '@gridforge/core/filtering';
// Side-effect import — registers built-ins (incl. widened `startsWithOp`).
import '@gridforge/core/filtering';
import {
  resolveDefaultOperator,
  resolveOperatorSetForColumn,
} from '../features/headerFilter/typeInference';

interface NumberRow {
  age: number;
}

interface DateRow {
  birthDate: Date;
}

interface BooleanRow {
  active: boolean;
}

interface TextRow {
  email: string;
}

function col<T>(
  id: string,
  meta?: Record<string, unknown>,
  filter?: Record<string, unknown>
): GridColumn<T> {
  const base: Record<string, unknown> = {
    id,
    accessorKey: id,
    header: id,
    headerFilter: true,
  };
  if (meta) base.meta = meta;
  if (filter) base.filter = filter;
  return base as unknown as GridColumn<T>;
}

function leaf(columnId: string, operator: string, value: unknown): FilterExpression {
  return {
    type: 'and',
    children: [
      {
        type: 'filter',
        columnId,
        operator: operator as never,
        value: value as never,
      } as FilterExpression,
    ],
  };
}

function applyFilter<T extends Record<string, unknown>>(
  rows: readonly T[],
  tree: FilterExpression
): readonly T[] {
  return rows.filter((row) =>
    evaluateFilterExpression(tree, row, (id) => row[id])
  );
}

/* ------------------------------------------------------------------ */
/* Number axis — engine end-to-end                                   */
/* ------------------------------------------------------------------ */

describe('default-operator per-axis — number column engine integration', () => {
  const numberColumn = col<NumberRow>('age', { format: { type: 'number' } });

  it('resolveDefaultOperator(numberColumn) === "starts-with" (no override)', () => {
    expect(resolveDefaultOperator(numberColumn)).toBe('starts-with');
  });

  it("resolveOperatorSetForColumn(numberColumn) includes 'starts-with' (UI dropdown lists it)", () => {
    // The operator dropdown exposes `'starts-with'` for number columns.
    const ops = resolveOperatorSetForColumn(numberColumn);
    expect(ops).toContain('starts-with');
  });

  it('monotonic narrowing: typing "2" → "25" → "250" against a number-axis row set', () => {
    // Row set covering 0, 25, 30, 200, 250, -5
    // (the negative is included to exercise predictability).
    const rows: NumberRow[] = [
      { age: 5 },
      { age: 25 },
      { age: 30 },
      { age: 200 },
      { age: 250 },
      { age: -5 },
    ];

    // Empty needle — every row matches (filter-not-yet-typed affordance).
    const stage0 = applyFilter(rows, leaf('age', 'starts-with', ''));
    expect(stage0.map((r) => r.age)).toEqual([5, 25, 30, 200, 250, -5]);

    // Typing `2` → rows beginning with "2": 25, 200, 250.
    const stage1 = applyFilter(rows, leaf('age', 'starts-with', '2'));
    expect(stage1.map((r) => r.age)).toEqual([25, 200, 250]);

    // Typing `25` → rows beginning with "25": 25, 250. Strict subset of stage1.
    const stage2 = applyFilter(rows, leaf('age', 'starts-with', '25'));
    expect(stage2.map((r) => r.age)).toEqual([25, 250]);

    // Typing `250` → rows beginning with "250": just 250. Strict subset of stage2.
    const stage3 = applyFilter(rows, leaf('age', 'starts-with', '250'));
    expect(stage3.map((r) => r.age)).toEqual([250]);

    // Monotonicity invariant — each stage's matches are a subset of the prior.
    const subsetOf = (a: readonly NumberRow[], b: readonly NumberRow[]) =>
      a.every((row) => b.includes(row));
    expect(subsetOf(stage1, stage0)).toBe(true);
    expect(subsetOf(stage2, stage1)).toBe(true);
    expect(subsetOf(stage3, stage2)).toBe(true);
  });

  it('negative-number predictability: typing "5" does NOT match `-5`', () => {
    // `"-5".startsWith("5")` is false.
    const rows: NumberRow[] = [{ age: 5 }, { age: 50 }, { age: -5 }];
    const matched = applyFilter(rows, leaf('age', 'starts-with', '5'));
    expect(matched.map((r) => r.age)).toEqual([5, 50]);
    // Typing `-5` explicitly DOES match `-5`.
    const minus = applyFilter(rows, leaf('age', 'starts-with', '-5'));
    expect(minus.map((r) => r.age)).toEqual([-5]);
  });

  it('per-column override beats the new default — `defaultOperator: "equals"` resolves to equals', () => {
    // Per-column override precedence is preserved.
    const overriddenColumn = col<NumberRow>(
      'age',
      { format: { type: 'number' } },
      { defaultOperator: 'equals' }
    );
    expect(resolveDefaultOperator(overriddenColumn)).toBe('equals');
    // Engine consequence: with `equals 25`, only the exact `25` row matches —
    // NOT 250 / 2500 (which would match under the new `'starts-with'` default).
    const rows: NumberRow[] = [{ age: 25 }, { age: 250 }, { age: 2500 }];
    const matched = applyFilter(rows, leaf('age', 'equals', 25));
    expect(matched.map((r) => r.age)).toEqual([25]);
  });
});

/* ------------------------------------------------------------------ */
/* Date axis — engine end-to-end                                     */
/* ------------------------------------------------------------------ */

describe('default-operator per-axis — date column engine integration', () => {
  const dateColumn = col<DateRow>('birthDate', { format: { type: 'date' } });

  it('resolveDefaultOperator(dateColumn) === "equals"', () => {
    // The date axis defaults to
    // `'equals'`. The calendar picker swallows mid-typing values, so
    // `'starts-with'` could never narrow as the user types. The
    // `appliesToTypes` widening to include `'date'` is preserved so consumers
    // with a free-text typing input can opt INTO `'starts-with'` per column.
    expect(resolveDefaultOperator(dateColumn)).toBe('equals');
  });

  it("resolveOperatorSetForColumn(dateColumn) still includes 'starts-with' for opt-in use", () => {
    // `appliesToTypes` retains `'date'`. Consumers who
    // provide a free-text typing input can opt into
    // `'starts-with'` per column via `column.filter.defaultOperator`.
    const ops = resolveOperatorSetForColumn(dateColumn);
    expect(ops).toContain('starts-with');
  });

  it('starts-with evaluator still works on dates via per-column opt-in (monotonic narrowing when input emits raw strings)', () => {
    // Even though the default operator reverts to `'equals'`, the
    // `startsWithOp` evaluator is still applicable to dates per the retained
    // `appliesToTypes` widening. Consumers who opt in via
    // `column.filter.defaultOperator: 'starts-with'` AND provide an input that
    // emits raw partial-date strings get this monotonic-narrowing behavior.
    // TZ-STABILITY: fixtures use the LOCAL constructor
    // `new Date(y, m, d)` (local midnight → stable LOCAL calendar day) rather
    // than `new Date('...T00:00:00Z')`. The date operators match the
    // cell's LOCAL calendar day via `dateToLocalIsoDay`; a UTC-midnight seed's
    // local day drifts to the previous day under a UTC-negative host zone and
    // breaks the match. Local-constructor seeds keep the seed cell's LOCAL day
    // equal to the day filtered for in every injected zone.
    const rows: DateRow[] = [
      { birthDate: new Date(2025, 11, 31) },
      { birthDate: new Date(2026, 0, 15) },
      { birthDate: new Date(2026, 0, 16) },
      { birthDate: new Date(2026, 1, 1) },
      { birthDate: new Date(2027, 0, 15) },
    ];

    const stage1 = applyFilter(rows, leaf('birthDate', 'starts-with', '2026'));
    expect(stage1.length).toBe(3);
    // TZ-stable: assert the cell's LOCAL calendar components.
    expect(stage1.every((r) => r.birthDate.getFullYear() === 2026)).toBe(true);

    const stage2 = applyFilter(rows, leaf('birthDate', 'starts-with', '2026-01'));
    expect(stage2.length).toBe(2);
    expect(
      stage2.every(
        (r) =>
          r.birthDate.getFullYear() === 2026 && r.birthDate.getMonth() === 0
      )
    ).toBe(true);

    const stage3 = applyFilter(rows, leaf('birthDate', 'starts-with', '2026-01-15'));
    expect(stage3.length).toBe(1);
    expect(stage3[0].birthDate.getFullYear()).toBe(2026);
    expect(stage3[0].birthDate.getMonth()).toBe(0);
    expect(stage3[0].birthDate.getDate()).toBe(15);

    const subsetOf = (a: readonly DateRow[], b: readonly DateRow[]) =>
      a.every((row) => b.includes(row));
    expect(subsetOf(stage2, stage1)).toBe(true);
    expect(subsetOf(stage3, stage2)).toBe(true);
  });

  it('per-column override wins: `defaultOperator: "starts-with"` opts INTO the new behavior on date columns', () => {
    // Consumers can opt IN via per-column override. This
    // is the mirror image of the number column's opt-out test (which uses
    // `defaultOperator: 'equals'` to revert to the prior behavior).
    const optInColumn = col<DateRow>(
      'birthDate',
      { format: { type: 'date' } },
      { defaultOperator: 'starts-with' }
    );
    expect(resolveDefaultOperator(optInColumn)).toBe('starts-with');
  });
});

/* ------------------------------------------------------------------ */
/* No-regression invariants — text + boolean unchanged                  */
/* ------------------------------------------------------------------ */

describe('default-operator per-axis — text + boolean no-regression', () => {
  it('text column default is still "contains" (D.9 (g))', () => {
    const textColumn = col<TextRow>('email');
    expect(resolveDefaultOperator(textColumn)).toBe('contains');
  });

  it('text "contains" semantics unchanged — `joh` matches `john.smith@example.com`', () => {
    const rows: TextRow[] = [
      { email: 'john.smith@example.com' },
      { email: 'jane@example.com' },
    ];
    const matched = applyFilter(rows, leaf('email', 'contains', 'joh'));
    expect(matched.map((r) => r.email)).toEqual(['john.smith@example.com']);
  });

  it('boolean column default is still "equals" (D.9 (g))', () => {
    const booleanColumn = col<BooleanRow>('active', { format: { type: 'boolean' } });
    expect(resolveDefaultOperator(booleanColumn)).toBe('equals');
  });

  it('boolean "equals" semantics unchanged — `true` matches only true rows', () => {
    const rows: BooleanRow[] = [
      { active: true },
      { active: false },
      { active: true },
    ];
    const matched = applyFilter(rows, leaf('active', 'equals', true));
    expect(matched.map((r) => r.active)).toEqual([true, true]);
  });
});
