import { describe, it, expect } from 'vitest';
import { extractCellStyle, extractColumnStyle } from '@gridforge/react/features/export/utils/styleExtractor';

describe('styleExtractor', () => {
  describe('extractCellStyle with column format', () => {
    it('uses meta.format for numberFormat when format is number', () => {
      const column = {
        meta: {
          format: { type: 'number', precision: 2 },
          cellType: 'number',
        },
      } as any;
      const style = extractCellStyle(column, undefined);
      expect(style.numberFormat).toBe('#,##0.00');
      expect(style.alignment).toBe('right');
    });

    it('uses meta.format for numberFormat when format is currency', () => {
      const column = {
        meta: {
          format: { type: 'currency', currency: 'EUR', precision: 2 },
        },
      } as any;
      const style = extractCellStyle(column, undefined);
      expect(style.numberFormat).toBe('#,##0.00');
      expect(style.alignment).toBe('right');
    });

    it('uses meta.format for number with precision 0', () => {
      const column = {
        meta: { format: { type: 'number', precision: 0 } },
      } as any;
      const style = extractCellStyle(column, undefined);
      expect(style.numberFormat).toBe('#,##0');
    });

    it('sets numberFormat for date and datetime format', () => {
      const dateCol = { meta: { format: { type: 'date' } } } as any;
      const datetimeCol = { meta: { format: { type: 'datetime' } } } as any;
      expect(extractCellStyle(dateCol).numberFormat).toBe('yyyy-mm-dd');
      expect(extractCellStyle(datetimeCol).numberFormat).toBe('yyyy-mm-dd hh:mm');
    });

    it('uses meta.format for percent (alignment and numberFormat)', () => {
      const column = { meta: { format: { type: 'percent', precision: 2 } } } as any;
      const style = extractCellStyle(column, undefined);
      expect(style.numberFormat).toBe('0.00%');
      expect(style.alignment).toBe('right');
    });
  });

  describe('extractCellStyle backward compatibility (cellType only)', () => {
    it('uses cellType when format is not set', () => {
      const column = { meta: { cellType: 'currency' } } as any;
      const style = extractCellStyle(column, undefined);
      expect(style.numberFormat).toBe('#,##0.00');
      expect(style.alignment).toBe('right');
    });

    it('uses cellType number when format is not set', () => {
      const column = { meta: { cellType: 'number' } } as any;
      const style = extractCellStyle(column, undefined);
      expect(style.numberFormat).toBe('#,##0');
    });

    it('returns left alignment for text', () => {
      const column = { meta: { cellType: 'text' } } as any;
      const style = extractCellStyle(column, undefined);
      expect(style.alignment).toBe('left');
    });
  });

  describe('extractColumnStyle', () => {
    it('returns same as extractCellStyle for column', () => {
      const column = { meta: { format: { type: 'number', precision: 0 } } } as any;
      expect(extractColumnStyle(column)).toEqual(extractCellStyle(column));
    });
  });

  // The display path follows each currency's convention when
  // `precision` is unset; this path still forced 2, so a JPY column showed ¥50,000 on screen
  // and 50,000.00 in the exported workbook.
  describe('unset currency precision follows the convention', () => {
    const styleFor = (format: Record<string, unknown>) =>
      extractCellStyle({ meta: { format } } as any, undefined).numberFormat;

    it.each([
      ['JPY', '#,##0'],
      ['KRW', '#,##0'],
      ['USD', '#,##0.00'],
      ['EUR', '#,##0.00'],
      ['BHD', '#,##0.000'],
    ])('%s with precision unset exports as %s', (currency, expected) => {
      expect(styleFor({ type: 'currency', currency, locale: 'en-US' })).toBe(expected);
    });

    it('defaults to USD when no currency is given, matching the formatter', () => {
      expect(styleFor({ type: 'currency', locale: 'en-US' })).toBe('#,##0.00');
    });

    it('still lets an explicit precision win in both directions', () => {
      expect(styleFor({ type: 'currency', currency: 'JPY', locale: 'en-US', precision: 2 })).toBe(
        '#,##0.00'
      );
      expect(styleFor({ type: 'currency', currency: 'USD', locale: 'en-US', precision: 0 })).toBe(
        '#,##0'
      );
    });

    it('leaves the number and percent defaults alone', () => {
      expect(styleFor({ type: 'number' })).toBe('#,##0');
      expect(styleFor({ type: 'percent' })).toBe('0%');
    });
  });
});
