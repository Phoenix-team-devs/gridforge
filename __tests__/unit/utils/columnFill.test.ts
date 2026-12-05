import { describe, it, expect } from 'vitest';
import { computeFillWidths } from '@gridforge/core';

describe('computeFillWidths', () => {
  it('fit-content keeps base widths and does not fill', () => {
    const res = computeFillWidths({
      columnIds: ['a', 'b'],
      baseWidths: { a: 100, b: 200 },
      availableWidth: 1000,
      layout: { mode: 'fit-content' },
    });
    expect(res.widths).toEqual({ a: 100, b: 200 });
    expect(res.totalWidth).toBe(300);
  });

  it('fill-last-column assigns remaining to last column (minus 1px to avoid overflow)', () => {
    const res = computeFillWidths({
      columnIds: ['a', 'b', 'c'],
      baseWidths: { a: 100, b: 100, c: 100 },
      availableWidth: 350,
      layout: { mode: 'fill-last-column' },
    });
    expect(res.widths).toEqual({ a: 100, b: 100, c: 149 });
    expect(res.totalWidth).toBe(349);
  });

  it('fill-all-columns distributes remaining evenly with deterministic remainder (minus 1px on last)', () => {
    const res = computeFillWidths({
      columnIds: ['a', 'b', 'c'],
      baseWidths: { a: 100, b: 100, c: 100 },
      availableWidth: 305, // remaining = 5 => +2,+2,+1 then -1 on last
      layout: { mode: 'fill-all-columns' },
    });
    expect(res.widths).toEqual({ a: 102, b: 102, c: 100 });
    expect(res.totalWidth).toBe(304);
  });

  it('fill-specific-column fills target when present (minus 1px to avoid overflow)', () => {
    const res = computeFillWidths({
      columnIds: ['a', 'b', 'c'],
      baseWidths: { a: 100, b: 100, c: 100 },
      availableWidth: 340,
      layout: { mode: 'fill-specific-column', fillColumnId: 'b' },
    });
    expect(res.widths).toEqual({ a: 100, b: 139, c: 100 });
    expect(res.totalWidth).toBe(339);
    expect(res.filledColumnId).toBe('b');
  });

  it('fill-specific-column falls back to last column when target missing (minus 1px on filled)', () => {
    const res = computeFillWidths({
      columnIds: ['a', 'b', 'c'],
      baseWidths: { a: 100, b: 100, c: 100 },
      availableWidth: 340,
      layout: { mode: 'fill-specific-column', fillColumnId: 'missing' },
    });
    expect(res.widths).toEqual({ a: 100, b: 100, c: 139 });
    expect(res.totalWidth).toBe(339);
    expect(res.filledColumnId).toBe('c');
  });

  it('when availableWidth is narrower than base total, widths remain unchanged', () => {
    const res = computeFillWidths({
      columnIds: ['a', 'b'],
      baseWidths: { a: 200, b: 200 },
      availableWidth: 300,
      layout: { mode: 'fill-all-columns' },
    });
    expect(res.widths).toEqual({ a: 200, b: 200 });
    expect(res.totalWidth).toBe(400);
  });
});

