import { describe, it, expect } from 'vitest';
import { capRowBoxWidth } from '../../components/PooledVirtualRowRenderer';

// The pooled row box keeps a high-water width (layout writes are costly),
// but placed at a late window origin it overhung the body and the overhang showed as
// an empty band after the last column (measured: body 948px, row 973px).
describe('capRowBoxWidth', () => {
  it('never reaches past the last column', () => {
    expect(capRowBoxWidth(973, 948, 300)).toBe(648);
  });
  it('keeps the high-water width while it fits', () => {
    expect(capRowBoxWidth(600, 948, 100)).toBe(600);
  });
  it('is never negative', () => {
    expect(capRowBoxWidth(600, 948, 1000)).toBe(0);
  });
});
