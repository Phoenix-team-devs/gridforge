import { describe, it, expect } from 'vitest';
import { isChecked, isUnchecked } from '@gridforge/core';

const BOOLEAN_CONFIG = {
  type: 'checkbox' as const,
  checkedValue: true,
  uncheckedValue: false,
  caseSensitive: true,
};

const STRING_CONFIG = {
  type: 'checkbox' as const,
  checkedValue: 'Y',
  uncheckedValue: 'N',
  caseSensitive: true,
};

const STRING_CASE_INSENSITIVE_CONFIG = {
  ...STRING_CONFIG,
  caseSensitive: false,
};

/**
 * Coverage for the checkbox matcher.
 * Strict equality by default. caseSensitive: false only affects string-string comparison;
 * non-string values stay strict-equality regardless.
 */
describe('isChecked / isUnchecked', () => {
  describe('boolean values (strict equality)', () => {
    it('isChecked matches exact true', () => {
      expect(isChecked(true, BOOLEAN_CONFIG)).toBe(true);
      expect(isChecked(false, BOOLEAN_CONFIG)).toBe(false);
    });

    it('isChecked does NOT match coerced truthy values (1, "true", "yes")', () => {
      expect(isChecked(1, BOOLEAN_CONFIG)).toBe(false);
      expect(isChecked('true', BOOLEAN_CONFIG)).toBe(false);
      expect(isChecked('yes', BOOLEAN_CONFIG)).toBe(false);
    });

    it('isUnchecked matches exact false', () => {
      expect(isUnchecked(false, BOOLEAN_CONFIG)).toBe(true);
      expect(isUnchecked(true, BOOLEAN_CONFIG)).toBe(false);
    });
  });

  describe('string values (case-sensitive default)', () => {
    it('matches exact case', () => {
      expect(isChecked('Y', STRING_CONFIG)).toBe(true);
      expect(isUnchecked('N', STRING_CONFIG)).toBe(true);
    });

    it('does NOT match different case when caseSensitive: true', () => {
      expect(isChecked('y', STRING_CONFIG)).toBe(false);
      expect(isChecked('YES', STRING_CONFIG)).toBe(false);
      expect(isUnchecked('n', STRING_CONFIG)).toBe(false);
    });
  });

  describe('string values (case-insensitive)', () => {
    it('matches different case when caseSensitive: false', () => {
      expect(isChecked('y', STRING_CASE_INSENSITIVE_CONFIG)).toBe(true);
      expect(isChecked('Y', STRING_CASE_INSENSITIVE_CONFIG)).toBe(true);
      expect(isUnchecked('n', STRING_CASE_INSENSITIVE_CONFIG)).toBe(true);
      expect(isUnchecked('N', STRING_CASE_INSENSITIVE_CONFIG)).toBe(true);
    });

    it('still does NOT match unrelated values', () => {
      expect(isChecked('maybe', STRING_CASE_INSENSITIVE_CONFIG)).toBe(false);
      expect(isUnchecked('maybe', STRING_CASE_INSENSITIVE_CONFIG)).toBe(false);
    });
  });

  describe('caseSensitive ignored for non-string comparisons', () => {
    it('cellValue: 1 with checkedValue: true + caseSensitive: false → false (strict equality)', () => {
      const config = {
        type: 'checkbox' as const,
        checkedValue: true,
        uncheckedValue: false,
        caseSensitive: false,
      };
      expect(isChecked(1, config)).toBe(false);
    });

    it('cellValue: "1" (string) with checkedValue: 1 (number) → false even with caseSensitive: false', () => {
      const config = {
        type: 'checkbox' as const,
        checkedValue: 1,
        uncheckedValue: 0,
        caseSensitive: false,
      };
      expect(isChecked('1', config)).toBe(false);
    });
  });

  describe('tristate fallback support', () => {
    it('value matching neither checkedValue nor uncheckedValue: both isChecked and isUnchecked return false', () => {
      expect(isChecked('maybe', STRING_CONFIG)).toBe(false);
      expect(isUnchecked('maybe', STRING_CONFIG)).toBe(false);
      expect(isChecked(null, BOOLEAN_CONFIG)).toBe(false);
      expect(isUnchecked(null, BOOLEAN_CONFIG)).toBe(false);
    });
  });
});
