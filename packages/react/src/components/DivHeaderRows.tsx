import React, { useRef, useState } from 'react';
import type { Table } from '@gridforge/react-core';
import { PLUGIN_HEADER_RENDERER } from '@gridforge/react-core';
import { flexRender } from '@gridforge/react-core/table/flexRender';
import type {
  GridColumn,
  GridEngineCommands,
  GridConfig,
  FilterExpression,
} from '@gridforge/react-core';
import { getColumnId, getColumnIdsFromGroup, resolveEffectiveTextOverflow } from '@gridforge/react-core';
import type { ColumnWidthMap } from '@gridforge/core';
import { gridMessages } from '../a11y/gridMessages';
import type { ResizeHandleProps } from '../features/columnResize/useColumnResize';
import {
  FunnelIcon,
  HeaderFilterPopover,
  HeaderFilterInlineCellContent,
  findFirstLeafForColumn,
  columnIsActivated,
} from '../features/headerFilter';
import { paneRowAttrs, type PaneRowLink } from '../a11y/paneRows';

interface DivHeaderRowsProps {
  columnGroup: GridColumn<any>[];
  computedWidths: ColumnWidthMap;
  table: Table<any>;
  config: GridConfig | undefined;
  renderHeader: ((props: any) => React.ReactNode) | undefined;
  resizeEnabled: boolean;
  autoSizeEnabled: boolean;
  getResizeHandleProps: (columnId: string, column: GridColumn<any>, index: number) => ResizeHandleProps;
  engineCommands: GridEngineCommands;
  /** DISPLAY (post-filter/sort) row count. The select-all checkbox's domain is
   *  what the user can currently see — comparing against the RAW total is what
   *  made the checkbox unreachable-checked under a filter. */
  displayRowCount: number;
  /** Selected rows that are visible under the active filter. Derived from the
   *  same `selectedDisplayRows` projection the status bar and the clipboard use,
   *  so all three read one number derived one way. */
  selectedVisibleCount: number;
  checkboxColumnId: string;
  effectiveSelectionRow: 'none' | 'single' | 'multi';
  checkboxRowAnchorRef: React.MutableRefObject<number | null>;
  shiftCheckboxRowRangeActiveRef: React.MutableRefObject<boolean>;
  /** Column-reorder drag handlers — wired only when `config.columnReorder.enabled === true`. */
  getDragHandleProps?: (columnId: string) => {
    onPointerDown: (e: React.PointerEvent) => void;
    onClick: (e: React.MouseEvent) => void;
  };
  /** Consumes the trailing synthesized click after a drag commit so sort does not also fire. */
  consumeTrailingClick?: (columnId: string) => boolean;
  /** `Ctrl+Shift+Left/Right` on a focused header — returns true when a move was committed. */
  onHeaderReorderKey?: (columnId: string, direction: 'left' | 'right') => boolean;
  // unifiedLayout is accepted to keep the props shape parallel with TableHeaderRows
  // (so `sharedHeaderRowProps` can be spread into both without extra plumbing).
  unifiedLayout?: unknown;
  // ─── Column virtualization ───
  // Header iterates the same column window as the body so header + body stay in
  // lockstep. When defaults (full window) are passed, the iteration covers every
  // column and spacers are zero — observable behavior is unchanged from pre-v1.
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
  // ─── Shared-pool column-axis ───────────────────────
  // Header iterates a stable slot pool just like the body so the
  // `applyColumnTransforms` writer drives both in lockstep. The header row's
  // DOM element is registered with the column-window coordinator (using a
  // negative sentinel key to distinguish from body-row registrations) so the
  // imperative transform writer iterates header slots alongside body slots.
  /**
   * Total slot count for the column-axis pool. Should equal the body's
   * `columnSlotCount` in the same render tick (lockstep).
   */
  columnSlotCount?: number;
  /** Per-slot column-index map (slotIdx → columnIndex, -1 = unused). */
  columnSlotAssignments?: ReadonlyArray<number>;
  /** Cumulative left offsets, length `columnCount + 1`. */
  cumulativeColumnLefts?: ReadonlyArray<number>;
  /**
   * Register the header row DOM element with the column-window coordinator.
   * The negative sentinel `-1` is the canonical header key; multi-header-row
   * setups append further negatives (`-2`, `-3`, ...) to disambiguate.
   */
  registerRowElement?: (key: number, el: HTMLElement | null) => () => void;
  /**
   * Current header-filter expression tree.
   * Omitted when no header-filter UI is rendered.
   */
  filterModel?: FilterExpression;
  /**
   * Writer for the filter tree.
   */
  onFilterTreeChange?: (next: FilterExpression) => void;
  /**
   * Pixel height of the title (column-name) row. The outer `.gf-unified-header-row` wrapper
   * auto-sizes to its children — the title row + the optional inline
   * floating-filter row. The title row must therefore carry an explicit
   * height so the shared-pool slot wrappers (which use
   * `position: absolute; height: 100%`) render at the configured 40px
   * (or consumer override). The default `40` mirrors
   * `DEFAULT_HEADER_HEIGHT` used elsewhere when no override is passed.
   */
  titleRowHeight?: number;
  /**
   * Grid-level "any column is activated for the inline filter row".
   * Set by `PinnedPaneLayout` so every pane renders the row when any pane has an
   * activated column; replaces this pane's own check. Absent on the unified path.
   */
  inlineFilterRowActive?: boolean;
  /**
   * On the pinned layout, links this pane's header rows to the other panes' (one accessible
   * header row per level, a11y/paneRows). Absent on the unified path.
   */
  ariaRowLink?: PaneRowLink;
}

export function DivHeaderRows({
  columnGroup,
  computedWidths,
  table,
  config,
  renderHeader,
  resizeEnabled,
  autoSizeEnabled,
  getResizeHandleProps,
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
  filterModel,
  onFilterTreeChange,
  titleRowHeight = 40,
  inlineFilterRowActive,
  ariaRowLink,
}: DivHeaderRowsProps): React.ReactElement | null {
  const columnIds = getColumnIdsFromGroup(columnGroup);
  // Header-filter layout dispatch.
  const headerFilterMasterEnabled =
    (config as any)?.headerFilter?.enabled !== false;
  const headerFilterLayout: 'popover' | 'inline' | 'both' =
    ((config as any)?.headerFilter?.layout as 'popover' | 'inline' | 'both') ??
    'inline';
  const showPopoverTrigger =
    headerFilterMasterEnabled &&
    (headerFilterLayout === 'popover' || headerFilterLayout === 'both');
  const showInlineRow =
    headerFilterMasterEnabled &&
    (headerFilterLayout === 'inline' || headerFilterLayout === 'both') &&
    filterModel != null &&
    onFilterTreeChange != null &&
    (inlineFilterRowActive ?? columnGroup.some(columnIsActivated));
  const globalDefaultCaseSensitive: boolean =
    (config as any)?.headerFilter?.defaultCaseSensitive === true;
  // Picker display format derives from the same
  // `config.formatting.defaultLocale` the cell formatter consumes.
  const formattingDefaultLocale: string | undefined =
    (config as any)?.formatting?.defaultLocale ?? undefined;
  // Grid-level commit-cadence default; per-column override resolved in
  // `HeaderFilterCell`.
  const headerFilterCommitMode = (config as any)?.headerFilter?.commitMode as
    | 'live'
    | 'blur'
    | undefined;
  // Grid always passes `onHeaderReorderKey` (it no-ops when reorder is
  // off), so its presence says nothing. Gate it on the master switch — a header is
  // a Tab stop, with a key handler, only when a key there does something.
  const onReorderKey =
    config?.columnReorder?.enabled === true ? onHeaderReorderKey : undefined;
  // Per-column trigger refs for the popover surface.
  const triggerRefsMap = useRef<
    Map<string, React.MutableRefObject<HTMLButtonElement | null>>
  >(new Map());
  function getTriggerRef(
    cid: string
  ): React.MutableRefObject<HTMLButtonElement | null> {
    let ref = triggerRefsMap.current.get(cid);
    if (!ref) {
      ref = { current: null };
      triggerRefsMap.current.set(cid, ref);
    }
    return ref;
  }
  const [openPopoverColumnId, setOpenPopoverColumnId] = useState<string | null>(
    null
  );
  // Effective window — when callers don't pass the column-virtualization props,
  // the window covers every column (degenerate full window) so behavior matches
  // pre-virtualization.
  const winStart = columnWindowStart ?? 0;
  const winEnd = columnWindowEnd ?? columnIds.length;

  // Shared-pool column-axis. Build slot data locally when caller doesn't
  // wire the hook's outputs — keeps non-virtualization callers working.
  const localCumulativeLefts = React.useMemo<ReadonlyArray<number>>(() => {
    if (cumulativeColumnLefts) return cumulativeColumnLefts;
    const lefts = new Array<number>(columnIds.length + 1);
    lefts[0] = 0;
    for (let i = 0; i < columnIds.length; i++) {
      const cid = columnIds[i];
      const w = computedWidths[cid] ?? (columnGroup[i] as { size?: number })?.size ?? 150;
      lefts[i + 1] = lefts[i] + w;
    }
    return lefts;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cumulativeColumnLefts, columnIds, computedWidths, columnGroup]);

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

  // Register the header row's DOM element with the column-window coordinator.
  // The ref-callback approach (instead of a useEffect) ensures registration
  // is established BEFORE the next paint, so the very first scroll event sees
  // the header element in the registry. Single header row → sentinel key -1.
  const headerRowRefCallback = React.useCallback(
    (el: HTMLDivElement | null) => {
      if (!registerRowElement) return;
      registerRowElement(-1, el);
    },
    [registerRowElement]
  );

  const rowTotalWidth =
    effectiveCumulativeLefts.length > 0
      ? effectiveCumulativeLefts[effectiveCumulativeLefts.length - 1]
      : 0;

  return (
    <>
      {table.getHeaderGroups().map((headerGroup, groupIndex) => {
        const headerMap = new Map(headerGroup.headers.map((h) => [h.column.id, h]));

        const renderHeaderForId = (header: NonNullable<ReturnType<typeof headerMap.get>>) => {
              const size = computedWidths[header.column.id] ?? header.getSize();
              const cid = header.column.id;
              if (cid === checkboxColumnId) {
                if (effectiveSelectionRow !== 'multi') {
                  return (
                    <div
                      key={header.id}
                      role="columnheader"
                      data-column-id={cid}
                      className="gf-header-cell"
                      style={{ width: size, minWidth: size, maxWidth: size, boxSizing: 'border-box' }}
                    />
                  );
                }
                const allChecked =
                  displayRowCount > 0 && selectedVisibleCount === displayRowCount;
                const partiallyChecked =
                  selectedVisibleCount > 0 && selectedVisibleCount < displayRowCount;
                return (
                  <div
                    key={header.id}
                    role="columnheader"
                    data-column-id={cid}
                    className="gf-header-cell"
                    style={{ width: size, minWidth: size, maxWidth: size, boxSizing: 'border-box', textAlign: 'center' }}
                  >
                    <input
                      className="gf-selection-checkbox"
                      type="checkbox"
                      // Names the control (WCAG 4.1.2).
                      aria-label={gridMessages.selectAllRows()}
                      checked={allChecked}
                      ref={(el) => { if (el) el.indeterminate = partiallyChecked; }}
                      onChange={() => {
                        // Visible rows only, both ways. 'add' rather than
                        // 'replace' so a selection made before the filter is not
                        // discarded; 'remove' rather than clearRowSelection() so
                        // unchecking undoes exactly what checking did and does
                        // not silently destroy off-screen rows this checkbox
                        // never claimed to represent.
                        if (allChecked)
                          engineCommands.setRowRangeSelection(0, displayRowCount - 1, 'remove');
                        else if (displayRowCount > 0)
                          engineCommands.setRowRangeSelection(0, displayRowCount - 1, 'add');
                        checkboxRowAnchorRef.current = null;
                        shiftCheckboxRowRangeActiveRef.current = false;
                      }}
                      onClick={(e) => e.stopPropagation()}
                    />
                  </div>
                );
              }
              const column = columnGroup.find((c, i) => getColumnId(c, i) === cid);
              const colIndex = column
                ? columnGroup.findIndex((c, i) => getColumnId(c, i) === cid)
                : 0;
              const resizeHandleProps =
                // Position 2: render handle DOM when EITHER drag-resize or autosize is enabled.
                (resizeEnabled || autoSizeEnabled) && column ? getResizeHandleProps(cid, column, colIndex) : null;
              // Single source of truth for column sortability: the column's `getCanSort()`
              // reads `enableSorting` which `useGridColumns.tsx:285` sets based on the
              // master switch + per-column `sortable`. Avoids duplicating the predicate
              // across hook and header components.
              const sortable = header.column.getCanSort();
              const sortDir = header.column.getIsSorted();
              const totalSortCount = table.getState().sorting.length;
              const multiAllowed = config?.sorting?.multiColumn !== false;
              const headerOverflow = column
                ? resolveEffectiveTextOverflow('header', column as GridColumn<any>, config)
                : 'truncate';
              const headerTextClass =
                headerOverflow === 'wrap'
                  ? 'gf-header-text gf-header-text--wrap'
                  : 'gf-header-text gf-header-text--truncate';
              const rawHeaderDef = header.column.columnDef.header;
              const isCustomHeaderFn = typeof rawHeaderDef === 'function';
              const headerTitle =
                headerOverflow === 'truncate' &&
                column &&
                (typeof column.header === 'string' || typeof column.header === 'number')
                  ? String(column.header)
                  : undefined;
              const dragHandlers = getDragHandleProps ? getDragHandleProps(cid) : null;
              // Focusable when the reorder keys apply OR the column is sortable —
              // Space/Enter sort needs the header reachable by Tab.
              // The reorder keys only do something on a column that can move —
              // same rule as Grid's `reorderableIds` (not `column.reorderable: false`;
              // the checkbox column returns earlier).
              const reorderKeyApplies =
                onReorderKey !== undefined &&
                (header.column.columnDef as { reorderable?: boolean }).reorderable !== false;
              const divTabIndex = reorderKeyApplies || sortable ? 0 : undefined;
              return (
                <div
                  key={header.id}
                  role="columnheader"
                  data-column-id={cid}
                  className={`gf-header-cell${sortable ? ' gf-header-cell-sortable' : ''}`}
                  style={{
                    position: 'relative',
                    width: size,
                    minWidth: size,
                    maxWidth: size,
                    boxSizing: 'border-box',
                    ...config?.styles?.header,
                  }}
                  tabIndex={divTabIndex}
                  onPointerDown={dragHandlers?.onPointerDown}
                  onKeyDown={
                    reorderKeyApplies || sortable
                      ? (e: React.KeyboardEvent) => {
                          // Mirrors TableHeaderRows handler (lockstep).
                          if (reorderKeyApplies && onReorderKey) {
                            const mod = e.ctrlKey || e.metaKey;
                            if (
                              mod &&
                              e.shiftKey &&
                              (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
                            ) {
                              const dir: 'left' | 'right' =
                                e.key === 'ArrowLeft' ? 'left' : 'right';
                              const moved = onReorderKey(cid, dir);
                              if (moved) {
                                e.preventDefault();
                                e.stopPropagation();
                              }
                              return;
                            }
                          }
                          // Space/Enter on the header cell itself cycles
                          // sort exactly like a pointer click. The
                          // `target === currentTarget` guard keeps keys aimed at
                          // inner controls (funnel trigger, filter inputs) from also
                          // sorting; preventDefault stops Space scrolling the page.
                          if (
                            sortable &&
                            (e.key === 'Enter' || e.key === ' ') &&
                            e.target === e.currentTarget
                          ) {
                            e.preventDefault();
                            // Contain the key here. Without stopPropagation Enter
                            // bubbles to the grid keyboard handler and opens an editor on the
                            // engine-focused body cell, which the sort has just moved.
                            e.stopPropagation();
                            const useMulti = multiAllowed && e.shiftKey === true;
                            header.column.toggleSorting(undefined, useMulti);
                          }
                        }
                      : undefined
                  }
                  onClick={
                    sortable
                      ? (e: React.MouseEvent) => {
                          if (consumeTrailingClick && consumeTrailingClick(cid)) return;
                          const useMulti = multiAllowed && e.shiftKey === true;
                          header.column.toggleSorting(undefined, useMulti);
                        }
                      : consumeTrailingClick
                        ? (_e: React.MouseEvent) => {
                            consumeTrailingClick(cid);
                          }
                        : undefined
                  }
                  aria-sort={
                    sortable && sortDir
                      ? sortDir === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : undefined
                  }
                >
                  <div className="gf-header-content">
                    {/* Custom header content goes through the SAME `.gf-header-text` slot as a
                        built-in header. It used to be dropped
                        straight into `.gf-header-content` — a flex row with no overflow contract —
                        so a custom header wider than its column spilled over the neighbouring
                        header instead of truncating, and `textOverflow: 'wrap'` had nothing to act
                        on. The slot carries `min-width: 0` plus the resolved truncate/wrap
                        modifier; without it the flex item's default `min-width: auto` refuses to
                        shrink below its content, which is the spill.

                        This is the header half of the cell shell. There is no opt-out; a header shell config is not yet supported.

                        `title` is deliberately not set — the built-in path derives it from a
                        string `column.header`, and custom content has no string form to fall
                        back to. */}
                    {header.isPlaceholder ? null : renderHeader || isCustomHeaderFn ? (
                      <div className={headerTextClass}>
                        {flexRender(header.column.columnDef.header, header.getContext())}
                      </div>
                    ) : (
                      <div className={headerTextClass} title={headerTitle}>
                        {flexRender(
                          (column as any)?.meta?.[PLUGIN_HEADER_RENDERER] ??
                            header.column.columnDef.header,
                          header.getContext()
                        )}
                      </div>
                    )}
                    {sortable && (
                      <span className="gf-sort-indicator" aria-hidden>
                        {sortDir === 'asc' ? ' ↑' : sortDir === 'desc' ? ' ↓' : ''}
                        {sortDir && totalSortCount > 1 && (
                          <span className="gf-sort-priority">
                            {header.column.getSortIndex() + 1}
                          </span>
                        )}
                      </span>
                    )}
                    {/* Funnel-icon trigger replaces the v1
                        pre-advanced-filtering inline `<input>`. Inline floating
                        row is rendered as a sibling div-row below the header
                        row when `layout ∈ {'inline', 'both'}`. Rendered INSIDE
                        `.gf-header-content` (flex row) so the icon shares a
                        baseline with the title; sibling placement caused the
                        icon to wrap. */}
                    {showPopoverTrigger &&
                      column &&
                      ((column as any).headerFilter === true ||
                        (column as any).filter != null) && (
                        <>
                          <button
                            ref={getTriggerRef(cid)}
                            type="button"
                            className={
                              'gf-header-filter-popover-trigger' +
                              (filterModel &&
                              findFirstLeafForColumn(filterModel, cid)
                                ? ' gf-header-filter-popover-trigger--active'
                                : '')
                            }
                            aria-label={`Open filter for ${cid}`}
                            aria-haspopup="dialog"
                            aria-expanded={openPopoverColumnId === cid}
                            onClick={(e) => {
                              e.stopPropagation();
                              setOpenPopoverColumnId((prev) =>
                                prev === cid ? null : cid
                              );
                            }}
                          >
                            <FunnelIcon />
                          </button>
                          {openPopoverColumnId === cid && filterModel != null &&
                            onFilterTreeChange != null && (
                              <HeaderFilterPopover
                                open
                                triggerRef={getTriggerRef(cid)}
                                onClose={() => setOpenPopoverColumnId(null)}
                                column={column as GridColumn<any>}
                                columnId={cid}
                                tree={filterModel}
                                onTreeChange={onFilterTreeChange}
                                globalDefaultCaseSensitive={globalDefaultCaseSensitive}
                                formattingDefaultLocale={formattingDefaultLocale}
                                commitMode={headerFilterCommitMode}
                              />
                            )}
                        </>
                      )}
                  </div>
                  {resizeHandleProps && (
                    <div
                      {...resizeHandleProps}
                      className="gf-column-resize-handle"
                    />
                  )}
                </div>
              );
            };

        // Shared-pool slot iteration. Each header cell sits inside a
        // stable `<div data-slot-index="..." style="position:absolute; ...">`
        // slot wrapper. `applyColumnTransforms` mutates the slot wrapper's
        // inline `transform` + `width` imperatively in the scroll handler;
        // the inner header DOM is unchanged from the prior keyed iteration.
        const slotNodes: React.ReactNode[] = [];
        for (let s = 0; s < effectiveSlotCount; s++) {
          const colIdx = effectiveSlotAssignments[s];
          if (colIdx == null || colIdx < 0 || colIdx >= columnIds.length) {
            slotNodes.push(
              <div
                key={`header-slot-${s}`}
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
            continue;
          }
          const cid = columnIds[colIdx];
          const header = headerMap.get(cid);
          if (!header) {
            slotNodes.push(
              <div
                key={`header-slot-${s}`}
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
            continue;
          }
          const leftPx = effectiveCumulativeLefts[colIdx] ?? 0;
          const rightPx = effectiveCumulativeLefts[colIdx + 1] ?? leftPx;
          const widthPx = Math.max(0, rightPx - leftPx);
          slotNodes.push(
            <div
              key={`header-slot-${s}`}
              data-slot-index={s}
              // Layout-only slot, `role="none"`: a generic node here stops VoiceOver moving down a column.
              role="none"
              style={{
                position: 'absolute',
                top: 0,
                height: '100%',
                transform: `translateX(${leftPx}px)`,
                width: widthPx,
                // `display: flex` stretches the inner header content to fill
                // the slot vertically (default align-items: stretch). Mirrors
                // the body's slot-wrapper fix for the cell-height bug.
                display: 'flex',
              }}
            >
              {renderHeaderForId(header)}
            </div>
          );
        }

        // Build floating-filter slot nodes for the same column window. Each
        // slot is absolutely positioned at the same x-offset as its header
        // counterpart so column widths track in lockstep.
        const filterSlotNodes: React.ReactNode[] = [];
        if (showInlineRow && filterModel != null && onFilterTreeChange != null) {
          for (let s = 0; s < effectiveSlotCount; s++) {
            const colIdx = effectiveSlotAssignments[s];
            if (colIdx == null || colIdx < 0 || colIdx >= columnIds.length) {
              filterSlotNodes.push(
                <div
                  key={`flt-slot-${s}`}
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
              continue;
            }
            const cid = columnIds[colIdx];
            const leftPx = effectiveCumulativeLefts[colIdx] ?? 0;
            const rightPx = effectiveCumulativeLefts[colIdx + 1] ?? leftPx;
            const widthPx = Math.max(0, rightPx - leftPx);
            const col = columnGroup.find((c, i) => getColumnId(c, i) === cid);
            if (col == null || cid === checkboxColumnId) {
              filterSlotNodes.push(
                <div
                  key={`flt-slot-${s}`}
                  data-slot-index={s}
                  className="gf-floating-filter-cell"
                  // A `row` must own cells.
                  role="gridcell"
                  style={{
                    position: 'absolute',
                    top: 0,
                    height: '100%',
                    transform: `translateX(${leftPx}px)`,
                    width: widthPx,
                  }}
                />
              );
              continue;
            }
            filterSlotNodes.push(
              <div
                key={`flt-slot-${s}`}
                data-slot-index={s}
                className="gf-floating-filter-cell"
                // A `row` must own cells.
                role="gridcell"
                data-column-id={cid}
                style={{
                  position: 'absolute',
                  top: 0,
                  height: '100%',
                  transform: `translateX(${leftPx}px)`,
                  width: widthPx,
                  display: 'flex',
                }}
              >
                <HeaderFilterInlineCellContent
                  column={col as GridColumn<any>}
                  columnId={cid}
                  tree={filterModel}
                  onTreeChange={onFilterTreeChange}
                  globalDefaultCaseSensitive={globalDefaultCaseSensitive}
                  formattingDefaultLocale={formattingDefaultLocale}
                  commitMode={headerFilterCommitMode}
                />
              </div>
            );
          }
        }

        return (
          <React.Fragment key={headerGroup.id}>
            <div
              ref={headerRowRefCallback}
              className="gf-header-title-row"
              // On the pinned layout only the owner pane's row is a `row`; it owns the other
              // panes' rows (a11y/paneRows).
              {...paneRowAttrs(ariaRowLink, `h${groupIndex}`)}
              style={{
                // Shared-pool layout: row is the positioning context for
                // absolute slot wrappers; full content width = horizontal
                // scroll range. The row's explicit pixel height anchors the
                // slot wrappers (which use `position: absolute; height: 100%`)
                // and decouples this row from any height the outer wrapper
                // takes (which now auto-sizes to fit BOTH this row AND the
                // sibling floating-filter row below). An explicit constant (not `100%`,
                // not the outer-measured `headerHeight`) prevents the
                // ResizeObserver feedback loop and keeps the body's row 0
                // visible directly below the full sticky-header strip.
                position: 'relative',
                width: `${rowTotalWidth}px`,
                height: `${titleRowHeight}px`,
              }}
            >
              {slotNodes}
            </div>
            {showInlineRow && (
              <div
                className="gf-floating-filter-row"
                {...paneRowAttrs(ariaRowLink, `f${groupIndex}`)}
                style={{
                  position: 'relative',
                  width: `${rowTotalWidth}px`,
                }}
              >
                {filterSlotNodes}
              </div>
            )}
          </React.Fragment>
        );
      })}
    </>
  );
}
