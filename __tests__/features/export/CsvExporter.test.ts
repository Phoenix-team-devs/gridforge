import { describe, it, expect } from 'vitest';
// Concrete exporter classes are internal — consumers
// use `gridRef.current.export()`. Tests deep-import the implementation directly.
import { CsvExporter } from '@gridforge/react/features/export';
import type { ExportData, ExportOptions } from '@gridforge/react';

// Helper function to read blob content in Node/jsdom environment
async function readBlobAsText(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
}

describe('CsvExporter', () => {
  const exporter = new CsvExporter();

  const createMockData = (overrides?: Partial<ExportData>): ExportData => ({
    columns: [
      { id: 'name', header: 'Name', alignment: 'left' },
      { id: 'amount', header: 'Amount', alignment: 'right', cellType: 'number' },
    ],
    rows: [
      {
        rowIndex: 0,
        cells: [
          { columnId: 'name', rawValue: 'Item 1', formattedValue: 'Item 1' },
          { columnId: 'amount', rawValue: 100, formattedValue: '100' },
        ],
      },
      {
        rowIndex: 1,
        cells: [
          { columnId: 'name', rawValue: 'Item 2', formattedValue: 'Item 2' },
          { columnId: 'amount', rawValue: 200, formattedValue: '200' },
        ],
      },
    ],
    metadata: {
      exportedAt: new Date(),
      totalRows: 2,
      visibleRows: 2,
      totalColumns: 2,
      visibleColumns: 2,
    },
    ...overrides,
  });

  const createMockOptions = (overrides?: Partial<ExportOptions>): ExportOptions => ({
    format: 'csv',
    ...overrides,
  });

  it('should have correct format properties', () => {
    expect(exporter.format).toBe('csv');
    expect(exporter.extension).toBe('.csv');
    expect(exporter.mimeType).toBe('text/csv;charset=utf-8');
  });

  it('should generate CSV with headers by default', async () => {
    const data = createMockData();
    const options = createMockOptions();

    const blob = await exporter.generate(data, options);
    const text = await readBlobAsText(blob);

    // Should contain headers and data (BOM may be encoded differently)
    expect(text).toContain('Name,Amount');
    expect(text).toContain('Item 1,100');
    expect(text).toContain('Item 2,200');

    // Verify order - headers should come first
    const headerIndex = text.indexOf('Name,Amount');
    const row1Index = text.indexOf('Item 1,100');
    expect(headerIndex).toBeLessThan(row1Index);
  });

  it('should exclude headers when includeHeaders is false', async () => {
    const data = createMockData();
    const options = createMockOptions({ includeHeaders: false });

    const blob = await exporter.generate(data, options);
    const text = await readBlobAsText(blob);

    // Should NOT contain headers
    expect(text).not.toContain('Name,Amount');
    // Should contain data
    expect(text).toContain('Item 1,100');
    expect(text).toContain('Item 2,200');
  });

  it('should escape values with commas', async () => {
    const data = createMockData({
      rows: [
        {
          rowIndex: 0,
          cells: [
            { columnId: 'name', rawValue: 'Item, with comma', formattedValue: 'Item, with comma' },
            { columnId: 'amount', rawValue: 100, formattedValue: '100' },
          ],
        },
      ],
    });
    const options = createMockOptions();

    const blob = await exporter.generate(data, options);
    const text = await readBlobAsText(blob);

    const content = text.slice(1);
    const lines = content.split('\r\n');
    expect(lines[1]).toBe('"Item, with comma",100');
  });

  it('should escape values with quotes', async () => {
    const data = createMockData({
      rows: [
        {
          rowIndex: 0,
          cells: [
            { columnId: 'name', rawValue: 'Item "quoted"', formattedValue: 'Item "quoted"' },
            { columnId: 'amount', rawValue: 100, formattedValue: '100' },
          ],
        },
      ],
    });
    const options = createMockOptions();

    const blob = await exporter.generate(data, options);
    const text = await readBlobAsText(blob);

    const content = text.slice(1);
    const lines = content.split('\r\n');
    expect(lines[1]).toBe('"Item ""quoted""",100');
  });

  it('should escape values with newlines', async () => {
    const data = createMockData({
      rows: [
        {
          rowIndex: 0,
          cells: [
            { columnId: 'name', rawValue: 'Item\nwith newline', formattedValue: 'Item\nwith newline' },
            { columnId: 'amount', rawValue: 100, formattedValue: '100' },
          ],
        },
      ],
    });
    const options = createMockOptions();

    const blob = await exporter.generate(data, options);
    const text = await readBlobAsText(blob);

    expect(text).toContain('"Item\nwith newline"');
  });

  it('should handle empty data', async () => {
    const data = createMockData({ rows: [] });
    const options = createMockOptions();

    const blob = await exporter.generate(data, options);
    const text = await readBlobAsText(blob);

    // Should contain only headers
    expect(text).toContain('Name,Amount');
    // Should not contain any data rows
    expect(text).not.toContain('Item');
  });

  it('should handle null and undefined values', async () => {
    const data = createMockData({
      rows: [
        {
          rowIndex: 0,
          cells: [
            { columnId: 'name', rawValue: null, formattedValue: '' },
            { columnId: 'amount', rawValue: undefined, formattedValue: '' },
          ],
        },
      ],
    });
    const options = createMockOptions();

    const blob = await exporter.generate(data, options);
    const text = await readBlobAsText(blob);

    const content = text.slice(1);
    const lines = content.split('\r\n');
    expect(lines[1]).toBe(',');
  });
});
