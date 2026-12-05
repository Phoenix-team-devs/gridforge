/**
 * Normalize the result of a consumer-supplied class callback
 * (`getRowClass` / `getCellClass`).
 *
 * Accepts `string`, `string[]`, `null`, `undefined`. Drops falsy entries
 * (`null`, `undefined`, empty string) from arrays; joins arrays with a
 * single space; returns the empty string for no-op cases. The caller
 * appends the returned string to the existing class chain via the
 * standard `[a, b, c].filter(Boolean).join(' ')` pattern.
 */
export function normalizeClassResult(
  result: string | string[] | null | undefined
): string {
  if (result == null || result === '') return '';
  if (typeof result === 'string') return result;
  if (Array.isArray(result)) {
    return result
      .filter((entry): entry is string => typeof entry === 'string' && entry.length > 0)
      .join(' ');
  }
  return '';
}
