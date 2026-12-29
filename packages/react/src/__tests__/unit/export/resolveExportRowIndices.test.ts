/** Which rows an export writes: call option, then per-format setting, then the general one. */
import { describe, it, expect } from 'vitest';
import type { ExportConfig, ExportedRows } from '@gridforge/react-core';
import { resolveExportRowIndices } from '../../../features/export/utils/dataCollector';
import type { ExportFormat } from '../../../features/export/types';

const shown = [2, 0];
const all = [0, 1, 2];

function resolve(format: ExportFormat, exportConfig?: ExportConfig, exportedRows?: ExportedRows) {
  return resolveExportRowIndices(
    {
      config: exportConfig ? { export: exportConfig } : undefined,
      filteredRowIndices: shown,
      rowCount: 3,
    },
    { format, exportedRows }
  );
}

describe('resolveExportRowIndices', () => {
  it.each<ExportFormat>(['csv', 'excel', 'pdf'])('%s: default is the shown rows', (format) => {
    expect(resolve(format)).toEqual(shown);
    expect(resolve(format, {})).toEqual(shown);
  });

  it.each<ExportFormat>(['csv', 'excel', 'pdf'])('%s: general setting', (format) => {
    expect(resolve(format, { exportedRows: 'all' })).toEqual(all);
    expect(resolve(format, { exportedRows: 'filteredAndSorted' })).toEqual(shown);
  });

  // Excel is `xlsx` in config.
  const key = (format: ExportFormat) => (format === 'excel' ? 'xlsx' : format);

  it('a boolean opt-in sets no rows, so the general setting applies', () => {
    for (const value of [true, false]) {
      expect(resolve('excel', { exportedRows: 'all', xlsx: value })).toEqual(all);
      expect(resolve('pdf', { exportedRows: 'all', pdf: value })).toEqual(all);
    }
  });

  it.each<ExportFormat>(['csv', 'excel', 'pdf'])(
    '%s: its own format setting wins over the general one',
    (format) => {
      expect(
        resolve(format, {
          exportedRows: 'filteredAndSorted',
          [key(format)]: { exportedRows: 'all' },
        })
      ).toEqual(all);
      expect(
        resolve(format, {
          exportedRows: 'all',
          [key(format)]: { exportedRows: 'filteredAndSorted' },
        })
      ).toEqual(shown);
      // A format setting without a value falls back to the general one.
      expect(resolve(format, { exportedRows: 'all', [key(format)]: {} })).toEqual(all);
    }
  );

  it.each<ExportFormat>(['csv', 'excel', 'pdf'])(
    "%s: another format's setting is ignored",
    (format) => {
      const others = (['csv', 'excel', 'pdf'] as const).filter((f) => f !== format);
      const blocks = Object.fromEntries(
        others.map((f) => [key(f), { exportedRows: 'all' as const }])
      );
      expect(resolve(format, blocks)).toEqual(shown);
    }
  );

  it.each<ExportFormat>(['csv', 'excel', 'pdf'])(
    '%s: the call wins over both settings',
    (format) => {
      const settings: ExportConfig = {
        exportedRows: 'filteredAndSorted',
        [key(format)]: { exportedRows: 'filteredAndSorted' },
      };
      expect(resolve(format, settings, 'all')).toEqual(all);
      const allSettings: ExportConfig = {
        exportedRows: 'all',
        [key(format)]: { exportedRows: 'all' },
      };
      expect(resolve(format, allSettings, 'filteredAndSorted')).toEqual(shown);
    }
  );

  it.each(['filtered', 'All', 'visible', ''])(
    'an unknown value (%j) keeps the shown rows, at every level',
    (value) => {
      const bad = value as ExportConfig['exportedRows'];
      expect(resolve('csv', undefined, bad)).toEqual(shown);
      expect(resolve('csv', { csv: { exportedRows: bad } })).toEqual(shown);
      expect(resolve('csv', { exportedRows: bad })).toEqual(shown);
    }
  );

  it('without the grid-shown rows, every row is exported', () => {
    expect(resolveExportRowIndices({ rowCount: 3 }, { format: 'csv' })).toEqual(all);
  });
});
