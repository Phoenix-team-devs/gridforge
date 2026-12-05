import type { FormatValueOptions, DateStyle, TimeStyle, HourCycle } from './types';
import { formatBooleanDisplayValue } from './boolean';
import {
  getCachedCanonicalLocale,
  getCachedDateTimeFormat,
  getCachedNumberFormat,
} from './intlCache';

function tryCanonicalLocale(locale: string): string | undefined {
  return getCachedCanonicalLocale(locale);
}

function resolveLocale(options: FormatValueOptions): string | undefined {
  const raw = options.locale ?? options.defaultLocale ?? undefined;
  if (!raw) return undefined;
  return tryCanonicalLocale(raw);
}

function safeNumberFormat(locale: string | undefined, opts: Intl.NumberFormatOptions): Intl.NumberFormat {
  return getCachedNumberFormat(locale, opts);
}

/**
 * The fraction-digit count a currency conventionally uses (JPY 0, USD 2, BHD 3) — i.e. exactly
 * what `Intl` picks when `precision` is left unset in the `currency` case below.
 *
 * The display path does not need this: it omits both fraction-digit bounds and lets `Intl`
 * decide. Excel does, because its number format is a **pattern string** with no "let the
 * library decide" option, so the count has to be resolved and written into the pattern. Both
 * paths must reach the same number, so they read it from here rather than each hardcoding a
 * default — which once left the on-screen fix missing from the export.
 */
export function resolveCurrencyFractionDigits(currency: string, locale?: string): number {
  try {
    const resolved = safeNumberFormat(locale, {
      style: 'currency',
      currency,
    }).resolvedOptions().maximumFractionDigits;
    return typeof resolved === 'number' ? resolved : 2;
  } catch {
    // An unknown or malformed currency code throws in `Intl`. 2 matches both the ISO default
    // and the behavior every one of these call sites had before this fix.
    return 2;
  }
}

function safeDateTimeFormat(
  locale: string | undefined,
  opts: Intl.DateTimeFormatOptions
): Intl.DateTimeFormat {
  return getCachedDateTimeFormat(locale, opts);
}

/**
 * Maps column hour options to Intl `DateTimeFormat` hour-related fields.
 * - Neither `hour12` nor `hourCycle`: omit both (locale decides).
 * - Only `hour12`: use `hourCycle` `h12` / `h23` (deterministic).
 * - `hourCycle` set: use it; `hour12` is ignored for Intl options (callers should prefer `hourCycle` when both are set).
 */
export function resolveIntlHourFormatOptions(options: {
  hour12?: boolean;
  hourCycle?: HourCycle;
}): Pick<Intl.DateTimeFormatOptions, 'hour12' | 'hourCycle'> {
  if (options.hourCycle != null) {
    return { hourCycle: options.hourCycle };
  }
  if (options.hour12 !== undefined) {
    return { hourCycle: options.hour12 ? 'h12' : 'h23' };
  }
  return {};
}

/**
 * Resolves whether the date/time editor UI should use a 12-hour clock (AM/PM) vs 24-hour,
 * aligned with `formatValue` / Intl behavior for the same options.
 */
const effectiveHour12Cache = new Map<string, boolean>();

export function resolveEffectiveHour12ForPicker(options: {
  hour12?: boolean;
  hourCycle?: HourCycle;
  locale?: string;
  defaultLocale?: string;
}): boolean {
  if (options.hourCycle != null) {
    return options.hourCycle === 'h11' || options.hourCycle === 'h12';
  }
  if (options.hour12 !== undefined) {
    return options.hour12;
  }
  // Cached per locale pair — this runs on every editable-cell render and the
  // `resolvedOptions()` lookup is not free (a residual commit cost).
  const key = (options.locale ?? '') + ' ' + (options.defaultLocale ?? '');
  const hit = effectiveHour12Cache.get(key);
  if (hit !== undefined) return hit;
  const raw = options.locale ?? options.defaultLocale;
  const loc = raw ? tryCanonicalLocale(raw) : undefined;
  const fmt = safeDateTimeFormat(loc, { timeStyle: 'short' });
  const ro = fmt.resolvedOptions() as Intl.ResolvedDateTimeFormatOptions & { hourCycle?: string };
  const hc = ro.hourCycle;
  const result = hc === 'h11' || hc === 'h12';
  effectiveHour12Cache.set(key, result);
  return result;
}

function valueToNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return isNaN(value) ? null : value;
  const n = Number(value);
  return isNaN(n) ? null : n;
}

function valueToDate(value: unknown): Date | null {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) return isNaN(value.getTime()) ? null : value;
  if (typeof value === 'number') {
    const d = new Date(value);
    return isNaN(d.getTime()) ? null : d;
  }
  if (typeof value === 'string') {
    const d = new Date(value);
    return isNaN(d.getTime()) ? null : d;
  }
  return null;
}

export function formatValue(value: unknown, options: FormatValueOptions): string {
  if (options.type == null) {
    return value == null ? '' : String(value);
  }
  const locale = resolveLocale(options);
  switch (options.type) {
    case 'number': {
      const num = valueToNumber(value);
      if (num === null) return '';
      const precision = options.precision ?? 0;
      return safeNumberFormat(locale, {
        minimumFractionDigits: precision,
        maximumFractionDigits: precision,
      }).format(num);
    }
    case 'currency': {
      const num = valueToNumber(value);
      if (num === null) return '';
      const currency = options.currency ?? 'USD';
      // Leave the fraction digits to `Intl` when `precision` is unset so each currency
      // gets its own conventional count (JPY 0, USD 2, BHD 3). Pinning both bounds to a
      // hardcoded 2 overrode that and rendered `¥1,234.00` for JPY. An explicit
      // `precision` still wins.
      const { precision } = options;
      return safeNumberFormat(locale, {
        style: 'currency',
        currency,
        ...(precision == null
          ? {}
          : { minimumFractionDigits: precision, maximumFractionDigits: precision }),
      }).format(num);
    }
    case 'percent': {
      const num = valueToNumber(value);
      if (num === null) return '';
      const precision = options.precision ?? 0;
      return safeNumberFormat(locale, {
        style: 'percent',
        minimumFractionDigits: precision,
        maximumFractionDigits: precision,
      }).format(num);
    }
    case 'boolean':
      return formatBooleanDisplayValue(value);
    case 'date': {
      const d = valueToDate(value);
      if (d === null) return '';
      const dateStyle: DateStyle = options.dateStyle ?? 'short';
      const baseOpts: Intl.DateTimeFormatOptions =
        dateStyle === 'full'
          ? { dateStyle: 'full' }
          : dateStyle === 'long'
            ? { dateStyle: 'long' }
            : dateStyle === 'medium'
              ? { dateStyle: 'medium' }
              : { year: 'numeric', month: '2-digit', day: '2-digit' };
      return safeDateTimeFormat(locale, baseOpts).format(d);
    }
    case 'datetime': {
      const d = valueToDate(value);
      if (d === null) return '';
      const dateStyle: DateStyle = options.dateStyle ?? 'short';
      const hourOpts = resolveIntlHourFormatOptions(options);
      const opts: Intl.DateTimeFormatOptions =
        dateStyle === 'full'
          ? { dateStyle: 'full', timeStyle: 'short', ...hourOpts }
          : dateStyle === 'long'
            ? { dateStyle: 'long', timeStyle: 'short', ...hourOpts }
            : dateStyle === 'medium'
              ? { dateStyle: 'medium', timeStyle: 'short', ...hourOpts }
              : { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', ...hourOpts };
      return safeDateTimeFormat(locale, opts).format(d);
    }
    case 'time': {
      const d = valueToDate(value);
      if (d === null) return '';
      const timeStyle: TimeStyle = options.timeStyle ?? 'short';
      const hourOpts = resolveIntlHourFormatOptions(options);
      return safeDateTimeFormat(locale, { timeStyle, ...hourOpts }).format(d);
    }
    default:
      return value == null ? '' : String(value);
  }
}
