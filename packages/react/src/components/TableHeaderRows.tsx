import React, { useRef, useState } from 'react';
import type { Table } from '@gridforge/react-core';
import { PLUGIN_HEADER_RENDERER } from '@gridforge/react-core';
import { flexRender } from '@gridforge/react-core/table/flexRender';
import type {
  GridColumn,
  GridEngineCommands,
  GridConfig,
  UseGridLayoutResult,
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

interface TableHeaderRowsProps {
  columnGroup: GridColumn<any>[];
  computedWidths: ColumnWidthMap;
  pinMode: 'none' | 'unified';
  stickyTop: boolean;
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
  unifiedLayout: UseGridLayoutResult['unifiedLayout'];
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
  /**
   * Current header-filter expression tree.
   * Omitted when no `column.headerFilter` / `column.filter` is set on any
   * column (no UI to render); the header cells render a no-op when not wired.
   */
  filterModel?: FilterExpression;
  /**
   * Writer for the filter tree. Threaded from Grid.tsx via `useGridTable`'s
   * `setFilterModel`. Header cells (popover + inline trigger) call this to
   * commit changes.
   */
  onFilterTreeChange?: (next: FilterExpression) => void;
  /**
   * Height of the title row, the same value the div header writes on its row. Browsers ignore
   * `min-height` on table cells and treat a table row's `height` as a floor, so the row is a
   * flex box (`gf-header-title-row`, base.css) where this height is exact: a pinned `<th>` is
   * neither shorter nor taller than the centre header.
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

export function TableHeaderRows({
  columnGroup,
  computedWidths,
  pinMode,
  stickyTop,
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
  titleRowHeight,
  inlineFilterRowActive,
  ariaRowLink,
}: TableHeaderRowsProps): React.ReactElement | null {
  const columnIds = getColumnIdsFromGroup(columnGroup);
  // The header-filter layout dispatch reads
  // `config.headerFilter.layout` (default `'inline'`). Master-switch-off
  // (`enabled === false`) suppresses every surface.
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
  // Track which column has its popover open (one popover at a time).
  const [openPopoverColumnId, setOpenPopoverColumnId] = useState<string | null>(
    null
  );
  // Per-column trigger refs for the popover surface. Maintained across renders.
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

  return (
    <>
      {table.getHeaderGroups().map((headerGroup, groupIndex) => {
        const headerMap = new Map(headerGroup.headers.map((h) => [h.column.id, h]));
        const orderedHeaders = columnIds
          .map((id) => headerMap.get(id))
          .filter((h): h is NonNullable<typeof h> => h != null);

        return (
          <React.Fragment key={headerGroup.id}>
          <tr
            className="gf-header-title-row"
            // On the pinned layout only the owner pane's row is a `row`; it owns the other
            // panes' rows (a11y/paneRows).
            {...paneRowAttrs(ariaRowLink, `h${groupIndex}`)}
            style={titleRowHeight != null ? { height: titleRowHeight } : undefined}
          >
            {orderedHeaders.map((header) => {
              const size = computedWidths[header.column.id] ?? header.getSize();
              const cid = header.column.id;
              const pinUnified = pinMode === 'unified' && unifiedLayout.hasPinned;
              let pinStyle: React.CSSProperties = {};
              let pinCls = '';
              const topConstraint = stickyTop ? { top: 0 } : {};
              const pinnedZIndex = stickyTop
                ? 'var(--gf-z-header-cell-pinned, 32)'
                : 31;
              if (pinUnified) {
                if (unifiedLayout.leftPinnedIds.has(cid)) {
                  pinStyle = {
                    position: 'sticky',
                    left: unifiedLayout.pinnedLeftStickyOffsets[cid] ?? 0,
                    ...topConstraint,
                    zIndex: pinnedZIndex,
                    background: 'var(--gf-header-background, #f8fafc)',
                  };
                  pinCls = `gf-header-cell-pinned-left${cid === unifiedLayout.lastLeftPinnedColumnId ? ' gf-cell-pinned-left-edge' : ''}`.trim();
                } else if (unifiedLayout.rightPinnedIds.has(cid)) {
                  pinStyle = {
                    position: 'sticky',
                    right: unifiedLayout.pinnedRightStickyOffsets[cid] ?? 0,
                    ...topConstraint,
                    zIndex: pinnedZIndex,
                    background: 'var(--gf-header-background, #f8fafc)',
                  };
                  pinCls = `gf-header-cell-pinned-right${cid === unifiedLayout.firstRightPinnedColumnId ? ' gf-cell-pinned-right-edge' : ''}`.trim();
                }
              }
              const thBasePosition: React.CSSProperties = stickyTop
                ? {
                    position: 'sticky',
                    top: 0,
                    zIndex: 'var(--gf-z-header-cell-sticky, 29)',
                    background: 'var(--gf-header-background, #f8fafc)',
                  }
                : { position: 'relative' };
              if (cid === checkboxColumnId) {
                if (effectiveSelectionRow !== 'multi') {
                  return (
                    <th
                      key={header.id}
                      data-column-id={cid}
                      // Explicit: the pinned header `<table>` is `role="presentation"`, which
                      // would otherwise drop the implicit role (lockstep with DivHeaderRows).
                      role="columnheader"
                      className={`gf-header-cell ${pinCls}`.trim()}
                      style={{
                        ...thBasePosition,
                        width: size,
                        minWidth: size,
                        maxWidth: size,
                        boxSizing: 'border-box',
                        textAlign: 'center',
                        ...pinStyle,
                      }}
                    />
                  );
                }
                const allChecked =
                  displayRowCount > 0 && selectedVisibleCount === displayRowCount;
                const partiallyChecked =
                  selectedVisibleCount > 0 && selectedVisibleCount < displayRowCount;
                return (
                  <th
                    key={header.id}
                    data-column-id={cid}
                    role="columnheader"
                    className={`gf-header-cell ${pinCls}`.trim()}
                    style={{
                      ...thBasePosition,
                      width: size,
                      minWidth: size,
                      maxWidth: size,
                      boxSizing: 'border-box',
                      textAlign: 'center',
                      ...pinStyle,
                    }}
                  >
                    <input
                      className="gf-selection-checkbox"
                      type="checkbox"
                      // Names the control (WCAG 4.1.2).
                      aria-label={gridMessages.selectAllRows()}
                      checked={allChecked}
                      ref={(el) => {
                        if (el) el.indeterminate = partiallyChecked;
                      }}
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
                  </th>
                );
              }
              const column = columnGroup.find((c, i) => getColumnId(c, i) === cid);
              const colIndex = column
                ? columnGroup.findIndex((c, i) => getColumnId(c, i) === cid)
                : 0;
              // Position 2: render the handle DOM when EITHER drag-resize OR autosize is enabled.
              // The handle's onPointerDown short-circuits internally when drag is disabled;
              // onDoubleClick short-circuits internally when autosize is disabled.
              const resizeHandleProps =
                (resizeEnabled || autoSizeEnabled) && column
                  ? getResizeHandleProps(cid, column, colIndex)
                  : null;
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
              const thTabIndex = reorderKeyApplies || sortable ? 0 : undefined;
              return (
                <th
                  key={header.id}
                  data-column-id={cid}
                  className={`gf-header-cell ${pinCls}${sortable ? ' gf-header-cell-sortable' : ''}`.trim()}
                  style={{
                    ...thBasePosition,
                    width: size,
                    minWidth: size,
                    maxWidth: size,
                    boxSizing: 'border-box',
                    ...config?.styles?.header,
                    ...pinStyle,
                  }}
                  tabIndex={thTabIndex}
                  onPointerDown={dragHandlers?.onPointerDown}
                  onKeyDown={
                    reorderKeyApplies || sortable
                      ? (e: React.KeyboardEvent) => {
                          // `Ctrl+Shift+Left/Right` (and `Cmd+Shift+...` on macOS) moves the
                          // focused column one position within its pane. Per spec.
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
                          // sort exactly like a pointer click (lockstep mirror of
                          // DivHeaderRows). `target === currentTarget` keeps keys
                          // aimed at inner controls (funnel trigger, filter inputs)
                          // from also sorting; preventDefault stops Space scrolling
                          // the page.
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
                          // Suppress the trailing click if a drag just committed
                          // (matches the resize precedent at useColumnResize.ts:135-137).
                          if (consumeTrailingClick && consumeTrailingClick(cid)) return;
                          // shift+click appends to the sort model when multi-sort
                          // is allowed; otherwise the click replaces the model
                          // even if shift is held (gesture-path gate only —
                          // programmatic `setSortModel` is unaffected).
                          const useMulti = multiAllowed && e.shiftKey === true;
                          header.column.toggleSorting(undefined, useMulti);
                        }
                      : consumeTrailingClick
                        ? (_e: React.MouseEvent) => {
                            // Drain the trailing-click flag even when the column is non-sortable,
                            // so a subsequent click after a drag doesn't surprise the user.
                            consumeTrailingClick(cid);
                          }
                        : undefined
                  }
                  // `role="button"` replaced the <th>'s columnheader role, and
                  // `aria-sort` is only valid on columnheader/rowheader, so a pinned sortable
                  // header hid its sort state. Lockstep with DivHeaderRows.
                  role="columnheader"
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
                    {/* Funnel-icon trigger
                        replaces the v1 pre-advanced-filtering inline `<input>`.
                        Layout `'popover'` and `'both'` show the trigger here;
                        layout `'inline'` and `'both'` render the floating-filter
                        row below the header row (see the `<tr>` after this map).
                        The activation predicate widens to
                        `column.headerFilter === true || column.filter != null`.
                        Rendered INSIDE `.gf-header-content` (a
                        flex-row container) so the icon sits on the same line
                        as the title; previously a sibling of the content div,
                        which caused vertical wrapping. */}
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
                </th>
              );
            })}
          </tr>
          {showInlineRow && filterModel != null && onFilterTreeChange != null && (
            <tr className="gf-floating-filter-row" {...paneRowAttrs(ariaRowLink, `f${groupIndex}`)}>
              {orderedHeaders.map((header) => {
                const size = computedWidths[header.column.id] ?? header.getSize();
                const cid = header.column.id;
                const pinUnified = pinMode === 'unified' && unifiedLayout.hasPinned;
                let pinStyle: React.CSSProperties = {};
                if (pinUnified) {
                  if (unifiedLayout.leftPinnedIds.has(cid)) {
                    pinStyle = {
                      position: 'sticky',
                      left: unifiedLayout.pinnedLeftStickyOffsets[cid] ?? 0,
                      zIndex: 31,
                      background: 'var(--gf-header-background, #f8fafc)',
                    };
                  } else if (unifiedLayout.rightPinnedIds.has(cid)) {
                    pinStyle = {
                      position: 'sticky',
                      right: unifiedLayout.pinnedRightStickyOffsets[cid] ?? 0,
                      zIndex: 31,
                      background: 'var(--gf-header-background, #f8fafc)',
                    };
                  }
                }
                const column = columnGroup.find(
                  (c, i) => getColumnId(c, i) === cid
                );
                if (cid === checkboxColumnId || column == null) {
                  return (
                    <th
                      key={`flt-${header.id}`}
                      className="gf-floating-filter-cell"
                      // A `row` must own cells.
                      role="gridcell"
                      data-column-id={cid}
                      style={{
                        width: size,
                        minWidth: size,
                        maxWidth: size,
                        boxSizing: 'border-box',
                        ...pinStyle,
                      }}
                    />
                  );
                }
                return (
                  <th
                    key={`flt-${header.id}`}
                    className="gf-floating-filter-cell"
                    // A `row` must own cells.
                    role="gridcell"
                    data-column-id={cid}
                    style={{
                      width: size,
                      minWidth: size,
                      maxWidth: size,
                      boxSizing: 'border-box',
                      ...pinStyle,
                    }}
                  >
                    <HeaderFilterInlineCellContent
                      column={column as GridColumn<any>}
                      columnId={cid}
                      tree={filterModel}
                      onTreeChange={onFilterTreeChange}
                      globalDefaultCaseSensitive={globalDefaultCaseSensitive}
                      formattingDefaultLocale={formattingDefaultLocale}
                      commitMode={headerFilterCommitMode}
                    />
                  </th>
                );
              })}
            </tr>
          )}
          </React.Fragment>
        );
      })}
    </>
  );
}
