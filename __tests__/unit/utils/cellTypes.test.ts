import { describe, it, expect } from 'vitest';
import {
  getFormatterForColumn,
  getParserForColumn,
  getCellTypeForColumn,
  valuesEqual,
} from '@gridforge/react-core';
import { formatValue } from '@gridforge/core';

describe('cellTypes', () => {
  describe('getFormatterForColumn', () => {
    it('uses meta.format when present', () => {
      const column = { meta: { format: { type: 'number', precision: 2, locale: 'en-US' } } } as any;
      const formatter = getFormatterForColumn(column, undefined, undefined);
      expect(formatter(1234.5)).toBe(formatValue(1234.5, { type: 'number', precision: 2, locale: 'en-US' }));
    });

    it('uses defaultLocale when column format has no locale', () => {
      const column = { meta: { format: { type: 'number', precision: 0 } } } as any;
      const formatter = getFormatterForColumn(column, undefined, 'de-DE');
      const out = formatter(1000);
      expect(out).toMatch(/1[.,]000/);
    });

    it('uses meta.format.display override when both format.type and display exist', () => {
      const customFormatter = (v: number) => `#${v}`;
      const column = {
        meta: {
          format: { type: 'number', display: (value: unknown) => customFormatter(Number(value)) },
        },
      } as any;
      const formatter = getFormatterForColumn(column);
      expect(formatter(42)).toBe('#42');
    });

    it('passes FormatContext to format.display', () => {
      let seen: { columnId?: string } | undefined;
      const column = {
        meta: {
          format: {
            display: (_value: unknown, ctx: { columnId?: string }) => {
              seen = ctx;
              return 'x';
            },
          },
        },
      } as any;
      const formatter = getFormatterForColumn(column, 1, 'en-US', { columnId: 'c1', rowIndex: 2 });
      formatter(1);
      expect(seen?.columnId).toBe('c1');
    });

    it('falls back to cellType when no format display/type', () => {
      const column = { meta: { cellType: 'number' } } as any;
      const formatter = getFormatterForColumn(column, 100);
      expect(formatter(100)).toMatch(/100/);
    });

    it('falls back to text when no meta', () => {
      const column = {} as any;
      const formatter = getFormatterForColumn(column, 'hello');
      expect(formatter('hello')).toBe('hello');
    });
  });

  describe('getParserForColumn', () => {
    it('empty input is null on cellType and inferred number columns; letters keep the value', () => {
      for (const parser of [
        getParserForColumn({ meta: { cellType: 'number' } } as any),
        getParserForColumn({ meta: { cellType: 'currency' } } as any),
        getParserForColumn({} as any, 5),
      ]) {
        expect(parser('')).toBeNull();
        expect(parser('  ')).toBeNull();
        expect(parser('abc')).toBeUndefined();
      }
    });

    it('types an empty cell by its own value, or by a declared numeric format; no other row is read', () => {
      const column = {} as any;
      expect(getCellTypeForColumn(column, 30)).toBe('number');
      expect(getCellTypeForColumn(column, null)).toBe('text');
      for (const type of ['number', 'currency', 'percent']) {
        const declared = { meta: { format: { type } } } as any;
        expect(getCellTypeForColumn(declared, null)).toBe('number');
        expect(getCellTypeForColumn(declared, '')).toBe('number');
      }
      expect(getCellTypeForColumn({ meta: { format: { type: 'date' } } } as any, null)).toBe(
        'text'
      );
      expect(
        getCellTypeForColumn({ meta: { format: { type: 'number', parse: () => 1 } } } as any, null)
      ).toBe('text');
    });

    it('uses meta.format when present', () => {
      const column = { meta: { format: { type: 'number' } } } as any;
      const parser = getParserForColumn(column, undefined, undefined);
      expect(parser('123')).toBe(123);
      expect(parser('')).toBeNull();
    });

    it('uses meta.format.parse override when both format.type and parse exist', () => {
      const customParser = (s: string) => s.length;
      const column = {
        meta: {
          format: { type: 'number', parse: (input: string) => customParser(input) },
        },
      } as any;
      const parser = getParserForColumn(column);
      expect(parser('hello')).toBe(5);
    });

    it('preset-style meta.format.display wins over format.type (simulated resolved column)', () => {
      const column = {
        meta: {
          format: {
            type: 'number',
            precision: 2,
            display: () => 'PRESET',
          },
        },
      } as any;
      const formatter = getFormatterForColumn(column);
      expect(formatter(123)).toBe('PRESET');
    });

    it('falls back to cellType number parser', () => {
      const column = { meta: { cellType: 'number' } } as any;
      const parser = getParserForColumn(column);
      expect(parser('42')).toBe(42);
      expect(parser('')).toBeNull();
    });

    it('parses date when format type is date', () => {
      const column = { meta: { format: { type: 'date' } } } as any;
      const parser = getParserForColumn(column);
      const result = parser('2024-03-15');
      expect(result).toBeInstanceOf(Date);
    });
  });

  describe('getCellTypeForColumn', () => {
    it('returns meta.cellType when set', () => {
      expect(getCellTypeForColumn({ meta: { cellType: 'currency' } } as any)).toBe('currency');
    });
    it('infers number from value', () => {
      expect(getCellTypeForColumn({} as any, 42)).toBe('number');
    });
    it('returns text when no meta and value not number', () => {
      expect(getCellTypeForColumn({} as any, 'x')).toBe('text');
    });
  });

  describe('valuesEqual', () => {
    it('treats null and undefined equal', () => {
      expect(valuesEqual(null, undefined)).toBe(true);
    });
    it('compares numbers', () => {
      expect(valuesEqual(1, 1)).toBe(true);
      expect(valuesEqual(1, 2)).toBe(false);
    });
    it('compares numeric strings as numbers', () => {
      expect(valuesEqual('42', 42)).toBe(true);
    });
  });
});
