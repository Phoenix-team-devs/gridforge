/**
 * Render-facing descriptors and helpers. Used by the render layer to avoid
 * ad hoc derivation of column ids, section structure, and cell render flags.
 */
import type { GridColumn } from '../types';
import type { PinnedColumnsResult } from '../hooks/usePinnedColumns';
import type { GridEngineState, GridEngineCommands, SectionColumnIds } from './types';
import { canEditCell } from './canEditCell';
import { warnConfigOnce } from '../diagnostics/warnConfigOnce';

/**
 * Canonical column ID resolution: one source of truth for (column, index) -> id.
 * Used everywhere that derives an id from a column definition.
 */
export function getColumnId<TData = any>(column: GridColumn<TData>, index: number): string {
  return (column as any).id || (column as any).accessorKey || `col-${index}`;
}

/**
 * Dev-only diagnostic: detect resolved-id collisions across the column array
 * and emit a warn-once per distinct collision set. Tree-shakes from production
 * via the static NODE_ENV gate.
 */
function warnOnDuplicateColumnIds(columns: GridColumn<any>[]): void {
  if (process.env.NODE_ENV !== 'production') {
    const idToIndexes = new Map<string, number[]>();
    for (let i = 0; i < columns.length; i++) {
      const id = getColumnId(columns[i], i);
      const list = idToIndexes.get(id);
      if (list) {
        list.push(i);
      } else {
        idToIndexes.set(id, [i]);
      }
    }
    idToIndexes.forEach((indexes, id) => {
      if (indexes.length < 2) return;
      warnConfigOnce(
        `[GridForge] Duplicate column id "${id}" detected at column indexes [${indexes.join(', ')}]. Column ids must be unique. Provide an explicit \`id\` or \`accessorKey\` on each column to disambiguate. (This warning fires only in development and is removed in production builds.)`,
        `config:duplicate-column-id:${id}`
      );
    });
  }
}

/** Ordered column ids for a column group (for filtering visible cells, colgroup, etc.). */
export function getColumnIdsFromGroup(columnGroup: GridColumn<any>[]): string[] {
  warnOnDuplicateColumnIds(columnGroup);
  return columnGroup.map((col, idx) => getColumnId(col, idx));
}

export function getSectionColumnIds<TData = any>(
  pinnedColumns: PinnedColumnsResult<TData>
): SectionColumnIds {
  return {
    left: getColumnIdsFromGroup(pinnedColumns.pinnedLeft.columns),
    center: getColumnIdsFromGroup(pinnedColumns.scrollable.columns),
    right: getColumnIdsFromGroup(pinnedColumns.pinnedRight.columns),
  };
}

/**
 * Per-cell range-edge / range-neighbour classes (Excel model).
 *
 * Every boundary line is ONE wrapper border that selection merely recolours:
 * verticals are `border-right`, horizontals `border-bottom`. A member cell can
 * recolour its own right/bottom line, and CSS `:has(+ …)` reaches the line to its
 * LEFT (the previous wrapper's border-right) — but no selector reaches the line
 * ABOVE (the upper wrapper's border-bottom). So besides the member-edge classes
 * (`gf-cell-range-top/bottom/left/right`), the cell directly ABOVE a range emits
 * `gf-cell-above-range` and the cell directly LEFT of it emits
 * `gf-cell-left-of-range`, letting CSS recolour their border-bottom /
 * border-right as the range's top / left perimeter. (A sibling combinator cannot
 * do the left case either: column-slot layouts wrap each cell in its own slot
 * element, so neighbouring wrappers are not DOM siblings.)
 *
 * Membership is derived by probing the same predicate the render layer already
 * uses (`isCellInRange`) on the neighbours — no second source of truth for the
 * rectangle, no index-space assumptions (ranges are rectangular, so neighbour
 * probes ≡ rectangle edges).
 */
export function getRangeEdgeClasses(
  rowIndex: number,
  colIdx: number,
  isCellInRange: (rowIndex: number, colIdx: number) => boolean
): string {
  if (!isCellInRange(rowIndex, colIdx)) {
    // Not a member: bystanders directly above / left of the range own the
    // boundary lines that form its top / left perimeter.
    let cls = '';
    if (isCellInRange(rowIndex + 1, colIdx)) cls += 'gf-cell-above-range ';
    if (isCellInRange(rowIndex, colIdx + 1)) cls += 'gf-cell-left-of-range ';
    return cls.trimEnd();
  }
  let cls = '';
  if (!isCellInRange(rowIndex - 1, colIdx)) cls += 'gf-cell-range-top ';
  if (!isCellInRange(rowIndex + 1, colIdx)) cls += 'gf-cell-range-bottom ';
  if (!isCellInRange(rowIndex, colIdx - 1)) cls += 'gf-cell-range-left ';
  if (!isCellInRange(rowIndex, colIdx + 1)) cls += 'gf-cell-range-right ';
  return cls.trimEnd();
}

/** Render flags for a single cell: editing, active focus, range membership, changed, editability. */
export interface CellRenderFlags {
  isEditing: boolean;
  /** Active (keyboard/pointer) cell — engine focused cell. */
  isFocused: boolean;
  /** Mode-aware selected state for this cell. */
  isCellSelected: boolean;
  /** True when this cell lies inside the current range rectangle (if any). */
  isInRange: boolean;
  /** True when this cell belongs to a selected row in row-selection mode. */
  isRowSelected: boolean;
  isChanged: boolean;
  canEdit: boolean;
}

/**
 * Derives cell render flags from engine state and config. Use this in the render
 * layer instead of recomputing isEditing/isFocused/isInRange/isChanged/canEdit per cell.
 *
 * The flags returned here are **independent booleans** — co-occurring states (e.g., a
 * cell that is both `isFocused` and `isInRange`) carry both flags set to `true`. The
 * **precedence ordering** when multiple flags are true is encoded in CSS, NOT in this
 * return shape.
 *
 * **Visual suppression rule:** when `selection.cell === 'none'`, `isFocused` and
 * `isInRange` are forced to `false` even though engine focus / navigation / editing
 * still function.
 */
export function getCellRenderFlags(
  state: GridEngineState,
  commands: Pick<GridEngineCommands, 'isCellInRange' | 'isRowSelected'>,
  config:
    | {
        editing?: { enabled?: boolean };
        selection?: { cell?: 'none' | 'single' | 'multi'; row?: 'none' | 'single' | 'multi' };
      }
    | undefined,
  rowIndex: number,
  columnId: string,
  colIdx: number,
  isCellEditable?: (rowIndex: number, columnId: string, rowRef?: any) => boolean,
  rowRef?: any
): CellRenderFlags {
  const focused = state.getFocusedCell();
  const isEditing =
    state.editingCell != null &&
    state.editingCell.rowIndex === rowIndex &&
    state.editingCell.columnId === columnId;
  const cellMode = config?.selection?.cell ?? 'single';
  const rowMode = config?.selection?.row ?? 'none';

  // Visual selection suppression: keep engine focus/navigation/editing working,
  // but do not emit focus/range flags when cell selection is disabled.
  const isFocused =
    cellMode === 'none'
      ? false
      : focused != null && focused.rowIndex === rowIndex && focused.columnId === columnId;
  const isInRange = cellMode === 'none' ? false : commands.isCellInRange(rowIndex, colIdx);
  const isRowSelected =
    typeof (commands as any).isRowSelected === 'function'
      ? (commands as any).isRowSelected(rowIndex)
      : false;
  const isCellSelected =
    (cellMode !== 'none' && (isInRange || isFocused)) || (rowMode !== 'none' && isRowSelected);
  const isChanged = state.isCellChanged(rowIndex, columnId);
  const canEdit = canEditCell(config, isCellEditable, rowIndex, columnId, rowRef);

  return {
    isEditing,
    isFocused,
    isCellSelected,
    isInRange,
    isRowSelected,
    isChanged,
    canEdit,
  };
}
