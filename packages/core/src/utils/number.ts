/**
 * Pure number utilities (no DOM). For preserveCursorPosition see @gridforge/react-core.
 */
export function getNumericValue(formattedValue: string): string {
  return formattedValue.replace(/[^\d.-]/g, '');
}

export function safeNumber(value: string | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  const num = typeof value === 'string' ? Number(value) : value;
  return isNaN(num) ? 0 : num;
}

export function formatNumberWithCommas(value: string): string {
  const numericValue = getNumericValue(value);
  if (!numericValue || numericValue === '-') return numericValue;
  const isNegative = numericValue.startsWith('-');
  const digits = isNegative ? numericValue.slice(1) : numericValue;
  if (!digits) return isNegative ? '-' : '';
  const decimalIndex = digits.indexOf('.');
  const integerPart = decimalIndex >= 0 ? digits.substring(0, decimalIndex) : digits;
  const decimalPart = decimalIndex >= 0 ? digits.substring(decimalIndex) : '';
  if (integerPart.length < 3) {
    return isNegative ? `-${integerPart}${decimalPart}` : `${integerPart}${decimalPart}`;
  }
  const formattedInteger = integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return isNegative ? `-${formattedInteger}${decimalPart}` : `${formattedInteger}${decimalPart}`;
}

export function parseNumber(value: string | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const cleaned = getNumericValue(value);
  if (cleaned === '' || cleaned === '-') return null;
  const num = Number(cleaned);
  return isNaN(num) ? null : num;
}
