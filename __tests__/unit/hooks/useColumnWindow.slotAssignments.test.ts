import { describe, it, expect } from 'vitest';
import { computeColumnSlotAssignments } from '@gridforge/react-core';

/**
 * Regression tests: the column pool recycles slots MODULO a stable
 * capacity, mirroring `useVirtualRowPool`: a shift of k columns must reassign exactly
 * k slots. Sequential assignment reassigned every slot on every shift, which made a
 * one-column scroll re-render the whole pool (324/324 cells, ~74ms per shift).
 *
 * jsdom cannot see the visual failure modes (2,787 tests stayed green through three
 * visibly-broken attempts), but the assignment logic is pure — these tests pin it.
 */
describe('computeColumnSlotAssignments — modulo recycling', () => {
  // Narrowed pool: capacity 20 natural slots + 1 reserved island slot.
  const CAP = 20;
  const SLOTS = CAP + 1;

  const diff = (a: number[], b: number[]) =>
    a.reduce((n, v, i) => n + (v !== b[i] ? 1 : 0), 0);

  it('a k-column shift reassigns exactly k slots', () => {
    const w0 = computeColumnSlotAssignments(100, 100 + CAP, null, SLOTS);
    for (const k of [1, 2, 5]) {
      const wk = computeColumnSlotAssignments(100 + k, 100 + k + CAP, null, SLOTS);
      expect(diff(w0, wk)).toBe(k);
    }
  });

  it('every window column is assigned, each to its colIdx % capacity slot', () => {
    const start = 137;
    const a = computeColumnSlotAssignments(start, start + CAP, null, SLOTS);
    for (let c = start; c < start + CAP; c++) {
      expect(a[c % CAP]).toBe(c);
    }
    expect(a[CAP]).toBe(-1); // island slot empty when no pin
  });

  it('window smaller than capacity leaves the unused slots at -1, no collisions', () => {
    const a = computeColumnSlotAssignments(7, 12, null, SLOTS); // 5 columns in a 20-pool
    const assigned = a.filter((v) => v !== -1);
    expect(assigned.sort((x, y) => x - y)).toEqual([7, 8, 9, 10, 11]);
    expect(new Set(assigned).size).toBe(assigned.length);
  });

  it('the island always occupies the reserved last slot and never moves', () => {
    const withPin = computeColumnSlotAssignments(100, 100 + CAP, 3, SLOTS);
    expect(withPin[CAP]).toBe(3);
    // natural slots unaffected by the island
    const noPin = computeColumnSlotAssignments(100, 100 + CAP, null, SLOTS);
    expect(withPin.slice(0, CAP)).toEqual(noPin.slice(0, CAP));
    // shifting the window keeps the island slot fixed
    const shifted = computeColumnSlotAssignments(105, 105 + CAP, 3, SLOTS);
    expect(shifted[CAP]).toBe(3);
  });

  it('full-span pool (slotCount === window size) is the identity mapping', () => {
    const N = 12;
    const a = computeColumnSlotAssignments(0, N, null, N);
    expect(a).toEqual(Array.from({ length: N }, (_, i) => i));
  });

  it('zero slots is safe', () => {
    expect(computeColumnSlotAssignments(0, 0, null, 0)).toEqual([]);
  });
});
