/**
 * The text rule of react-datepicker 9.1.0's input (`formatDate`, `parseDate`, `getLocaleObject`), mirrored
 * library-free for the shell input. Kept out of
 * `CalendarShellInput.tsx` so that file exports components only. Re-run the parity tests on every
 * `react-datepicker` bump (see the note in `CalendarShellInput.tsx`).
 */
import { format, isValid, parse, type Locale } from 'date-fns';
import { CALENDAR_LOCALE_TABLE } from './calendarLocales';

export type LocaleSpec = string | Locale | undefined;
type LocaleScope = { __localeData__?: Record<string, Locale>; __localeId__?: string };

const FORMAT_OPTIONS = {
  useAdditionalWeekYearTokens: true,
  useAdditionalDayOfYearTokens: true,
} as const;

const localeScope = (): LocaleScope =>
  (typeof window !== 'undefined' ? window : globalThis) as unknown as LocaleScope;

/** `getLocaleObject`: the 12 keys come from the table the loader registers; anything else from the library's scope. */
function getLocaleObject(spec: LocaleSpec): Locale | undefined {
  if (typeof spec !== 'string') return spec;
  if (Object.prototype.hasOwnProperty.call(CALENDAR_LOCALE_TABLE, spec))
    return CALENDAR_LOCALE_TABLE[spec];
  return localeScope().__localeData__?.[spec];
}

const getDefaultLocaleObject = (): Locale | undefined =>
  getLocaleObject(localeScope().__localeId__);

export function formatLikeLibrary(date: Date, formatStr: string, locale: LocaleSpec): string {
  if (locale === 'en') return format(date, formatStr, FORMAT_OPTIONS);
  let localeObject = locale ? getLocaleObject(locale) : undefined;
  if (locale && !localeObject) {
    console.warn(`A locale object was not found for the provided string ["${String(locale)}"].`);
  }
  localeObject = localeObject || getDefaultLocaleObject();
  return format(date, formatStr, { locale: localeObject, ...FORMAT_OPTIONS });
}

export function parseLikeLibrary(
  value: string,
  formatStr: string,
  locale: LocaleSpec,
  strictParsing: boolean,
  refDate: Date = new Date()
): Date | null {
  const localeObject = getLocaleObject(locale) || getDefaultLocaleObject();
  const parsed = parse(value, formatStr, refDate, { locale: localeObject, ...FORMAT_OPTIONS });
  if (
    isValid(parsed) &&
    (!strictParsing || value === formatLikeLibrary(parsed, formatStr, locale))
  ) {
    return parsed;
  }
  if (!strictParsing && value && value.length >= 8) {
    const nativeDate = new Date(value);
    if (isValid(nativeDate)) return nativeDate;
  }
  return null;
}
