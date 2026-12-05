import { describe, it, expect } from 'vitest';
import {
  numberValidator,
  requiredValidator,
  booleanValueValidator,
  minValueValidator,
  maxValueValidator,
  rangeValidator,
  validateValue,
} from '@gridforge/core';

describe('validation utilities', () => {
  const ctx = {
    rowIndex: 0,
    columnId: 'col',
    row: {},
    column: { id: 'col' },
  };
  describe('numberValidator', () => {
    it('should validate numbers', () => {
      expect(numberValidator(123, ctx)).toBe(true);
      expect(numberValidator('123', ctx)).toBe(true);
      expect(numberValidator(null, ctx)).toBe(true);
      expect(numberValidator('', ctx)).toBe(true);
    });

    it('should reject non-numbers', () => {
      expect(numberValidator('abc', ctx)).toBe('Value must be a valid number');
    });
  });

  describe('requiredValidator', () => {
    it('should validate non-empty values', () => {
      expect(requiredValidator(123, ctx)).toBe(true);
      expect(requiredValidator('text', ctx)).toBe(true);
      expect(requiredValidator(0, ctx)).toBe(true);
    });

    it('should reject empty values', () => {
      expect(requiredValidator(null, ctx)).toBe('This field is required');
      expect(requiredValidator(undefined, ctx)).toBe('This field is required');
      expect(requiredValidator('', ctx)).toBe('This field is required');
    });
  });

  describe('booleanValueValidator', () => {
    it('accepts true and false', () => {
      expect(booleanValueValidator(true, ctx)).toBe(true);
      expect(booleanValueValidator(false, ctx)).toBe(true);
    });

    it('accepts null and undefined (intentional empty)', () => {
      expect(booleanValueValidator(null, ctx)).toBe(true);
      expect(booleanValueValidator(undefined, ctx)).toBe(true);
    });

    it('rejects non-boolean values', () => {
      expect(booleanValueValidator('aref', ctx)).toBe('Value must be true or false');
      expect(booleanValueValidator('invalid', ctx)).toBe('Value must be true or false');
      expect(booleanValueValidator(1, ctx)).toBe('Value must be true or false');
      expect(booleanValueValidator(0, ctx)).toBe('Value must be true or false');
      expect(booleanValueValidator({}, ctx)).toBe('Value must be true or false');
    });
  });

  describe('minValueValidator', () => {
    it('should validate values above minimum', () => {
      const validator = minValueValidator(10);
      expect(validator(15)).toBe(true);
      expect(validator(10)).toBe(true);
    });

    it('should reject values below minimum', () => {
      const validator = minValueValidator(10);
      expect(validator(5)).toBe('Value must be at least 10');
    });
  });

  describe('maxValueValidator', () => {
    it('should validate values below maximum', () => {
      const validator = maxValueValidator(100);
      expect(validator(50)).toBe(true);
      expect(validator(100)).toBe(true);
    });

    it('should reject values above maximum', () => {
      const validator = maxValueValidator(100);
      expect(validator(150)).toBe('Value must be at most 100');
    });
  });

  describe('rangeValidator', () => {
    it('should validate values within range', () => {
      const validator = rangeValidator(10, 100);
      expect(validator(50)).toBe(true);
      expect(validator(10)).toBe(true);
      expect(validator(100)).toBe(true);
    });

    it('should reject values outside range', () => {
      const validator = rangeValidator(10, 100);
      expect(validator(5)).toBe('Value must be between 10 and 100');
      expect(validator(150)).toBe('Value must be between 10 and 100');
    });
  });

  describe('validateValue', () => {
    it('should return valid for passing validators', () => {
      const result = validateValue(50, [numberValidator, minValueValidator(10)], ctx);
      expect(result.valid).toBe(true);
    });

    it('should return invalid with error message', () => {
      const result = validateValue(5, [numberValidator, minValueValidator(10)], ctx);
      expect(result.valid).toBe(false);
      expect(result.error).toBe('Value must be at least 10');
    });
  });
});
