/**
 * Unit tests — pure quick-filter predicate factory `createQuickFilterPredicate`.
 *
 * Match semantics are DISPLAY + RAW:
 * for a non-empty normalized query a row passes
 * iff the query is a case-insensitive substring of EITHER each cell's
 * `formatValue(rawValue, optionsFromMetaFormat)` display string (when
 * `meta.format` exists) OR its `String(rawValue)` raw string, for ANY column
 * (OR across columns, first-match short-circuit). Empty / whitespace query →
 * pass-through (`() => true`); `null` / `undefined` cell → `''` (no match).
 */
import { describe, it, expect } from 'vitest';
import { createQuickFilterPredicate } from './quickFilterMatcher';
import type { GridColumn } from '../../types';

interface Row {
  id: number;
  name: string;
  amount: number;
}

/**
 * Builds a `getValue(columnId) => rawValue` reader over a plain row object,
 * mirroring how the filter pipeline reads cell values through
 * `row.getValue(columnId)`.
 */
function getValueFor(row: Record<string, unknown>): (columnId: string) => unknown {
  return (columnId: string) => row[columnId];
}

describe('createQuickFilterPredicate — display + raw match semantics', () => {
  it('matches BOTH the formatted display and the raw value of a number/currency column', () => {
    // `amount` raw `1200` displays `$1,200.00` (en-US, currency, precision 2).
    const columns: GridColumn<Row>[] = [
      { id: 'name', accessorKey: 'name', header: 'Name' },
      {
        id: 'amount',
        accessorKey: 'amount',
        header: 'Amount',
        meta: { format: { type: 'currency' } },
      } as GridColumn<Row>,
    ];
    const row = { name: 'widget', amount: 1200 };
    const getValue = getValueFor(row);

    // Display candidate: `$1,200.00` contains `1,200`.
    expect(createQuickFilterPredicate('1,200', columns, 'en-US')(row, getValue)).toBe(true);
    // Raw candidate: `String(1200)` === `'1200'` contains `1200`.
    expect(createQuickFilterPredicate('1200', columns, 'en-US')(row, getValue)).toBe(true);
    // Full display string also matches.
    expect(createQuickFilterPredicate('$1,200.00', columns, 'en-US')(row, getValue)).toBe(true);
    // `1300` is a substring of NEITHER candidate (substring, not numeric ≥).
    expect(createQuickFilterPredicate('1300', columns, 'en-US')(row, getValue)).toBe(false);
  });

  it('matches raw String() for a column with no meta.format', () => {
    const columns: GridColumn<Row>[] = [
      { id: 'amount', accessorKey: 'amount', header: 'Amount' },
    ];
    const row = { amount: 42 };
    const getValue = getValueFor(row);

    expect(createQuickFilterPredicate('42', columns)(row, getValue)).toBe(true);
    expect(createQuickFilterPredicate('43', columns)(row, getValue)).toBe(false);
  });

  it('falls back to String(rawValue) for a custom renderCell column (DOM text is invisible to formatValue)', () => {
    // The custom `renderCell` would display "STATUS: Active" in the DOM, but
    // `formatValue` cannot observe it — the matcher sees only `String(rawValue)`
    // (`'active'`).
    const columns: GridColumn<Row>[] = [
      {
        id: 'status',
        accessorKey: 'status',
        header: 'Status',
        renderCell: ({ value }: { value: unknown }) => `STATUS: ${String(value)}`,
      } as unknown as GridColumn<Row>,
    ];
    const row = { status: 'active' };
    const getValue = getValueFor(row);

    // Raw value matches.
    expect(createQuickFilterPredicate('active', columns)(row, getValue)).toBe(true);
    // The rendered DOM prefix "status:" is NOT matchable (display === raw here).
    expect(createQuickFilterPredicate('STATUS:', columns)(row, getValue)).toBe(false);
  });

  it('is case-insensitive and trims the query', () => {
    const columns: GridColumn<Row>[] = [
      { id: 'name', accessorKey: 'name', header: 'Name' },
    ];
    const row = { name: 'alice' };
    const getValue = getValueFor(row);

    // Leading/trailing whitespace trimmed; case folded.
    expect(createQuickFilterPredicate('  ALICE ', columns)(row, getValue)).toBe(true);
    expect(createQuickFilterPredicate('Ali', columns)(row, getValue)).toBe(true);
    expect(createQuickFilterPredicate('bob', columns)(row, getValue)).toBe(false);
  });

  it('ORs across columns with first-match short-circuit', () => {
    const columns: GridColumn<Row>[] = [
      { id: 'first', accessorKey: 'first', header: 'First' },
      { id: 'second', accessorKey: 'second', header: 'Second' },
    ];
    const row = { first: 'apple', second: 'banana' };

    // Query matches ONLY the second column → true (OR across columns).
    expect(
      createQuickFilterPredicate('banana', columns)(row, getValueFor(row)),
    ).toBe(true);
    // Query matches NO column → false.
    expect(
      createQuickFilterPredicate('cherry', columns)(row, getValueFor(row)),
    ).toBe(false);

    // First-match short-circuit: a getValue that throws on the SECOND column
    // is never reached when the FIRST column already matches.
    const shortCircuitGetValue = (columnId: string): unknown => {
      if (columnId === 'second') throw new Error('second column should not be read');
      return columnId === 'first' ? 'apple' : undefined;
    };
    expect(
      createQuickFilterPredicate('apple', columns)(row, shortCircuitGetValue),
    ).toBe(true);
  });

  it('empty / whitespace-only query is pass-through (quick filter inactive)', () => {
    const columns: GridColumn<Row>[] = [
      { id: 'name', accessorKey: 'name', header: 'Name' },
    ];
    const row = { name: 'anything' };
    const getValue = getValueFor(row);

    expect(createQuickFilterPredicate('', columns)(row, getValue)).toBe(true);
    expect(createQuickFilterPredicate('   ', columns)(row, getValue)).toBe(true);
    // Pass-through ignores the column values entirely (never even reads them).
    const throwingGetValue = (): unknown => {
      throw new Error('pass-through predicate must not read cell values');
    };
    expect(createQuickFilterPredicate('  ', columns)(row, throwingGetValue)).toBe(true);
  });

  it('null / undefined cell coerces to "" and contributes no match', () => {
    const columns: GridColumn<Row>[] = [
      { id: 'name', accessorKey: 'name', header: 'Name' },
      { id: 'note', accessorKey: 'note', header: 'Note' },
    ];
    const nullRow = { name: null, note: undefined };
    const getValue = getValueFor(nullRow);

    // No column has a value → a non-empty query never matches.
    expect(createQuickFilterPredicate('x', columns)(nullRow, getValue)).toBe(false);
    // An empty-string query would be pass-through (covered above), so use a
    // real query: a null cell does not spuriously match the query.
    expect(createQuickFilterPredicate('null', columns)(nullRow, getValue)).toBe(false);
    expect(
      createQuickFilterPredicate('undefined', columns)(nullRow, getValue),
    ).toBe(false);
  });
});
