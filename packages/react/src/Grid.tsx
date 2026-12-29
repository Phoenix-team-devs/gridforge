import React, { forwardRef, useRef, useEffect, useCallback, useMemo, useState } from 'react';
import { useGridTable, EMPTY_FILTER_MODEL, type PendingGridChange } from './hooks/useGridTable';
import {
  useGridContext,
  useGridColumns,
  useGridLayout,
  useVirtualization,
  useElementSize,
  getColumnId,
  normalizeSelectionConfig,
  InsideGridcellContext,
} from '@gridforge/react-core';
// Internal cross-package wiring: these helpers are
// not re-exported from the top-level `@gridforge/react-core` boundary; deep import is
// the supported path for the in-monorepo react package.
import {
  createAfterCommitNavigateEffect,
  createGridImperativeRefApi,
} from '@gridforge/react-core/engine/imperative';
import { useGridPremiumEngine } from './engine/useGridPremiumEngine';
import type {
  GridRef,
  GridForgeProps,
  GridCellInteractionContext,
  SortModelEntry,
  RangeSelection,
  FilterExpression,
  FilterLeaf,
  FilterGroup,
  GridColumn,
} from '@gridforge/react-core';
import {
  isFilterActive,
  isFilterExpressionEqual,
  getOperatorDefinition,
  createQuickFilterPredicate,
  warnConfigOnce,
} from '@gridforge/react-core';
import { cloneTree, resolveColumnAxis } from './features/headerFilter';
import { hasOrAcrossColumns } from './features/headerFilter/orAcrossColumns';
import { QuickFilterBar } from './features/quickFilter/QuickFilterBar';
import {
  sortingStateToModel,
  modelToSortingState,
  sortModelsEqual,
} from './features/sorting/sortingAdapters';
import {
  useColumnDragReorder,
  DragOverlay,
  DropIndicator,
  validateAndReconcileColumnOrder,
  reorderByColumnOrder,
  type DragPane,
  type ColumnReorderCommitContext,
} from './features/columnReorder';
import {
  maskDraggedPins,
  effectivePinnedColumns,
  reconcilePinDelta,
  type ConsumerPane,
} from './features/columnReorder/pinDelta';
import type { ColumnOrderState } from '@gridforge/react-core/table/types';
import { DEFAULT_HEADER_HEIGHT } from '@gridforge/core';
import { ClipboardManager } from './features/clipboard/ClipboardManager';
import { ExportManager } from './features/export/ExportManager';
import type { ExportContext, ExportOptions } from './features/export/types';
import {
  getGridModule,
  type GridInteractionResult,
  type GridModuleResult,
} from './modules/gridModule';
import { CommunityGridProvider } from './modules/CommunityGridProvider';
import { warnRenderErrorOnce } from './utils/warnRenderErrorOnce';
import { EditableCell } from './cells/EditableCell';
import { CommitToSelectionContext } from './cells/EditorHost';
import { ReadOnlyCell } from './cells/ReadOnlyCell';
import { PinnedPaneLayout } from './components/PinnedPaneLayout';
import { UnifiedScrollLayout } from './components/UnifiedScrollLayout';
import type { PooledRendererApi } from './components/PooledVirtualRowRenderer';


import { useInteractionRefs } from './hooks/useInteractionRefs';
import { StatusBar } from './features/statusBar';
import { useColumnPipeline } from './hooks/useColumnPipeline';
import { useWrappedRowHeights } from './hooks/useWrappedRowHeights';
import { useCellFocusManager } from './hooks/useCellFocusManager';
import { usePaneScrollSync } from './hooks/usePaneScrollSync';
import { useEditCallbacks } from './hooks/useEditCallbacks';
import { useGridEventHandlers } from './hooks/useGridEventHandlers';
import { useKeyboardContext } from './hooks/useKeyboardContext';
import {
  isDataCellVisibleInScrollCenter,
  isDataCellWhollyVisibleHorizontally,
} from './utils/gridScrollUtils';
import { useGridStatus } from './a11y/useGridStatus';
import { GridStatusRegion } from './a11y/GridStatusRegion';
import { gridMessages } from './a11y/gridMessages';
import type { GridAriaAttributes } from './a11y/paneRows';
import { GridErrorBoundary } from './components/GridErrorBoundary';
import { ColumnWindowBoundary } from './components/ColumnWindowBoundary';
import { GridErrorFallback } from './components/GridErrorFallback';
import './styles/index.css';

const ROW_SELECTION_CHECKBOX_COLUMN_ID = '__gf_row_select__';

const NO_MODULE_RESULT: GridModuleResult = {};
const NO_INTERACTIONS: GridInteractionResult = {};

/**
 * Three-Pane Architecture feature flag.
 * When true, three separate panes render left/center/right columns independently.
 * The old unified-scroll path handles non-pinned virtualized and non-virtualized.
 */
const THREE_PANE_ENABLED = true;

// Per-instance suffix for the pinned panes' row ids (see `rowIdPrefix`). The counter lives on
// `globalThis` so two copies of the library on one page never hand out the same number.
const GRID_INSTANCE_COUNTER_KEY = Symbol.for('gridforge.gridInstanceCounter');
const nextGridInstanceId = (): number => {
  const g = globalThis as unknown as Record<symbol, number | undefined>;
  return (g[GRID_INSTANCE_COUNTER_KEY] = (g[GRID_INSTANCE_COUNTER_KEY] ?? 0) + 1);
};
const noopSubscribe = () => () => {};
const emptyServerSnapshot = () => '';

/**
 * Prefix-sum of column left offsets, read from an explicit width map.
 *
 * `useColumnPipeline` derives the same offsets from each column's raw `size`, which is
 * the PRE-fill width. Body cells are sized from `unifiedLayout.widths`, which is
 * POST-fill, so under any fill layout mode the two disagree — see the fill-aware geometry below.
 * Callers pass the post-fill map here and keep the pipeline's column order, so slot
 * indices stay valid while the geometry matches what is actually painted.
 */
function cumulativeLeftsFromWidths(
  columns: readonly GridColumn<any>[],
  widths: Record<string, number>
): ReadonlyArray<number> {
  const lefts = new Array<number>(columns.length + 1);
  lefts[0] = 0;
  for (let i = 0; i < columns.length; i++) {
    const id = getColumnId(columns[i], i);
    lefts[i + 1] = lefts[i] + (widths[id] ?? (columns[i] as { size?: number }).size ?? 150);
  }
  return lefts;
}

/** A range with `start <= end` on both axes. */
function normalizeRange(range: RangeSelection): RangeSelection {
  return {
    startRow: Math.min(range.startRow, range.endRow),
    endRow: Math.max(range.startRow, range.endRow),
    startCol: Math.min(range.startCol, range.endCol),
    endCol: Math.max(range.startCol, range.endCol),
  };
}

const GridForgeInner = forwardRef<GridRef, GridForgeProps>(
  (
    {
      rows,
      columns,
      getCellValue,
      onCellChange: onCellChangeProp,
      config = {},
      renderCell,
      renderEditCell,
      renderHeader,
      isCellEditable: isCellEditableProp,
      onSortChanged,
      onColumnOrderChanged,
      onCellsFilled,
      onFilterChanged,
      onQuickFilterChanged,
      className = '',
      style,
      // ─── Conditional formatting (Basic) ───
      // Top-level callback props. Threaded into the row-renderer
      // call sites through `PinnedPaneLayout` / `UnifiedScrollLayout`.
      getRowClass,
      getCellClass,
    },
    ref
  ) => {
    // Required-prop runtime guard. TypeScript enforces this at compile time, but
    // JavaScript consumers and TS-bypass consumers (`as any`, `// @ts-ignore`)
    // can mount `<GridForge>` without it. The unguarded failure mode is a deep
    // `TypeError: getCellValue is not a function` from one of the read sites
    // below, with a stack trace that does not point to the missing-prop root
    // cause. Throw a typed
    // error at the construction site so the consumer's stack origin is the
    // `<GridForge>` mount, then let the grid-level error boundary catch it so
    // the host app survives.
    if (typeof getCellValue !== 'function') {
      throw new Error(
        `GridForge: \`getCellValue\` prop is required and must be a function. Received: ${typeof getCellValue}`
      );
    }
    const rowCount = typeof rows === 'number' ? rows : rows.length;
    // Prefix for the pinned panes' row ids that `aria-owns` points at (a11y/paneRows). Letters
    // and digits only: `useId`'s `:r1:` / `«r1»` break unquoted `[aria-owns~=id]` selectors. `useId`
    // is unique only within one React root (separately hydrated roots repeat the same ids), so on
    // the client each grid instance also appends its own counter. The server snapshot is empty, so
    // server markup and the hydration render agree; React re-renders with the client value right
    // after hydrating.
    const rowIdInstanceRef = useRef<string | null>(null);
    const rowIdInstance = React.useSyncExternalStore(
      noopSubscribe,
      () => (rowIdInstanceRef.current ??= `i${nextGridInstanceId()}`),
      emptyServerSnapshot
    );
    const rowIdPrefix = `gfid${React.useId().replace(/[^a-zA-Z0-9]/g, '')}${rowIdInstance}`;
    // Every change the grid makes (edit, paste, cut, fill, undo) goes through here and
    // is recorded (RAW row, column, value written). `useGridTable` keeps the sorted order for the
    // next data change in which those cells hold the written values (applied now, later or in a
    // transition); any other data change is the app's own and re-sorts.
    const pendingGridChangesRef = useRef<PendingGridChange[]>([]);
    const onCellChange = useCallback<typeof onCellChangeProp>(
      (rowIndex, columnId, value, rowRef) => {
        const pending = pendingGridChangesRef.current;
        // ponytail: cap for an app that rejects every edit and never sends new data.
        if (pending.length >= 1000) pending.shift();
        pending.push({ rowIndex, columnId, value });
        onCellChangeProp(rowIndex, columnId, value, rowRef);
      },
      [onCellChangeProp]
    );
    // ─── Canonical row-index translation infrastructure ───
    // Hoisted to the TOP of the render function so early hooks
    // (`useGridPremiumEngine`, `useEditCallbacks`, `useGridEventHandlers`,
    // `useKeyboardContext`, the module's interaction hook) — all of which run BEFORE
    // `useGridTable` materializes the canonical maps — can consume the
    // STABLE refs + getters here. The refs are populated below after
    // `useGridTable` runs; they are initialized to identity (`displayToRaw
    // === []` falls back to passthrough; `displayRowCount === rowCount`)
    // so the initial-render fallback is byte-identical to the steady-state
    // under no-filter/no-sort. The getters and helper are wrapped in
    // `useCallback([])` for stable identity across the render lifecycle —
    // any consumer using them as `useCallback` deps is unaffected.
    const displayRowCountRef = useRef<number>(rowCount);
    // per-grid memory of the cells (rawIndex|columnId) that held a number (see useEditCallbacks).
    const numericCells = useMemo(() => new Set<string>(), []);
    const displayToRawRef = useRef<readonly number[]>([]);
    const rawToDisplayRef = useRef<ReadonlyMap<number, number>>(new Map());
    const getDisplayRowCount = useCallback(() => displayRowCountRef.current, []);
    // Stable getter that resolves the live RAW → DISPLAY
    // map at call time. Threaded into `useGridColumns` so its cell function
    // can translate `row.index` (RAW) to DISPLAY for every engine-canonical
    // site.
    const getRawToDisplayMap = useCallback(() => rawToDisplayRef.current, []);
    /**
     * Canonical DISPLAY → RAW row-index translation (function-entry
     * pattern). Under no-filter/no-sort the map is the
     * identity; the helper degenerates to a passthrough.
     */
    const displayRowIndexToRaw = useCallback((displayIdx: number): number => {
      const map = displayToRawRef.current;
      const raw = map[displayIdx];
      // Defensive fallback: if the index is out of range (e.g. an engine
      // state field references a row that was just filtered out, or the
      // first render before `useGridTable` has populated the map), return
      // the input unchanged. The downstream `(rows)[raw]` then yields
      // `undefined`, which existing patterns handle.
      return typeof raw === 'number' ? raw : displayIdx;
    }, []);
    /**
     * STRICT sibling of the lenient helper above — returns `-1` instead of the
     * input when the display index has no row in the current model. Row
     * selection must use this one and never the lenient variant: the lenient
     * passthrough is exactly what resolved out-of-domain display indices onto
     * unrelated raw rows and put duplicated rows on the clipboard after a
     * filtered select-all.
     *
     * The two helpers coexist deliberately — the lenient one is still correct
     * for the write paths that depend on its passthrough — so read the name
     * before picking one.
     */
    const displayRowIndexToRawStrict = useCallback((displayIdx: number): number => {
      const raw = displayToRawRef.current[displayIdx];
      return typeof raw === 'number' ? raw : -1;
    }, []);
    /**
     * Consumer-facing `getCellValue` wrapper that translates DISPLAY → RAW
     * at the engine/consumer boundary. Every engine site
     * that invokes `ctx.getCellValue(rowIndex, columnId)` writes DISPLAY
     * `rowIndex` (engine state is canonical DISPLAY); this wrapper performs
     * the per-access translation so the unwrapped consumer-supplied
     * `getCellValue` receives RAW. Used by
     * `useGridEventHandlers` (cellInteractions) and `useKeyboardContext`
     * (keyboard edit-start value capture) — the two engine sites flagged
     * in the found file's Current State (`cellInteractions.ts:240`,
     * `keyboard.ts:372, 412, 476, 493`).
     */
    const getCellValueByDisplayIdx = useCallback(
      (displayIdx: number, columnId: string) =>
        getCellValue(displayRowIndexToRaw(displayIdx), columnId),
      [getCellValue, displayRowIndexToRaw]
    );
    /**
     * Consumer-facing row-reference accessor that translates DISPLAY → RAW
     * at the engine/consumer boundary. Symmetric with
     * `getCellValueByDisplayIdx`. Engine sites pass DISPLAY `rowIndex`;
     * `rows[rawIdx]` resolves to the correct stable record under filter/
     * sort. Used by the same engine sites listed above.
     */
    const getRowRefByDisplayIdx = useCallback(
      (displayIdx: number): any => {
        const rawIndex = displayRowIndexToRaw(displayIdx);
        return typeof rows === 'number' ? undefined : (rows as readonly any[])[rawIndex];
      },
      [rows, displayRowIndexToRaw]
    );
    const gridContext = useGridContext();
    // `isCellChangedByDisplayIdx` is defined below, after the engine is
    // constructed (the engine owns the changed-cells state). Placeholder
    // ref declaration here avoids a TDZ for any consumer that captures it
    // in a memo dep array prior to engine setup.

    // Read once per grid; the module is registered before the first render.
    const gridModule = getGridModule();
    const resolvedColumns = useMemo(
      () =>
        gridModule?.transformColumns
          ? gridModule.transformColumns(columns, config?.formatting?.defaultLocale)
          : columns,
      [gridModule, columns, config?.formatting?.defaultLocale]
    );
    const containerRef = useRef<HTMLDivElement>(null);
    const scrollableRef = useRef<HTMLDivElement>(null);
    // State-tracked mirror of `scrollableRef.current`. Bumped via the
    // ref-callbacks in `UnifiedScrollLayout` and `PinnedPaneLayout` so column-
    // virt's `cvSubscribeScroll` has a stable React dep — without this, the
    // scroll subscription gets stuck on the original scroll element across
    // Path 3 ↔ Path 4 transitions (the OLD element is unmounted by the browser
    // but the subscription was never re-bound on the NEW element).
    const [cvScrollEl, setCvScrollEl] = useState<HTMLElement | null>(null);
    const unifiedHeaderRef = useRef<HTMLDivElement | null>(null);
    const clipboardManager = useRef(new ClipboardManager()).current;
    const scrollableSize = useElementSize(scrollableRef);
    const unifiedHeaderSize = useElementSize(unifiedHeaderRef);
    const containerSize = useElementSize(containerRef);

    // Community export: CSV only. The Pro module replaces it (see `moduleResult` below).
    const communityExportManager = useRef(new ExportManager()).current;
    const createCommunityExport = useCallback(
      (context: ExportContext) => (options: ExportOptions) =>
        communityExportManager.export(options, context),
      [communityExportManager]
    );

    // As configured. Read only before the module call; later readers use the
    // `effectiveSelectionConfig` below.
    const configuredSelectionConfig = useMemo(
      () => normalizeSelectionConfig(config.selection),
      [config.selection]
    );

    // Right-pinned column ids — used by useColumnPipeline → useColumnResize to flip
    // the resize handle to the LEFT edge for right-pinned columns and invert pointer-move
    // math (drag-left grows the column, drag-right shrinks it). The ref is updated
    // after useGridLayout runs each render (see pinnedLayoutRef sync block below);
    // the resize handler reads the latest set at click time, well after layout settles.
    const rightPinnedIdsRef = useRef<Set<string>>(new Set());
    const getIsRightPinned = useCallback(
      (columnId: string) => rightPinnedIdsRef.current.has(columnId),
      []
    );

    // Stable callbacks for column autosizing. The actual implementations are
    // assigned later in render once the pane refs and editing-cell state are in
    // scope; useColumnPipeline holds these stable wrappers.
    const getPaneRootForColumnRef = useRef<(columnId: string) => HTMLElement | null>(
      () => null
    );
    const getEditingCellRef = useRef<
      () => { rowIndex: number; columnId: string } | null
    >(() => null);
    const getPaneRootForColumn = useCallback(
      (columnId: string) => getPaneRootForColumnRef.current(columnId),
      []
    );
    const getEditingCell = useCallback(
      () => getEditingCellRef.current(),
      []
    );

    // Column-order state hoisted from `useGridTable`
    // (the renderer pipeline must *consume* `state.columnOrder` BEFORE
    // pinned-pane partitioning, not just write it into the table model). Hoisting
    // the state here makes it available upstream of `useGridPremiumEngine`
    // so the engine sees the reordered column array. The same state is
    // passed into `useGridTable` below, keeping the table model in sync.
    // Empty array means "fall back to natural array order" (the table model's
    // treats this as unset).
    const [columnOrder, setColumnOrder] = useState<ColumnOrderState>([]);

    // Column-virtualization scroll-container accessors. The actual scroll element
    // is `scrollableRef.current` (the unified-scroll container on Path 2). Stable
    // accessors so `useColumnPipeline` / `useColumnWindow` can read the latest
    // `scrollLeft` / `clientWidth` from the freshly-attached DOM element across
    // renders without needing the element identity itself.
    const cvGetScrollLeft = useCallback(() => scrollableRef.current?.scrollLeft ?? 0, []);
    const cvSetScrollLeft = useCallback((px: number) => {
      const el = scrollableRef.current;
      if (el) el.scrollLeft = px;
    }, []);
    const cvGetViewportWidth = useCallback(() => scrollableRef.current?.clientWidth ?? 0, []);
    const cvSubscribeScroll = useCallback((callback: () => void) => {
      const el = cvScrollEl;
      if (!el) return () => {};
      el.addEventListener('scroll', callback, { passive: true });
      return () => el.removeEventListener('scroll', callback);
    }, [cvScrollEl]);

    // Auto-pin / auto-unpin state — populated by a successful cross-pane reorder
    // drop. The consumer's `config.pinnedColumns` prop and column objects are NOT
    // mutated; instead we keep a delta layered over the consumer's pins (auto-pin/unpin on drop;
    // contract: "pinnedColumns prop is not mutated").
    const [autoPinLeft, setAutoPinLeft] = useState<string[]>([]);
    const [autoPinRight, setAutoPinRight] = useState<string[]>([]);
    const [autoUnpinIds, setAutoUnpinIds] = useState<Set<string>>(() => new Set());

    // An id in any delta set takes its pane from the delta only, for
    // both pin sources (`config.pinnedColumns` and `column.pinned`). Applied here,
    // at the pipeline input, so the pipeline's column-window count and the
    // engine's pane partition read the same effective pins. With no delta both
    // values keep the consumer's references.
    const pinDelta = useMemo(
      () => ({ autoPinLeft, autoPinRight, autoUnpinIds }),
      [autoPinLeft, autoPinRight, autoUnpinIds]
    );

    // Newest change wins: the app's pane for each
    // delta id when it entered the delta. When the app's pins later give that id
    // another pane, the id leaves the delta and the app's pin applies. Updated
    // during render (React's "adjust state while rendering" pattern): React
    // re-renders at once and never commits the stale output; state only, no refs.
    const [pinDeltaBase, setPinDeltaBase] = useState<ReadonlyMap<string, ConsumerPane>>(
      () => new Map()
    );
    const pinDeltaUpdate = useMemo(
      () => reconcilePinDelta(pinDelta, pinDeltaBase, config?.pinnedColumns ?? {}, resolvedColumns),
      [pinDelta, pinDeltaBase, config?.pinnedColumns, resolvedColumns]
    );
    if (pinDeltaUpdate) {
      setAutoPinLeft(pinDeltaUpdate.delta.autoPinLeft);
      setAutoPinRight(pinDeltaUpdate.delta.autoPinRight);
      setAutoUnpinIds(pinDeltaUpdate.delta.autoUnpinIds);
      setPinDeltaBase(pinDeltaUpdate.base);
    }

    // With a non-empty delta the effective pin lists are rebuilt
    // whenever their inputs change identity; the column pipeline keys the column
    // window's slot pool on them. Read `config.pinnedColumns` (not the whole
    // `config`) and keep the lists by content, so a fresh `config` literal with the
    // same pins keeps their identity. With an empty delta the consumer's `config`
    // passes through unchanged.
    const deltaPins = useMemo(() => {
      const pinnedColumns = config?.pinnedColumns ?? {};
      const effective = effectivePinnedColumns(pinnedColumns, pinDelta, resolvedColumns);
      return effective === pinnedColumns ? null : effective;
    }, [config?.pinnedColumns, pinDelta, resolvedColumns]);
    const deltaPinsKey =
      deltaPins &&
      `${(deltaPins.left ?? []).join('\u0000')}\u0001${(deltaPins.right ?? []).join('\u0000')}`;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on content
    const stableDeltaPins = useMemo(() => deltaPins, [deltaPinsKey]);
    const effectiveConfig = useMemo(
      () => (stableDeltaPins ? { ...config, pinnedColumns: stableDeltaPins } : config),
      [config, stableDeltaPins]
    );
    const maskedResolvedColumns = useMemo(
      () => maskDraggedPins(resolvedColumns, pinDelta),
      [resolvedColumns, pinDelta]
    );

    // Fill-aware column geometry, published to `useColumnWindow`'s imperative slot
    // writers. Declared here because the pipeline needs the ref object now, but the
    // array it holds can only be computed after `useGridLayout` runs (see the
    // assignment further down).
    const fillAwareCumulativeLeftsRef = useRef<ReadonlyArray<number> | null>(null);

    const {
      columnsWithSelection: columnsWithSelectionNatural,
      getResizeHandleProps,
      effectiveColumnResizeConfig,
      onColumnResizeStep,
      autoSizeColumn,
      autoSizeColumns,
      // `cumulativeColumnLefts`, `cvCumulativeColumnLefts` and `cvScrollableColumns` are
      // intentionally NOT destructured here: the pipeline derives them from pre-fill
      // `column.size` in NATURAL column order, and painted geometry needs post-fill widths
      // in VISUAL order. Replacements under the same names are derived below, once
      // `unifiedLayout` exists.
      cvActive,
      columnWindowOptions,
    } = useColumnPipeline({
      resolvedColumns: maskedResolvedColumns,
      config: effectiveConfig,
      selectionRow: configuredSelectionConfig.row,
      getIsRightPinned,
      getPaneRootForColumn,
      getEditingCell,
      columnVirtualization: {
        getScrollLeft: cvGetScrollLeft,
        setScrollLeft: cvSetScrollLeft,
        getViewportWidth: cvGetViewportWidth,
        subscribeScroll: cvSubscribeScroll,
      },
      cumulativeColumnLeftsOverrideRef: fillAwareCumulativeLeftsRef,
    });

    // Column-window imperative handle — populated by `<ColumnWindowBoundary>`
    // during its render (children mount/render before Grid's effects run, so
    // every effect below sees a live handle).
    const columnWindowApiRef = useRef<import('./components/ColumnWindowBoundary').ColumnWindowApi | null>(null);
    const ensureColumnWindowCoversCellStable = useCallback(
      (rowIndex: number, columnId: string) => {
        columnWindowApiRef.current?.ensureColumnWindowCoversCell(rowIndex, columnId);
      },
      []
    );

    // Apply `columnOrder` to `columnsWithSelection` BEFORE pinned-pane
    // partitioning runs (Defect 1 fix — Implementation Scope addition).
    // Reorder rule mirrors the `setColumnOrder` validation/reconciliation
    // contract (filter to known ids; append extant-but-omitted ids in
    // natural position). The pin set is independent of reorder state —
    // `usePinnedColumns` partitions by the effective pins from both sources,
    // `config.pinnedColumns.{left,right}` and `column.pinned` (the auto-pin
    // delta overrides both for its ids, via `effectiveConfig` and
    // `maskDraggedPins`), and preserves the input array's relative order
    // within each partition. Downstream derivations
    // (`unifiedNavColumnIds`, `unifiedLayout`, `globalColumnIndexById`,
    // navigation array, autosize/resize pipelines) all read from the
    // reordered/partitioned arrays and therefore agree automatically.
    const columnsWithSelection = useMemo(
      () =>
        reorderByColumnOrder(columnsWithSelectionNatural, columnOrder, (c, i) =>
          getColumnId(c, i)
        ),
      [columnsWithSelectionNatural, columnOrder]
    );

    // Reconciliation: when the natural column id set drifts (column added,
    // removed, or renamed), filter the stored order to known ids and append
    // any new ids in their natural array-order positions. Keeps the table model's
    // `state.columnOrder` consistent with the live column set. Reads the
    // latest stored order via a ref so this effect can run on every
    // `columnsWithSelectionNatural` change without depending on
    // `columnOrder` itself (which would cause an extra render every time
    // the user reorders).
    const columnOrderRef = useRef<ColumnOrderState>(columnOrder);
    columnOrderRef.current = columnOrder;
    useEffect(() => {
      const current = columnOrderRef.current;
      if (current.length === 0) return; // never-modified — natural order is in effect.
      const knownIds = new Set<string>();
      const naturalOrder: string[] = [];
      for (let i = 0; i < columnsWithSelectionNatural.length; i++) {
        const id = getColumnId(columnsWithSelectionNatural[i], i);
        knownIds.add(id);
        naturalOrder.push(id);
      }
      const filtered = current.filter((id) => knownIds.has(id));
      const presentInFiltered = new Set(filtered);
      for (const id of naturalOrder) {
        if (!presentInFiltered.has(id)) filtered.push(id);
      }
      const same =
        filtered.length === current.length &&
        filtered.every((id, idx) => id === current[idx]);
      if (!same) {
        setColumnOrder(filtered);
      }
    }, [columnsWithSelectionNatural]);


    // Basic callbacks are top-level props outside the
    // `config.conditionalFormatting` block — the master switch does NOT
    // suppress them.
    const effectiveGetRowClass = getRowClass;
    const effectiveGetCellClass = getCellClass;

    // Screen-reader status channel — single polite + assertive region. The hook returns `announce` for
    // call sites and the two messages this render pass should display.
    const { announce, politeMessage, assertiveMessage } = useGridStatus();

    // Per-row boundary trip
    // handler routes an assertive announcement through the existing status
    // region. Stable identity so the per-row boundaries don't re-mount on every
    // Grid render. The grid-level boundary's onError callback is wired in the
    // outer `<GridForge>` component (see below) — it can't live here because
    // the grid-level boundary catches throws originating in `<GridForgeInner>`'s
    // own render and so must be mounted *outside* this component.
    const handleRowError = useCallback(
      (_error: Error, info: { scope: 'row' | 'grid'; rowIndex?: number }) => {
        const idx = info.rowIndex ?? 0;
        announce(gridMessages.rowRenderError(idx), { assertive: true });
      },
      [announce]
    );

    // Filter tree state lives here, above the module hook; the Pro module reads it for its licence
    // gate. The API and the header UI write through `commitFilterTree`; `useGridTable` applies it. Its table-model `onGlobalFilterChange` (reachable through
    // `cell.getContext().table` in renderCell) runs the same OR-across-columns check.
    const [filterModel, setFilterModel] = useState<FilterExpression>(EMPTY_FILTER_MODEL);
    // Turning `config.headerFilter.enabled` off clears a non-empty stored filter model,
    // so rows, `getFilterModel`, the status bar and the licence gate agree, and `onFilterChanged`
    // fires. State, not a ref, holds the previous value; adjusted during render, not in
    // an effect. An already-empty tree is left alone by React (same reference) or by the
    // structural no-op checks of the filter effects.
    const headerFilterEnabled = config?.headerFilter?.enabled !== false;
    const [prevHeaderFilterEnabled, setPrevHeaderFilterEnabled] = useState(headerFilterEnabled);
    if (prevHeaderFilterEnabled !== headerFilterEnabled) {
      setPrevHeaderFilterEnabled(headerFilterEnabled);
      if (!headerFilterEnabled) setFilterModel(EMPTY_FILTER_MODEL);
    }

    // The Pro package, when installed, joins here (licence enforcement, Pro export
    // formats, paste/cut, formulas, plugins). Nothing registered = the Community grid.
    const moduleResult =
      gridModule?.useGridModule?.({
        config,
        columns,
        resolvedColumns,
        selection: configuredSelectionConfig,
        filterModel,
        announce,
        clipboardManager,
      }) ?? NO_MODULE_RESULT;
    const formulasEnabled = moduleResult.formulasEnabled === true;
    const clipboardPasteCut = moduleResult.clipboardPasteCut;
    const createExport = moduleResult.createExport ?? createCommunityExport;
    // Without a module range slot (`@gridforge/react-pro`) `multi` behaves
    // as `single`. Keyed on the slot's presence, never on the slot object (it changes per range).
    const hasCellRange = moduleResult.cellRange != null;
    const multiFallsBackToSingle = !hasCellRange && configuredSelectionConfig.cell === 'multi';
    const effectiveSelectionConfig = useMemo(
      () =>
        multiFallsBackToSingle
          ? { ...configuredSelectionConfig, cell: 'single' as const }
          : configuredSelectionConfig,
      [configuredSelectionConfig, multiFallsBackToSingle]
    );
    // Say so once instead of falling back silently. In an effect,
    // not in render: nothing logged on the server, no key spent by a discarded render.
    useEffect(() => {
      if (process.env.NODE_ENV !== 'production' && multiFallsBackToSingle) {
        warnConfigOnce(
          "[GridForge] selection.cell 'multi' needs import '@gridforge/react-pro'; using 'single'",
          'config:selection-cell-multi-without-pro'
        );
      }
    }, [multiFallsBackToSingle]);
    // A column's own filter commit mode
    // needs the Pro module; without it the grid-level mode applies and the grid says so once.
    // Effect, not render (as the `multi` message above).
    const headerFilterMasterOn = (config as any)?.headerFilter?.enabled !== false;
    const ownFilterCommitModeIgnored = useMemo(
      () =>
        gridModule?.resolveFilterCommitMode == null &&
        headerFilterMasterOn &&
        resolvedColumns.some(
          (c) => (c as { filter?: { commitMode?: unknown } }).filter?.commitMode != null
        ),
      [gridModule, headerFilterMasterOn, resolvedColumns]
    );
    useEffect(() => {
      if (process.env.NODE_ENV !== 'production' && ownFilterCommitModeIgnored) {
        warnConfigOnce(
          "[GridForge] column.filter.commitMode needs import '@gridforge/react-pro'; using config.headerFilter.commitMode.",
          'headerFilter.columnCommitMode'
        );
      }
    }, [ownFilterCommitModeIgnored]);
    // Each Pro-only member set while the module part
    // that implements it is absent says so once. Members off by their own switch stay quiet.
    // Built only in development; effect, not render (as above).
    let proConfigWithoutPro = '';
    if (process.env.NODE_ENV !== 'production') {
      const interactionsAbsent = gridModule?.useGridInteractions == null;
      const cf = config.conditionalFormatting;
      const fillOn = config.fillHandle?.enabled !== false;
      // Pro runs row validators only for an array (`useRowValidation`); a non-array is not "set".
      const rv = config?.validation?.rowValidators;
      proConfigWithoutPro = [
        interactionsAbsent && config.fillHandle != null && fillOn && 'config.fillHandle',
        interactionsAbsent && typeof onCellsFilled === 'function' && fillOn && 'onCellsFilled',
        interactionsAbsent &&
          config.contextMenu != null &&
          config.contextMenu.enabled !== false &&
          'config.contextMenu',
        interactionsAbsent &&
          cf != null &&
          cf.enabled !== false &&
          (cf.rules?.length ?? 0) +
            (cf.colorScales?.length ?? 0) +
            (cf.dataBars?.length ?? 0) +
            (cf.iconSets?.length ?? 0) >
            0 &&
          'config.conditionalFormatting',
        moduleResult.validateRow == null &&
          Array.isArray(rv) &&
          rv.length > 0 &&
          'config.validation.rowValidators',
        gridModule?.AggregationPanels == null &&
          config.statusBar?.enabled !== false &&
          config.statusBar?.aggregationPanels !== false &&
          resolvedColumns.some((c) => c.aggregation != null) &&
          'column.aggregation',
      ]
        .filter(Boolean)
        .join('|');
    }
    useEffect(() => {
      if (process.env.NODE_ENV === 'production' || proConfigWithoutPro === '') return;
      for (const member of proConfigWithoutPro.split('|')) {
        warnConfigOnce(
          `[GridForge] ${member} needs import '@gridforge/react-pro'; ignored.`,
          `pro-config:${member}`
        );
      }
    }, [proConfigWithoutPro]);

    const isCellEditableForNav = useCallback(
      (rowIndex: number, columnId: string) => {
        // The row-selection checkbox column is reachable by arrow keys (so screen
        // readers and keyboard-only users can land on it). It's NOT a Tab/Enter
        // stop — that's enforced separately via `isTabStop` (see keyboardContext).
        // Returning true here makes the navigation skip-non-editable logic treat
        // it as a navigable target. Editing-mode entry on this column is blocked
        // separately in the engine's keyboard handler via the
        // `rowSelectionCheckboxColumnId` context field.
        if (columnId === ROW_SELECTION_CHECKBOX_COLUMN_ID) return true;
        if (!isCellEditableProp) return false;
        // Function-entry translation: `rowIndex`
        // arrives from `useGridNavigation`'s DISPLAY-space arithmetic;
        // translate to RAW once at entry so `rows[rawIdx]` resolves to the
        // correct consumer record and the consumer's `isCellEditableProp`
        // callback receives a RAW `rowIndex`.
        const rawIndex = displayToRawRef.current[rowIndex] ?? rowIndex;
        const rowRef = typeof rows === 'number' ? undefined : (rows as readonly any[])[rawIndex];
        return isCellEditableProp(rawIndex, columnId, rowRef);
      },
      [isCellEditableProp, rows]
    );

    // Returns false for non-Enter stops (the row-selection checkbox column).
    // Threaded through to useGridNavigation so Enter skips the checkbox while
    // Tab and arrow keys still reach it.
    const isEnterStopForNav = useCallback(
      (columnId: string) => columnId !== ROW_SELECTION_CHECKBOX_COLUMN_ID,
      []
    );

    const stableOnCellChange = useCallback(
      (rowIndex: number, columnId: string, value: any, rowRef?: any) => {
        onCellChange(rowIndex, columnId, value, rowRef);
        gridContext.setEditingCell(null);
      },
      [onCellChange, gridContext.setEditingCell]
    );

    const engine = useGridPremiumEngine({
      columns: columnsWithSelection,
      rowCount,
      // Navigation arithmetic operates in DISPLAY space so ArrowUp/ArrowDown
      // under filter/sort advances by one visually-adjacent row. The getter
      // reads through `displayRowCountRef` (updated below from
      // `useGridTable.displayRowCount`) at call time, so the navigation
      // callbacks stay referentially stable across filter/sort gestures.
      getDisplayRowCount,
      // Row selection stores RAW keys, so the engine needs both
      // translation directions. Same ref-backed-getter lifecycle as
      // `getDisplayRowCount` — this hook runs before `useGridTable`, and the
      // refs are populated below, well before any user gesture can fire.
      displayRowIndexToRawStrict,
      getRawToDisplay: getRawToDisplayMap,
      cellRange: moduleResult.cellRange,
      validateRow: moduleResult.validateRow,
      config: effectiveConfig,
      getCellValue,
      onCellChange: stableOnCellChange,
      isCellEditable: isCellEditableProp ? isCellEditableForNav : undefined,
      isEnterStop: isEnterStopForNav,
    });

    const { state: engineState, commands: engineCommands, view: engineView } = engine;
    const editingCell = engineState.editingCell;
    const validationError = engineState.validationError;
    const getFocusedCell = engineState.getFocusedCell;
    const rangeSelection = engineState.rangeSelection;
    const selectedRowKeys = engineState.selectedRowKeys;
    const isSelecting = engineState.isSelecting;
    const isCellInRange = engineCommands.isCellInRange;
    const cancelEdit = engineCommands.cancelEdit;
    const commitEdit = engineCommands.commitEdit;
    const updateEditValue = engineCommands.updateEditValue;
    const syncEditValueRef = engineCommands.syncEditValueRef;
    const getEditValue = engineState.getEditValue;
    const getEditInitialBuffer = engineState.getEditInitialBuffer;
    const getEditFromClear = engineState.getEditFromClear;
    const getEditFromTyping = engineState.getEditFromTyping;
    const focusCell = engineCommands.focusCell;
    const addChangedCell = engineCommands.addChangedCell;
    const isCellChanged = engineState.isCellChanged;
    // The write path keys dirty markers by RAW. Cell renderers query
    // `isCellChanged` with DISPLAY `rowIndex`. Wrap at this boundary so
    // the renderer-side query translates DISPLAY → RAW before consulting
    // the canonical store. Per-access translation (a single lookup).
    const isCellChangedByDisplayIdx = useCallback(
      (rowIndex: number, columnId: string) =>
        isCellChanged(displayRowIndexToRaw(rowIndex), columnId),
      [isCellChanged, displayRowIndexToRaw]
    );
    const navigateByEnter = engineCommands.navigateByEnter;
    const navigateByTab = engineCommands.navigateByTab;

    // Force re-render after keyboard focus change so isFocused (gf-cell-focused) stays in sync with DOM focus
    const [focusVersion, setFocusVersion] = useState(0);

    // Pool renderer's imperative API for focus chrome. The pool is React.memo'd and does not
    // re-render on focus changes (focusedCell is a useRef, not state, by design). Instead the
    // pool exposes applyFocus() here, and Grid.tsx calls it whenever focusVersion bumps.
    const poolApiRef = useRef<PooledRendererApi | null>(null);

    useEffect(() => {
      poolApiRef.current?.applyFocus();
    }, [focusVersion]);

    // True while focusCellDom is firing a programmatic .focus() on a cell. The cell's React
    // onFocus handler routes through cellClickBehavior → focusCell; without this guard, a
    // queued rAF .focus() for an older row arrives after the engine has moved on (held arrow
    // key) and drags engine state backwards. .focus() dispatches its event synchronously so
    // set-true / call / set-false brackets the entire handler window.
    const programmaticFocusActiveRef = useRef(false);

    const {
      focusCellDom,
      focusCellDomAfterCommit,
      getFocusExitCount,
      applyFocusClass,
      pinnedLayoutRef,
      revealCellHorizontallyInScrollViewport,
    } = useCellFocusManager({
      containerRef,
      scrollableRef,
      engineState,
      virtualizationEnabled: config?.virtualization?.enabled,
      setFocusVersion,
      programmaticFocusActiveRef,
      cellSelectionMode: effectiveSelectionConfig.cell,
      // This guarantees that
      // the target column is in the rendered window before any DOM query.
      // No-op when virtualization is unset/disabled or threshold not met.
      ensureColumnWindowCoversCell: ensureColumnWindowCoversCellStable,
    });

    const afterCommitEffectRef = useRef<
      ((newRow: number, newColId: string, newColIdx: number) => void) | null
    >(null);

    // Stable ref pattern (same as afterCommitEffectRef): implementation is assigned
    // after usePaneScrollSync once handleScrollToCell is available.
    const scrollCellIntoViewIfHiddenRef = useRef<
      (rowIndex: number, columnId: string, opts?: { whole?: boolean }) => void
    >(
      () => {}
    );
    const scrollCellIntoViewIfHidden = useCallback(
      (rowIndex: number, columnId: string, opts?: { whole?: boolean }) =>
        scrollCellIntoViewIfHiddenRef.current(rowIndex, columnId, opts),
      []
    );
    // Same ref pattern for handleScrollToCell — used by `useGridEventHandlers` for the fresh-grid Tab-from-outside redirect
    // that scrolls to row 0 before focusing.
    const handleScrollToCellRef = useRef<
      (
        rowIndex: number,
        columnId: string,
        options?: { align?: 'auto' | 'start' | 'end' | 'center' }
      ) => void
    >(() => {});
    const handleScrollToCellStable = useCallback(
      (
        rowIndex: number,
        columnId: string,
        options?: { align?: 'auto' | 'start' | 'end' | 'center' }
      ) => handleScrollToCellRef.current(rowIndex, columnId, options),
      []
    );

    const {
      lastMouseDownCellRef,
      shiftCheckboxRowRangeActiveRef,
      checkboxRowAnchorRef,
      lastClickForSyntheticDblclickRef,
      rightClickInProgressRef,
      interactionIdRef,
      editOpenedByInteractionIdRef,
      editActivationSourceRef,
      editStartKeyRef,
      editSessionIdRef,
      lastEditingCellKeyRef,
      editingVisibilityRef,
      handleVirtualRowMouseEnter,
      handleVirtualRowMouseLeave,
      handleCellPointerEnter,
      handleCellPointerLeave,
      clearAllCellPointerHovered,
      getNextInteractionId,
    } = useInteractionRefs(containerRef);
    // The cell range gestures are the module's (`useGridInteractions` result,
    // mirrored below once per render). This stable object forwards to them at event time; each
    // method answers `false` (not handled) when the module has none.
    const cellRangeInteractionsRef = useRef<GridInteractionResult>(NO_INTERACTIONS);
    const cellRangePointer = useMemo<NonNullable<GridCellInteractionContext['cellRangePointer']>>(
      () => ({
        mouseDown: (rowIndex, columnId, colIdx, detail, shiftKey, nativeEvent, anchor, ctx) =>
          cellRangeInteractionsRef.current.cellRangePointer?.mouseDown(
            rowIndex,
            columnId,
            colIdx,
            detail,
            shiftKey,
            nativeEvent,
            anchor,
            ctx
          ) === true,
        click: (rowIndex, columnId, colIdx, shiftKey, focused, last, ctx) =>
          cellRangeInteractionsRef.current.cellRangePointer?.click(
            rowIndex,
            columnId,
            colIdx,
            shiftKey,
            focused,
            last,
            ctx
          ) === true,
        focusAfterClick: (shiftKey) =>
          cellRangeInteractionsRef.current.cellRangePointer?.focusAfterClick(shiftKey) === true,
        cancelPendingStart: () => {
          cellRangeInteractionsRef.current.cellRangePointer?.cancelPendingStart();
        },
        resetShiftGesture: () => {
          cellRangeInteractionsRef.current.cellRangePointer?.resetShiftGesture();
        },
      }),
      []
    );
    const lastCommitFailedRef = useRef(false);
    // Set to true for a double-rAF window around the scrollToCell call inside
    // createAfterCommitNavigateEffect. Prevents handleScrollWhileDateLikeEditing from
    // treating the programmatic commit-navigate scroll as a user scroll that should
    // close the picker and cancel the new edit session on the destination cell.
    const isCommitNavigateScrollRef = useRef(false);

    // Bump editSessionId SYNCHRONOUSLY during render whenever editingCell's
    // (rowIndex, columnId) changes. Doing this in a useEffect would defer the
    // bump by one render — long enough for the slot-recycling path to mount a
    // new TextEditor against the OLD id, then re-mount it against the NEW id
    // a render later, producing two different `sessionKey`s for the same edit
    // session and breaking the selection-snapshot lookup. Mutating a ref
    // during render is the idiomatic React pattern for "previous-value"
    // tracking and is safe (refs aren't React state).
    const currentEditingKey = editingCell
      ? `${editingCell.rowIndex}:${editingCell.columnId}`
      : null;
    if (currentEditingKey != null && currentEditingKey !== lastEditingCellKeyRef.current) {
      editSessionIdRef.current += 1;
      lastEditingCellKeyRef.current = currentEditingKey;
    }
    // Column virtualization — `pinnedColumnId` reservation. The active edit's column
    // is rendered as a standalone island when scrolled out of the natural
    // window, mirroring the row-pool's `pinnedRowIndex` slot-stealing. Setter
    // is invoked on edit start (`columnId`) and clear (`null`); when there's
    // no edit, the value is null and the natural window applies.
    useEffect(() => {
      columnWindowApiRef.current?.setPinnedColumnId(editingCell?.columnId ?? null);
    }, [editingCell?.columnId]);

    useEffect(() => {
      if (!editingCell) {
        lastCommitFailedRef.current = false;
        editOpenedByInteractionIdRef.current = null;
        editActivationSourceRef.current = null;
        lastEditingCellKeyRef.current = null;
      } else if (editActivationSourceRef.current == null) {
        // Editing was started without pointer/typing marker (e.g. Enter activation).
        editActivationSourceRef.current = 'keyboard';
      }
    }, [editingCell]);

    const isDateLikeEditingCell = useMemo(() => {
      if (!editingCell) return false;
      const colIdx = columnsWithSelection.findIndex(
        (c, idx) => getColumnId(c, idx) === editingCell.columnId
      );
      const column = colIdx >= 0 ? columnsWithSelection[colIdx] : null;
      const formatType = (column as any)?.meta?.format?.type as string | undefined;
      return formatType === 'date' || formatType === 'datetime' || formatType === 'time';
    }, [editingCell, columnsWithSelection]);

    useEffect(() => {
      if (!editingCell || !isDateLikeEditingCell) return;
      const { rowIndex, columnId } = editingCell;
      const isPickerInternalScrollTarget = (target: EventTarget | null): boolean => {
        if (!(target instanceof Element)) return false;
        return target.closest(
          [
            '.react-datepicker',
            '.react-datepicker-popper',
            '.react-datepicker__time-container',
            '.react-datepicker__time-box',
            '.react-datepicker__time-list',
            '.gf-datepicker-apply-shell',
          ].join(', ')
        ) != null;
      };
      // Snapshot scrollTop at the moment this effect runs so the first scroll event can
      // compare against it to detect whether the scroll was vertical or horizontal-only.
      const scrollEl = scrollableRef.current;
      let lastScrollTop = scrollEl?.scrollTop ?? 0;

      const handleScrollWhileDateLikeEditing = (event: Event) => {
        // Ignore scroll events from inside the datepicker popup itself (e.g. time list),
        // otherwise datetime/time can immediately close on open due to internal picker scroll.
        if (isPickerInternalScrollTarget(event.target)) return;

        // A text field scrolling is the editor moving its own value — segment
        // navigation sets `input.scrollLeft` to bring the selected segment into view. An
        // input's scroll cannot move the cell, so it must not cancel the edit.
        if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
          return;
        }

        // Ignore the programmatic scroll that comes from scrollToCell during a commit-navigate
        // sequence. That scroll fires to bring the destination cell into view; treating it as
        // a user-initiated "close the picker" scroll would cancel the new edit session on the
        // destination cell before focusAndSelect even runs.
        if (isCommitNavigateScrollRef.current) return;

        // Pinned columns are position:sticky horizontally — the cell remains fully visible
        // regardless of how far the user scrolls left/right. Only close the picker when
        // the grid container scrolls *vertically* (which moves the row off-screen).
        const { leftPinnedIds, rightPinnedIds } = pinnedLayoutRef.current;
        const isEditingPinnedCol = leftPinnedIds.has(columnId) || rightPinnedIds.has(columnId);
        if (isEditingPinnedCol && scrollEl) {
          const isFromGridScroll =
            event.target === scrollEl || scrollEl.contains(event.target as Node);
          if (isFromGridScroll) {
            const currentScrollTop = scrollEl.scrollTop;
            const isHorizontalOnly = currentScrollTop === lastScrollTop;
            lastScrollTop = currentScrollTop;
            if (isHorizontalOnly) return; // horizontal-only — pinned cell still visible, keep picker open
          }
        }

        // Treat scroll as an explicit close/cancel action for date-like popup editors.
        cancelEdit();
        if (typeof requestAnimationFrame !== 'undefined') {
          // Read the exit count now so a move out of the grid before the frame wins.
          const exitCount = getFocusExitCount();
          requestAnimationFrame(() => {
            focusCellDom(rowIndex, columnId, { exitCount });
          });
        } else {
          focusCellDom(rowIndex, columnId);
        }
      };
      // Capture true catches nested scroll container events (including grid scroll section).
      window.addEventListener('scroll', handleScrollWhileDateLikeEditing, true);
      return () => {
        window.removeEventListener('scroll', handleScrollWhileDateLikeEditing, true);
      };
    }, [editingCell, isDateLikeEditingCell, cancelEdit, focusCellDom, getFocusExitCount]);

    const pinnedColumnsResult = engineView.pinnedColumns;

    // Unified column IDs in visual order (left-pinned → center → right-pinned).
    // Needed by useEditCallbacks (handleCommitAndNavigate) and keyboardContext.
    const unifiedNavColumnIds = useMemo(() => {
      if (!pinnedColumnsResult.hasPinnedColumns) {
        return columnsWithSelection.map((c, i) => getColumnId(c, i));
      }
      return [
        ...pinnedColumnsResult.pinnedLeft.columns.map((c, i) => getColumnId(c, i)),
        ...pinnedColumnsResult.scrollable.columns.map((c, i) => getColumnId(c, i)),
        ...pinnedColumnsResult.pinnedRight.columns.map((c, i) => getColumnId(c, i)),
      ];
    }, [pinnedColumnsResult, columnsWithSelection]);

    // Clear range selection when visual column order changes (e.g. pin/unpin).
    // Stored {startCol, endCol} indices are visual positions; after reorder they would
    // point to different columns than the user originally selected.
    // Clear — a full fix requires multi-range selection.
    const columnOrderKey = unifiedNavColumnIds.join('\0');
    const columnOrderKeyRef = useRef<string | null>(null);
    useEffect(() => {
      if (columnOrderKeyRef.current === null) {
        columnOrderKeyRef.current = columnOrderKey;
        return;
      }
      if (columnOrderKeyRef.current !== columnOrderKey) {
        columnOrderKeyRef.current = columnOrderKey;
        engineCommands.clearSelection();
      }
    }, [columnOrderKey, engineCommands]);

    const {
      getCanEditCell,
      commitEditingCellFromInteraction,
      handleValueChange,
      handleLiveValidateValue,
      handleSetEditValue,
      isCellEditableForColumns,
      evaluateCellAtRaw,
      evaluateCellForDisplay,
      handleCopy,
      handleCopyFromContextMenu,
      handleCut,
      handlePaste,
      handleCommitAndNavigate,
    } = useEditCallbacks({
      numericCells,
      rows,
      getCellValue,
      onCellChange,
      config,
      isCellEditableProp,
      columnsWithSelection,
      resolvedColumns,
      rowCount,
      unifiedNavColumnIds,
      engineState,
      engineCommands,
      cancelEdit,
      commitEdit,
      addChangedCell,
      updateEditValue,
      getEditValue,
      getEditInitialBuffer,
      getEditFromClear,
      getEditFromTyping,
      navigateByEnter,
      navigateByTab,
      clipboardManager,
      clipboardPasteCut,
      formulasEnabled,
      evaluateFormula: gridModule?.evaluateFormula,
      rangeSelection,
      // RAW key set + the RAW → DISPLAY getter. `useEditCallbacks` runs before
      // `useGridTable`, so it cannot read the `selectedDisplayRows` memo below;
      // it projects at gesture entry instead.
      selectedRowKeys,
      getRawToDisplay: getRawToDisplayMap,
      getFocusedCell,
      editingCell,
      lastCommitFailedRef,
      afterCommitEffectRef,
      containerRef,
      focusCellDom,
      announce,
      mutationDispatcher: engine.mutationDispatcher,
      isCellChanged,
      // Thread the canonical DISPLAY → RAW
      // translation helper (function-entry pattern). `useEditCallbacks`
      // runs BEFORE `useGridTable` in this file's render order — the
      // translation helper reads through `displayToRawRef` (populated below
      // after `useGridTable` runs) at gesture time, so the maps are always
      // current by the time a user gesture fires. Same lifecycle for the
      // `getDisplayRowCount` getter (paste-loop termination bound).
      displayRowIndexToRaw,
      getDisplayRowCount,
    });

    const {
      handleStartEdit,
      handleCellMouseDown,
      handleFocusCellAfterBodyClick,
      handleClearSelectionBeforeEdit,
      handleCellClick,
      handleCellFocus,
      handlePointerPressCapture,
    } = useGridEventHandlers({
      engineState,
      engineCommands,
      // Function-entry translation: the
      // cellInteractions engine calls `ctx.getCellValue(rowIndex, …)` and
      // `ctx.getRowRef(rowIndex)` with DISPLAY `rowIndex` (engine canonical).
      // Wrap once at this boundary so the unwrapped consumer
      // callbacks receive RAW indices and `rows[rowIndex]` resolves to the
      // correct record. Per-access translation here (a single read); a function-entry pattern would require touching
      // engine-internal sites in `cellInteractions.ts`.
      getCellValue: getCellValueByDisplayIdx,
      getRowRef: getRowRefByDisplayIdx,
      commitEditingCellFromInteraction,
      getCanEditCell,
      focusCellDom,
      focusCell,
      containerRef,
      lastMouseDownCellRef,
      cellRangePointer,
      editActivationSourceRef,
      editOpenedByInteractionIdRef,
      lastClickForSyntheticDblclickRef,
      rightClickInProgressRef,
      effectiveSelectionConfig,
      getFocusedCell,
      setFocusVersion,
      config,
      editingCell,
      afterStartEdit: scrollCellIntoViewIfHidden,
      scrollCellIntoViewIfHidden,
      programmaticFocusActiveRef,
      applyFocusClass,
    });

    const effectiveVirtualizationConfig = useMemo(
      () => engineView.virtualizationConfig,
      [engineView.virtualizationConfig]
    );
    const editStartMode = config?.editing?.editStartMode ?? 'select-all';

    // Visual column index map: column ID → position in visual order (left-pinned → center → right-pinned).
    // Used for range selection so pinned-column reordering is reflected correctly.
    // Built before useGridColumns so it can be passed in as getVisualColIdx.
    const globalColumnIndexById = useMemo(() => {
      const map = new Map<string, number>();
      unifiedNavColumnIds.forEach((id, idx) => map.set(id, idx));
      return map;
    }, [unifiedNavColumnIds]);

    // Scrollable columns in VISUAL order (post-reorder, pinned panes excluded). The
    // pipeline's `cvScrollableColumns` is the same set in NATURAL order; anything that
    // indexes into painted geometry has to agree with what is on screen, so both the
    // index map below and `cvCumulativeColumnLefts` are derived from this. `engineView`
    // partitions the already-reordered `columnsWithSelection`, so each partition is
    // itself in visual order.
    const cvVisualColumns = pinnedColumnsResult.hasPinnedColumns
      ? pinnedColumnsResult.scrollable.columns
      : columnsWithSelection;

    // Imperative writer for the focus-NEIGHBOUR marks. The active cell's
    // top/left boundary lines belong to the cell above / left of it (single-owner
    // gridlines), which the render layer marks `gf-cell-above-focused` /
    // `gf-cell-left-of-focused`. Those marks are React-rendered in `useGridColumns`,
    // but the row renderers are memo'd against pure focus changes (the same reason
    // `gf-cell-focused` has imperative writers — see the pooled renderer's `applyFocus`), so a focus
    // move would strand the old neighbours' marks until some unrelated commit. This
    // effect re-derives both marks on every `focusVersion` bump, across all panes and
    // paths (wrappers carry `[data-row-index][data-column-id]` everywhere). React
    // commits recompute identical classes (the imperative-vs-React
    // synchronization rule).
    useEffect(() => {
      const root = containerRef.current;
      if (!root) return;
      root
        .querySelectorAll('.gf-cell-above-focused, .gf-cell-left-of-focused')
        .forEach((el) =>
          el.classList.remove('gf-cell-above-focused', 'gf-cell-left-of-focused')
        );
      root.removeAttribute('data-gf-focus-above');
      root.removeAttribute('data-gf-focus-left-of');
      // No neighbour lines while editing: the editor draws its own ring.
      if (effectiveSelectionConfig.cell === 'none' || editingCell) return;
      const focused = getFocusedCell();
      if (!focused) return;
      const mark = (rowIndex: number, columnId: string | null, cls: string) => {
        if (rowIndex < 0 || columnId == null) return;
        // The targets the pools re-check on every advance
        // (`syncNeighbourMarks`), since a recycled cell keeps an added class.
        root.setAttribute(
          cls === 'gf-cell-above-focused' ? 'data-gf-focus-above' : 'data-gf-focus-left-of',
          `${rowIndex}:${columnId}`
        );
        const host = root.querySelector(
          `[data-row-index="${rowIndex}"][data-column-id="${CSS.escape(columnId)}"]`
        );
        host?.querySelector('.gf-cell')?.classList.add(cls);
      };
      mark(focused.rowIndex - 1, focused.columnId, 'gf-cell-above-focused');
      const focusedIdx = globalColumnIndexById.get(focused.columnId) ?? -1;
      mark(
        focused.rowIndex,
        focusedIdx > 0 ? unifiedNavColumnIds[focusedIdx - 1] : null,
        'gf-cell-left-of-focused'
      );
    }, [
      focusVersion,
      effectiveSelectionConfig.cell,
      editingCell,
      getFocusedCell,
      globalColumnIndexById,
      unifiedNavColumnIds,
    ]);

    // Right-click trigger. Excel rule: a right-click that lands inside an existing
    // rectangular range preserves the range (and the anchor focus) so the context
    // menu's Copy/Paste operate on the range. Anything else — single focused cell,
    // outside the range, or with row checkboxes active — mirrors left-click: clear
    // the range, focus the right-clicked cell. Row-checkbox membership is NOT a
    // factor: the context menu always acts on the right-clicked cell unless the
    // click lands inside a range. (Keyboard Ctrl+C/V keep their existing precedence
    // `selectedRows > rangeSelection > focusedCell` — that path is wired through
    // useKeyboardContext, not this trigger.)
    const handleContextMenuTrigger = useCallback(
      (rowIndex: number, columnId: string, suppressed?: boolean) => {
        // Disarm the right-click focus-suppression ref. The interim browser focus event
        // (if any) has already been suppressed by handleCellFocus by the time contextmenu
        // fires, so the ref's job is done; from here on, normal focus updates must run.
        rightClickInProgressRef.current = false;

        if (suppressed) {
          // Menu won't open (no module provides it, i.e. no Pro package; or the consumer disabled
          // it; or its items are empty/separator-only). The
          // right-clicked cell received native DOM focus from the browser; restore DOM focus
          // to the engine-focused anchor so `:focus-within` chrome doesn't show on the
          // right-clicked cell alongside the engine-focused cell. Engine state is preserved.
          const anchor = getFocusedCell();
          if (anchor && (anchor.rowIndex !== rowIndex || anchor.columnId !== columnId)) {
            focusCellDom(anchor.rowIndex, anchor.columnId);
          }
          return;
        }

        const colIdx = globalColumnIndexById.get(columnId) ?? 0;
        const insideRange =
          rangeSelection != null &&
          rowIndex >= Math.min(rangeSelection.startRow, rangeSelection.endRow) &&
          rowIndex <= Math.max(rangeSelection.startRow, rangeSelection.endRow) &&
          colIdx >= Math.min(rangeSelection.startCol, rangeSelection.endCol) &&
          colIdx <= Math.max(rangeSelection.startCol, rangeSelection.endCol);
        if (insideRange) {
          // The browser DOM-focused the right-clicked cell as part of the right-click
          // sequence. Without intervention, the cell now matches `:focus-within` and
          // renders focus chrome on top of the range. The engine focus is still on the
          // range anchor — restore DOM focus there so `:focus-within` only matches
          // the anchor and the right-clicked cell shows only its in-range chrome.
          const anchor = getFocusedCell();
          if (
            anchor &&
            (anchor.rowIndex !== rowIndex || anchor.columnId !== columnId)
          ) {
            focusCellDom(anchor.rowIndex, anchor.columnId);
          }
          return;
        }

        // A prior shift-click range leaves the range gestures' guards set, which would gate
        // cellClickBehavior into an early-return and skip clearSelection. Right-click is a
        // fresh deliberate gesture, not a shift-range extension — reset them before focusing.
        cellRangePointer.resetShiftGesture();
        // `true`: a right-click is a pointer press even where `contextmenu` fires after mouseup (Windows, Linux).
        handleCellFocus(rowIndex, columnId, colIdx, undefined, true);
        // handleCellFocus updates the engine's focused-cell ref via cellClickBehavior,
        // but does not bump focus-chrome state. When there is no range to clear (single
        // focused cell case), clearSelection does not change the range state and
        // no re-render fires, so the previously-focused cell visually stays "selected".
        // Mirror what handleCellMouseDown does: bump the focus version and imperatively
        // apply the focus class to the new cell.
        setFocusVersion((v) => v + 1);
        applyFocusClass(rowIndex, columnId);
      },
      [
        globalColumnIndexById,
        rangeSelection,
        handleCellFocus,
        cellRangePointer,
        rightClickInProgressRef,
        setFocusVersion,
        applyFocusClass,
        getFocusedCell,
        focusCellDom,
      ]
    );

    // A built-in cell's `contextmenu`. The module's `onCellContextMenu` (mirrored
    // below, after `useGridInteractions`) owns it when present; read at event time. Without one,
    // no menu opens: the suppressed trigger restores DOM focus and the browser's menu opens.
    const cellContextMenuRef = useRef<GridInteractionResult['onCellContextMenu']>(undefined);
    const handleCellContextMenu = useCallback(
      (e: React.MouseEvent, rowIndex: number, columnId: string) => {
        const h = cellContextMenuRef.current;
        if (h) h(e, rowIndex, columnId);
        else handleContextMenuTrigger(rowIndex, columnId, true);
      },
      [handleContextMenuTrigger]
    );

    // The drag extend over data and row-checkbox cells, read at event time.
    const handleCellDragEnter = useCallback(
      (rowIndex: number, colIdx: number, e: React.MouseEvent) => {
        cellRangeInteractionsRef.current.onCellDragEnter?.(rowIndex, colIdx, e);
      },
      []
    );

    const { columns: enhancedColumns } = useGridColumns({
      columns: columnsWithSelection,
      numericCells,
      config,
      renderCell,
      renderEditCell,
      renderHeader,
      defaultEditableCell: EditableCell,
      defaultReadOnlyCell: ReadOnlyCell,
      isCellEditable: isCellEditableForColumns,
      // The cell renderers emit DISPLAY `rowIndex`, but `addChangedCell` /
      // dirty-marker writes use RAW (see the write-path alignment above). Wrap
      // at this boundary so the renderer's `isCellChanged(rowIndex, …)`
      // query is DISPLAY-in / RAW-resolved against the canonical store.
      isCellChanged: isCellChangedByDisplayIdx,
      editingCell,
      validationError,
      showValidationTooltips: config?.validation?.showTooltips ?? true,
      getFocusedCell,
      rangeSelection,
      isCellInRange,
      onStartEdit: handleStartEdit,
      onValueChange: handleValueChange,
      onLiveValidateValue: handleLiveValidateValue,
      onCellClick: handleCellClick,
      onCellFocus: handleCellFocus,
      onCellDragEnter: handleCellDragEnter,
      onCommitAndNavigate: handleCommitAndNavigate,
      onCellContextMenu: handleCellContextMenu,
      editValue: getEditValue,
      setEditValue: handleSetEditValue,
      syncEditValueRef,
      editFromClear: getEditFromClear,
      editFromTyping: getEditFromTyping,
      styles: config?.styles,
      defaultLocale: config?.formatting?.defaultLocale,
      getDisplayValue: evaluateCellForDisplay,
      editActivationSource: editActivationSourceRef.current,
      // The opening key belongs to one edit session: the same cell, opened by keyboard or typing.
      // Commit-navigate clears it before opening the next cell; a pointer or API start,
      // or an edit on another cell, gets no key.
      editStartKey:
        editActivationSourceRef.current !== 'pointer' &&
        editingCell &&
        editStartKeyRef.current?.rowIndex === editingCell.rowIndex &&
        editStartKeyRef.current?.columnId === editingCell.columnId
          ? editStartKeyRef.current.key
          : null,
      editSessionId: editSessionIdRef.current,
      editingRowInVirtualItems: editingVisibilityRef.current.rowInVirtualItems,
      editingCellVisibleInViewport: editingVisibilityRef.current.isVisibleInViewport,
      suppressInlineEditor: false,
      editOpenedByInteractionIdRef,
      interactionIdRef,
      editStartMode,
      getVisualColIdx: (id: string) => globalColumnIndexById.get(id) ?? 0,
      // useGridColumns' cell function reads the table model's `row.index`
      // (RAW); thread the canonical RAW → DISPLAY map so its engine-canonical
      // sites (isFocused / isInRange / onCellFocus / onStartEdit / onValueChange)
      // see DISPLAY values. The hook keeps RAW only for the consumer-facing
      // `FormatContext.rowIndex`. Getter-form because useGridColumns runs
      // BEFORE useGridTable materializes the map; the cell function reads
      // through the ref at paint time.
      getRawToDisplay: getRawToDisplayMap,
    });

    // Three-Pane Architecture — pane DOM refs.
    const leftPaneRef    = useRef<HTMLDivElement | null>(null);
    const centerPaneRef  = useRef<HTMLDivElement | null>(null);
    const rightPaneRef   = useRef<HTMLDivElement | null>(null);
    const leftHeaderRef  = useRef<HTMLDivElement | null>(null);
    const centerHeaderRef = useRef<HTMLDivElement | null>(null);
    const rightHeaderRef = useRef<HTMLDivElement | null>(null);
    const leftPaneBodyRef = useRef<HTMLDivElement | null>(null);
    const rightPaneBodyRef = useRef<HTMLDivElement | null>(null);

    // Memoized ref callbacks for the three-pane center pane and the
    // unified-scroll path. Wrapped in `useCallback` so React does not detach
    // and re-attach the underlying DOM ref on every render — without this,
    // each render would fire `setCvScrollEl(null)` then `setCvScrollEl(el)`,
    // adding a redundant render-scheduling source to the fill-handle
    // position-derivation loop. Both refs
    // and the state setter are stable, so the dep array is empty.
    const centerPaneRefCallback = useCallback((el: HTMLDivElement | null) => {
      centerPaneRef.current = el;
      (scrollableRef as React.MutableRefObject<HTMLElement | null>).current = el;
      setCvScrollEl(el);
    }, []);
    const unifiedScrollableRefCallback = useCallback((el: HTMLElement | null) => {
      (scrollableRef as React.MutableRefObject<HTMLElement | null>).current = el;
      setCvScrollEl(el);
    }, []);

    // ─── Quick filter (single global search) state + predicate ────────────────
    // `Grid` owns the single quick-filter `quickFilterText` slot; the ref API
    // (`setQuickFilterText` / `getQuickFilterText`) and the `<QuickFilter />`
    // reference component are two writers into this one slot. Basic — UNGATED:
    // no license check, no violation key, no watermark.
    const quickFilterEnabled = (config as any)?.quickFilter?.enabled === true;
    const [quickFilterText, setQuickFilterTextState] = useState<string>('');
    // Effective query that participates in the pipeline: forced empty when the
    // primitive is disabled, so `enabled: false` makes the predicate
    // pass-through regardless of any prior text.
    const effectiveQuickFilterText = quickFilterEnabled ? quickFilterText : '';
    // Live quick-filter predicate, rebuilt on query / columns / locale change.
    // Stored in a ref so the `useGridTable` `globalFilterFn` closure stays
    // stable while reading the latest predicate per call (mirrors the
    // `columnContextRef` ref-stability pattern). When the effective query is
    // empty the predicate is `null` (NOT a pass-through `() => true`), so the
    // `globalFilterFn` skips the per-row predicate call entirely — zero overhead
    // on the no-quick-filter path (the existing column-filter perf path).
    const quickFilterPredicate = useMemo(
      () =>
        effectiveQuickFilterText.trim().length === 0
          ? null
          : createQuickFilterPredicate(
              effectiveQuickFilterText,
              enhancedColumns,
              config?.formatting?.defaultLocale,
            ),
      [effectiveQuickFilterText, enhancedColumns, config?.formatting?.defaultLocale],
    );
    const quickFilterPredicateRef = useRef(quickFilterPredicate);
    quickFilterPredicateRef.current = quickFilterPredicate;

    // Quick-filter imperative stable refs. Mirror the
    // filter-model ref pattern so the `setQuickFilterText` / `getQuickFilterText`
    // closures stay stable while reading the latest state + master switch at
    // call time. The reference `<QuickFilter />` component drives these same ref
    // methods through its `gridRef` prop (no React context).
    const setQuickFilterTextStateRef = useRef(setQuickFilterTextState);
    setQuickFilterTextStateRef.current = setQuickFilterTextState;
    const quickFilterTextStateRef = useRef<string>(quickFilterText);
    quickFilterTextStateRef.current = quickFilterText;
    const quickFilterEnabledRef = useRef<boolean>(quickFilterEnabled);
    quickFilterEnabledRef.current = quickFilterEnabled;
    // Integrated filter bar. The grid renders the built-in bar when the quick filter is
    // enabled AND `config.quickFilter.bar` is not explicitly `false`. The bar is
    // just another writer into the single `quickFilterText` state (no `gridRef`
    // — it lives inside the grid), debounced identically to `<QuickFilter />`.
    const quickFilterBarVisible =
      quickFilterEnabled && (config as any)?.quickFilter?.bar !== false;

    const {
      table,
      displayRowCount,
      sorting,
      setSorting,
      displayToRaw,
      rawToDisplay,
    } = useGridTable({
      rowCount,
      rows,
      pendingGridChangesRef,
      filterModel,
      setFilterModel,
      getCellValue,
      enhancedColumns,
      columnOrder,
      setColumnOrder,
      // Thread the grid-level default locale into the per-column
      // filter context so date-axis operators can resolve each column's
      // display format on the fly.
      formattingDefaultLocale: config?.formatting?.defaultLocale,
      // Quick filter: the live predicate (via ref) is
      // AND-composed with the column-filter tree inside `globalFilterFn`; the
      // effective query value forces a fresh `globalFilter` reference so the
      // narrowed row model recomputes on change.
      quickFilterPredicateRef,
      quickFilterText: effectiveQuickFilterText,
      // With formulas on, sort comparators compare a formula cell's result.
      getSortValue: formulasEnabled ? evaluateCellAtRaw : undefined,
    });

    // Mirror DISPLAY row count + canonical translation maps into the refs
    // declared at the TOP of this render function (used by `useGridPremiumEngine`,
    // `useEditCallbacks`, `useGridEventHandlers`, `useKeyboardContext`,
    // the module's interaction hook — all constructed BEFORE `useGridTable`).
    // Assignment runs synchronously each render so the refs are current by
    // the time any user gesture fires.
    displayRowCountRef.current = displayRowCount;
    displayToRawRef.current = displayToRaw;
    rawToDisplayRef.current = rawToDisplay;

    /**
     * DISPLAY projection of the RAW-keyed row selection — the visible-selected
     * rows, in DISPLAY space. Keys with
     * no position in the current row model (records filtered out) drop out here,
     * which is what makes an out-of-domain selection entry structurally unable
     * to paint, be counted, be copied or be cut.
     *
     * Recomputed only when the selection or the row model changes — O(|selected|),
     * not per render. Its `.size` is the single visible-selected count consumed
     * by the header checkboxes, the status bar and the SR announcement.
     */
    const selectedDisplayRows = useMemo<ReadonlySet<number>>(() => {
      const out = new Set<number>();
      selectedRowKeys.forEach((rawIdx) => {
        const displayIdx = rawToDisplay.get(rawIdx);
        if (displayIdx !== undefined) out.add(displayIdx);
      });
      return out;
    }, [selectedRowKeys, rawToDisplay]);

    // Screen-reader announcements for sort, filter, row selection, and cell range.
    // Each emit observes its own
    // state; sort/row-selection always announce; filter/range-extend debounce per key
    // so character-by-character typing or arrow-key gestures coalesce.
    const announceColumnDisplayName = useCallback(
      (columnId: string): string => {
        const col = enhancedColumns.find((c, idx) => getColumnId(c, idx) === columnId);
        if (!col) return columnId;
        const header = (col as { header?: unknown }).header;
        return typeof header === 'string' ? header : columnId;
      },
      [enhancedColumns]
    );
    const prevSortingRef = useRef(sorting);
    useEffect(() => {
      const prev = prevSortingRef.current;
      prevSortingRef.current = sorting;
      if (sorting === prev) return;
      if (sorting.length === 0 && prev.length > 0) {
        announce(gridMessages.sortCleared());
        return;
      }
      if (sorting.length > 0) {
        const latest = sorting[sorting.length - 1];
        announce(
          gridMessages.sortApplied(
            announceColumnDisplayName(latest.id),
            latest.desc ? 'descending' : 'ascending'
          )
        );
      }
    }, [sorting, announce, announceColumnDisplayName]);

    // Public `onSortChanged(newModel, prevModel)` callback. Fires for both user
    // gestures and programmatic writes; suppresses initial mount and structural
    // no-op transitions (same-shape models). Independent of the SR announcement
    // effect above (which keeps its existing "last entry" behavior).
    const prevSortingModelRef = useRef<SortModelEntry[]>(
      sortingStateToModel(sorting)
    );
    const onSortChangedMountedRef = useRef(false);
    useEffect(() => {
      const newModel = sortingStateToModel(sorting);
      const prevModel = prevSortingModelRef.current;
      if (!onSortChangedMountedRef.current) {
        onSortChangedMountedRef.current = true;
        prevSortingModelRef.current = newModel;
        return;
      }
      if (sortModelsEqual(newModel, prevModel)) return;
      prevSortingModelRef.current = newModel;
      onSortChanged?.(newModel, prevModel);
    }, [sorting, onSortChanged]);

    // Public `onColumnOrderChanged(newOrder, prevOrder)` callback. Fires for
    // both user gestures (drag drop, keyboard binding) and programmatic writes
    // (`setColumnOrder`). Suppresses initial mount and structural no-op
    // transitions. Tracks `unifiedNavColumnIds` (the visual order including
    // pinned partitioning) which is the canonical "column order" reported to
    // consumers.
    const prevColumnOrderRef = useRef<string[]>(unifiedNavColumnIds);
    const onColumnOrderChangedMountedRef = useRef(false);
    useEffect(() => {
      const newOrder = unifiedNavColumnIds;
      const prevOrder = prevColumnOrderRef.current;
      if (!onColumnOrderChangedMountedRef.current) {
        onColumnOrderChangedMountedRef.current = true;
        prevColumnOrderRef.current = newOrder;
        return;
      }
      // Structural-equality short-circuit.
      const same =
        newOrder.length === prevOrder.length &&
        newOrder.every((id, idx) => id === prevOrder[idx]);
      if (same) return;
      prevColumnOrderRef.current = newOrder;
      onColumnOrderChanged?.(newOrder.slice(), prevOrder.slice());
    }, [unifiedNavColumnIds, onColumnOrderChanged]);

    // Derive per-column SR announcements from the
    // `FilterExpression` tree rather than the table model's `columnFilters` array
    // (which is now always empty — the tree drives `globalFilter`). The
    // effect walks the tree, builds a map of `columnId → first leaf`, and
    // diffs against the previous map. Multi-leaf-per-column trees announce
    // using the first leaf (verbose disclosure is the
    // popover's job, not the SR channel).
    const prevFilterModelRef = useRef<FilterExpression>(filterModel);
    const onFilterChangedMountedRef = useRef(false);
    useEffect(() => {
      const prev = prevFilterModelRef.current;
      prevFilterModelRef.current = filterModel;
      if (filterModel === prev) return;
      // SR diff over per-column leaves derived from the tree.
      const collect = (
        tree: FilterExpression
      ): Map<string, { operator: string; value: unknown }> => {
        const out = new Map<string, { operator: string; value: unknown }>();
        const walk = (node: FilterExpression): void => {
          if (node.type === 'and' || node.type === 'or') {
            for (const child of node.children) walk(child);
            return;
          }
          if (node.type === 'filter' && !out.has(node.columnId)) {
            out.set(node.columnId, { operator: node.operator as string, value: node.value });
          }
        };
        walk(tree);
        return out;
      };
      const prevMap = collect(prev);
      const nextMap = collect(filterModel);
      // Added or changed leaves → filterApplied.
      for (const [colId, next] of nextMap.entries()) {
        const prevEntry = prevMap.get(colId);
        if (
          prevEntry &&
          prevEntry.operator === next.operator &&
          prevEntry.value === next.value
        ) {
          continue;
        }
        const colName = announceColumnDisplayName(colId);
        announce(
          gridMessages.filterApplied(
            colName,
            next.operator as any,
            next.value as any,
            displayRowCount
          ),
          { key: `filter:${colId}` }
        );
      }
      // Removed leaves → filterCleared.
      for (const colId of prevMap.keys()) {
        if (nextMap.has(colId)) continue;
        const colName = announceColumnDisplayName(colId);
        announce(gridMessages.filterCleared(colName, displayRowCount), {
          key: `filter:${colId}`,
        });
      }
    }, [filterModel, displayRowCount, announce, announceColumnDisplayName]);

    // Public `onFilterChanged(newModel, prevModel)` callback. Fires for both
    // user gestures and programmatic writes; suppresses initial mount and
    // structural no-op transitions. Mirrors `onSortChanged` precedent.
    const prevFilterModelForCallbackRef = useRef<FilterExpression>(filterModel);
    useEffect(() => {
      const prevModel = prevFilterModelForCallbackRef.current;
      if (!onFilterChangedMountedRef.current) {
        onFilterChangedMountedRef.current = true;
        prevFilterModelForCallbackRef.current = filterModel;
        return;
      }
      if (isFilterExpressionEqual(filterModel, prevModel)) return;
      prevFilterModelForCallbackRef.current = filterModel;
      onFilterChanged?.(filterModel, prevModel);
    }, [filterModel, onFilterChanged]);

    // Public `onQuickFilterChanged(text, prevText)` callback.
    // Fires for user typing via `<QuickFilter />` (post-debounce) AND
    // programmatic `setQuickFilterText`. Suppresses initial mount and no-op
    // (strict-equal) transitions — structurally identical to the
    // `onFilterChanged` effect above, with plain string equality replacing
    // `isFilterExpressionEqual`. SEPARATE from `onFilterChanged`; never aliases.
    // Never fires when `config.quickFilter.enabled === false`.
    const prevQuickFilterTextForCallbackRef = useRef<string>(quickFilterText);
    const onQuickFilterChangedMountedRef = useRef(false);
    useEffect(() => {
      const prevText = prevQuickFilterTextForCallbackRef.current;
      if (!onQuickFilterChangedMountedRef.current) {
        onQuickFilterChangedMountedRef.current = true;
        prevQuickFilterTextForCallbackRef.current = quickFilterText;
        return;
      }
      if (quickFilterText === prevText) return;
      prevQuickFilterTextForCallbackRef.current = quickFilterText;
      if (!quickFilterEnabled) return;
      onQuickFilterChanged?.(quickFilterText, prevText);
    }, [quickFilterText, quickFilterEnabled, onQuickFilterChanged]);

    // Clear the range selection and any active edit whenever sort or filter
    // changes the visible row sequence.
    // Without this, selection state remains anchored against the pre-sort /
    // pre-filter row-index space and anything positioned from it paints at
    // stale pixel positions.
    //
    // Mirrors the `columnOrderKey` clear above (around line 950) — same pattern,
    // different trigger. Uses reference equality on `sorting` (the table model's
    // controlled-state array is stable when content is unchanged) and
    // `isFilterExpressionEqual` for the filter tree (mirrors the
    // `onFilterChanged` callback pattern just above). Primes `null` refs on
    // first run to suppress the initial mount.
    //
    // Single-focused-cell coverage:
    // `engineCommands.clearSelection` does NOT touch the focused-cell
    // ref — `engineCommands.clearFocusedCell()` does. Without it, a focused
    // cell (user clicks one cell, no drag) leaves `focusedCellRef` pointing
    // at the pre-filter / pre-sort row index, and anything that resolves the
    // focused cell through `getFocusedCell()` lands on that stale row. After
    // clearing the ref we bump `focusVersion` so those readers re-run.
    const prevSortingForSelectionResetRef = useRef<typeof sorting | null>(null);
    const prevFilterModelForSelectionResetRef = useRef<FilterExpression | null>(null);
    // Quick filter narrows the visible row sequence the same
    // way a column filter does, but rides a ref (not `filterModel`), so the
    // existing cleanup trigger is broadened to include the effective quick-
    // filter query — otherwise a quick-filter-driven narrowing would leave
    // stale range/focus anchored against the pre-filter display space.
    // `null` sentinel primes on first run (suppresses the initial mount).
    const prevQuickFilterTextForSelectionResetRef = useRef<string | null>(null);
    // Tracks the previous row model's `rows` array so the sort/filter effect
    // can resolve the engine.focused.rowIndex (OLD DISPLAY) to a row.id and
    // then look up the row's NEW DISPLAY position in the post-mutation model.
    // The focused cell is
    // preserved by row identity across sort/filter gestures (Excel-like).
    // Range selection still clears per the v1 conservative policy
    // (range identity is not preserved).
    const prevTableRowsForIdentityRef = useRef<
      ReturnType<typeof table.getRowModel>['rows'] | null
    >(null);
    useEffect(() => {
      const prevSorting = prevSortingForSelectionResetRef.current;
      const prevFilterModel = prevFilterModelForSelectionResetRef.current;
      const prevQuickFilterText = prevQuickFilterTextForSelectionResetRef.current;
      // First run: prime refs and bail out so we don't clear on initial mount.
      if (prevSorting === null || prevFilterModel === null || prevQuickFilterText === null) {
        prevSortingForSelectionResetRef.current = sorting;
        prevFilterModelForSelectionResetRef.current = filterModel;
        prevQuickFilterTextForSelectionResetRef.current = effectiveQuickFilterText;
        prevTableRowsForIdentityRef.current = table.getRowModel().rows;
        return;
      }
      const sortingChanged = prevSorting !== sorting;
      const filterChanged = !isFilterExpressionEqual(prevFilterModel, filterModel);
      const quickFilterChanged = prevQuickFilterText !== effectiveQuickFilterText;
      if (!sortingChanged && !filterChanged && !quickFilterChanged) {
        // Even if nothing changed, keep the row-identity snapshot fresh so the
        // next gesture has the correct baseline.
        prevQuickFilterTextForSelectionResetRef.current = effectiveQuickFilterText;
        prevTableRowsForIdentityRef.current = table.getRowModel().rows;
        return;
      }
      // Capture row identity of the focused cell BEFORE we mutate refs / state.
      const focusedBefore = engineState.getFocusedCell();
      const prevRows = prevTableRowsForIdentityRef.current;
      let focusedRowId: string | undefined;
      if (
        focusedBefore != null &&
        prevRows != null &&
        focusedBefore.rowIndex >= 0 &&
        focusedBefore.rowIndex < prevRows.length
      ) {
        focusedRowId = prevRows[focusedBefore.rowIndex]?.id;
      }
      prevSortingForSelectionResetRef.current = sorting;
      prevFilterModelForSelectionResetRef.current = filterModel;
      prevQuickFilterTextForSelectionResetRef.current = effectiveQuickFilterText;
      const newRows = table.getRowModel().rows;
      prevTableRowsForIdentityRef.current = newRows;
      // Order mirrors the columnOrderKey path (range first, then any active
      // edit, then the focused-cell ref last so any prior calls that read
      // focused-state still see the old value). Range / edit clear per the v1
      // conservative policy; focused cell is preserved by row identity
      // (Excel-like behavior). Bumping
      // `focusVersion` re-runs every reader of the focused cell.
      engineCommands.clearSelection();
      cancelEdit();
      // Row selection itself is PRESERVED by record identity across this
      // gesture — but
      // the renderer-scoped shift anchor is a DISPLAY index, so it would name a
      // different record after the row model moves. Drop it; the next
      // shift+click falls back to the engine anchor (RAW-stored) or the clicked
      // row. Note this reset lives HERE and not in the range clear
      // (`engineCommands.clearSelection`), which column reorder also calls.
      checkboxRowAnchorRef.current = null;
      if (focusedRowId != null) {
        const newDisplayIdx = newRows.findIndex((r) => r.id === focusedRowId);
        if (newDisplayIdx >= 0 && focusedBefore != null) {
          // Row identity survived the mutation — remap to its new DISPLAY
          // position. We must ALSO imperatively re-apply the focus class
          // because `NonVirtualRowRenderer` is memoized against engine state
          // fields (rangeSelection, editingCell, …) that may not have
          // changed in this gesture (e.g., when the click's range-selection
          // was deferred or the user disabled cell-range). Without the
          // memo invalidation, React does not re-render the row tree and
          // the focus class from the previous commit stays on the cell at
          // the OLD focused DISPLAY position (now a different row identity)
          // while React also adds it to the cell at the new DISPLAY
          // position — yielding two visually-focused cells. The imperative
          // `applyFocusClass` query is the single source of truth on the
          // non-virtual path (per `useCellFocusManager.ts:62-75` synchronization
          // rule) and removes the class from any stale `.gf-cell-focused`
          // node in the container.
          engineCommands.focusCell(
            newDisplayIdx,
            focusedBefore.columnId,
            focusedBefore.colIdx
          );
          applyFocusClass(newDisplayIdx, focusedBefore.columnId);
        } else {
          // Row was filtered out — clear focus and any residual imperative
          // class (the DOM node still has it but no longer corresponds to a
          // visible row, so applyFocusClass would not be triggered to clean
          // it up).
          engineCommands.clearFocusedCell();
          const root = containerRef.current;
          if (root) {
            const stale = root.querySelectorAll('.gf-cell.gf-cell-focused');
            for (let i = 0; i < stale.length; i++) {
              stale[i].classList.remove('gf-cell-focused');
            }
          }
        }
      } else {
        engineCommands.clearFocusedCell();
      }
      setFocusVersion((v) => v + 1);
    }, [
      sorting,
      filterModel,
      effectiveQuickFilterText,
      cancelEdit,
      engineCommands,
      engineState,
      setFocusVersion,
      containerRef,
      table,
      applyFocusClass,
      checkboxRowAnchorRef,
    ]);

    // Announces the VISIBLE-selected count:
    // the same number the status bar shows and the same number the
    // clipboard operates on.
    const prevRowSelectionSizeRef = useRef(selectedDisplayRows.size);
    useEffect(() => {
      const prev = prevRowSelectionSizeRef.current;
      prevRowSelectionSizeRef.current = selectedDisplayRows.size;
      if (selectedDisplayRows.size === prev) return;
      announce(gridMessages.rowSelectionChanged(selectedDisplayRows.size));
    }, [selectedDisplayRows, announce]);

    // A range the module's interaction hook is about to set programmatically
    // after announcing its own message (`skipNextRangeAnnouncement`). The effect below skips
    // that one range announcement so it does not replace the module's message. One-shot: read
    // and cleared on the next range change, matching or not.
    const skippedRangeAnnouncementRef = useRef<RangeSelection | null>(null);
    const skipNextRangeAnnouncement = useCallback((range: RangeSelection) => {
      skippedRangeAnnouncementRef.current = normalizeRange(range);
    }, []);

    useEffect(() => {
      const skipped = skippedRangeAnnouncementRef.current;
      skippedRangeAnnouncementRef.current = null;
      if (!rangeSelection) return;
      const rows = Math.abs(rangeSelection.endRow - rangeSelection.startRow) + 1;
      const cols = Math.abs(rangeSelection.endCol - rangeSelection.startCol) + 1;
      // Single-cell range is not interesting (focus moves are silent); skip the 1×1
      // case so cell focus changes don't announce. Ranges of any other size announce
      // with the per-key debounce so arrow-key extend collapses to one trailing edge.
      if (rows === 1 && cols === 1) return;
      if (skipped) {
        const r = normalizeRange(rangeSelection);
        if (
          r.startRow === skipped.startRow &&
          r.endRow === skipped.endRow &&
          r.startCol === skipped.startCol &&
          r.endCol === skipped.endCol
        ) {
          return;
        }
      }
      announce(gridMessages.cellRangeChanged(rows, cols), { key: 'range-extend' });
    }, [rangeSelection, announce]);

    const {
      pinnedGroupWidths,
      unifiedLayout,
      fitContentContainerStyle,
    } = useGridLayout(
      table,
      enhancedColumns,
      pinnedColumnsResult,
      scrollableSize.width,
      containerSize.width,
      config.layout,
      style?.width,
    );

    // Content-driven row auto-height for `textOverflow: 'wrap'`.
    //
    // Scope: the non-virtual paths only (3 and 4). The virtualized paths keep fixed-height
    // rows for now — their slot transforms are computed as `rowIndex * rowHeight`
    // (`PooledVirtualRowRenderer.tsx:442`), so a grown row would leave every row below it
    // mispositioned, and the pool recycles rows continuously, which makes measurement churn
    // a real risk. Wiring the virtualizer's prefix-sum offsets is not yet supported.
    // Gating here rather than there keeps Paths 1 and 2 byte-identical.
    const autoHeightActive = useMemo(
      () =>
        !effectiveVirtualizationConfig.enabled &&
        (config?.textOverflow?.cell === 'wrap' ||
          resolvedColumns.some((c) => c.meta?.textOverflow?.cell === 'wrap')),
      [effectiveVirtualizationConfig.enabled, config?.textOverflow?.cell, resolvedColumns]
    );

    // The header title row is a single fixed-height box shared by every column, so it grows
    // independently of the body and on every render path — a wrapped header clips the same
    // way whether or not rows are virtualized. This covers the header
    // as well as the row.
    //
    // An explicit `config.layout.headerHeight` wins over growth: the header is then
    // exactly that tall on every path and wrapped text beyond it is clipped. Without it the
    // header starts at the theme height and grows to its tallest wrapped label. "Explicit" is
    // the engine's rule (`resolveVirtualHeightPx`): a finite number; anything else falls back to
    // the theme, so `effectiveVirtualizationConfig.headerHeight` (always filled) cannot tell.
    const explicitHeaderHeight = config?.layout?.headerHeight;
    const hasExplicitHeaderHeight =
      typeof explicitHeaderHeight === 'number' && Number.isFinite(explicitHeaderHeight);
    const headerAutoHeightActive = useMemo(
      () =>
        !hasExplicitHeaderHeight &&
        (config?.textOverflow?.header === 'wrap' ||
          resolvedColumns.some((c) => c.meta?.textOverflow?.header === 'wrap')),
      [hasExplicitHeaderHeight, config?.textOverflow?.header, resolvedColumns]
    );

    // Column width is the other input to wrapping, and it changes without the container
    // resizing or the row data changing — a column resize or auto-size re-wraps every cell
    // while the `ResizeObserver` on the container stays silent. So the post-fill widths are
    // part of the measurement's revision key.
    const autoHeightRevision = useMemo(
      () =>
        autoHeightActive || headerAutoHeightActive
          ? `${rowCount}:${Object.values(unifiedLayout.widths).join(',')}`
          : '',
      [autoHeightActive, headerAutoHeightActive, rowCount, unifiedLayout.widths]
    );

    const configuredHeaderHeight =
      effectiveVirtualizationConfig.headerHeight ?? DEFAULT_HEADER_HEIGHT;
    const { getRowHeight: getWrappedRowHeight, headerHeight: wrappedHeaderHeight } =
      useWrappedRowHeights(
        containerRef,
        { cell: autoHeightActive, header: headerAutoHeightActive },
        effectiveVirtualizationConfig.rowHeight ?? 40,
        configuredHeaderHeight,
        autoHeightRevision
      );
    const effectiveTitleRowHeight = wrappedHeaderHeight ?? configuredHeaderHeight;

    // Fill-aware column geometry.
    //
    // The pipeline's `cumulativeColumnLefts` is built from pre-fill `column.size`, while
    // every body cell is sized from `unifiedLayout.widths` (post-fill). Under a fill
    // layout mode the slot wrappers, the row element's own width — which is what paints
    // the row divider — and every hit-test reading these offsets were therefore laid out
    // against stale geometry: the divider stopped at the pre-fill total,
    // and fill-all / fill-specific pushed cells out of their columns. Rebuilding from the same map the cells use keeps them in lockstep.
    //
    // `fit-content` leaves widths untouched, so these arrays equal the pipeline's; the
    // memos still run but produce identical numbers.
    // And VISUAL column order, which is the second half of the same bug.
    //
    // These offsets are pixel geometry, so they only mean anything in the order the
    // columns are actually painted. The pipeline builds its array over the NATURAL
    // column array, while every consumer indexes it with a VISUAL index:
    // `unifiedColumnIds` for the renderers' slot loops, `globalColumnIndexById` for the
    // fill handle, and `reorderColumnIdToIndexRef` (built over the REORDERED array) for
    // the drag-reorder hit-test. With no reorder applied the two orders coincide and
    // nothing shows; after a reorder each visual column was handed the width and offset
    // belonging to whichever column happened to sit at that natural index — measured when
    // dragging EMAIL after STATUS: `salary` got a 250px slot around a
    // 150px cell, `email` a 120px slot around a 250px cell. That is the reported gap
    // between column boundaries and the clipped, misaligned columns.
    //
    // `unifiedLayout.unifiedColumns` is the canonical visual order (left-pinned → center
    // → right-pinned), the same construction `unifiedNavColumnIds` uses.
    const cumulativeColumnLefts = useMemo(
      () => cumulativeLeftsFromWidths(unifiedLayout.unifiedColumns, unifiedLayout.widths),
      [unifiedLayout.unifiedColumns, unifiedLayout.widths]
    );
    // Center-pane-relative variant (Path 4), over the scrollable columns in visual order.
    // Reference-equal to the full-set array on Paths 2 + 3, where the scrollable subset is
    // the full set — the same contract the pipeline documents for its own pair, so
    // downstream memos do not churn.
    const cvCumulativeColumnLefts = useMemo(
      () =>
        pinnedColumnsResult.hasPinnedColumns
          ? cumulativeLeftsFromWidths(cvVisualColumns, unifiedLayout.widths)
          : cumulativeColumnLefts,
      [
        pinnedColumnsResult.hasPinnedColumns,
        cvVisualColumns,
        cumulativeColumnLefts,
        unifiedLayout.widths,
      ]
    );
    // `useColumnWindow` operates on the scrollable subset, so publish that variant.
    // Assigned during render (not in an effect) so the writers see it on the very
    // first commit — `registerRowElement` applies transforms before any effect runs.
    fillAwareCumulativeLeftsRef.current = cvCumulativeColumnLefts;

    // Keep pinnedLayoutRef in sync so revealCellHorizontallyInScrollViewport always reads current
    // values. Assigned directly (not via useEffect) so it is updated before any callback that
    // runs synchronously later in the same render.
    // In the three-pane path the center pane is its own scroll container with no sticky band
    // overlays — the pinned panes are separate flex siblings, not overlaying the center viewport.
    // Use 0 so revealCellHorizontallyInScrollViewport computes the full clientWidth as visible.
    const isThreePaneActive = THREE_PANE_ENABLED && pinnedColumnsResult.hasPinnedColumns;
    pinnedLayoutRef.current = {
      leftPinnedIds:  unifiedLayout.leftPinnedIds,
      rightPinnedIds: unifiedLayout.rightPinnedIds,
      leftPaneWidth:  isThreePaneActive ? 0 : (pinnedGroupWidths?.left.totalWidth  ?? 0),
      rightPaneWidth: isThreePaneActive ? 0 : (pinnedGroupWidths?.right.totalWidth ?? 0),
    };
    // Mirror rightPinnedIds into the resize-side ref so useColumnResize's getIsRightPinned
    // sees the latest pin set when a click on the resize handle starts a drag.
    rightPinnedIdsRef.current = unifiedLayout.rightPinnedIds;

    // Autosize: resolve the owning pane DOM root for a columnId. Three-pane path uses
    // pinned-id sets to route to leftPaneRef / rightPaneRef / centerPaneRef; the
    // unified-scroll path measures everything against scrollableRef.
    const hasPinnedColumnsForAutosize = pinnedColumnsResult.hasPinnedColumns;
    const leftPinnedIdsForAutosize = unifiedLayout.leftPinnedIds;
    const rightPinnedIdsForAutosize = unifiedLayout.rightPinnedIds;
    getPaneRootForColumnRef.current = (columnId: string) => {
      if (!hasPinnedColumnsForAutosize) {
        return scrollableRef.current;
      }
      if (leftPinnedIdsForAutosize.has(columnId)) {
        return leftPaneRef.current;
      }
      if (rightPinnedIdsForAutosize.has(columnId)) {
        return rightPaneRef.current;
      }
      return centerPaneRef.current;
    };
    getEditingCellRef.current = () => engineState.editingCell ?? null;

    // The pinned paths have no unified header to measure; there the title row's own height
    // stands in, so a wrapped (grown) header keeps hover and editor offsets right.
    const effectiveHeaderHeight =
      unifiedHeaderSize.height > 0 ? unifiedHeaderSize.height : effectiveTitleRowHeight;

    const virtualizationResult = useVirtualization({
      config: {
        ...effectiveVirtualizationConfig,
        // Engine rowCount is RAW; the virtualizer sizes in DISPLAY space.
        rowCount: config?.virtualization?.rowCount ?? displayRowCount,
        headerHeight: effectiveHeaderHeight,
      },
      containerRef: scrollableRef,
      rowCount: displayRowCount,
      estimateSize: effectiveVirtualizationConfig.estimateSize,
      pinnedRowIndex: engineState.editingCell?.rowIndex ?? null,
    });

    const { virtualRows, totalRowSize, scrollToRowIndex, measureRowElement, headerHeight: virtualHeaderHeight } =
      virtualizationResult;

    const {
      syntheticVScrollRef,
      syntheticHScrollRef,
      handleScrollToRow,
      handleScrollToColumn,
      handleScrollToCell,
    } = usePaneScrollSync({
      centerPaneRef,
      leftPaneRef,
      rightPaneRef,
      leftPaneBodyRef,
      rightPaneBodyRef,
      leftHeaderRef,
      centerHeaderRef,
      rightHeaderRef,
      scrollableRef,
      hasPinnedColumns: pinnedColumnsResult.hasPinnedColumns,
      virtualizationEnabled: effectiveVirtualizationConfig.enabled,
      totalRowSize,
      unifiedLayoutTotalWidth: unifiedLayout.totalWidth,
      containerWidth: containerSize.width,
      containerHeight: containerSize.height,
      scrollableWidth: scrollableSize.width,
      unifiedHeaderHeight: unifiedHeaderSize.height,
      unifiedHeaderWidth: unifiedHeaderSize.width,
      pinnedGroupWidths,
      virtualRows,
      virtualHeaderHeight,
      enhancedColumns,
      scrollToRowIndex,
      pinnedLayoutRef,
      revealCellHorizontallyInScrollViewport,
    });

    // Assign the handleScrollToCell implementation to the stable ref wrapper now that
    // it's in scope (used by useGridEventHandlers).
    handleScrollToCellRef.current = handleScrollToCell;
    // Assign the scrollCellIntoViewIfHidden implementation now that handleScrollToCell
    // is available. The stable useCallback wrapper (defined earlier) reads from this ref
    // so useGridEventHandlers and useKeyboardContext can receive a stable reference.
    scrollCellIntoViewIfHiddenRef.current = (
      rowIndex: number,
      columnId: string,
      opts?: { whole?: boolean }
    ) => {
      const scrollEl = scrollableRef.current;
      const cellEl = containerRef.current?.querySelector(
        `[data-row-index="${rowIndex}"][data-column-id="${columnId}"]`
      ) as HTMLElement | null;
      const { leftPaneWidth, rightPaneWidth, leftPinnedIds, rightPinnedIds } = pinnedLayoutRef.current;
      // If cell is at least partially visible, leave it in place. With `whole` (focus that did not
      // come from a pointer press) a centre cell cut off by a pinned column is revealed too. Only
      // when a pinned column exists: without one the behaviour is the one it always was.
      const wholeCell = opts?.whole && (leftPinnedIds.size > 0 || rightPinnedIds.size > 0);
      if (
        cellEl &&
        scrollEl &&
        isDataCellVisibleInScrollCenter(cellEl, scrollEl, leftPaneWidth, rightPaneWidth) &&
        !(
          wholeCell &&
          scrollEl.contains(cellEl) &&
          !isDataCellWhollyVisibleHorizontally(cellEl, scrollEl, leftPaneWidth, rightPaneWidth)
        )
      ) {
        return;
      }
      // Fully outside — reveal via rAF (fires before useEffect, so before the
      // handleScrollWhileDateLikeEditing listener is registered).
      if (typeof requestAnimationFrame !== 'undefined') {
        requestAnimationFrame(() => handleScrollToCell(rowIndex, columnId, { align: 'auto' }));
      } else {
        handleScrollToCell(rowIndex, columnId, { align: 'auto' });
      }
    };

    const editingVisibilityInfo = useMemo(() => {
      const editing = engineState.editingCell;
      if (!editing) {
        return { rowInVirtualItems: false, isVisibleInViewport: false };
      }
      const virtual = virtualRows.find((v) => v.index === editing.rowIndex);
      const rowInVirtualItems = !!virtual;
      if (!virtual) {
        return { rowInVirtualItems, isVisibleInViewport: false };
      }
      const scrollEl = scrollableRef.current;
      if (!scrollEl) {
        return { rowInVirtualItems, isVisibleInViewport: true };
      }
      const headerOffset = virtualHeaderHeight ?? 0;
      const rowTop = virtual.start - headerOffset;
      const rowBottom = rowTop + virtual.size;
      const viewportTop = scrollEl.scrollTop;
      const viewportBottom = viewportTop + scrollEl.clientHeight;
      const isVisibleInViewport = rowBottom > viewportTop && rowTop < viewportBottom;
      return { rowInVirtualItems, isVisibleInViewport };
    }, [engineState.editingCell, virtualRows, virtualHeaderHeight]);
    editingVisibilityRef.current = editingVisibilityInfo;

    const isVirtualized = effectiveVirtualizationConfig.enabled;
    const innerCommitNavigateEffect = createAfterCommitNavigateEffect(
      engineCommands,
      // `newRow` is DISPLAY; the consumer's getCellValue takes RAW.
      getCellValueByDisplayIdx,
      {
        scrollToCell: (rowIndex: number, colId: string, opts?: import('@gridforge/core').ScrollOptions) => {
          // Guard: mark this scroll as a commit-navigate scroll so handleScrollWhileDateLikeEditing
          // ignores it. The flag is held for a double-rAF to outlast the scroll event dispatch.
          isCommitNavigateScrollRef.current = true;
          handleScrollToCell(rowIndex, colId, opts);
          if (typeof requestAnimationFrame !== 'undefined') {
            requestAnimationFrame(() => {
              requestAnimationFrame(() => {
                isCommitNavigateScrollRef.current = false;
              });
            });
          } else {
            isCommitNavigateScrollRef.current = false;
          }
        },
        focusRenderedCell: focusCellDomAfterCommit,
      },
      isVirtualized,
      getCanEditCell
    );
    // Reset editActivationSourceRef before each commit-navigate so the destination cell
    // does not inherit the previous session's source (e.g. 'pointer' causing a date picker
    // to open automatically when Tab navigates from a pointer-activated cell).
    afterCommitEffectRef.current = (newRow, newColId, newColIdx) => {
      editActivationSourceRef.current = null;
      // Commit-navigate opens the next editor without writing the key, so clear it here;
      // otherwise Shift+Enter / Shift+Tab back into the typed cell would pass the old key again.
      editStartKeyRef.current = null;
      innerCommitNavigateEffect(newRow, newColId, newColIdx);
    };

    // Sortable column-id set used by `setSortModel` to silently filter unknown ids.
    // Tracks the current `enhancedColumns` (which already reflects the
    // `config.sorting.enabled` master switch via `enableSorting`).
    const sortableIdsRef = useRef<Set<string>>(new Set());
    sortableIdsRef.current = useMemo(() => {
      const ids = new Set<string>();
      for (let i = 0; i < enhancedColumns.length; i++) {
        const c = enhancedColumns[i] as any;
        if (c.enableSorting === true) {
          ids.add(c.id ?? getColumnId(c, i));
        }
      }
      return ids;
    }, [enhancedColumns]);

    // Stable refs so the imperative callbacks are referentially stable for the
    // useMemo dependency list — `setSorting` is stable from useState, and
    // `sorting` reads via getState() rather than capturing the closure value.
    const tableRef = useRef(table);
    tableRef.current = table;
    const setSortingRef = useRef(setSorting);
    setSortingRef.current = setSorting;
    const setColumnOrderRef = useRef(setColumnOrder);
    setColumnOrderRef.current = setColumnOrder;
    // The door for the API below and the header UI (`useGridTable`'s table-model
    // `onGlobalFilterChange` runs the same check, see the `filterModel` state comment).
    // Without a module that accepts it (`GridModule.acceptsOrAcrossColumns`, `@gridforge/react-pro`)
    // a model that combines different columns with OR is refused: no state write, so rows,
    // `getFilterModel`, `onFilterChanged`, the status bar and announcements stay as they were.
    const commitFilterTree = useCallback(
      (next: FilterExpression) => {
        if (gridModule?.acceptsOrAcrossColumns !== true && hasOrAcrossColumns(next)) {
          if (process.env.NODE_ENV !== 'production') {
            warnConfigOnce(
              "[GridForge] Filter model not applied: combining different columns with OR needs import '@gridforge/react-pro'. The previous filter is kept.",
              'headerFilter.orAcrossColumns'
            );
          }
          return;
        }
        setFilterModel(next);
      },
      [gridModule]
    );
    // Filter-model stable refs: mirror the sort/columnOrder ref pattern so the
    // imperative `setFilterModel` / `getFilterModel` closures stay stable while
    // still reading the latest state at call time. The setter mirror holds
    // `commitFilterTree`, stable for the grid's lifetime.
    const setFilterModelRef = useRef(commitFilterTree);
    setFilterModelRef.current = commitFilterTree;
    const filterModelStateRef = useRef<FilterExpression>(filterModel);
    filterModelStateRef.current = filterModel;
    // Column-id set used by `setFilterModel` to silently drop leaves whose
    // `columnId` is unknown (mirrors `sortableIdsRef` precedent).
    const filterableColumnIdsRef = useRef<Set<string>>(new Set());
    filterableColumnIdsRef.current = useMemo(() => {
      const ids = new Set<string>();
      for (let i = 0; i < enhancedColumns.length; i++) {
        ids.add(getColumnId(enhancedColumns[i], i));
      }
      return ids;
    }, [enhancedColumns]);
    // Column-id → column ref map. Used by `setFilterModel` to resolve each
    // leaf's column axis for operator-type-mismatch silent-drop (operators whose
    // `appliesToTypes` does not include the column's axis or `'universal'`
    // are dropped).
    const filterableColumnsByIdRef = useRef<Map<string, GridColumn<any>>>(new Map());
    filterableColumnsByIdRef.current = useMemo(() => {
      const map = new Map<string, GridColumn<any>>();
      for (let i = 0; i < enhancedColumns.length; i++) {
        const col = enhancedColumns[i];
        map.set(getColumnId(col, i), col);
      }
      return map;
    }, [enhancedColumns]);
    // Master-switch live read — `config.headerFilter.enabled === false` makes
    // both `setFilterModel` and `getFilterModel` no-ops.
    const headerFilterMasterEnabledRef = useRef<boolean>(
      (config as any)?.headerFilter?.enabled !== false
    );
    headerFilterMasterEnabledRef.current =
      (config as any)?.headerFilter?.enabled !== false;

    // Column reorder: stable references for read-side helpers.
    // `columnReorderEnabled` reads from config at call time (not closure-captured)
    // so toggling `config.columnReorder.enabled` at runtime takes effect.
    const columnReorderEnabledRef = useRef<boolean>(config?.columnReorder?.enabled === true);
    columnReorderEnabledRef.current = config?.columnReorder?.enabled === true;

    // Natural column-id sequence (including the system column at index 0 when
    // row selection is on). Used by `setColumnOrder` reconciliation and by
    // `getColumnOrder`'s "no user-mutated order yet" fallback. Reads from
    // `columnsWithSelectionNatural` (the pre-reorder pipeline output) so the
    // natural order is preserved across reorders — using `enhancedColumns`
    // here would derive "natural" from the post-reorder array and break
    // `setColumnOrder([])` reset semantics.
    const naturalColumnOrderRef = useRef<string[]>([]);
    naturalColumnOrderRef.current = useMemo(() => {
      const ids: string[] = [];
      for (let i = 0; i < columnsWithSelectionNatural.length; i++) {
        ids.push(getColumnId(columnsWithSelectionNatural[i], i));
      }
      return ids;
    }, [columnsWithSelectionNatural]);

    // Live visible order (post-pipeline). `unifiedNavColumnIds` is the
    // *visual* order including pinned partitioning, computed from
    // `pinnedColumnsResult` which is itself built from the reordered
    // `columnsWithSelection` (per `reorderByColumnOrder` applied upstream
    // of `useGridPremiumEngine`). When `columnOrder` is empty, the
    // reorder is a shallow copy so the natural-array order flows through
    // unchanged. We expose THIS to consumers as the canonical "column
    // order" — it is what `onColumnOrderChanged` reports and what
    // `getColumnOrder` returns.
    const currentColumnOrderRef = useRef<string[]>([]);
    currentColumnOrderRef.current = unifiedNavColumnIds;

    // Reorderable id set (per-column opt-out via `column.reorderable: false`).
    // System column is always non-reorderable independent of this flag.
    const reorderableIdsRef = useRef<Set<string>>(new Set());
    reorderableIdsRef.current = useMemo(() => {
      const ids = new Set<string>();
      for (let i = 0; i < enhancedColumns.length; i++) {
        const c = enhancedColumns[i] as any;
        const id = c.id ?? getColumnId(c, i);
        if (id === ROW_SELECTION_CHECKBOX_COLUMN_ID) continue;
        if (c.reorderable === false) continue;
        ids.add(id);
      }
      return ids;
    }, [enhancedColumns]);

    // Pane-membership lookup for headers (used by drag commit's auto-pin/unpin
    // resolution and by the keyboard binding's same-pane constraint).
    const getPaneForColumn = useCallback(
      (columnId: string): DragPane => {
        if (unifiedLayout?.leftPinnedIds?.has?.(columnId)) return 'left';
        if (unifiedLayout?.rightPinnedIds?.has?.(columnId)) return 'right';
        return 'center';
      },
      [unifiedLayout]
    );

    // Drag-reorder hook. Wires the pointer-event state machine onto the header
    // cells via `getDragHandleProps(columnId)`. Mid-drag state is held in the
    // hook; on `pointerup` it calls our `commit` callback which writes through
    // to the table model's `state.columnOrder` via `setColumnOrderRef`.
    const getPaneRootForReorder = useCallback(
      (pane: DragPane): HTMLElement | null => {
        if (pane === 'left') return leftPaneRef.current ?? leftHeaderRef.current;
        if (pane === 'right') return rightPaneRef.current ?? rightHeaderRef.current;
        return centerPaneRef.current ?? centerHeaderRef.current ?? scrollableRef.current;
      },
      []
    );
    const getCenterScrollContainerForReorder = useCallback(
      (): HTMLElement | null => centerPaneRef.current ?? scrollableRef.current,
      []
    );
    const commitColumnReorder = useCallback(
      (ctx: ColumnReorderCommitContext) => {
        // Filter the new order through the same validation pipeline used by
        // the imperative API so the system column stays at index 0 and the
        // result is sanitized.
        const result = validateAndReconcileColumnOrder(
          ctx.newOrder,
          currentColumnOrderRef.current,
          naturalColumnOrderRef.current
        );
        if (result == null || result === 'noop') return;
        setColumnOrderRef.current(result);
        // Auto-pin / auto-unpin: when the drop crosses a pinned-pane boundary,
        // update the auto-pin delta, which overrides the consumer's pin for the
        // dropped id from both sources (`config.pinnedColumns` and
        // `column.pinned`; see `pinDelta.ts`), so the engine's pinned
        // partitioning sees the column in its new pane. Neither the consumer's
        // `config.pinnedColumns` prop nor its column objects are mutated.
        if (ctx.sourcePane !== ctx.targetPane) {
          if (ctx.targetPane === 'left') {
            setAutoPinLeft((prev) =>
              prev.includes(ctx.sourceId) ? prev : [...prev, ctx.sourceId]
            );
            setAutoPinRight((prev) => prev.filter((id) => id !== ctx.sourceId));
            setAutoUnpinIds((prev) => {
              const next = new Set(prev);
              if (
                ctx.sourcePane === 'left' ||
                ctx.sourcePane === 'right'
              ) {
                // Cross-pinned-pane move: record the source in the delta so
                // the consumer's pin (`config.pinnedColumns` or
                // `column.pinned`) no longer places it in the source pane;
                // the delta alone decides its pane.
                next.add(ctx.sourceId);
              } else {
                // sourcePane === 'center': clear any stale autoUnpin from a
                // prior operation that may have added this id.
                next.delete(ctx.sourceId);
              }
              return next;
            });
          } else if (ctx.targetPane === 'right') {
            setAutoPinRight((prev) =>
              prev.includes(ctx.sourceId) ? prev : [...prev, ctx.sourceId]
            );
            setAutoPinLeft((prev) => prev.filter((id) => id !== ctx.sourceId));
            setAutoUnpinIds((prev) => {
              const next = new Set(prev);
              if (
                ctx.sourcePane === 'left' ||
                ctx.sourcePane === 'right'
              ) {
                // Cross-pinned-pane move: record the source in the delta so
                // the consumer's pin (`config.pinnedColumns` or
                // `column.pinned`) no longer places it in the source pane;
                // the delta alone decides its pane.
                next.add(ctx.sourceId);
              } else {
                // sourcePane === 'center': clear any stale autoUnpin from a
                // prior operation that may have added this id.
                next.delete(ctx.sourceId);
              }
              return next;
            });
          } else {
            // Dropped into the center pane: remove from any auto-pin set and
            // record an auto-unpin override, so neither consumer pin source
            // (`config.pinnedColumns` or `column.pinned`) keeps it pinned.
            setAutoPinLeft((prev) => prev.filter((id) => id !== ctx.sourceId));
            setAutoPinRight((prev) => prev.filter((id) => id !== ctx.sourceId));
            setAutoUnpinIds((prev) => {
              const next = new Set(prev);
              next.add(ctx.sourceId);
              return next;
            });
          }
        }
      },
      []
    );
    // Model-driven hit-test refs.
    // The drag-reorder hook reads the latest cumulative offsets via these refs so
    // long-lived document-level pointermove listeners always see fresh values.
    const cumulativeColumnLeftsRef = useRef<ReadonlyArray<number>>(cumulativeColumnLefts);
    cumulativeColumnLeftsRef.current = cumulativeColumnLefts;
    const reorderColumnIdToIndexRef = useRef<Map<string, number>>(new Map());
    {
      const m = new Map<string, number>();
      for (let i = 0; i < columnsWithSelection.length; i++) {
        m.set(getColumnId(columnsWithSelection[i], i), i);
      }
      reorderColumnIdToIndexRef.current = m;
    }

    const columnDragReorderResult = useColumnDragReorder({
      enabled: config?.columnReorder?.enabled === true,
      isColumnReorderable: useCallback(
        (id: string) => reorderableIdsRef.current.has(id),
        []
      ),
      getPaneForColumn,
      getCurrentOrder: useCallback(() => currentColumnOrderRef.current, []),
      commit: commitColumnReorder,
      getPaneRoot: getPaneRootForReorder,
      getCenterScrollContainer: getCenterScrollContainerForReorder,
      // Active-edit blur-commit hook (Defect 2 fix). Symmetric with the sort /
      // body-cell mouse-down path which invokes the same function via
      // `cellInteractions.ts` with the engine's editing-cell coordinates.
      // If commit fails validation the hook drops the candidate gesture; the
      // edit remains open. When no edit is active, the wrapper returns `true`
      // (commit succeeded vacuously) so the candidate gesture proceeds.
      commitEditingCellFromInteraction: useCallback((): boolean => {
        const ec = engineState.editingCell;
        if (!ec) return true;
        return commitEditingCellFromInteraction(ec.rowIndex, ec.columnId);
      }, [engineState.editingCell, commitEditingCellFromInteraction]),
      // Model-driven hit-test inputs. Always provided so the hook can resolve
      // drop position regardless of column-virtualization state — when no
      // virtualization is active, every column is in the DOM so the model
      // result still matches the DOM-driven result modulo sub-pixel precision.
      modelHitTest: {
        getCumulativeColumnLefts: useCallback(() => cumulativeColumnLeftsRef.current, []),
        getColumnIndex: useCallback((cid: string) => {
          const v = reorderColumnIdToIndexRef.current.get(cid);
          return v === undefined ? null : v;
        }, []),
      },
    });
    const { getDragHandleProps, renderState: dragRenderState, consumeTrailingClick } =
      columnDragReorderResult;

    // Keyboard binding: `Ctrl+Shift+Left/Right` on a focused header moves the
    // column one position within its pane. The handler is dispatched from the
    // header component's `onKeyDown` (wired via `headerKeyboardProps` below).
    const handleHeaderReorderKey = useCallback(
      (columnId: string, direction: 'left' | 'right'): boolean => {
        if (config?.columnReorder?.enabled !== true) return false;
        if (columnId === ROW_SELECTION_CHECKBOX_COLUMN_ID) return false;
        if (!reorderableIdsRef.current.has(columnId)) return false;
        const order = currentColumnOrderRef.current;
        const srcIdx = order.indexOf(columnId);
        if (srcIdx < 0) return false;
        const srcPane = getPaneForColumn(columnId);
        // Find the next reorderable column within the same pane in the chosen direction.
        const step = direction === 'right' ? 1 : -1;
        let dstIdx = -1;
        for (let i = srcIdx + step; i >= 0 && i < order.length; i += step) {
          const candidate = order[i];
          if (candidate === ROW_SELECTION_CHECKBOX_COLUMN_ID) continue;
          // Same-pane constraint (keyboard does not cross pane boundaries).
          if (getPaneForColumn(candidate) !== srcPane) break;
          if (!reorderableIdsRef.current.has(candidate)) continue;
          dstIdx = i;
          break;
        }
        if (dstIdx < 0) return false;
        const next = order.slice();
        // Swap positions of source and destination.
        const tmp = next[srcIdx];
        next[srcIdx] = next[dstIdx];
        next[dstIdx] = tmp;
        const result = validateAndReconcileColumnOrder(
          next,
          currentColumnOrderRef.current,
          naturalColumnOrderRef.current
        );
        if (result == null || result === 'noop') return false;
        setColumnOrderRef.current(result);
        return true;
      },
      [config?.columnReorder?.enabled, getPaneForColumn]
    );

    // The module's late render hook. Called here, where the engine,
    // layout, panes and geometry exist and before the keyboard wiring, so every effect it
    // adds keeps its order relative to the grid's own. Nothing registered = no interactions.
    const interactions =
      gridModule?.useGridInteractions?.({
        config,
        onCellsFilled,
        isCellEditable: isCellEditableProp,
        selection: effectiveSelectionConfig,
        rangeSelection,
        editingCell,
        focusVersion,
        cvScrollEl,
        sorting,
        filterModel,
        quickFilterText: effectiveQuickFilterText,
        rows,
        columnsWithSelection,
        unifiedNavColumnIds,
        globalColumnIndexById,
        unifiedLayout,
        cumulativeColumnLefts,
        cvCumulativeColumnLefts,
        cvVisualColumns,
        displayRowCount,
        displayRows: table.getRowModel().rows,
        autoHeightActive,
        getWrappedRowHeight,
        effectiveHeaderHeight,
        rowHeight: effectiveVirtualizationConfig.rowHeight,
        headerHeight: effectiveVirtualizationConfig.headerHeight,
        unifiedHeaderHeight: unifiedHeaderSize.height,
        getFocusedCell,
        getCellValue,
        isCellChanged,
        getDisplayRowCount,
        displayRowIndexToRaw,
        getPaneForColumn,
        commitEditingCellFromInteraction,
        cancelEdit,
        focusCellDom,
        getFocusExitCount,
        validateLiveEdit: engineCommands.validateLiveEdit,
        scrollCellIntoViewIfHidden,
        cellRange: moduleResult.cellRange,
        scrollToCell: handleScrollToCellStable,
        announce,
        skipNextRangeAnnouncement,
        mutationDispatcher: engine.mutationDispatcher,
        containerRef,
        scrollableRef,
        leftPaneRef,
        centerPaneRef,
        rightPaneRef,
        onContextMenuTrigger: handleContextMenuTrigger,
        copyIgnoringRowSelection: handleCopyFromContextMenu,
        cut: handleCut,
        paste: handlePaste,
      }) ?? NO_INTERACTIONS;
    // Idempotent mirror of this render's result, read by `handleCellContextMenu` at event time.
    cellContextMenuRef.current = interactions.onCellContextMenu;
    cellRangeInteractionsRef.current = interactions;

    // Undo / redo wrappers (focus restoration and the
    // opt-out). The wrappers wrap `engine.mutationDispatcher.undo` /
    // `.redo` with the render-layer focus-restoration call: after a successful
    // pop, focus moves to the first tuple of the just-undone / just-redone
    // mutation (`cells[0]`) via `focusCellDom(...)` + `handleScrollToCell(...)`
    // — the same pattern `afterCancelEdit` uses. The opt-out check
    // (`config.undoRedo?.enabled === false`) lives ONLY here at the public
    // surface; the dispatcher itself does not consult config
    // (`dispatchMutation` is not structurally short-circuited
    // in opt-out mode).
    const undoEnabled = config?.undoRedo?.enabled !== false;
    const mutationDispatcher = engine.mutationDispatcher;
    const handleUndo = useCallback((): boolean => {
      if (!undoEnabled) return false;
      // peekUndo BEFORE undo so we capture the focus-restoration anchor.
      // The anchor is `mutation.originCell ??
      // mutation.cells[0]`: producers that know the gesture-anchor cell (fill)
      // populate `originCell` with the source corner; others (cell-edit,
      // paste, cut) leave it undefined and fall back to `cells[0]`, which for those producers IS the source.
      const mutation = mutationDispatcher.peekUndo();
      const ok = mutationDispatcher.undo();
      if (ok && mutation && mutation.cells.length > 0) {
        const first = mutation.originCell ?? mutation.cells[0];
        // The mutation envelope stores
        // RAW `rowIndex` (canonical at the consumer wire boundary).
        // Focus restoration writes into engine state (DISPLAY canonical)
        // and into DOM `data-row-index` (DISPLAY emitted by both
        // renderers). Resolve RAW → DISPLAY via the
        // canonical `rawToDisplay` map. If the record is still visible,
        // restore to its new DISPLAY position; if filtered out, clear
        // focus (selection-persistence policy).
        const displayRowIdx = rawToDisplayRef.current.get(first.rowIndex);
        if (displayRowIdx == null) {
          // Record was filtered out post-mutation — clear focus.
          engineCommands.clearFocusedCell();
          setFocusVersion((v) => v + 1);
          return ok;
        }
        handleScrollToCell(displayRowIdx, first.columnId, { align: 'auto' });
        // Align engine focus with the new DOM target (legs 1 + 2 of the canonical
        // three-call triplet, as in handleCellFocus). Without
        // these, the React row-tree class assembly reads stale engine focus and
        // re-emits .gf-cell-focused on the pre-undo cell, leaving two cells styled.
        // This is the imperative-vs-React synchronization rule. Pass the
        // canonical UNIFIED `colIdx` explicitly so the focus restoration does
        // not depend on the load-bearing `getSourceRange` fallback.
        const undoColIdx = globalColumnIndexById.get(first.columnId);
        engineCommands.focusCell(
          displayRowIdx,
          first.columnId,
          undoColIdx
        );
        setFocusVersion((v) => v + 1);
        focusCellDom(displayRowIdx, first.columnId);
      }
      return ok;
    }, [
      undoEnabled,
      mutationDispatcher,
      handleScrollToCell,
      focusCellDom,
      engineCommands,
      setFocusVersion,
      globalColumnIndexById,
    ]);
    const handleRedo = useCallback((): boolean => {
      if (!undoEnabled) return false;
      // peekRedo BEFORE redo so we capture the focus-restoration anchor.
      // Redo uses the SAME rule as undo
      // (`originCell ?? cells[0]`) so the user returns to the gesture anchor
      // regardless of direction. Redoing a fill returns focus to the source
      // corner of the original gesture, mirroring undo.
      const mutation = mutationDispatcher.peekRedo();
      const ok = mutationDispatcher.redo();
      if (ok && mutation && mutation.cells.length > 0) {
        const first = mutation.originCell ?? mutation.cells[0];
        // RAW → DISPLAY remap-or-clear.
        // Same shape as `handleUndo` above; see comment block there.
        const displayRowIdx = rawToDisplayRef.current.get(first.rowIndex);
        if (displayRowIdx == null) {
          engineCommands.clearFocusedCell();
          setFocusVersion((v) => v + 1);
          return ok;
        }
        handleScrollToCell(displayRowIdx, first.columnId, { align: 'auto' });
        // Align engine focus with the new DOM target (legs 1 + 2 of the canonical
        // three-call triplet, as in handleCellFocus). Without
        // these, the React row-tree class assembly reads stale engine focus and
        // re-emits .gf-cell-focused on the pre-redo cell, leaving two cells styled.
        // This is the imperative-vs-React synchronization rule. Pass the canonical UNIFIED `colIdx`
        // explicitly so the focus restoration does not depend on the
        // load-bearing fallback.
        const redoColIdx = globalColumnIndexById.get(first.columnId);
        engineCommands.focusCell(
          displayRowIdx,
          first.columnId,
          redoColIdx
        );
        setFocusVersion((v) => v + 1);
        focusCellDom(displayRowIdx, first.columnId);
      }
      return ok;
    }, [
      undoEnabled,
      mutationDispatcher,
      handleScrollToCell,
      focusCellDom,
      engineCommands,
      setFocusVersion,
      globalColumnIndexById,
    ]);
    const handleCanUndo = useCallback((): boolean => {
      if (!undoEnabled) return false;
      return mutationDispatcher.canUndo();
    }, [undoEnabled, mutationDispatcher]);
    const handleCanRedo = useCallback((): boolean => {
      if (!undoEnabled) return false;
      return mutationDispatcher.canRedo();
    }, [undoEnabled, mutationDispatcher]);

    const imperativeCallbacks = useMemo(
      () => ({
        scrollToCell: handleScrollToCell,
        scrollToRow: handleScrollToRow,
        // `handleScrollToColumn` only sets `scrollLeft`. With column
        // virtualization the window catches up asynchronously off the scroll
        // subscription, so the target cell may not be in the DOM when the call
        // returns — and in jsdom, where there is no layout, the window may never
        // move at all. Ensuring the window covers the target FIRST makes the
        // documented contract ("the column is scrolled into view") true
        // synchronously, matching what the focus path already does via
        // `useCellFocusManager`.
        scrollToColumn: (columnId: string) => {
          columnWindowApiRef.current?.ensureColumnWindowCoversCell(0, columnId);
          handleScrollToColumn(columnId);
        },
        focusRenderedCell: focusCellDom,
        getColumnIdByIndex: (colIdx: number) => {
          const col = enhancedColumns[colIdx];
          return col ? getColumnId(col, colIdx) : `col-${colIdx}`;
        },
        // The
        // public `focus(rowIndex, columnId)` API consults this to pass the
        // canonical UNIFIED `colIdx` to `commands.focusCell`. The lookup
        // mirrors `globalColumnIndexById` (Grid.tsx:963-967), the same map
        // every other UNIFIED-space site in this file consumes.
        getColumnIndexById: (columnId: string) =>
          globalColumnIndexById.get(columnId) ?? null,
        autoSizeColumn,
        autoSizeColumns,
        setSortModel: (model: SortModelEntry[] | null | undefined) => {
          if (model == null) return;
          if (!Array.isArray(model)) return;
          const next = modelToSortingState(model, sortableIdsRef.current);
          setSortingRef.current(next);
        },
        getSortModel: (): SortModelEntry[] => {
          const state = tableRef.current.getState().sorting;
          return sortingStateToModel(state);
        },
        setColumnOrder: (order: string[] | null | undefined) => {
          // When `config.columnReorder.enabled === false`, the call is a
          // runtime no-op (return before validation).
          if (!columnReorderEnabledRef.current) return;
          const result = validateAndReconcileColumnOrder(
            order,
            currentColumnOrderRef.current,
            naturalColumnOrderRef.current
          );
          if (result == null || result === 'noop') return;
          setColumnOrderRef.current(result);
        },
        getColumnOrder: (): string[] => {
          // Always returns a fresh array — never `null` / `undefined`.
          return currentColumnOrderRef.current.slice();
        },
        // Mirrors the `setSortModel` /
        // `setColumnOrder` silent-drop precedent.
        //
        // Write-validation rules:
        // - `null` / `undefined` → no-op.
        // - `config.headerFilter.enabled === false` → no-op (master-switch-off).
        // - Bare-leaf root → wrap as `{ type: 'and', children: [tree] }`.
        // - Leaf nodes whose `columnId` is not in the current column set →
        //   silently dropped.
        // - Leaf nodes whose `operator` is not registered (built-in OR
        //   custom-via-`defineOperator`) → silently dropped.
        // - A nested group left with no children by those drops → dropped as well, at any
        //   depth; the root keeps its type.
        // - After sanitising, a tree that combines different columns with OR is refused without
        //   `@gridforge/react-pro` (previous filter kept, one development message).
        //   The check runs on the sanitised tree, so leaves dropped above cannot make a
        //   model refused.
        setFilterModel: (model: FilterExpression | null | undefined) => {
          if (model == null) return;
          if (!headerFilterMasterEnabledRef.current) return;
          // Bare-leaf root: wrap in an `and` group so downstream walking is
          // uniform (`FilterGroup.children` always exists).
          const root: FilterGroup =
            (model as { type?: string }).type === 'filter'
              ? { type: 'and', children: [model as FilterLeaf] }
              : ((model as unknown) as FilterGroup);
          if (
            root.type !== 'and' &&
            root.type !== 'or'
          ) {
            // Defensive: malformed root — drop silently (matches silent-drop
            // semantics elsewhere in the API).
            return;
          }
          const knownIds = filterableColumnIdsRef.current;
          const columnsById = filterableColumnsByIdRef.current;
          const sanitize = (node: FilterExpression): FilterExpression | null => {
            if (node.type === 'and' || node.type === 'or') {
              const kept: FilterExpression[] = [];
              for (const child of node.children) {
                const s = sanitize(child);
                if (s != null) kept.push(s);
              }
              // A nested group left with no children because its leaves were
              // dropped is dropped as well (an empty `or` inside an `and` would hide every row, an empty `and`
              // inside an `or` would pass every row). The root keeps its type. An empty group
              // the caller wrote is not touched here.
              if (kept.length === 0 && node.children.length > 0 && node !== root) return null;
              return { type: node.type, children: kept };
            }
            // Leaf: drop on unknown columnId, unregistered operator, or
            // operator-axis mismatch with the column's resolved axis
            // (operators whose `appliesToTypes` does not include
            // the column's axis or `'universal'` are silently dropped).
            const leaf = node as FilterLeaf;
            if (!knownIds.has(leaf.columnId)) return null;
            const operatorDef = getOperatorDefinition(leaf.operator as string);
            if (!operatorDef) return null;
            const column = columnsById.get(leaf.columnId);
            if (column != null) {
              const axis = resolveColumnAxis(column);
              if (
                !operatorDef.appliesToTypes.includes(axis) &&
                !operatorDef.appliesToTypes.includes('universal')
              ) {
                return null;
              }
            }
            return leaf;
          };
          const sanitized = sanitize(root) as FilterGroup;
          setFilterModelRef.current(sanitized);
        },
        getFilterModel: (): FilterExpression => {
          if (!headerFilterMasterEnabledRef.current) {
            // Return a fresh empty tree (never share the
            // module-level `EMPTY_TREE` constant so callers cannot mutate it).
            return { type: 'and', children: [] };
          }
          // Deep clone so consumer mutation does NOT mutate internal state.
          return cloneTree(filterModelStateRef.current);
        },
        // Quick-filter ref API. SEPARATE from the
        // column-filter surface; never touches `filterModel`. An empty string
        // clears the quick filter. No-op / `''` when
        // `config.quickFilter.enabled === false`.
        setQuickFilterText: (text: string) => {
          if (!quickFilterEnabledRef.current) return;
          const next = typeof text === 'string' ? text : String(text ?? '');
          setQuickFilterTextStateRef.current(next);
        },
        getQuickFilterText: (): string => {
          if (!quickFilterEnabledRef.current) return '';
          return quickFilterTextStateRef.current;
        },
        // Undo/redo imperative entries. Each wraps the
        // engine's dispatcher with render-layer focus restoration and the
        // `config.undoRedo.enabled === false` opt-out (returns `false` without
        // touching the stack).
        undo: handleUndo,
        redo: handleRedo,
        canUndo: handleCanUndo,
        canRedo: handleCanRedo,
      }),
      [
        handleScrollToCell,
        handleScrollToRow,
        handleScrollToColumn,
        focusCellDom,
        enhancedColumns,
        globalColumnIndexById,
        autoSizeColumn,
        autoSizeColumns,
        handleUndo,
        handleRedo,
        handleCanUndo,
        handleCanRedo,
      ]
    );

    const { onKeyDown } = useKeyboardContext({
      engineState,
      engineCommands,
      unifiedNavColumnIds,
      rowCount,
      config,
      isCellEditableProp,
      getCellValue,
      onCellChange,
      rows,
      isVirtualized,
      handleScrollToCell,
      focusCellDom,
      getFocusExitCount,
      handleCopy,
      handleCut,
      handlePaste,
      handleUndo,
      handleRedo,
      mutationDispatcher,
      setFocusVersion,
      effectiveSelectionConfig,
      editActivationSourceRef,
      editStartKeyRef,
      enhancedColumns,
      scrollCellIntoViewIfHidden,
      isCommitNavigateScrollRef,
      rowSelectionCheckboxColumnId: ROW_SELECTION_CHECKBOX_COLUMN_ID,
      containerRef,
      onColumnResizeStep,
      announce,
      getColumnDisplayName: announceColumnDisplayName,
      // Thread the canonical DISPLAY → RAW
      // translation helper so the keyboard engine's edit-start value
      // capture sites + Space-on-boolean dispatch site emit RAW
      // `rowIndex` at the consumer boundary. Reads through
      // `displayToRawRef` at gesture time.
      displayRowIndexToRaw,
      // Keyboard fill and keyboard context menu.
      onFillDown: interactions.onFillDown,
      onFillSelection: interactions.onFillSelection,
      onOpenContextMenu: interactions.onOpenContextMenu,
      onExtendCellRange: interactions.onExtendCellRange,
    });

    const imperativeRefApi = useMemo(
      () =>
        createGridImperativeRefApi(
          engineState,
          engineCommands,
          imperativeCallbacks,
          handleStartEdit
        ),
      [engineState, engineCommands, imperativeCallbacks, handleStartEdit]
    );

    // A handle the app keeps (`const grid = ref.current`) outlives later renders, so `export`
    // reads the latest committed context instead of the one its handle was created with.
    const latestExportRef = useRef<((options: unknown) => Promise<unknown>) | undefined>(undefined);
    React.useImperativeHandle(
      ref,
      () => {
        latestExportRef.current = createExport({
          getCellValue,
          columns: enhancedColumns,
          rowCount,
          rows,
          config,
          // The rows the grid shows, in the order it shows them (after filter and sort).
          // Read only by export; the cast keeps the public `ExportContext` type unchanged.
          filteredRowIndices: displayToRaw as number[],
          formulasEnabled,
        }) as (options: unknown) => Promise<unknown>;
        return {
          ...imperativeRefApi,
          export: (options: unknown) => latestExportRef.current!(options),
        };
      },
      [
        imperativeRefApi,
        createExport,
        getCellValue,
        enhancedColumns,
        rowCount,
        rows,
        displayToRaw,
        config,
        formulasEnabled,
      ]
    );

    // Containment guard. The engine handler lives on `document` (it has to:
    // the focused cell is a `<div>` deep inside a pane, and several bindings must work
    // while focus sits on the grid's own chrome). Without a containment check it ran on
    // EVERY keydown in the page — measured: ArrowDown pressed on a `<div tabindex="0">`
    // outside the grid moved the user's focused cell, and Cmd+C / Cmd+Z there came back
    // `defaultPrevented: true`. That contradicts the rule that
    // clipboard shortcuts must not trigger when focus is outside the grid, and is the
    // common root of the per-surface leak class — a tag-name skip list cannot tell "not the grid's key" from "the
    // grid's key, pressed on a control", which is exactly what broke.
    //
    // Inside = this grid's container, or the shared portal root every grid-owned
    // portalled surface renders into (`getPortalRoot.ts` — operator menu, GridPopover,
    // date-picker calendar, validation overlay). That root is shared
    // across grid instances, so with two grids on a page a portal key counts as inside
    // both.
    useEffect(() => {
      // `<body>` holds focus when nothing does: the focused cell was unmounted by
      // virtualization, or an editor closed. Such a key is this grid's only if the user's
      // last pointer press, click or focus was inside it; a click on page text or another grid
      // hands `<body>` keys (Cmd+C on a text selection) back to the page.
      let lastInteractionInside = false;
      const onDocumentInteraction = (e: Event) => {
        const container = containerRef.current;
        const target = e.target as Node | null;
        if (container == null || target == null) return;
        // Focus landing on `<body>` is what the flag is for, so it does not reset it; a
        // press on `<body>` itself (empty page margin) is outside.
        if (target === document.body) {
          if (e.type !== 'focusin') lastInteractionInside = false;
          return;
        }
        lastInteractionInside =
          container.contains(target) ||
          (target instanceof Element && target.closest('[data-gf-portal-root]') != null);
      };
      const onDocumentKeyDown = (e: KeyboardEvent) => {
        const target = e.target as Element | null;
        // `closest` is probed rather than assumed: engine-level tests dispatch at
        // `document` itself, which is not an Element and has no focus position to
        // reason about. In a real browser the target is always the focused Element.
        if (typeof target?.closest === 'function') {
          const container = containerRef.current;
          const inside =
            (target === document.body && lastInteractionInside) ||
            (container != null && container.contains(target)) ||
            // A built-in editor removes its own input in its Escape handler, and
            // in a browser React re-renders before the event reaches `document`, so the
            // target is detached and `contains` is false. The path recorded at dispatch still
            // runs through this grid's container (and only this grid's), so the engine's
            // branch that puts focus back on the cell can run.
            (container != null && !target.isConnected && e.composedPath().includes(container)) ||
            target.closest('[data-gf-portal-root]') != null;
          if (!inside) return;
        }
        onKeyDown(e);
      };
      document.addEventListener('pointerdown', onDocumentInteraction, true);
      document.addEventListener('click', onDocumentInteraction, true);
      document.addEventListener('focusin', onDocumentInteraction, true);
      document.addEventListener('keydown', onDocumentKeyDown);
      return () => {
        document.removeEventListener('pointerdown', onDocumentInteraction, true);
        document.removeEventListener('click', onDocumentInteraction, true);
        document.removeEventListener('focusin', onDocumentInteraction, true);
        document.removeEventListener('keydown', onDocumentKeyDown);
      };
    }, [onKeyDown]);

    // While a cell editor is open, the browser's
    // bookmark shortcut is blocked and nothing else happens — no fill, the edit continues (the
    // bookmark dialog used to steal focus and blur-commit the edit). Exactly the bookmark key:
    // Cmd+D on macOS, Ctrl+D elsewhere. Ctrl+D on macOS is a text-editing key in inputs
    // (delete forward) and is left alone. Capture phase on `document`, so it runs before every
    // editor's own handler — including custom `renderEditCell` editors that stop propagation.
    // Outside editing the engine's Ctrl/Cmd+D fill branch handles the key.
    const editingCellRef = useRef(editingCell);
    editingCellRef.current = editingCell;
    useEffect(() => {
      const isMac =
        typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform);
      const onKeyDownCapture = (e: KeyboardEvent) => {
        if (editingCellRef.current == null) return;
        if (e.key.toLowerCase() !== 'd' || e.shiftKey || e.altKey) return;
        const bookmarkKey = isMac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
        if (!bookmarkKey) return;
        const target = e.target as Element | null;
        const container = containerRef.current;
        const inside =
          target == null ||
          typeof target.closest !== 'function' ||
          target === document.body ||
          (container != null && container.contains(target)) ||
          target.closest('[data-gf-portal-root]') != null;
        if (!inside) return;
        e.preventDefault();
      };
      document.addEventListener('keydown', onKeyDownCapture, true);
      return () => document.removeEventListener('keydown', onKeyDownCapture, true);
    }, []);

    // Intercept Tab keydown that would carry focus from a
    // non-cell focusable inside the grid (header filter input, sort header, consumer-
    // rendered control) into the body. Capture-phase listener so it runs ahead of
    // the engine's bubble-phase `onKeyDown` AND ahead of the browser's native Tab
    // focus walk. `preventDefault()` blocks the browser-native focus on the wrong
    // cell, which (with virtualization) would auto-scroll the body for that wrong
    // target and trigger virt slot reassignment that desyncs DOM focus from engine
    // state. Synchronously focuses the engine's tracked cell instead — revealing it
    // first, since `preventScroll` means nothing else will — or, for a
    // fresh grid, scrolls to row 0 and focuses there once virt has rendered it.
    useEffect(() => {
      const captureTabIntoGrid = (e: KeyboardEvent) => {
        if (e.key !== 'Tab') return;
        const target = e.target as Element | null;
        const container = containerRef.current;
        if (!target || !container || !container.contains(target)) return;
        // Engine handles cell-to-cell Tab; let it bubble.
        if (target.closest('.gf-cell')) return;

        // Header controls (sort headers, filter inputs, operator
        // buttons) are walked in grid order, not DOM order: header row before filter
        // row, then visual column (left pinned → center → right pinned). DOM order
        // puts each pinned pane's body right after its own filter row, and buttons
        // were not counted as stops, so Tab from a filter input or its operator button
        // jumped into the table. Tab moves to the next header control; past the last
        // one it enters the body at the engine's tracked cell (below).
        //
        // Containment rule governing every branch below. `preventDefault()`
        // cancels the default action; it does NOT stop propagation, so the engine's
        // bubble-phase `document` listener (`onKeyDown`, registered just above) still
        // runs on the same event. Its skip guard only recognises form
        // controls, and a header cell is a `<div role="columnheader">` / `<th>`, so the
        // engine fell through to its Tab branch and ran `navigateByTab` from the focused
        // body cell — dragging the user's cell ring and, one rAF later, stealing DOM
        // focus into the body. The rule, applied uniformly from here down: a branch that
        // *consumes* this keydown also calls `e.stopPropagation()`; a branch that
        // *declines* it returns bare so the event keeps propagating. Exactly three
        // branches consume — the header-neighbour move, the grid exit before the first
        // header stop (propagation only, no `preventDefault()` — see there), and body
        // entry. Every other exit stays a bare `return`; most of all the `.gf-cell`
        // return above, which is how cell-to-cell Tab reaches the engine at all.
        const TAB_STOPS =
          'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';
        const isHeaderStop = (el: Element) =>
          !el.closest('.gf-cell') &&
          !el.closest('[data-row-index]') &&
          el.closest('[data-column-id]') != null;
        // `tabIndex >= 0`: the browser skips tabindex="-1" controls (e.g. the date filter's
        // picker icon button), so the walk must too.
        const stops = Array.from(container.querySelectorAll<HTMLElement>(TAB_STOPS)).filter(
          (el) => el.tabIndex >= 0
        );

        if (isHeaderStop(target)) {
          const rank = (el: Element) =>
            (el.closest('.gf-floating-filter-row') ? 1 : 0) * 1_000_000 +
            unifiedNavColumnIds.indexOf(
              el.closest('[data-column-id]')?.getAttribute('data-column-id') ?? ''
            );
          const headerStops = stops
            .filter(isHeaderStop)
            .map((el, dom) => ({ el, dom, rank: rank(el) }))
            .sort((a, b) => a.rank - b.rank || a.dom - b.dom)
            .map((s) => s.el);
          const i = headerStops.indexOf(target as HTMLElement);
          if (i === -1) return;
          const neighbour = headerStops[i + (e.shiftKey ? -1 : 1)];
          if (neighbour) {
            // This branch consumes the key — it resolves the header walk
            // itself — so it must also contain it. Without `stopPropagation()` the
            // engine navigates from the focused body cell on the same keydown and its
            // deferred `focusCellDom` frame lands *after* `neighbour.focus()`, so the
            // body's write wins and the header row is not walkable at all.
            e.preventDefault();
            e.stopPropagation();
            neighbour.focus();
            return;
          }
          // Before the first header control: let the browser leave the grid.
          // Propagation is stopped but the default is deliberately NOT
          // prevented, and that asymmetry is the whole point of this branch. Stopping
          // propagation is what blocks the engine's bubble listener from reaching its
          // Tab branch and calling `preventDefault()` + `navigateByTab` — the reason
          // Shift+Tab here used to walk the user's cell ring backwards instead of
          // leaving the grid. Leaving the default intact is what preserves the
          // browser's native backwards focus walk, which is what actually carries
          // focus out of the grid. Adding `preventDefault()` here would cancel that
          // walk and re-break the exit.
          if (e.shiftKey) {
            e.stopPropagation();
            return;
          }
          // Past the last header control: fall through into the body.
        } else {
          // Other non-cell stops (consumer controls outside the header): redirect
          // only when the browser's DOM-order target is a body cell.
          const idx = stops.indexOf(target as HTMLElement);
          if (idx === -1) return;
          const next = e.shiftKey ? stops[idx - 1] : stops[idx + 1];
          if (!(next != null && next.classList.contains('gf-cell'))) return;
        }

        // Body entry consumes the key too — this handler focuses the engine's
        // tracked cell just below. Without containment the engine also runs its Tab
        // branch on the same event and its deferred `.focus()` overwrites ours, landing
        // the user one stop past the cell body entry must land on.
        e.preventDefault();
        e.stopPropagation();

        const cellAt = (rowIndex: number, columnId: string) =>
          (container
            .querySelector(`[data-row-index="${rowIndex}"][data-column-id="${columnId}"]`)
            ?.querySelector('.gf-cell') ?? null) as HTMLElement | null;
        const focusCellAt = (rowIndex: number, columnId: string) => {
          const targetEl = cellAt(rowIndex, columnId);
          if (!targetEl) return;
          programmaticFocusActiveRef.current = true;
          try {
            targetEl.focus({ preventScroll: true });
          } finally {
            programmaticFocusActiveRef.current = false;
          }
        };

        const engineFocused = engineState.getFocusedCell();
        if (engineFocused && cellAt(engineFocused.rowIndex, engineFocused.columnId)) {
          // `preventScroll: true` above suppresses the browser's own
          // scroll-on-focus, so the grid has to do the revealing itself — otherwise
          // the ring lands on a cell the user cannot see. It is not hypothetical:
          // the header walk scrolls the grid horizontally (Shift+Tab onto the last
          // header), and the engine's tracked row may have been scrolled away
          // vertically. No-op when the cell is already visible.
          // Tab entry has no pointer, so a cell cut off by a pinned column is revealed whole.
          scrollCellIntoViewIfHidden(engineFocused.rowIndex, engineFocused.columnId, {
            whole: true,
          });
          focusCellAt(engineFocused.rowIndex, engineFocused.columnId);
          return;
        }

        // Fresh grid: focus row 0, first non-checkbox column. Also reached when the
        // engine HAS a focused cell whose row is virtualized out of the DOM — in that
        // case keep the user's position and reveal that cell instead of
        // resetting focus to row 0.
        const firstId = unifiedNavColumnIds.find(
          (id) => id !== ROW_SELECTION_CHECKBOX_COLUMN_ID
        );
        if (firstId == null) return;
        const revealRow = engineFocused ? engineFocused.rowIndex : 0;
        const revealCol = engineFocused ? engineFocused.columnId : firstId;
        if (!engineFocused) {
          engineCommands.focusCell(0, firstId, 0);
        }
        handleScrollToCellStable(revealRow, revealCol, { align: 'start' });
        const focusFirstCell = () => focusCellAt(revealRow, revealCol);
        // With virtualization on, `handleScrollToCell` sets
        // `scrollTop = 0` synchronously but TanStack Virtual reacts asynchronously —
        // it observes the scroll event, recomputes virtualItems, and React commits
        // the new rendered slots over the next ~2 frames. A single rAF fires before
        // row 0 is in the DOM (`host0` is null → `.focus()` is silently skipped).
        // Use double rAF so the outer frame lets virt re-render and the inner frame
        // commits the focus call, mirroring the engine's `createRevealAndFocusAfterNavigate`
        // → `focusCellDom` chain (which is also 2 rAFs deep for virt).
        if (
          engineView.virtualizationConfig?.enabled === true &&
          typeof requestAnimationFrame !== 'undefined'
        ) {
          requestAnimationFrame(() => {
            requestAnimationFrame(focusFirstCell);
          });
        } else {
          focusFirstCell();
        }
      };
      document.addEventListener('keydown', captureTabIntoGrid, { capture: true });
      return () =>
        document.removeEventListener('keydown', captureTabIntoGrid, { capture: true });
    }, [
      engineState,
      programmaticFocusActiveRef,
      unifiedNavColumnIds,
      handleScrollToCellStable,
      scrollCellIntoViewIfHidden,
      engineCommands,
      engineView.virtualizationConfig?.enabled,
    ]);

    const containerClassName = `gf-container ${className}`.trim();
    const resolvedAppearance = useMemo(() => {
      const a = config.appearance ?? {};
      return {
        showRowHover: a.showRowHover !== false,
        showCellHover: a.showCellHover !== false,
        showZebraRows: a.showZebraRows === true,
      };
    }, [config.appearance]);
    const containerHeight =
      typeof style?.height === 'number'
        ? style.height
        : typeof style?.height === 'string' && style.height.endsWith('px')
          ? parseInt(style.height.replace('px', ''), 10)
          : undefined;
    /* Explicit pixel height for the scrollable section so Safari resolves height and overflow works */
    const scrollSectionHeightPx = containerHeight != null && containerHeight > 0 ? containerHeight : undefined;
    const hasExactHeaderHeight = hasExplicitHeaderHeight && explicitHeaderHeight >= 0;
    const containerStyle = {
      position: style?.position ?? 'relative',
      // An explicit header height is also the header cells' floor (base.css `.gf-header-cell`),
      // so a value below the theme height does not leave the cells hanging over row 0, and the
      // title row clips a cell its padding keeps taller (base.css `.gf-header-title-row`). Always
      // written (`initial` = unset, so the CSS fallback applies): custom properties inherit,
      // and a grid nested in this one's cells must not take this grid's values.
      ['--gf-header-cell-min-height' as string]: hasExactHeaderHeight
        ? `${explicitHeaderHeight}px`
        : 'initial',
      ['--gf-header-title-row-overflow' as string]: hasExactHeaderHeight ? 'clip' : 'initial',
      // The clip would cut the keyboard focus ring drawn outside a header cell: draw it inside.
      ['--gf-header-cell-focus-offset' as string]: hasExactHeaderHeight ? '-2px' : 'initial',
      ...config?.styles?.container,
      ...style,
      ...(scrollSectionHeightPx != null && {
        ['--gf-scroll-height' as string]: `${scrollSectionHeightPx}px`,
      }),
      ...(fitContentContainerStyle ?? {}),
    };
    const pinHeaderMode = unifiedLayout.hasPinned ? 'unified' : 'none';
    const unifiedScrollStyle: React.CSSProperties = {
      flex: 1,
      minWidth: 0,
      minHeight: 0,
      overflowX: 'auto',
      overflowY: 'auto',
      height: scrollSectionHeightPx != null ? scrollSectionHeightPx : '100%',
      WebkitOverflowScrolling: 'auto',
    };
    // ARIA grid pattern.
    // `aria-rowcount` is the total logical row count (incl. virtualized rows that aren't
    // currently in the DOM). `aria-colcount` includes the row-checkbox column when row
    // selection is active — `unifiedNavColumnIds` already reflects the visual column
    // sequence post-pinning, including any system column.
    const gridAria: GridAriaAttributes = {
      role: 'grid',
      // The app names the grid; an empty, spaces-only or non-string value leaves the attribute off.
      'aria-label':
        typeof config?.accessibility?.label === 'string'
          ? config.accessibility.label.trim() || undefined
          : undefined,
      'aria-rowcount': rowCount,
      'aria-colcount': unifiedNavColumnIds.length,
      'aria-multiselectable':
        effectiveSelectionConfig.row === 'multi' || effectiveSelectionConfig.cell === 'multi'
          ? true
          : undefined,
    };
    const threePaneLayout =
      THREE_PANE_ENABLED && unifiedLayout.hasPinned && pinnedGroupWidths != null;
    const gridTree = (
      <div
        ref={containerRef}
        onMouseDownCapture={handlePointerPressCapture}
        className={containerClassName}
        style={containerStyle}
        // Container-level interaction-state data attributes. CSS keys off these for global toggles + selection-
        // mode-scoped rules. `data-show-*` mirror `config.appearance` flags; the
        // selection / drag attributes mirror engine state. This attribute set is the public
        // surface for global theme / appearance toggling and must be preserved.
        data-gf-theme={gridContext.theme.name}
        data-show-row-hover={resolvedAppearance.showRowHover ? 'true' : 'false'}
        data-show-cell-hover={resolvedAppearance.showCellHover ? 'true' : 'false'}
        data-show-zebra-rows={resolvedAppearance.showZebraRows ? 'true' : 'false'}
        data-drag-selecting={
          effectiveSelectionConfig.cell === 'multi' && isSelecting && editingCell == null
            ? 'true'
            : 'false'
        }
        data-cell-selection={effectiveSelectionConfig.cell}
        // Whether column windowing is live right now (`enabled` × threshold
        // against the scrollable column count). With few columns activation is invisible —
        // the window simply covers every column — so this is the observable signal for our
        // tests and the playground. Internal, not a documented API.
        data-column-virtualization={cvActive ? 'active' : 'inactive'}
        // Integrated quick-filter bar marker. Present only while the built-in bar renders; CSS keys off
        // it to square the top so the bar reads flush with the header below.
        data-quick-filter-bar={quickFilterBarVisible ? 'true' : undefined}
      >
        {moduleResult.overlay}
        <GridStatusRegion
          politeMessage={politeMessage}
          assertiveMessage={assertiveMessage}
        />
        {/* Column-reorder drag overlay + drop indicator (body-level portals).
            Mounted only while a drag is promoted (virtualization-safe). */}
        <DragOverlay renderState={dragRenderState} />
        <DropIndicator renderState={dragRenderState} />
        {/* The module's interaction overlay (Pro: the fill handle, a body-level portal). It stays
            a direct child of the grid root at this position: a portal's synthetic events bubble
            through its React parent. */}
        {interactions.overlay}
        {/* Integrated quick-filter bar. Rendered ONCE here — a static, full-width row directly
            above the header/table wrapper, INSIDE the grid root — so it is
            render-path-independent across virtual/non-virtual × pinned/unpinned
            and does NOT horizontally scroll with the body. It drives the SAME
            `quickFilterText` state as the ref API + standalone `<QuickFilter />`
            (no `gridRef` needed — it is inside the grid). */}
        {quickFilterBarVisible && (
          <QuickFilterBar
            value={quickFilterText}
            onCommit={setQuickFilterTextState}
          />
        )}
        <div
          className="gf-table-wrapper"
          // The grid role sits on the element that holds the header and body rows: the scroll
          // container (UnifiedScrollLayout) or, with pinned columns, the pane whose rows own the
          // other panes' rows (PaneLayout, a11y/paneRows). A grid may own only rows and rowgroups,
          // so the live regions, the status bar, the quick-filter bar and the synthetic scroll
          // bars stay outside it.
        >
          <ColumnWindowBoundary options={columnWindowOptions} apiRef={columnWindowApiRef}>
          {(columnWindow) => threePaneLayout && pinnedGroupWidths != null ? (
            /* ═══ Paths 1 & 4: three-pane layout with pinned columns ════════════════════════
               Path 1 (isVirtualized=true): three PooledVirtualRowRenderer instances driven by
                 a shared useSharedPoolCoordinator (one pool window across left/center/right).
               Path 4 (isVirtualized=false): normal-flow body with NonVirtualRowRenderer.
               Scroll sync handled by handlePaneScroll / isScrollSyncingRef. */
            <PinnedPaneLayout
              gridAria={gridAria}
              rowIdPrefix={rowIdPrefix}
              isVirtualized={effectiveVirtualizationConfig.enabled}
              leftPaneRef={leftPaneRef}
              centerPaneRefCallback={centerPaneRefCallback}
              rightPaneRef={rightPaneRef}
              leftBodyRef={leftPaneBodyRef}
              rightBodyRef={rightPaneBodyRef}
              syntheticVScrollRef={syntheticVScrollRef}
              syntheticHScrollRef={syntheticHScrollRef}
              scrollbarInnerWidth={pinnedGroupWidths.center.totalWidth}
              leftHeaderRef={leftHeaderRef}
              centerHeaderRefCallback={(el) => {
                centerHeaderRef.current = el;
                (unifiedHeaderRef as React.MutableRefObject<HTMLDivElement | null>).current = el;
              }}
              rightHeaderRef={rightHeaderRef}
              pinnedColumnsResult={pinnedColumnsResult}
              pinnedGroupWidths={pinnedGroupWidths}
              scrollbarInnerHeight={
                effectiveVirtualizationConfig.enabled
                  ? unifiedHeaderSize.height + totalRowSize
                  : unifiedHeaderSize.height + table.getRowModel().rows.length * (effectiveVirtualizationConfig.rowHeight ?? 40)
              }
              table={table}
              config={config}
              renderHeader={renderHeader}
              resizeEnabled={effectiveColumnResizeConfig.enabled !== false}
              autoSizeEnabled={effectiveColumnResizeConfig.autoSize !== false}
              getResizeHandleProps={getResizeHandleProps}
              engineState={engineState}
              engineCommands={engineCommands}
              displayRowCount={displayRowCount}
              selectedVisibleCount={selectedDisplayRows.size}
              unifiedLayout={unifiedLayout}
              checkboxColumnId={ROW_SELECTION_CHECKBOX_COLUMN_ID}
              effectiveSelectionRow={effectiveSelectionConfig.row}
              checkboxRowAnchorRef={checkboxRowAnchorRef}
              shiftCheckboxRowRangeActiveRef={shiftCheckboxRowRangeActiveRef}
              getDragHandleProps={getDragHandleProps}
              consumeTrailingClick={consumeTrailingClick}
              onHeaderReorderKey={handleHeaderReorderKey}
              globalColumnIndexById={globalColumnIndexById}
              isCellEditable={isCellEditableForColumns ?? undefined}
              onCellMouseDown={handleCellMouseDown}
              onFocusCell={handleFocusCellAfterBodyClick}
              onCellFocus={handleCellFocus}
              onCellClick={handleCellClick}
              onClearSelectionBeforeEdit={handleClearSelectionBeforeEdit}
              onStartEdit={handleStartEdit}
              getNextInteractionId={getNextInteractionId}
              totalRowSize={totalRowSize}
              virtualHeaderHeight={virtualHeaderHeight}
              enableDynamicRowHeight={effectiveVirtualizationConfig.enableDynamicRowHeight}
              measureRowElement={measureRowElement}
              onRowMouseEnter={handleVirtualRowMouseEnter}
              onRowMouseLeave={handleVirtualRowMouseLeave}
              onCellPointerEnter={handleCellPointerEnter}
              onCheckboxCellDragEnter={handleCellDragEnter}
              onCellPointerLeave={handleCellPointerLeave}
              clearAllCellPointerHovered={clearAllCellPointerHovered}
              rowHeightPx={effectiveVirtualizationConfig.rowHeight ?? 40}
              getRowHeightPx={getWrappedRowHeight}
              titleRowHeight={effectiveTitleRowHeight}
              paneRowHeight={
                /* Path 4 (non-virtual + pinned) AND content-sized grid: bound pane-row to
                   actual content height so pane borders and scrollbar track do not extend
                   into empty container space.
                   When the consumer provides an explicit container height (style={{ height: N }}
                   or a px string), omit paneRowHeight so pane-row fills the container via the
                   standard flex chain — otherwise the inline content-height override would
                   stop pane borders at the last row instead of at the container bottom.
                   Path 1 (virtual): omitted unconditionally — panes must fill the viewport
                   for scroll to work. */
                !effectiveVirtualizationConfig.enabled
                  && unifiedHeaderSize.height > 0
                  && containerHeight == null
                  ? unifiedHeaderSize.height + table.getRowModel().rows.length * (effectiveVirtualizationConfig.rowHeight ?? 40)
                  : undefined
              }
              scrollContainerRef={scrollableRef}
              viewportHeightFallback={effectiveVirtualizationConfig.initialRect?.height ?? 0}
              overscan={effectiveVirtualizationConfig.overscan ?? 10}
              pinnedRowIndex={engineState.editingCell?.rowIndex ?? null}
              cellSelectionMode={effectiveSelectionConfig.cell}
              poolApiRef={poolApiRef}
              onRowError={handleRowError}
              // Column virtualization (Paths 1 + 4) — wired ONLY when cv is
              // active (master switch on AND threshold met). When inactive,
              // omitting these props makes the CENTER body renderer fall back
              // to direct iteration (no `data-slot-index` wrappers) —
              // byte-identical to pre-v1 Path 1 / Path 4 behavior.
              //
              // `PinnedPaneLayout`'s internal `isVirtualized` branch routes
              // the props to the right renderer: Path 1's
              // `<PooledVirtualRowRenderer>` or Path 4's
              // `<NonVirtualRowRenderer>`. Both renderers accept the same
              // column-virt prop set (`columnSlotCount`, `columnSlotAssignments`,
              // `cumulativeColumnLefts`, `registerRowElement`). Paths 2 + 3
              // (no pinned columns) use a different rendering path entirely
              // (`UnifiedScrollLayout`, below) and are unaffected by this gate.
              columnSlotCount={cvActive ? columnWindow.slotCount : undefined}
              columnSlotAssignments={cvActive ? columnWindow.slotAssignments : undefined}
              cumulativeColumnLefts={cvActive ? cvCumulativeColumnLefts : undefined}
              registerRowElement={cvActive ? columnWindow.registerRowElement : undefined}
              filterModel={filterModel}
              onFilterTreeChange={commitFilterTree}
              // Conditional formatting — top-level <GridForge> callbacks.
              // Independent of the master switch.
              getRowClass={effectiveGetRowClass}
              getCellClass={effectiveGetCellClass}
              // Conditional formatting (Pro): the module's per-cell decoration.
              decorateCell={interactions.decorateCell}
            />
          ) : (
            /* ═══ Paths 2 & 3: unified scroll — no pinned columns ═══════════════════════════
               Path 2 (isVirtualized=true): virtual body with PooledVirtualRowRenderer.
               Path 3 (isVirtualized=false): normal-flow flex body with NonVirtualRowRenderer. */
            <UnifiedScrollLayout
              scrollableRefCallback={unifiedScrollableRefCallback}
              unifiedHeaderRef={unifiedHeaderRef}
              unifiedScrollStyle={unifiedScrollStyle}
              gridAria={gridAria}
              syntheticVScrollRef={syntheticVScrollRef}
              syntheticHScrollRef={syntheticHScrollRef}
              scrollbarInnerHeight={
                effectiveVirtualizationConfig.enabled
                  ? unifiedHeaderSize.height + totalRowSize
                  : unifiedHeaderSize.height + table.getRowModel().rows.length * (effectiveVirtualizationConfig.rowHeight ?? 40)
              }
              scrollbarInnerWidth={unifiedLayout.totalWidth}
              unifiedLayout={unifiedLayout}
              pinHeaderMode={pinHeaderMode}
              table={table}
              config={config}
              renderHeader={renderHeader}
              resizeEnabled={effectiveColumnResizeConfig.enabled !== false}
              autoSizeEnabled={effectiveColumnResizeConfig.autoSize !== false}
              getResizeHandleProps={getResizeHandleProps}
              engineState={engineState}
              engineCommands={engineCommands}
              displayRowCount={displayRowCount}
              selectedVisibleCount={selectedDisplayRows.size}
              checkboxColumnId={ROW_SELECTION_CHECKBOX_COLUMN_ID}
              effectiveSelectionRow={effectiveSelectionConfig.row}
              checkboxRowAnchorRef={checkboxRowAnchorRef}
              shiftCheckboxRowRangeActiveRef={shiftCheckboxRowRangeActiveRef}
              getDragHandleProps={getDragHandleProps}
              consumeTrailingClick={consumeTrailingClick}
              onHeaderReorderKey={handleHeaderReorderKey}
              isVirtualized={effectiveVirtualizationConfig.enabled}
              totalRowSize={totalRowSize}
              scrollContainerRef={scrollableRef}
              rowHeightPx={effectiveVirtualizationConfig.rowHeight ?? 40}
              getRowHeightPx={getWrappedRowHeight}
              viewportHeight={scrollableSize.height || (effectiveVirtualizationConfig.initialRect?.height ?? 0)}
              headerHeight={virtualHeaderHeight ?? 0}
              titleRowHeight={effectiveTitleRowHeight}
              overscan={effectiveVirtualizationConfig.overscan ?? 10}
              pinnedRowIndex={engineState.editingCell?.rowIndex ?? null}
              enableDynamicRowHeight={effectiveVirtualizationConfig.enableDynamicRowHeight}
              measureRowElement={measureRowElement}
              globalColumnIndexById={globalColumnIndexById}
              isCellEditable={isCellEditableForColumns ?? undefined}
              onCellMouseDown={handleCellMouseDown}
              onFocusCell={handleFocusCellAfterBodyClick}
              onCellFocus={handleCellFocus}
              onCellClick={handleCellClick}
              onClearSelectionBeforeEdit={handleClearSelectionBeforeEdit}
              onStartEdit={handleStartEdit}
              getNextInteractionId={getNextInteractionId}
              onRowMouseEnter={handleVirtualRowMouseEnter}
              onRowMouseLeave={handleVirtualRowMouseLeave}
              onCellPointerEnter={handleCellPointerEnter}
              onCheckboxCellDragEnter={handleCellDragEnter}
              onCellPointerLeave={handleCellPointerLeave}
              clearAllCellPointerHovered={clearAllCellPointerHovered}
              poolApiRef={poolApiRef}
              onRowError={handleRowError}
              columnWindowStart={columnWindow.columnWindowStart}
              columnWindowEnd={columnWindow.columnWindowEnd}
              leftSpacerPx={columnWindow.leftSpacerPx}
              rightSpacerPx={columnWindow.rightSpacerPx}
              pinnedColumnIndex={columnWindow.pinnedColumnIndex}
              pinIslandWidthPx={columnWindow.pinIslandWidthPx}
              midSpacerPx={columnWindow.midSpacerPx}
              leftSpacerBeforePinPx={columnWindow.leftSpacerBeforePinPx}
              rightSpacerAfterPinPx={columnWindow.rightSpacerAfterPinPx}
              columnSlotCount={columnWindow.slotCount}
              columnSlotAssignments={columnWindow.slotAssignments}
              cumulativeColumnLefts={cumulativeColumnLefts}
              registerRowElement={columnWindow.registerRowElement}
              filterModel={filterModel}
              onFilterTreeChange={commitFilterTree}
              // Conditional formatting — top-level <GridForge> callbacks.
              // Independent of the master switch.
              getRowClass={effectiveGetRowClass}
              getCellClass={effectiveGetCellClass}
              // Conditional formatting (Pro): the module's per-cell decoration.
              decorateCell={interactions.decorateCell}
            />
          )}
          </ColumnWindowBoundary>
        </div>
        {/* Status / aggregation bar — sibling of `.gf-table-wrapper`. Default-on;
            opt-out via `config.statusBar.enabled: false`. The Pro license gate
            for aggregation panels is reused from the aggregation engine — no new
            gate is registered by the bar. */}
        {config?.statusBar?.enabled !== false && (
          <StatusBar
            statusBarConfig={config?.statusBar}
            displayRowCount={displayRowCount}
            totalRowCount={rowCount}
            selectedRowCount={selectedDisplayRows.size}
            rangeSelection={rangeSelection}
            // Quick filter: an active quick-filter
            // query feeds the SAME `filterActive` boolean as the column-filter
            // tree, so a searching user sees "Filter active" and hears the
            // existing `FilterActiveIndicator` SR announce. No new string / SR
            // channel. `quickFilterActive` is true only when the primitive is
            // enabled and the trimmed query is non-empty.
            filterActive={
              isFilterActive(filterModel) ||
              (quickFilterEnabled && effectiveQuickFilterText.trim().length > 0)
            }
            sortColumnCount={sorting.length}
            columns={resolvedColumns}
            aggregationRows={table.getRowModel().rows}
            defaultLocale={config?.formatting?.defaultLocale}
            announce={announce}
          />
        )}
      </div>
    );

    // The reference `<QuickFilter />` component drives the grid via the
    // consumer-supplied `gridRef` prop; no provider wrap is
    // required around the rendered tree.
    // The editors' Ctrl/Cmd+Enter (commit into the selection) reaches the grid
    // through context, so the cell-prop plumbing in `useGridColumns` is untouched.
    return (
      <CommitToSelectionContext.Provider
        value={interactions.commitToSelection ?? null}
      >
        {gridTree}
      </CommitToSelectionContext.Provider>
    );
  }
);

GridForgeInner.displayName = 'GridForgeInner';

export const GridForge = forwardRef<GridRef, GridForgeProps>(
  (props, ref) => {
    const { config = {}, licenseKey: licenseKeyProp, ...rest } = props;
    const mergedConfig = {
      ...config,
      licenseKey: licenseKeyProp !== undefined ? licenseKeyProp : config.licenseKey,
    };

    // The grid-level boundary
    // is mounted on this outer `<GridForge>` component, *wrapping*
    // `<GridForgeInner>`. Mounting it inside `<GridForgeInner>`'s own return
    // JSX would not catch throws originating in `<GridForgeInner>`'s render
    // (including the `getCellValue` runtime guard at the top of its body),
    // because React aborts the render before the boundary's children mount.
    // Hoisting one level up to the parent component is the structural fix.
    //
    // The grid-level boundary cannot route an `announce(...)` here because
    // `useGridStatus` lives inside `<GridForgeInner>`, and on a grid-level
    // trip the status region itself unmounts along with its parent —
    // there's no live region to update. The session warn is the surviving
    // signal.
    const handleGridError = useCallback(
      (error: Error, _info: { scope: 'row' | 'grid'; rowIndex?: number }) => {
        warnRenderErrorOnce(error, 'render-error-grid');
      },
      []
    );
    // The Pro module's provider verifies the licence key; Community resolves the theme.
    const Provider = getGridModule()?.Provider ?? CommunityGridProvider;

    // Every grid starts outside a gridcell, so a grid rendered inside another
    // grid's `renderCell` (nested grid, popover portal) keeps its own cell roles and focus.
    return (
      <InsideGridcellContext.Provider value={false}>
        <Provider config={mergedConfig} theme={mergedConfig.theme}>
          <GridErrorBoundary
            scope="grid"
            onError={handleGridError}
            fallback={<GridErrorFallback />}
          >
            <GridForgeInner {...rest} config={mergedConfig} ref={ref} />
          </GridErrorBoundary>
        </Provider>
      </InsideGridcellContext.Provider>
    );
  }
);

GridForge.displayName = 'GridForge';
