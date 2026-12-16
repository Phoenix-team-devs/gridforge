import React from 'react';
import type { Table } from '@tanstack/react-table';
import type {
  GridColumn,
  GridEngineState,
  GridEngineCommands,
  GridConfig,
  UseGridLayoutResult,
  FilterExpression,
  GridDomRef,
} from '@gridforge/react-core';
import type { GridInteractionResult } from '../modules/gridModule';
import type { ResizeHandleProps } from '../features/columnResize/useColumnResize';
import { DivHeaderRows } from './DivHeaderRows';
import { PooledVirtualRowRenderer } from './PooledVirtualRowRenderer';
import type { PooledRendererApi } from './PooledVirtualRowRenderer';
import { NonVirtualRowRenderer } from './NonVirtualRowRenderer';
import type { GridAriaAttributes } from '../a11y/paneRows';

interface UnifiedScrollLayoutProps {
  // Scroll container
  scrollableRefCallback: (el: HTMLElement | null) => void;
  unifiedHeaderRef: React.Ref<HTMLDivElement>;
  unifiedScrollStyle: React.CSSProperties;
  /**
   * `role="grid"` and its attributes, on the scroll container that holds the header and body
   * rows, so the synthetic scroll bars (its siblings) stay outside the grid element.
   */
  gridAria: GridAriaAttributes;

  // Synthetic scrollbars — same overlay pattern as the pinned path.
  // Both are absolutely positioned inside .gf-table-wrapper (position:relative).
  syntheticVScrollRef?: React.Ref<HTMLDivElement>;
  /** Height of the synthetic vertical scrollbar's inner spacer (header + total body height). */
  scrollbarInnerHeight?: number;
  syntheticHScrollRef?: React.Ref<HTMLDivElement>;
  /** Total width of all columns — sets the h-scrollbar inner spacer so scroll range matches content. */
  scrollbarInnerWidth?: number;
  // Layout
  unifiedLayout: UseGridLayoutResult['unifiedLayout'];
  pinHeaderMode: 'none' | 'unified';
  // Header row props (forwarded to TableHeaderRows)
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
  checkboxColumnId: string;
  effectiveSelectionRow: 'none' | 'single' | 'multi';
  checkboxRowAnchorRef: React.MutableRefObject<number | null>;
  shiftCheckboxRowRangeActiveRef: React.MutableRefObject<boolean>;
  // Column reorder (optional — Basic, opt-in via `config.columnReorder.enabled`).
  getDragHandleProps?: (columnId: string) => {
    onPointerDown: (e: React.PointerEvent) => void;
    onClick: (e: React.MouseEvent) => void;
  };
  consumeTrailingClick?: (columnId: string) => boolean;
  onHeaderReorderKey?: (columnId: string, direction: 'left' | 'right') => boolean;
  // Path selector
  isVirtualized: boolean;
  // Virtualized body props (Path 2)
  totalRowSize: number;
  scrollContainerRef: GridDomRef<HTMLElement>;
  rowHeightPx: number;
  /** Per-row auto-height for wrapped content. See `NonVirtualRowRenderer`. */
  getRowHeightPx?: (rowIndex: number) => number | undefined;
  viewportHeight: number;
  /**
   * Full sticky-header height used by the virtualizer's `paddingStart` and the
   * row-hover pointer-Y math (includes the floating-filter row when present).
   */
  headerHeight: number;
  /**
   * Title-row-only height used to size the `.gf-unified-header-row` `<div>`.
   * Distinct from `headerHeight` because the inline floating-filter row, when
   * shown, lives as a sibling `<div>` inside the same `.gf-unified-header`
   * wrapper — using the full measured outer height for the title row would
   * cause a feedback loop where the title row keeps growing to absorb the
   * filter row's height each ResizeObserver tick. Set to the consumer's configured `config.virtualization.headerHeight`
   * (default 40) so the title row keeps a stable, intrinsic height while the
   * filter row sits below it in normal flow.
   */
  titleRowHeight: number;
  overscan: number;
  pinnedRowIndex: number | null;
  enableDynamicRowHeight: boolean | undefined;
  measureRowElement: (node: HTMLElement | null | undefined) => void;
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
  // Virtual-only renderer props
  onRowMouseEnter: (rowIndex: number) => void;
  onRowMouseLeave: (rowIndex: number) => void;
  onCellPointerEnter: (rowIndex: number, colId: string) => void;
  onCheckboxCellDragEnter?: (rowIndex: number, colIdx: number, e: React.MouseEvent) => void;
  onCellPointerLeave: (rowIndex: number, colId: string) => void;
  /** Clears `data-cell-pointer-hovered` from every cell in the container. Called by virtualized
   *  pool scroll handlers on pool advance. */
  clearAllCellPointerHovered: () => void;
  /** Parent-owned ref slot for the pool's imperative API (focus chrome). Path 2 only. */
  poolApiRef?: React.MutableRefObject<PooledRendererApi | null>;
  /** Per-row error-boundary onError handler. Forwarded to row renderers. */
  onRowError?: (error: Error, info: { scope: 'row' | 'grid'; rowIndex?: number }) => void;
  // ─── Column virtualization (Paths 2 and 3) ───
  // Header and body consume the same window values (`useColumnWindow`, called by
  // `<ColumnWindowBoundary>`) in the same render tick (lockstep contract). The Path A
  // header migration (table → div) covers BOTH Path 2 AND Path 3, and column-virt activates
  // on both by threshold.
  /** Start index (inclusive) of the natural scroll-driven column window. */
  columnWindowStart: number;
  /** End index (exclusive) of the natural scroll-driven column window. */
  columnWindowEnd: number;
  /** Leading spacer width in pixels (simple layout; zero in left-island case). */
  leftSpacerPx: number;
  /** Trailing spacer width in pixels (simple layout; zero in right-island case). */
  rightSpacerPx: number;
  /** Pinned-column index when out-of-window; `null` otherwise (in-window or no edit). */
  pinnedColumnIndex: number | null;
  /** Pinned-island cell width. Zero when no island. */
  pinIslandWidthPx: number;
  /** Mid spacer width (between island and natural window). Zero when no island. */
  midSpacerPx: number;
  /** Left-case island: spacer from 0 to start of pinned column. Zero otherwise. */
  leftSpacerBeforePinPx: number;
  /** Right-case island: spacer from end of pinned column to total width. Zero otherwise. */
  rightSpacerAfterPinPx: number;
  // ─── Shared-pool column-axis ──────────────────────
  /** Total slot count for the column-axis pool. */
  columnSlotCount?: number;
  /** Per-slot column-index map. */
  columnSlotAssignments?: ReadonlyArray<number>;
  /** Cumulative left offsets across all columns, length `columnCount + 1`. */
  cumulativeColumnLefts?: ReadonlyArray<number>;
  /** Register a row's DOM element with the column-window coordinator. */
  registerRowElement?: (key: number, el: HTMLElement | null) => () => void;
  // Advanced filtering — header-filter tree threaded down to `DivHeaderRows`.
  filterModel?: FilterExpression;
  onFilterTreeChange?: (next: FilterExpression) => void;
  // ─── Conditional formatting ───
  /** Per-row consumer class callback. Threaded into the center renderer. */
  getRowClass?: (row: any, rowIndex: number) => string | string[] | null | undefined;
  /** Per-cell consumer class callback. Threaded into the center renderer. */
  getCellClass?: (row: any, column: GridColumn<any>, value: unknown) => string | string[] | null | undefined;
  /** The module's per-cell decoration (`GridInteractionResult.decorateCell`), forwarded to every renderer. */
  decorateCell?: GridInteractionResult['decorateCell'];
}

export function UnifiedScrollLayout({
  scrollableRefCallback,
  unifiedHeaderRef,
  unifiedScrollStyle,
  gridAria,
  unifiedLayout,
  pinHeaderMode,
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
  checkboxColumnId,
  effectiveSelectionRow,
  checkboxRowAnchorRef,
  shiftCheckboxRowRangeActiveRef,
  getDragHandleProps,
  consumeTrailingClick,
  onHeaderReorderKey,
  isVirtualized,
  totalRowSize,
  scrollContainerRef,
  rowHeightPx,
  getRowHeightPx,
  viewportHeight,
  headerHeight,
  titleRowHeight,
  overscan,
  pinnedRowIndex,
  enableDynamicRowHeight,
  measureRowElement,
  globalColumnIndexById,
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
  syntheticVScrollRef,
  scrollbarInnerHeight,
  syntheticHScrollRef,
  scrollbarInnerWidth,
  poolApiRef,
  onRowError,
  columnWindowStart,
  columnWindowEnd,
  leftSpacerPx,
  rightSpacerPx,
  pinnedColumnIndex,
  pinIslandWidthPx,
  midSpacerPx,
  leftSpacerBeforePinPx,
  rightSpacerAfterPinPx,
  columnSlotCount,
  columnSlotAssignments,
  cumulativeColumnLefts,
  registerRowElement,
  filterModel,
  onFilterTreeChange,
  getRowClass,
  getCellClass,
  decorateCell,
}: UnifiedScrollLayoutProps) {
  const sharedRendererProps = {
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

  return (
    <>
    <div
      className="gf-unified-scroll gf-scrollable-section"
      ref={scrollableRefCallback}
      style={unifiedScrollStyle}
      {...gridAria}
    >
      <div
        ref={unifiedHeaderRef}
        className="gf-unified-header"
        style={{ width: `${unifiedLayout.totalWidth}px` }}
        role="rowgroup"
      >
        {/* Path A header migration:
            Paths 2+3 center header is a `<div class="gf-unified-header-row">` wrapping
            `DivHeaderRows`, replacing the prior `<table class="gf-virtualized-header">`.
            `pinHeaderMode` is consumed by the body sticky-pin code path; the unified
            header itself has no pinned bands on Paths 2+3 (those paths have no
            pinned columns by definition). */}
        <div
          className="gf-unified-header-row"
          style={{
            width: `${unifiedLayout.totalWidth}px`,
            // IMPORTANT: do NOT set an explicit height on the wrapper.
            // `DivHeaderRows` renders TWO sibling rows inside this wrapper —
            // the title `<div role="row">` and (optionally) the inline
            // `.gf-floating-filter-row`. Capping the wrapper at
            // `titleRowHeight` clipped / overflowed the floating-filter row.
            // The wrapper now
            // auto-sizes to its children; the title-row child is itself
            // pinned to `titleRowHeight` so it stays stable (no
            // ResizeObserver feedback loop with the outer measurement),
            // while the filter-row child sits beneath it in normal flow.
            // The outer `.gf-unified-header` `useElementSize` (Grid.tsx
            // `unifiedHeaderSize`) therefore measures the full sticky
            // height = title + filter, which is what `headerHeight` (used
            // by `paddingStart` on the virtualizer and the row-hover
            // pointer-Y math in `PooledVirtualRowRenderer`) needs.
          }}
        >
          <DivHeaderRows
            columnGroup={unifiedLayout.unifiedColumns}
            computedWidths={unifiedLayout.widths}
            titleRowHeight={titleRowHeight}
            columnWindowStart={columnWindowStart}
            columnWindowEnd={columnWindowEnd}
            leftSpacerPx={leftSpacerPx}
            rightSpacerPx={rightSpacerPx}
            pinnedColumnIndex={pinnedColumnIndex}
            pinIslandWidthPx={pinIslandWidthPx}
            midSpacerPx={midSpacerPx}
            leftSpacerBeforePinPx={leftSpacerBeforePinPx}
            rightSpacerAfterPinPx={rightSpacerAfterPinPx}
            columnSlotCount={columnSlotCount}
            columnSlotAssignments={columnSlotAssignments}
            cumulativeColumnLefts={cumulativeColumnLefts}
            registerRowElement={registerRowElement}
            {...sharedRendererProps}
          />
        </div>
      </div>
      {isVirtualized ? (
        <div
          className="gf-virtualized-body"
          role="rowgroup"
          style={{
            height: `${totalRowSize}px`,
            position: 'relative',
            width: `${unifiedLayout.totalWidth}px`,
          }}
        >
          <PooledVirtualRowRenderer
            side="center"
            columnGroup={unifiedLayout.unifiedColumns}
            sideWidths={unifiedLayout.widths}
            sideTotalWidth={unifiedLayout.totalWidth}
            scrollContainerRef={scrollContainerRef}
            rowHeight={rowHeightPx}
            viewportHeight={viewportHeight}
            headerHeight={headerHeight}
            overscan={overscan}
            pinnedRowIndex={pinnedRowIndex}
            enableDynamicRowHeight={enableDynamicRowHeight}
            measureRowElement={measureRowElement}
            table={table}
            rowsSnapshot={table.getRowModel().rows}
            globalColumnIndexById={globalColumnIndexById}
            config={config}
            engineState={engineState}
            engineCommands={engineCommands}
            effectiveSelectionRow={effectiveSelectionRow}
            checkboxColumnId={checkboxColumnId}
            checkboxRowAnchorRef={checkboxRowAnchorRef}
            shiftCheckboxRowRangeActiveRef={shiftCheckboxRowRangeActiveRef}
            isCellEditable={isCellEditable}
            onCellMouseDown={onCellMouseDown}
            onFocusCell={onFocusCell}
            onCellFocus={onCellFocus}
            onCellClick={onCellClick}
            onClearSelectionBeforeEdit={onClearSelectionBeforeEdit}
            onStartEdit={onStartEdit}
            getNextInteractionId={getNextInteractionId}
            onRowMouseEnter={onRowMouseEnter}
            onRowMouseLeave={onRowMouseLeave}
            onCellPointerEnter={onCellPointerEnter}
            onCheckboxCellDragEnter={onCheckboxCellDragEnter}
            onCellPointerLeave={onCellPointerLeave}
            clearAllCellPointerHovered={clearAllCellPointerHovered}
            poolApiRef={poolApiRef}
            onRowError={onRowError}
            columnWindowStart={columnWindowStart}
            columnWindowEnd={columnWindowEnd}
            leftSpacerPx={leftSpacerPx}
            rightSpacerPx={rightSpacerPx}
            pinnedColumnIndex={pinnedColumnIndex}
            pinIslandWidthPx={pinIslandWidthPx}
            midSpacerPx={midSpacerPx}
            leftSpacerBeforePinPx={leftSpacerBeforePinPx}
            rightSpacerAfterPinPx={rightSpacerAfterPinPx}
            columnSlotCount={columnSlotCount}
            columnSlotAssignments={columnSlotAssignments}
            cumulativeColumnLefts={cumulativeColumnLefts}
            registerRowElement={registerRowElement}
            getRowClass={getRowClass}
            getCellClass={getCellClass}
            decorateCell={decorateCell}
          />
        </div>
      ) : (
        <div
          className="gf-non-virtual-body"
          role="rowgroup"
          style={{ width: `${unifiedLayout.totalWidth}px` }}
        >
          <NonVirtualRowRenderer
            side="center"
            columnGroup={unifiedLayout.unifiedColumns}
            sideWidths={unifiedLayout.widths}
            sideTotalWidth={unifiedLayout.totalWidth}
            rowHeightPx={rowHeightPx}
            getRowHeightPx={getRowHeightPx}
            table={table}
            rowsSnapshot={table.getRowModel().rows}
            globalColumnIndexById={globalColumnIndexById}
            config={config}
            engineState={engineState}
            engineCommands={engineCommands}
            effectiveSelectionRow={effectiveSelectionRow}
            checkboxColumnId={checkboxColumnId}
            checkboxRowAnchorRef={checkboxRowAnchorRef}
            shiftCheckboxRowRangeActiveRef={shiftCheckboxRowRangeActiveRef}
            isCellEditable={isCellEditable}
            onCellMouseDown={onCellMouseDown}
            onFocusCell={onFocusCell}
            onCellFocus={onCellFocus}
            onCellClick={onCellClick}
            onClearSelectionBeforeEdit={onClearSelectionBeforeEdit}
            onStartEdit={onStartEdit}
            getNextInteractionId={getNextInteractionId}
            onRowMouseEnter={onRowMouseEnter}
            onRowMouseLeave={onRowMouseLeave}
            onCellPointerEnter={onCellPointerEnter}
            onCheckboxCellDragEnter={onCheckboxCellDragEnter}
            onCellPointerLeave={onCellPointerLeave}
            onRowError={onRowError}
            columnWindowStart={columnWindowStart}
            columnWindowEnd={columnWindowEnd}
            leftSpacerPx={leftSpacerPx}
            rightSpacerPx={rightSpacerPx}
            pinnedColumnIndex={pinnedColumnIndex}
            pinIslandWidthPx={pinIslandWidthPx}
            midSpacerPx={midSpacerPx}
            leftSpacerBeforePinPx={leftSpacerBeforePinPx}
            rightSpacerAfterPinPx={rightSpacerAfterPinPx}
            columnSlotCount={columnSlotCount}
            columnSlotAssignments={columnSlotAssignments}
            cumulativeColumnLefts={cumulativeColumnLefts}
            registerRowElement={registerRowElement}
            getRowClass={getRowClass}
            getCellClass={getCellClass}
            decorateCell={decorateCell}
          />
        </div>
      )}
    </div>
    {/* Synthetic vertical scrollbar — absolutely positioned at right edge of .gf-table-wrapper.
        Same pattern as the pinned path; inner div height sets scroll range. */}
    {/* Scrollable, so Chrome makes it a Tab stop; Tab belongs to the cells. */}
    {/* Outside the grid element (the scroll container above), as on the pinned path. A click
        focuses it (tabIndex -1, not a Tab stop) so an open editor blurs and saves; so it is not
        aria-hidden (a focused element cannot be hidden). */}
    <div ref={syntheticVScrollRef} className="gf-pane-vscrollbar" tabIndex={-1}>
      <div style={{ height: scrollbarInnerHeight ?? 0, width: 1 }} />
    </div>
    {/* Synthetic horizontal scrollbar — absolutely positioned at bottom of .gf-table-wrapper.
        left:0 / right:0 spans the full width (no pinned panes to skip). Inner div width sets scroll range. */}
    <div
      ref={syntheticHScrollRef}
      className="gf-pane-hscrollbar"
      tabIndex={-1}
      style={{ left: 0, right: 0 }}
    >
      <div style={{ width: scrollbarInnerWidth ?? 0, height: 1 }} />
    </div>
    </>
  );
}
