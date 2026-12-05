import type { GridColumn, GridConfig, GridTheme } from '@gridforge/react-core';
import type { CellExportStyle, CellAlignment, ExportCellType } from '../types';
import { resolveCurrencyFractionDigits } from '@gridforge/core';
import type { ColumnFormat, FormatType } from '@gridforge/core';

/**
 * Build Excel number format pattern from column format (number/currency/percent).
 */
function getExcelNumberFormatFromColumnFormat(format: ColumnFormat): string {
  if (format.type === 'percent') {
    const precision = format.precision ?? 0;
    if (precision === 0) return '0%';
    const decimals = '0'.repeat(precision);
    return `0.${decimals}%`;
  }
  // A currency with no explicit `precision` follows its own convention (JPY 0, USD 2, BHD 3),
  // matching what the grid displays. Excel's format is a pattern string, so the count has to
  // be resolved rather than delegated.
  const precision =
    format.precision ??
    (format.type === 'currency'
      ? resolveCurrencyFractionDigits(format.currency ?? 'USD', format.locale)
      : 0);
  if (precision === 0) return '#,##0';
  const decimals = '0'.repeat(precision);
  return `#,##0.${decimals}`;
}

/**
 * Extract cell style from column configuration.
 * Uses column.meta.format when present; falls back to cellType for backward compatibility.
 */
export function extractCellStyle(
  column: GridColumn<any>,
  config?: GridConfig<any>
): CellExportStyle {
  const meta = (column.meta as any) ?? undefined;
  const format = meta?.format as ColumnFormat | undefined;
  const cellType = meta?.cellType as ExportCellType | undefined;

  const alignment =
    format?.type != null
      ? getAlignmentFromFormatType(format.type)
      : getAlignmentFromCellType(cellType);

  const style: CellExportStyle = {
    alignment,
  };

  // Extract from config styles if available
  if (config?.styles?.cell) {
    const cellStyles = config.styles.cell;

    if (cellStyles.backgroundColor) {
      style.backgroundColor = String(cellStyles.backgroundColor);
    }
    if (cellStyles.color) {
      style.textColor = String(cellStyles.color);
    }
    if (cellStyles.fontWeight) {
      style.fontWeight = cellStyles.fontWeight === 'bold' ? 'bold' : 'normal';
    }
    if (cellStyles.fontSize) {
      style.fontSize =
        typeof cellStyles.fontSize === 'number'
          ? cellStyles.fontSize
          : parseInt(String(cellStyles.fontSize), 10);
    }
    if (cellStyles.textAlign) {
      style.alignment = cellStyles.textAlign as CellAlignment;
    }
  }

  // Apply number/date format: prefer column format, then cellType
  if (format && format.type) {
    if (format.type === 'number' || format.type === 'currency' || format.type === 'percent') {
      style.numberFormat = getExcelNumberFormatFromColumnFormat(format);
    } else if (format.type === 'date' || format.type === 'datetime') {
      style.numberFormat = format.type === 'datetime' ? 'yyyy-mm-dd hh:mm' : 'yyyy-mm-dd';
    }
  } else {
    if (cellType === 'currency') {
      style.numberFormat = '#,##0.00';
    } else if (cellType === 'number') {
      style.numberFormat = '#,##0';
    }
  }

  return style;
}

/**
 * Extract header style from configuration
 * @param config The grid configuration
 * @returns Cell export style for headers
 */
export function extractHeaderStyle(config?: GridConfig<any>): CellExportStyle {
  const style: CellExportStyle = {
    fontWeight: 'bold',
    alignment: 'center',
  };

  // Extract from theme if available
  if (config?.theme && typeof config.theme === 'object') {
    const theme = config.theme as GridTheme;
    if (theme.colors?.headerBackground) {
      style.backgroundColor = theme.colors.headerBackground;
    }
    if (theme.colors?.headerText) {
      style.textColor = theme.colors.headerText;
    }
  }

  // Extract from config styles if available
  if (config?.styles?.header) {
    const headerStyles = config.styles.header;

    if (headerStyles.backgroundColor) {
      style.backgroundColor = String(headerStyles.backgroundColor);
    }
    if (headerStyles.color) {
      style.textColor = String(headerStyles.color);
    }
    if (headerStyles.fontWeight) {
      style.fontWeight = headerStyles.fontWeight === 'bold' ? 'bold' : 'normal';
    }
    if (headerStyles.fontSize) {
      style.fontSize =
        typeof headerStyles.fontSize === 'number'
          ? headerStyles.fontSize
          : parseInt(String(headerStyles.fontSize), 10);
    }
    if (headerStyles.textAlign) {
      style.alignment = headerStyles.textAlign as CellAlignment;
    }
  }

  return style;
}

/**
 * Extract column-specific style settings
 * @param column The grid column
 * @param config The grid configuration
 * @returns Column export style
 */
export function extractColumnStyle(
  column: GridColumn<any>,
  config?: GridConfig<any>
): CellExportStyle {
  return extractCellStyle(column, config);
}

/**
 * Get text alignment based on format type (number/currency/percent/date/datetime/time -> right).
 */
function getAlignmentFromFormatType(formatType: FormatType): CellAlignment {
  switch (formatType) {
    case 'number':
    case 'currency':
    case 'percent':
    case 'date':
    case 'datetime':
    case 'time':
      return 'right';
    default:
      return 'left';
  }
}

/**
 * Get text alignment based on cell type (backward compatibility).
 */
function getAlignmentFromCellType(cellType?: ExportCellType): CellAlignment {
  switch (cellType) {
    case 'number':
    case 'currency':
      return 'right';
    case 'text':
    default:
      return 'left';
  }
}

/**
 * Convert CSS color to RGB array for PDF/Excel
 * @param color CSS color string
 * @returns RGB array [r, g, b] or null if invalid
 */
export function colorToRgb(color: string): [number, number, number] | null {
  // Handle hex colors
  if (color.startsWith('#')) {
    const hex = color.slice(1);
    if (hex.length === 3) {
      const r = parseInt(hex[0] + hex[0], 16);
      const g = parseInt(hex[1] + hex[1], 16);
      const b = parseInt(hex[2] + hex[2], 16);
      return [r, g, b];
    } else if (hex.length === 6) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      return [r, g, b];
    }
  }

  // Handle rgb/rgba colors
  const rgbMatch = color.match(/rgba?\s*\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (rgbMatch) {
    return [parseInt(rgbMatch[1], 10), parseInt(rgbMatch[2], 10), parseInt(rgbMatch[3], 10)];
  }

  // Handle named colors (common ones)
  const namedColors: Record<string, [number, number, number]> = {
    white: [255, 255, 255],
    black: [0, 0, 0],
    red: [255, 0, 0],
    green: [0, 128, 0],
    blue: [0, 0, 255],
    gray: [128, 128, 128],
    grey: [128, 128, 128],
  };

  return namedColors[color.toLowerCase()] || null;
}
