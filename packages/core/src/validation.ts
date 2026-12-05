import type { Validator, ValidationContext } from './contracts';

export function numberValidator(value: any, _context?: ValidationContext): boolean | string {
  if (value === null || value === undefined || value === '') return true;
  const num = typeof value === 'number' ? value : Number(value);
  if (isNaN(num)) return 'Value must be a valid number';
  return true;
}

export function requiredValidator(value: any, _context?: ValidationContext): boolean | string {
  if (value === null || value === undefined || value === '') return 'This field is required';
  return true;
}

/**
 * Built-in validator for `format.type: 'boolean'` columns. Auto-attached by the column
 * resolution pipeline; consumers can also register manually. Accepts `true`, `false`,
 * `null`, and `undefined` (intentional empty). Anything else is a validation failure.
 *
 * The boolean parser preserves unrecognized typed input as a string, so this validator catches commits like `'aref'`
 * on a boolean column whose editor has been overridden to text.
 */
export function booleanValueValidator(value: any, _context?: ValidationContext): boolean | string {
  if (value === null || value === undefined) return true;
  if (value === true || value === false) return true;
  return 'Value must be true or false';
}

export function minValueValidator(min: number): Validator {
  return (value: any) => {
    if (value === null || value === undefined || value === '') return true;
    const num = typeof value === 'number' ? value : Number(value);
    if (isNaN(num)) return 'Value must be a valid number';
    if (num < min) return `Value must be at least ${min}`;
    return true;
  };
}

export function maxValueValidator(max: number): Validator {
  return (value: any) => {
    if (value === null || value === undefined || value === '') return true;
    const num = typeof value === 'number' ? value : Number(value);
    if (isNaN(num)) return 'Value must be a valid number';
    if (num > max) return `Value must be at most ${max}`;
    return true;
  };
}

export function rangeValidator(min: number, max: number): Validator {
  return (value: any) => {
    if (value === null || value === undefined || value === '') return true;
    const num = typeof value === 'number' ? value : Number(value);
    if (isNaN(num)) return 'Value must be a valid number';
    if (num < min || num > max) return `Value must be between ${min} and ${max}`;
    return true;
  };
}

export function regexValidator(pattern: RegExp, message?: string): Validator {
  return (value: any) => {
    if (value === null || value === undefined || value === '') return true;
    if (!pattern.test(String(value))) return message || 'Value does not match the required pattern';
    return true;
  };
}

export function validateValue(
  value: any,
  validators: Validator[],
  context: ValidationContext
): { valid: boolean; error?: string } {
  for (const validator of validators) {
    const result = validator(value, context);
    if (result !== true) {
      return { valid: false, error: typeof result === 'string' ? result : 'Validation failed' };
    }
  }
  return { valid: true };
}
