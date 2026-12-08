/**
 * Built-in operator definitions for the 26 v1 operators. Registered
 * into `operatorRegistry` at module load.
 *
 * Some operator keys (`equals`, `not-equals`, `between`, `is-empty`,
 * `is-not-empty`) are shared across multiple type axes. We register each key
 * once with the combined axis array — the popover / inline operator dropdown
 * filters by the column's axis (text / number / date / boolean / universal)
 * and the `applies` predicate dispatches by inspecting the leaf value type at
 * evaluation time.
 */
import type {
  FilterLeafValue,
  OperatorDefinition,
} from './types';
import type { ColumnFormat } from '../formatting/types';
import { defineOperator } from './operatorRegistry';
import { resolveDisplayDateFormat, type DateAxisKind } from '../formatting/datePickerFormat';
import {
  parseTypedDateNeedle,
  applyTypedDatePredicate,
} from './typedDateParser';

/**
 * Resolves the column's `displayFormat` token string for the date-axis
 * coercion path. Returns `null` when the column's format is not a date-like
 * axis (e.g., `'number'`, `'currency'`) or when no format is provided —
 * caller falls back to the direct-ISO `startsWith` shape.
 *
 * Operators delegate to `resolveDisplayDateFormat` to read the live
 * per-call locale + format. Mid-session locale changes flow through on the
 * next evaluation (no cache invalidation logic).
 */
function resolveDateAxisDisplayFormat(
  columnFormat: ColumnFormat | undefined,
  defaultLocale: string | undefined,
): string | null {
  if (columnFormat == null) return null;
  const formatType = columnFormat.type;
  if (formatType !== 'date' && formatType !== 'datetime' && formatType !== 'time') {
    return null;
  }
  // Consumer-defined `display` callback owns the display contract — fall
  // back to ISO.
  if (columnFormat.display != null) return null;
  const resolved = resolveDisplayDateFormat({
    formatType: formatType as DateAxisKind,
    locale: columnFormat.locale,
    defaultLocale,
    dateStyle: columnFormat.dateStyle,
    timeStyle: columnFormat.timeStyle,
    hour12: columnFormat.hour12,
    hourCycle: columnFormat.hourCycle,
  });
  return resolved.displayFormat;
}

/* ------------------------------------------------------------------ */
/* Shared helpers                                                      */
/* ------------------------------------------------------------------ */

function toComparableString(v: unknown, caseSensitive: boolean): string {
  if (v == null) return '';
  const s = String(v);
  return caseSensitive ? s : s.toLowerCase();
}

function toComparableNumber(v: unknown): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') {
    const trimmed = v.trim();
    if (trimmed === '') return Number.NaN;
    const n = Number(trimmed);
    return n;
  }
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v instanceof Date) return v.getTime();
  return Number.NaN;
}

/**
 * Strict bare-time-string detector. Two-digit `HH:mm`, optionally
 * `HH:mm:ss`. Does NOT match values containing `-` or `T` (which would
 * indicate an ISO date or datetime — those fall through to `Date.parse`).
 */
const TIME_STRING_RE = /^(\d{2}):(\d{2})(?::(\d{2}))?$/;

/**
 * Returns `true` when the value is a bare `'HH:mm'` / `'HH:mm:ss'` string.
 * Used by the equality / comparison dispatchers to detect "we are in
 * time-of-day-axis mode" — when EITHER side of a comparison is a bare time
 * string, BOTH sides must be projected onto the same time-of-day anchor
 * so that a numeric cell value (e.g. a JS millisecond timestamp from
 * `new Date('2024-01-01T09:15:00').getTime()`) compares against a leaf
 * value like `'09:15'` correctly. Without this projection, the cell ms
 * (~1.7e12) trivially exceeds the leaf ms anchored at 1970-01-01 UTC
 * (~3.3e7) and every comparison silently fails.
 */
function isBareTimeString(v: unknown): boolean {
  return typeof v === 'string' && TIME_STRING_RE.test(v.trim());
}

/**
 * Projects an arbitrary cell or leaf value to a "time-of-day ms" value
 * anchored at 1970-01-01 UTC. Used when the comparison axis is time
 * (i.e. one side is a bare `'HH:mm'` string). Accepts:
 * - `Date` instances → extracts local-time HH:mm:ss.
 * - `number` (ms timestamp) → wrap in `Date`, then extract HH:mm:ss.
 * - bare `'HH:mm'` / `'HH:mm:ss'` string → already in the correct form.
 * - ISO date / datetime string → parse via `Date`, then extract HH:mm:ss.
 * Returns `Number.NaN` for null / invalid / empty.
 *
 * NOTE: when given a non-time-bare string AND a ms timestamp, the local
 * timezone determines which HH:mm gets extracted. This matches the cell-
 * display path (which renders via `Intl.DateTimeFormat` in local time)
 * and matches the picker commit path (which emits local-component HH:mm).
 */
function toTimeOfDayMs(v: unknown): number {
  if (v == null) return Number.NaN;
  if (typeof v === 'string') {
    const trimmed = v.trim();
    if (trimmed === '') return Number.NaN;
    const m = TIME_STRING_RE.exec(trimmed);
    if (m) {
      const hh = Number(m[1]);
      const mm = Number(m[2]);
      const ss = m[3] !== undefined ? Number(m[3]) : 0;
      if (hh > 23 || mm > 59 || ss > 59) return Number.NaN;
      return Date.UTC(1970, 0, 1, hh, mm, ss);
    }
    // ISO date/datetime string → parse, then extract local-time HH:mm:ss.
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) return Number.NaN;
    return Date.UTC(
      1970,
      0,
      1,
      parsed.getHours(),
      parsed.getMinutes(),
      parsed.getSeconds(),
    );
  }
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return Number.NaN;
    return Date.UTC(1970, 0, 1, v.getHours(), v.getMinutes(), v.getSeconds());
  }
  if (typeof v === 'number') {
    if (Number.isNaN(v)) return Number.NaN;
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) return Number.NaN;
    return Date.UTC(1970, 0, 1, d.getHours(), d.getMinutes(), d.getSeconds());
  }
  return Number.NaN;
}

/**
 * Builds a `YYYY-MM-DD` calendar-day string from a `Date`'s LOCAL components.
 *
 * This is the date-axis coercion counterpart to `dateToWireString`'s `'date'`
 * kind (see `formatting/datePickerFormat.ts`). The filter needle is produced
 * from local components, so the cell haystack must be derived the same way —
 * using `toISOString()` (UTC) here would shift the calendar day by ±1 whenever
 * the cell `Date`'s local day differs from its UTC day, silently dropping rows
 * Kept module-private; not part of the public API.
 */
function dateToLocalIsoDay(d: Date): string {
  const y = String(d.getFullYear()).padStart(4, '0');
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function toComparableDateMs(v: unknown): number {
  if (v == null) return Number.NaN;
  if (v instanceof Date) return v.getTime();
  if (typeof v === 'number') return v;
  if (typeof v === 'string') {
    const trimmed = v.trim();
    if (trimmed === '') return Number.NaN;
    // Bare time-string branch: anchor to a fixed UTC reference date so that
    // 'HH:mm' vs 'HH:mm' comparisons are commensurate. Without this branch,
    // `Date.parse('14:30')` returns NaN and every time-axis filter operator
    // silently no-ops (NaN === NaN is false; NaN < NaN is false).
    const m = TIME_STRING_RE.exec(trimmed);
    if (m) {
      const hh = Number(m[1]);
      const mm = Number(m[2]);
      const ss = m[3] !== undefined ? Number(m[3]) : 0;
      if (hh > 23 || mm > 59 || ss > 59) return Number.NaN;
      // 1970-01-01 UTC anchor — same date for every time-string, so the
      // resulting ms values differ only by time-of-day.
      return Date.UTC(1970, 0, 1, hh, mm, ss);
    }
    const ms = Date.parse(trimmed);
    return ms;
  }
  return Number.NaN;
}

function isStringPair(v: FilterLeafValue): v is readonly [string | Date | null, string | Date | null] {
  return Array.isArray(v) && v.length === 2;
}

function isNumberPair(v: FilterLeafValue): v is readonly [number | null, number | null] {
  return Array.isArray(v) && v.length === 2;
}

function emptyForText(v: FilterLeafValue): boolean {
  return v == null || (typeof v === 'string' && v.length === 0);
}

function emptyForNumber(v: FilterLeafValue): boolean {
  if (v == null) return true;
  if (typeof v === 'number') return Number.isNaN(v);
  if (typeof v === 'string') return v.trim() === '';
  return false;
}

function emptyForRangeNumber(v: FilterLeafValue): boolean {
  if (!isNumberPair(v)) return true;
  const [a, b] = v;
  if (a == null || b == null) return true;
  if (typeof a === 'number' && Number.isNaN(a)) return true;
  if (typeof b === 'number' && Number.isNaN(b)) return true;
  return false;
}

function emptyForRangeDate(v: FilterLeafValue): boolean {
  if (!isStringPair(v)) return true;
  const [a, b] = v;
  if (a == null || b == null) return true;
  const av = toComparableDateMs(a);
  const bv = toComparableDateMs(b);
  return Number.isNaN(av) || Number.isNaN(bv);
}

/**
 * Universal "is this leaf value empty for any operator domain" predicate —
 * used by `is-empty` / `is-not-empty` definitions which ignore the value
 * field.
 */
function alwaysActive(_v: FilterLeafValue): boolean {
  return false;
}

/* ------------------------------------------------------------------ */
/* Text operators (case-sensitive aware)                               */
/* ------------------------------------------------------------------ */

const containsOp: OperatorDefinition = {
  key: 'contains',
  label: 'Contains',
  appliesToTypes: ['text'],
  valueInputKind: 'text',
  caseSensitive: true,
  ignoresValue: false,
  isValueEmpty: emptyForText,
  applies: (cellValue, leafValue, { caseSensitive }) => {
    const haystack = toComparableString(cellValue, caseSensitive);
    const needle = toComparableString(leafValue, caseSensitive);
    if (needle.length === 0) return true;
    return haystack.includes(needle);
  },
};

const notContainsOp: OperatorDefinition = {
  key: 'not-contains',
  label: 'Does not contain',
  appliesToTypes: ['text'],
  valueInputKind: 'text',
  caseSensitive: true,
  ignoresValue: false,
  isValueEmpty: emptyForText,
  applies: (cellValue, leafValue, { caseSensitive }) => {
    const haystack = toComparableString(cellValue, caseSensitive);
    const needle = toComparableString(leafValue, caseSensitive);
    if (needle.length === 0) return true;
    return !haystack.includes(needle);
  },
};

/**
 * `startsWith` applies to the text and number axes (the date axis was removed from `appliesToTypes`;
 * the date branch remains for direct evaluator calls).
 *
 * Per-axis coercion contract:
 *
 * - **Text axis (default branch).** Both haystack and needle coerce through
 *   `toComparableString(...)` so the `caseSensitive` flag is honored.
 *   `"".startsWith(anything)` semantics — an empty needle matches every row,
 *   preserving the existing "filter-not-yet-typed" affordance.
 *
 * - **Number axis.** The raw cell value is a JS `number` (raw accessor
 *   value, not the formatted display). Coerce via `String(cellValue)` to
 *   its digit-string form (`"25"` for `25`, `"-5"` for `-5`, `"1.5"` for
 *   `1.5`). The needle is the user-typed value coerced symmetrically.
 *   Negative-number predictability: typing `5` does NOT match `-5` because
 *   `"-5".startsWith("5")` is `false` (D.1.1).
 *
 * - **Date axis (reached only by a direct evaluator call, a conditional-formatting rule, `table.setGlobalFilter`, or a column with no `format.type` whose values are `Date`s; not offered on date, datetime or time columns).** The raw cell value is a JS `Date` (or value-coercible to
 *   `Date`). Coerce via `dateToLocalIsoDay(cellValue)` — derived from the
 *   `Date`'s LOCAL calendar components (matching `dateToWireString`'s
 *   `'date'` kind), NOT UTC `toISOString()` — to produce a `YYYY-MM-DD`
 *   prefix. The needle is the user-typed string verbatim — no parsing (so
 *   `"2026"`, `"2026-01"`, `"2026-01-15"` all match the appropriate prefixes
 *   monotonically). Calendar-pick path commits a full `Date` → local-day
 *   prefix equals needle → equivalent to `equals`.
 *
 * **Dispatch order** (per-axis seam): `cellValue instanceof Date` →
 * local-day prefix (`dateToLocalIsoDay`); else `typeof cellValue === 'number'`
 * → `String(cellValue)`; else text path via `toComparableString` (preserves
 * `caseSensitive`).
 */
const startsWithOp: OperatorDefinition = {
  key: 'starts-with',
  label: 'Starts with',
  // No `'date'`: not offered on date, datetime or time columns, and
  // `setFilterModel` drops such a leaf. The date branch below still answers a direct evaluator call.
  appliesToTypes: ['text', 'number'],
  valueInputKind: 'text',
  caseSensitive: true,
  ignoresValue: false,
  isValueEmpty: emptyForText,
  applies: (cellValue, leafValue, { caseSensitive, columnFormat, defaultLocale }) => {
    // Date axis: sniff `Date` instance first. ISO `YYYY-MM-DD` prefix
    // coercion; the needle is the user's typed string.
    // When a column display format is provided the needle is parsed
    // against the format's locale tokens for partial-date matching (US
    // `09` → September; DE `19` → day 19). Falls back to direct ISO
    // `startsWith` when no format is provided.
    if (cellValue instanceof Date) {
      if (Number.isNaN(cellValue.getTime())) return false;
      const haystack = dateToLocalIsoDay(cellValue);
      const needle = leafValue == null ? '' : String(leafValue);
      if (needle.length === 0) return true;

      const displayFormat = resolveDateAxisDisplayFormat(columnFormat, defaultLocale);
      if (displayFormat != null) {
        const predicate = parseTypedDateNeedle(needle, displayFormat);
        // Garbage input (no digits, no format match) — zero rows.
        if (predicate == null) return false;
        // ISO-shape bypass — direct prefix match.
        if (predicate.isoShapeBypass) {
          return haystack.startsWith(predicate.iso ?? '');
        }
        return applyTypedDatePredicate(haystack, predicate);
      }
      // Fallback: no column format declared → direct ISO `startsWith`.
      return haystack.startsWith(needle);
    }
    // Number axis: `String(n)` for both sides. `caseSensitive` is
    // meaningless for digit strings but harmless to honor.
    if (typeof cellValue === 'number') {
      if (Number.isNaN(cellValue)) return false;
      const haystack = String(cellValue);
      const needle = leafValue == null ? '' : String(leafValue);
      if (needle.length === 0) return true;
      return haystack.startsWith(needle);
    }
    // Text axis (default — preserves existing behavior).
    const haystack = toComparableString(cellValue, caseSensitive);
    const needle = toComparableString(leafValue, caseSensitive);
    if (needle.length === 0) return true;
    return haystack.startsWith(needle);
  },
};

const endsWithOp: OperatorDefinition = {
  key: 'ends-with',
  label: 'Ends with',
  appliesToTypes: ['text'],
  valueInputKind: 'text',
  caseSensitive: true,
  ignoresValue: false,
  isValueEmpty: emptyForText,
  applies: (cellValue, leafValue, { caseSensitive }) => {
    const haystack = toComparableString(cellValue, caseSensitive);
    const needle = toComparableString(leafValue, caseSensitive);
    if (needle.length === 0) return true;
    return haystack.endsWith(needle);
  },
};

/* ------------------------------------------------------------------ */
/* Shared equality operators (text + number + date + boolean)          */
/* ------------------------------------------------------------------ */

const equalsOp: OperatorDefinition = {
  key: 'equals',
  label: 'Equals',
  appliesToTypes: ['text', 'number', 'date', 'boolean'],
  valueInputKind: 'text', // The UI dispatcher chooses the input via column type.
  caseSensitive: true,
  ignoresValue: false,
  isValueEmpty: (leafValue) => {
    if (typeof leafValue === 'boolean') return false;
    if (typeof leafValue === 'number') return Number.isNaN(leafValue);
    if (leafValue instanceof Date) return Number.isNaN(leafValue.getTime());
    return emptyForText(leafValue);
  },
  applies: (cellValue, leafValue, { caseSensitive, columnFormat, defaultLocale }) => {
    // Date-axis format-aware branch.
    // When the cell is a `Date` AND the leaf is a typed string AND the
    // column declares a date-like display format, parse the leaf against
    // the format's locale tokens. Partial typed input
    // produces `false` (only full year + month + day matches). The
    // ISO-shape bypass keeps direct ISO matching across all locales.
    if (cellValue instanceof Date && typeof leafValue === 'string') {
      if (Number.isNaN(cellValue.getTime())) return false;
      const displayFormat = resolveDateAxisDisplayFormat(columnFormat, defaultLocale);
      if (displayFormat != null) {
        const haystack = dateToLocalIsoDay(cellValue);
        const predicate = parseTypedDateNeedle(leafValue, displayFormat);
        if (predicate == null) return false; // garbage input — no match.
        if (predicate.isoShapeBypass) {
          // ISO-shape leaf — match exactly when the bypass string is the
          // full ISO date (`YYYY-MM-DD`). Year-only / year-month prefixes
          // are partial under `equals` semantics → false.
          const iso = predicate.iso ?? '';
          return iso.length === 10 && haystack === iso;
        }
        // Partial typed input → equality requires ALL three components.
        if (predicate.year != null && predicate.month != null && predicate.day != null) {
          return applyTypedDatePredicate(haystack, predicate);
        }
        return false;
      }
      // No column format → fall through to the existing dispatch (ISO-shape
      // sniff + `toComparableDateMs`).
    }
    // Boolean dispatch.
    if (typeof leafValue === 'boolean') {
      if (cellValue == null) return false;
      // Coerce common boolean string forms.
      if (typeof cellValue === 'boolean') return cellValue === leafValue;
      if (typeof cellValue === 'number') {
        return (cellValue !== 0) === leafValue;
      }
      if (typeof cellValue === 'string') {
        const s = cellValue.trim().toLowerCase();
        const truthy = s === 'true' || s === '1' || s === 'yes';
        const falsy = s === 'false' || s === '0' || s === 'no' || s === '';
        if (truthy) return leafValue === true;
        if (falsy) return leafValue === false;
        return false;
      }
      return false;
    }
    // Numeric dispatch.
    if (typeof leafValue === 'number') {
      const a = toComparableNumber(cellValue);
      if (Number.isNaN(a) || Number.isNaN(leafValue)) return false;
      return a === leafValue;
    }
    // Date dispatch (Date instance).
    if (leafValue instanceof Date) {
      const a = toComparableDateMs(cellValue);
      const b = leafValue.getTime();
      if (Number.isNaN(a) || Number.isNaN(b)) return false;
      return a === b;
    }
    // Text dispatch (string or null).
    const lvStr = leafValue == null ? '' : String(leafValue);
    // Bare-time-string dispatch (e.g. leaf `'09:15'` against a numeric ms
    // cell value). Project BOTH sides onto the 1970-01-01 UTC time-of-day
    // anchor so the comparison is commensurate. Without this, the picker
    // commits `'HH:mm'` for `meta.format.type === 'time'` columns but the
    // row cell is a ms-timestamp number; text-compare would silently fail.
    if (isBareTimeString(lvStr)) {
      const a = toTimeOfDayMs(cellValue);
      const b = toTimeOfDayMs(lvStr);
      if (!Number.isNaN(a) && !Number.isNaN(b)) return a === b;
      return false;
    }
    // If the leaf value looks like an ISO date string, prefer date comparison
    // regardless of the cell-value type — `toComparableDateMs` handles Date
    // instances, ISO strings, and numeric timestamps (the canonical GridForge
    // storage shape for date columns; see demo data: `birthDate: new
    // Date(...).getTime()`). Falls back to text compare only if leafValue
    // is NOT ISO-shaped.
    if (/^\d{4}-\d{2}-\d{2}/.test(lvStr)) {
      const a = toComparableDateMs(cellValue);
      const b = toComparableDateMs(lvStr);
      if (!Number.isNaN(a) && !Number.isNaN(b)) return a === b;
    }
    const haystack = toComparableString(cellValue, caseSensitive);
    const needle = toComparableString(lvStr, caseSensitive);
    return haystack === needle;
  },
};

const notEqualsOp: OperatorDefinition = {
  key: 'not-equals',
  label: 'Does not equal',
  appliesToTypes: ['text', 'number', 'date', 'boolean'],
  valueInputKind: 'text',
  caseSensitive: true,
  ignoresValue: false,
  isValueEmpty: equalsOp.isValueEmpty,
  applies: (cellValue, leafValue, opts) =>
    !equalsOp.applies(cellValue, leafValue, opts),
};

/* ------------------------------------------------------------------ */
/* Numeric operators                                                   */
/* ------------------------------------------------------------------ */

const gtOp: OperatorDefinition = {
  key: 'gt',
  label: 'Greater than',
  appliesToTypes: ['number'],
  valueInputKind: 'number',
  caseSensitive: false,
  ignoresValue: false,
  isValueEmpty: emptyForNumber,
  applies: (cellValue, leafValue) => {
    const a = toComparableNumber(cellValue);
    const b = toComparableNumber(leafValue);
    if (Number.isNaN(a) || Number.isNaN(b)) return false;
    return a > b;
  },
};

const gteOp: OperatorDefinition = {
  key: 'gte',
  label: 'Greater than or equal to',
  appliesToTypes: ['number'],
  valueInputKind: 'number',
  caseSensitive: false,
  ignoresValue: false,
  isValueEmpty: emptyForNumber,
  applies: (cellValue, leafValue) => {
    const a = toComparableNumber(cellValue);
    const b = toComparableNumber(leafValue);
    if (Number.isNaN(a) || Number.isNaN(b)) return false;
    return a >= b;
  },
};

const ltOp: OperatorDefinition = {
  key: 'lt',
  label: 'Less than',
  appliesToTypes: ['number'],
  valueInputKind: 'number',
  caseSensitive: false,
  ignoresValue: false,
  isValueEmpty: emptyForNumber,
  applies: (cellValue, leafValue) => {
    const a = toComparableNumber(cellValue);
    const b = toComparableNumber(leafValue);
    if (Number.isNaN(a) || Number.isNaN(b)) return false;
    return a < b;
  },
};

const lteOp: OperatorDefinition = {
  key: 'lte',
  label: 'Less than or equal to',
  appliesToTypes: ['number'],
  valueInputKind: 'number',
  caseSensitive: false,
  ignoresValue: false,
  isValueEmpty: emptyForNumber,
  applies: (cellValue, leafValue) => {
    const a = toComparableNumber(cellValue);
    const b = toComparableNumber(leafValue);
    if (Number.isNaN(a) || Number.isNaN(b)) return false;
    return a <= b;
  },
};

const betweenOp: OperatorDefinition = {
  key: 'between',
  label: 'Between',
  appliesToTypes: ['number', 'date'],
  valueInputKind: 'range-number',
  caseSensitive: false,
  ignoresValue: false,
  isValueEmpty: (leafValue) => {
    if (isNumberPair(leafValue)) return emptyForRangeNumber(leafValue);
    if (isStringPair(leafValue)) return emptyForRangeDate(leafValue);
    return true;
  },
  applies: (cellValue, leafValue) => {
    if (!Array.isArray(leafValue) || leafValue.length !== 2) return false;
    const [rawA, rawB] = leafValue as readonly [unknown, unknown];
    // Time-of-day axis: when EITHER bound is a bare 'HH:mm' string,
    // project both bounds AND the cell value onto the 1970-01-01 UTC
    // anchor. Handles ms-timestamp cell columns with picker-committed
    // 'HH:mm' bounds.
    if (isBareTimeString(rawA) || isBareTimeString(rawB)) {
      const tA = toTimeOfDayMs(rawA);
      const tB = toTimeOfDayMs(rawB);
      if (Number.isNaN(tA) || Number.isNaN(tB)) return false;
      const cell = toTimeOfDayMs(cellValue);
      if (Number.isNaN(cell)) return false;
      const lo = Math.min(tA, tB);
      const hi = Math.max(tA, tB);
      return cell >= lo && cell <= hi;
    }
    // Try numeric pair first; if both convert cleanly, use numeric semantics.
    const nA = toComparableNumber(rawA);
    const nB = toComparableNumber(rawB);
    if (!Number.isNaN(nA) && !Number.isNaN(nB) &&
        // Prefer date interpretation when raw values are Date instances or ISO strings.
        !(rawA instanceof Date) && !(rawB instanceof Date) &&
        !(typeof rawA === 'string' && /^\d{4}-\d{2}-\d{2}/.test(rawA)) &&
        !(typeof rawB === 'string' && /^\d{4}-\d{2}-\d{2}/.test(rawB))) {
      const cell = toComparableNumber(cellValue);
      if (Number.isNaN(cell)) return false;
      const lo = Math.min(nA, nB);
      const hi = Math.max(nA, nB);
      return cell >= lo && cell <= hi;
    }
    // Date pair path.
    const dA = toComparableDateMs(rawA);
    const dB = toComparableDateMs(rawB);
    if (Number.isNaN(dA) || Number.isNaN(dB)) return false;
    const cell = toComparableDateMs(cellValue);
    if (Number.isNaN(cell)) return false;
    const lo = Math.min(dA, dB);
    const hi = Math.max(dA, dB);
    return cell >= lo && cell <= hi;
  },
};

/* ------------------------------------------------------------------ */
/* Date operators                                                      */
/* ------------------------------------------------------------------ */

const beforeOp: OperatorDefinition = {
  key: 'before',
  label: 'Before',
  appliesToTypes: ['date'],
  valueInputKind: 'date',
  caseSensitive: false,
  ignoresValue: false,
  isValueEmpty: (leafValue) => {
    if (leafValue == null) return true;
    if (leafValue instanceof Date) return Number.isNaN(leafValue.getTime());
    if (typeof leafValue === 'string') return leafValue.trim() === '';
    return false;
  },
  applies: (cellValue, leafValue) => {
    // Time-of-day axis: when leaf is a bare 'HH:mm' string, project the
    // cell value to the same 1970-01-01 anchor (handles cell ms timestamps
    // for `meta.format.type === 'time'` columns).
    if (isBareTimeString(leafValue)) {
      const a = toTimeOfDayMs(cellValue);
      const b = toTimeOfDayMs(leafValue);
      if (Number.isNaN(a) || Number.isNaN(b)) return false;
      return a < b;
    }
    const a = toComparableDateMs(cellValue);
    const b = toComparableDateMs(leafValue as unknown);
    if (Number.isNaN(a) || Number.isNaN(b)) return false;
    return a < b;
  },
};

const afterOp: OperatorDefinition = {
  key: 'after',
  label: 'After',
  appliesToTypes: ['date'],
  valueInputKind: 'date',
  caseSensitive: false,
  ignoresValue: false,
  isValueEmpty: beforeOp.isValueEmpty,
  applies: (cellValue, leafValue) => {
    // Same time-of-day projection as `before` when the leaf is bare time.
    if (isBareTimeString(leafValue)) {
      const a = toTimeOfDayMs(cellValue);
      const b = toTimeOfDayMs(leafValue);
      if (Number.isNaN(a) || Number.isNaN(b)) return false;
      return a > b;
    }
    const a = toComparableDateMs(cellValue);
    const b = toComparableDateMs(leafValue as unknown);
    if (Number.isNaN(a) || Number.isNaN(b)) return false;
    return a > b;
  },
};

/* ------------------------------------------------------------------ */
/* Universal empty-axis operators                                      */
/* ------------------------------------------------------------------ */

function cellIsEmpty(cellValue: unknown): boolean {
  if (cellValue == null) return true;
  if (typeof cellValue === 'string') return cellValue.length === 0;
  if (typeof cellValue === 'number') return Number.isNaN(cellValue);
  if (cellValue instanceof Date) return Number.isNaN(cellValue.getTime());
  return false;
}

const isEmptyOp: OperatorDefinition = {
  key: 'is-empty',
  label: 'Is empty',
  appliesToTypes: ['universal'],
  valueInputKind: 'none',
  caseSensitive: false,
  ignoresValue: true,
  isValueEmpty: alwaysActive,
  applies: (cellValue) => cellIsEmpty(cellValue),
};

const isNotEmptyOp: OperatorDefinition = {
  key: 'is-not-empty',
  label: 'Is not empty',
  appliesToTypes: ['universal'],
  valueInputKind: 'none',
  caseSensitive: false,
  ignoresValue: true,
  isValueEmpty: alwaysActive,
  applies: (cellValue) => !cellIsEmpty(cellValue),
};

/* ------------------------------------------------------------------ */
/* Registration                                                        */
/* ------------------------------------------------------------------ */

const BUILTINS: readonly OperatorDefinition[] = [
  // text
  containsOp,
  notContainsOp,
  startsWithOp,
  endsWithOp,
  // shared equality
  equalsOp,
  notEqualsOp,
  // number
  gtOp,
  gteOp,
  ltOp,
  lteOp,
  // between (number + date)
  betweenOp,
  // date
  beforeOp,
  afterOp,
  // universal empty-axis
  isEmptyOp,
  isNotEmptyOp,
];

let __registered = false;

/**
 * Registers every built-in into the registry. Called once at module load.
 * Idempotent — subsequent calls are no-ops (guards re-registration during
 * test resets).
 */
export function registerBuiltinOperators(): void {
  if (__registered) return;
  for (const op of BUILTINS) {
    defineOperator(op);
  }
  __registered = true;
}

/** Internal — for tests that want to re-register after a clear. */
export function __unsetBuiltinsRegisteredFlagForTests(): void {
  __registered = false;
}

// Side-effect registration at module load. Importing from
// `@gridforge/core/filtering` (or transitively via the package barrel)
// ensures the registry is populated before any consumer code runs.
registerBuiltinOperators();
