import type { CellType, CellTypeMeta, FormatContext } from '@gridforge/core';
import { formatValue } from '@gridforge/core';
import { parseValue } from '@gridforge/core';

export function valuesEqual(a: any, b: any): boolean {
  if (a === b) return true;
  if (a == null && b == null) return true;
  if (a == null || b == null) return false;
  if (typeof a === 'number' && typeof b === 'number') return a === b;
  const na = Number(a);
  const nb = Number(b);
  if (!Number.isNaN(na) && !Number.isNaN(nb)) return na === nb;
  return String(a) === String(b);
}

type FormatterFn = (value: any) => string;
type ParserFn = (value: string) => any;

// `Number.prototype.toLocaleString()` constructs an Intl.NumberFormat per
// call (~0.5ms); one shared instance formats identically.
const defaultNumberFormat = new Intl.NumberFormat();

const defaultFormatters: Record<CellType, FormatterFn> = {
  text: (value) => (value == null ? '' : String(value)),
  number: (value) =>
    value == null || value === '' ? '' : defaultNumberFormat.format(Number(value)),
  currency: (value) =>
    value == null || value === '' ? '' : defaultNumberFormat.format(Number(value)),
};

const defaultParsers: Record<CellType, ParserFn> = {
  text: (value) => {
    const s = value?.trim() ?? '';
    return s === '' ? null : s;
  },
  number: (value) => parseValue(value, 'number'),
  currency: (value) => parseValue(value, 'currency'),
};

export function getCellTypeForColumn(
  column: { meta?: CellTypeMeta } | undefined,
  value?: any
): CellType {
  const meta = (column as any)?.meta;
  if (meta?.cellType) return meta.cellType;
  if (value != null && typeof value === 'number') return 'number';
  return 'text';
}

/** How many rows `getCellTypeSample` reads before it gives up looking for a non-empty value. */
const CELL_TYPE_SAMPLE_LIMIT = 1000;

/**
 * The value that types an empty cell of a column with no `meta.cellType` / `format.type`: pass the
 * result where the cell value would type the column. The column's first non-empty value decides
 * (read from the data, the first `CELL_TYPE_SAMPLE_LIMIT` rows), so a cleared or stored-`null` cell
 * of a number column stays a number cell. When the data holds nothing to go by (every
 * number was cleared), `numericColumns`, a set the grid keeps per instance, remembers the column
 * ids that showed a number. An empty cell of a column with a numeric `format.type` types as a number.
 * Any other value, and any other declared column, comes back unchanged.
 */
export function getCellTypeSample(
  column: { meta?: CellTypeMeta } | undefined,
  value: unknown,
  columnId: string,
  rowCount: number,
  getValue: (rowIndex: number) => unknown,
  numericColumns?: Set<string>
): unknown {
  const meta = column?.meta;
  // An app's own `format.parse` reads the text itself, so the cell is not typed for it (the number
  // letter filter would strip `1h30` to `130` before the parser sees it).
  if (meta?.cellType || meta?.format?.parse) return value;
  const type = meta?.format?.type;
  if (type) {
    const empty = value == null || value === '';
    return empty && (type === 'number' || type === 'currency' || type === 'percent') ? 0 : value;
  }
  if (value != null && value !== '') {
    if (typeof value === 'number') numericColumns?.add(columnId);
    return value;
  }
  const end = Math.min(rowCount, CELL_TYPE_SAMPLE_LIMIT);
  for (let i = 0; i < end; i++) {
    const other = getValue(i);
    if (other != null && other !== '') {
      if (typeof other !== 'number') return value;
      numericColumns?.add(columnId);
      return other;
    }
  }
  return numericColumns?.has(columnId) ? 0 : value;
}

/**
 * Display precedence (after preset resolution into `meta.format`):
 * `format.display` → built-in `format.type` → cellType default.
 */
export function getFormatterForColumn(
  column: { meta?: CellTypeMeta } | undefined,
  value?: any,
  defaultLocale?: string,
  ctx?: FormatContext
): FormatterFn {
  const meta = (column as any)?.meta;
  const format = meta?.format;
  if (format?.display) {
    const display = format.display;
    const baseCtx: FormatContext = {
      ...ctx,
      locale: ctx?.locale ?? defaultLocale ?? format.locale,
    };
    return (v: any) => display(v, baseCtx);
  }
  if (format?.type) {
    return (v: any) =>
      formatValue(v, {
        ...format,
        defaultLocale,
      });
  }
  return defaultFormatters[getCellTypeForColumn(column, value)];
}

/**
 * Parse precedence (after preset resolution into `meta.format`):
 * `format.parse` → built-in `format.type` → cellType default.
 */
export function getParserForColumn(
  column: { meta?: CellTypeMeta } | undefined,
  value?: any,
  defaultLocale?: string,
  ctx?: FormatContext
): ParserFn {
  const meta = (column as any)?.meta;
  const format = meta?.format;
  if (format?.parse) {
    const parse = format.parse;
    const baseCtx: FormatContext = {
      ...ctx,
      locale: ctx?.locale ?? defaultLocale ?? format.locale,
    };
    return (input: string) => parse(input, baseCtx);
  }
  if (format?.type) {
    return (input: string) =>
      parseValue(input, format.type!, {
        locale: format.locale ?? defaultLocale,
        // `time` columns need the cell's existing date part — a time-of-day
        // string has none of its own. Every caller already has this value.
        currentValue: value,
      }) as any;
  }
  return defaultParsers[getCellTypeForColumn(column, value)];
}
