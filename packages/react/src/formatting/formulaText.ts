/**
 * Unevaluated formula text: a string whose first non-space character is `=`.
 * Same test as the formula pre-check in `useEditCallbacks.ts`. When formulas are off (or a
 * formula could not be evaluated) the cell value is this text, and the built-in column
 * formatters must not turn it into a blank, `NaN` or a wrong date; it is shown as text.
 */
export function isFormulaText(value: unknown): value is string {
  return typeof value === 'string' && value.trimStart().startsWith('=');
}
