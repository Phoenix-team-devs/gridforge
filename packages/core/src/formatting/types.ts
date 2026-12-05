/**
 * Column and cell formatting types.
 * Extensible: add new union members (e.g. 'duration') for future format types.
 */
export type FormatType =
  | 'number'
  | 'currency'
  | 'percent'
  | 'date'
  | 'datetime'
  | 'time'
  | 'boolean';

export type DateStyle = 'short' | 'medium' | 'long' | 'full';
export type TimeStyle = 'short' | 'medium' | 'long';

/** Intl hour cycle for date/time formatting (`Intl.DateTimeFormat` `hourCycle`). */
export type HourCycle = 'h11' | 'h12' | 'h23' | 'h24';

/**
 * Optional context passed to custom `format.display` / `format.parse` hooks.
 * Call sites pass whatever slice they have (row may be omitted in export-only paths).
 */
export interface FormatContext {
  rowIndex?: number;
  columnId?: string;
  row?: unknown;
  column?: unknown;
  locale?: string;
}

/**
 * Format definition for a column. All options are optional and supplied by the consumer.
 * Locale defaults from `config.formatting.defaultLocale` when omitted.
 * Currency defaults to `USD` for `type: 'currency'` when omitted.
 *
 * Custom display/parse live on the same object as built-in `type` and options.
 * When `formatPreset` is set on column meta, preset-resolved display/parse take precedence
 * (applied during preset resolution).
 */
export interface ColumnFormat {
  type?: FormatType;
  /** BCP 47 locale (e.g. 'en-US', 'fa-IR'). Inherited from config.formatting.defaultLocale when not set. */
  locale?: string;
  /** ISO 4217 currency code (e.g. 'USD', 'EUR'). Optional; defaults to `USD` for `type: 'currency'`. */
  currency?: string;
  /** Decimal places for number/currency. */
  precision?: number;
  /** For date and datetime. */
  dateStyle?: DateStyle;
  /** For datetime and time. */
  timeStyle?: TimeStyle;
  /**
   * When set without `hourCycle`, selects a default cycle: `true` → `h12`, `false` → `h23`.
   * When neither `hour12` nor `hourCycle` is set, the locale controls 12h vs 24h output.
   * If both `hour12` and `hourCycle` are set, `hourCycle` wins for Intl options.
   */
  hour12?: boolean;
  /**
   * Advanced hour cycle override for `datetime` and `time`. Passed to `Intl.DateTimeFormat`.
   * When set, it takes precedence over `hour12` for the final Intl option object.
   */
  hourCycle?: HourCycle;
  /** Custom display string for the stored value (overrides built-in `type` when no preset). */
  display?: (value: unknown, ctx: FormatContext) => string;
  /** Custom parse from edited/pasted text (overrides built-in `type` parser when no preset). */
  parse?: (input: string, ctx: FormatContext) => unknown;
}

/**
 * Options passed to formatValue when resolving locale from column + config.
 */
export interface FormatValueOptions extends ColumnFormat {
  /** Fallback locale from config.formatting.defaultLocale when column format has no locale. */
  defaultLocale?: string;
}
