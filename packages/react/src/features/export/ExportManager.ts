import type { ExportFormat, ExportOptions, ExportResult, ExportRunContext, ExportData } from './types';
import { CsvExporter } from './exporters/CsvExporter';
import { collectExportData, resolveExportRowIndices } from './utils/dataCollector';

/** A format the manager can route to. CSV is built in; Excel and PDF are registered by Pro. */
export interface FormatExporter {
  export(data: ExportData, options: ExportOptions): Promise<ExportResult>;
}

const FORMAT_LABEL: Record<ExportFormat, string> = { csv: 'CSV', excel: 'Excel', pdf: 'PDF' };

/**
 * Export Manager
 * Coordinates the export process, handling data collection and routing to appropriate exporters.
 *
 * This file is Community and knows only CSV. Excel and PDF live in `./pro/` and
 * are added with `register` by the Pro side; asking for a format nobody registered returns an
 * error result naming what is missing instead of throwing.
 */
export class ExportManager {
  private csvExporter = new CsvExporter();
  private exporters = new Map<ExportFormat, FormatExporter>([['csv', this.csvExporter]]);

  /** Adds (or replaces) the exporter for a format. */
  register(format: ExportFormat, exporter: FormatExporter): this {
    this.exporters.set(format, exporter);
    return this;
  }

  /**
   * Export grid data to the specified format
   *
   * @param options Export options including format and callbacks
   * @param context Grid context with data access
   * @returns Promise resolving to export result
   */
  async export<TData = any, TRow = any>(
    options: ExportOptions,
    context: ExportRunContext<TData, TRow>
  ): Promise<ExportResult> {
    const startTime = Date.now();

    try {
      // Validate options
      this.validateOptions(options);

      const exporter = this.exporters.get(options.format);
      if (!exporter) {
        return {
          success: false,
          fileName: '',
          format: options.format,
          rowCount: 0,
          columnCount: 0,
          duration: Date.now() - startTime,
          error: `${FORMAT_LABEL[options.format]} export requires GridForge Pro`,
        };
      }

      // Phase 1: Collect data
      options.onProgress?.({
        phase: 'collecting',
        percent: 0,
        totalRows: resolveExportRowIndices(context, options).length,
      });

      const data = await collectExportData(context, options);

      // Validate collected data
      if (data.rows.length === 0) {
        return {
          success: true,
          fileName: '',
          format: options.format,
          rowCount: 0,
          columnCount: data.columns.length,
          duration: Date.now() - startTime,
          error: 'No data to export',
        };
      }

      // Phase 2: Format and generate
      options.onProgress?.({
        phase: 'formatting',
        percent: 50,
      });

      // Phase 3: Generate file with appropriate exporter
      options.onProgress?.({
        phase: 'generating',
        percent: 70,
      });

      const result = await exporter.export(data, options);

      // Phase 4: Complete
      options.onProgress?.({
        phase: 'downloading',
        percent: 100,
      });

      return {
        ...result,
        duration: Date.now() - startTime,
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error during export';

      return {
        success: false,
        fileName: '',
        format: options.format,
        rowCount: 0,
        columnCount: 0,
        duration: Date.now() - startTime,
        error: errorMessage,
      };
    }
  }

  /**
   * Validate export options
   */
  private validateOptions(options: ExportOptions): void {
    if (!options.format) {
      throw new Error('Export format is required');
    }

    const validFormats = ['csv', 'excel', 'pdf'];
    if (!validFormats.includes(options.format)) {
      throw new Error(`Invalid export format: ${options.format}. Must be one of: ${validFormats.join(', ')}`);
    }
  }

  /**
   * Get CSV exporter instance
   */
  getCsvExporter(): CsvExporter {
    return this.csvExporter;
  }
}
