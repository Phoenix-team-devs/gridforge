import type { GridDensities, GridTheme } from './types';

/**
 * Built-in 3-level density scale. All 12
 * built-in themes share this numerical scale initially; per-theme tuning is possible given
 * the type shape but not exercised. `compact` and `standard` values match
 * the legacy `spacingCompact` / `spacingStandard` exactly so existing renders are preserved.
 */
export const builtInDensities: GridDensities = {
  compact: {
    spacing: { cellPadding: '6px 10px', rowHeight: '32px', headerHeight: '32px' },
    typography: { fontSize: '13px', fontFamily: 'inherit', fontWeight: '400' },
  },
  standard: {
    spacing: { cellPadding: '8px 12px', rowHeight: '40px', headerHeight: '40px' },
    typography: { fontSize: '14px', fontFamily: 'inherit', fontWeight: '400' },
  },
  comfortable: {
    spacing: { cellPadding: '12px 16px', rowHeight: '52px', headerHeight: '52px' },
    typography: { fontSize: '15px', fontFamily: 'inherit', fontWeight: '400' },
  },
};

/**
 * Conditional-formatting tokens — light palette baseline. Used by `basic`,
 * `spreadsheet`, `compact`.
 */
const cfLightTokens = {
  warningBg: '#fff4e5',
  warningFg: '#92400e',
  warningEmphasis: '#d97706',
  errorBg: '#fee2e2',
  errorFg: '#991b1b',
  errorEmphasis: '#dc2626',
  successBg: '#d1fae5',
  successFg: '#065f46',
  successEmphasis: '#059669',
  infoBg: '#dbeafe',
  infoFg: '#1e40af',
  infoEmphasis: '#2563eb',
  neutralBg: '#f3f4f6',
  neutralFg: '#374151',
  neutralEmphasis: '#6b7280',
} as const;

/**
 * Conditional-formatting tokens — dark palette baseline. Used by `basic-dark`,
 * `spreadsheet-dark`, `compact-dark`. Dark themes flip bg / fg relative to the light palette.
 */
const cfDarkTokens = {
  warningBg: '#451a03',
  warningFg: '#fde68a',
  warningEmphasis: '#f59e0b',
  errorBg: '#450a0a',
  errorFg: '#fecaca',
  errorEmphasis: '#ef4444',
  successBg: '#022c22',
  successFg: '#a7f3d0',
  successEmphasis: '#10b981',
  infoBg: '#172554',
  infoFg: '#bfdbfe',
  infoEmphasis: '#3b82f6',
  neutralBg: '#1f2937',
  neutralFg: '#d1d5db',
  neutralEmphasis: '#9ca3af',
} as const;

/** Neutral baseline; best starting point for token overrides. */
export const basicTheme: GridTheme = {
  name: 'basic',
  colors: {
    cellBackground: '#ffffff',
    cellBackgroundZebraAlternate: '#f8fafc',
    cellBackgroundHover: '#f8fafc',
    cellBackgroundSelected: '#dbeafe',
    cellBackgroundEditing: '#ffffff',
    cellBackgroundChanged: 'rgba(250, 204, 21, 0.32)',
    cellBorder: '#e2e8f0',
    cellBorderFocus: '#2563eb',
    cellBorderRange: '#3b82f6',
    cellBorderEditing: '#059669',
    cellReadonlyBg: '#f1f5f9',
    cellRowHoverBand: '#e2e8f0',
    cellPointerHover: '#cbd5e1',
    rowBackgroundHover: '#f8fafc',
    rowBackgroundSelected: '#dbeafe',
    rowBackgroundSelectedHover: '#bfdbfe',
    selectionCheckboxAccent: '#2563eb',
    cellErrorBorder: '#dc2626',
    cellErrorText: '#b91c1c',
    headerBackground: '#f8fafc',
    headerText: '#374151',
    text: '#1f2937',
    textSecondary: '#4b5563',
    focus: '#2563eb',
    edit: '#059669',
    scrollbarTrack: '#f1f5f9',
    scrollbarThumb: '#cbd5e1',
    scrollbarThumbHover: '#94a3b8',
    cf: cfLightTokens,
  },
  densities: builtInDensities,
  defaultDensity: 'standard',
};

export const basicDarkTheme: GridTheme = {
  name: 'basic-dark',
  colors: {
    cellBackground: '#1f2937',
    cellBackgroundZebraAlternate: '#111827',
    cellBackgroundHover: '#374151',
    cellBackgroundSelected: '#1e40af',
    cellBackgroundEditing: '#1f2937',
    cellBackgroundChanged: 'rgba(250, 204, 21, 0.28)',
    cellBorder: '#374151',
    cellBorderFocus: '#60a5fa',
    cellBorderRange: '#93c5fd',
    cellBorderEditing: '#34d399',
    cellReadonlyBg: '#2a3744',
    cellRowHoverBand: '#374151',
    cellPointerHover: '#4b5563',
    rowBackgroundHover: '#374151',
    rowBackgroundSelected: '#1e3a8a',
    rowBackgroundSelectedHover: '#1d4ed8',
    selectionCheckboxAccent: '#60a5fa',
    cellErrorBorder: '#dc2626',
    cellErrorText: '#f87171',
    headerBackground: '#111827',
    headerText: '#f9fafb',
    text: '#f9fafb',
    textSecondary: '#9ca3af',
    focus: '#60a5fa',
    edit: '#34d399',
    scrollbarTrack: '#374151',
    scrollbarThumb: '#6b7280',
    scrollbarThumbHover: '#9ca3af',
    cf: cfDarkTokens,
  },
  densities: builtInDensities,
  defaultDensity: 'standard',
};

/** Spreadsheet-like selection and chrome (light): cool slate grid, cohesive blue focus/edit/range. */
export const spreadsheetTheme: GridTheme = {
  name: 'spreadsheet',
  colors: {
    cellBackground: '#ffffff',
    cellBackgroundZebraAlternate: '#eef2f7',
    cellBackgroundHover: '#e8edf4',
    cellBackgroundSelected: '#b8d9fc',
    cellBackgroundEditing: '#ffffff',
    cellBackgroundChanged: 'rgba(250, 204, 21, 0.38)',
    cellBorder: '#9ca3af',
    cellBorderFocus: '#1d4ed8',
    cellBorderRange: '#3b82f6',
    cellBorderEditing: '#1d4ed8',
    cellReadonlyBg: '#eef2f7',
    cellRowHoverBand: '#dbe4ef',
    cellPointerHover: '#c9d4e3',
    rowBackgroundHover: '#dbe4ef',
    rowBackgroundSelected: '#b8d9fc',
    rowBackgroundSelectedHover: '#93c5fd',
    selectionCheckboxAccent: '#1d4ed8',
    cellErrorBorder: '#dc2626',
    cellErrorText: '#b91c1c',
    headerBackground: '#d8e4f0',
    headerText: '#0f172a',
    text: '#0f172a',
    textSecondary: '#475569',
    focus: '#1d4ed8',
    edit: '#1d4ed8',
    scrollbarTrack: '#f1f5f9',
    scrollbarThumb: '#94a3b8',
    scrollbarThumbHover: '#64748b',
    cf: cfLightTokens,
  },
  densities: builtInDensities,
  defaultDensity: 'standard',
};

export const spreadsheetDarkTheme: GridTheme = {
  name: 'spreadsheet-dark',
  colors: {
    cellBackground: '#1e293b',
    cellBackgroundZebraAlternate: '#0f172a',
    cellBackgroundHover: '#334155',
    cellBackgroundSelected: '#1e3a8a',
    cellBackgroundEditing: '#1e293b',
    cellBackgroundChanged: 'rgba(250, 204, 21, 0.24)',
    cellBorder: '#5c6b7d',
    cellBorderFocus: '#93c5fd',
    cellBorderRange: '#60a5fa',
    cellBorderEditing: '#60a5fa',
    cellReadonlyBg: '#29384e',
    cellRowHoverBand: '#334155',
    cellPointerHover: '#5c6b7d',
    rowBackgroundHover: '#334155',
    rowBackgroundSelected: '#1e3a8a',
    rowBackgroundSelectedHover: '#1d4ed8',
    selectionCheckboxAccent: '#93c5fd',
    cellErrorBorder: '#dc2626',
    cellErrorText: '#fca5a5',
    headerBackground: '#0c1524',
    headerText: '#e2e8f0',
    text: '#f1f5f9',
    textSecondary: '#94a3b8',
    focus: '#93c5fd',
    edit: '#60a5fa',
    scrollbarTrack: '#1e293b',
    scrollbarThumb: '#64748b',
    scrollbarThumbHover: '#94a3b8',
    cf: cfDarkTokens,
  },
  densities: builtInDensities,
  defaultDensity: 'standard',
};

/** Dense rows for admin / internal tools. */
export const compactTheme: GridTheme = {
  name: 'compact',
  colors: {
    cellBackground: '#ffffff',
    cellBackgroundZebraAlternate: '#f9fafb',
    cellBackgroundHover: '#f3f4f6',
    cellBackgroundSelected: '#e0e7ff',
    cellBackgroundEditing: '#ffffff',
    cellBackgroundChanged: 'rgba(250, 204, 21, 0.3)',
    cellBorder: '#e5e7eb',
    cellBorderFocus: '#4f46e5',
    cellBorderRange: '#6366f1',
    cellBorderEditing: '#059669',
    cellReadonlyBg: '#f3f4f6',
    cellRowHoverBand: '#e5e7eb',
    cellPointerHover: '#d1d5db',
    rowBackgroundHover: '#f3f4f6',
    rowBackgroundSelected: '#e0e7ff',
    rowBackgroundSelectedHover: '#c7d2fe',
    selectionCheckboxAccent: '#4f46e5',
    cellErrorBorder: '#dc2626',
    cellErrorText: '#b91c1c',
    headerBackground: '#f3f4f6',
    headerText: '#374151',
    text: '#111827',
    textSecondary: '#4b5563',
    focus: '#4f46e5',
    edit: '#059669',
    scrollbarTrack: '#f3f4f6',
    scrollbarThumb: '#d1d5db',
    scrollbarThumbHover: '#9ca3af',
    cf: cfLightTokens,
  },
  densities: builtInDensities,
  defaultDensity: 'compact',
};

export const compactDarkTheme: GridTheme = {
  name: 'compact-dark',
  colors: {
    cellBackground: '#18181b',
    cellBackgroundZebraAlternate: '#09090b',
    cellBackgroundHover: '#27272a',
    cellBackgroundSelected: '#312e81',
    cellBackgroundEditing: '#18181b',
    cellBackgroundChanged: 'rgba(250, 204, 21, 0.22)',
    cellBorder: '#3f3f46',
    cellBorderFocus: '#a78bfa',
    cellBorderRange: '#8b5cf6',
    cellBorderEditing: '#34d399',
    cellReadonlyBg: '#232328',
    cellRowHoverBand: '#27272a',
    cellPointerHover: '#3f3f46',
    rowBackgroundHover: '#27272a',
    rowBackgroundSelected: '#312e81',
    rowBackgroundSelectedHover: '#4338ca',
    selectionCheckboxAccent: '#a78bfa',
    cellErrorBorder: '#ef4444',
    cellErrorText: '#fca5a5',
    headerBackground: '#09090b',
    headerText: '#e4e4e7',
    text: '#fafafa',
    textSecondary: '#a1a1aa',
    focus: '#a78bfa',
    edit: '#34d399',
    scrollbarTrack: '#18181b',
    scrollbarThumb: '#52525b',
    scrollbarThumbHover: '#71717a',
    cf: cfDarkTokens,
  },
  densities: builtInDensities,
  defaultDensity: 'compact',
};

/** All built-in preset keys for `config.theme` string resolution. */
export const builtInThemeIds = [
  'basic',
  'basic-dark',
  'spreadsheet',
  'spreadsheet-dark',
  'compact',
  'compact-dark',
] as const;

export type BuiltInThemeId = (typeof builtInThemeIds)[number];

export const themeMap: Record<string, GridTheme> = {
  basic: basicTheme,
  'basic-dark': basicDarkTheme,
  spreadsheet: spreadsheetTheme,
  'spreadsheet-dark': spreadsheetDarkTheme,
  compact: compactTheme,
  'compact-dark': compactDarkTheme,
};

/** Resolve a theme string to a `GridTheme`; unknown strings fall back to `basic`. */
export function resolveBuiltInTheme(themeKey: string): GridTheme {
  return themeMap[themeKey] ?? basicTheme;
}
