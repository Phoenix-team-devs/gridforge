import { describe, it, expect } from 'vitest';
import {
  getNumericValue,
  safeNumber,
  formatNumberWithCommas,
  parseNumber,
} from '@gridforge/react-core';

describe('number utilities', () => {
  describe('getNumericValue', () => {
    it('should remove non-numeric characters', () => {
      expect(getNumericValue('abc123')).toBe('123');
      expect(getNumericValue('1,000')).toBe('1000');
      expect(getNumericValue('-123.45')).toBe('-123.45');
    });

    it('should preserve minus sign and decimal point', () => {
      expect(getNumericValue('-123.45')).toBe('-123.45');
      expect(getNumericValue('123.45')).toBe('123.45');
    });
  });

  describe('safeNumber', () => {
    it('should convert valid numbers', () => {
      expect(safeNumber('123')).toBe(123);
      expect(safeNumber(456)).toBe(456);
      expect(safeNumber('-123')).toBe(-123);
    });

    it('should return 0 for invalid values', () => {
      expect(safeNumber('abc')).toBe(0);
      expect(safeNumber(null)).toBe(0);
      expect(safeNumber(undefined)).toBe(0);
    });
  });

  describe('formatNumberWithCommas', () => {
    it('should format numbers with commas', () => {
      expect(formatNumberWithCommas('1000')).toBe('1,000');
      expect(formatNumberWithCommas('1000000')).toBe('1,000,000');
      expect(formatNumberWithCommas('280722.33')).toBe('280,722.33');
    });

    it('should handle negative numbers', () => {
      expect(formatNumberWithCommas('-1000')).toBe('-1,000');
    });

    it('should not format numbers with less than 3 digits', () => {
      expect(formatNumberWithCommas('99')).toBe('99');
      expect(formatNumberWithCommas('12')).toBe('12');
    });
  });

  describe('parseNumber', () => {
    it('should parse valid numbers', () => {
      expect(parseNumber('123')).toBe(123);
      expect(parseNumber('-123')).toBe(-123);
      expect(parseNumber('123.45')).toBe(123.45);
    });

    it('should return null for empty or invalid values', () => {
      expect(parseNumber('')).toBeNull();
      expect(parseNumber(null)).toBeNull();
      expect(parseNumber(undefined)).toBeNull();
      expect(parseNumber('abc')).toBeNull();
    });
  });
});
