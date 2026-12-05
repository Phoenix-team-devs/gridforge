import { describe, it, expect } from 'vitest';
import type { FilterExpression, FilterLeaf } from '@gridforge/react-core';
import { hasOrAcrossColumns } from '../orAcrossColumns';

const leaf = (columnId: string, operator: string, value: unknown) =>
  ({ type: 'filter', columnId, operator, value }) as FilterLeaf;
const or = (...children: FilterExpression[]): FilterExpression => ({ type: 'or', children });
const and = (...children: FilterExpression[]): FilterExpression => ({ type: 'and', children });

describe('hasOrAcrossColumns', () => {
  it('OR across two columns', () => {
    expect(hasOrAcrossColumns(or(leaf('a', 'contains', 'x'), leaf('b', 'contains', 'y')))).toBe(
      true
    );
  });
  it('OR on one column', () => {
    expect(hasOrAcrossColumns(or(leaf('a', 'contains', 'x'), leaf('a', 'contains', 'y')))).toBe(
      false
    );
  });
  it('or with one active child is AND across columns', () => {
    expect(
      hasOrAcrossColumns(or(and(leaf('a', 'contains', 'x'), leaf('b', 'contains', 'y'))))
    ).toBe(false);
  });
  it('inactive leaves are not counted', () => {
    expect(hasOrAcrossColumns(or(leaf('a', 'contains', 'x'), leaf('b', 'contains', '')))).toBe(
      false
    );
  });
  it('an inactive child does not count towards the two active children', () => {
    expect(
      hasOrAcrossColumns(
        or(and(leaf('a', 'contains', 'x'), leaf('b', 'contains', 'y')), leaf('c', 'contains', ''))
      )
    ).toBe(false);
  });
  it('nested or of two ANDs across columns', () => {
    const pair = () => and(leaf('a', 'gt', 0), leaf('b', 'contains', 'n'));
    expect(hasOrAcrossColumns(and(or(pair(), pair())))).toBe(true);
  });
  it('AND across columns and the empty tree', () => {
    expect(hasOrAcrossColumns(and(leaf('a', 'contains', 'x'), leaf('b', 'contains', 'y')))).toBe(
      false
    );
    expect(hasOrAcrossColumns(and())).toBe(false);
  });
  // OAC-8: the only killer of MD8 (the `isFilterActive` guard inside `collectActiveColumns`).
  // The `and` child is active through `a`; its inactive `b` must not add a second column.
  it('a nested inactive leaf is not counted', () => {
    expect(
      hasOrAcrossColumns(
        or(and(leaf('a', 'contains', 'x'), leaf('b', 'contains', '')), leaf('a', 'contains', 'y'))
      )
    ).toBe(false);
  });
});
