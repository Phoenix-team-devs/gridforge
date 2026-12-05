/**
 * Cached Intl formatter factories (a residual commit cost).
 *
 * `new Intl.NumberFormat` / `new Intl.DateTimeFormat` cost ~0.5-1 ms each in
 * Chrome. The cell formatters constructed one per formatted cell per render,
 * which made Intl construction the single largest slice (~12%) of a
 * column-window commit's profile at 1,000 columns. Instances are immutable,
 * so they are cached forever keyed by locale + options. The key space is
 * bounded by distinct column format configurations, which is small.
 */
const numberFormatCache = new Map<string, Intl.NumberFormat>();
const dateTimeFormatCache = new Map<string, Intl.DateTimeFormat>();

export function getCachedNumberFormat(
  locale: string | undefined,
  opts: Intl.NumberFormatOptions
): Intl.NumberFormat {
  const key = (locale ?? '') + ' ' + JSON.stringify(opts);
  let fmt = numberFormatCache.get(key);
  if (!fmt) {
    try {
      fmt = new Intl.NumberFormat(locale, opts);
    } catch {
      fmt = new Intl.NumberFormat(undefined, opts);
    }
    numberFormatCache.set(key, fmt);
  }
  return fmt;
}

export function getCachedDateTimeFormat(
  locale: string | undefined,
  opts: Intl.DateTimeFormatOptions
): Intl.DateTimeFormat {
  const key = (locale ?? '') + ' ' + JSON.stringify(opts);
  let fmt = dateTimeFormatCache.get(key);
  if (!fmt) {
    try {
      fmt = new Intl.DateTimeFormat(locale, opts);
    } catch {
      fmt = new Intl.DateTimeFormat(undefined, opts);
    }
    dateTimeFormatCache.set(key, fmt);
  }
  return fmt;
}

const canonicalLocaleCache = new Map<string, string | undefined>();

/** Cached `Intl.getCanonicalLocales` — also invoked per formatted cell. */
export function getCachedCanonicalLocale(locale: string): string | undefined {
  if (canonicalLocaleCache.has(locale)) return canonicalLocaleCache.get(locale);
  let canonical: string | undefined;
  try {
    const c = Intl.getCanonicalLocales(locale);
    canonical = c && c.length > 0 ? c[0] : undefined;
  } catch {
    canonical = undefined;
  }
  canonicalLocaleCache.set(locale, canonical);
  return canonical;
}
