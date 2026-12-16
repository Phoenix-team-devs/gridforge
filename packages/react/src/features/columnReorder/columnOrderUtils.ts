/**
 * Pure helpers for column reorder: pane resolution, programmatic-API
 * validation (silent-filter unknown ids; append-omitted reconciliation).
 */

export const ROW_SELECTION_CHECKBOX_COLUMN_ID = '__gf_row_select__';

/**
 * Reorder a column array by a column-order id sequence. Reorder rule mirrors
 * the `setColumnOrder` validation/reconciliation contract: for each id in
 * `columnOrder` filtered to known ids, append the matching column; then append
 * any extant ids missing from `columnOrder` in their natural array-order
 * positions. When `columnOrder` is empty, returns a shallow copy of the
 * natural array.
 *
 * Used by the renderer pipeline (Grid.tsx) to apply the table model's
 * `state.columnOrder` to `columnsWithSelection` BEFORE pinned-pane
 * partitioning.
 */
export function reorderByColumnOrder<T extends { id?: string | number }>(
  columns: readonly T[],
  columnOrder: readonly string[],
  getId: (col: T, index: number) => string
): T[] {
  if (columnOrder.length === 0) return columns.slice();
  const idToColumn = new Map<string, T>();
  const naturalIdAtIndex: string[] = [];
  for (let i = 0; i < columns.length; i++) {
    const id = getId(columns[i], i);
    idToColumn.set(id, columns[i]);
    naturalIdAtIndex.push(id);
  }
  const seen = new Set<string>();
  const result: T[] = [];
  for (const id of columnOrder) {
    const col = idToColumn.get(id);
    if (col && !seen.has(id)) {
      result.push(col);
      seen.add(id);
    }
  }
  // Append extant-but-omitted ids in their natural array-order positions.
  for (let i = 0; i < columns.length; i++) {
    const id = naturalIdAtIndex[i];
    if (!seen.has(id)) {
      result.push(columns[i]);
      seen.add(id);
    }
  }
  return result;
}

/**
 * Given a target index in the full column-id sequence and the current pinned
 * boundaries, resolve which pane the new index belongs to.
 *
 * `leftPinnedCount` is the number of left-pinned ids at the start of the
 * sequence; `rightPinnedCount` is the number at the end. Indices in
 * `[0, leftPinnedCount)` are `left`; indices in
 * `[order.length - rightPinnedCount, order.length)` are `right`; everything
 * else is `center`.
 */
export function resolvePaneForOrderIndex(
  targetIndex: number,
  orderLength: number,
  leftPinnedCount: number,
  rightPinnedCount: number
): 'left' | 'center' | 'right' {
  if (targetIndex < leftPinnedCount) return 'left';
  if (targetIndex >= orderLength - rightPinnedCount) return 'right';
  return 'center';
}

/**
 * Validate + reconcile a `setColumnOrder` payload against the current natural
 * column-id sequence.
 *
 * Rules (matches the imperative.ts contract):
 *   - `null` / `undefined` → `null` (caller treats as no-op)
 *   - Non-array → `null` (caller treats as no-op)
 *   - Empty array `[]` → returns the natural order (reset semantic)
 *   - Unknown ids and the system column are silently filtered
 *   - Omitted-but-extant ids are appended in their natural array-order positions
 *   - If the resulting filtered order is structurally equal to the current order,
 *     returns `'noop'` so the caller can suppress commit + emission.
 *
 * `currentOrder` is the order currently in effect (post-pipeline; system column
 * included where applicable). `naturalOrder` is the column-prop natural order
 * (system column included).
 */
export function validateAndReconcileColumnOrder(
  payload: string[] | null | undefined,
  currentOrder: string[],
  naturalOrder: string[]
): string[] | 'noop' | null {
  if (payload == null) return null;
  if (!Array.isArray(payload)) return null;
  const knownIds = new Set(naturalOrder);
  // Filter unknown ids and the system column (which is always implicitly
  // leftmost; passing it has no effect).
  const filtered = payload.filter(
    (id) => typeof id === 'string' && id !== ROW_SELECTION_CHECKBOX_COLUMN_ID && knownIds.has(id)
  );
  // Empty input → reset to natural order.
  let result: string[];
  if (payload.length === 0) {
    result = naturalOrder.slice();
  } else {
    // Append omitted-but-extant ids in natural order. System column kept at
    // its natural leftmost position.
    const presentInFiltered = new Set(filtered);
    const appended: string[] = [];
    for (const id of naturalOrder) {
      if (!presentInFiltered.has(id) && id !== ROW_SELECTION_CHECKBOX_COLUMN_ID) {
        appended.push(id);
      }
    }
    // System column always at index 0 in the post-pipeline order. If present
    // in naturalOrder, prepend; otherwise the result has no system column.
    const hasSystem = naturalOrder[0] === ROW_SELECTION_CHECKBOX_COLUMN_ID;
    result = hasSystem
      ? [ROW_SELECTION_CHECKBOX_COLUMN_ID, ...filtered.filter((id) => id !== ROW_SELECTION_CHECKBOX_COLUMN_ID), ...appended]
      : [...filtered, ...appended];
  }
  // Structural-equality short-circuit (no-op transition).
  if (
    result.length === currentOrder.length &&
    result.every((id, idx) => id === currentOrder[idx])
  ) {
    return 'noop';
  }
  return result;
}
