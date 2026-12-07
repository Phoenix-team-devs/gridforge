import type { FormatType } from './types';
import { parseNumber } from '../utils/number';

/**
 * `H:MM`, `H:MM:SS`, with an optional AM/PM meridiem. The separator before the
 * meridiem is `\s*`, which in JS matches every Unicode space separator — newer
 * ICU emits U+202F (narrow no-break space) there rather than a plain space, and
 * that string comes straight off the clipboard when a user copies a formatted
 * time cell.
 */
const TIME_OF_DAY_RE = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp])\.?[Mm]\.?$|^(\d{1,2}):(\d{2})(?::(\d{2}))?$/;

/** Parses a bare time-of-day string into 24-hour components, or `null`. */
function parseTimeOfDay(input: string): { h: number; m: number; s: number } | null {
  const match = TIME_OF_DAY_RE.exec(input);
  if (!match) return null;
  const meridiem = match[4]?.toLowerCase();
  let h = Number(meridiem ? match[1] : match[5]);
  const m = Number(meridiem ? match[2] : match[6]);
  const s = Number((meridiem ? match[3] : match[7]) ?? 0);
  if (meridiem) {
    // 12-hour clock: 12 AM is midnight, 12 PM is noon.
    if (h < 1 || h > 12) return null;
    if (meridiem === 'p' && h !== 12) h += 12;
    if (meridiem === 'a' && h === 12) h = 0;
  }
  if (h > 23 || m > 59 || s > 59) return null;
  return { h, m, s };
}

/** Best-effort `Date` from whatever a consumer stores in a date/time cell. */
function toDateOrNull(value: unknown): Date | null {
  if (value instanceof Date) return isNaN(value.getTime()) ? null : new Date(value);
  if (typeof value === 'number' && Number.isFinite(value)) {
    const d = new Date(value);
    return isNaN(d.getTime()) ? null : d;
  }
  return null;
}

export function parseValue(
  input: string,
  formatType: FormatType,
  _options?: {
    locale?: string;
    /**
     * The cell's current value, when the caller has it. Only consulted for
     * `time`: a time-of-day string carries no date, so the existing value's
     * date part is kept, which makes a copy → paste round-trip value-stable
     * instead of silently relocating the cell to a different day.
     */
    currentValue?: unknown;
  }
): unknown {
  const trimmed = input?.trim() ?? '';
  switch (formatType) {
    case 'number':
    case 'currency': {
      // Empty input is an empty cell. Text with no number in it is not a value for the column:
      // `undefined`, which a caller reads as "keep what the cell holds".
      if (trimmed === '') return null;
      return parseNumber(trimmed) ?? undefined;
    }
    case 'percent': {
      if (trimmed === '') return null;
      const n = parseNumber(trimmed);
      return n === null ? undefined : n / 100;
    }
    case 'boolean': {
      if (trimmed === '') return null;
      const lower = trimmed.toLowerCase();
      if (lower === 'true' || lower === 'yes' || lower === '1') return true;
      if (lower === 'false' || lower === 'no' || lower === '0') return false;
      // Invalid input preserves the typed
      // string (instead of silently converting to null) so a built-in column validator
      // can detect "non-boolean value committed to a boolean column" and surface the
      // validation error. Distinguishes intentional empty (→ null) from unrecognized.
      return trimmed;
    }
    case 'date':
    case 'datetime': {
      if (trimmed === '') return null;
      const d = new Date(trimmed);
      return isNaN(d.getTime()) ? null : d;
    }
    case 'time': {
      if (trimmed === '') return null;
      // A bare time-of-day (`8:25 PM`, `20:25`) is exactly what a formatted
      // time cell puts on the clipboard, and `new Date` cannot read it — it
      // returns Invalid Date, which used to clear the cell on paste. Anything
      // with this shape is therefore resolved strictly here and never falls
      // through to `new Date`, which mangles near-misses instead of rejecting
      // them (`new Date('8:99 PM')` is a 1999 date, not Invalid).
      if (/^\d{1,2}:\d{2}/.test(trimmed)) {
        const tod = parseTimeOfDay(trimmed);
        if (!tod) return null;
        const base = toDateOrNull(_options?.currentValue) ?? new Date(1970, 0, 1);
        base.setHours(tod.h, tod.m, tod.s, 0);
        return base;
      }
      // A full date/datetime string pasted into a time column still works.
      const d = new Date(trimmed);
      return isNaN(d.getTime()) ? null : d;
    }
    default:
      return trimmed === '' ? null : trimmed;
  }
}
