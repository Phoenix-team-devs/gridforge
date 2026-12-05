import type { ExportFormat, ExportOptions, ExportResult, ExportData } from '../types';
import { downloadBlob, generateFileName } from '../utils/fileDownloader';

/**
 * Abstract base class for all exporters
 * Provides common functionality for generating and downloading files
 */
export abstract class BaseExporter {
  /**
   * The export format this exporter handles
   */
  abstract readonly format: ExportFormat;

  /**
   * File extension including the dot (e.g., '.xlsx')
   */
  abstract readonly extension: string;

  /**
   * MIME type for the generated file
   */
  abstract readonly mimeType: string;

  /**
   * Generate the file content as a Blob
   * Must be implemented by each specific exporter
   *
   * @param data The export data to convert
   * @param options Export options
   * @returns Promise resolving to a Blob
   */
  abstract generate(data: ExportData, options: ExportOptions): Promise<Blob>;

  /**
   * Export data to a file and trigger download
   *
   * @param data The export data
   * @param options Export options
   * @returns Promise resolving to export result
   */
  async export(data: ExportData, options: ExportOptions): Promise<ExportResult> {
    const startTime = Date.now();

    try {
      // Generate the file content
      const blob = await this.generate(data, options);

      // Build file name
      const fileName = this.buildFileName(options);

      // Trigger download
      downloadBlob(blob, fileName);

      // Build and return result
      return this.buildResult(data, fileName, blob, Date.now() - startTime);
    } catch (error) {
      return {
        success: false,
        fileName: '',
        format: this.format,
        rowCount: data.rows.length,
        columnCount: data.columns.length,
        error: error instanceof Error ? error.message : 'Unknown error occurred during export',
        duration: Date.now() - startTime,
      };
    }
  }

  /**
   * Build the file name with extension
   *
   * @param options Export options
   * @returns Complete file name with extension
   */
  protected buildFileName(options: ExportOptions): string {
    const baseName = options.fileName || generateFileName('gridforge-export');
    return `${baseName}${this.extension}`;
  }

  /**
   * Build the export result object
   *
   * @param data The export data
   * @param fileName The generated file name
   * @param blob The generated blob
   * @param duration Duration in milliseconds
   * @returns Export result
   */
  protected buildResult(
    data: ExportData,
    fileName: string,
    blob: Blob,
    duration: number
  ): ExportResult {
    return {
      success: true,
      fileName,
      format: this.format,
      rowCount: data.rows.length,
      columnCount: data.columns.length,
      fileSize: blob.size,
      duration,
    };
  }
}
