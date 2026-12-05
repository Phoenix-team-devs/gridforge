/**
 * The 12 calendar locales, moved verbatim from `DatePickerPrimitive.tsx`.
 * Eager and library-free: the loader registers these objects with `react-datepicker` when the
 * calendar module arrives, and the shell input formats with the same objects before that, so the
 * text is identical by construction.
 */
import { enUS, enGB, de, fr, es, it, nl, ptBR, tr, ja, zhCN, ru } from 'date-fns/locale';
import type { Locale } from 'date-fns';

export const DATE_PICKER_LOCALE_ENTRIES = [
  ['en-US', enUS],
  ['en-GB', enGB],
  ['de-DE', de],
  ['fr-FR', fr],
  ['es-ES', es],
  ['it-IT', it],
  ['nl-NL', nl],
  ['pt-BR', ptBR],
  ['tr-TR', tr],
  ['ja-JP', ja],
  ['zh-CN', zhCN],
  ['ru-RU', ru],
] as const;

export const CALENDAR_LOCALE_TABLE: Readonly<Record<string, Locale>> = Object.fromEntries(
  DATE_PICKER_LOCALE_ENTRIES
);
