import { useCallback, useMemo } from 'react';
import { getColumnId } from '@gridforge/react-core';
import type { GridColumn, UseColumnWindowOptions } from '@gridforge/react-core';
import {
  useColumnResize,
  applyColumnWidthOverrides,
  measureColumnNaturalWidth,
} from '../features/columnResize';
import type { GridForgeProps } from '@gridforge/react-core';
import {
  clampWidth,
  getEffectiveMinMax,
  getEffectiveWidth,
} from '../features/columnResize/columnResizeUtils';

/** Per-keypress step for `Alt+Left/Right` keyboard column resize. */
const KEYBOARD_RESIZE_STEP_PX = 8;

const ROW_SELECTION_CHECKBOX_COLUMN_ID = '__gf_row_select__';

/**
 * Stable empty-array sentinel for `config?.pinnedColumns?.<side> ?? EMPTY_IDS`
 * fallbacks. A fresh `[]` literal on each render would
 * defeat the `Object.is` dep-check of downstream `useMemo` consumers
 * (`cvScrollableColumns` → `cvCumulativeColumnLefts` → `centerColumnIndexById`),
 * cascading per-render identity churn into the fill-handle position-derivation
 * effect and producing an infinite render loop on three-pane layouts with only
 * one side of `pinnedColumns` set.
 */
const EMPTY_IDS: readonly string[] = [];

interface UseColumnPipelineOptions {
  resolvedColumns: GridColumn<any>[];
  config: GridForgeProps['config'];
  selectionRow: 'none' | 'single' | 'multi';
  /**
   * True for right-pinned columns. Threaded into useColumnResize so the resize
   * handle flips to the left edge and pointer-move math inverts for those columns.
   * Typically backed by a ref that's updated after useGridLayout computes
   * `unifiedLayout.rightPinnedIds` (later in the render cycle than this hook).
   */
  getIsRightPinned?: (columnId: string) => boolean;
  /** Maps a columnId to the owning pane DOM root for autosize measurement. */
  getPaneRootForColumn?: (columnId: string) => HTMLElement | null;
  /** Returns the engine's editing cell so measurement can skip it. */
  getEditingCell?: () => { rowIndex: number; columnId: string } | null;
  /**
   * Late-bound, fill-aware cumulative left offsets. Forwarded verbatim to
   * `useColumnWindow` so its imperative slot writers position against the geometry
   * that is actually painted rather than the pre-fill `column.size` offsets this
   * hook derives. See `UseColumnWindowOptions.cumulativeColumnLeftsOverrideRef`.
   */
  cumulativeColumnLeftsOverrideRef?: { current: ReadonlyArray<number> | null };
  /**
   * Scroll-container accessors for column virtualization. The pipeline does
   * not call `useColumnWindow`: it builds `columnWindowOptions` from these
   * accessors and the column list, and `<ColumnWindowBoundary>` in Grid's tree
   * calls the hook. Grid
   * always passes them. When omitted, `columnWindowOptions.enabled` is `false`
   * and the accessors are no-ops, so the hook returns the full window and
   * never writes `scrollLeft`.
   *
   * Cumulative left offsets are derived inside the pipeline from each
   * column's effective `size` (after resize overrides): the pre-fill width, in
   * the order of `resolvedColumns`. Under a fill layout mode (the default is
   * `fill-last-column`) the painted widths come from the post-fill width map
   * instead. Grid publishes offsets built from that map, in visual column
   * order, through `cumulativeColumnLeftsOverrideRef`, which the window's
   * imperative paths read (slot transforms, scroll-into-view); window selection still reads the offsets built here.
   */
  columnVirtualization?: {
    /** Accessor for the scroll container's `scrollLeft`. */
    getScrollLeft: () => number;
    /** Writer for the scroll container's `scrollLeft`. */
    setScrollLeft: (px: number) => void;
    /** Accessor for the scroll container's `clientWidth`. */
    getViewportWidth: () => number;
    /**
     * Subscribe to horizontal scroll events on the scroll container. The hook
     * uses this to recompute the column window when `scrollLeft` changes
     * without a React render bump (the case when row virtualization is off
     * OR TanStack Virtual filters horizontal-only scrolls).
     * Returns an unsubscribe function.
     */
    subscribeScroll: (callback: () => void) => () => void;
  };
}

export function useColumnPipeline({
  resolvedColumns,
  config,
  selectionRow,
  getIsRightPinned,
  getPaneRootForColumn,
  getEditingCell,
  columnVirtualization,
  cumulativeColumnLeftsOverrideRef,
}: UseColumnPipelineOptions) {
  const effectiveColumnResizeConfig = useMemo(
    () => ({
      enabled: true,
      minWidth: 40,
      autoSize: true,
      autoSizeSkipHeader: false,
      ...config?.columnResize,
    }),
    [config?.columnResize]
  );

  // Auto-fit (`onAutoFitRequest`) measures currently-rendered cells via
  // `measureColumnNaturalWidth` (Path A). Width is returned to
  // `useColumnResize.handleAutoFit`, which clamps to min/max and writes through
  // `columnWidthOverrides` — same channel as drag-resize.
  // `enabled` and `autoSize` are independent gates (Position 2): a consumer can
  // disable drag-resize while keeping dblclick/programmatic autosize available.
  // Only `autoSize === false` short-circuits this callback; drag-disable is
  // enforced by `useColumnResize` not attaching pointerdown handlers.
  const onAutoFitRequest = useCallback(
    (columnId: string): number | void => {
      if (effectiveColumnResizeConfig.autoSize === false) return;
      if (columnId === ROW_SELECTION_CHECKBOX_COLUMN_ID) return;
      const paneRoot = getPaneRootForColumn ? getPaneRootForColumn(columnId) : null;
      const editingCell = getEditingCell ? getEditingCell() : null;
      const measured = measureColumnNaturalWidth(
        paneRoot,
        columnId,
        editingCell,
        effectiveColumnResizeConfig.autoSizeSkipHeader === true
      );
      if (measured == null) return;
      return measured;
    },
    [effectiveColumnResizeConfig, getPaneRootForColumn, getEditingCell]
  );

  const { columnWidthOverrides, setColumnWidth, getResizeHandleProps } = useColumnResize({
    columns: resolvedColumns,
    config: effectiveColumnResizeConfig,
    getIsRightPinned,
    onAutoFitRequest,
  });

  // `Alt+Left/Right` keyboard column resize. Steps the focused column's
  // width by 8px and clamps to the existing bounds (same `clampWidth` path as the drag
  // handle). Direction is the natural mapping: `'increase'` widens, `'decrease'` shrinks
  // — independent of pinning (pointer-drag inversion for right-pinned columns is purely
  // visual; for keyboard, "right widens, left shrinks" is the intuitive contract).
  // No-op when column resize is disabled at the config level.
  const onColumnResizeStep = useCallback(
    (columnId: string, direction: 'increase' | 'decrease') => {
      if (effectiveColumnResizeConfig.enabled === false) return;
      const idx = resolvedColumns.findIndex((c, i) => getColumnId(c, i) === columnId);
      if (idx < 0) return;
      const column = resolvedColumns[idx];
      const currentOverride = columnWidthOverrides[columnId];
      const currentWidth = getEffectiveWidth(column, idx, currentOverride, effectiveColumnResizeConfig);
      const delta = direction === 'increase' ? KEYBOARD_RESIZE_STEP_PX : -KEYBOARD_RESIZE_STEP_PX;
      const { min, max } = getEffectiveMinMax(column, idx, effectiveColumnResizeConfig);
      const next = clampWidth(currentWidth + delta, min, max);
      if (next !== currentWidth) {
        setColumnWidth(columnId, next);
      }
    },
    [effectiveColumnResizeConfig, resolvedColumns, columnWidthOverrides, setColumnWidth]
  );

  const autoSizeColumn = useCallback(
    (columnId: string) => {
      if (effectiveColumnResizeConfig.autoSize === false) return;
      if (columnId === ROW_SELECTION_CHECKBOX_COLUMN_ID) return;
      const idx = resolvedColumns.findIndex((c, i) => getColumnId(c, i) === columnId);
      if (idx < 0) return;
      const column = resolvedColumns[idx];
      const paneRoot = getPaneRootForColumn ? getPaneRootForColumn(columnId) : null;
      const editingCell = getEditingCell ? getEditingCell() : null;
      const measured = measureColumnNaturalWidth(
        paneRoot,
        columnId,
        editingCell,
        effectiveColumnResizeConfig.autoSizeSkipHeader === true
      );
      if (measured == null || measured <= 0) return;
      const { min, max } = getEffectiveMinMax(column, idx, effectiveColumnResizeConfig);
      const clamped = clampWidth(measured, min, max);
      setColumnWidth(columnId, clamped);
    },
    [
      effectiveColumnResizeConfig,
      resolvedColumns,
      getPaneRootForColumn,
      getEditingCell,
      setColumnWidth,
    ]
  );

  const autoSizeColumns = useCallback(
    (columnIds?: string[]) => {
      if (effectiveColumnResizeConfig.autoSize === false) return;
      const ids =
        columnIds ??
        resolvedColumns
          .map((c, i) => getColumnId(c, i))
          .filter((id) => id !== ROW_SELECTION_CHECKBOX_COLUMN_ID);
      for (let i = 0; i < ids.length; i++) {
        autoSizeColumn(ids[i]);
      }
    },
    [effectiveColumnResizeConfig, resolvedColumns, autoSizeColumn]
  );

  const columnsWithResize = useMemo(
    () => applyColumnWidthOverrides(resolvedColumns, columnWidthOverrides, effectiveColumnResizeConfig),
    [resolvedColumns, columnWidthOverrides, effectiveColumnResizeConfig]
  );

  const shouldRenderCheckboxColumn = selectionRow !== 'none';

  const columnsWithSelection = useMemo(() => {
    if (!shouldRenderCheckboxColumn) return columnsWithResize;
    const selectionColumn: GridColumn<any> = {
      id: ROW_SELECTION_CHECKBOX_COLUMN_ID,
      header: () => null,
      size: 42,
      minSize: 42,
      maxSize: 42,
      sortable: false,
      headerFilter: false,
      cell: () => null,
    } as GridColumn<any>;
    return [selectionColumn, ...columnsWithResize];
  }, [columnsWithResize, shouldRenderCheckboxColumn]);

  // ---------------------------------------------------------------------------
  // Column virtualization — inputs for `useColumnWindow`. The pipeline only prepares them
  // (`columnWindowOptions` below); `<ColumnWindowBoundary>` calls the hook.
  // Activation is automatic on
  // every render path once the scrollable column count reaches the threshold; with
  // `enabled: false`, below the threshold, or without scroll accessors, the
  // hook returns the degenerate full window and renderers draw every column.
  //
  // Width source: `column.size` after `applyColumnWidthOverrides`, i.e. pre-fill
  // widths. Painted geometry under a fill layout mode is supplied separately
  // through `cumulativeColumnLeftsOverrideRef` (see the option's JSDoc above).
  //
  // Pinned-subset semantics:
  //   When pinned columns are present (Paths 1 and 4), `useColumnWindow` must
  //   operate on the SCROLLABLE subset (full set minus left-pinned minus
  //   right-pinned) because the center pane's `scrollLeft` is measured against
  //   its own coordinate system (leftmost scrollable column at offset 0). The
  //   full-set `cumulativeColumnLefts` and the subset-relative
  //   `cvCumulativeColumnLefts` are also returned, but Grid does not read them:
  //   it derives post-fill, visual-order replacements under the same names.
  //
  //   When no pinned columns exist (Paths 2 + 3), the scrollable subset equals
  //   the full set, so `cvCumulativeColumnLefts === cumulativeColumnLefts` and
  //   `useColumnWindow` sees the same inputs it saw pre-Path-4. Behavior is
  //   byte-identical for Paths 2 + 3.
  // ---------------------------------------------------------------------------
  const cvColumns = columnsWithSelection;

  const cumulativeColumnLefts = useMemo(() => {
    const lefts = new Array<number>(cvColumns.length + 1);
    lefts[0] = 0;
    for (let i = 0; i < cvColumns.length; i++) {
      const w = (cvColumns[i] as { size?: number }).size ?? 150;
      lefts[i + 1] = lefts[i] + w;
    }
    return lefts;
  }, [cvColumns]);

  // Pin-membership computation. Mirrors `usePinnedColumns` (the engine layer's
  // partitioner): a column is pinned-left if it appears in `config.pinnedColumns.left`
  // OR has `pinned: 'left'`; ditto right. The row-selection checkbox system
  // column is always treated as scrollable (it ignores user pin config —
  // matches `usePinnedColumns` behavior). When neither side has any pin, the
  // scrollable subset is the full column set and column-virt operates on the
  // full set (Paths 2 + 3 behavior preserved).
  const cvPinnedLeftIds = config?.pinnedColumns?.left ?? EMPTY_IDS;
  const cvPinnedRightIds = config?.pinnedColumns?.right ?? EMPTY_IDS;

  const cvScrollableColumns = useMemo(() => {
    const hasAnyPinned =
      cvPinnedLeftIds.length > 0 ||
      cvPinnedRightIds.length > 0 ||
      cvColumns.some((c) => c.pinned === 'left' || c.pinned === 'right');
    if (!hasAnyPinned) return cvColumns;
    const leftSet = new Set(cvPinnedLeftIds);
    const rightSet = new Set(cvPinnedRightIds);
    return cvColumns.filter((c, i) => {
      const id = getColumnId(c, i);
      if (id === ROW_SELECTION_CHECKBOX_COLUMN_ID) return true;
      if (leftSet.has(id) || c.pinned === 'left') return false;
      if (rightSet.has(id) || c.pinned === 'right') return false;
      return true;
    });
  }, [cvColumns, cvPinnedLeftIds, cvPinnedRightIds]);

  /**
   * Center-pane-relative cumulative offsets. Length = `cvScrollableColumns.length + 1`.
   * Index 0 is 0 (leftmost scrollable column's left edge); the last entry is
   * the total scrollable width.
   *
   * On Paths 2 + 3 (no pinned columns), this is reference-equal to
   * `cumulativeColumnLefts` so downstream memos don't churn.
   */
  const cvCumulativeColumnLefts = useMemo(() => {
    if (cvScrollableColumns === cvColumns) return cumulativeColumnLefts;
    const lefts = new Array<number>(cvScrollableColumns.length + 1);
    lefts[0] = 0;
    for (let i = 0; i < cvScrollableColumns.length; i++) {
      const w = (cvScrollableColumns[i] as { size?: number }).size ?? 150;
      lefts[i + 1] = lefts[i] + w;
    }
    return lefts;
  }, [cvScrollableColumns, cvColumns, cumulativeColumnLefts]);

  // Subset-relative columnId → index map. Returns `null` for pinned-pane
  // columns (which are never targets of the column-virt window — they are
  // always rendered in full by `PinnedPaneLayout`'s left/right panes:
  // `<PooledVirtualRowRenderer>` on Path 1, `<NonVirtualRowRenderer>` on
  // Path 4). `ensureColumnWindowCoversCell` and
  // `setPinnedColumnId` will see `null` for pinned-pane column ids and
  // gracefully no-op, which is the correct behavior (pinned-pane cells are
  // always visible, so no scroll-into-view is needed and no island
  // reservation applies).
  const columnIdToIndexMap = useMemo(() => {
    const m = new Map<string, number>();
    for (let i = 0; i < cvScrollableColumns.length; i++) {
      m.set(getColumnId(cvScrollableColumns[i], i), i);
    }
    return m;
  }, [cvScrollableColumns]);

  const columnIdToIndex = useCallback(
    (columnId: string): number | null => {
      const v = columnIdToIndexMap.get(columnId);
      return v === undefined ? null : v;
    },
    [columnIdToIndexMap]
  );

  const cvConfig = config?.columnVirtualization;
  // Like the row axis (`useGridEngine.computeEffectiveVirtualizationConfig`), omitting
  // `enabled` hands the decision to the threshold below and `false` always wins. Unlike
  // the row axis, `true` does not bypass the threshold: it is still threshold-gated.
  // Without this, a 1,000-column grid rendered every
  // column because the master switch defaulted off and nothing consulted
  // `activationColumnCount`.
  //
  // Applies to every render path: the pinned paths' CENTER header is now wired to the
  // same window as their center body (`PinnedPaneLayout` forwards the slot props to
  // `DivHeaderRows`), so activating there no longer puts headers above the wrong data.
  const cvEnabled = (cvConfig?.enabled ?? true) && columnVirtualization != null;
  // 6, up from 2. Two columns (~200px at default width) of runway meant a fast
  // horizontal scroll outran the rendered band and exposed blank slots until the
  // catch-up commit (~50ms at 1,000 columns) landed. Six columns ≈ 600px per side
  // matches the runway the row axis gets from its overscan of 10 rows. Per-shift
  // cost is unchanged — modulo recycling re-renders only the k shifted slots
  // regardless of pool size; only the mounted-cell count grows (~324 → ~540).
  const cvOverscan = cvConfig?.overscan ?? 6;
  // Default 20, not 50. The window renders roughly (visible columns + 2 x overscan) —
  // about 17 on a typical viewport — so 50 left a wide band where the grid rendered
  // every column and paid for it. Measured at 48 scrollable columns x 1,000 rows
  // (pinned): 2,850 rendered cells, 11,918 DOM nodes and an 858ms blocking task during
  // a wheel scroll, because 48 < 50 meant no windowing at all. 20 is just above the
  // point where windowing stops being free, so below it behavior is unchanged.
  const cvActivationCount = cvConfig?.activationColumnCount ?? 20;
  // Threshold gate operates against the SCROLLABLE subset, not the full set.
  // Pinned-pane column counts are typically small; the
  // virtualization benefit lives in the center pane only.
  const cvThresholdMet =
    cvActivationCount <= 0 || cvScrollableColumns.length >= cvActivationCount;

  // Stable no-op accessors when virtualization isn't wired by the caller.
  const cvGetScrollLeft = useMemo(
    () => columnVirtualization?.getScrollLeft ?? (() => 0),
    [columnVirtualization?.getScrollLeft]
  );
  const cvSetScrollLeft = useMemo(
    () => columnVirtualization?.setScrollLeft ?? ((_px: number) => {}),
    [columnVirtualization?.setScrollLeft]
  );
  const cvGetViewportWidth = useMemo(
    () => columnVirtualization?.getViewportWidth ?? (() => 0),
    [columnVirtualization?.getViewportWidth]
  );
  const cvSubscribeScroll = useMemo(
    () => columnVirtualization?.subscribeScroll ?? ((_cb: () => void) => () => {}),
    [columnVirtualization?.subscribeScroll]
  );

  // The pipeline no longer CALLS `useColumnWindow` — it prepares the hook's
  // inputs and hands them to `<ColumnWindowBoundary>` inside Grid's tree, so
  // a window commit re-renders only the scroll-layout subtree instead of the
  // whole Grid component (the commit's dominant fixed cost was
  // Grid's own body re-render).
  const columnWindowOptions: UseColumnWindowOptions = useMemo(
    () => ({
      columnCount: cvScrollableColumns.length,
      cumulativeColumnLefts: cvCumulativeColumnLefts,
      getScrollLeft: cvGetScrollLeft,
      setScrollLeft: cvSetScrollLeft,
      getViewportWidth: cvGetViewportWidth,
      subscribeScroll: cvSubscribeScroll,
      overscan: cvOverscan,
      enabled: cvEnabled,
      thresholdMet: cvThresholdMet,
      columnIdToIndex,
      cumulativeColumnLeftsOverrideRef,
    }),
    [
      cvScrollableColumns.length,
      cvCumulativeColumnLefts,
      cvGetScrollLeft,
      cvSetScrollLeft,
      cvGetViewportWidth,
      cvSubscribeScroll,
      cvOverscan,
      cvEnabled,
      cvThresholdMet,
      columnIdToIndex,
      cumulativeColumnLeftsOverrideRef,
    ]
  );

  return {
    columnsWithSelection,
    getResizeHandleProps,
    effectiveColumnResizeConfig,
    onColumnResizeStep,
    autoSizeColumn,
    autoSizeColumns,
    /** Cumulative left offsets over the FULL set (pre-fill widths, `resolvedColumns` order);
     *  with pinned columns it spans pinned-left + scrollable + pinned-right. Grid does not
     *  read it: its drag-reorder and fill-handle hit-tests use post-fill, visual-order
     *  offsets it builds itself. */
    cumulativeColumnLefts,
    /** Center-pane-relative cumulative offsets (length = scrollable.length + 1).
     *  On Paths 2 + 3 (no pinned columns), reference-equal to `cumulativeColumnLefts`.
     *  With pinned columns (Paths 1 and 4), only spans the scrollable subset. Feeds
     *  `columnWindowOptions.cumulativeColumnLefts`; Grid does not read this field and
     *  passes its own post-fill, visual-order variant to the renderers. */
    cvCumulativeColumnLefts,
    /** Scrollable-subset columns (full set minus pinned-pane columns). Grid does not read
     *  this field; it derives the same set in visual order. */
    cvScrollableColumns,
    /** True iff column virtualization should actively wrap cells in slot-pool
     *  DOM (master switch on AND threshold met AND scroll wiring attached).
     *  Callers gate the column-virt props they pass to body renderers off this
     *  flag so that, when off, renderers fall back to direct iteration (no
     *  `data-slot-index` wrappers) — byte-identical to pre-v1 behavior. Every
     *  path with col-virt disabled or below threshold reads this as `false`. */
    cvActive: cvEnabled && cvThresholdMet,
    /** Inputs for `useColumnWindow` — consumed by `<ColumnWindowBoundary>` in
     *  Grid's tree. With
     *  pinned columns (Paths 1 and 4), the window operates on the scrollable subset only. */
    columnWindowOptions,
  };
}
