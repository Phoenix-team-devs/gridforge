/**
 * Pin delta made by cross-pane header drops, applied over the consumer's pins.
 *
 * Rule: an id in any delta set takes its pane from the delta only
 * (left if in `autoPinLeft`, right if in `autoPinRight`, otherwise centre).
 * Consumer pins, from `column.pinned` or `config.pinnedColumns`, apply to every
 * other id. Consumer objects are never mutated. With an empty delta
 * `maskDraggedPins` and `effectivePinnedColumns` return their input unchanged
 * (so downstream memos keep their keys) and `reconcilePinDelta` returns `null`.
 *
 * Newest change wins: when the app later gives a
 * dragged id a different pane through its own pins, `reconcilePinDelta` drops
 * that id from the delta and the app's pin applies again.
 */
import { getColumnId } from '@gridforge/react-core';
import type { GridColumn, PinnedColumnConfig } from '@gridforge/react-core';

export interface PinDelta {
  autoPinLeft: string[];
  autoPinRight: string[];
  autoUnpinIds: Set<string>;
}

function isEmptyDelta(delta: PinDelta): boolean {
  return (
    delta.autoPinLeft.length === 0 &&
    delta.autoPinRight.length === 0 &&
    delta.autoUnpinIds.size === 0
  );
}

function inDelta(delta: PinDelta, id: string): boolean {
  return (
    delta.autoUnpinIds.has(id) || delta.autoPinLeft.includes(id) || delta.autoPinRight.includes(id)
  );
}

/** Drops `pinned` from every column whose id is in the delta; others keep their reference. */
export function maskDraggedPins<TData>(
  columns: GridColumn<TData>[],
  delta: PinDelta
): GridColumn<TData>[] {
  if (isEmptyDelta(delta)) return columns;
  return columns.map((column, index) => {
    if (!inDelta(delta, getColumnId(column, index))) return column;
    const copy = { ...column };
    delete copy.pinned;
    return copy;
  });
}

function columnIds<TData>(columns: GridColumn<TData>[]): Set<string> {
  return new Set(columns.map((column, index) => getColumnId(column, index)));
}

/**
 * Consumer pin lists minus every delta id, then the delta's own pins appended.
 * A delta id whose column is no longer in `columns` is not appended, so the
 * unmatched-id dev warning only names ids the app listed.
 */
export function effectivePinnedColumns<TData>(
  pinnedColumns: PinnedColumnConfig,
  delta: PinDelta,
  columns: GridColumn<TData>[]
): PinnedColumnConfig {
  if (isEmptyDelta(delta)) return pinnedColumns;
  const present = columnIds(columns);
  const base = (ids: string[] | undefined) => (ids ?? []).filter((id) => !inDelta(delta, id));
  return {
    ...pinnedColumns,
    left: [...base(pinnedColumns.left), ...delta.autoPinLeft.filter((id) => present.has(id))],
    right: [...base(pinnedColumns.right), ...delta.autoPinRight.filter((id) => present.has(id))],
  };
}

/** The pane the app's own pins give an id; `usePinnedColumns` precedence (left first). */
export type ConsumerPane = 'left' | 'right' | 'center';

function consumerPane<TData>(
  id: string,
  pinnedColumns: PinnedColumnConfig,
  column: GridColumn<TData> | undefined
): ConsumerPane {
  if (pinnedColumns.left?.includes(id) || column?.pinned === 'left') return 'left';
  if (pinnedColumns.right?.includes(id) || column?.pinned === 'right') return 'right';
  return 'center';
}

/**
 * `base` holds, per delta id, the pane the app's pins gave it
 * when it entered the delta. An id whose app pane now differs is dropped from
 * the delta (and from `base`): the app's newer change wins. A delta id not yet
 * in `base` is recorded with its current app pane. A delta id whose column is
 * missing from `columns` keeps its recorded pane and is not compared, so
 * removing and re-adding a column keeps the drag. `base` only ever holds
 * delta ids. Returns `null` when nothing changes; when no id is dropped the
 * returned `delta` is the input reference, so state setters bail out.
 */
export function reconcilePinDelta<TData>(
  delta: PinDelta,
  base: ReadonlyMap<string, ConsumerPane>,
  pinnedColumns: PinnedColumnConfig,
  columns: GridColumn<TData>[]
): { delta: PinDelta; base: Map<string, ConsumerPane> } | null {
  if (isEmptyDelta(delta)) return null;
  const byId = new Map<string, GridColumn<TData>>();
  columns.forEach((column, index) => byId.set(getColumnId(column, index), column));
  const ids = new Set([...delta.autoPinLeft, ...delta.autoPinRight, ...delta.autoUnpinIds]);
  const nextBase = new Map<string, ConsumerPane>();
  const changed = new Set<string>();
  let dirty = false;
  for (const id of ids) {
    const now = consumerPane(id, pinnedColumns, byId.get(id));
    const then = base.get(id);
    if (then !== undefined && !byId.has(id)) {
      // Column not in `columns` right now (apps hide columns by removing them):
      // that is not a pin change; keep the recorded pane, compare once it is back.
      nextBase.set(id, then);
    } else if (then === undefined) {
      nextBase.set(id, now);
      dirty = true;
    } else if (then !== now) {
      changed.add(id);
      dirty = true;
    } else {
      nextBase.set(id, then);
    }
  }
  if (!dirty) return null;
  if (changed.size === 0) return { delta, base: nextBase };
  const keep = (id: string) => !changed.has(id);
  return {
    delta: {
      autoPinLeft: delta.autoPinLeft.filter(keep),
      autoPinRight: delta.autoPinRight.filter(keep),
      autoUnpinIds: new Set([...delta.autoUnpinIds].filter(keep)),
    },
    base: nextBase,
  };
}
