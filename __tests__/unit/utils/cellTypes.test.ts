import { describe, it, expect } from 'vitest';
import {
  getFormatterForColumn,
  getParserForColumn,
  getCellTypeForColumn,
  getCellTypeSample,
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

    it('types an empty cell of an undeclared column from its data', () => {
      const sample = (value: unknown, data: unknown[], column: any = {}, memory?: Set<string>) =>
        getCellTypeSample(column, value, 'c', data.length, (i) => data[i], memory);
      expect(sample(null, [null, '', 30])).toBe(30);
      expect(sample(undefined, [30])).toBe(30);
      expect(sample('', [30])).toBe(30); // an empty string is an empty cell too
      expect(sample(null, ['a', 30])).toBeNull(); // the first non-empty value decides
      expect(sample(null, [null, null])).toBeNull(); // nothing to infer from
      expect(sample('x', [30])).toBe('x'); // a filled cell types itself
      expect(sample(null, [30], { meta: { cellType: 'text' } })).toBeNull();
      expect(sample(null, [30], { meta: { format: { type: 'date' } } })).toBeNull();
    });

    it('remembers a number column whose numbers were all cleared, per memory set', () => {
      const memory = new Set<string>();
      const sample = (value: unknown, data: unknown[], mem?: Set<string>) =>
        getCellTypeSample({}, value, 'c', data.length, (i) => data[i], mem);
      expect(sample(null, [null, null], memory)).toBeNull(); // nothing seen yet
      expect(sample(30, [30, null], memory)).toBe(30); // a number shows: remembered
      expect(sample(null, [null, null], memory)).toBe(0); // all cleared: still a number column
      expect(sample(null, [null, null], new Set())).toBeNull(); // another grid knows nothing
      expect(sample(null, [null, 'n/a'], memory)).toBeNull(); // data that says text wins
      const filled = new Set<string>();
      expect(sample(null, [null, 7], filled)).toBe(7); // data that says number fills the memory
      expect(filled.has('c')).toBe(true);
    });

    it('reads at most 1000 rows', () => {
      const data = new Array(100_000).fill(null);
      let reads = 0;
      for (let k = 0; k < 40; k++) {
        getCellTypeSample({}, null, 'c', data.length, (i) => (reads++, data[i]));
      }
      expect(reads).toBe(40 * 1000);
    });

    it('keeps no memory between calls', () => {
      const column = {} as any;
      expect(getCellTypeForColumn(column, 30)).toBe('number');
      expect(getCellTypeForColumn(column, null)).toBe('text');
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
