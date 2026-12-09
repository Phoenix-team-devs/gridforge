import { describe, it, expect } from 'vitest';
import { parseValue } from '@gridforge/core';

describe('parseValue', () => {
  describe('number', () => {
    it('parses valid number string', () => {
      expect(parseValue('123', 'number')).toBe(123);
      expect(parseValue('  -45.67  ', 'number')).toBe(-45.67);
    });

    it('returns null for empty or whitespace-only input', () => {
      expect(parseValue('', 'number')).toBeNull();
      expect(parseValue('   ', 'number')).toBeNull();
    });

    it('returns undefined (keep the value) for non-empty unparsable text', () => {
      for (const input of ['a', 'abc', '-', '$']) {
        expect(parseValue(input, 'number')).toBeUndefined();
        expect(parseValue(input, 'currency')).toBeUndefined();
        expect(parseValue(input, 'percent')).toBeUndefined();
      }
    });
  });

  describe('currency', () => {
    it('parses valid number string', () => {
      expect(parseValue('99.99', 'currency')).toBe(99.99);
      expect(parseValue('-1000', 'currency')).toBe(-1000);
    });

    it('returns null for empty or whitespace-only input', () => {
      expect(parseValue('', 'currency')).toBeNull();
      expect(parseValue('  ', 'currency')).toBeNull();
    });
  });

  describe('date', () => {
    it('returns null for empty string', () => {
      expect(parseValue('', 'date')).toBeNull();
    });

    it('parses ISO date string', () => {
      const result = parseValue('2024-03-15', 'date');
      expect(result).toBeInstanceOf(Date);
      expect((result as Date).getFullYear()).toBe(2024);
      expect((result as Date).getMonth()).toBe(2);
    });

    it('returns null for invalid string', () => {
      expect(parseValue('not-a-date', 'date')).toBeNull();
    });
  });

  describe('datetime', () => {
    it('returns null for empty string', () => {
      expect(parseValue('', 'datetime')).toBeNull();
    });

    it('parses ISO datetime string', () => {
      const result = parseValue('2024-01-10T14:30:00', 'datetime');
      expect(result).toBeInstanceOf(Date);
    });
  });

  describe('time', () => {
    it('returns null for empty string', () => {
      expect(parseValue('', 'time')).toBeNull();
    });

    it('parses time string to Date', () => {
      const result = parseValue('2024-01-01T14:30:00', 'time');
      expect(result).toBeInstanceOf(Date);
      expect((result as Date).getHours()).toBe(14);
      expect((result as Date).getMinutes()).toBe(30);
    });

    // Regression: `new Date('8:25 PM')` is Invalid Date, so a bare time-of-day
    // used to parse to `null` and CLEAR the cell. Reached by copying a
    // formatted time cell and pasting it back — the exact clipboard payload a
    // `timeStyle: 'short'` column emits.
    describe('bare time-of-day (clipboard round-trip)', () => {
      const hm = (v: unknown) => [(v as Date).getHours(), (v as Date).getMinutes()];

      it('parses 12-hour times with a meridiem', () => {
        expect(hm(parseValue('8:25 PM', 'time'))).toEqual([20, 25]);
        expect(hm(parseValue('5:55 AM', 'time'))).toEqual([5, 55]);
        expect(hm(parseValue('12:00 AM', 'time'))).toEqual([0, 0]);
        expect(hm(parseValue('12:30 PM', 'time'))).toEqual([12, 30]);
        expect(hm(parseValue('9:15 pm', 'time'))).toEqual([21, 15]);
      });

      it('accepts a narrow no-break space before the meridiem (newer ICU)', () => {
        // `Intl.DateTimeFormat` emits U+202F rather than a plain space in
        // recent ICU versions; that character reaches the parser verbatim
        // through the clipboard.
        expect(hm(parseValue('8:25\u202fPM', 'time'))).toEqual([20, 25]);
        expect(hm(parseValue('8:25\u00a0PM', 'time'))).toEqual([20, 25]);
      });

      it('parses 24-hour times and optional seconds', () => {
        expect(hm(parseValue('20:25', 'time'))).toEqual([20, 25]);
        expect(hm(parseValue('07:05', 'time'))).toEqual([7, 5]);
        const withSeconds = parseValue('8:25:30 PM', 'time') as Date;
        expect([withSeconds.getHours(), withSeconds.getMinutes(), withSeconds.getSeconds()]).toEqual([
          20, 25, 30,
        ]);
      });

      it('keeps the existing value date part so the round-trip is value-stable', () => {
        const current = new Date('2024-01-01T20:25:00').getTime();
        const result = parseValue('8:25 PM', 'time', { currentValue: current }) as Date;
        expect(result.getTime()).toBe(current);
        expect(result.getFullYear()).toBe(2024);
      });

      it('falls back to the epoch day when the cell has no current value', () => {
        const result = parseValue('8:25 PM', 'time') as Date;
        expect(result.getFullYear()).toBe(1970);
        expect(hm(result)).toEqual([20, 25]);
      });

      it('rejects nonsense instead of inventing a time', () => {
        expect(parseValue('25:00', 'time')).toBeNull();
        expect(parseValue('13:00 PM', 'time')).toBeNull();
        expect(parseValue('8:99 PM', 'time')).toBeNull();
        expect(parseValue('not a time', 'time')).toBeNull();
      });
    });
  });

  describe('percent', () => {
    it('returns null for empty string', () => {
      expect(parseValue('', 'percent')).toBeNull();
      expect(parseValue('   ', 'percent')).toBeNull();
    });

    it('parses percentage number and divides by 100 (stored as decimal)', () => {
      expect(parseValue('50', 'percent')).toBe(0.5);
      expect(parseValue('100', 'percent')).toBe(1);
      expect(parseValue(' 25.5 ', 'percent')).toBe(0.255);
    });

    it('strips % and parses number', () => {
      expect(parseValue('50%', 'percent')).toBe(0.5);
    });
  });

  describe('boolean', () => {
    it('returns null for empty string', () => {
      expect(parseValue('', 'boolean')).toBeNull();
      expect(parseValue('   ', 'boolean')).toBeNull();
    });

    it('parses true/false/yes/no/1/0 (case insensitive)', () => {
      expect(parseValue('true', 'boolean')).toBe(true);
      expect(parseValue('TRUE', 'boolean')).toBe(true);
      expect(parseValue('yes', 'boolean')).toBe(true);
      expect(parseValue('1', 'boolean')).toBe(true);
      expect(parseValue('false', 'boolean')).toBe(false);
      expect(parseValue('False', 'boolean')).toBe(false);
      expect(parseValue('no', 'boolean')).toBe(false);
      expect(parseValue('0', 'boolean')).toBe(false);
    });

    it('preserves the trimmed typed string for invalid input', () => {
      // Invalid input is no longer silently coerced to null; preserved as-is so the
      // built-in `booleanValueValidator` can surface the validation error. Empty input
      // still returns null (intentional empty), distinguishing it from invalid.
      expect(parseValue('invalid', 'boolean')).toBe('invalid');
      expect(parseValue('  invalid  ', 'boolean')).toBe('invalid');
      expect(parseValue('2', 'boolean')).toBe('2');
      // Empty input still returns null.
      expect(parseValue('', 'boolean')).toBeNull();
      expect(parseValue('   ', 'boolean')).toBeNull();
    });
  });
});
