/**
 * Central editability rule: global editing.enabled + optional per-cell predicate.
 * Used by all edit entry points (descriptors, columns, keyboard, paste, commit-navigate, ref).
 *
 * Option B semantics:
 * - editing.enabled !== true → not editable
 * - editing.enabled === true && no predicate → all cells editable
 * - editing.enabled === true && predicate provided → only cells where predicate returns true
 */
export function canEditCell(
  config: { editing?: { enabled?: boolean } } | undefined,
  isCellEditable: ((rowIndex: number, columnId: string, rowRef?: any) => boolean) | undefined,
  rowIndex: number,
  columnId: string,
  rowRef?: any
): boolean {
  const editingEnabled = config?.editing?.enabled === true;
  if (!editingEnabled) return false;
  if (!isCellEditable) return true;
  return isCellEditable(rowIndex, columnId, rowRef) === true;
}
