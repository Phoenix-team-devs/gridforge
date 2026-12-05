/**
 * Strict boolean-like classification for `format.type === 'boolean'`.
 * No JavaScript truthiness: unknown values surface as raw text in display.
 */

export type BooleanCellKind = 'true' | 'false' | 'empty' | 'unknown';

export interface BooleanCellClassification {
  kind: BooleanCellKind;
  /** When `kind === 'unknown'`, the exact string shown in read mode. */
  raw?: string;
}

export function classifyBooleanCellValue(value: unknown): BooleanCellClassification {
  if (value === null || value === undefined) return { kind: 'empty' };
  if (typeof value === 'boolean') return value ? { kind: 'true' } : { kind: 'false' };
  if (typeof value === 'number') {
    if (value === 1) return { kind: 'true' };
    if (value === 0) return { kind: 'false' };
    return { kind: 'unknown', raw: String(value) };
  }
  if (typeof value === 'string') {
    const s = value.trim();
    if (s === '') return { kind: 'empty' };
    const lower = s.toLowerCase();
    if (lower === 'true' || lower === '1' || lower === 'yes') return { kind: 'true' };
    if (lower === 'false' || lower === '0' || lower === 'no') return { kind: 'false' };
    return { kind: 'unknown', raw: s };
  }
  return { kind: 'unknown', raw: String(value) };
}

export function formatBooleanDisplayValue(value: unknown): string {
  const c = classifyBooleanCellValue(value);
  switch (c.kind) {
    case 'empty':
      return '';
    case 'true':
      return 'True';
    case 'false':
      return 'False';
    case 'unknown':
      return c.raw ?? '';
  }
}

/** Checkbox checked state: only recognized true-like values are checked. */
export function isBooleanTrueLikeForCheckbox(value: unknown): boolean {
  return classifyBooleanCellValue(value).kind === 'true';
}
