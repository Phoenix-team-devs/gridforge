import React from 'react';
import type { Table } from '@gridforge/react-core';
import { getRowCellById } from './lazyCellLookup';
import type {
  GridColumn,
  GridEngineState,
  GridEngineCommands,
  GridConfig,
} from '@gridforge/react-core';
import { getColumnId, getRangeEdgeClasses } from '@gridforge/react-core';
import type { GridInteractionResult } from '../modules/gridModule';
import type { ColumnWidthMap } from '@gridforge/core';
import { GridBodyCell } from './GridBodyCell';
import { GridErrorBoundary } from './GridErrorBoundary';
import { RowErrorFallback } from './RowErrorFallback';
import { getRowSelectLabel } from '../a11y/rowSelectLabel';
import { paneRowAttrs, type PaneRowLink } from '../a11y/paneRows';
import { normalizeClassResult } from '../utils/normalizeClassResult';

/** Module-level so `GridBodyCell`'s memo comparator can compare it by reference. */
const POINTER_EVENTS_AUTO: React.CSSProperties = { pointerEvents: 'auto' };

export interface NonVirtualRowRendererProps {
  side: 'left' | 'center' | 'right';
  /** Pre-resolved column group for this side. */
  columnGroup: GridColumn<any>[];
  /** Pre-resolved width map for this side. */
  sideWidths: ColumnWidthMap;
  /** Pre-resolved total width for this side. */
  sideTotalWidth: number;
  rowHeightPx: number;
  /**
   * Per-row height override for content-driven auto-height (`textOverflow: 'wrap'`).
   * Returns `undefined` for rows whose content fits, which keeps them on `rowHeightPx`
   * exactly.
   */
  getRowHeightPx?: (rowIndex: number) => number | undefined;
  table: Table<any>;
  /** Snapshot of table.getRowModel().rows captured at parent render — distinct from prev when sort/filter/data change (table object reference is stable, so the snapshot is what the memo comparator compares). */
  rowsSnapshot: ReturnType<Table<any>['getRowModel']>['rows'];
  globalColumnIndexById: Map<string, number>;
  config: GridConfig | undefined;
  engineState: GridEngineState;
  engineCommands: GridEngineCommands;
  effectiveSelectionRow: 'none' | 'single' | 'multi';
  checkboxColumnId: string;
  checkboxRowAnchorRef: React.MutableRefObject<number | null>;
  shiftCheckboxRowRangeActiveRef: React.MutableRefObject<boolean>;
  isCellEditable: ((rowIndex: number, columnId: string, rowRef?: any) => boolean) | undefined;
  onCellMouseDown: (rowIndex: number, columnId: string, globalColIdx: number, e: React.MouseEvent) => void;
  onFocusCell: (rowIndex: number, columnId: string, globalColIdx: number, event?: React.MouseEvent) => void;
  /** Native focus on the row-checkbox cell (Tab with `tabExitsGrid`) syncs the engine like a data cell. */
  onCellFocus: (rowIndex: number, columnId: string, globalColIdx: number, event?: React.MouseEvent | React.FocusEvent) => void;
  onCellClick?: (rowIndex: number, columnId: string, globalColIdx: number, e?: React.MouseEvent) => void;
  onClearSelectionBeforeEdit?: () => void;
  onStartEdit: (rowIndex: number, columnId: string, interactionId?: number) => void;
  getNextInteractionId: () => number;
  /**
   * Sets `data-row-hovered="true"` on the row matching `rowIndex`. The CSS row-hover band
   * paint is gated solely on this attribute (no fallback `:hover` clause) so virtualized
   * and non-virtualized paths share the same hover model.
   */
  onRowMouseEnter?: (rowIndex: number) => void;
  onRowMouseLeave?: (rowIndex: number) => void;
  /** Cell-pointer hover (set/clear `data-cell-pointer-hovered`). CSS cell-band rules
   *  consume this attribute only — no `:hover` fallback. */
  onCellPointerEnter?: (rowIndex: number, colId: string) => void;
  onCheckboxCellDragEnter?: (rowIndex: number, colIdx: number, e: React.MouseEvent) => void;
  onCellPointerLeave?: (rowIndex: number, colId: string) => void;
  /** Per-row error-boundary onError handler. Routes assertive a11y announcements
   *  through the grid status region. */
  onRowError?: (error: Error, info: { scope: 'row' | 'grid'; rowIndex?: number }) => void;
  // ─── Column virtualization (Path 3) ───
  // Same window/spacer/island fields the body+header consume; non-virtual rows iterate
  // the slot pool just like the virtualized renderer so `applyColumnTransforms` drives
  // body cells in lockstep with the header. Defaults (full window, all spacers zero)
  // preserve pre-v1 behavior when caller doesn't pass them.
  /** Start index (inclusive) of the natural scroll-driven column window. Default 0. */
  columnWindowStart?: number;
  /** End index (exclusive) of the natural scroll-driven column window. Default `columnGroup.length`. */
  columnWindowEnd?: number;
  /** Leading spacer width in pixels (simple layout; zero in left-island case). Default 0. */
  leftSpacerPx?: number;
  /** Trailing spacer width in pixels (simple layout; zero in right-island case). Default 0. */
  rightSpacerPx?: number;
  /** Pinned-column index when out-of-window; `null` otherwise. */
  pinnedColumnIndex?: number | null;
  /** Pinned-island cell width. Zero when no island. */
  pinIslandWidthPx?: number;
  /** Mid spacer (between island and natural window). Zero when no island. */
  midSpacerPx?: number;
  /** Left-case island: spacer from 0 to start of pinned column. Zero otherwise. */
  leftSpacerBeforePinPx?: number;
  /** Right-case island: spacer from end of pinned column to total width. Zero otherwise. */
  rightSpacerAfterPinPx?: number;
  // ─── Shared-pool column-axis ──────────────────────
  // Same shared-pool surface `PooledVirtualRowRenderer` consumes. When omitted, the
  // renderer falls back to constructing slot data from the window+pin props (or from
  // columnGroup) so callers that have not wired the new fields keep working. When the
  // hook-provided values ARE supplied (the common case from `UnifiedScrollLayout`),
  // they drive the imperative `applyColumnTransforms` integration.
  /**
   * Total slot count for the column-axis pool. Stable across scrolls within
   * the same window; changes only on window-resize / pin-toggle.
   */
  columnSlotCount?: number;
  /**
   * Per-slot column-index map. `columnSlotAssignments[s] = columnIndex` or
   * `-1` (unused).
   */
  columnSlotAssignments?: ReadonlyArray<number>;
  /**
   * Cumulative left offsets across all columns, length `columnCount + 1`.
   * Used to compute each slot's `transform: translateX(...)` and `width` in
   * the initial render and on React commits.
   */
  cumulativeColumnLefts?: ReadonlyArray<number>;
  /**
   * Register the row's DOM element with the column-window coordinator so
   * imperative `applyColumnTransforms` can iterate it during scroll. The key
   * is the data `rowIndex` (NOT a pool slot index) — `NonVirtualRowRenderer`
   * does NOT participate in the row shared-pool; each rendered row corresponds
   * 1:1 with a data row, so the row index is stable and uniquely identifies
   * each row in the registry. Returned by `useColumnWindow.registerRowElement`.
   * Omitting it disables imperative scroll updates (transforms still apply via
   * React on commit; only the fast-scroll empty-space-elimination win is lost).
   */
  registerRowElement?: (key: number, el: HTMLElement | null) => () => void;
  /**
   * Conditional-formatting Basic callbacks. Threaded
   * verbatim from `<GridForge>` top-level props.
   */
  getRowClass?: (row: any, rowIndex: number) => string | string[] | null | undefined;
  getCellClass?: (row: any, column: GridColumn<any>, value: unknown) => string | string[] | null | undefined;
  /** The module's per-cell decoration, passed to every `GridBodyCell`. */
  decorateCell?: GridInteractionResult['decorateCell'];
  /**
   * On the pinned layout, links this pane's rows to the other panes' rows so a screen reader
   * sees one row per logical row (a11y/paneRows). Absent on the unified path.
   */
  ariaRowLink?: PaneRowLink;
}

function NonVirtualRowRendererInner({
  side,
  columnGroup,
  sideWidths,
  sideTotalWidth,
  rowHeightPx,
  getRowHeightPx,
  table,
  rowsSnapshot: _rowsSnapshot,
  globalColumnIndexById,
  config,
  engineState,
  engineCommands,
  effectiveSelectionRow,
  checkboxColumnId,
  checkboxRowAnchorRef,
  shiftCheckboxRowRangeActiveRef,
  isCellEditable,
  onCellMouseDown,
  onFocusCell,
  onCellFocus,
  onCellClick,
  onClearSelectionBeforeEdit,
  onStartEdit,
  getNextInteractionId,
  onRowMouseEnter,
  onRowMouseLeave,
  onCellPointerEnter,
  onCheckboxCellDragEnter,
  onCellPointerLeave,
  onRowError,
  columnWindowStart,
  columnWindowEnd,
  leftSpacerPx: _leftSpacerPx = 0,
  rightSpacerPx: _rightSpacerPx = 0,
  pinnedColumnIndex = null,
  pinIslandWidthPx: _pinIslandWidthPx = 0,
  midSpacerPx: _midSpacerPx = 0,
  leftSpacerBeforePinPx: _leftSpacerBeforePinPx = 0,
  rightSpacerAfterPinPx: _rightSpacerAfterPinPx = 0,
  columnSlotCount,
  columnSlotAssignments,
  cumulativeColumnLefts,
  registerRowElement,
  getRowClass,
  getCellClass,
  decorateCell,
  ariaRowLink,
}: NonVirtualRowRendererProps): React.ReactElement | null {
  const columnIds = columnGroup.map((c, i) => getColumnId(c, i));

  // Column virtualization shared-pool (Path 3).
  //
  // Mirrors the body iteration in `PooledVirtualRowRenderer.tsx`. The body
  // iterates a stable slot pool whose DOM never unmounts during horizontal
  // scroll. Each slot is absolutely positioned via inline
  // `transform: translateX(...)` + `width`. The scroll handler (in
  // `useColumnWindow`) applies these styles imperatively so React's commit
  // timing does not gate scroll fluidity.
  //
  // **Activation gate.** The slot-pool DOM structure is used ONLY when the
  // caller passes `columnSlotCount` (which `UnifiedScrollLayout` does for
  // Path 3). When `columnSlotCount === undefined` (the Path 4 / pinned-pane
  // path, where column-virt is not yet activated), the renderer falls back to the pre-v1 `display: flex` + direct
  // `columnIds.map()` iteration. This preserves byte-identical behavior for
  // every caller that has not yet wired the column-window props.
  const useSlotPool = columnSlotCount !== undefined && columnSlotCount > 0;

  // ─── Per-row and per-column-slot element caches ────────────────
  // Path 3/4 had NO memoization between the whole-body `React.memo` and the
  // individual cell: any prop that tripped that ~40-field comparator
  // re-rendered every row and every cell. Measured at 100 columns x 100 rows:
  // 10,000 cells, ~30,900 DOM nodes, unusable.
  //
  // Same two-level scheme the pooled renderer uses:
  //   * `rowEpoch` covers every render-relevant input INCLUDING the column
  //     window, so a row's element is reused verbatim while nothing changed.
  //   * `cellEpoch` covers the same inputs EXCLUDING the column window, so a
  //     column shift rebuilds only the slots whose column actually changed;
  //     every other slot returns the IDENTICAL element and React bails before
  //     it reaches the `GridBodyCell` memo comparator.
  const rowEpoch = React.useMemo(
    () => ({}),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      side, table.getRowModel().rows, columnGroup, sideWidths, rowHeightPx, config,
      globalColumnIndexById, engineState.editingCell, engineState.isEditing,
      engineState.validationError, engineState.rangeSelection,
      engineState.selectedRowKeys, engineState.isSelecting, engineCommands,
      effectiveSelectionRow, checkboxColumnId, isCellEditable, onCellMouseDown,
      onFocusCell, onCellFocus, onCellClick, onClearSelectionBeforeEdit, onStartEdit,
      getNextInteractionId, onRowMouseEnter, onRowMouseLeave, onCellPointerEnter, onCheckboxCellDragEnter,
      onCellPointerLeave, onRowError, registerRowElement, getRowClass, getCellClass,
      decorateCell, useSlotPool, ariaRowLink,
      columnSlotAssignments, cumulativeColumnLefts, columnSlotCount,
      columnWindowStart, columnWindowEnd, pinnedColumnIndex,
      // The row box's height comes from the measured wrap heights; the
      // resolver's identity changes with every new measurement.
      getRowHeightPx,
    ]
  );
  const cellEpoch = React.useMemo(
    () => ({}),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      side, table.getRowModel().rows, columnGroup, sideWidths, rowHeightPx, config,
      globalColumnIndexById, engineState.editingCell, engineState.isEditing,
      engineState.validationError, engineState.rangeSelection,
      engineState.selectedRowKeys, engineState.isSelecting, engineCommands,
      effectiveSelectionRow, checkboxColumnId, isCellEditable, onCellMouseDown,
      onFocusCell, onCellFocus, onCellClick, onClearSelectionBeforeEdit, onStartEdit,
      getNextInteractionId, onRowMouseEnter, onRowMouseLeave, onCellPointerEnter, onCheckboxCellDragEnter,
      onCellPointerLeave, onRowError, registerRowElement, getRowClass, getCellClass,
      decorateCell, useSlotPool, cumulativeColumnLefts,
    ]
  );
  const rowCacheRef = React.useRef<{ epoch: unknown; byRow: Array<React.ReactElement | undefined> }>(
    { epoch: null, byRow: [] }
  );
  const cellCacheRef = React.useRef<{
    epoch: unknown;
    byRow: Array<Array<{ colIdx: number; node: React.ReactNode } | undefined> | undefined>;
  }>({ epoch: null, byRow: [] });

  // Per-row ref callbacks, stable across renders: an
  // inline ref callback rebuilt per render makes React detach + reattach every
  // row's ref on every re-render, re-registering each row with the
  // column-window registry and re-applying its slot transforms.
  // The array is keyed on `registerRowElement` and `useSlotPool`. On the pinned paths Grid passes `registerRowElement` only while
  // column virtualization is active, so it flips between `undefined` and the
  // registry function when virtualization turns on or off after rows mounted.
  // On Path 3 `useSlotPool` flips instead: the grid can mount with 0 columns
  // (slot count 0) and later get 40+. Either flip means mounted rows must join
  // or leave the registry. A new array identity makes React detach the old
  // callbacks (null, unregistering from the list they joined, since they
  // captured the values they registered with) and attach the new ones once.
  // Both deps are stable while scrolling, so the gain holds.
  // Each callback captures the values it was created with and returns
  // nothing, so React 18 and 19 both call it with null on detach.
  const rowRefCallbacks = React.useMemo<Array<React.RefCallback<HTMLDivElement>>>(
    () => [],
    // The deps are the point: either flip must yield new callbacks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [registerRowElement, useSlotPool]
  );
  const getComposedRowRef = (rowIndex: number): React.RefCallback<HTMLDivElement> => {
    let cb = rowRefCallbacks[rowIndex];
    if (!cb) {
      cb = (el) => {
        if (registerRowElement && useSlotPool) {
          registerRowElement(rowIndex, el);
        }
      };
      rowRefCallbacks[rowIndex] = cb;
    }
    return cb;
  };

  const winStart = columnWindowStart ?? 0;
  const winEnd = columnWindowEnd ?? columnIds.length;

  // Cumulative left offsets — derived locally when not supplied. Only consumed
  // on the slot-pool path; in the fallback path the inner cell's explicit
  // `width: size` carries layout.
  const localCumulativeLefts = React.useMemo<ReadonlyArray<number>>(() => {
    if (cumulativeColumnLefts) return cumulativeColumnLefts;
    const lefts = new Array<number>(columnIds.length + 1);
    lefts[0] = 0;
    for (let i = 0; i < columnIds.length; i++) {
      const cid = columnIds[i];
      const w = sideWidths[cid] ?? columnGroup[i]?.size ?? 150;
      lefts[i + 1] = lefts[i] + w;
    }
    return lefts;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cumulativeColumnLefts, columnIds, sideWidths, columnGroup]);

  // Slot assignments — built from the window + pin props when not supplied.
  const localSlots = React.useMemo<ReadonlyArray<number>>(() => {
    if (columnSlotAssignments) return columnSlotAssignments;
    const naturalCount = Math.max(0, winEnd - winStart);
    const islandActive =
      pinnedColumnIndex != null &&
      pinnedColumnIndex >= 0 &&
      pinnedColumnIndex < columnIds.length &&
      (pinnedColumnIndex < winStart || pinnedColumnIndex >= winEnd);
    const total = naturalCount + (islandActive ? 1 : 0);
    const arr = new Array<number>(total);
    for (let i = 0; i < naturalCount; i++) arr[i] = winStart + i;
    if (islandActive) arr[naturalCount] = pinnedColumnIndex as number;
    return arr;
  }, [columnSlotAssignments, winStart, winEnd, pinnedColumnIndex, columnIds.length]);

  const effectiveSlotCount = columnSlotCount ?? localSlots.length;
  const effectiveSlotAssignments = localSlots;
  const effectiveCumulativeLefts = localCumulativeLefts;
  const rowTotalWidth =
    effectiveCumulativeLefts.length > 0
      ? effectiveCumulativeLefts[effectiveCumulativeLefts.length - 1]
      : sideTotalWidth;

  // Window-origin row box.
  // A row used to be as wide as the ENTIRE column set — 1,000,238 px at 10,000
  // columns, once per pooled row. It is now positioned at the committed
  // window's first column and is only as wide as that window; slot offsets
  // inside it are window-relative. A slot's absolute content position is
  // unchanged (`origin + (colLeft - origin)`), so the header — which keeps
  // absolute coordinates — still aligns, and the horizontal scroll range still
  // comes from the body container's own `width: totalWidth`.
  // Origin/span come from the slots ACTUALLY ASSIGNED, not from the
  // `columnWindowStart` / `columnWindowEnd` props: the pinned path does not
  // receive those props, so deriving from them put the row box at 0 while
  // `useColumnWindow`'s imperative writer used the real window origin — cells
  // landed a window's width to the left and the pane rendered blank
  // Both sides now use this same rule.
  const { windowOriginPx, windowSpanPx } = React.useMemo(() => {
    let minCol = -1;
    let maxCol = -1;
    for (let i = 0; i < effectiveSlotAssignments.length; i++) {
      const c = effectiveSlotAssignments[i];
      if (c < 0) continue;
      if (minCol < 0 || c < minCol) minCol = c;
      if (c > maxCol) maxCol = c;
    }
    if (minCol < 0) return { windowOriginPx: 0, windowSpanPx: rowTotalWidth };
    const origin = effectiveCumulativeLefts[minCol] ?? 0;
    const right = effectiveCumulativeLefts[maxCol + 1] ?? rowTotalWidth;
    return { windowOriginPx: origin, windowSpanPx: Math.max(0, right - origin) };
  }, [effectiveSlotAssignments, effectiveCumulativeLefts, rowTotalWidth]);
  // Transform, not `left` — see the note in PooledVirtualRowRenderer: `left`
  // and `width` are layout-affecting and writing them per commit re-laid out
  // every row subtree. Width is a high-water mark for the same reason.
  const spanHighWaterRef = React.useRef(0);
  if (windowSpanPx > spanHighWaterRef.current) spanHighWaterRef.current = windowSpanPx;
  // The high-water width must still be clamped to the content edge.
  // The width only ever grows, but the ORIGIN moves right as the window advances.
  // Within one band-width of the last column the window's span shrinks (there are
  // fewer columns left) while the high-water mark keeps the widest span ever seen,
  // so `origin + highWater` runs PAST the last column. The row box is in flow, so
  // that directly enlarges the scroll container's `scrollWidth` — measured on the
  // unpinned path at 30 columns: origin 1938 + width 2138 = 4076 against a correct
  // total of 3238, i.e. 838px of empty scrollable space after the last column. It
  // is self-feeding: the extra space lets the user scroll further, which advances
  // the origin, which extends the box again.
  //
  // Clamping preserves the optimisation the high-water mark exists for — mid-content
  // the clamp is inert and the width still does not churn per commit — and only bites
  // in the last band-width, where a handful of commits re-lay out and the cost is
  // irrelevant. Removing the high-water mark instead would reintroduce the per-commit
  // relayout that was measured at
  // 92% of commit time.
  const rowBoxWidthPx = Math.min(
    spanHighWaterRef.current,
    Math.max(0, rowTotalWidth - windowOriginPx)
  );

  return (
    <>
      {table.getRowModel().rows.map((row, displayIdx) => {
        const rowCache = rowCacheRef.current;
        if (rowCache.epoch !== rowEpoch) {
          rowCache.epoch = rowEpoch;
          rowCache.byRow.length = 0;
        }
        const cachedRow = rowCache.byRow[displayIdx];
        if (cachedRow !== undefined) return cachedRow;

        // `rowIndex` (and `data-row-index`) emitted by both renderers is the
        // DISPLAY position (`[0, displayRowCount)`), aligning
        // NonVirtualRowRenderer with PooledVirtualRowRenderer. The table model's
        // `row.index` (RAW data position) is preserved verbatim for row
        // identity / key generation purposes — only the `rowIndex` propagated
        // to event handlers and the `data-row-index` attribute switch.
        const rowIndex = displayIdx;
        const rowEvenOddClass = rowIndex % 2 === 0 ? 'gf-row-even' : 'gf-row-odd';
        const rowSelectedClass = engineCommands.isRowSelected(rowIndex) ? 'gf-row-selected' : '';
        // Conditional-formatting: per-row consumer class.
        // Composed AFTER the interaction-state classes so consumer classes
        // layer on top in the className chain.
        const cfRowClass = getRowClass
          ? normalizeClassResult(getRowClass(row.original, rowIndex))
          : '';

        // Composed ref callback: registers the row element with the column-
        // window coordinator so `applyColumnTransforms` can iterate it on
        // scroll. Unlike `PooledVirtualRowRenderer` (which uses the row pool's
        // slot index as the registry key because rows recycle), Path 3 rows
        // are 1:1 with data rows — each rendered row is its own DOM node and
        // does NOT recycle. The data `rowIndex` is the stable, unique key.
        // Only relevant on the slot-pool path; the fallback path has no slot
        // DOM for the coordinator to mutate.
        const composedRowRef = getComposedRowRef(rowIndex);

        // Shared-pool pattern (slot-pool path): row is a
        // positioning context for absolute-positioned slot wrappers; not a
        // flex container. The row is placed at the committed window's origin
        // and sized to the window; the
        // horizontal scroll range comes from the body container's own width,
        // not from a million-pixel-wide row box per row.
        //
        // Fallback path: pre-v1 `display: flex` row layout — preserves
        // byte-identical behavior for callers that have not wired column-virt
        // (Path 4 / pinned-pane consumers).
        const resolvedRowHeightPx = getRowHeightPx?.(rowIndex) ?? rowHeightPx;

        const rowStyle: React.CSSProperties = useSlotPool
          ? {
              position: 'relative',
              transform: `translateX(${windowOriginPx}px)`,
              width: `${rowBoxWidthPx}px`,
              height: `${resolvedRowHeightPx}px`,
              boxSizing: 'border-box',
              ...config?.styles?.row,
            }
          : {
              width: `${sideTotalWidth}px`,
              height: `${resolvedRowHeightPx}px`,
              display: 'flex',
              flexDirection: 'row',
              boxSizing: 'border-box',
              ...config?.styles?.row,
            };

        // One accessible row per logical row. On the pinned layout the owner pane's row is
        // `role="row"` and owns the other panes' rows (`role="none"`, keyed by display row);
        // see a11y/paneRows.
        const rowAttrs = paneRowAttrs(ariaRowLink, `r${rowIndex}`);
        const isAccessibleRow = rowAttrs.role === 'row';
        const builtRow = (
          <div
            key={`${side}-${row.id}`}
            ref={composedRowRef as React.RefCallback<HTMLDivElement>}
            {...rowAttrs}
            // `aria-rowindex` and `aria-selected` only on the accessible row. 1-indexed per WAI-ARIA.
            aria-rowindex={isAccessibleRow ? rowIndex + 1 : undefined}
            // `aria-selected` on the row when row selection is enabled.
            aria-selected={
              isAccessibleRow && effectiveSelectionRow !== 'none'
                ? engineCommands.isRowSelected(rowIndex)
                : undefined
            }
            data-row-index={rowIndex}
            className={[
              'gf-non-virtual-row',
              'gf-table-row',
              rowEvenOddClass,
              rowSelectedClass,
              cfRowClass,
            ]
              .filter(Boolean)
              .join(' ')
              .trim()}
            onMouseEnter={onRowMouseEnter ? () => onRowMouseEnter(rowIndex) : undefined}
            onMouseLeave={onRowMouseLeave ? () => onRowMouseLeave(rowIndex) : undefined}
            style={rowStyle}
          >
            <GridErrorBoundary
              scope="row"
              rowIndex={rowIndex}
              onError={onRowError}
              fallback={<RowErrorFallback rowIndex={rowIndex} columnCount={columnIds.length} />}
            >
            {(() => {
              // Body cell renderer — single source of truth for per-column emission.
              // The window slice and the optional pinned-island both pass through here.
              const renderBodyCellForId = (columnId: string): React.ReactNode => {
                const cell = getRowCellById(table, row, columnId);
                if (!cell) return null;
                const size = sideWidths[columnId] ?? cell.column.getSize();
                const rowOriginal = row.original;
                const globalColIdx = globalColumnIndexById.get(cell.column.id) ?? 0;

                if (columnId === checkboxColumnId) {
                  const checked = engineCommands.isRowSelected(rowIndex);
                  const rangeOn = config?.selection?.cell !== 'none';
                  const inRange = rangeOn && engineCommands.isCellInRange(rowIndex, globalColIdx);
                  const rangeEdges = rangeOn
                    ? getRangeEdgeClasses(rowIndex, globalColIdx, engineCommands.isCellInRange)
                    : '';
                  const focusedCell = engineState.getFocusedCell();
                  const isFocused =
                    rangeOn &&
                    focusedCell?.rowIndex === rowIndex &&
                    focusedCell?.columnId === columnId;
                  return (
                    <div
                      key={cell.id}
                      role="none"
                      className={'gf-table-cell' + (inRange ? ' gf-cell-host-in-range' : '')}
                      data-row-index={rowIndex}
                      data-column-id={columnId}
                      data-col-index={globalColIdx}
                      onMouseEnter={(e) => {
                        onCellPointerEnter?.(rowIndex, columnId);
                        onCheckboxCellDragEnter?.(rowIndex, globalColIdx, e);
                      }}
                      onMouseLeave={onCellPointerLeave ? () => onCellPointerLeave(rowIndex, columnId) : undefined}
                      style={{ minWidth: size, width: size, maxWidth: size, boxSizing: 'border-box' }}
                    >
                      {/* tabIndex on the INNER .gf-cell mirrors BaseCell.tsx:81
                          (where data cells put their tabIndex). focusCellDom calls .focus()
                          on `.gf-cell` directly, so the tabIndex must live there.
                          It was initially put on the outer wrapper, which was a no-op.
                          onMouseDown routes to the standard cell focus chain so clicking
                          anywhere in the cell area (not just the input) moves engine focus
                          and clears the previously-focused cell's chrome. */}
                      <div
                        className={[
                          'gf-cell',
                          inRange && 'gf-cell-in-range',
                          rangeEdges,
                          isFocused && 'gf-cell-focused',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        tabIndex={0}
                        // The focused element is the gridcell (not the wrapper above).
                        role="gridcell"
                        aria-colindex={globalColIdx + 1}
                        // Same pair the wrapper carries, so `[role=gridcell][data-row-index][data-column-id]` still matches this cell.
                        data-row-index={rowIndex}
                        data-column-id={columnId}
                        onMouseDown={(e) => {
                          if (e.button !== 0) return;
                          onCellMouseDown(rowIndex, columnId, globalColIdx, e);
                        }}
                        onFocus={(e) => {
                          // Only the cell div itself (native Tab / focusCellDom). A
                          // click on the input is already synced by its onMouseDown, and a
                          // shift+click must leave focus/anchor to the row-range logic below.
                          if (e.target !== e.currentTarget) return;
                          onCellFocus(rowIndex, columnId, globalColIdx, e);
                        }}
                        style={{ justifyContent: 'center' }}
                      >
                        <input
                          className="gf-selection-checkbox"
                          type="checkbox"
                          // Names the row (WCAG 4.1.2); wording in `gridMessages.selectRow`.
                          aria-label={getRowSelectLabel(table, row, rowIndex, checkboxColumnId, config?.formatting?.defaultLocale, globalColumnIndexById)}
                          tabIndex={-1}
                          checked={checked}
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            // Shift on the input never starts a cell range.
                            // In `single` it only moves focus; preventDefault stops the native input
                            // focus that would paint a second ring.
                            if (!e.shiftKey) {
                              onCellMouseDown(rowIndex, columnId, globalColIdx, e);
                            } else if (effectiveSelectionRow !== 'multi') {
                              e.preventDefault();
                              engineCommands.focusCell(rowIndex, columnId, globalColIdx);
                              onFocusCell(rowIndex, columnId, globalColIdx);
                            }
                            if (effectiveSelectionRow !== 'multi') {
                              shiftCheckboxRowRangeActiveRef.current = false;
                              return;
                            }
                            if (e.shiftKey) {
                              const anchor =
                                checkboxRowAnchorRef.current ??
                                engineState.getRowSelectionAnchor() ??
                                rowIndex;
                              if (anchor === rowIndex) {
                                shiftCheckboxRowRangeActiveRef.current = true;
                                e.preventDefault();
                                return;
                              }
                              engineCommands.setRowRangeSelection(anchor, rowIndex, 'replace');
                              shiftCheckboxRowRangeActiveRef.current = true;
                              e.preventDefault();
                            } else {
                              shiftCheckboxRowRangeActiveRef.current = false;
                            }
                          }}
                          onChange={() => {
                            if (shiftCheckboxRowRangeActiveRef.current) {
                              shiftCheckboxRowRangeActiveRef.current = false;
                              return;
                            }
                            // Single-mode: genuine toggle (matches the keyboard Space handler).
                            // Click + Space + arrow-nav-Space all converge
                            // on the same toggle semantics.
                            if (effectiveSelectionRow === 'multi') {
                              engineCommands.toggleRow(rowIndex);
                            } else if (engineCommands.isRowSelected(rowIndex)) {
                              engineCommands.clearRowSelection();
                            } else {
                              engineCommands.selectRow(rowIndex);
                            }
                            checkboxRowAnchorRef.current = rowIndex;
                          }}
                          onClick={(e) => e.stopPropagation()}
                        />
                      </div>
                    </div>
                  );
                }
                // Conditional-formatting: per-cell consumer class.
                // Composed via `cellClassName` slot on
                // `GridBodyCell` (which forwards it on the cell DOM).
                const colDef = cell.column.columnDef as GridColumn<any>;
                const cellValue = cell.getValue();
                let cfCellClass = '';
                if (getCellClass) {
                  cfCellClass = normalizeClassResult(
                    getCellClass(rowOriginal, colDef, cellValue)
                  );
                }
                return (
                  <GridBodyCell
                    key={cell.id}
                    as="div"
                    cell={cell}
                    rowIndex={rowIndex}
                    columnId={columnId}
                    globalColIdx={globalColIdx}
                    size={size}
                    engineState={engineState}
                    engineCommands={engineCommands}
                    config={config}
                    isCellEditable={isCellEditable}
                    rowOriginal={rowOriginal}
                    onCellMouseDown={onCellMouseDown}
                    onFocusCell={onFocusCell}
                    onCellClick={onCellClick}
                    onClearSelectionBeforeEdit={onClearSelectionBeforeEdit}
                    onStartEdit={onStartEdit}
                    getNextInteractionId={getNextInteractionId}
                    onCellPointerEnter={onCellPointerEnter}
                    onCellPointerLeave={onCellPointerLeave}
                    extraCellStyle={POINTER_EVENTS_AUTO}
                    editingActivation={config?.editing?.activation}
                    cellClassName={cfCellClass}
                    decorateCell={decorateCell}
                  />
                );
              };

              // Fallback path: direct keyed iteration over every column. Used
              // when caller does not pass `columnSlotCount` (column-virt not
              // wired — Path 4 / pinned-pane consumers). Byte-identical to
              // the pre-v1 layout. The row's outer `display: flex` (set
              // above) drives horizontal cell layout via the explicit
              // per-cell `width: size`.
              if (!useSlotPool) {
                return columnIds.map((columnId) => renderBodyCellForId(columnId));
              }

              // Shared-pool slot iteration. Each cell slot is a stable
              // `<div data-slot-index="..." style="position:absolute; ...">`.
              // The slot wrapper carries the absolute positioning;
              // `applyColumnTransforms` mutates its inline `transform` + `width`
              // synchronously in the scroll handler. The inner cell DOM (the
              // `<div data-row-index data-column-id ...>` wrapper from
              // `renderBodyCellForId`) is unchanged from the prior keyed
              // iteration — tests querying `[data-row-index][data-column-id]`
              // continue to find cells inside the slot wrapper.
              // Second level: a column shift changes `rowEpoch`, so
              // the row above rebuilds — but only the slots whose COLUMN moved
              // need new cells. Unchanged slots return the identical element
              // and React bails on them without descending.
              const cellCache = cellCacheRef.current;
              if (cellCache.epoch !== cellEpoch) {
                cellCache.epoch = cellEpoch;
                cellCache.byRow.length = 0;
              }
              let rowSlotCache = cellCache.byRow[displayIdx];
              if (!rowSlotCache) {
                rowSlotCache = [];
                cellCache.byRow[displayIdx] = rowSlotCache;
              }
              const slotNodes: React.ReactNode[] = [];
              for (let s = 0; s < effectiveSlotCount; s++) {
                const colIdx = effectiveSlotAssignments[s];
                const normalizedColIdx =
                  colIdx == null || colIdx < 0 || colIdx >= columnIds.length ? -1 : colIdx;
                const cachedSlot = rowSlotCache[s];
                if (cachedSlot && cachedSlot.colIdx === normalizedColIdx) {
                  slotNodes.push(cachedSlot.node);
                  continue;
                }
                if (colIdx == null || colIdx < 0 || colIdx >= columnIds.length) {
                  // Unused slot — render an empty slot div so the React key
                  // stays stable across pool transitions.
                  const emptyNode = (
                    <div
                      key={`cell-slot-${s}`}
                      data-slot-index={s}
                      // Layout-only slot, `role="none"`: a generic node here stops VoiceOver moving down a column.
                      role="none"
                      style={{
                        position: 'absolute',
                        top: 0,
                        height: '100%',
                        transform: 'translateX(-9999px)',
                        width: 0,
                        visibility: 'hidden',
                      }}
                    />
                  );
                  rowSlotCache[s] = { colIdx: -1, node: emptyNode };
                  slotNodes.push(emptyNode);
                  continue;
                }
                const columnId = columnIds[colIdx];
                const absLeftPx = effectiveCumulativeLefts[colIdx] ?? 0;
                const rightPx = effectiveCumulativeLefts[colIdx + 1] ?? absLeftPx;
                const widthPx = Math.max(0, rightPx - absLeftPx);
                const leftPx = absLeftPx - windowOriginPx;
                const cellNode = (
                  <div
                    key={`cell-slot-${s}`}
                    data-slot-index={s}
                    // Layout-only slot, `role="none"`: a generic node here stops VoiceOver moving down a column.
                    role="none"
                    style={{
                      position: 'absolute',
                      top: 0,
                      height: '100%',
                      transform: `translateX(${leftPx}px)`,
                      width: widthPx,
                      // `display: flex` makes inner `.gf-table-cell` stretch
                      // to 100% of the slot height (default align-items: stretch).
                      // Mirrors the body's slot-wrapper fix for the cell-height bug.
                      display: 'flex',
                    }}
                  >
                    {renderBodyCellForId(columnId)}
                  </div>
                );
                rowSlotCache[s] = { colIdx, node: cellNode };
                slotNodes.push(cellNode);
              }
              return slotNodes;
            })()}
            </GridErrorBoundary>
          </div>
        );
        rowCache.byRow[displayIdx] = builtRow;
        return builtRow;
      })}
    </>
  );
}

/**
 * Memoized wrapper. Without this, every Grid re-render (focusVersion bump, etc.) re-renders
 * the full row tree — for large datasets that's expensive enough to throttle browser repaints
 * during held-key keyboard navigation, leaving the focus chrome (.gf-cell-focused class)
 * visually stuck even though the DOM is being updated correctly. With memo: pure focus changes
 * don't reach this component (engineState reference is stable when only the focused-cell ref
 * changes), and the imperative class apply (focusCellDom + handleCellMouseDown) owns chrome
 * on the hot path — mirroring how PooledVirtualRowRenderer + applyFocus operates for Path 2.
 *
 * Custom comparator mirrors PooledVirtualRowRenderer's: compares table.getRowModel().rows
 * reference (changes on sort/filter even when table object is reused), engineState fields that
 * affect render (selection, editing, validation), engineCommands (memoized in useGridEngine),
 * and stable handler references. Focus chrome (gf-cell-focused) updates imperatively;
 * everything else still goes through React.
 *
 * Column-virtualization (memo lockstep + shared pool): the comparator
 * re-renders when the slot pool's content assignments change. The hook returns a stable
 * `slotAssignments` reference within the same window, so shallow equality is sufficient.
 * `columnWindowStart` / `columnWindowEnd` / `pinnedColumnIndex` are kept in the comparator as
 * cross-checks — when any shifts, the slot pool also shifts; including them is defensive
 * against future hook variants that decouple window state from slot assignments.
 */
export const NonVirtualRowRenderer = React.memo(
  NonVirtualRowRendererInner,
  (prev, next) =>
    prev.side === next.side &&
    prev.rowsSnapshot === next.rowsSnapshot &&
    prev.columnGroup === next.columnGroup &&
    prev.sideWidths === next.sideWidths &&
    prev.sideTotalWidth === next.sideTotalWidth &&
    prev.rowHeightPx === next.rowHeightPx &&
    prev.getRowHeightPx === next.getRowHeightPx &&
    prev.globalColumnIndexById === next.globalColumnIndexById &&
    prev.config === next.config &&
    prev.engineState.editingCell === next.engineState.editingCell &&
    prev.engineState.isEditing === next.engineState.isEditing &&
    prev.engineState.validationError === next.engineState.validationError &&
    prev.engineState.rangeSelection === next.engineState.rangeSelection &&
    prev.engineState.selectedRowKeys === next.engineState.selectedRowKeys &&
    prev.engineState.isSelecting === next.engineState.isSelecting &&
    prev.engineCommands === next.engineCommands &&
    prev.effectiveSelectionRow === next.effectiveSelectionRow &&
    prev.checkboxColumnId === next.checkboxColumnId &&
    prev.checkboxRowAnchorRef === next.checkboxRowAnchorRef &&
    prev.shiftCheckboxRowRangeActiveRef === next.shiftCheckboxRowRangeActiveRef &&
    prev.isCellEditable === next.isCellEditable &&
    prev.onCellMouseDown === next.onCellMouseDown &&
    prev.onFocusCell === next.onFocusCell &&
    prev.onCellFocus === next.onCellFocus &&
    prev.onCellClick === next.onCellClick &&
    prev.onClearSelectionBeforeEdit === next.onClearSelectionBeforeEdit &&
    prev.onStartEdit === next.onStartEdit &&
    prev.getNextInteractionId === next.getNextInteractionId &&
    prev.onRowMouseEnter === next.onRowMouseEnter &&
    prev.onRowMouseLeave === next.onRowMouseLeave &&
    prev.onCellPointerEnter === next.onCellPointerEnter &&
    prev.onCheckboxCellDragEnter === next.onCheckboxCellDragEnter &&
    prev.onCellPointerLeave === next.onCellPointerLeave &&
    prev.onRowError === next.onRowError &&
    // ─── Column virtualization shared-pool (lockstep) ───
    prev.columnWindowStart === next.columnWindowStart &&
    prev.columnWindowEnd === next.columnWindowEnd &&
    prev.pinnedColumnIndex === next.pinnedColumnIndex &&
    prev.columnSlotCount === next.columnSlotCount &&
    prev.columnSlotAssignments === next.columnSlotAssignments &&
    prev.cumulativeColumnLefts === next.cumulativeColumnLefts &&
    prev.registerRowElement === next.registerRowElement &&
    // ─── Conditional formatting (memo comparator extension) ───
    // Callback identity participates so consumers wrapping callbacks in
    // `useCallback` preserve the memo; new identities invalidate row memos
    // (the documented memoization contract).
    prev.getRowClass === next.getRowClass &&
    prev.getCellClass === next.getCellClass &&
    // The module's per-cell decoration: one identity for the whole CF input set.
    prev.decorateCell === next.decorateCell &&
    prev.ariaRowLink === next.ariaRowLink
);
