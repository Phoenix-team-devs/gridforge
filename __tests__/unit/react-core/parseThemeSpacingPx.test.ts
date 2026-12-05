import { describe, it, expect } from 'vitest';
import { parseThemeSpacingPx } from '@gridforge/react-core';

describe('parseThemeSpacingPx', () => {
  it('parses px strings', () => {
    expect(parseThemeSpacingPx('32px')).toBe(32);
    expect(parseThemeSpacingPx(' 40px ')).toBe(40);
    expect(parseThemeSpacingPx('36.5px')).toBe(37);
  });

  it('returns undefined for empty or invalid', () => {
    expect(parseThemeSpacingPx(undefined)).toBeUndefined();
    expect(parseThemeSpacingPx('')).toBeUndefined();
    expect(parseThemeSpacingPx('nope')).toBeUndefined();
    expect(parseThemeSpacingPx('0px')).toBeUndefined();
  });

  // A non-px unit used to fall through to `parseFloat`, so '2.25rem' became 2px
  // while the CSS token drew 36px. Now it is not a pixel number at all and the caller's default
  // applies. Converting rem/em instead is an open question.
  it('returns undefined for units other than px, never their leading number', () => {
    expect(parseThemeSpacingPx('2.25rem')).toBeUndefined();
    expect(parseThemeSpacingPx('2em')).toBeUndefined();
    expect(parseThemeSpacingPx('50%')).toBeUndefined();
    expect(parseThemeSpacingPx('40pt')).toBeUndefined();
    expect(parseThemeSpacingPx('10px 2px')).toBeUndefined();
    expect(parseThemeSpacingPx('calc(30px + 6px)')).toBeUndefined();
  });

  it('keeps reading a bare number as px, as before', () => {
    expect(parseThemeSpacingPx('36')).toBe(36);
    expect(parseThemeSpacingPx(' 36.4 ')).toBe(36);
    expect(parseThemeSpacingPx('32PX')).toBe(32);
    // A leading-dot value is valid CSS and parsed as before (0.5 rounds to 1).
    expect(parseThemeSpacingPx('.5px')).toBe(1);
    expect(parseThemeSpacingPx('.5')).toBe(1);
  });

  // A leading `+` and an exponent are valid CSS numbers and were read
  // before; they still are.
  it('reads a leading plus sign and an exponent as before', () => {
    expect(parseThemeSpacingPx('+32px')).toBe(32);
    expect(parseThemeSpacingPx('+40')).toBe(40);
    expect(parseThemeSpacingPx('1e1px')).toBe(10);
    expect(parseThemeSpacingPx('1e2')).toBe(100);
    expect(parseThemeSpacingPx('3.2E1px')).toBe(32);
    expect(parseThemeSpacingPx('1E+1px')).toBe(10);
    expect(parseThemeSpacingPx('5E-1px')).toBe(1);
    expect(parseThemeSpacingPx('-32px')).toBeUndefined();
    // Whitespace between the number and `px` is read as on dev.
    expect(parseThemeSpacingPx('40 px')).toBe(40);
    // An exponent past the double range is Infinity, not a height.
    expect(parseThemeSpacingPx('1e400')).toBeUndefined();
  });
});
