import { describe, it, expect } from 'vitest';
import { formatValue, resolveIntlHourFormatOptions, resolveCurrencyFractionDigits } from '@gridforge/core';

describe('formatValue', () => {
  describe('number', () => {
    it('returns empty string for null and undefined', () => {
      expect(formatValue(null, { type: 'number' })).toBe('');
      expect(formatValue(undefined, { type: 'number' })).toBe('');
    });

    it('formats zero', () => {
      expect(formatValue(0, { type: 'number' })).toBe('0');
    });

    it('formats positive and negative integers with precision 0', () => {
      expect(formatValue(1234, { type: 'number', precision: 0 })).toMatch(/1[,.]?234/);
      expect(formatValue(-500, { type: 'number', precision: 0 })).toMatch(/-500/);
    });

    it('formats with precision 2', () => {
      const out = formatValue(1234.5, { type: 'number', precision: 2, locale: 'en-US' });
      expect(out).toMatch(/1[,.]234[,.]50/);
    });

    it('uses locale for grouping', () => {
      const en = formatValue(1000000, { type: 'number', precision: 0, locale: 'en-US' });
      const de = formatValue(1000000, { type: 'number', precision: 0, locale: 'de-DE' });
      expect(en).toContain(',');
      expect(de).toContain('.');
    });

    it('uses defaultLocale when locale not set', () => {
      const out = formatValue(1000, { type: 'number', precision: 0, defaultLocale: 'en-US' });
      expect(out).toMatch(/1[,.]000/);
    });

    it('does not throw for invalid locale (falls back safely)', () => {
      expect(() => {
        formatValue(1234.5, { type: 'number', precision: 2, defaultLocale: 'de-' });
      }).not.toThrow();
    });
  });

  describe('currency', () => {
    it('returns empty string for null', () => {
      expect(formatValue(null, { type: 'currency', currency: 'USD' })).toBe('');
    });

    it('formats with currency and locale', () => {
      const out = formatValue(99.5, { type: 'currency', currency: 'USD', locale: 'en-US', precision: 2 });
      expect(out).toContain('$');
      expect(out).toMatch(/99[,.]50/);
    });

    it('formats EUR with de-DE', () => {
      const out = formatValue(1234.56, { type: 'currency', currency: 'EUR', locale: 'de-DE', precision: 2 });
      expect(out).toMatch(/1[.,]234[,.]56/);
    });

    it('defaults currency to USD when not provided', () => {
      const out = formatValue(42, { type: 'currency', locale: 'en-US', precision: 2 });
      expect(out).toContain('$');
      expect(out).toMatch(/42[.,]00/);
    });

    it('does not throw for invalid locale (falls back safely)', () => {
      expect(() => {
        formatValue(99.5, { type: 'currency', currency: 'USD', defaultLocale: 'd', precision: 2 });
      }).not.toThrow();
    });

    // The display path was fixed first; the Excel export and two presets
    // still hardcoded 2. Excel's number format is a pattern string with no "let Intl decide"
    // option, so those paths resolve the convention explicitly through this helper. These
    // tests exist to keep the resolver and the display path from drifting apart again.
    describe('resolveCurrencyFractionDigits', () => {
      it.each([
        ['JPY', 0],
        ['KRW', 0],
        ['USD', 2],
        ['EUR', 2],
        ['BHD', 3],
        ['KWD', 3],
      ])('%s conventionally uses %i fraction digits', (currency, expected) => {
        expect(resolveCurrencyFractionDigits(currency, 'en-US')).toBe(expected);
      });

      // The anti-drift assertion: whatever the resolver reports must be the digit count the
      // grid actually renders with `precision` unset. If either side changes alone, this fails.
      it.each(['JPY', 'KRW', 'USD', 'EUR', 'BHD', 'KWD'])(
        '%s agrees with what formatValue renders',
        (currency) => {
          const rendered = formatValue(1234, { type: 'currency', currency, locale: 'en-US' });
          const fraction = rendered.split('.')[1] ?? '';
          expect(fraction.replace(/\D/g, '').length).toBe(
            resolveCurrencyFractionDigits(currency, 'en-US')
          );
        }
      );

      it('falls back to 2 for an unknown currency code rather than throwing', () => {
        expect(resolveCurrencyFractionDigits('NOTACURRENCY', 'en-US')).toBe(2);
      });
    });

    // An unset `precision` used to pin both fraction-digit bounds to a
    // hardcoded 2, overriding Intl's per-currency convention (JPY rendered ¥1,234.00).
    describe('unset precision follows the currency convention', () => {
      // Exact strings rather than a digit count: a regex for "trailing digits after a
      // separator" cannot tell a decimal point from en-US grouping commas, and would pass
      // vacuously for the 0-decimal currencies that are the whole point of this fix.
      // The separator in the BHD/KWD rows below is U+00A0 (no-break space) — what ICU emits
      // between an alphabetic currency code and the amount, NOT a plain space. Named by code
      // point here rather than pasted literally, so an editor cannot silently "correct" this
      // comment; the literal character still lives in the expectation strings, where it must.
      it.each([
        ['JPY', '¥1,234'],
        ['KRW', '₩1,234'],
        ['USD', '$1,234.00'],
        ['EUR', '€1,234.00'],
        ['BHD', 'BHD 1,234.000'],
        ['KWD', 'KWD 1,234.000'],
      ])('%s renders as %s', (currency, expected) => {
        expect(formatValue(1234, { type: 'currency', currency, locale: 'en-US' })).toBe(expected);
      });

      it('still lets an explicit precision override the convention', () => {
        // JPY is a 0-decimal currency; asking for 2 must win.
        expect(
          formatValue(1234, { type: 'currency', currency: 'JPY', locale: 'en-US', precision: 2 }),
        ).toBe('¥1,234.00');
        // ...and asking for 0 on a 2-decimal currency must win too.
        expect(
          formatValue(1234, { type: 'currency', currency: 'USD', locale: 'en-US', precision: 0 }),
        ).toBe('$1,234');
      });
    });
  });

  describe('date', () => {
    it('returns empty string for null and invalid', () => {
      expect(formatValue(null, { type: 'date' })).toBe('');
      expect(formatValue(undefined, { type: 'date' })).toBe('');
      expect(formatValue('invalid', { type: 'date' })).toBe('');
    });

    it('formats Date instance with 4-digit year', () => {
      const d = new Date('2024-03-15');
      const out = formatValue(d, { type: 'date', locale: 'en-US', dateStyle: 'short' });
      expect(out).toMatch(/2024/);
      expect(out.length).toBeGreaterThan(0);
    });

    it('formats timestamp number', () => {
      const ts = new Date('2024-01-10').getTime();
      const out = formatValue(ts, { type: 'date', locale: 'en-US', dateStyle: 'short' });
      expect(out.length).toBeGreaterThan(0);
    });

    it('formats ISO string', () => {
      const out = formatValue('2024-06-20', { type: 'date', locale: 'en-US', dateStyle: 'medium' });
      expect(out.length).toBeGreaterThan(0);
    });

    it('does not throw for invalid locale (falls back safely)', () => {
      const d = new Date('2024-03-15');
      expect(() => {
        formatValue(d, { type: 'date', defaultLocale: 'de-', dateStyle: 'short' });
      }).not.toThrow();
    });
  });

  describe('datetime', () => {
    it('returns empty for null', () => {
      expect(formatValue(null, { type: 'datetime' })).toBe('');
    });

    it('formats Date with dateStyle and timeStyle', () => {
      const d = new Date('2024-02-01T14:30:00');
      const out = formatValue(d, { type: 'datetime', locale: 'en-US', dateStyle: 'short', timeStyle: 'short' });
      expect(out.length).toBeGreaterThan(0);
    });

    it('respects hour12 option', () => {
      const d = new Date('2024-02-01T14:30:00');
      const out12 = formatValue(d, { type: 'datetime', locale: 'en-US', hour12: true });
      const out24 = formatValue(d, { type: 'datetime', locale: 'en-US', hour12: false });
      expect(out12).toMatch(/PM|AM/);
      expect(out24).not.toMatch(/PM|AM/);
    });

    it('locale-driven de-DE datetime has no AM/PM when hour options omitted', () => {
      const d = new Date('2024-02-01T14:30:00');
      const out = formatValue(d, { type: 'datetime', locale: 'de-DE', dateStyle: 'short', timeStyle: 'short' });
      expect(out).toMatch(/14/);
      expect(out).not.toMatch(/\b(AM|PM)\b/i);
    });

    it('does not throw for invalid locale (falls back safely)', () => {
      const d = new Date('2024-02-01T14:30:00');
      expect(() => {
        formatValue(d, { type: 'datetime', defaultLocale: 'x-', dateStyle: 'short', timeStyle: 'short' });
      }).not.toThrow();
    });
  });

  describe('time', () => {
    it('returns empty for null', () => {
      expect(formatValue(null, { type: 'time' })).toBe('');
    });

    it('formats time from Date', () => {
      const d = new Date('2024-02-01T14:30:00');
      const out = formatValue(d, { type: 'time', locale: 'en-US', timeStyle: 'short', hour12: true });
      expect(out).toMatch(/\d{1,2}:\d{2}\s*(AM|PM)/);
    });

    it('formats time in 24h when hour12 is false', () => {
      const d = new Date('2024-02-01T14:30:00');
      const out = formatValue(d, { type: 'time', locale: 'en-US', timeStyle: 'short', hour12: false });
      expect(out).toMatch(/14:30/);
    });

    it('locale-driven de-DE uses 24h without AM/PM when hour options omitted', () => {
      const d = new Date('2024-02-01T14:30:00');
      const out = formatValue(d, { type: 'time', locale: 'de-DE', timeStyle: 'short' });
      expect(out).toMatch(/14/);
      expect(out).not.toMatch(/\b(AM|PM)\b/i);
    });

    it('locale-driven en-US may use 12h when hour options omitted', () => {
      const d = new Date('2024-02-01T14:30:00');
      const out = formatValue(d, { type: 'time', locale: 'en-US', timeStyle: 'short' });
      expect(out).toMatch(/PM|AM/);
    });

    it('hourCycle h23 on en-US forces 24h even if hour12 true', () => {
      const d = new Date('2024-02-01T14:30:00');
      const out = formatValue(d, {
        type: 'time',
        locale: 'en-US',
        timeStyle: 'short',
        hour12: true,
        hourCycle: 'h23',
      });
      expect(out).toMatch(/14/);
      expect(out).not.toMatch(/\b(AM|PM)\b/i);
    });

    it('hourCycle h12 on de-DE can force 12-hour style', () => {
      const d = new Date('2024-02-01T14:30:00');
      const out = formatValue(d, { type: 'time', locale: 'de-DE', timeStyle: 'short', hourCycle: 'h12' });
      expect(out).toMatch(/\b(AM|PM)\b/i);
    });

    it('hourCycle h24 uses 24-hour cycle', () => {
      const d = new Date('2024-02-01T14:30:00');
      const out = formatValue(d, { type: 'time', locale: 'en-US', timeStyle: 'short', hourCycle: 'h24' });
      expect(out).toMatch(/14/);
      expect(out).not.toMatch(/\b(AM|PM)\b/i);
    });

    it('does not throw for invalid locale (falls back safely)', () => {
      const d = new Date('2024-02-01T14:30:00');
      expect(() => {
        formatValue(d, { type: 'time', defaultLocale: 'd', timeStyle: 'short', hour12: true });
      }).not.toThrow();
    });
  });

  describe('resolveIntlHourFormatOptions', () => {
    it('hourCycle wins when both hour12 and hourCycle are set', () => {
      expect(resolveIntlHourFormatOptions({ hour12: true, hourCycle: 'h23' })).toEqual({ hourCycle: 'h23' });
    });

    it('maps hour12 to h12/h23 when hourCycle omitted', () => {
      expect(resolveIntlHourFormatOptions({ hour12: true })).toEqual({ hourCycle: 'h12' });
      expect(resolveIntlHourFormatOptions({ hour12: false })).toEqual({ hourCycle: 'h23' });
    });

    it('returns empty object when neither is set', () => {
      expect(resolveIntlHourFormatOptions({})).toEqual({});
    });
  });

  describe('percent', () => {
    it('returns empty string for null and undefined', () => {
      expect(formatValue(null, { type: 'percent' })).toBe('');
      expect(formatValue(undefined, { type: 'percent' })).toBe('');
    });

    it('formats stored value 0.5 as 50% (Intl percent multiplies by 100)', () => {
      const out = formatValue(0.5, { type: 'percent', locale: 'en-US' });
      expect(out).toMatch(/50/);
      expect(out).toContain('%');
    });

    it('formats 1 as 100%', () => {
      const out = formatValue(1, { type: 'percent', locale: 'en-US' });
      expect(out).toMatch(/100/);
      expect(out).toContain('%');
    });

    it('respects precision', () => {
      const out = formatValue(0.1234, { type: 'percent', precision: 2, locale: 'en-US' });
      expect(out).toContain('%');
      expect(out).toMatch(/12[,.]34/);
    });
  });

  describe('boolean', () => {
    it('returns empty string for null and undefined', () => {
      expect(formatValue(null, { type: 'boolean' })).toBe('');
      expect(formatValue(undefined, { type: 'boolean' })).toBe('');
    });

    it('formats true as "True" and false as "False"', () => {
      expect(formatValue(true, { type: 'boolean' })).toBe('True');
      expect(formatValue(false, { type: 'boolean' })).toBe('False');
    });

    it('recognizes 1/0 and yes/no string forms', () => {
      expect(formatValue(1, { type: 'boolean' })).toBe('True');
      expect(formatValue(0, { type: 'boolean' })).toBe('False');
      expect(formatValue('yes', { type: 'boolean' })).toBe('True');
      expect(formatValue('no', { type: 'boolean' })).toBe('False');
    });

    it('does not coerce unknown values to True/False', () => {
      expect(formatValue('maybe', { type: 'boolean' })).toBe('maybe');
      expect(formatValue(2, { type: 'boolean' })).toBe('2');
      expect(formatValue('on', { type: 'boolean' })).toBe('on');
    });

    it('formats empty string as empty', () => {
      expect(formatValue('', { type: 'boolean' })).toBe('');
    });
  });

  describe('default fallback', () => {
    it('returns string for non-null value when type is unsupported', () => {
      expect(formatValue(42, { type: 'unknown' as any })).toBe('42');
    });
    it('returns empty string for null in default', () => {
      expect(formatValue(null, { type: 'unknown' as any })).toBe('');
    });
  });
});
