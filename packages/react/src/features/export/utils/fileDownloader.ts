/**
 * Download a blob as a file in the browser
 * @param blob The blob to download
 * @param fileName The name of the file to download
 */
export function downloadBlob(blob: Blob, fileName: string): void {
  // Create object URL
  const url = URL.createObjectURL(blob);

  // Create invisible anchor element
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.style.display = 'none';

  // Append to body, click, and remove
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  // Cleanup URL after a short delay to ensure download starts
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 100);
}

/**
 * Get file extension from export format
 * @param format The export format
 * @returns The file extension including the dot
 */
export function getFileExtension(format: 'excel' | 'csv' | 'pdf'): string {
  switch (format) {
    case 'excel':
      return '.xlsx';
    case 'csv':
      return '.csv';
    case 'pdf':
      return '.pdf';
    default:
      return '.txt';
  }
}

/**
 * Get MIME type for export format
 * @param format The export format
 * @returns The MIME type string
 */
export function getMimeType(format: 'excel' | 'csv' | 'pdf'): string {
  switch (format) {
    case 'excel':
      return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    case 'csv':
      return 'text/csv;charset=utf-8';
    case 'pdf':
      return 'application/pdf';
    default:
      return 'text/plain';
  }
}

/**
 * Generate a default file name with timestamp
 * @param prefix Optional prefix for the file name
 * @returns Generated file name without extension
 */
export function generateFileName(prefix: string = 'export'): string {
  const now = new Date();
  const timestamp = now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
  return `${prefix}_${timestamp}`;
}
