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
  // A declared numeric format types its empty cell as a number, so the editor filters letters in it.
  const t = meta?.format?.type;
  if (
    (value == null || value === '') &&
    !meta?.format?.parse &&
    (t === 'number' || t === 'currency' || t === 'percent')
  ) {
    return 'number';
  }
  return 'text';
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
