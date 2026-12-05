import { describe, it, expect } from 'vitest';
import { getRangeEdgeClasses } from '@gridforge/react-core';

// Sheets-style perimeter ring. Edges are derived by probing the same
// membership predicate the render layer uses (`isCellInRange`) on the four
// neighbours, so there is no second source of truth for the rectangle.

/** Membership predicate for the rectangle rows 2..4 × cols 1..3. */
const inRect = (r: number, c: number) => r >= 2 && r <= 4 && c >= 1 && c <= 3;

describe('getRangeEdgeClasses', () => {
  it('corner cells contribute their two edges', () => {
    expect(getRangeEdgeClasses(2, 1, inRect)).toBe('gf-cell-range-top gf-cell-range-left');
    expect(getRangeEdgeClasses(2, 3, inRect)).toBe('gf-cell-range-top gf-cell-range-right');
    expect(getRangeEdgeClasses(4, 1, inRect)).toBe('gf-cell-range-bottom gf-cell-range-left');
    expect(getRangeEdgeClasses(4, 3, inRect)).toBe('gf-cell-range-bottom gf-cell-range-right');
  });

  it('side cells contribute exactly one edge', () => {
    expect(getRangeEdgeClasses(2, 2, inRect)).toBe('gf-cell-range-top');
    expect(getRangeEdgeClasses(4, 2, inRect)).toBe('gf-cell-range-bottom');
    expect(getRangeEdgeClasses(3, 1, inRect)).toBe('gf-cell-range-left');
    expect(getRangeEdgeClasses(3, 3, inRect)).toBe('gf-cell-range-right');
  });

  it('interior cells contribute nothing — no lines between selected cells', () => {
    expect(getRangeEdgeClasses(3, 2, inRect)).toBe('');
  });

  it('the cell directly ABOVE the range marks itself (its border-bottom is the top perimeter)', () => {
    expect(getRangeEdgeClasses(1, 2, inRect)).toBe('gf-cell-above-range');
  });

  it('the cell directly LEFT of the range marks itself (its border-right is the left perimeter)', () => {
    // Neighbouring wrappers are not DOM siblings (column-slot layouts), so CSS
    // sibling combinators cannot reach this line either — the render layer marks it.
    expect(getRangeEdgeClasses(3, 0, inRect)).toBe('gf-cell-left-of-range');
  });

  it('the diagonal corner bystander carries nothing — marks are per-axis', () => {
    // (1,0) is above-left of the rectangle: the cell below it (2,0) and the cell
    // right of it (1,1) are both OUTSIDE the range, so it owns no perimeter line.
    expect(getRangeEdgeClasses(1, 0, inRect)).toBe('');
  });

  it('other bystanders contribute nothing', () => {
    expect(getRangeEdgeClasses(5, 2, inRect)).toBe(''); // below
    expect(getRangeEdgeClasses(3, 4, inRect)).toBe(''); // right
    expect(getRangeEdgeClasses(0, 0, inRect)).toBe(''); // far corner
  });

  it('a single-cell range paints all four edges', () => {
    const single = (r: number, c: number) => r === 5 && c === 7;
    expect(getRangeEdgeClasses(5, 7, single)).toBe(
      'gf-cell-range-top gf-cell-range-bottom gf-cell-range-left gf-cell-range-right'
    );
  });

  it('a single-row range paints top+bottom on every cell, caps on the ends', () => {
    const row = (r: number, c: number) => r === 1 && c >= 0 && c <= 2;
    expect(getRangeEdgeClasses(1, 0, row)).toBe(
      'gf-cell-range-top gf-cell-range-bottom gf-cell-range-left'
    );
    expect(getRangeEdgeClasses(1, 1, row)).toBe('gf-cell-range-top gf-cell-range-bottom');
    expect(getRangeEdgeClasses(1, 2, row)).toBe(
      'gf-cell-range-top gf-cell-range-bottom gf-cell-range-right'
    );
  });
});
