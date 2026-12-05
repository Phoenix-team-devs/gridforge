import type { ExportFormat, ExportOptions, ExportData } from '../types';
import { BaseExporter } from './BaseExporter';

/**
 * CSV Exporter
 * Exports grid data to a CSV file with proper escaping and Unicode support
 */
export class CsvExporter extends BaseExporter {
  readonly format: ExportFormat = 'csv';
  readonly extension = '.csv';
  readonly mimeType = 'text/csv;charset=utf-8';

  /**
   * Generate CSV content as a Blob
   *
   * @param data The export data
   * @param options Export options
   * @returns Promise resolving to a CSV Blob
   */
  async generate(data: ExportData, options: ExportOptions): Promise<Blob> {
    const lines: string[] = [];

    // Add header row if enabled (default: true)
    if (options.includeHeaders !== false) {
      const headerRow = data.columns.map((col) => this.escapeCsvValue(col.header)).join(',');
      lines.push(headerRow);
    }

    // Add data rows
    for (const row of data.rows) {
      const rowValues = data.columns.map((col) => {
        const cell = row.cells.find((c) => c.columnId === col.id);
        return this.escapeCsvValue(cell?.formattedValue ?? '');
      });
      lines.push(rowValues.join(','));
    }

    // Join lines with CRLF (Windows-style line endings for better Excel compatibility)
    const csvContent = lines.join('\r\n');

    // Add BOM (Byte Order Mark) for Unicode support in Excel
    // This ensures Excel opens the file with UTF-8 encoding
    const BOM = '\uFEFF';
    const contentWithBom = BOM + csvContent;

    return new Blob([contentWithBom], { type: this.mimeType });
  }

  /**
   * Escape a value for CSV format
   * - Wraps value in quotes if it contains comma, quote, or newline
   * - Escapes internal quotes by doubling them
   *
   * @param value The value to escape
   * @returns Escaped value safe for CSV
   */
  private escapeCsvValue(value: string): string {
    if (value === null || value === undefined) {
      return '';
    }

    const stringValue = String(value);

    // Check if the value needs escaping
    const needsEscaping =
      stringValue.includes('"') ||
      stringValue.includes(',') ||
      stringValue.includes('\n') ||
      stringValue.includes('\r');

    if (needsEscaping) {
      // Escape internal quotes by doubling them
      const escapedValue = stringValue.replace(/"/g, '""');
      // Wrap in quotes
      return `"${escapedValue}"`;
    }

    return stringValue;
  }
}
