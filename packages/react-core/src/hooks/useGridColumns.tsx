import React, { createContext, useContext, useMemo, useRef } from 'react';
import type {
  GridColumn,
  GridStyles,
  CellRenderer,
  CellEditRenderer,
  HeaderRenderer,
  CellPosition,
  GridConfig,
} from '../types';
import { getColumnId, getRangeEdgeClasses } from '../engine/descriptors';
import { resolveEffectiveTextOverflow } from '../utils/resolveTextOverflow';
import { canEditCell } from '../engine/canEditCell';
import {
  getCellTypeForColumn,
  getFormatterForColumn,
  getParserForColumn,
} from '../utils/cellTypes';
import { resolveColumnEditor } from '@gridforge/core';
import { InsideGridcellContext } from '../insideGridcellContext';

type DefaultRenderOptions = { className?: string; style?: React.CSSProperties };

/**
 * A built-in cell drawn for a `renderCell` that called `renderDefaultCell` provides how to draw its
 * own content; the element `renderDefaultCell` returned reads it here.
 * @internal Grid wiring only (`ReadOnlyCell` / `EditableCell`); not part of the public API.
 */
export const DefaultCellContentContext = createContext<((options?: DefaultRenderOptions) => React.ReactNode) | null>(
  null
);

// Used when the hook runs without the built-in cells (`@gridforge/react` injects them). A `renderCell` that called
// `renderDefaultCell` still shows: its content draws the plain value text.
const DefaultCellFallback: React.ComponentType<any> = ({
  value,
  rowIndex,
  columnId,
  appContent,
}: {
  value: any;
  rowIndex: number;
  columnId: string;
  appContent?: React.ReactNode;
}) => {
  const text = String(value ?? '');
  return (
    <span data-row-index={rowIndex} data-column-id={columnId}>
      {appContent !== undefined ? (
        <DefaultCellContentContext.Provider
          value={(o?: DefaultRenderOptions) => (
            <span className={o?.className} style={o?.style}>
              {text}
            </span>
          )}
        >
          {appContent}
        </DefaultCellContentContext.Provider>
      ) : (
        text
      )}
    </span>
  );
};

function DefaultCellContent(options: DefaultRenderOptions) {
  // Outside a built-in cell (a call made after `renderCell` returned) there is nothing to draw.
  return useContext(DefaultCellContentContext)?.(options) ?? null;
}

interface UseGridColumnsOptions<TData = any> {
  columns: GridColumn<TData>[];
  /** Per-grid memory of cells (`rawIndex|columnId`) that held a number: an emptied one stays a number cell. */
  numericCells?: Set<string>;
  config?: GridConfig<TData>;
  renderCell?: CellRenderer<TData>;
  renderEditCell?: CellEditRenderer<TData>;
  renderHeader?: HeaderRenderer<TData>;
  defaultEditableCell?: React.ComponentType<any>;
  defaultReadOnlyCell?: React.ComponentType<any>;
  isCellEditable?: (rowIndex: number, columnId: string, row: TData) => boolean;
  isCellChanged?: (rowIndex: number, columnId: string) => boolean;
  editingCell: { rowIndex: number; columnId: string } | null;
  /** Validation error for the currently editing cell; only passed to that cell. */
  validationError?: string | null;
  /** When false, do not use validation message as native `title` tooltip. Default true. */
  showValidationTooltips?: boolean;
  getFocusedCell: () => CellPosition | null;
  rangeSelection: any;
  isCellInRange: (rowIndex: number, colIdx: number) => boolean;
  onStartEdit: (rowIndex: number, columnId: string) => void;
  onValueChange: (rowIndex: number, columnId: string, value: any) => void;
  onLiveValidateValue?: (rowIndex: number, columnId: string, value: any) => void;
  onCellClick: (
    rowIndex: number,
    columnId: string,
    colIdx: number,
    event?: React.MouseEvent
  ) => void;
  /**
   * Focus-only path: sync engine focus/selection (same as click’s engine step) without pointer-activation
   * side effects (e.g. synthetic double-click). Used from BaseCell onFocus.
   */
  onCellFocus: (
    rowIndex: number,
    columnId: string,
    colIdx: number,
    event?: React.FocusEvent | React.MouseEvent
  ) => void;
  /**
   * The pointer enters a body cell (the range drag extend, `@gridforge/react-pro`). Read at event
   * time; the handler checks the button itself.
   */
  onCellDragEnter?: (rowIndex: number, colIdx: number, event: React.MouseEvent) => void;
  onCommitAndNavigate?: (direction: 'up' | 'down' | 'left' | 'right') => void;
  /** A built-in cell's `contextmenu`; the grid supplies it. */
  onCellContextMenu?: (event: React.MouseEvent, rowIndex: number, columnId: string) => void;
  editValue: (rowIndex: number, columnId: string) => string | undefined;
  setEditValue: (rowIndex: number, columnId: string, value: string) => void;
  syncEditValueRef?: (value: string) => void;
  /**
   * True when the active edit session was opened by an explicit clearing gesture
   * (Backspace/Delete with `clearBehavior = 'clear'`). Threaded through to the
   * EditableCell so its inner editor can skip no-op suppression and let the
   * cleared value persist on commit.
   */
  editFromClear?: () => boolean;
  /**
   * True when the active edit session was opened by a single-character typing
   * gesture ('typing' activation). Threaded through to the EditableCell so its
   * inner editor can skip no-op suppression and let the typed character commit
   * even when it coincidentally equals the existing cell value.
   */
  editFromTyping?: () => boolean;
  styles?: GridStyles;
  defaultLocale?: string;
  /**
   * Optional hook for transforming the raw cell value into a display value
   * for read-only cells. When provided, EditableCell still receives the raw value.
   * This keeps the engine neutral while allowing the render layer to implement
   * features like formula evaluation.
   */
  getDisplayValue?: (rowIndex: number, columnId: string, rawValue: any) => any;
  /** Ref: interaction id when current edit was opened (for blur guard). */
  editOpenedByInteractionIdRef?: React.MutableRefObject<number | null>;
  /** Ref: latest pointer interaction id (incremented on every mousedown). */
  interactionIdRef?: React.MutableRefObject<number>;
  /** Activation source for current edit session. */
  editActivationSource?: 'pointer' | 'typing' | 'keyboard' | null;
  /** The key that opened the current edit, `null` for a pointer start (`eventKey`). */
  editStartKey?: string | null;
  /** Monotonic id for the active edit session. */
  editSessionId?: number;
  /** Whether active editing row is currently in virtual rows. */
  editingRowInVirtualItems?: boolean;
  /** Whether active editing row is visible in viewport. */
  editingCellVisibleInViewport?: boolean;
  /** Render editing state inline without live input DOM. */
  suppressInlineEditor?: boolean;
  /** Initial selection/caret for non-typing edit open. Default select-all. */
  editStartMode?: 'select-all' | 'caret-end';
  /** Maps a column ID to its visual (display) index. Used by isCellInRange and selection extend so pinned-column reordering is reflected correctly. When omitted, falls back to original array position. */
  getVisualColIdx?: (columnId: string) => number;
  /**
   * RAW → DISPLAY row-index translator. The
   * engine canonical for row fields is DISPLAY space. TanStack's
   * `row.index` is RAW; this hook's cell function uses the translated
   * DISPLAY value for every engine-canonical site (isFocused / isInRange
   * comparison against engine.focused / engine.rangeSelection, runtime
   * callbacks `onStartEdit` / `onValueChange` / `onCellFocus` /
   * `onCellDragEnter` / `onCellContextMenu`, and `rowIndex` props
   * threaded to ReadOnlyCell / EditableCell which feed back into the
   * same runtime callbacks).
   *
   * The consumer-facing `FormatContext.rowIndex` continues to receive
   * RAW per the documented `getCellValue(rowIndex) => rows[rowIndex]`
   * pattern (README:132-135).
   *
   * Optional for backward compat with test fixtures and older
   * callers; when absent, the identity (RAW === DISPLAY) is assumed,
   * which is correct under no-filter/no-sort.
   *
   * Provided as a getter so callers can use a ref-backed indirection
   * — this hook is invoked BEFORE `useGridTable` materializes the map,
   * so the getter is read at cell-render time (per keystroke / paint),
   * not at hook-build time.
   */
  getRawToDisplay?: () => ReadonlyMap<number, number> | undefined;
}

export function useGridColumns<TData = any>(
  options: UseGridColumnsOptions<TData>
): { columns: (GridColumn<TData> & { id: string })[] } {
  const {
    columns,
    numericCells,
    config,
    renderCell: gridRenderCell,
    renderEditCell: gridRenderEditCell,
    renderHeader,
    defaultEditableCell: EditableCellComponent,
    defaultReadOnlyCell: ReadOnlyCellComponent,
    isCellEditable,
    isCellChanged,
    editingCell,
    validationError,
    showValidationTooltips,
    getFocusedCell,
    isCellInRange,
    onStartEdit,
    onValueChange,
    onLiveValidateValue,
    onCellClick,
    onCellFocus,
    onCellDragEnter,
    onCommitAndNavigate,
    onCellContextMenu,
    editValue,
    setEditValue,
    syncEditValueRef,
    styles,
    defaultLocale,
    getDisplayValue,
    editOpenedByInteractionIdRef,
    interactionIdRef,
    editActivationSource,
    editStartKey,
    editSessionId,
    editingRowInVirtualItems,
    editingCellVisibleInViewport,
    suppressInlineEditor = false,
    editStartMode = 'select-all',
    getVisualColIdx,
    editFromClear,
    editFromTyping,
    getRawToDisplay,
  } = options;

  // `editing.changedCells.highlight: false` hides only the changed-cell
  // background; the changed set is still tracked. Read once per render, not per cell.
  const highlightChangedCells = config?.editing?.changedCells?.highlight !== false;

  const EditableCell = EditableCellComponent ?? DefaultCellFallback;
  const ReadOnlyCell = ReadOnlyCellComponent ?? DefaultCellFallback;

  const runtimeRef = useRef({
    editingCell,
    validationError,
    showValidationTooltips,
    getFocusedCell,
    isCellInRange,
    isCellChanged,
    highlightChangedCells,
    config,
    isCellEditable,
    onStartEdit,
    onValueChange,
    onLiveValidateValue,
    onCellClick,
    onCellFocus,
    onCellDragEnter,
    onCommitAndNavigate,
    onCellContextMenu,
    editValue,
    setEditValue,
    syncEditValueRef,
    styles,
    getDisplayValue,
    editActivationSource,
    editStartKey,
    editSessionId,
    editingRowInVirtualItems,
    editingCellVisibleInViewport,
    editOpenedByInteractionIdRef,
    interactionIdRef,
    editStartMode,
    getVisualColIdx,
    editFromClear,
    editFromTyping,
    getRawToDisplay,
  });
  runtimeRef.current = {
    editingCell,
    validationError,
    showValidationTooltips,
    getFocusedCell,
    isCellInRange,
    isCellChanged,
    highlightChangedCells,
    config,
    isCellEditable,
    onStartEdit,
    onValueChange,
    onLiveValidateValue,
    onCellClick,
    onCellFocus,
    onCellDragEnter,
    onCommitAndNavigate,
    onCellContextMenu,
    editValue,
    setEditValue,
    syncEditValueRef,
    styles,
    getDisplayValue,
    editActivationSource,
    editStartKey,
    editSessionId,
    editingRowInVirtualItems,
    editingCellVisibleInViewport,
    editOpenedByInteractionIdRef,
    interactionIdRef,
    editStartMode,
    getVisualColIdx,
    editFromClear,
    editFromTyping,
    getRawToDisplay,
  };

  const enhancedColumns = useMemo(() => {
    // `config.sorting.enabled === false` is the config-master master switch:
    // it overrides per-column `sortable`. When the master is enabled (default),
    // columns are sortable by default; per-column `sortable: false` opts a
    // specific column out of sort (matches ag-Grid / MUI X DataGrid conventions).
    const sortingMasterEnabled = config?.sorting?.enabled !== false;

    return columns.map((column, colIdx) => {
      const columnId = getColumnId(column, colIdx);
      const perColumnSortable = (column as any).sortable !== false;
      const sortable = sortingMasterEnabled && perColumnSortable;
      // `column.headerFilter === true` OR `column.filter != null` activates
      // the header-filter surface. The actual filter execution lives in the
      // new globalFilter slot — the per-column `filterFn` is no
      // longer used (TanStack `columnFilters` will be empty; the tree drives
      // `globalFilter`). `enableColumnFilter: true` is kept set so
      // `header.column.getCanFilter()` returns `true` for legacy code paths
      // that still consult it.
      const headerFilterActivated =
        (column as any).headerFilter === true ||
        (column as any).filter != null;

      // Per-type default comparator. `column.sortingFn` (when supplied) wins.
      const explicitSortingFn = (column as any).sortingFn;
      let resolvedSortingFn: any = explicitSortingFn;
      if (resolvedSortingFn == null) {
        const formatType = (column as any)?.meta?.format?.type;
        if (formatType === 'number' || formatType === 'currency' || formatType === 'percent') {
          resolvedSortingFn = 'basic';
        } else if (formatType === 'date' || formatType === 'datetime' || formatType === 'time') {
          resolvedSortingFn = 'datetime';
        } else if (formatType === 'boolean') {
          resolvedSortingFn = 'gridforgeBoolean';
        } else {
          // string (or unset)
          resolvedSortingFn = 'alphanumeric';
        }
      }

      return {
        ...column,
        id: columnId,
        accessorKey: (column as any).accessorKey ?? columnId,
        enableSorting: sortable,
        sortingFn: resolvedSortingFn,
        enableColumnFilter: headerFilterActivated,
        // The per-column `filterFn` is replaced by the centralized
        // `globalFilterFn` in `useGridTable` that evaluates the entire
        // FilterExpression tree. The per-column `columnFilters` array stays
        // empty (TanStack's default `columnFilters` model is bypassed for
        // this feature).
        filterFn: undefined,
        sortDescFirst: false,
        cell: (context: any) => {
          const runtime = runtimeRef.current;
          const row = context.row ?? context;
          const value = typeof context.getValue === 'function' ? context.getValue() : undefined;
          // Engine canonical for row fields is DISPLAY space.
          // TanStack's `row.index` is RAW (the source-data array position).
          // Resolve DISPLAY via the `rawToDisplay` map for every engine-
          // canonical site below; preserve RAW only for the consumer-facing
          // `FormatContext.rowIndex` so the documented `rows[rowIndex]`
          // pattern (README:132-135) continues to work for formatters /
          // parsers / consumer-supplied `getDisplayValue`.
          const rawIndex = row?.index ?? context.row?.index;
          const rowIndex = runtime.getRawToDisplay?.()?.get(rawIndex) ?? rawIndex;
          const resolvedColumnId = (context.column?.id ?? getColumnId(column, colIdx)) as string;
          const meta0 = (column as any)?.meta;
          const typeValue =
            (value == null || value === '') &&
            numericCells?.has(`${rawIndex}|${resolvedColumnId}`) &&
            !meta0?.cellType &&
            !meta0?.format?.type &&
            !meta0?.format?.parse
              ? 0
              : value;
          const cellType = getCellTypeForColumn(column, typeValue);
          const rowRef = row?.original ?? (row as any);
          const formatCtx = {
            rowIndex: rawIndex,
            columnId: resolvedColumnId,
            row: rowRef,
            column,
            locale: defaultLocale,
          };
          const formatter = getFormatterForColumn(column, typeValue, defaultLocale, formatCtx);
          const parser = getParserForColumn(column, typeValue, defaultLocale, formatCtx);
          const meta = (column as any)?.meta;
          const formatType = meta?.format?.type;
          const formatOptions = meta?.format;
          const formatPreset = meta?.formatPreset as string | undefined;
          const formatPresetOptions = meta?.formatOptions as
            | Record<string, unknown>
            | undefined;
          const editor = resolveColumnEditor(meta);
          const isEditing =
            runtime.editingCell?.rowIndex === rowIndex &&
            runtime.editingCell?.columnId === resolvedColumnId;
          const focused = runtime.getFocusedCell();
          const cellSelectionMode = runtime.config?.selection?.cell ?? 'single';
          const isFocused =
            cellSelectionMode === 'none'
              ? false
              : focused?.rowIndex === rowIndex && focused?.columnId === resolvedColumnId;
          const visualColIdx = runtime.getVisualColIdx?.(resolvedColumnId) ?? colIdx;
          const isInRange =
            cellSelectionMode === 'none' ? false : runtime.isCellInRange(rowIndex, visualColIdx);
          // Excel-model boundary recolours: member cells carry their
          // range-edge classes; the cell directly ABOVE a range carries
          // `gf-cell-above-range`, and the cell directly above the FOCUSED cell
          // carries `gf-cell-above-focused` — CSS cannot reach "the cell above",
          // so the render layer marks it. Computed for every cell.
          const focusedVisualColIdx =
            focused != null ? (runtime.getVisualColIdx?.(focused.columnId) ?? -1) : -1;
          // While a cell is edited its ring is the editor's own, so the neighbours
          // drop their focus lines — they framed the rounded ring's corners in blue.
          const editingActive = runtime.editingCell != null;
          const aboveFocused =
            cellSelectionMode !== 'none' &&
            !editingActive &&
            focused != null &&
            focused.rowIndex === rowIndex + 1 &&
            focused.columnId === resolvedColumnId;
          // Left-of-focused mirrors above-focused: neighbouring wrappers are not DOM
          // siblings (column-slot layouts), so CSS cannot reach the line left of the
          // focused cell either.
          const leftOfFocused =
            cellSelectionMode !== 'none' &&
            !editingActive &&
            focused != null &&
            focused.rowIndex === rowIndex &&
            focusedVisualColIdx === visualColIdx + 1;
          let rangeEdgeClassName =
            cellSelectionMode === 'none'
              ? ''
              : getRangeEdgeClasses(rowIndex, visualColIdx, runtime.isCellInRange);
          if (aboveFocused) rangeEdgeClassName += ' gf-cell-above-focused';
          if (leftOfFocused) rangeEdgeClassName += ' gf-cell-left-of-focused';
          rangeEdgeClassName = rangeEdgeClassName.trim();
          const editable = canEditCell(
            runtime.config,
            runtime.isCellEditable,
            rowIndex,
            resolvedColumnId,
            rowRef
          );
          const isChanged = runtime.isCellChanged?.(rowIndex, resolvedColumnId) ?? false;
          // The body-state class follows the highlight switch; `renderCell` still gets the
          // tracked `isChanged`.
          const showChanged = isChanged && runtime.highlightChangedCells;
          // Event-time handlers below read `runtimeRef.current`, not the render-time
          // `runtime` snapshot: cells are memoised against range changes, so a
          // snapshot can be several renders old when the event fires.
          const handleCellFocus = (e?: React.FocusEvent | React.MouseEvent) => {
            runtimeRef.current.onCellFocus(rowIndex, resolvedColumnId, visualColIdx, e);
          };
          const handleMouseEnter = (e: React.MouseEvent) => {
            // Read the runtime at EVENT time: a cell outside the changed range neighbourhood
            // is not re-rendered during a drag, so a render-time snapshot would
            // be stale. The module's drag extend reads the selection state at event time too.
            runtimeRef.current.onCellDragEnter?.(rowIndex, visualColIdx, e);
          };
          const handleContextMenu = (e: React.MouseEvent) => {
            runtimeRef.current.onCellContextMenu?.(e, rowIndex, resolvedColumnId);
          };

          // Consumer-set
          // `meta.align` displaces the format-type-driven default. When unset, fall back
          // to the auto-derivation (numeric/date-like right; text left; else right).
          const consumerAlign = meta?.align as 'left' | 'right' | 'center' | undefined;
          const textAlign: 'left' | 'right' | 'center' =
            consumerAlign ??
            (formatType && ['number', 'currency', 'percent', 'date', 'datetime', 'time'].includes(formatType)
              ? 'right'
              : cellType === 'text'
                ? 'left'
                : 'right');

          // A custom cell in edit mode shows the developer's `renderEditCell` editor, or with none
          // the grid's own editor, the way AG Grid and MUI X do: editing then goes through the
          // built-in path (typing, Enter / Tab / Escape, click-away, validation messages).
          // Per-column renderers win over the grid-level ones.
          const renderCell = meta?.renderCell ?? gridRenderCell;
          const renderEditCell = meta?.renderEditCell ?? gridRenderEditCell;
          // A `renderCell` that calls `renderDefaultCell` keeps the built-in cell; what it returns
          // replaces only the built-in content (`appContent`), which it can wrap or style.
          let defaultCellUsed = false;
          let appContent: React.ReactNode | undefined;
          let customContent: React.ReactNode = null;
          if (renderCell && !(isEditing && editable)) {
            customContent = renderCell({
              cell: row?.getVisibleCells?.()?.[colIdx],
              row,
              value,
              rowIndex,
              columnId: resolvedColumnId,
              isEditing,
              isFocused,
              isInRange,
              isChanged,
              onStartEdit: () => runtimeRef.current.onStartEdit(rowIndex, resolvedColumnId),
              onValueChange: (val: any) => runtimeRef.current.onValueChange(rowIndex, resolvedColumnId, val),
              onFocus: handleCellFocus,
              onCommitAndNavigate: (runtime.onCommitAndNavigate && lateBound(runtimeRef, 'onCommitAndNavigate')) || undefined,
              editStartMode: runtime.editStartMode,
              renderDefaultCell: (options?: DefaultRenderOptions) => {
                if (defaultCellUsed) return null;
                defaultCellUsed = true;
                return <DefaultCellContent {...options} />;
              },
            });
            if (defaultCellUsed) appContent = customContent ?? null;
          }

          if (renderCell && !(isEditing && editable) && !defaultCellUsed) {
            // Custom content used to be dropped straight into the outer cell box, which
            // neither centres nor pads and carries none of the selection chrome — so custom
            // cells sat flush at the top-left and showed no focus ring, range
            // highlight or fill highlight at all, while the fill handle stayed draggable and
            // mutated values invisibly. The shell is the grid's, the contents are
            // the consumer's.
            //
            // This builds the `.gf-cell` element directly rather than reusing `BaseCell`:
            // `BaseCell` lives in `@gridforge/react` and this hook is in `@gridforge/react-core`,
            // which must not depend on it. The class names are the same ones `BaseCell`
            // assembles, so the imperative focus writers (`applyFocus`,
            // `useCellFocusManager`) find and drive this element exactly as they do a
            // built-in cell.
            //
            // There is no per-column opt-out: AG Grid, MUI X, Handsontable and Glide
            // all keep custom content inside the grid's cell box, and an opt-out would bring back
            // the invisible fill on that column.

            // `gf-cell-custom` marks a shell whose contents the consumer owns. The contents sit in
            // `gf-cell-custom-content`, which clips, because `.gf-cell` centres rather than
            // stretches its child: a built-in cell never notices (its text is `nowrap` +
            // `overflow: hidden`, always one line), but unconstrained custom content takes its
            // natural height and would escape the row and paint over the neighbours. Measured
            // before the clip existed: a 48px name and an 80px date spilling out of a 39px cell.
            // The clip is on the inner element, not the shell: the shell's `::before`/`::after`
            // paint the range and focus lines just outside its box, and clipping the shell hid
            // them (a range over custom cells showed the tint but no border).
            let shellClass = 'gf-cell gf-cell-custom';
            if (isFocused) shellClass += ' gf-cell-focused';
            if (isInRange) shellClass += ' gf-cell-in-range';
            // Same body state as a built-in cell: changed wins, a non-editable cell is read-only.
            if (showChanged) shellClass += ' gf-cell-changed';
            else if (!editable) shellClass += ' gf-cell-readonly';
            // Range edges and focus-neighbour lines are what draw the solid range
            // border; without them a range over custom cells showed only the tint.
            if (rangeEdgeClassName) shellClass += ' ' + rangeEdgeClassName;

            return (
              <div
                className={shellClass}
                // Same alignment and consumer `styles.cell` as a built-in cell (ReadOnlyCell): the
                // column's resolved align as `justify-content` for intrinsic-width content.
                style={{
                  ...runtime.styles?.cell,
                  textAlign,
                  cursor: editable ? 'pointer' : 'default',
                  justifyContent:
                    textAlign === 'center' ? 'center' : textAlign === 'right' ? 'flex-end' : 'flex-start',
                }}
                data-row-index={rowIndex}
                data-column-id={resolvedColumnId}
                // Focusable and focus-reporting like `BaseCell`, so DOM focus, screen readers and the
                // click-then-Shift+Arrow range behave as on a built-in cell.
                tabIndex={0}
                // The focusable shell is the gridcell (same attributes `BaseCell` gets
                // from `GridBodyCell`), so a screen reader announces a cell, not "empty group".
                role="gridcell"
                aria-colindex={visualColIdx + 1}
                aria-selected={cellSelectionMode === 'none' ? undefined : isFocused || isInRange}
                onFocus={handleCellFocus}
                // Drag-select extends over this cell like a built-in one.
                onMouseEnter={handleMouseEnter}
              >
                {/* Custom content follows the column's `textOverflow.cell` like built-in text:
                    truncate keeps it on one line with an ellipsis, wrap lets it
                    wrap and the row grows to fit (`useWrappedRowHeights` measures this element). */}
                <div
                  className={
                    resolveEffectiveTextOverflow('cell', column, runtime.config) === 'wrap'
                      ? 'gf-cell-custom-content gf-cell-text--wrap'
                      : 'gf-cell-custom-content gf-cell-text--truncate'
                  }
                >
                  {/* A built-in cell returned here is not a second gridcell. */}
                  <InsideGridcellContext.Provider value={true}>
                    {customContent}
                  </InsideGridcellContext.Provider>
                </div>
              </div>
            );
          }

          const cellStyleOverride = runtime.styles?.cell;
          const displayValue =
            runtime.getDisplayValue != null
              ? runtime.getDisplayValue(rowIndex, resolvedColumnId, value)
              : value;
          const cellValidationError =
            isEditing && runtime.validationError != null ? runtime.validationError : undefined;
          const displayTextOverflow = resolveEffectiveTextOverflow('cell', column, runtime.config);
          if (editable) {
            return (
              <EditableCell
                value={value}
                displayValue={displayValue}
                displayTextOverflow={displayTextOverflow}
                cellType={cellType}
                formatter={formatter}
                parser={parser}
                formatType={formatType}
                formatOptions={formatOptions}
                formatPreset={formatPreset}
                formatPresetOptions={formatPresetOptions}
                formattingDefaultLocale={defaultLocale}
                dateCommitMode={runtime.config?.editing?.dateLike?.dateCommitMode ?? 'immediate'}
                timeCommitMode={runtime.config?.editing?.dateLike?.timeCommitMode ?? 'immediate'}
                textAlign={textAlign}
                isEditable={editable}
                isEditing={isEditing}
                isFocused={isFocused}
                isInRange={isInRange}
                rangeEdgeClassName={rangeEdgeClassName}
                isChanged={showChanged}
                validationError={cellValidationError}
                showValidationTooltips={runtime.showValidationTooltips}
                cancelOnEscape={runtime.config?.editing?.cancelOnEscape ?? true}
                onStartEdit={() => runtimeRef.current.onStartEdit(rowIndex, resolvedColumnId)}
                onValueChange={(val: any) => runtimeRef.current.onValueChange(rowIndex, resolvedColumnId, val)}
                onLiveValidateValue={(val: any) =>
                  runtimeRef.current.onLiveValidateValue?.(rowIndex, resolvedColumnId, val)
                }
                customEditor={
                  renderEditCell && isEditing
                    ? (api: {
                        value: any;
                        setEditCellValue: (v: any) => void;
                        renderDefaultEditor: (options?: DefaultRenderOptions) => React.ReactNode;
                      }) =>
                        renderEditCell({
                          cell: row?.getVisibleCells?.()?.[colIdx],
                          row,
                          rowIndex,
                          columnId: resolvedColumnId,
                          value: api.value,
                          setEditCellValue: api.setEditCellValue,
                          eventKey: runtime.editStartKey ?? null,
                          renderDefaultEditor: api.renderDefaultEditor,
                        })
                    : undefined
                }
                onFocus={handleCellFocus}
                onMouseEnter={handleMouseEnter}
                onCommitAndNavigate={(runtime.onCommitAndNavigate && lateBound(runtimeRef, 'onCommitAndNavigate')) || undefined}
                onContextMenu={handleContextMenu}
                editor={editor}
                rowIndex={rowIndex}
                columnId={resolvedColumnId}
                // Editor inputs
                // need an accessible name reflecting the column. Use `column.header` when it's
                // a string (the typical case); fall back to `column.id` when the header is a
                // ReactNode renderer (no string content available without DOM walking; deferred).
                columnAccessibleName={
                  typeof column.header === 'string' ? column.header : resolvedColumnId
                }
                editValue={isEditing ? runtime.editValue(rowIndex, resolvedColumnId) || '' : ''}
                fromClear={isEditing ? runtime.editFromClear?.() ?? false : false}
                fromTyping={isEditing ? runtime.editFromTyping?.() ?? false : false}
                setEditValue={(val: string) => runtimeRef.current.setEditValue(rowIndex, resolvedColumnId, val)}
                syncEditValueRef={runtime.syncEditValueRef}
                cellStyleOverride={cellStyleOverride}
                editActivationSource={runtime.editActivationSource}
                editSessionId={runtime.editSessionId}
                editingRowInVirtualItems={runtime.editingRowInVirtualItems}
                editingCellVisibleInViewport={runtime.editingCellVisibleInViewport}
                editOpenedByInteractionIdRef={runtime.editOpenedByInteractionIdRef}
                interactionIdRef={runtime.interactionIdRef}
                suppressEditorDom={suppressInlineEditor && isEditing}
                editStartMode={runtime.editStartMode}
                appContent={appContent}
              />
            );
          }

          return (
            <ReadOnlyCell
              value={displayValue}
              formatter={formatter}
              formatType={formatType}
              formatOptions={formatOptions}
              formatPreset={formatPreset}
              formatPresetOptions={formatPresetOptions}
              textAlign={textAlign}
              displayTextOverflow={displayTextOverflow}
              isFocused={isFocused}
              isInRange={isInRange}
              rangeEdgeClassName={rangeEdgeClassName}
              isChanged={showChanged}
              onFocus={handleCellFocus}
              onMouseEnter={handleMouseEnter}
              onContextMenu={handleContextMenu}
              editor={editor}
              rowIndex={rowIndex}
              columnId={resolvedColumnId}
              cellStyleOverride={cellStyleOverride}
              appContent={appContent}
            />
          );
        },
        header: renderHeader
          ? ({ column: col, header }: any) =>
              renderHeader({
                column: col,
                header,
                isFocused: false,
              })
          : column.header,
      };
    });
  }, [
    columns,
    gridRenderCell,
    gridRenderEditCell,
    renderHeader,
    EditableCellComponent,
    ReadOnlyCellComponent,
    defaultLocale,
    config?.sorting?.enabled,
  ]);

  return { columns: enhancedColumns };
}

/** A stable-shaped wrapper that calls the CURRENT `runtimeRef` callback at event time. */
function lateBound(ref: { current: any }, name: string) {
  return (...args: any[]) => ref.current[name]?.(...args);
}
