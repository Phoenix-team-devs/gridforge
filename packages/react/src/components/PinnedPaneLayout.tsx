import React from 'react';
import type { Table } from '@tanstack/react-table';
import type {
  GridColumn,
  GridEngineState,
  GridEngineCommands,
  GridConfig,
  UseGridLayoutResult,
  PinnedColumnsResult,
  FilterExpression,
  GridDomRef,
} from '@gridforge/react-core';
import type { GridInteractionResult } from '../modules/gridModule';
import type { ResizeHandleProps } from '../features/columnResize/useColumnResize';
import { PaneLayout } from './PaneLayout';
import { PaneHeader } from './PaneHeader';
import { TableHeaderRows } from './TableHeaderRows';
import { DivHeaderRows } from './DivHeaderRows';
import { columnIsActivated } from '../features/headerFilter';
import { PooledVirtualRowRenderer } from './PooledVirtualRowRenderer';
import type { PooledRendererApi } from './PooledVirtualRowRenderer';
import { NonVirtualRowRenderer } from './NonVirtualRowRenderer';
import { useSharedPoolCoordinator } from '../hooks/useSharedPoolCoordinator';
import { buildPaneRowLinks, type GridAriaAttributes } from '../a11y/paneRows';

interface PinnedPaneLayoutProps {
  /** true → Path 1 (virtual + pinned); false → Path 4 (non-virtual + pinned). */
  isVirtualized: boolean;

  // Pane container refs
  leftPaneRef: React.Ref<HTMLDivElement>;
  /** Callback ref for the center pane — Grid.tsx uses it for dual scrollableRef assignment. */
  centerPaneRefCallback: (el: HTMLDivElement | null) => void;
  rightPaneRef: React.Ref<HTMLDivElement>;
  leftBodyRef: React.Ref<HTMLDivElement>;
  rightBodyRef: React.Ref<HTMLDivElement>;
  syntheticVScrollRef: React.Ref<HTMLDivElement>;

  // Header refs (center has dual-assignment in Grid.tsx, passed as a callback)
  leftHeaderRef: React.Ref<HTMLDivElement>;
  /** Callback ref for the center header — Grid.tsx uses it for dual unifiedHeaderRef assignment. */
  centerHeaderRefCallback: (el: HTMLDivElement | null) => void;
  rightHeaderRef: React.Ref<HTMLDivElement>;

  // Layout
  pinnedColumnsResult: PinnedColumnsResult;
  pinnedGroupWidths: NonNullable<UseGridLayoutResult['pinnedGroupWidths']>;
  scrollbarInnerHeight: number;

  // Shared header row props (forwarded to TableHeaderRows / DivHeaderRows)
  table: Table<any>;
  config: GridConfig | undefined;
  renderHeader: ((props: any) => React.ReactNode) | undefined;
  resizeEnabled: boolean;
  autoSizeEnabled: boolean;
  getResizeHandleProps: (columnId: string, column: GridColumn<any>, index: number) => ResizeHandleProps;
  engineState: GridEngineState;
  engineCommands: GridEngineCommands;
  /** DISPLAY (post-filter/sort) row count — the domain the header select-all
   *  checkbox operates on. */
  displayRowCount: number;
  /** Count of currently-selected rows that are visible under the active filter. */
  selectedVisibleCount: number;
  unifiedLayout: UseGridLayoutResult['unifiedLayout'];
  checkboxColumnId: string;
  effectiveSelectionRow: 'none' | 'single' | 'multi';
  checkboxRowAnchorRef: React.MutableRefObject<number | null>;
  shiftCheckboxRowRangeActiveRef: React.MutableRefObject<boolean>;

  // Column reorder (optional — Basic, opt-in via `config.columnReorder.enabled`).
  // When undefined, headers operate as today (no drag handlers).
  getDragHandleProps?: (columnId: string) => {
    onPointerDown: (e: React.PointerEvent) => void;
    onClick: (e: React.MouseEvent) => void;
  };
  consumeTrailingClick?: (columnId: string) => boolean;
  onHeaderReorderKey?: (columnId: string, direction: 'left' | 'right') => boolean;

  // Advanced filtering — header-filter tree threaded down to per-pane
  // `TableHeaderRows` / `DivHeaderRows`.
  filterModel?: FilterExpression;
  onFilterTreeChange?: (next: FilterExpression) => void;

  // Common renderer props
  globalColumnIndexById: Map<string, number>;
  isCellEditable: ((rowIndex: number, columnId: string, rowRef?: any) => boolean) | undefined;
  onCellMouseDown: (rowIndex: number, columnId: string, globalColIdx: number, e: React.MouseEvent) => void;
  onFocusCell: (rowIndex: number, columnId: string, globalColIdx: number, event?: React.MouseEvent) => void;
  onCellFocus: (rowIndex: number, columnId: string, globalColIdx: number, event?: React.MouseEvent | React.FocusEvent) => void;
  onCellClick: (rowIndex: number, columnId: string, globalColIdx: number, e?: React.MouseEvent) => void;
  onClearSelectionBeforeEdit: () => void;
  onStartEdit: (rowIndex: number, columnId: string, interactionId?: number) => void;
  getNextInteractionId: () => number;

  // Virtual path (Path 1)
  totalRowSize: number;
  virtualHeaderHeight: number | undefined;
  enableDynamicRowHeight: boolean | undefined;
  measureRowElement: (node: HTMLElement | null | undefined) => void;
  onRowMouseEnter: (rowIndex: number) => void;
  onRowMouseLeave: (rowIndex: number) => void;
  onCellPointerEnter: (rowIndex: number, colId: string) => void;
  onCheckboxCellDragEnter?: (rowIndex: number, colIdx: number, e: React.MouseEvent) => void;
  onCellPointerLeave: (rowIndex: number, colId: string) => void;
  /** Clears `data-cell-pointer-hovered` from every cell in the container. Called by the
   *  shared pool coordinator's scroll handler on pool advance. */
  clearAllCellPointerHovered: () => void;

  // Shared pool inputs (Path 1 only — passed through to useSharedPoolCoordinator).
  scrollContainerRef: GridDomRef<HTMLElement>;
  /** Fallback viewport height for the very first render before the coordinator's own ResizeObserver fires. */
  viewportHeightFallback: number;
  overscan: number;
  pinnedRowIndex: number | null;
  cellSelectionMode: 'none' | 'single' | 'multi';
  /** Aggregate pool API ref — coordinator populates current.applyFocus; Grid.tsx consumes it on focusVersion change. */
  poolApiRef?: React.MutableRefObject<PooledRendererApi | null>;
  /** Per-row error-boundary onError handler. Forwarded to row renderers across panes. */
  onRowError?: (error: Error, info: { scope: 'row' | 'grid'; rowIndex?: number }) => void;

  // Non-virtual path (Path 4)
  rowHeightPx: number;
  /**
   * Per-row auto-height for wrapped content. Shared by all three panes: the
   * resolver measures container-wide and max-merges per row index, so every pane receives
   * the same height for a given row and the panes cannot desync.
   */
  getRowHeightPx?: (rowIndex: number) => number | undefined;

  /** Measured title-row height for wrapped headers; falls back to the configured header height. */
  titleRowHeight?: number;
  /** Path 4 only: explicit pane-row height to bound pane borders to content height.
   *  Passed through to PaneLayout. Omitted for Path 1 (virtual). */
  paneRowHeight?: number;

  /** Ref for the synthetic horizontal scrollbar. Passed through to PaneLayout. */
  syntheticHScrollRef?: React.Ref<HTMLDivElement>;
  /** Total width of center pane content columns. Passed through to PaneLayout. */
  scrollbarInnerWidth?: number;

  // ─── Column virtualization (Paths 1 + 4) ──
  // These props are wired ONLY to the CENTER body renderer instance (whether
  // Path 1's `<PooledVirtualRowRenderer>` or Path 4's `<NonVirtualRowRenderer>`).
  // The pinned-left and pinned-right instances continue to render their full
  // column subsets directly (no slot-pool wrapping): pinned-side
  // column counts are typically small (1-5); virtualization overhead would
  // exceed the benefit.
  /** Center-pane slot count; when undefined the center renderer falls back to
   *  direct iteration (no virt). */
  columnSlotCount?: number;
  /** Center-pane per-slot column-index map (indices into the scrollable subset). */
  columnSlotAssignments?: ReadonlyArray<number>;
  /** Center-pane-relative cumulative left offsets (length = scrollable.length + 1). */
  cumulativeColumnLefts?: ReadonlyArray<number>;
  /** Center-pane row-element registry for the column-window coordinator's
   *  imperative `applyColumnTransforms` sweep. */
  registerRowElement?: (key: number, el: HTMLElement | null) => () => void;

  // ─── Conditional formatting ───
  /** Per-row consumer class callback. Threaded into every per-pane renderer. */
  getRowClass?: (row: any, rowIndex: number) => string | string[] | null | undefined;
  /** Per-cell consumer class callback. Threaded into every per-pane renderer. */
  getCellClass?: (row: any, column: GridColumn<any>, value: unknown) => string | string[] | null | undefined;
  /** The module's per-cell decoration (`GridInteractionResult.decorateCell`), forwarded to every renderer. */
  decorateCell?: GridInteractionResult['decorateCell'];

  /** `role="grid"` and its attributes, placed on the owner pane by PaneLayout (a11y/paneRows). */
  gridAria: GridAriaAttributes;
  /** Grid-unique prefix for the pane row ids that `aria-owns` points at. */
  rowIdPrefix: string;
}

export function PinnedPaneLayout({
  isVirtualized,
  leftPaneRef,
  centerPaneRefCallback,
  rightPaneRef,
  leftBodyRef,
  rightBodyRef,
  syntheticVScrollRef,
  leftHeaderRef,
  centerHeaderRefCallback,
  rightHeaderRef,
  pinnedColumnsResult,
  pinnedGroupWidths,
  scrollbarInnerHeight,
  table,
  config,
  renderHeader,
  resizeEnabled,
  autoSizeEnabled,
  getResizeHandleProps,
  engineState,
  engineCommands,
  displayRowCount,
  selectedVisibleCount,
  unifiedLayout,
  checkboxColumnId,
  effectiveSelectionRow,
  checkboxRowAnchorRef,
  shiftCheckboxRowRangeActiveRef,
  getDragHandleProps,
  consumeTrailingClick,
  onHeaderReorderKey,
  globalColumnIndexById,
  isCellEditable,
  onCellMouseDown,
  onFocusCell,
  onCellFocus,
  onCellClick,
  onClearSelectionBeforeEdit,
  onStartEdit,
  getNextInteractionId,
  totalRowSize,
  virtualHeaderHeight,
  enableDynamicRowHeight,
  measureRowElement,
  onRowMouseEnter,
  onRowMouseLeave,
  onCellPointerEnter,
  onCheckboxCellDragEnter,
  onCellPointerLeave,
  clearAllCellPointerHovered,
  rowHeightPx,
  getRowHeightPx,
  titleRowHeight,
  paneRowHeight,
  syntheticHScrollRef,
  scrollbarInnerWidth,
  scrollContainerRef,
  viewportHeightFallback,
  overscan,
  pinnedRowIndex,
  cellSelectionMode,
  poolApiRef,
  onRowError,
  columnSlotCount,
  columnSlotAssignments,
  cumulativeColumnLefts,
  registerRowElement,
  filterModel,
  onFilterTreeChange,
  getRowClass,
  getCellClass,
  decorateCell,
  gridAria,
  rowIdPrefix,
}: PinnedPaneLayoutProps) {
  // Shared pool — single useVirtualRowPool invocation drives all three pane renderers below.
  // Always called (even when isVirtualized=false) for Rules-of-Hooks compliance; rowCount=0
  // makes it produce an empty pool that no renderer consumes in non-virt mode.
  const sharedPool = useSharedPoolCoordinator({
    rowCount: isVirtualized ? table.getRowModel().rows.length : 0,
    rowHeight: rowHeightPx,
    viewportHeightFallback,
    headerHeight: virtualHeaderHeight ?? 0,
    overscan,
    pinnedRowIndex,
    engineState,
    engineCommands,
    cellSelectionMode,
    scrollContainerRef,
    leftPaneBodyRef: leftBodyRef as React.RefObject<HTMLElement | HTMLDivElement | null>,
    rightPaneBodyRef: rightBodyRef as React.RefObject<HTMLElement | HTMLDivElement | null>,
    poolApiRef,
    clearAllCellPointerHovered,
  });
  // The inline filter row is shown per grid, not per pane. A pane with no
  // activated column still renders the row (empty cells), matching the unified path.
  const leftHeaderColumns = pinnedColumnsResult.pinnedLeft.columns;
  const centreHeaderColumns = pinnedColumnsResult.scrollable.columns;
  const rightHeaderColumns = pinnedColumnsResult.pinnedRight.columns;
  const inlineFilterRowActive = React.useMemo(
    () =>
      leftHeaderColumns.some(columnIsActivated) ||
      centreHeaderColumns.some(columnIsActivated) ||
      rightHeaderColumns.some(columnIsActivated),
    [leftHeaderColumns, centreHeaderColumns, rightHeaderColumns]
  );
  // One accessible row per logical row across the panes (a11y/paneRows). The pane presence
  // test matches PaneLayout's (`totalWidth > 0`).
  const hasLeftPane = pinnedGroupWidths.left.totalWidth > 0;
  const hasRightPane = pinnedGroupWidths.right.totalWidth > 0;
  const paneRowLinks = React.useMemo(
    () => buildPaneRowLinks(rowIdPrefix, hasLeftPane, hasRightPane),
    [rowIdPrefix, hasLeftPane, hasRightPane]
  );
  const sharedHeaderRowProps = {
    inlineFilterRowActive,
    // Measured header height for wrapped header text. The div header path lays
    // its cells out in absolute slot wrappers, exactly like the body, so the row cannot size
    // to its content — the height has to be written on, not left to CSS.
    titleRowHeight,
    table,
    config,
    renderHeader,
    resizeEnabled,
    autoSizeEnabled,
    getResizeHandleProps,
    engineCommands,
    displayRowCount,
    selectedVisibleCount,
    unifiedLayout,
    checkboxColumnId,
    effectiveSelectionRow,
    checkboxRowAnchorRef,
    shiftCheckboxRowRangeActiveRef,
    getDragHandleProps,
    consumeTrailingClick,
    onHeaderReorderKey,
    filterModel,
    onFilterTreeChange,
  };

  const sharedRendererProps = {
    table,
    rowsSnapshot: table.getRowModel().rows,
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
    // Conditional formatting: thread the consumer callbacks into
    // every per-pane renderer. Identity flows through unchanged
    // so each renderer's React.memo comparator sees stable references.
    getRowClass,
    getCellClass,
    // The module's per-cell decoration, identity passed through.
    decorateCell,
  };

  const nonVirtualRowCount = isVirtualized ? 0 : table.getRowModel().rows.length;

  return (
    <PaneLayout
      leftTotalWidth={pinnedGroupWidths.left.totalWidth}
      rightTotalWidth={pinnedGroupWidths.right.totalWidth}
      leftPaneRef={leftPaneRef}
      leftHeader={
        <PaneHeader
          headerRef={leftHeaderRef}
          columns={pinnedColumnsResult.pinnedLeft.columns}
          widths={pinnedGroupWidths.left.widths}
          totalWidth={pinnedGroupWidths.left.totalWidth}
          titleRowHeight={titleRowHeight}
          headerContent={
            <TableHeaderRows
              ariaRowLink={paneRowLinks?.left}
              columnGroup={pinnedColumnsResult.pinnedLeft.columns}
              computedWidths={pinnedGroupWidths.left.widths}
              pinMode="none"
              stickyTop={true}
              {...sharedHeaderRowProps}
            />
          }
        />
      }
      leftBodyRef={leftBodyRef}
      leftBodyClassName={isVirtualized ? 'gf-virtualized-body' : ''}
      leftBodyStyle={
        isVirtualized
          ? {
              height: `${totalRowSize}px`,
              flex: 'none', // flex-basis:auto so height:totalRowSize governs layout
              position: 'relative',
              width: `${pinnedGroupWidths.left.totalWidth}px`,
            }
          : {
              height: `${nonVirtualRowCount * rowHeightPx}px`,
              // flex-basis:auto so height governs layout; flex:1 1 0% would shrink the body
              // to viewport height and the -scrollTop translate moves the clip box off-pane.
              // Clip is now exact, so non-uniform row heights (pre-existing gap) would clip.
              flex: 'none',
              width: `${pinnedGroupWidths.left.totalWidth}px`,
              overflow: 'hidden',
            }
      }
      leftBody={
        isVirtualized ? (
          <PooledVirtualRowRenderer
            side="left"
            ariaRowLink={paneRowLinks?.left}
            columnGroup={pinnedColumnsResult.pinnedLeft.columns}
            sideWidths={pinnedGroupWidths.left.widths}
            sideTotalWidth={pinnedGroupWidths.left.totalWidth}
            scrollContainerRef={scrollContainerRef}
            rowHeight={rowHeightPx}
            viewportHeight={viewportHeightFallback}
            headerHeight={virtualHeaderHeight ?? 0}
            overscan={overscan}
            pinnedRowIndex={pinnedRowIndex}
            enableDynamicRowHeight={enableDynamicRowHeight}
            measureRowElement={measureRowElement}
            externalSlotAssignments={sharedPool.slotAssignments}
            externalSlotCount={sharedPool.slotCount}
            paneApiRef={sharedPool.leftPaneApiRef}
            onRowMouseEnter={onRowMouseEnter}
            onRowMouseLeave={onRowMouseLeave}
            onCellPointerEnter={onCellPointerEnter}
            onCheckboxCellDragEnter={onCheckboxCellDragEnter}
            onCellPointerLeave={onCellPointerLeave}
            clearAllCellPointerHovered={clearAllCellPointerHovered}
            onRowError={onRowError}
            {...sharedRendererProps}
          />
        ) : (
          <NonVirtualRowRenderer
            side="left"
            ariaRowLink={paneRowLinks?.left}
            columnGroup={pinnedColumnsResult.pinnedLeft.columns}
            sideWidths={pinnedGroupWidths.left.widths}
            sideTotalWidth={pinnedGroupWidths.left.totalWidth}
            rowHeightPx={rowHeightPx}
            getRowHeightPx={getRowHeightPx}
            onRowMouseEnter={onRowMouseEnter}
            onRowMouseLeave={onRowMouseLeave}
            onCellPointerEnter={onCellPointerEnter}
            onCheckboxCellDragEnter={onCheckboxCellDragEnter}
            onCellPointerLeave={onCellPointerLeave}
            onRowError={onRowError}
            {...sharedRendererProps}
          />
        )
      }
      centerPaneRef={centerPaneRefCallback}
      centerHeader={
        <PaneHeader
          headerRef={centerHeaderRefCallback}
          columns={pinnedColumnsResult.scrollable.columns}
          widths={pinnedGroupWidths.center.widths}
          totalWidth={pinnedGroupWidths.center.totalWidth}
          titleRowHeight={titleRowHeight}
          headerContent={
            <DivHeaderRows
              ariaRowLink={paneRowLinks?.center}
              columnGroup={pinnedColumnsResult.scrollable.columns}
              computedWidths={pinnedGroupWidths.center.widths}
              // Column virtualization — CENTER pane header only, mirroring the center
              // BODY wiring below. Without these the header falls back to
              // DivHeaderRows' degenerate full window and renders every scrollable
              // column while the body renders ~13, putting headers above unrelated
              // data. `leftSpacerPx`/`rightSpacerPx` are deliberately not passed:
              // DivHeaderRows ignores them (`_leftSpacerPx`) and positions slots with
              // `translateX` off `cumulativeColumnLefts`. The pinned-left/right pane
              // headers keep rendering their full subsets directly.
              columnSlotCount={columnSlotCount}
              columnSlotAssignments={columnSlotAssignments}
              cumulativeColumnLefts={cumulativeColumnLefts}
              registerRowElement={registerRowElement}
              {...sharedHeaderRowProps}
            />
          }
          variant="flex"
        />
      }
      centerBodyClassName={isVirtualized ? 'gf-virtualized-body' : ''}
      centerBodyStyle={
        isVirtualized
          ? {
              height: `${totalRowSize}px`,
              flex: 'none', // flex-basis:auto so height:totalRowSize governs layout
              position: 'relative',
              width: `${pinnedGroupWidths.center.totalWidth}px`,
            }
          : { width: `${pinnedGroupWidths.center.totalWidth}px` }
      }
      centerBody={
        isVirtualized ? (
          <PooledVirtualRowRenderer
            side="center"
            ariaRowLink={paneRowLinks?.center}
            columnGroup={pinnedColumnsResult.scrollable.columns}
            sideWidths={pinnedGroupWidths.center.widths}
            sideTotalWidth={pinnedGroupWidths.center.totalWidth}
            scrollContainerRef={scrollContainerRef}
            rowHeight={rowHeightPx}
            viewportHeight={viewportHeightFallback}
            headerHeight={virtualHeaderHeight ?? 0}
            overscan={overscan}
            pinnedRowIndex={pinnedRowIndex}
            enableDynamicRowHeight={enableDynamicRowHeight}
            measureRowElement={measureRowElement}
            externalSlotAssignments={sharedPool.slotAssignments}
            externalSlotCount={sharedPool.slotCount}
            paneApiRef={sharedPool.centerPaneApiRef}
            onRowMouseEnter={onRowMouseEnter}
            onRowMouseLeave={onRowMouseLeave}
            onCellPointerEnter={onCellPointerEnter}
            onCheckboxCellDragEnter={onCheckboxCellDragEnter}
            onCellPointerLeave={onCellPointerLeave}
            clearAllCellPointerHovered={clearAllCellPointerHovered}
            onRowError={onRowError}
            // Column virtualization (Path 1) — slot-pool props for the CENTER
            // pane only. Pinned-left and pinned-right instances DO NOT receive these props
            // (fallback to direct iteration). Mirrors the Path 4 wiring below.
            // The row-pool slot index (the composedRowRef's `slotIndex`) is the
            // registry key for the column-window coordinator — stable within
            // the row pool, distinct across slots. The shared pool
            // guarantees the slot DOM does not unmount on horizontal scroll;
            // the dual-axis pin-island intersection naturally renders because
            // the row pool keeps the edited row's slot mounted while the
            // column pool keeps the edited column's slot in each rendered
            // row's slot pool.
            columnSlotCount={columnSlotCount}
            columnSlotAssignments={columnSlotAssignments}
            cumulativeColumnLefts={cumulativeColumnLefts}
            registerRowElement={registerRowElement}
            {...sharedRendererProps}
          />
        ) : (
          <NonVirtualRowRenderer
            side="center"
            ariaRowLink={paneRowLinks?.center}
            columnGroup={pinnedColumnsResult.scrollable.columns}
            sideWidths={pinnedGroupWidths.center.widths}
            sideTotalWidth={pinnedGroupWidths.center.totalWidth}
            rowHeightPx={rowHeightPx}
            getRowHeightPx={getRowHeightPx}
            onRowMouseEnter={onRowMouseEnter}
            onRowMouseLeave={onRowMouseLeave}
            onCellPointerEnter={onCellPointerEnter}
            onCheckboxCellDragEnter={onCheckboxCellDragEnter}
            onCellPointerLeave={onCellPointerLeave}
            onRowError={onRowError}
            // Column virtualization (Path 4) — slot-pool props for the CENTER
            // pane only. Pinned-left and pinned-right instances DO NOT receive these props
            // (fallback to direct iteration). The hook is upstream-aware that
            // its `columnIdToIndex` works against the scrollable subset, so the
            // slot assignments here index into `pinnedColumnsResult.scrollable.columns`.
            // When column-virt is disabled or threshold not met, the hook
            // returns `slotCount` covering the full scrollable subset (degenerate
            // full-window output) — but byte-identical rendering to pre-v1
            // requires the fallback path, not a "full-window slot pool". The
            // gate below mirrors the activation-only wiring: only pass the
            // column-virt props when the master switch is on AND the threshold
            // is met. The center renderer's `useSlotPool` check then routes
            // correctly.
            columnSlotCount={columnSlotCount}
            columnSlotAssignments={columnSlotAssignments}
            cumulativeColumnLefts={cumulativeColumnLefts}
            registerRowElement={registerRowElement}
            {...sharedRendererProps}
          />
        )
      }
      rightPaneRef={rightPaneRef}
      rightHeader={
        <PaneHeader
          headerRef={rightHeaderRef}
          columns={pinnedColumnsResult.pinnedRight.columns}
          widths={pinnedGroupWidths.right.widths}
          totalWidth={pinnedGroupWidths.right.totalWidth}
          titleRowHeight={titleRowHeight}
          headerContent={
            <TableHeaderRows
              ariaRowLink={paneRowLinks?.right}
              columnGroup={pinnedColumnsResult.pinnedRight.columns}
              computedWidths={pinnedGroupWidths.right.widths}
              pinMode="none"
              stickyTop={true}
              {...sharedHeaderRowProps}
            />
          }
        />
      }
      rightBodyRef={rightBodyRef}
      rightBodyClassName={isVirtualized ? 'gf-virtualized-body' : ''}
      rightBodyStyle={
        isVirtualized
          ? {
              height: `${totalRowSize}px`,
              flex: 'none', // flex-basis:auto so height:totalRowSize governs layout
              position: 'relative',
              width: `${pinnedGroupWidths.right.totalWidth}px`,
            }
          : {
              height: `${nonVirtualRowCount * rowHeightPx}px`,
              // flex-basis:auto so height governs layout; flex:1 1 0% would shrink the body
              // to viewport height and the -scrollTop translate moves the clip box off-pane.
              // Clip is now exact, so non-uniform row heights (pre-existing gap) would clip.
              flex: 'none',
              width: `${pinnedGroupWidths.right.totalWidth}px`,
              overflow: 'hidden',
            }
      }
      rightBody={
        isVirtualized ? (
          <PooledVirtualRowRenderer
            side="right"
            ariaRowLink={paneRowLinks?.right}
            columnGroup={pinnedColumnsResult.pinnedRight.columns}
            sideWidths={pinnedGroupWidths.right.widths}
            sideTotalWidth={pinnedGroupWidths.right.totalWidth}
            scrollContainerRef={scrollContainerRef}
            rowHeight={rowHeightPx}
            viewportHeight={viewportHeightFallback}
            headerHeight={virtualHeaderHeight ?? 0}
            overscan={overscan}
            pinnedRowIndex={pinnedRowIndex}
            enableDynamicRowHeight={enableDynamicRowHeight}
            measureRowElement={measureRowElement}
            externalSlotAssignments={sharedPool.slotAssignments}
            externalSlotCount={sharedPool.slotCount}
            paneApiRef={sharedPool.rightPaneApiRef}
            onRowMouseEnter={onRowMouseEnter}
            onRowMouseLeave={onRowMouseLeave}
            onCellPointerEnter={onCellPointerEnter}
            onCheckboxCellDragEnter={onCheckboxCellDragEnter}
            onCellPointerLeave={onCellPointerLeave}
            clearAllCellPointerHovered={clearAllCellPointerHovered}
            onRowError={onRowError}
            {...sharedRendererProps}
          />
        ) : (
          <NonVirtualRowRenderer
            side="right"
            ariaRowLink={paneRowLinks?.right}
            columnGroup={pinnedColumnsResult.pinnedRight.columns}
            sideWidths={pinnedGroupWidths.right.widths}
            sideTotalWidth={pinnedGroupWidths.right.totalWidth}
            rowHeightPx={rowHeightPx}
            getRowHeightPx={getRowHeightPx}
            onRowMouseEnter={onRowMouseEnter}
            onRowMouseLeave={onRowMouseLeave}
            onCellPointerEnter={onCellPointerEnter}
            onCheckboxCellDragEnter={onCheckboxCellDragEnter}
            onCellPointerLeave={onCellPointerLeave}
            onRowError={onRowError}
            {...sharedRendererProps}
          />
        )
      }
      syntheticVScrollRef={syntheticVScrollRef}
      scrollbarInnerHeight={scrollbarInnerHeight}
      paneRowHeight={paneRowHeight}
      syntheticHScrollRef={syntheticHScrollRef}
      scrollbarInnerWidth={scrollbarInnerWidth}
      gridAria={gridAria}
    />
  );
}
