import React, { useRef, useLayoutEffect, useEffect, useCallback, useState } from 'react';
import type { Table } from '@gridforge/react-core';
import { getRowCellById } from './lazyCellLookup';
import type {
  GridColumn,
  GridEngineState,
  GridEngineCommands,
  GridConfig,
  GridDomRef,
} from '@gridforge/react-core';
import { useVirtualRowPool, getColumnId, getRangeEdgeClasses } from '@gridforge/react-core';
import type { GridInteractionResult } from '../modules/gridModule';
import type { ColumnWidthMap } from '@gridforge/core';
import { GridBodyCell } from './GridBodyCell';
import { GridErrorBoundary } from './GridErrorBoundary';
import {
  createFocusPairsGetter,
  readNeighbourTargets,
  syncNeighbourMarks,
} from './focusPairsCache';
import { RowErrorFallback } from './RowErrorFallback';
import { getRowSelectLabel } from '../a11y/rowSelectLabel';
import { paneRowAttrs, type PaneRowLink } from '../a11y/paneRows';
import { normalizeClassResult } from '../utils/normalizeClassResult';

/**
 * Imperative API exposed by PooledVirtualRowRenderer to its parent.
 *
 * Mirrors the pool's existing imperative pattern (applyTransforms, applyHover):
 * per-row visual state that does not require row CONTENT to re-render is applied
 * directly to slot DOM nodes, bypassing React reconciliation. This keeps the pool's
 * memo equality focused on content concerns and lets focus chrome update without
 * forcing a re-render across all slots.
 */
/** Module-level so `GridBodyCell`'s memo comparator can compare it by reference. */
const POINTER_EVENTS_AUTO: React.CSSProperties = { pointerEvents: 'auto' };

/** The row box ends at the last column, never past it (see the caller). */
export function capRowBoxWidth(
  highWaterPx: number,
  rowTotalWidthPx: number,
  originPx: number
): number {
  return Math.min(highWaterPx, Math.max(0, rowTotalWidthPx - originPx));
}

export interface PooledRendererApi {
  /** Re-derives focus chrome from engineState.getFocusedCell() and applies it to the matching slot's cell. */
  applyFocus: () => void;
}

/**
 * Per-pane handle for shared-pool topology (Path 1, pinned columns).
 *
 * In shared-pool mode (`externalSlotAssignments` is provided), the parent coordinator owns
 * all imperative logic — applyTransforms, applyFocus, applyRowSelection, applyHover,
 * rebindFocusAfterPoolAdvance — and operates uniformly across the three pane DOM trees.
 * Each pane's renderer just needs to expose its slot div refs so the coordinator can
 * iterate them.
 */
export interface PaneApi {
  /** DOM refs for this pane's slot row divs, indexed by slot index. */
  slotDivRefs: React.MutableRefObject<(HTMLDivElement | null)[]>;
}

export interface PooledVirtualRowRendererProps {
  side: 'left' | 'center' | 'right';
  columnGroup: GridColumn<any>[];
  sideWidths: ColumnWidthMap;
  sideTotalWidth: number;
  scrollContainerRef: GridDomRef<HTMLElement>;
  rowHeight: number;
  viewportHeight: number;
  headerHeight: number;
  overscan: number;
  pinnedRowIndex: number | null;
  enableDynamicRowHeight: boolean | undefined;
  measureRowElement: (node: HTMLElement | null | undefined) => void;
  table: Table<any>;
  /**
   * Snapshot of `table.getRowModel().rows` captured at PARENT render time.
   * Required so the React.memo comparator can detect sort/filter changes — a comparison
   * against `prev.table.getRowModel().rows === next.table.getRowModel().rows` always
   * returns true because `table` is a stable reference (the table model reuses the object), so
   * both calls read the SAME current state. Snapshotting at parent render captures the
   * row reference AT THAT MOMENT, which the table model swaps on sort/filter state changes.
   */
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
  onRowMouseEnter: (rowIndex: number) => void;
  onRowMouseLeave: (rowIndex: number) => void;
  /** Cell-pointer hover (set/clear `data-cell-pointer-hovered`). CSS cell-band rules
   *  consume this attribute only — no `:hover` fallback — so virtualized scroll cannot
   *  paint a stale browser-`:hover` on a recycled cell. */
  onCellPointerEnter: (rowIndex: number, colId: string) => void;
  onCheckboxCellDragEnter?: (rowIndex: number, colIdx: number, e: React.MouseEvent) => void;
  onCellPointerLeave: (rowIndex: number, colId: string) => void;
  /** Clears `data-cell-pointer-hovered` from every cell in the container. Path 2 calls this
   *  on pool advance; Path 1 routes through the shared-pool coordinator. */
  clearAllCellPointerHovered?: () => void;
  /** Parent-owned ref slot. The pool writes its imperative API here on mount; parent calls .current?.applyFocus() on focus changes. Path 2 only. */
  poolApiRef?: React.MutableRefObject<PooledRendererApi | null>;
  /**
   * Shared-pool inputs (Path 1, pinned columns). When supplied, this renderer skips its
   * own useVirtualRowPool hook output (the hook is still called for Rules-of-Hooks
   * compliance but its result is discarded) and consumes the supplied slot data instead.
   * The parent coordinator owns scroll handling and all imperative DOM updates across panes;
   * this renderer only renders slot DOM and exposes its refs via paneApiRef.
   */
  externalSlotAssignments?: ReadonlyArray<number>;
  externalSlotCount?: number;
  /** Per-pane handle for the shared-pool coordinator. Required when externalSlotAssignments is set; ignored otherwise. */
  paneApiRef?: React.MutableRefObject<PaneApi | null>;
  /** Per-row error-boundary onError handler. Routes assertive a11y announcements
   *  through the grid status region. */
  onRowError?: (error: Error, info: { scope: 'row' | 'grid'; rowIndex?: number }) => void;
  // ─── Column virtualization ───
  // Same window/spacer/island fields the header consumes; body and header iterate in lockstep
  // off the same `useColumnWindow` result (`<ColumnWindowBoundary>`). Defaults (full window,
  // all spacers zero) preserve pre-v1 behavior when caller doesn't pass them.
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
  // The shared-pool refactor replaces the prior `windowIds.map()` keyed
  // iteration with a stable slot pool; cell slot DOM never unmounts during
  // horizontal scroll. When these props are omitted, the renderer falls back
  // to constructing slot data from `columnWindowStart` / `columnWindowEnd` /
  // `pinnedColumnIndex` so the migration is forward-compatible with callers
  // that have not yet wired the new fields. The hook-provided values are
  // preferred because the hook's `applyColumnTransforms` + scroll-handler
  // integration drive the imperative-mutation win.
  /**
   * Total slot count for the column-axis pool. Stable across scrolls within
   * the same window; changes only on window-resize / pin-toggle (which also
   * trigger a React commit). The renderer keys slot wrappers `slot-${slotIdx}`
   * — React never unmounts a slot during horizontal scroll within the same
   * window.
   */
  columnSlotCount?: number;
  /**
   * Per-slot column-index map. `columnSlotAssignments[s] = columnIndex` or
   * `-1` (unused). Updated via React state on window shifts; the imperative
   * `applyColumnTransforms` hook reads the latest from a ref mirror so scroll
   * events update slot transforms synchronously regardless of React's commit
   * timing.
   */
  columnSlotAssignments?: ReadonlyArray<number>;
  /**
   * Cumulative left offsets across all columns, length `columnCount + 1`.
   * Used to compute each slot's `transform: translateX(...)` and `width` in
   * the initial render and on React commits. The imperative
   * `applyColumnTransforms` (called from the scroll handler) uses the hook's
   * own ref of these offsets; this prop is consumed only during render.
   */
  cumulativeColumnLefts?: ReadonlyArray<number>;
  /**
   * Register the slot row's DOM element with the column-window coordinator
   * so imperative `applyColumnTransforms` can iterate it during scroll. The
   * key is the slot index (stable across pool advances). Returned by
   * `useColumnWindow.registerRowElement`. Omitting it disables imperative
   * scroll updates (transforms still apply via React on commit; only the
   * fast-scroll empty-space-elimination win is lost).
   */
  registerRowElement?: (key: number, el: HTMLElement | null) => () => void;
  /**
   * Conditional-formatting Basic callbacks. Threaded
   * verbatim from `<GridForge>` top-level props. Pool-renderer slot
   * reassignment under fast scroll re-evaluates the callback on slot
   * reassignment (pool reassignment produces
   * fresh per-row class strings; stale prior-occupant classes do not leak).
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

function PooledVirtualRowRendererInner({
  side,
  columnGroup,
  sideWidths,
  sideTotalWidth,
  scrollContainerRef,
  rowHeight,
  viewportHeight,
  headerHeight,
  overscan,
  pinnedRowIndex,
  enableDynamicRowHeight,
  measureRowElement,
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
  clearAllCellPointerHovered,
  poolApiRef,
  externalSlotAssignments,
  externalSlotCount,
  paneApiRef,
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
}: PooledVirtualRowRendererProps): React.ReactElement | null {
  const isSharedPool = externalSlotAssignments != null;

  // Always call useVirtualRowPool for Rules-of-Hooks compliance. When isSharedPool, its
  // output is discarded — the coordinator owns the pool. Pass rowCount=0 to short-circuit
  // any work it would do internally for unused values.
  const internalPool = useVirtualRowPool({
    rowCount: isSharedPool ? 0 : table.getRowModel().rows.length,
    rowHeight,
    viewportHeight,
    headerHeight,
    overscan,
    pinnedRowIndex,
  });
  const slotCount = externalSlotCount ?? internalPool.slotCount;
  const slotAssignments = externalSlotAssignments ?? internalPool.slotAssignments;
  const { syncAssignmentsForScrollTop, updatePoolStart } = internalPool;
  // Window start of the React-rendered `slotAssignments`. In shared-pool mode the
  // coordinator owns the pool and both effects below early-return, so the internal
  // pool's value is unused there.
  const poolStart = internalPool.poolStart;

  // engineState in a ref — applyFocus / rebindFocusAfterPoolAdvance run from stable
  // useCallback identities (so the parent's poolApiRef registration doesn't churn) and
  // from the scroll handler. They must read latest engine state, not stale closure values.
  const engineStateRef = useRef(engineState);
  engineStateRef.current = engineState;

  // Commands ref, same rationale as engineStateRef: `applyRowSelection` below
  // runs from a stable useCallback and must query the DISPLAY-in
  // `isRowSelected` command rather than read the selection set directly — the
  // set is RAW-keyed while slot assignments are DISPLAY indices.
  const engineCommandsRef = useRef(engineCommands);
  engineCommandsRef.current = engineCommands;

  // config ref so the imperative applyFocus path can read the active selection mode
  // without a closure capture. Mirrors the engineStateRef pattern.
  const configRef = useRef(config);
  configRef.current = config;

  // Memoised: a fresh array per render re-derived `localCumulativeLefts` on the
  // pinned panes every render, which reminted the slot/cell cache epochs and rebuilt
  // every pooled row on every range-drag step (Path 1).
  const columnIds = React.useMemo(
    () => columnGroup.map((c, i) => getColumnId(c, i)),
    [columnGroup]
  );

  // Column virtualization shared-pool (Path 2).
  //
  // The body iterates a stable slot pool whose DOM never unmounts during
  // horizontal scroll. Each slot is absolutely positioned via inline
  // `transform: translateX(...)` + `width`. The scroll handler (in
  // `useColumnWindow`) applies these styles imperatively so React's commit
  // timing does not gate scroll fluidity.
  //
  // Fallback path: when caller does not pass `columnSlotCount` /
  // `columnSlotAssignments` / `cumulativeColumnLefts`, the renderer derives
  // them locally from the window+pin props (or from columnGroup, when even
  // those are absent). This keeps tests and consumers that do not wire the
  // hook's shared-pool surface working at the cost of losing the imperative-
  // mutation perf win.
  const winStart = columnWindowStart ?? 0;
  const winEnd = columnWindowEnd ?? columnIds.length;

  // Cumulative left offsets — derived locally when not supplied. Used to
  // compute initial slot transforms.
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

  // Slot assignments — when not supplied, build from the window + pin props.
  // Natural slots fill `[winStart, winEnd)`; island slot (if pin is
  // out-of-window) is appended at `naturalCount`.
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
  // The row's X placement rides on `transform`, never on `left`, and its width
  // is a high-water mark — both are LAYOUT-affecting properties, and writing
  // them per commit forced a full layout of all 57 row subtrees (measured:
  // 92% of a commit's time was non-JS layout/paint). Transform-only movement
  // stays on the compositor. The band being wider than the current window is
  // the pre-existing behaviour anyway — rows used to span the entire column
  // set — and slot wrappers are absolutely positioned, so width does not
  // affect them.
  const spanHighWaterRef = useRef(0);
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
  const rowBoxWidthPx = capRowBoxWidth(spanHighWaterRef.current, rowTotalWidth, windowOriginPx);
  const windowOriginRef = useRef(0);
  windowOriginRef.current = windowOriginPx;

  // ─── Per-slot element cache ─────────────────────────────────────
  // A pool advance used to re-render EVERY slot row through React: `setPoolStart`
  // mints a new `slotAssignments` array, and the slot map below rebuilt all
  // ~60 rows × ~12 cells ≈ 3,100 fibers in one Immediate-priority commit.
  // Profiled: 40 such commits in 8s of
  // fast scroll, 118–148 ms each — the reported jank. Recycling N slots should
  // cost O(slots whose row actually changed), not O(all slots × all columns).
  //
  // The fix: cache each slot's rendered element and return the IDENTICAL element
  // reference while (a) the slot's row assignment and (b) every render-relevant
  // input are unchanged. React bails out of reconciling a child whose element
  // reference is unchanged, so unchanged slots cost nothing. The epoch object
  // below remints whenever any input that can alter row/cell OUTPUT changes —
  // the dependency list deliberately mirrors the render-relevant set the
  // `React.memo` comparator at the bottom of this file already maintains
  // (engineState is compared field-wise there for the same reason). Focus and
  // hover are absent by design: they are applied imperatively (`applyFocus`,
  // `applyHover`) and never flow through render.
  // `rangeSelection` is deliberately NOT an epoch input. A drag step used
  // to remint both epochs, rebuilding every pooled row and cell element. A row's cells
  // can only change when the row is in, or directly above/below, the range — this key
  // captures exactly that (plus the column span), so a step rebuilds only those rows
  // and `GridBodyCell`'s range-neighbourhood memo narrows it to the changed cells.
  const rangeForKey = engineState.rangeSelection;
  const rangeRowKey = (rowIndex: number): string => {
    if (!rangeForKey) return '';
    const r0 = Math.min(rangeForKey.startRow, rangeForKey.endRow);
    const r1 = Math.max(rangeForKey.startRow, rangeForKey.endRow);
    if (rowIndex < r0 - 1 || rowIndex > r1 + 1) return '';
    const c0 = Math.min(rangeForKey.startCol, rangeForKey.endCol);
    const c1 = Math.max(rangeForKey.startCol, rangeForKey.endCol);
    const inR = (r: number) => (r >= r0 && r <= r1 ? '1' : '0');
    return `${inR(rowIndex - 1)}${inR(rowIndex)}${inR(rowIndex + 1)}:${c0}:${c1}`;
  };

  const rowModelRows = table.getRowModel().rows;
  const slotRenderEpoch = React.useMemo(
    () => ({}),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      side,
      rowModelRows,
      columnGroup,
      sideWidths,
      rowTotalWidth,
      rowHeight,
      enableDynamicRowHeight,
      measureRowElement,
      globalColumnIndexById,
      config,
      engineState.editingCell,
      engineState.isEditing,
      engineState.validationError,
      engineState.selectedRowKeys,
      engineCommands,
      effectiveSelectionRow,
      checkboxColumnId,
      isCellEditable,
      onCellMouseDown,
      onFocusCell,
      onCellFocus,
      onCellClick,
      onClearSelectionBeforeEdit,
      onStartEdit,
      getNextInteractionId,
      onCellPointerEnter,
      onCheckboxCellDragEnter,
      onCellPointerLeave,
      onRowError,
      registerRowElement,
      effectiveSlotCount,
      effectiveSlotAssignments,
      effectiveCumulativeLefts,
      getRowClass,
      getCellClass,
      decorateCell,
      ariaRowLink,
    ]
  );
  const slotElementCacheRef = useRef<{
    epoch: unknown;
    rowIndexes: Array<number | undefined>;
    rangeKeys: Array<string | undefined>;
    elements: Array<React.ReactElement | undefined>;
  }>({ epoch: null, rowIndexes: [], rangeKeys: [], elements: [] });

  // ─── Per-column-slot cell element cache ────────
  // The row-level cache above flushes whenever `effectiveSlotAssignments`
  // changes — i.e. on EVERY column-window shift — and the rebuild re-created
  // every column slot of every pooled row (~22 slots x ~30 rows) although a
  // k-column shift changes exactly k slots per row. This second-level cache
  // keys each column-slot's built element on (row slot, rowIndex, colIdx) and
  // an epoch of every OTHER render-relevant input, so a k-column shift
  // rebuilds k cells per row and every other slot returns the IDENTICAL
  // element — React bails out on identical element references before even
  // reaching the GridBodyCell memo comparator.
  const cellLevelEpoch = React.useMemo(
    () => ({}),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      side,
      rowModelRows,
      columnGroup,
      sideWidths,
      rowTotalWidth,
      rowHeight,
      enableDynamicRowHeight,
      measureRowElement,
      globalColumnIndexById,
      config,
      engineState.editingCell,
      engineState.isEditing,
      engineState.validationError,
      engineState.selectedRowKeys,
      engineCommands,
      effectiveSelectionRow,
      checkboxColumnId,
      isCellEditable,
      onCellMouseDown,
      onFocusCell,
      onCellFocus,
      onCellClick,
      onClearSelectionBeforeEdit,
      onStartEdit,
      getNextInteractionId,
      onCellPointerEnter,
      onCheckboxCellDragEnter,
      onCellPointerLeave,
      onRowError,
      registerRowElement,
      effectiveSlotCount,
      effectiveCumulativeLefts,
      getRowClass,
      getCellClass,
      decorateCell,
    ]
  );
  const cellSlotCacheRef = useRef<{
    epoch: unknown;
    rows: Array<{ rowIndex: number; rangeKey: string; bySlot: Array<{ colIdx: number; node: React.ReactNode } | undefined> } | undefined>;
  }>({ epoch: null, rows: [] });

  // ─── Offscreen rows on a TELEPORT commit ────
  // `computePoolSize` allocates the visible rows plus `overscan` rows of runway
  // above and below (it was a full viewport each side before) — that
  // runway is why vertical scrolling does not show white, and the column axis
  // pays for it: a column
  // shift changes every row's slots, so a commit renders ~1,480 cells for a
  // viewport that shows ~230 (measured with the old three-viewport pool).
  //
  // On a TELEPORT commit only — the committed window shares no column with the
  // previous one, i.e. a scrollbar-thumb drag across a very wide grid — rows
  // outside the visible band keep their previous element. They are off screen,
  // so their stale columns cannot be seen, and the settle commit that
  // `useColumnWindow` already schedules 120 ms after the gesture stops
  // re-renders everything at full fidelity. Deferred slots are deliberately NOT
  // written to `slotElementCacheRef`, so any later commit rebuilds exactly them.
  //
  // Incremental scrolling is untouched: no teleport, no deferral, every row
  // renders as before. Disabled whenever the viewport height is unknown
  // (jsdom, first paint), so the documented contract and every test are
  // unchanged.
  const lastRowElementsRef = useRef<{
    epoch: unknown;
    rowIndexes: Array<number | undefined>;
    elements: Array<React.ReactElement | undefined>;
  }>({ epoch: null, rowIndexes: [], elements: [] });
  const prevColumnSpanRef = useRef<{ min: number; max: number } | null>(null);
  const lastScrollTopRef = useRef(0);

  // DOM ref per slot — populated by React ref callbacks during commit.
  const slotDivRefs = useRef<(HTMLDivElement | null)[]>([]);

  // Stable per-slot ref callbacks. An inline
  // ref callback rebuilt per render makes React detach (null) + reattach (el)
  // EVERY slot's ref on every slot-cache rebuild — each reattach re-registers
  // the row with the column-window registry, which re-applies all of its slot
  // transforms. That multiplied to rows × slots of redundant imperative DOM
  // work per column-window commit. Identity is stable per slot; bodies read
  // the latest measure callbacks through refs. Row callbacks are keyed on
  // `registerRowElement`: on Path 1 Grid passes it only
  // while column virtualization is active, so it flips between `undefined` and
  // the registry function when virtualization turns on or off after rows
  // mounted. A new identity makes React detach the old callbacks (null,
  // unregistering from the list they joined) and attach the new ones once, so
  // mounted rows join the registry and follow the header. `registerRowElement`
  // is stable while scrolling, so the gain holds. Each callback
  // captures the function it was created with and returns nothing, so React 18
  // and 19 both call it with null on detach. Placeholder and row slots keep DISTINCT
  // callbacks so a placeholder→row transition (same key, same DOM element)
  // still flips ref identity and React re-invokes it — with a shared callback
  // the row element would never reach `registerRowElement`.
  const measureRowElementRef = useRef(measureRowElement);
  measureRowElementRef.current = measureRowElement;
  const enableDynamicRowHeightRef = useRef(enableDynamicRowHeight);
  enableDynamicRowHeightRef.current = enableDynamicRowHeight;
  const placeholderRefCallbacksRef = useRef<Array<React.RefCallback<HTMLDivElement>>>([]);
  const rowRefCallbacks = React.useMemo<Array<React.RefCallback<HTMLDivElement>>>(
    () => [],
    // The dep is the point: a new `registerRowElement` must yield new callbacks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [registerRowElement]
  );
  const getPlaceholderRef = (slotIndex: number): React.RefCallback<HTMLDivElement> => {
    let cb = placeholderRefCallbacksRef.current[slotIndex];
    if (!cb) {
      cb = (el) => {
        slotDivRefs.current[slotIndex] = el;
        if (side === 'center' && enableDynamicRowHeightRef.current && el) {
          measureRowElementRef.current(el);
        }
      };
      placeholderRefCallbacksRef.current[slotIndex] = cb;
    }
    return cb;
  };
  const getComposedRowRef = (slotIndex: number): React.RefCallback<HTMLDivElement> => {
    let cb = rowRefCallbacks[slotIndex];
    if (!cb) {
      cb = (el) => {
        slotDivRefs.current[slotIndex] = el;
        if (side === 'center' && enableDynamicRowHeightRef.current && el) {
          measureRowElementRef.current(el);
        }
        registerRowElement?.(slotIndex, el);
      };
      rowRefCallbacks[slotIndex] = cb;
    }
    return cb;
  };

  // Live slot assignments — updated synchronously in the scroll handler so
  // applyTransforms always uses the latest positions even before React re-renders.
  const slotAssignmentsRef = useRef<ReadonlyArray<number>>(slotAssignments);
  // Window start of whatever `slotAssignmentsRef.current` currently holds. Kept in
  // LOCKSTEP with that ref — it cannot be recovered from the array, because a
  // `pinnedRowIndex` above the window sits in a slot and would read as the
  // smallest entry.
  const refPoolStartRef = useRef<number>(poolStart);
  // Row count the layout effect last saw; written only inside that effect.
  const committedRowCountRef = useRef(table.getRowModel().rows.length);

  const rowHeightRef = useRef(rowHeight);
  rowHeightRef.current = rowHeight;

  const headerHeightRef = useRef(headerHeight);
  headerHeightRef.current = headerHeight;

  // Row count in a ref — never stale inside the scroll/mousemove handlers and
  // avoids putting `table` in the useEffect dep array. (The row model changes on every sort, filter or data change;
  // keying the effect on it would tear down and re-register all event
  // listeners each time.)
  const rowCountRef = useRef(table.getRowModel().rows.length);
  rowCountRef.current = table.getRowModel().rows.length;

  // Currently hovered row index (-1 = none). Never triggers React re-renders.
  const currentHoveredRowRef = useRef<number>(-1);

  // Last known mouse clientY — read by scroll handler to recompute hover
  // as rows scroll past the cursor.
  const lastMouseYRef = useRef<number>(-1);

  // Cached container bounding rect updated by ResizeObserver so hover math
  // never calls getBoundingClientRect() mid-scroll (avoids forced reflow after
  // applyTransforms() mutates style.transform).
  const containerRectRef = useRef<DOMRect | null>(null);

  // Set true when scroll has advanced the pool window. The actual rebind runs from
  // useLayoutEffect (AFTER React commits the matching pool position), not from the
  // scroll handler. Calling .focus() before commit fires the cell's React onFocus
  // handler with a stale rowIndex closure, which then writes the wrong value to the
  // engine's focused cell ref — observed as "arrow nav jumps to opposite end".
  const needsRebindFocusRef = useRef(false);

  // ---------------------------------------------------------------------------
  // applyTransforms — repositions every slot div to rowIndex × rowHeight.
  // Called synchronously in the scroll handler (same paint frame) and from
  // useLayoutEffect (after React commits new cell content).
  // ---------------------------------------------------------------------------
  const applyTransforms = useCallback(() => {
    const assignments = slotAssignmentsRef.current;
    const rh = rowHeightRef.current;
    for (let s = 0; s < assignments.length; s++) {
      const el = slotDivRefs.current[s];
      if (!el) continue;
      const rowIndex = assignments[s];
      // X via the row's own `--gf-col-x` so this writer and the shared-pool
      // coordinator (Path 1 writes there) can never disagree about the origin.
      if (rowIndex < 0) {
        el.style.transform = 'translate(var(--gf-col-x, 0px), -9999px)';
        el.style.visibility = 'hidden';
      } else {
        el.style.transform = `translate(var(--gf-col-x, 0px), ${rowIndex * rh}px)`;
        el.style.visibility = '';
      }
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------------------------------------------------------------------------
  // applyHover — sets data-row-hovered on whichever slot currently holds rowIndex.
  // Direct slotDivRefs access — always correct even during pool advances before
  // React re-renders. No React state, no callbacks.
  // ---------------------------------------------------------------------------
  const applyHover = useCallback((rowIndex: number) => {
    const assignments = slotAssignmentsRef.current;
    for (let s = 0; s < assignments.length; s++) {
      const el = slotDivRefs.current[s];
      if (!el) continue;
      if (assignments[s] === rowIndex && rowIndex >= 0) {
        el.setAttribute('data-row-hovered', 'true');
      } else {
        el.removeAttribute('data-row-hovered');
      }
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------------------------------------------------------------------------
  // applyFocus — sets gf-cell-focused on the cell whose slot currently holds
  // (engineState.getFocusedCell()). Removes it from all other cells. Direct DOM
  // manipulation via slotDivRefs — same pattern as applyHover. Bypasses React
  // reconciliation so focus chrome can update without re-rendering N×M cells.
  //
  // Why this exists: focusedCellRef in useGridSelection is a useRef (not state) by
  // design — making it state would re-render on every focus move across all paths.
  // Grid.tsx bumps a focusVersion useState to force re-renders of non-memoized
  // renderers (legacy VirtualRowRenderer, NonVirtualRowRenderer). This pool is
  // memoized for content-stability reasons, so the bump alone does not reach it —
  // hence the imperative apply path.
  //
  // **Sole authority for focus chrome on the virtualized path.** React does NOT re-commit
  // pool cells on focus change (the pool is `React.memo`'d against pure focus
  // changes). If this function does not run, focus chrome never updates on
  // virtualized grids. **`aria-selected` mirroring is required** here too — the
  // ARIA grid pattern requires `aria-selected` on the gridcell
  // (the inner `.gf-cell`, not the wrapper) to stay in lockstep with
  // the focus class. See the `aria-selected` mirror block below. Removing this function (or the aria-mirror
  // block) is forbidden without engaging the performance rationale.
  // ---------------------------------------------------------------------------
  // Cached [wrapper, .gf-cell] pairs — see `focusPairsCache.ts`.
  const getFocusPairs = useState(createFocusPairsGetter)[0];

  const applyFocus = useCallback(() => {
    const state = engineStateRef.current;
    const focused = state.getFocusedCell();
    const focusedRow = focused?.rowIndex ?? -1;
    const focusedCol = focused?.columnId ?? '';

    // Mirror the focus class onto `aria-selected` on the gridcell (`.gf-cell`). The row renderer is memo'd
    // against pure focus changes, so React-rendered `aria-selected` stays stale —
    // imperative parity with the focus class keeps AT in sync. Only run when cell
    // selection is enabled; the `.gf-cell`'s `role="gridcell"` carries the attribute.
    const cellSelectionEnabled =
      configRef.current?.selection?.cell !== undefined &&
      configRef.current.selection.cell !== 'none';

    const assignments = slotAssignmentsRef.current;
    let targets: ReturnType<typeof readNeighbourTargets> | null = null;
    for (let s = 0; s < assignments.length; s++) {
      const slotEl = slotDivRefs.current[s];
      if (!slotEl) continue;
      targets ??= readNeighbourTargets(slotEl);
      const slotIsFocusedRow = assignments[s] === focusedRow && focusedRow >= 0;
      const pairs = getFocusPairs(slotEl);
      for (let i = 0; i < pairs.length; i++) {
        const [wrapper, cellEl] = pairs[i];
        const columnId = wrapper.getAttribute('data-column-id');
        syncNeighbourMarks(cellEl, `${assignments[s]}:${columnId}`, targets);
        const isFocusedCell = slotIsFocusedRow && columnId === focusedCol;
        // WRITE ONLY ON CHANGE. This runs on every pool advance (i.e. every
        // row scrolled) and visits every cell in the pool, but at most ONE of them is
        // focused — so the unconditional add/remove + setAttribute below used to issue
        // `slots × columns` DOM writes per advance to change at most two elements. Each
        // write invalidates style and pushes an accessibility-tree update, and the cost
        // scaled linearly with column count: measured 182 writes/advance at 10 columns
        // vs 518 at 30, which is the reported "smooth at 10, janky at 30". Reads
        // (`classList.contains` / `getAttribute`) are cheap and force no layout.
        if (cellEl.classList.contains('gf-cell-focused') !== isFocusedCell) {
          if (isFocusedCell) {
            cellEl.classList.add('gf-cell-focused');
          } else {
            cellEl.classList.remove('gf-cell-focused');
          }
        }
        if (cellSelectionEnabled && cellEl.getAttribute('role') === 'gridcell') {
          // Keep `aria-selected` in lockstep with focused-cell state (range-cell
          // selection still flows through React render via the rangeSelection memo dep).
          // The gridcell is the inner `.gf-cell`, not the wrapper.
          const next = isFocusedCell ? 'true' : 'false';
          if (cellEl.getAttribute('aria-selected') !== next) {
            cellEl.setAttribute('aria-selected', next);
          }
        }
      }
    }
  }, [getFocusPairs]);

  // ---------------------------------------------------------------------------
  // applyRowSelection — toggles gf-row-selected on slot row divs so the
  // visual stays attached to the correct row across pool advances without waiting
  // for React's re-render to commit the new className. Same pattern + rationale
  // as applyFocus (scroll-driven slot reassignment vs React commit lag).
  // ---------------------------------------------------------------------------
  const applyRowSelection = useCallback(() => {
    const isRowSelected = engineCommandsRef.current.isRowSelected;
    const assignments = slotAssignmentsRef.current;
    for (let s = 0; s < assignments.length; s++) {
      const slotEl = slotDivRefs.current[s];
      if (!slotEl) continue;
      // DISPLAY index — query through the command, which owns the translation.
      const rowIdx = assignments[s];
      // `isRowSelected` is dev's identity-keyed predicate; the write-on-change guard is
      // separate. Both are needed — the predicate decides *what* is selected, the guard
      // decides whether the DOM needs touching at all.
      const isSelected = rowIdx >= 0 && isRowSelected(rowIdx);
      // Write only on change — same rationale as applyFocus above.
      if (slotEl.classList.contains('gf-row-selected') !== isSelected) {
        if (isSelected) {
          slotEl.classList.add('gf-row-selected');
        } else {
          slotEl.classList.remove('gf-row-selected');
        }
      }
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------------------------------------------------------------------------
  // rebindFocusAfterPoolAdvance — when pool advances and the slot that previously
  // held the focused row is reassigned to a different row, browser focus is stuck
  // on a recycled DOM node now displaying the wrong row. :focus-within would then
  // visually "follow the slot" instead of the row. Re-target browser focus to the
  // slot now holding the engine focused cell, or blur if it has scrolled out of
  // the pool window.
  //
  // Skipped while editing: the editor input/widget owns focus during edit; moving
  // it would terminate the edit session.
  // ---------------------------------------------------------------------------
  const rebindFocusAfterPoolAdvance = useCallback(() => {
    const state = engineStateRef.current;
    if (state.editingCell != null) return;
    const focused = state.getFocusedCell();
    if (!focused) return;

    const activeEl = (typeof document !== 'undefined' ? document.activeElement : null) as HTMLElement | null;
    if (!activeEl) return;
    const container = scrollContainerRef.current;
    if (!container || !container.contains(activeEl)) return;

    // Find which slot DOM contains the active element, then read the row index from
    // slotAssignmentsRef (live state) — NOT from data-row-index (React-rendered DOM
    // attribute, lags one RAF behind during fast scroll). Reading the DOM attribute
    // here would compare stale-attribute vs. fresh-engine-state and return early
    // when the slot has actually been reassigned, leaving focus on the wrong row.
    const assignments = slotAssignmentsRef.current;
    let activeSlotIdx = -1;
    for (let s = 0; s < assignments.length; s++) {
      const slotEl = slotDivRefs.current[s];
      if (slotEl && slotEl.contains(activeEl)) {
        activeSlotIdx = s;
        break;
      }
    }
    if (activeSlotIdx < 0) return;
    const activeRowIdx = assignments[activeSlotIdx];
    if (activeRowIdx === focused.rowIndex) return;

    let targetSlot = -1;
    for (let s = 0; s < assignments.length; s++) {
      if (assignments[s] === focused.rowIndex) {
        targetSlot = s;
        break;
      }
    }
    if (targetSlot < 0) {
      activeEl.blur();
      return;
    }
    const slotEl = slotDivRefs.current[targetSlot];
    if (!slotEl) return;
    const wrapper = slotEl.querySelector(`[data-column-id="${focused.columnId}"]`) as HTMLElement | null;
    const cellEl = (wrapper?.querySelector('.gf-cell') ?? wrapper) as HTMLElement | null;
    cellEl?.focus({ preventScroll: true });
  }, [scrollContainerRef]);

  // ---------------------------------------------------------------------------
  // Register imperative API with the parent. The ref object identity is stable
  // (parent owns it via useRef), so writing here once is sufficient. applyFocus
  // identity is stable (empty deps + ref-based reads), so the effect does not re-fire.
  // ---------------------------------------------------------------------------
  useEffect(() => {
    // Path 2 only: register the per-component poolApiRef. Shared-pool mode (Path 1)
    // routes the aggregate poolApiRef through the coordinator instead.
    if (isSharedPool) return;
    if (!poolApiRef) return;
    poolApiRef.current = { applyFocus };
    return () => {
      if (poolApiRef.current?.applyFocus === applyFocus) {
        poolApiRef.current = null;
      }
    };
  }, [poolApiRef, applyFocus, isSharedPool]);

  // Shared-pool mode (Path 1): register this pane's slot DOM refs with the coordinator
  // so it can iterate them for applyTransforms / applyFocus / applyRowSelection / applyHover
  // / rebindFocus across all three panes.
  //
  // Registration MUST be in useLayoutEffect, not useEffect: the coordinator's useLayoutEffect
  // (in PinnedPaneLayout) runs AFTER its children's useLayoutEffects (React's child-to-parent
  // order), so registering here guarantees paneApiRef.current is populated by the time the
  // coordinator's applyTransforms runs on the first commit. With useEffect, registration would
  // happen AFTER the coordinator's useLayoutEffect → first render would leave all slots
  // un-transformed (stacked at top: 0), and only the first slot would appear in the viewport.
  useLayoutEffect(() => {
    if (!isSharedPool || !paneApiRef) return;
    paneApiRef.current = { slotDivRefs };
    return () => {
      if (paneApiRef.current?.slotDivRefs === slotDivRefs) {
        paneApiRef.current = null;
      }
    };
  }, [isSharedPool, paneApiRef]);

  // commitHover — updates tracking ref and applies DOM attribute.
  // Does NOT fire onRowMouseEnter/Leave: those callbacks use querySelectorAll on
  // data-row-index which is a React-rendered attribute and lags behind slotAssignmentsRef
  // during pool advances. Calling them would set hover on the stale (wrong-position) slot,
  // creating a visible jump. applyHover uses slotAssignmentsRef directly and is always correct.
  const commitHover = useCallback((newRowIndex: number) => {
    const prev = currentHoveredRowRef.current;
    if (prev === newRowIndex) return;
    currentHoveredRowRef.current = newRowIndex;
    applyHover(newRowIndex);
  }, [applyHover]); // eslint-disable-line react-hooks/exhaustive-deps

  // applyHoverForScrollPosition — called on every scroll event to produce the
  // row-by-row hover sweep as rows move past the cursor during fast scroll.
  // Uses cached rect — no getBoundingClientRect() after DOM mutations.
  // Does NOT fire onRowMouseEnter/Leave (excessive at scroll frame rate).
  // `force = true` makes applyHover run even when newRow is unchanged. Required
  // when the pool reassigns slots: the previously-marked slot may now display
  // a different row at a different position. Caller passes poolAdvanced.
  const applyHoverForScrollPosition = useCallback((scrollTop: number, force: boolean = false) => {
    const mouseY = lastMouseYRef.current;
    if (mouseY < 0) return;
    const rect = containerRectRef.current;
    if (!rect) return;
    const relativeY = mouseY - rect.top;
    const hh = headerHeightRef.current;
    const rh = rowHeightRef.current;
    if (relativeY < hh || relativeY > rect.height) {
      if (force || currentHoveredRowRef.current >= 0) {
        currentHoveredRowRef.current = -1;
        applyHover(-1);
      }
      return;
    }
    const rowAreaY = relativeY - hh + scrollTop;
    const rowIndex = Math.floor(rowAreaY / rh);
    const rc = rowCountRef.current;
    const newRow = rowIndex >= 0 && rowIndex < rc ? rowIndex : -1;
    if (force || newRow !== currentHoveredRowRef.current) {
      currentHoveredRowRef.current = newRow;
      applyHover(newRow);
    }
  }, [applyHover]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------------------------------------------------------------------------
  // useLayoutEffect — runs after every React render (no deps array).
  //
  // Guard: only overwrite slotAssignmentsRef if pool starts match. The scroll
  // handler may have already advanced the ref to a newer pool position before
  // React processes the matching setState — overwriting with a stale React pool
  // would snap row transforms back to wrong positions for one frame.
  //
  // Structural-change carve-out (symmetric with useSharedPoolCoordinator):
  // when slotCount changes (viewport reflow or virtualization-
  // activation transition), the length-mismatch path adopts React's state
  // unconditionally — the in-flight-scroll guard only applies when slotCount is
  // stable. The Path 3 → Path 2 transition currently masks this by remounting
  // the renderer (fresh ref init), but a dynamic threshold change or other
  // structural reflow could otherwise leave the ref stale; this fix is
  // preventive and keeps the two pools symmetric.
  //
  // Skipped in shared-pool mode (Path 1): the coordinator owns slotAssignmentsRef,
  // applyTransforms, applyHover, applyFocus, applyRowSelection, and rebindFocus.
  // This renderer's only job in shared-pool mode is to render slot DOM and expose refs.
  // ---------------------------------------------------------------------------
  useLayoutEffect(() => {
    if (isSharedPool) return;
    const sameLength = slotAssignmentsRef.current.length === slotAssignments.length;
    const rowCount = table.getRowModel().rows.length;
    const rowCountChanged = committedRowCountRef.current !== rowCount;
    committedRowCountRef.current = rowCount;
    // Both window starts are carried, never derived from the arrays — see
    // `refPoolStartRef`. `poolStart` is the window React just rendered.
    const reactPool = poolStart;
    const refPool = refPoolStartRef.current;
    const guardPassed = sameLength && reactPool === refPool;
    const adoptReact = !sameLength || guardPassed;
    // Slot content matches the ref: React's state was adopted and not replaced below.
    let contentCurrent = adoptReact;
    if (adoptReact) {
      slotAssignmentsRef.current = slotAssignments;
      refPoolStartRef.current = poolStart;
    }
    // The pool size follows `overscan`, but the window start is only recomputed on
    // scroll. When the size changes without a scroll (overscan changed at runtime), re-derive
    // the window from the live scroll position, or the committed start (`firstVisible - old
    // overscan`) can leave visible rows outside a smaller pool until the next scroll event.
    // Same for a row-count change (a filter) that keeps the slot count; the
    // committed start can sit past the new last row, leaving every slot empty.
    if (!sameLength || rowCountChanged) {
      const scrollEl = scrollContainerRef.current;
      if (scrollEl) {
        const live = syncAssignmentsForScrollTop(scrollEl.scrollTop);
        if (live.poolStart !== poolStart) {
          slotAssignmentsRef.current = live.assignments;
          refPoolStartRef.current = live.poolStart;
          updatePoolStart(live.poolStart);
          // The ref now holds a window React has not rendered yet: chrome waits for that
          // commit (which passes the guard), and the focus rebind is due once it lands.
          contentCurrent = false;
          needsRebindFocusRef.current = true;
        }
      }
    }
    applyTransforms();
    // Only apply hover when cell content is current, i.e. the ref now holds what React rendered
    // (`adoptReact`: guard passed, or a length change, which includes every
    // edit start and end). During guard=FAIL, React has rendered stale content in the slots
    // (old pool assignments) even though transforms position them correctly. A hover
    // highlight on a stale-content slot looks like hover on the wrong row.
    applyHover(contentCurrent ? currentHoveredRowRef.current : -1);
    // Same rationale as hover: during guard=FAIL the slot DOM holds stale React-rendered
    // content for the old pool window — drawing focus chrome there would highlight the wrong cell.
    if (contentCurrent) {
      applyFocus();
      applyRowSelection();
    }
    // Rebind browser focus AFTER React commits the matching pool position. Doing it earlier
    // (e.g., inline in the scroll handler) calls .focus() on a slot whose React onFocus
    // closure still holds the previous rowIndex, which the cell's handleCellFocus then writes
    // back into the engine — corrupting the focused cell. Defer until the ref holds React's
    // state so React's data-row-index and the React closure both reflect slotAssignments.
    if (contentCurrent && needsRebindFocusRef.current) {
      needsRebindFocusRef.current = false;
      rebindFocusAfterPoolAdvance();
    }
  });

  // ---------------------------------------------------------------------------
  // ResizeObserver — keeps containerRectRef fresh without calling
  // getBoundingClientRect() during scroll.
  // ---------------------------------------------------------------------------
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    containerRectRef.current = el.getBoundingClientRect();
    const ro = new ResizeObserver(() => {
      containerRectRef.current = el.getBoundingClientRect();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [scrollContainerRef]);

  // ---------------------------------------------------------------------------
  // Event handlers — scroll, mousemove, mouseleave.
  //
  // Stale-hide strategy: when the pool advances by more than overscan rows
  // (fast scroll), mark every repositioned slot as pending-hide. This replaces
  // "wrong-row data visible at new position" with "blank row briefly visible" —
  // the standard fast-scroll behavior of any virtualised grid.
  // Small advances (slow scroll) skip hiding because one frame of near-correct
  // data is imperceptible.
  //
  // `table` intentionally omitted from deps — row count read from rowCountRef.
  //
  // Skipped in shared-pool mode (Path 1): the coordinator owns scroll/mouse handling
  // for the center pane and fans out applyTransforms / applyHover / applyFocus /
  // applyRowSelection / rebindFocus across all three panes.
  // ---------------------------------------------------------------------------
  useEffect(() => {
    if (isSharedPool) return;
    const el = scrollContainerRef.current;
    if (!el) return;

    const onScroll = () => {
      // Window starts come from the pool, never from the assignment arrays: a
      // `pinnedRowIndex` above the window sits in a slot and would read as
      // the smallest entry, pinning `prevStart === newStart` forever and freezing
      // the React content update.
      const prevStart = refPoolStartRef.current;
      const { assignments: newAssignments, poolStart: newStart } =
        syncAssignmentsForScrollTop(el.scrollTop);
      const poolAdvanced = newStart !== prevStart;
      slotAssignmentsRef.current = newAssignments;
      refPoolStartRef.current = newStart;
      applyTransforms();
      if (poolAdvanced) {
        updatePoolStart(newStart);
        // Pool advance reassigns cell DOM to new (rowIndex, colId) — clear cell-pointer
        // hover so a stale attribute doesn't paint on the recycled slot. The next
        // mouseenter re-establishes correct state.
        clearAllCellPointerHovered?.();
      }
      lastScrollTopRef.current = el.scrollTop;
      applyHoverForScrollPosition(el.scrollTop, poolAdvanced);
      // When the pool advances, the slot that previously held the focused row is now reassigned.
      // Re-apply the focus class imperatively so chrome doesn't lag while React catches up.
      // Browser-focus rebinding is DEFERRED to useLayoutEffect — calling .focus() here would
      // fire the cell's React onFocus handler with the previous-render rowIndex closure, which
      // then writes the wrong value back to the engine's focused cell ref.
      if (poolAdvanced) {
        applyFocus();
        applyRowSelection();
        needsRebindFocusRef.current = true;
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      lastMouseYRef.current = e.clientY;
      const rect = containerRectRef.current;
      if (!rect) return;
      const relativeY = e.clientY - rect.top;
      const hh = headerHeightRef.current;
      if (relativeY < hh || relativeY > rect.height) {
        commitHover(-1);
        return;
      }
      const rowAreaY = relativeY - hh + el.scrollTop;
      const rowIndex = Math.floor(rowAreaY / rowHeightRef.current);
      const rc = rowCountRef.current;
      const newRow = rowIndex >= 0 && rowIndex < rc ? rowIndex : -1;
      commitHover(newRow);
    };

    const onMouseLeave = () => {
      lastMouseYRef.current = -1;
      commitHover(-1);
    };

    el.addEventListener('scroll', onScroll, { passive: true });
    el.addEventListener('mousemove', onMouseMove);
    el.addEventListener('mouseleave', onMouseLeave);
    return () => {
      el.removeEventListener('scroll', onScroll);
      el.removeEventListener('mousemove', onMouseMove);
      el.removeEventListener('mouseleave', onMouseLeave);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrollContainerRef, applyTransforms, applyHoverForScrollPosition, commitHover, syncAssignmentsForScrollTop, updatePoolStart, applyFocus, applyRowSelection, rebindFocusAfterPoolAdvance, isSharedPool, clearAllCellPointerHovered]);

  if (slotCount === 0) return null;

  // Teleport detection + visible-row band for the deferral described above.
  const columnSpan = (() => {
    let min = -1, max = -1;
    for (let i = 0; i < effectiveSlotAssignments.length; i++) {
      const c = effectiveSlotAssignments[i];
      if (c < 0) continue;
      if (min < 0 || c < min) min = c;
      if (c > max) max = c;
    }
    return min < 0 ? null : { min, max };
  })();
  const prevSpan = prevColumnSpanRef.current;
  const isTeleport =
    !isSharedPool &&
    prevSpan !== null &&
    columnSpan !== null &&
    (columnSpan.min > prevSpan.max || columnSpan.max < prevSpan.min);
  prevColumnSpanRef.current = columnSpan;

  const visibleBand = (() => {
    if (!isTeleport) return null;
    const vpH = (containerRectRef.current?.height ?? 0) - headerHeight;
    if (vpH <= 0 || rowHeight <= 0) return null;
    const top = lastScrollTopRef.current;
    const MARGIN_ROWS = 4;
    return {
      start: Math.floor(top / rowHeight) - MARGIN_ROWS,
      end: Math.ceil((top + vpH) / rowHeight) + MARGIN_ROWS,
    };
  })();
  const lastRowEls = lastRowElementsRef.current;
  if (lastRowEls.epoch !== cellLevelEpoch) {
    lastRowEls.epoch = cellLevelEpoch;
    lastRowEls.rowIndexes.length = 0;
    lastRowEls.elements.length = 0;
  }

  return (
    <>
      {Array.from({ length: slotAssignments.length }, (_, slotIndex) => {
        const rowIndex = slotAssignments[slotIndex];

        // Reuse the cached element when this slot's assignment and
        // every render-relevant input are unchanged (see slotRenderEpoch above).
        const slotCache = slotElementCacheRef.current;
        if (slotCache.epoch !== slotRenderEpoch) {
          slotCache.epoch = slotRenderEpoch;
          slotCache.rowIndexes.length = 0;
          slotCache.rangeKeys.length = 0;
          slotCache.elements.length = 0;
        }
        const rowRangeKey = rangeRowKey(rowIndex);
        const cachedElement = slotCache.elements[slotIndex];
        if (
          cachedElement !== undefined &&
          slotCache.rowIndexes[slotIndex] === rowIndex &&
          slotCache.rangeKeys[slotIndex] === rowRangeKey
        ) {
          return cachedElement;
        }
        // Offscreen row during a teleport commit: keep the previous element and
        // leave `slotCache` empty for this slot so a later commit rebuilds it.
        if (
          visibleBand !== null &&
          lastRowEls.rowIndexes[slotIndex] === rowIndex &&
          lastRowEls.elements[slotIndex] !== undefined &&
          (rowIndex < visibleBand.start || rowIndex > visibleBand.end)
        ) {
          return lastRowEls.elements[slotIndex];
        }
        const builtElement = (() => {

        // Slot-only ref (does NOT register with column-window registry,
        // because placeholder slots have no cell DOM to mutate). Stable
        // identity per slot — see getPlaceholderRef above.
        const setRefPlaceholder = getPlaceholderRef(slotIndex);

        if (rowIndex < 0) {
          return (
            <div
              key={`${side}-slot-${slotIndex}`}
              ref={setRefPlaceholder}
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                ['--gf-col-x' as any]: `${windowOriginPx}px`,
                width: `${rowBoxWidthPx}px`,
                height: `${rowHeight}px`,
                visibility: 'hidden',
              }}
            />
          );
        }

        const row = table.getRowModel().rows[rowIndex];
        if (!row) {
          return (
            <div
              key={`${side}-slot-${slotIndex}`}
              ref={setRefPlaceholder}
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                ['--gf-col-x' as any]: `${windowOriginPx}px`,
                width: `${rowBoxWidthPx}px`,
                height: `${rowHeight}px`,
                visibility: 'hidden',
              }}
            />
          );
        }

        const rowEvenOddClass = rowIndex % 2 === 0 ? 'gf-row-even' : 'gf-row-odd';
        const rowSelectedClass = engineCommands.isRowSelected(rowIndex) ? 'gf-row-selected' : '';
        // Conditional-formatting: per-row consumer class.
        // Pool-renderer slot reassignment re-evaluates the callback for the
        // newly-assigned row on each render — stale per-row class strings
        // from a prior slot occupant do not leak.
        const cfRowClass = getRowClass
          ? normalizeClassResult(getRowClass(row.original, rowIndex))
          : '';

        // Composed ref callback: slot DOM ref + column-window registry +
        // dynamic-row measure (center only). Stable identity per slot — an
        // inline callback here made React re-fire every slot's ref on every
        // slot-cache rebuild. See getComposedRowRef above.
        const composedRowRef = getComposedRowRef(slotIndex);
        // One accessible row per logical row. On the pinned layout the owner pane's row is
        // `role="row"` and owns the other panes' rows (`role="none"`, keyed by slot, which every
        // pane shares, so nothing changes on scroll); see a11y/paneRows.
        const rowAttrs = paneRowAttrs(ariaRowLink, `s${slotIndex}`);
        const isAccessibleRow = rowAttrs.role === 'row';

        return (
          <div
            key={`${side}-slot-${slotIndex}`}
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
            data-index={side === 'center' ? rowIndex : undefined}
            data-row-index={rowIndex}
            {...(side === 'center' && enableDynamicRowHeight
              ? { 'data-gf-row-measure-source': '' }
              : {})}
            className={[
              'gf-virtualized-row',
              'gf-table-row',
              'gf-virtual-row',
              rowEvenOddClass,
              rowSelectedClass,
              cfRowClass,
            ]
              .filter(Boolean)
              .join(' ')
              .trim()}
            style={{
              // Shared-pool pattern: row is a positioning context
              // for absolute-positioned slot wrappers; not a flex container.
              // The row's `width` is the full content width so the horizontal
              // scroll range spans every column even when only a slot subset
              // is rendered.
              position: 'absolute',
              top: 0,
              left: 0,
              ['--gf-col-x' as any]: `${windowOriginPx}px`,
              width: `${rowBoxWidthPx}px`,
              height: `${rowHeight}px`,
              boxSizing: 'border-box',
              ...config?.styles?.row,
            }}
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
                return (
                  <div
                    key={`${slotIndex}-${columnId}`}
                    role="none"
                    className={
                      'gf-virtualized-cell gf-table-cell' + (inRange ? ' gf-cell-host-in-range' : '')
                    }
                    data-row-index={rowIndex}
                    data-column-id={columnId}
                    data-col-index={globalColIdx}
                    onMouseEnter={(e) => {
                      onCellPointerEnter(rowIndex, columnId);
                      onCheckboxCellDragEnter?.(rowIndex, globalColIdx, e);
                    }}
                    onMouseLeave={() => onCellPointerLeave(rowIndex, columnId)}
                    style={{
                      minWidth: size,
                      width: size,
                      maxWidth: size,
                      boxSizing: 'border-box',
                      pointerEvents: 'auto',
                    }}
                  >
                    {/* tabIndex on the INNER .gf-cell mirrors BaseCell.tsx:81
                        (where data cells put their tabIndex). focusCellDom in
                        useCellFocusManager calls .focus() on `.gf-cell` directly,
                        so the tabIndex must live there. It was initially put on the
                        outer wrapper, which was a no-op.
                        onMouseDown routes to the standard cell focus chain so clicking
                        anywhere in the cell area (not just the input) moves engine focus
                        and clears the previously-focused cell's chrome. */}
                    <div
                      className={['gf-cell', inRange && 'gf-cell-in-range', rangeEdges]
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
                        // If the click is on the input itself, the input's own onMouseDown
                        // handles it (and stops propagation). This handler runs only when
                        // the click is on the cell area outside the input.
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
                          // Route through the standard cell mousedown handler so engine
                          // focus moves to this cell, focusVersion bumps, and the previously
                          // focused data cell's chrome clears (matches data-cell click
                          // behavior). Without this, engine focus stays on the previously
                          // clicked cell and that cell's focus chrome lingers.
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
                  key={`${slotIndex}-${columnId}`}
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

              // Shared-pool slot iteration. Each cell slot is a stable
              // `<div data-slot-index="..." style="position:absolute; ...">`.
              // The slot wrapper carries the absolute positioning;
              // `applyColumnTransforms` mutates its inline `transform` + `width`
              // synchronously in the scroll handler. The inner cell DOM (the
              // `<div data-row-index data-column-id ...>` wrapper from
              // `renderBodyCellForId`) is unchanged from the prior keyed
              // iteration — tests querying `[data-row-index][data-column-id]`
              // continue to find cells inside the slot wrapper.
              const cellCacheRoot = cellSlotCacheRef.current;
              if (cellCacheRoot.epoch !== cellLevelEpoch) {
                cellCacheRoot.epoch = cellLevelEpoch;
                cellCacheRoot.rows.length = 0;
              }
              let rowCellCache = cellCacheRoot.rows[slotIndex];
              if (
                !rowCellCache ||
                rowCellCache.rowIndex !== rowIndex ||
                rowCellCache.rangeKey !== rowRangeKey
              ) {
                rowCellCache = { rowIndex, rangeKey: rowRangeKey, bySlot: [] };
                cellCacheRoot.rows[slotIndex] = rowCellCache;
              }
              const slotNodes: React.ReactNode[] = [];
              for (let s = 0; s < effectiveSlotCount; s++) {
                const colIdx = effectiveSlotAssignments[s];
                const cachedSlot = rowCellCache.bySlot[s];
                const normalizedColIdx =
                  colIdx == null || colIdx < 0 || colIdx >= columnIds.length ? -1 : colIdx;
                if (cachedSlot && cachedSlot.colIdx === normalizedColIdx) {
                  slotNodes.push(cachedSlot.node);
                  continue;
                }
                if (colIdx == null || colIdx < 0 || colIdx >= columnIds.length) {
                  // Unused slot — render an empty slot div so the React key
                  // stays stable across pool transitions. The inline style
                  // hides it; `applyColumnTransforms` re-applies on the next
                  // commit/scroll.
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
                  rowCellCache.bySlot[s] = { colIdx: -1, node: emptyNode };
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
                      // `display: flex` makes inner `.gf-virtualized-cell` stretch
                      // to 100% of the slot height (default align-items: stretch).
                      display: 'flex',
                    }}
                  >
                    {renderBodyCellForId(columnId)}
                  </div>
                );
                rowCellCache.bySlot[s] = { colIdx, node: cellNode };
                slotNodes.push(cellNode);
              }
              return slotNodes;
            })()}
            </GridErrorBoundary>
          </div>
        );
        })();
        slotCache.rowIndexes[slotIndex] = rowIndex;
        slotCache.rangeKeys[slotIndex] = rowRangeKey;
        slotCache.elements[slotIndex] = builtElement;
        lastRowEls.rowIndexes[slotIndex] = rowIndex;
        lastRowEls.elements[slotIndex] = builtElement;
        return builtElement;
      })}
    </>
  );
}

/**
 * Memoized wrapper — prevents TanStack Virtualizer's scroll-offset state updates
 * (which re-render Grid on every scroll event) from cascading to this component.
 *
 * Custom comparator: compares `rowsSnapshot` (captured at parent render time) instead
 * of `table.getRowModel().rows` directly. The latter would always return reference-equal
 * values because `table` is a stable reference and both prev/next would call the SAME
 * table's current state — masking sort/filter changes. The snapshot pattern matches
 * what NonVirtualRowRenderer uses.
 */
export const PooledVirtualRowRenderer = React.memo(
  PooledVirtualRowRendererInner,
  (prev, next) =>
    prev.side === next.side &&
    prev.rowsSnapshot === next.rowsSnapshot &&
    prev.columnGroup === next.columnGroup &&
    prev.sideWidths === next.sideWidths &&
    prev.sideTotalWidth === next.sideTotalWidth &&
    prev.scrollContainerRef === next.scrollContainerRef &&
    prev.rowHeight === next.rowHeight &&
    prev.viewportHeight === next.viewportHeight &&
    prev.headerHeight === next.headerHeight &&
    prev.overscan === next.overscan &&
    prev.pinnedRowIndex === next.pinnedRowIndex &&
    prev.enableDynamicRowHeight === next.enableDynamicRowHeight &&
    prev.measureRowElement === next.measureRowElement &&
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
    prev.clearAllCellPointerHovered === next.clearAllCellPointerHovered &&
    prev.poolApiRef === next.poolApiRef &&
    prev.externalSlotAssignments === next.externalSlotAssignments &&
    prev.externalSlotCount === next.externalSlotCount &&
    prev.paneApiRef === next.paneApiRef &&
    prev.onRowError === next.onRowError &&
    // ─── Column virtualization shared-pool (lockstep) ───
    // Memo lockstep: re-render precisely when the slot pool's content
    // assignments change. The hook returns a stable `slotAssignments`
    // reference within the same window, so shallow equality is sufficient.
    // `columnWindowStart` / `columnWindowEnd` / `pinnedColumnIndex` are kept
    // in the comparator as cross-checks — when any shifts, the slot pool
    // also shifts; including them is defensive against future hook variants
    // that decouple window state from slot assignments.
    prev.columnWindowStart === next.columnWindowStart &&
    prev.columnWindowEnd === next.columnWindowEnd &&
    prev.pinnedColumnIndex === next.pinnedColumnIndex &&
    prev.columnSlotCount === next.columnSlotCount &&
    prev.columnSlotAssignments === next.columnSlotAssignments &&
    prev.cumulativeColumnLefts === next.cumulativeColumnLefts &&
    prev.registerRowElement === next.registerRowElement &&
    // ─── Conditional formatting (memo comparator extension) ───
    prev.getRowClass === next.getRowClass &&
    prev.getCellClass === next.getCellClass &&
    // The module's per-cell decoration: one identity for the whole CF input set.
    prev.decorateCell === next.decorateCell &&
    prev.ariaRowLink === next.ariaRowLink
);
