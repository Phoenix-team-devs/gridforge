/**
 * Integration regression: edit a cell, then filter
 * for the edited value; the edited row must remain in the filtered model.
 *
 * Before the `dateToLocalIsoDay` fix, committing a LOCAL-constructor `Date`
 * (the shape the date editor / picker produces — local midnight) into a row,
 * then applying an `equals` date filter for that same day, dropped the edited
 * row whenever the host zone made the cell's UTC day differ from its local
 * day. This exercises the shared edit -> store -> filter pipeline end to end.
 *
 * TZ-INJECTION MECHANISM (normative): the host zone is injected via the `TZ`
 * ENVIRONMENT VARIABLE on the vitest process (`process.env.TZ` set inside the
 * file at eval time does NOT take effect — the worker's V8 isolate locks the
 * zone first). Run under:
 *   TZ=Asia/Tokyo          npx vitest run <this file>   (UTC+9, -1 UTC drift)
 *   TZ=America/Los_Angeles npx vitest run <this file>   (UTC-8, +1 UTC drift)
 * The fix matches the LOCAL calendar day in every zone, so the assertions are
 * green under both injected zones and the native runner zone. EDITED fixtures
 * use the LOCAL constructor `new Date(y, m, d)` to expose the drift.
 *
 * Pattern derived from
 * `packages/react/src/__integration__/dateFilterTypedInput.test.tsx`
 * (engine-level `evaluateFilterExpression` integration over a row set).
 */
import { describe, it, expect } from 'vitest';
import {
  evaluateFilterExpression,
  type FilterExpression,
} from '@gridforge/core/filtering';
// Side-effect — register built-ins (date-axis dispatch on startsWith/equals).
import '@gridforge/core/filtering';

interface Row {
  id: number;
  birthDate: Date;
  age: number;
  name: string;
}

function leaf(
  columnId: string,
  operator: string,
  value: unknown,
): FilterExpression {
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

const dateColumnFormat = { type: 'date', dateStyle: 'short' } as const;

/**
 * Builds the engine's per-column context map (the production shape threaded
 * from `useGridTable`). Keyed by `columnId`.
 */
function dateContext(columnId: string, defaultLocale: string) {
  return new Map([
    [columnId, { columnFormat: dateColumnFormat as never, defaultLocale }],
  ]);
}

function applyFilter(
  rows: readonly Row[],
  tree: FilterExpression,
  columnContext?: ReadonlyMap<string, { columnFormat?: unknown; defaultLocale?: string }>,
): readonly Row[] {
  return rows.filter((row) =>
    evaluateFilterExpression(
      tree,
      row,
      (id) => (row as unknown as Record<string, unknown>)[id],
      { columnContext: columnContext as never },
    ),
  );
}

function seedRows(): Row[] {
  return [
    { id: 1, birthDate: new Date('2025-06-01T00:00:00Z'), age: 30, name: 'Ann' },
    { id: 2, birthDate: new Date('2025-06-02T00:00:00Z'), age: 31, name: 'Bob' },
    { id: 3, birthDate: new Date('2025-06-03T00:00:00Z'), age: 32, name: 'Cat' },
  ];
}

/* ------------------------------------------------------------------ */
/* Date axis — edit then filter regression                             */
/* ------------------------------------------------------------------ */

describe('integration — edit date cell then filter includes edited row', () => {
  it('committing a local-midnight Date then filtering equals for that day keeps the row', () => {
    const rows = seedRows();
    // Editor/picker commit shape: a LOCAL-constructor Date (local midnight).
    // Under Tokyo this serializes to the previous UTC day; under LA an
    // afternoon edit would serialize to the next UTC day. The fix anchors on
    // the LOCAL calendar day either way.
    rows[1].birthDate = new Date(2026, 0, 15); // edit Bob -> 2026-01-15 local

    const filtered = applyFilter(
      rows,
      leaf('birthDate', 'equals', '2026-01-15'),
      dateContext('birthDate', 'en-US'),
    );

    expect(filtered.map((r) => r.id)).toContain(2);
    expect(filtered.length).toBe(1);
  });

  it('local-afternoon edit (UTC- zone drift) is still included by an equals filter', () => {
    const rows = seedRows();
    rows[2].birthDate = new Date(2025, 11, 31, 16, 0); // Cat -> 2025-12-31 local afternoon

    const filtered = applyFilter(
      rows,
      leaf('birthDate', 'equals', '2025-12-31'),
      dateContext('birthDate', 'en-US'),
    );

    expect(filtered.map((r) => r.id)).toContain(3);
    expect(filtered.length).toBe(1);
  });
});

/* ------------------------------------------------------------------ */
/* Axis-scope guards — the fix is date-axis-isolated and the shared    */
/* edit -> store -> filter pipeline is intact for number and text.     */
/* ------------------------------------------------------------------ */

describe('integration — axis-scope guards (number / text unaffected)', () => {
  it('edit NUMBER cell then filter (equals) includes the edited row', () => {
    const rows = seedRows();
    rows[0].age = 99; // edit Ann's age

    const filtered = applyFilter(rows, leaf('age', 'equals', 99));

    expect(filtered.map((r) => r.id)).toContain(1);
    expect(filtered.length).toBe(1);
  });

  it('edit TEXT cell then filter (equals) includes the edited row', () => {
    const rows = seedRows();
    rows[0].name = 'Zara'; // edit Ann's name

    const filtered = applyFilter(rows, leaf('name', 'equals', 'Zara'));

    expect(filtered.map((r) => r.id)).toContain(1);
    expect(filtered.length).toBe(1);
  });
});
