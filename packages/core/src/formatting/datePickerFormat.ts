/**
 * Pure-core date-picker format synthesis + wire-string conversion helpers.
 *
 * Consumed by the React-side `DatePickerPrimitive` / `HeaderFilterDatePicker`
 * to derive a `react-datepicker` `dateFormat` token string from the same
 * `Intl.DateTimeFormat` options the cell formatter uses — guaranteeing the
 * filter input and the cell display agree visually.
 *
 * **No React imports.** Governed by `__tests__/unit/core/coreBoundary.test.ts`.
 */
import { resolveEffectiveHour12ForPicker } from './formatters';
import { getCachedDateTimeFormat } from './intlCache';
import type { DateStyle, TimeStyle, HourCycle } from './types';

/* ------------------------------------------------------------------ */
/* Public types                                                        */
/* ------------------------------------------------------------------ */

export type DateAxisKind = 'date' | 'datetime' | 'time';

export interface ResolveDisplayDateFormatInput {
  formatType: DateAxisKind;
  /** Per-column override (`column.meta.format.locale`). */
  locale?: string;
  /** Grid-wide fallback (`config.formatting.defaultLocale`). */
  defaultLocale?: string;
  dateStyle?: DateStyle;
  timeStyle?: TimeStyle;
  hour12?: boolean;
  hourCycle?: HourCycle;
}

export interface ResolveDisplayDateFormatOutput {
  /** `react-datepicker` `dateFormat` token string. */
  displayFormat: string;
  /** BCP-47 key matching a registered `date-fns/locale`, or `undefined`. */
  pickerLocaleKey: string | undefined;
  /** Resolved 12-hour preference for the time spinner. */
  pickerUses12Hour: boolean;
}

/* ------------------------------------------------------------------ */
/* Locale-key registry (mirrors `DateEditor` registration)             */
/*                                                                     */
/* The registry of BCP-47 keys is duplicated here as a pure-core data  */
/* structure so the format-resolver can answer `pickerLocaleKey` lookups */
/* without depending on React. The actual `registerLocale` call lives  */
/* on the React side (see `DatePickerPrimitive.tsx`).                  */
/* ------------------------------------------------------------------ */

const DATE_PICKER_LOCALE_KEYS: ReadonlySet<string> = new Set([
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
]);

function canonicalizeLocaleTag(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  try {
    const canonical = Intl.getCanonicalLocales(raw);
    return canonical && canonical.length > 0 ? canonical[0] : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Resolves a BCP-47 locale tag to a key registered in the picker's
 * `date-fns/locale` registry. Falls back language-only (e.g. `de-AT` →
 * `de-DE`) when the exact tag is not registered. Returns `undefined` for
 * unregistered languages (the picker falls back to its default English).
 */
export function resolvePickerLocaleKey(raw: string | undefined): string | undefined {
  const canonical = canonicalizeLocaleTag(raw);
  if (!canonical) return undefined;
  if (DATE_PICKER_LOCALE_KEYS.has(canonical)) return canonical;
  const languageOnly = canonical.split('-')[0];
  for (const key of DATE_PICKER_LOCALE_KEYS) {
    if (key.split('-')[0] === languageOnly) return key;
  }
  return undefined;
}

/* ------------------------------------------------------------------ */
/* Format synthesis (Intl parts → react-datepicker token mapping)      */
/* ------------------------------------------------------------------ */

/**
 * Anchor date chosen so every Intl part is unambiguously identifiable
 * (month 12, day 25, year 2001, hour 13, minute 14).
 */
const ANCHOR_DATE = new Date(2001, 11, 25, 13, 14, 0);

function safeDateTimeFormat(
  locale: string | undefined,
  opts: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  return getCachedDateTimeFormat(locale, opts);
}

function escapeLiteral(value: string): string {
  // react-datepicker uses `'` to escape literal sequences (date-fns format
  // grammar). Internal single-quotes are doubled to `''`.
  return `'${value.replace(/'/g, "''")}'`;
}

/**
 * Translates `Intl.DateTimeFormat.formatToParts` output to a `react-datepicker`
 * `dateFormat` token string. Per spec §Format Synthesis Contract.
 */
function partsToTokenString(
  parts: Intl.DateTimeFormatPart[],
  resolvedHourCycle: string | undefined,
): string {
  // Determine if we are in a 12-hour context (h11 / h12) so that hour parts
  // map to `h` / `hh` rather than `H` / `HH`.
  const is12Hour = resolvedHourCycle === 'h11' || resolvedHourCycle === 'h12';

  let out = '';
  for (const part of parts) {
    const value = part.value;
    switch (part.type) {
      case 'year': {
        // Always emit 4-digit `yyyy` regardless of what `Intl.formatToParts`
        // claims for the anchor date. Rationale: node/jsdom and many browsers' `formatToParts` for
        // `dateStyle: 'short'` produce a 2-digit-year part, while real
        // browsers' `Intl.DateTimeFormat(...).format(date)` on the same
        // options produces a 4-digit year for arbitrary dates. The cell
        // display path uses the live `format()` route; the picker
        // reconstructs from `formatToParts(anchor)`. These two resolutions
        // diverge if we mirror the part's value-length verbatim, producing
        // the visible mismatch that was rejected during manual
        // verification.
        //
        // The reconstruction now always emits `yyyy` so the trigger input
        // string matches the cell display in practice. To request a
        // genuine 2-digit year, callers can set `column.meta.format.dateStyle`
        // to a custom shape — that path is a separate amendment.
        out += 'yyyy';
        break;
      }
      case 'month': {
        // `formatToParts` gives the formatted value (digits for numeric,
        // localized name for long/short). Numeric → `M` / `MM`; non-numeric
        // → `MMM` / `MMMM`.
        if (/^\d+$/.test(value)) {
          out += value.length >= 2 ? 'MM' : 'M';
        } else if (value.length <= 4) {
          out += 'MMM';
        } else {
          out += 'MMMM';
        }
        break;
      }
      case 'day': {
        out += value.length >= 2 ? 'dd' : 'd';
        break;
      }
      case 'weekday': {
        // Short names are typically 2-4 chars in Latin scripts; long are
        // longer. We approximate via length but conservatively prefer EEE
        // unless the value is clearly long-form.
        out += value.length >= 6 ? 'EEEE' : 'EEE';
        break;
      }
      case 'hour': {
        if (is12Hour) {
          out += value.length >= 2 ? 'hh' : 'h';
        } else {
          out += value.length >= 2 ? 'HH' : 'H';
        }
        break;
      }
      case 'minute': {
        out += 'mm';
        break;
      }
      case 'second': {
        out += 'ss';
        break;
      }
      case 'dayPeriod': {
        out += 'aa';
        break;
      }
      case 'literal':
      default: {
        out += escapeLiteral(value);
        break;
      }
    }
  }
  return out;
}

/**
 * Resolves the display format + locale-key + 12/24-hour preference for a
 * picker instance. Pure function; safe in core.
 */
export function resolveDisplayDateFormat(
  input: ResolveDisplayDateFormatInput,
): ResolveDisplayDateFormatOutput {
  // 1. Effective locale (per-column override beats grid-wide default).
  const rawLocale = input.locale ?? input.defaultLocale ?? undefined;
  const locale = rawLocale ? canonicalizeLocaleTag(rawLocale) : undefined;

  // 2. Build Intl options per formatType.
  const hourOptionsBase: Intl.DateTimeFormatOptions = {};
  if (input.hourCycle != null) {
    hourOptionsBase.hourCycle = input.hourCycle;
  } else if (input.hour12 !== undefined) {
    hourOptionsBase.hourCycle = input.hour12 ? 'h12' : 'h23';
  }

  let intlOpts: Intl.DateTimeFormatOptions;
  switch (input.formatType) {
    case 'date': {
      intlOpts = { dateStyle: input.dateStyle ?? 'short' };
      break;
    }
    case 'datetime': {
      intlOpts = {
        dateStyle: input.dateStyle ?? 'short',
        timeStyle: input.timeStyle ?? 'short',
        ...hourOptionsBase,
      };
      break;
    }
    case 'time': {
      intlOpts = {
        timeStyle: input.timeStyle ?? 'short',
        ...hourOptionsBase,
      };
      break;
    }
  }

  // 3. Format the anchor + walk parts.
  const fmt = safeDateTimeFormat(locale, intlOpts);
  const resolvedOptions = fmt.resolvedOptions() as Intl.ResolvedDateTimeFormatOptions & {
    hourCycle?: string;
  };
  const parts = fmt.formatToParts(ANCHOR_DATE);
  const displayFormat = partsToTokenString(parts, resolvedOptions.hourCycle);

  // 4. Picker locale key (registry hit or undefined).
  const pickerLocaleKey = resolvePickerLocaleKey(rawLocale);

  // 5. 12/24-hour preference for the time spinner.
  const pickerUses12Hour = resolveEffectiveHour12ForPicker({
    hour12: input.hour12,
    hourCycle: input.hourCycle,
    locale: input.locale,
    defaultLocale: input.defaultLocale,
  });

  return { displayFormat, pickerLocaleKey, pickerUses12Hour };
}

/* ------------------------------------------------------------------ */
/* Wire-string converters                                              */
/* ------------------------------------------------------------------ */

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function pad4(n: number): string {
  if (n < 10) return `000${n}`;
  if (n < 100) return `00${n}`;
  if (n < 1000) return `0${n}`;
  return String(n);
}

/**
 * Converts a `Date` to the wire-shape string for the given axis kind.
 *
 * - `'date'` → `'YYYY-MM-DD'` from local components (NOT `toISOString`,
 *   which is UTC and can shift the date across timezones).
 * - `'datetime'` → `'YYYY-MM-DDTHH:mm'` from local components (matches
 *   `<input type="datetime-local">` commit semantics).
 * - `'time'` → `'HH:mm'` from local components.
 * - `null` input → `null` output.
 */
export function dateToWireString(args: {
  value: Date | null;
  kind: DateAxisKind;
}): string | null {
  const { value, kind } = args;
  if (value == null) return null;
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) return null;

  switch (kind) {
    case 'date': {
      return `${pad4(value.getFullYear())}-${pad2(value.getMonth() + 1)}-${pad2(value.getDate())}`;
    }
    case 'datetime': {
      const datePart = `${pad4(value.getFullYear())}-${pad2(value.getMonth() + 1)}-${pad2(value.getDate())}`;
      const timePart = `${pad2(value.getHours())}:${pad2(value.getMinutes())}`;
      return `${datePart}T${timePart}`;
    }
    case 'time': {
      return `${pad2(value.getHours())}:${pad2(value.getMinutes())}`;
    }
  }
}

/**
 * Inverse of `dateToWireString`. Tolerates the multiple ISO forms a wire
 * string can take (e.g. `datetime` may arrive as `'YYYY-MM-DDTHH:mm'` from
 * the picker, or as a full ISO `'YYYY-MM-DDTHH:mm:ss.sssZ'` from external
 * data sources).
 *
 * - `'date'` (`'YYYY-MM-DD'`) → local-midnight `Date`.
 * - `'datetime'` → parsed via the native `Date` ctor; accepts both local
 *   and full-ISO shapes.
 * - `'time'` (`'HH:mm'` or `'HH:mm:ss'`) → today at local HH:mm.
 * - Malformed / null / empty → `null`.
 */
export function wireStringToDate(args: {
  value: string | null;
  kind: DateAxisKind;
}): Date | null {
  const { value, kind } = args;
  if (value == null) return null;
  const trimmed = value.trim();
  if (trimmed === '') return null;

  switch (kind) {
    case 'date': {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
      if (!m) return null;
      const yyyy = Number(m[1]);
      const mm = Number(m[2]);
      const dd = Number(m[3]);
      if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return null;
      const d = new Date(yyyy, mm - 1, dd, 0, 0, 0, 0);
      return Number.isNaN(d.getTime()) ? null : d;
    }
    case 'datetime': {
      // Accept either local-shape `YYYY-MM-DDTHH:mm` (the picker's commit
      // shape, which the native Date constructor treats as local time) or
      // full-ISO with Z/offset.
      const local = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(trimmed);
      if (local) {
        const yyyy = Number(local[1]);
        const mm = Number(local[2]);
        const dd = Number(local[3]);
        const hh = Number(local[4]);
        const mi = Number(local[5]);
        const ss = local[6] !== undefined ? Number(local[6]) : 0;
        if (mm < 1 || mm > 12 || dd < 1 || dd > 31 || hh > 23 || mi > 59 || ss > 59) {
          return null;
        }
        const d = new Date(yyyy, mm - 1, dd, hh, mi, ss, 0);
        return Number.isNaN(d.getTime()) ? null : d;
      }
      const ms = Date.parse(trimmed);
      if (Number.isNaN(ms)) return null;
      return new Date(ms);
    }
    case 'time': {
      const m = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(trimmed);
      if (!m) return null;
      const hh = Number(m[1]);
      const mi = Number(m[2]);
      const ss = m[3] !== undefined ? Number(m[3]) : 0;
      if (hh > 23 || mi > 59 || ss > 59) return null;
      const now = new Date();
      const d = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate(),
        hh,
        mi,
        ss,
        0,
      );
      return Number.isNaN(d.getTime()) ? null : d;
    }
  }
}
