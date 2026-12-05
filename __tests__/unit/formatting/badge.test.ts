import { describe, expect, it } from 'vitest';
import { resolveBadgeFromValue } from '../../../packages/react/src/formatting/badge';

describe('resolveBadgeFromValue', () => {
  it('returns mapped label/variant with normalizeCase default true', () => {
    const resolved = resolveBadgeFromValue('PENDING', {
      badges: {
        pending: { label: 'Pending', variant: 'warning' },
      },
    });
    expect(resolved).toEqual({ label: 'Pending', variant: 'warning' });
  });

  it('supports string mapping with neutral default variant', () => {
    const resolved = resolveBadgeFromValue('active', {
      badges: {
        active: 'Active',
      },
    });
    expect(resolved).toEqual({ label: 'Active', variant: 'neutral' });
  });

  it('falls back to neutral raw text for unmapped values', () => {
    const resolved = resolveBadgeFromValue('custom-x', {
      badges: {
        pending: { label: 'Pending', variant: 'warning' },
      },
    });
    expect(resolved).toEqual({ label: 'custom-x', variant: 'neutral' });
  });

  it('returns null for null/undefined/empty values', () => {
    expect(resolveBadgeFromValue(null)).toBeNull();
    expect(resolveBadgeFromValue(undefined)).toBeNull();
    expect(resolveBadgeFromValue('  ')).toBeNull();
  });

  it('maps boolean primitives using stringified keys (true/false)', () => {
    const resolved = resolveBadgeFromValue(true, {
      badges: {
        true: { label: 'On', variant: 'success' },
        false: { label: 'Off', variant: 'neutral' },
      },
    });
    expect(resolved).toEqual({ label: 'On', variant: 'success' });
  });
});
