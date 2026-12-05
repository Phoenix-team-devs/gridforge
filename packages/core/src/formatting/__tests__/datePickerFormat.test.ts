/**
 * Unit tests for the pure-core date-picker format-resolver + wire-string
 * converters. Covers `resolveDisplayDateFormat`.
 *
 * `resolveDisplayDateFormat` synthesizes a `react-datepicker` `dateFormat`
 * token string from the same `Intl.DateTimeFormat` options the cell
 * formatter uses — guaranteeing the filter input and the cell display agree
 * visually. `dateToWireString` / `wireStringToDate` round-trip between a
 * picker's `Date` value and the wire-shape string each axis kind commits.
 */
import { describe, it, expect } from 'vitest';
import {
  resolveDisplayDateFormat,
  resolvePickerLocaleKey,
  dateToWireString,
  wireStringToDate,
} from '../datePickerFormat';

/* ------------------------------------------------------------------ */
/* resolveDisplayDateFormat — date axis, per-locale                    */
/* ------------------------------------------------------------------ */

// Helper: strip react-datepicker literal-quoting (the implementation wraps
// literal characters in single-quotes per the date-fns grammar — see
// `escapeLiteral` in `datePickerFormat.ts`). This lets us assert the
// semantic token shape without depending on the exact quoting characters,
// which is the contract documented for format synthesis.
function stripLiteralQuotes(s: string): string {
  return s.replace(/'/g, '');
}

describe('resolveDisplayDateFormat — date axis, per-locale display format', () => {
  it("date / en-US / short → M, d, yyyy tokens with '/' separators", () => {
    // The resolver now always emits a
    // 4-digit year token (`yyyy`) regardless of what `Intl.formatToParts`
    // claims for the anchor date — `Intl.DateTimeFormat(...).format(date)`
    // in real browsers emits the 4-digit year for `dateStyle: 'short'`,
    // while node/jsdom's `formatToParts` may emit a 2-digit-year part.
    // The picker now matches the live `format()` output by construction.
    const out = resolveDisplayDateFormat({
      formatType: 'date',
      defaultLocale: 'en-US',
      dateStyle: 'short',
    });
    const stripped = stripLiteralQuotes(out.displayFormat);
    expect(stripped).toMatch(/^M{1,2}\/d{1,2}\/yyyy$/);
  });

  it("date / en-GB / short → d, M, yyyy tokens with '/' separators", () => {
    const out = resolveDisplayDateFormat({
      formatType: 'date',
      defaultLocale: 'en-GB',
      dateStyle: 'short',
    });
    const stripped = stripLiteralQuotes(out.displayFormat);
    expect(stripped).toMatch(/^d{1,2}\/M{1,2}\/yyyy$/);
  });

  it("date / de-DE / short → d, M, yyyy tokens with '.' separators", () => {
    const out = resolveDisplayDateFormat({
      formatType: 'date',
      defaultLocale: 'de-DE',
      dateStyle: 'short',
    });
    const stripped = stripLiteralQuotes(out.displayFormat);
    expect(stripped).toMatch(/^d{1,2}\.M{1,2}\.yyyy$/);
  });

  it("date / ja-JP / short → yyyy, M, d tokens with '/' separators", () => {
    const out = resolveDisplayDateFormat({
      formatType: 'date',
      defaultLocale: 'ja-JP',
      dateStyle: 'short',
    });
    const stripped = stripLiteralQuotes(out.displayFormat);
    expect(stripped).toMatch(/^yyyy\/M{1,2}\/d{1,2}$/);
  });
});

describe('resolveDisplayDateFormat — datetime + time format synthesis', () => {
  it("datetime / en-US / short + short / hour12 → date tokens + h:mm aa", () => {
    const out = resolveDisplayDateFormat({
      formatType: 'datetime',
      defaultLocale: 'en-US',
      dateStyle: 'short',
      timeStyle: 'short',
      hour12: true,
    });
    const stripped = stripLiteralQuotes(out.displayFormat);
    // Date tokens (M/d/yy or M/d/yyyy) followed by time tokens with 12-hour
    // (h or hh) and dayPeriod (aa). Locale literals are stripped for the
    // assertion.
    expect(stripped).toMatch(/^M{1,2}\/d{1,2}\/yyyy[, ]+h{1,2}:mm.*aa$/);
  });

  it("datetime / en-GB / short + short / hour23 → date tokens + HH:mm", () => {
    const out = resolveDisplayDateFormat({
      formatType: 'datetime',
      defaultLocale: 'en-GB',
      dateStyle: 'short',
      timeStyle: 'short',
      hour12: false,
    });
    const stripped = stripLiteralQuotes(out.displayFormat);
    expect(stripped).toMatch(/^d{1,2}\/M{1,2}\/yyyy[, ]+H{1,2}:mm$/);
  });

  it("time / en-US / hour12 → 'h:mm aa' (after literal-quote stripping)", () => {
    const out = resolveDisplayDateFormat({
      formatType: 'time',
      defaultLocale: 'en-US',
      timeStyle: 'short',
      hour12: true,
    });
    const stripped = stripLiteralQuotes(out.displayFormat);
    expect(stripped).toMatch(/^h{1,2}:mm.*aa$/);
  });

  it("time / de-DE / hour23 → 'HH:mm' (after literal-quote stripping)", () => {
    const out = resolveDisplayDateFormat({
      formatType: 'time',
      defaultLocale: 'de-DE',
      timeStyle: 'short',
      hour12: false,
    });
    const stripped = stripLiteralQuotes(out.displayFormat);
    expect(stripped).toMatch(/^H{1,2}:mm$/);
  });
});

describe('resolveDisplayDateFormat — locale fallback chain', () => {
  it('column locale overrides defaultLocale', () => {
    // Column wants de-DE; grid-wide default is en-US. The output must
    // reflect German short-date shape (d.M.y), NOT en-US (M/d/y).
    const out = resolveDisplayDateFormat({
      formatType: 'date',
      locale: 'de-DE',
      defaultLocale: 'en-US',
      dateStyle: 'short',
    });
    const stripped = stripLiteralQuotes(out.displayFormat);
    // Crucial: '.' separator (de-DE convention), NOT '/' (en-US).
    expect(stripped).toContain('.');
    expect(stripped).not.toContain('/');
  });

  it('null defaultLocale + undefined column locale → platform default does not throw', () => {
    expect(() =>
      resolveDisplayDateFormat({
        formatType: 'date',
        defaultLocale: undefined,
        dateStyle: 'short',
      }),
    ).not.toThrow();
    const out = resolveDisplayDateFormat({
      formatType: 'date',
      defaultLocale: undefined,
      dateStyle: 'short',
    });
    // Platform default yields a non-empty token string with year+month+day.
    expect(out.displayFormat).toMatch(/y/);
    expect(out.displayFormat.toLowerCase()).toMatch(/m/);
    expect(out.displayFormat).toMatch(/d/);
  });
});

describe('resolveDisplayDateFormat — pickerLocaleKey', () => {
  it("pickerLocaleKey for registered locale (en-GB) → 'en-GB'", () => {
    const out = resolveDisplayDateFormat({
      formatType: 'date',
      defaultLocale: 'en-GB',
    });
    expect(out.pickerLocaleKey).toBe('en-GB');
  });

  it('pickerLocaleKey for unregistered language (pl-PL) → undefined (no fallback)', () => {
    // Polish is NOT in the 12-key registry, AND there is no other `pl-*` key
    // to fall back to language-only. Result: undefined.
    const out = resolveDisplayDateFormat({
      formatType: 'date',
      defaultLocale: 'pl-PL',
    });
    expect(out.pickerLocaleKey).toBeUndefined();
  });

  it('pickerLocaleKey language-only fallback (de-AT → de-DE)', () => {
    const out = resolveDisplayDateFormat({
      formatType: 'date',
      defaultLocale: 'de-AT',
    });
    expect(out.pickerLocaleKey).toBe('de-DE');
  });
});

describe('resolveDisplayDateFormat — pickerUses12Hour resolution', () => {
  it('hour12=true forces 12-hour resolution regardless of locale', () => {
    const out = resolveDisplayDateFormat({
      formatType: 'datetime',
      defaultLocale: 'de-DE',
      hour12: true,
    });
    expect(out.pickerUses12Hour).toBe(true);
  });

  it("hourCycle='h23' forces 24-hour resolution regardless of locale", () => {
    const out = resolveDisplayDateFormat({
      formatType: 'datetime',
      defaultLocale: 'en-US',
      hourCycle: 'h23',
    });
    expect(out.pickerUses12Hour).toBe(false);
  });

  it('no override + en-US locale → 12-hour (locale default)', () => {
    const out = resolveDisplayDateFormat({
      formatType: 'datetime',
      defaultLocale: 'en-US',
    });
    expect(out.pickerUses12Hour).toBe(true);
  });

  it('no override + de-DE locale → 24-hour (locale default)', () => {
    const out = resolveDisplayDateFormat({
      formatType: 'datetime',
      defaultLocale: 'de-DE',
    });
    expect(out.pickerUses12Hour).toBe(false);
  });
});

/* ------------------------------------------------------------------ */
/* resolvePickerLocaleKey — direct unit                                */
/* ------------------------------------------------------------------ */

describe('resolvePickerLocaleKey — direct registry lookup', () => {
  it('returns the canonical key for each of the 12 registered locales', () => {
    const registered = [
      'en-US',
      'en-GB',
      'de-DE',
      'fr-FR',
      'es-ES',
      'it-IT',
      'nl-NL',
      'pt-BR',
      'tr-TR',
      'ja-JP',
      'zh-CN',
      'ru-RU',
    ];
    for (const key of registered) {
      expect(resolvePickerLocaleKey(key)).toBe(key);
    }
  });

  it('returns undefined for null/undefined/empty inputs', () => {
    expect(resolvePickerLocaleKey(undefined)).toBeUndefined();
    expect(resolvePickerLocaleKey('')).toBeUndefined();
  });

  it("language-only fallback hits the first registered match (pt-PT → 'pt-BR')", () => {
    // Portuguese (Portugal) is not registered; the only `pt-*` registry key
    // is pt-BR, so language-only fallback returns it.
    expect(resolvePickerLocaleKey('pt-PT')).toBe('pt-BR');
  });

  it("invalid BCP-47 input → undefined (does not throw)", () => {
    expect(() => resolvePickerLocaleKey('not-a-real-tag-!!')).not.toThrow();
    // After canonicalization fails or returns nothing, expect undefined.
    const out = resolvePickerLocaleKey('not-a-real-tag-!!');
    expect(out).toBeUndefined();
  });
});

/* ------------------------------------------------------------------ */
/* dateToWireString — wire-shape commit                                */
/* ------------------------------------------------------------------ */

describe('dateToWireString — wire shape per axis kind', () => {
  it("date kind → 'YYYY-MM-DD' from local components (NOT UTC toISOString)", () => {
    // 2026-05-25 local midnight — a fixed Date constructed via local
    // components. Wire shape MUST reflect the local Y/M/D, not the UTC
    // calendar date.
    const d = new Date(2026, 4, 25, 0, 0, 0, 0);
    expect(dateToWireString({ value: d, kind: 'date' })).toBe('2026-05-25');
  });

  it("date kind from a late-evening local time still emits the local date (no UTC shift)", () => {
    // 2026-05-25 23:30 local. Even in timezones west of UTC where the UTC
    // calendar date would have rolled to the 26th, the wire output is the
    // local-component date.
    const d = new Date(2026, 4, 25, 23, 30, 0, 0);
    expect(dateToWireString({ value: d, kind: 'date' })).toBe('2026-05-25');
  });

  it("datetime kind → 'YYYY-MM-DDTHH:mm' from local components", () => {
    const d = new Date(2026, 4, 25, 14, 30, 0, 0);
    expect(dateToWireString({ value: d, kind: 'datetime' })).toBe('2026-05-25T14:30');
  });

  it("datetime kind zero-pads single-digit components", () => {
    const d = new Date(2026, 0, 5, 9, 7, 0, 0);
    expect(dateToWireString({ value: d, kind: 'datetime' })).toBe('2026-01-05T09:07');
  });

  it("time kind → 'HH:mm' (two-digit zero-padding)", () => {
    const d = new Date(2026, 4, 25, 9, 5, 0, 0);
    expect(dateToWireString({ value: d, kind: 'time' })).toBe('09:05');
  });

  it("time kind for midnight → '00:00'", () => {
    const d = new Date(2026, 4, 25, 0, 0, 0, 0);
    expect(dateToWireString({ value: d, kind: 'time' })).toBe('00:00');
  });

  it('null input → null pass-through', () => {
    expect(dateToWireString({ value: null, kind: 'date' })).toBeNull();
    expect(dateToWireString({ value: null, kind: 'datetime' })).toBeNull();
    expect(dateToWireString({ value: null, kind: 'time' })).toBeNull();
  });

  it('invalid Date → null (defensive guard)', () => {
    const bad = new Date('not-a-date');
    expect(dateToWireString({ value: bad, kind: 'date' })).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/* wireStringToDate — inverse round-trip                               */
/* ------------------------------------------------------------------ */

describe('wireStringToDate — inverse round-trip with dateToWireString', () => {
  it("date kind / 'YYYY-MM-DD' → local-midnight Date", () => {
    const d = wireStringToDate({ value: '2026-05-25', kind: 'date' });
    expect(d).toBeInstanceOf(Date);
    expect(d!.getFullYear()).toBe(2026);
    expect(d!.getMonth()).toBe(4);
    expect(d!.getDate()).toBe(25);
    expect(d!.getHours()).toBe(0);
    expect(d!.getMinutes()).toBe(0);
  });

  it("date kind round-trips through dateToWireString unchanged", () => {
    const src = new Date(2026, 4, 25, 0, 0, 0, 0);
    const wire = dateToWireString({ value: src, kind: 'date' });
    const round = wireStringToDate({ value: wire, kind: 'date' });
    expect(round!.getTime()).toBe(src.getTime());
  });

  it("datetime kind accepts local-shape 'YYYY-MM-DDTHH:mm'", () => {
    const d = wireStringToDate({ value: '2026-05-25T14:30', kind: 'datetime' });
    expect(d).toBeInstanceOf(Date);
    expect(d!.getHours()).toBe(14);
    expect(d!.getMinutes()).toBe(30);
  });

  it("datetime kind accepts full-ISO with Z suffix", () => {
    const d = wireStringToDate({ value: '2026-05-25T14:30:00.000Z', kind: 'datetime' });
    expect(d).toBeInstanceOf(Date);
    expect(Number.isNaN(d!.getTime())).toBe(false);
  });

  it("time kind / 'HH:mm' → today at local HH:mm", () => {
    const d = wireStringToDate({ value: '14:30', kind: 'time' });
    expect(d).toBeInstanceOf(Date);
    expect(d!.getHours()).toBe(14);
    expect(d!.getMinutes()).toBe(30);
  });

  it("time kind accepts optional seconds 'HH:mm:ss'", () => {
    const d = wireStringToDate({ value: '14:30:15', kind: 'time' });
    expect(d).toBeInstanceOf(Date);
    expect(d!.getHours()).toBe(14);
    expect(d!.getMinutes()).toBe(30);
    expect(d!.getSeconds()).toBe(15);
  });

  it("malformed → null (does not throw)", () => {
    expect(wireStringToDate({ value: 'not-a-date', kind: 'date' })).toBeNull();
    expect(wireStringToDate({ value: '25:99', kind: 'time' })).toBeNull();
    expect(wireStringToDate({ value: '2026-13-99', kind: 'date' })).toBeNull();
  });

  it("null / empty / whitespace → null", () => {
    expect(wireStringToDate({ value: null, kind: 'date' })).toBeNull();
    expect(wireStringToDate({ value: '', kind: 'date' })).toBeNull();
    expect(wireStringToDate({ value: '   ', kind: 'date' })).toBeNull();
  });
});
