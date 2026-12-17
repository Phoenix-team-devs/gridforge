import { useCallback, useMemo } from 'react';
import type React from 'react';
import { parseNumber, resolveColumnEditor } from '@gridforge/core';
import { checkboxValueFromBuffer } from '../cells/BooleanEditor';
import {
  valuesEqual,
  getColumnId,
  canEditCell,
  getCellTypeForColumn,
  getFormatterForColumn,
  getParserForColumn,
} from '@gridforge/react-core';
import type {
  GridColumn,
  GridConfig,
  GridEngineState,
  GridEngineCommands,
  CellPosition,
  RangeSelection,
  CellTuple,
  GridMutation,
} from '@gridforge/react-core';
// `MutationDispatcher` is internal cross-package contract — deep-imported
// (mirrors `useKeyboardContext.ts`'s deep import of `createRevealAndFocusAfterNavigate`). The top-level barrel
// intentionally does NOT re-export it to keep the public surface narrow.
import type { MutationDispatcher } from '@gridforge/react-core/engine/mutationDispatcher';
import type { GridModule } from '../modules/gridModule';
import { focusOutsideGrid } from './useKeyboardContext';
import { ROW_SELECTION_CHECKBOX_COLUMN_ID } from '../features/columnReorder/columnOrderUtils';
import type {
  ClipboardManager,
  ClipboardPasteCutActions,
} from '../features/clipboard/ClipboardManager';
import { gridMessages } from '../a11y/gridMessages';
import { isFormulaText } from '../formatting/formulaText';
import type { AnnounceOptions } from '../a11y/useGridStatus';

// Stable empty Set passed to clipboardManager.copy from the right-click menu's
// Copy handler. Allocating fresh per render would invalidate `handleCopyFromContextMenu`'s
// memoization without changing behaviour. Treated as immutable at the call site
// (clipboardManager.copy never mutates the Set it receives).
const EMPTY_SELECTED_ROWS = new Set<number>();

interface UseEditCallbacksOptions {
  /**
   * Per-grid memory of the cells (`rawIndex|columnId`) that held a number when they were edited, pasted
   * into or cut, so an emptied cell of an undeclared column that held a number is still a number cell
   * (found-303). A cell that held text is never remembered, so a mixed column behaves as on `main`.
   */
  numericCells?: Set<string>;
  rows: number | readonly any[];
  getCellValue: (rowIndex: number, columnId: string) => any;
  onCellChange: (rowIndex: number, columnId: string, value: any, rowRef: any) => void;
  config: GridConfig<any>;
  isCellEditableProp: ((rowIndex: number, columnId: string, rowRef?: any) => boolean) | undefined;
  columnsWithSelection: GridColumn<any>[];
  resolvedColumns: GridColumn<any>[];
  rowCount: number;
  unifiedNavColumnIds: string[];
  engineState: GridEngineState;
  engineCommands: GridEngineCommands;
  /**
   * Canonical DISPLAY → RAW row-index translation helper. Every function in this hook
   * that takes a `rowIndex` parameter and subsequently reads
   * `(rows)[rowIndex]` OR invokes consumer `getCellValue` / `onCellChange`
   * translates at the function entry. Engine state stores DISPLAY indices;
   * the consumer-facing boundary expects RAW. Optional — when absent
   * (legacy fixtures), the identity passthrough is used; correct under
   * no-filter/no-sort.
   */
  displayRowIndexToRaw?: (displayIdx: number) => number;
  /**
   * Canonical DISPLAY row count getter (`[0, displayRowCount)`).
   * Used as the paste-loop termination bound: paste iterates the target
   * rectangle in DISPLAY space starting from `focused.rowIndex` (DISPLAY)
   * and must stop at the last visible row, NOT the last RAW row.
   *
   * Passed as a getter (not a value) because `useEditCallbacks` is invoked
   * BEFORE `useGridTable` in Grid.tsx's render order — the actual
   * `displayRowCount` doesn't exist yet at call time. The getter reads
   * through a ref populated after `useGridTable` runs and is consulted at
   * gesture-time (Ctrl+V), so it always reflects the live filter/sort
   * state. Optional — when absent (legacy fixtures), `rowCount` (RAW) is
   * used; under no-filter/no-sort the two are equal.
   */
  getDisplayRowCount?: () => number;
  cancelEdit: () => void;
  commitEdit: (rowIndex: number, columnId: string, rowRef: any, committedValue?: any) => boolean;
  addChangedCell: (rowIndex: number, columnId: string) => void;
  updateEditValue: (value: string) => void;
  getEditValue: () => string;
  getEditInitialBuffer: () => string;
  getEditFromClear: () => boolean;
  getEditFromTyping: () => boolean;
  navigateByEnter: GridEngineCommands['navigateByEnter'];
  navigateByTab: GridEngineCommands['navigateByTab'];
  clipboardManager: ClipboardManager;
  /** Pro paste and cut. Absent, `handlePaste` / `handleCut` do nothing. */
  clipboardPasteCut?: ClipboardPasteCutActions;
  formulasEnabled: boolean;
  /** Pro formula evaluator; used only when `formulasEnabled`. */
  evaluateFormula?: GridModule['evaluateFormula'];
  rangeSelection: RangeSelection | null;
  /** RAW-keyed row selection straight off engine state.
   *  Projected to DISPLAY at gesture entry before it reaches `ClipboardManager`. */
  selectedRowKeys: ReadonlySet<number>;
  /** Live RAW → DISPLAY map getter for that projection. Absent → identity. */
  getRawToDisplay?: () => ReadonlyMap<number, number>;
  getFocusedCell: () => CellPosition | null;
  editingCell: CellPosition | null;
  lastCommitFailedRef: React.MutableRefObject<boolean>;
  afterCommitEffectRef: React.MutableRefObject<
    ((newRow: number, newColId: string, newColIdx: number) => void) | null
  >;
  /** Screen-reader announcement channel.
   *  Optional with a no-op default so unit-test fixtures that consume this hook directly
   *  don't need to thread the channel; Grid.tsx always passes a real one in production. */
  announce?: (message: string, options?: AnnounceOptions) => void;
  /**
   * Undo/redo middleware dispatcher. When
   * supplied, `handlePaste` / `handleCut` build a single `GridMutation`
   * envelope per gesture (collecting `CellTuple`s into a local accumulator
   * during the `ClipboardManager` callback, then dispatching once at the
   * awaited Promise-resolution boundary) instead of calling `onCellChange` +
   * `addChangedCell` per cell. The dispatcher's `dispatch` invokes both side
   * effects per tuple, preserving the existing consumer-visible callback
   * count.
   */
  mutationDispatcher?: MutationDispatcher;
  /**
   * Reads the current dirty (changed) state of a cell — needed to capture
   * `prevDirty` for paste/cut `CellTuple`s so undo can reverse the dirty
   * marker. Required when `mutationDispatcher` is supplied.
   */
  isCellChanged?: (rowIndex: number, columnId: string) => boolean;
  /**
   * The grid's root element. Tab in an editor at the grid edge commits and then moves focus
   * outside it when `navigation.tabExitsGrid` is on. Optional for fixtures.
   */
  containerRef?: React.RefObject<HTMLElement | null>;
  /**
   * Puts DOM focus back on the cell when Tab / Enter at the edge closes the
   * editor and focus does not leave the grid. Optional for fixtures.
   */
  focusCellDom?: (rowIndex: number, columnId: string, opts?: { editCancelled?: boolean }) => void;
}

// A cell that held a number is remembered (key `rawIndex|columnId`, also read in `useGridColumns`); a cell
// that holds text drops its entry; an empty cell keeps what it had. An empty remembered cell is typed as a
// number. A declared `cellType`, `format.parse` or `format.type` decides the parser first.
function rememberNumberCell(
  memory: Set<string> | undefined,
  rawIndex: number,
  columnId: string,
  value: unknown
): void {
  if (!memory) return;
  if (typeof value === 'number' && Number.isFinite(value)) memory.add(`${rawIndex}|${columnId}`);
  else if (value != null && value !== '') memory.delete(`${rawIndex}|${columnId}`);
}

function typeValueFor(
  rawIndex: number,
  columnId: string,
  value: unknown,
  memory?: Set<string>
): unknown {
  return (value == null || value === '') && memory?.has(`${rawIndex}|${columnId}`) ? 0 : value;
}

const NOOP_ANNOUNCE: NonNullable<UseEditCallbacksOptions['announce']> = () => {};

export function useEditCallbacks({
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
  evaluateFormula,
  rangeSelection,
  selectedRowKeys,
  getRawToDisplay,
  getFocusedCell,
  editingCell,
  lastCommitFailedRef,
  afterCommitEffectRef,
  announce = NOOP_ANNOUNCE,
  mutationDispatcher,
  isCellChanged,
  displayRowIndexToRaw,
  getDisplayRowCount,
  containerRef,
  focusCellDom,
}: UseEditCallbacksOptions) {
  // Function-entry translation helper. Identity passthrough when no
  // map is supplied (legacy fixtures, no-filter/no-sort case).
  const toRaw = useCallback(
    (displayIdx: number): number =>
      displayRowIndexToRaw ? displayRowIndexToRaw(displayIdx) : displayIdx,
    [displayRowIndexToRaw]
  );

  const getRowRef = useCallback(
    (rowIndex: number) => {
      // rowIndex here is RAW canonical (this helper is consumer-
      // facing); callers that pass DISPLAY translate via `toRaw` first.
      return typeof rows === 'number' ? undefined : (rows as readonly any[])[rowIndex];
    },
    [rows]
  );

  const getCanEditCell = useCallback(
    (rowIndex: number, columnId: string) => {
      // This is invoked from interaction paths (mouse/keyboard) where
      // `rowIndex` arrives in DISPLAY space; translate at entry.
      const rawIndex = toRaw(rowIndex);
      return canEditCell(config, isCellEditableProp, rawIndex, columnId, getRowRef(rawIndex));
    },
    [config, isCellEditableProp, getRowRef, toRaw]
  );

  const commitCellWithChangedTracking = useCallback(
    (rowIndex: number, columnId: string, value: any): boolean => {
      // Function-entry translation: `rowIndex` arrives in DISPLAY space
      // (from engine `editingCell` / `focused` fields); translate
      // once and use the RAW canonical for ALL data accesses + the consumer's
      // `onCellChange(rowIndex, …)` dispatch path.
      const rawIndex = toRaw(rowIndex);
      const rowRef = typeof rows === 'number' ? undefined : (rows as readonly any[])[rawIndex];
      const prevValue = getCellValue(rawIndex, columnId);
      rememberNumberCell(numericCells, rawIndex, columnId, prevValue);
      // A date-like editor shows an empty input for a value it cannot read ("TBD", "14:30"), so an
      // empty result from that session is not a clear. Delete/Backspace on the cell still clears.
      // A user who emptied the input (the built-in one, or an app's own editor over a stored text) leaves ' '
      // in the buffer; an untouched built-in editor over a value it cannot read has ''.
      if (
        value == null &&
        engineState.isEditing &&
        !getEditFromClear() &&
        prevValue &&
        getEditValue() !== ' '
      ) {
        const type = (
          columnsWithSelection.find((c, i) => getColumnId(c, i) === columnId) as any
        )?.meta?.format?.type;
        if (
          (type === 'date' || type === 'datetime' || type === 'time') &&
          Number.isNaN(new Date(prevValue as any).getTime())
        ) {
          value = prevValue;
        }
      }
      if (valuesEqual(prevValue, value)) {
        // No-op commit (value unchanged) — silent (no
        // screen-reader announcement).
        cancelEdit();
        lastCommitFailedRef.current = false;
        return true;
      }
      if (!engineState.isEditing) {
        // Direct commit path (e.g. boolean read-state checkbox toggle on editable cells).
        // When a `mutationDispatcher` is supplied, build a single-cell
        // `cell-edit` `GridMutation` and route through the seam so the toggle
        // enters the undo stack. The dispatcher's `dispatch` itself fires
        // `onCellChange` + `addChangedCell` per tuple. When no dispatcher is
        // supplied (legacy test fixture), fall back to the original direct
        // pair so non-Grid consumers of this hook are unaffected.
        //
        // The tuple's `rowIndex` slot is RAW canonical; downstream
        // dispatcher → `onCellChange(rowIndex, …)` matches the consumer
        // contract.
        if (mutationDispatcher) {
          const prevDirty = isCellChanged ? isCellChanged(rawIndex, columnId) : false;
          const mutation: GridMutation = {
            kind: 'cell-edit',
            source: 'commit',
            cells: [
              {
                rowIndex: rawIndex,
                columnId,
                prevValue,
                nextValue: value,
                prevDirty,
                rowRef,
              },
            ],
          };
          mutationDispatcher.dispatch(mutation);
        } else {
          onCellChange(rawIndex, columnId, value, rowRef);
          addChangedCell(rawIndex, columnId);
        }
        lastCommitFailedRef.current = false;
        announce(gridMessages.editSaved(value));
        return true;
      }
      const committed = commitEdit(rawIndex, columnId, rowRef, value);
      lastCommitFailedRef.current = !committed;
      if (committed) {
        addChangedCell(rawIndex, columnId);
        announce(gridMessages.editSaved(value));
      }
      return committed;
    },
    [
      rows,
      getCellValue,
      cancelEdit,
      engineState.isEditing,
      onCellChange,
      commitEdit,
      addChangedCell,
      announce,
      mutationDispatcher,
      isCellChanged,
      toRaw,
      numericCells,
      columnsWithSelection,
      getEditValue,
      getEditFromClear,
    ]
  );

  const commitEditingCellFromInteraction = useCallback(
    (rowIndex: number, columnId: string): boolean => {
      // Function-entry translation: `rowIndex` arrives in DISPLAY space
      // (called from engine `editingCell.rowIndex` and similar sites);
      // translate once and operate uniformly on RAW for ALL `(rows)[…]`
      // reads, consumer `getCellValue`/`commitEdit` dispatches, and the
      // `ValidationContext.rowIndex` (consumer-facing) downstream.
      const rawIndex = toRaw(rowIndex);
      const currentValue = getCellValue(rawIndex, columnId);
      const rawEditValue = getEditValue();
      const colIdx = columnsWithSelection.findIndex((c, idx) => getColumnId(c, idx) === columnId);
      const column = colIdx >= 0 ? columnsWithSelection[colIdx] : null;
      const typeValue = typeValueFor(rawIndex, columnId, currentValue, numericCells);
      if (!column) {
        // Defensive fallback: preserve previous interaction behavior.
        const rowRef = typeof rows === 'number' ? undefined : (rows as readonly any[])[rawIndex];
        const committed = commitEdit(rawIndex, columnId, rowRef);
        lastCommitFailedRef.current = !committed;
        return committed;
      }
      // A toggled built-in checkbox commits its configured value as it is. The column
      // parser would turn the buffer string into a boolean and lose `'Y'` / `1` style values.
      const editor = resolveColumnEditor((column as any)?.meta);
      if (editor.type === 'checkbox') {
        const toggled = checkboxValueFromBuffer(rawEditValue, editor);
        if (toggled) return commitCellWithChangedTracking(rowIndex, columnId, toggled.value);
      }
      const formatType = (column as any)?.meta?.format?.type as string | undefined;
      // datetime always uses Apply/Cancel; date/time only when their commit mode is
      // 'apply'. In these modes click-away discards a picker pick but commits a typed
      // or stepped draft (below).
      const isApplyModeType =
        formatType === 'datetime' ||
        (formatType === 'date' && config?.editing?.dateLike?.dateCommitMode === 'apply') ||
        (formatType === 'time' && config?.editing?.dateLike?.timeCommitMode === 'apply');
      const rowRef = typeof rows === 'number' ? undefined : (rows as readonly any[])[rawIndex];
      const parser = getParserForColumn(column, typeValue, config?.formatting?.defaultLocale, {
        rowIndex: rawIndex,
        columnId,
        row: rowRef,
        column,
        locale: config?.formatting?.defaultLocale,
      });
      const currentTime =
        currentValue instanceof Date
          ? currentValue.getTime()
          : currentValue == null || currentValue === ''
            ? NaN
            : new Date(currentValue as string | number).getTime();
      // A date-like editor puts an ISO string in the buffer. An app's `format.parse` that only reads
      // what a user types answers `undefined` for it: read the ISO string itself then.
      const readDraft = () => {
        // An emptied input clears, whatever the app's parser says about "".
        if (rawEditValue.trim() === '') return null;
        const parsed = parser ? parser(rawEditValue) : null;
        if (parsed !== undefined) return parsed;
        const iso = new Date(rawEditValue);
        if (Number.isNaN(iso.getTime()) || iso.toISOString() !== rawEditValue) return undefined;
        return iso.getTime() === currentTime ? currentValue : iso;
      };
      if (isApplyModeType) {
        // Ok/Cancel mode: a picker pick never reaches the edit buffer (DateEditor
        // keeps it behind the footer), so a buffer that parses holds text the user
        // typed, or a value stepped with ArrowUp/ArrowDown (DateEditor writes the
        // buffer for both). Commit it like an immediate-mode date cell: click-away
        // commits and a stepped value commits on blur like typing.
        // A draft on the same instant as the current value is
        // skipped below (valuesEqual treats a string and a Date as different). Otherwise
        // click-away discards.
        const typed = readDraft();
        // No-op: a draft on the same instant as the current value (an untouched session
        // included) must not turn a string/number cell value into a Date.
        if (
          typed instanceof Date &&
          !isNaN(typed.getTime()) &&
          typed.getTime() !== currentTime
        ) {
          return commitCellWithChangedTracking(rowIndex, columnId, typed);
        }
        // The input was emptied (the buffer holds a date until then): that clears the cell.
        if (rawEditValue.trim() === '' && currentValue != null && currentValue !== '') {
          return commitCellWithChangedTracking(rowIndex, columnId, null);
        }
        cancelEdit();
        lastCommitFailedRef.current = false;
        return true;
      }
      const cellType = getCellTypeForColumn(column, typeValue);
      const isDateLikeCol =
        formatType === 'date' || formatType === 'datetime' || formatType === 'time';
      // No-op edit session: unchanged buffer vs session start must not run parse normalization (e.g. custom format.parse).
      // EXCEPTION 1: when the session was opened by an explicit clearing gesture
      // (Backspace/Delete with `clearBehavior = 'clear'`), the empty initial buffer
      // represents user intent ("clear this cell") rather than "no change yet" — we must
      // skip this no-op suppression so the cleared value persists on commit. Escape still
      // cancels via cancelEdit, restoring the original value as expected.
      // EXCEPTION 2: when the session was opened by a single-character typing gesture
      // ('typing' activation), the typed buffer equals the captured initial buffer by
      // construction — but the user's intent is to commit that typed character, not to
      // treat it as "no change yet." Skip the suppression so the parse normalization runs
      // and the typed value persists on commit.
      const wasOpenedByClear = getEditFromClear();
      const wasOpenedByTyping = getEditFromTyping();
      if (
        !isDateLikeCol &&
        formatType !== 'boolean' &&
        rawEditValue === getEditInitialBuffer() &&
        !wasOpenedByClear &&
        !wasOpenedByTyping
      ) {
        // Pass the ORIGINAL DISPLAY `rowIndex` downstream — the inner helper
        // does its own DISPLAY → RAW translation at its function entry.
        // Double-translation would corrupt the index.
        return commitCellWithChangedTracking(rowIndex, columnId, currentValue);
      }
      let parsedValue: any;
      if (parser) {
        // ' ' is the editor's marker of an emptied input; an app's parser sees the empty string it always saw.
        parsedValue = isDateLikeCol ? readDraft() : parser(rawEditValue === ' ' ? '' : rawEditValue);
      } else if (cellType === 'text') {
        const s = rawEditValue?.trim() ?? '';
        parsedValue = s === '' ? null : s;
      } else {
        parsedValue = rawEditValue.trim() === '' ? null : (parseNumber(rawEditValue) ?? undefined);
      }
      // `undefined`: the text is not a value for the column, so the cell keeps its value.
      return commitCellWithChangedTracking(
        rowIndex,
        columnId,
        parsedValue === undefined ? currentValue : parsedValue
      );
    },
    [
      getCellValue,
      getEditValue,
      getEditInitialBuffer,
      getEditFromClear,
      getEditFromTyping,
      columnsWithSelection,
      rows,
      commitEdit,
      config?.formatting?.defaultLocale,
      config?.editing?.dateLike?.dateCommitMode,
      config?.editing?.dateLike?.timeCommitMode,
      cancelEdit,
      commitCellWithChangedTracking,
      toRaw,
      numericCells,
    ]
  );

  const handleValueChange = useCallback(
    (rowIndex: number, columnId: string, value: any) => {
      commitCellWithChangedTracking(rowIndex, columnId, value);
    },
    [commitCellWithChangedTracking]
  );

  const handleLiveValidateValue = useCallback(
    (rowIndex: number, columnId: string, value: any) => {
      if (!editingCell) return;
      // `editingCell.rowIndex` and the incoming `rowIndex` here are BOTH in
      // DISPLAY space (engine state canonical). Comparison stays
      // in DISPLAY; translation to RAW happens only for the consumer-facing
      // dispatch downstream.
      if (editingCell.rowIndex !== rowIndex || editingCell.columnId !== columnId) return;
      const rawIndex = toRaw(rowIndex);
      const rowRef = getRowRef(rawIndex);
      engineCommands.validateLiveEdit?.(rawIndex, columnId, rowRef, value);
    },
    [editingCell, getRowRef, engineCommands, toRaw]
  );

  const handleSetEditValue = useCallback(
    (_rowIndex: number, _columnId: string, value: string) => {
      updateEditValue(value);
    },
    [updateEditValue]
  );

  const isCellEditableForColumns = useMemo(() => {
    if (!isCellEditableProp) return undefined;
    return (rowIndex: number, columnId: string, _rowOriginal?: any) => {
      // Function-entry translation. Called from `GridBodyCell` /
      // renderer-emitted DISPLAY `rowIndex` (renderers emit
      // DISPLAY); translate at entry so `rows[rawIdx]` and the
      // consumer's `isCellEditableProp(rowIndex, …)` callback both receive
      // RAW canonical.
      const rawIndex = toRaw(rowIndex);
      const rowRef = typeof rows === 'number' ? undefined : (rows as readonly any[])[rawIndex];
      return isCellEditableProp(rawIndex, columnId, rowRef);
    };
  }, [isCellEditableProp, rows, toRaw]);

  // RAW-in evaluator. Sort comparators call it with the table model's `row.index`,
  // which is RAW, and the sort pass's scratch store as `cache`;
  // display and copy go through the DISPLAY-in
  // `evaluateCellForDisplay` below, with no cache.
  const evaluateCellAtRaw = useCallback(
    (rawIndex: number, columnId: string, rawValue: any, cache?: Map<string, unknown>): any => {
      // Cheap pre-check before the per-cell column lookup (formulas start with `=`).
      if (
        !formulasEnabled ||
        !evaluateFormula ||
        typeof rawValue !== 'string' ||
        !rawValue.trimStart().startsWith('=')
      )
        return rawValue;
      const colIdx = resolvedColumns.findIndex(
        (c, idx) => getColumnId(c, idx) === columnId
      );
      if (colIdx < 0) return rawValue;
      const context = {
        getCellValue,
        getColumnIdByIndex: (colIndex: number) => {
          const col = resolvedColumns[colIndex];
          return col ? getColumnId(col, colIndex) : `col-${colIndex}`;
        },
        rowCount,
        columnCount: resolvedColumns.length,
        cache,
      };
      const result = evaluateFormula(rawValue, rawIndex, colIdx, context);
      if (!result) return rawValue;
      if (result.error === 'CIRC') return '#CIRC';
      if (result.error === 'ERROR') return '#ERROR';
      return result.value;
    },
    [formulasEnabled, evaluateFormula, resolvedColumns, getCellValue, rowCount]
  );

  // Function-entry translation. Called from renderer (DISPLAY) AND
  // from `getDisplayValueForCopy` (DISPLAY); translate once so the
  // formula engine origin and `context.getCellValue` (consumer-facing
  // RAW canonical) both operate in RAW coordinates.
  const evaluateCellForDisplay = useCallback(
    (rowIndex: number, columnId: string, rawValue: any): any => {
      const value = evaluateCellAtRaw(toRaw(rowIndex), columnId, rawValue);
      // A formula that evaluated to empty displays as `null`, not `undefined`: EditorHost
      // reads `undefined` as "no display value" and would show the formula text.
      return value === undefined && isFormulaText(rawValue) ? null : value;
    },
    [evaluateCellAtRaw, toRaw]
  );

  const getDisplayValueForCopy = useCallback(
    (rowIndex: number, columnId: string): string => {
      const colIdx = resolvedColumns.findIndex((c, idx) => getColumnId(c, idx) === columnId);
      const column = colIdx >= 0 ? resolvedColumns[colIdx] : undefined;
      if (!column) return '';
      // Function-entry translation. Called from `ClipboardManager.copy`
      // with DISPLAY `rowIndex` (engine state canonical); translate once and
      // use RAW for consumer-facing `getCellValue` + `getRowRef` reads.
      // Downstream `evaluateCellForDisplay` is also DISPLAY-in so we pass the
      // ORIGINAL DISPLAY index — its own function-entry translator handles
      // the RAW conversion. Double-translation would corrupt the index.
      const rawIndex = toRaw(rowIndex);
      const rawValue = getCellValue(rawIndex, columnId);
      const baseValue = evaluateCellForDisplay(rowIndex, columnId, rawValue);
      if (baseValue == null || baseValue === '') return '';
      if (typeof baseValue === 'string' && (baseValue === '#ERROR' || baseValue === '#CIRC')) {
        return baseValue;
      }
      // Unevaluated formula text is copied as text.
      if (isFormulaText(baseValue) && !(column.meta as any)?.format?.display) return baseValue;
      const rowRef = typeof rows === 'number' ? undefined : (rows as readonly any[])[rawIndex];
      const formatter = getFormatterForColumn(column, baseValue, config?.formatting?.defaultLocale, {
        rowIndex: rawIndex,
        columnId,
        row: rowRef,
        column,
        locale: config?.formatting?.defaultLocale,
      });
      return formatter(baseValue);
    },
    [resolvedColumns, getCellValue, evaluateCellForDisplay, config?.formatting?.defaultLocale, rows, toRaw]
  );

  // Clipboard copy boundary translation: wrap `getCellValue` once so the
  // `ClipboardManager.copy` per-cell read loop translates its DISPLAY-space
  // iteration indices (sourced from engine `selectedRows` / `rangeSelection`
  // / `focused.rowIndex`) to RAW before invoking the consumer
  // callback. Under no-filter/no-sort the translation is the identity.
  const getCellValueRawForClipboard = useCallback(
    (displayIdx: number, columnId: string) => getCellValue(toRaw(displayIdx), columnId),
    [getCellValue, toRaw]
  );

  /**
   * Gesture-entry projection of the RAW-keyed row selection into the DISPLAY
   * set `ClipboardManager` expects.
   * `ClipboardManager` is deliberately untouched — it keeps receiving a DISPLAY
   * set and its `Array.from(set).sort()` keeps yielding ascending order, which
   * is now ascending *visible* order. Selected records with no position in the
   * current row model have no display index and drop out here, so a filtered-out
   * record can be neither copied nor cut.
   */
  const projectSelectedRowsToDisplay = useCallback((): Set<number> => {
    const map = getRawToDisplay?.();
    const displayRows = new Set<number>();
    selectedRowKeys.forEach((rawIdx) => {
      const displayIdx = map ? map.get(rawIdx) : rawIdx;
      if (displayIdx !== undefined) displayRows.add(displayIdx);
    });
    return displayRows;
  }, [selectedRowKeys, getRawToDisplay]);

  // `config.clipboard.copy.html` — whether a copy also publishes a `text/html` table.
  // Default on; see `ClipboardCopyConfig`.
  const clipboardCopyOptions = useMemo(
    () => ({ html: config?.clipboard?.copy?.html }),
    [config?.clipboard?.copy?.html]
  );

  const handleCopy = useCallback(() => {
    const promise = clipboardManager.copy(
      getCellValueRawForClipboard,
      resolvedColumns,
      rangeSelection,
      getFocusedCell(),
      projectSelectedRowsToDisplay(),
      unifiedNavColumnIds,
      getDisplayValueForCopy,
      clipboardCopyOptions
    );
    // Copy announces like cut already does, on the
    // same live region. Silent when the copy was a no-op (null result), mirroring
    // cut's clearedCount guard.
    void promise.then((result) => {
      if (result) announce(gridMessages.copied(result.count, result.unit));
    });
  }, [
    clipboardCopyOptions,
    clipboardManager,
    getCellValueRawForClipboard,
    resolvedColumns,
    rangeSelection,
    projectSelectedRowsToDisplay,
    unifiedNavColumnIds,
    getFocusedCell,
    getDisplayValueForCopy,
    announce,
  ]);

  // Right-click menu's Copy ignores `selectedRows` precedence — the menu always
  // operates on the right-clicked cell (or the preserved range when right-click
  // landed inside one). Keyboard Ctrl+C continues to use the existing precedence
  // via `handleCopy` above; this is handed to the module as `copyIgnoringRowSelection`.
  const handleCopyFromContextMenu = useCallback(() => {
    const promise = clipboardManager.copy(
      getCellValueRawForClipboard,
      resolvedColumns,
      rangeSelection,
      getFocusedCell(),
      EMPTY_SELECTED_ROWS,
      unifiedNavColumnIds,
      getDisplayValueForCopy,
      clipboardCopyOptions
    );
    // Same announce parity for the context-menu Copy entry.
    void promise.then((result) => {
      if (result) announce(gridMessages.copied(result.count, result.unit));
    });
  }, [
    clipboardCopyOptions,
    clipboardManager,
    getCellValueRawForClipboard,
    resolvedColumns,
    rangeSelection,
    unifiedNavColumnIds,
    getFocusedCell,
    getDisplayValueForCopy,
    announce,
  ]);

  const handleCut = useCallback(() => {
    // Pro-tier gate. Report-only enforcement: cut proceeds
    // on Basic; the `clipboard.cut` violation, screen-reader announcement, and
    // once-per-session `console.warn` are emitted by the canonical
    // `useLicenseViolations` hook based on `config.clipboard?.cut?.enabled !== false`
    // (computed in `@gridforge/react-pro`'s `proModule`).
    //
    // The per-cell callback below pushes a `CellTuple` into the
    // gesture accumulator instead of firing `onCellChange` + `addChangedCell`
    // directly. At the awaited promise resolution, one `cut` `GridMutation`
    // is built and dispatched once — the dispatcher then loops the tuples
    // performing `onCellChange(null)` and `addChangedCell` per tuple,
    // preserving the existing per-cell consumer contract. Read-only cells are
    // still preserved (no tuple pushed; no mutation, no dirty marker).
    if (!clipboardPasteCut) return;
    let preservedCount = 0;
    let legacyClearedCount = 0;
    const cutTuples: CellTuple[] = [];
    const promise = clipboardPasteCut.cut(
      getCellValueRawForClipboard,
      resolvedColumns,
      rangeSelection,
      getFocusedCell(),
      projectSelectedRowsToDisplay(),
      unifiedNavColumnIds,
      (rowIndex, columnId) => {
        // Function-entry translation. `rowIndex` arrives in DISPLAY
        // space from `ClipboardPasteCut.cut`'s iteration over engine state;
        // translate once and use the RAW canonical for ALL downstream
        // consumer-facing dispatches (`rows[…]`, `canEditCell`,
        // `getCellValue`, `onCellChange`, `addChangedCell`) + the
        // `CellTuple.rowIndex` payload, which is the RAW canonical.
        const rawIndex = toRaw(rowIndex);
        const rowRef = typeof rows === 'number' ? undefined : (rows as readonly any[])[rawIndex];
        if (!canEditCell(config, isCellEditableProp, rawIndex, columnId, rowRef)) {
          // Read-only cell — preserved.
          preservedCount++;
          return;
        }
        const prevValue = getCellValue(rawIndex, columnId);
        rememberNumberCell(numericCells, rawIndex, columnId, prevValue);
        if (prevValue === null) {
          // Already empty — neither cleared nor "preserved" in the user-visible sense.
          return;
        }
        if (mutationDispatcher) {
          // Collect tuple; dispatch is deferred to the gesture boundary below.
          cutTuples.push({
            rowIndex: rawIndex,
            columnId,
            prevValue,
            nextValue: null,
            prevDirty: isCellChanged ? isCellChanged(rawIndex, columnId) : false,
            rowRef,
          });
        } else {
          // Legacy path: no dispatcher attached (test fixture without engine).
          legacyClearedCount++;
          onCellChange(rawIndex, columnId, null, rowRef);
          addChangedCell(rawIndex, columnId);
        }
      },
      getDisplayValueForCopy,
      clipboardCopyOptions
    );
    void promise.then(() => {
      if (mutationDispatcher && cutTuples.length > 0) {
        const mutation: GridMutation = {
          kind: 'cut',
          source: 'cut',
          cells: cutTuples,
        };
        mutationDispatcher.dispatch(mutation);
      }
      const clearedCount = mutationDispatcher ? cutTuples.length : legacyClearedCount;
      if (clearedCount > 0 || preservedCount > 0) {
        announce(gridMessages.cut(clearedCount, preservedCount));
      }
    });
  }, [
    clipboardPasteCut,
    clipboardCopyOptions,
    getCellValue,
    getCellValueRawForClipboard,
    resolvedColumns,
    rangeSelection,
    getFocusedCell,
    projectSelectedRowsToDisplay,
    unifiedNavColumnIds,
    rows,
    config,
    isCellEditableProp,
    onCellChange,
    addChangedCell,
    getDisplayValueForCopy,
    announce,
    mutationDispatcher,
    isCellChanged,
    toRaw,
    numericCells,
  ]);

  const handlePaste = useCallback(() => {
    // Pro-tier gate. Report-only enforcement:
    // paste proceeds on Basic; the `clipboard.paste` violation, screen-reader
    // announcement, and once-per-session `console.warn` are emitted by the canonical
    // `useLicenseViolations` hook based on `config.clipboard?.paste?.enabled !== false`
    // (computed in `@gridforge/react-pro`'s `proModule`).
    //
    // Collect `CellTuple`s into a local accumulator during the per-cell
    // callback. At the awaited promise resolution, build one `paste`
    // `GridMutation` and dispatch once — the dispatcher loops the tuples
    // performing `onCellChange(value)` and `addChangedCell` per tuple,
    // preserving the existing per-cell consumer contract (one `onCellChange`
    // call per pasted cell). 10K-cell paste = one undo entry.
    // Anchor resolution: a paste
    // needs a cell anchor. With a focused cell, that cell (the common path,
    // unchanged). Without one — e.g. after a header select-all, which selects
    // rows but never sets a focused cell — anchor at the FIRST selected row
    // (lowest DISPLAY index; Excel/Sheets/ag-Grid semantic) and the first
    // column that is editable on that row. No selection either → no anchor,
    // keep the historical no-op.
    if (!clipboardPasteCut) return;
    const focusedCell = getFocusedCell();
    // Clicking a row checkbox focuses the row-selection SYSTEM column, which is
    // not a data cell and is absent from `resolvedColumns` — anchoring there
    // pasted the first clipboard line into the LAST-clicked row (measured
    // 2026-08-17: selecting two rows and pasting them back overwrote the second
    // row with the first row's values, and the trailing line fell off the end).
    // A system-column focus is not a paste target, so it defers to the
    // row-selection anchor below.
    const focused =
      focusedCell && focusedCell.columnId === ROW_SELECTION_CHECKBOX_COLUMN_ID
        ? null
        : focusedCell;
    // Paste walks the columns in the order copy writes them: as shown on screen
    // (left pinned, centre, right pinned, after any column reorder), not as declared.
    // Every slot keeps the id the screen gives it. A column with neither `id` nor
    // `accessorKey` has the id `col-<index>`, and the index differs between the declared
    // list and the screen, so only columns with an explicit id are looked up; the others
    // are a bare `{ id }` slot, which pastes as text or by the cell's current type.
    const columnById = new Map<string, GridColumn>();
    for (const c of resolvedColumns as any[]) {
      const id = c.id || c.accessorKey;
      if (id) columnById.set(id, c);
    }
    const visualColumns = unifiedNavColumnIds
      .filter((id) => id !== ROW_SELECTION_CHECKBOX_COLUMN_ID)
      .map((id) => columnById.get(id) ?? ({ id } as GridColumn));
    let anchorRow: number;
    let anchorColIdx: number;
    if (focused) {
      anchorRow = focused.rowIndex;
      const colIdx = visualColumns.findIndex(
        (c, idx) => getColumnId(c, idx) === focused.columnId
      );
      anchorColIdx = colIdx >= 0 ? colIdx : 0;
    } else {
      // `dev` moved row selection to identity keys, so the DISPLAY-space set this anchor
      // scan needs comes from the same projection the copy/cut paths use rather than from a
      // raw `selectedRows` set, which no longer exists.
      const selectedDisplayRows = projectSelectedRowsToDisplay();
      if (selectedDisplayRows.size === 0) return;
      // Lowest DISPLAY index — `Set` iteration order is insertion order, not
      // ascending, so a scan is required (and a loop, not `Math.min(...set)`,
      // which blows the argument limit on large selections).
      anchorRow = Infinity;
      selectedDisplayRows.forEach((displayIdx: number) => {
        if (displayIdx < anchorRow) anchorRow = displayIdx;
      });
      const anchorRaw = toRaw(anchorRow);
      const anchorRowRef =
        typeof rows === 'number' ? undefined : (rows as readonly any[])[anchorRaw];
      anchorColIdx = 0;
      for (let i = 0; i < visualColumns.length; i++) {
        const columnId = getColumnId(visualColumns[i], i);
        if (canEditCell(config, isCellEditableProp, anchorRaw, columnId, anchorRowRef)) {
          anchorColIdx = i;
          break;
        }
      }
    }
    let legacyPastedCount = 0;
    const pasteTuples: CellTuple[] = [];
    // Paste iterates in DISPLAY space starting at the anchor row (DISPLAY
    // per engine canonical). The loop-termination bound must be the
    // DISPLAY count so paste stops at the last visible row (not the last
    // RAW row, which would over-paste into filtered-out records). Under
    // no-filter/no-sort, `displayRowCount === rowCount` so behavior is
    // byte-identical.
    const pasteRowCount = getDisplayRowCount ? getDisplayRowCount() : rowCount;
    const promise = clipboardPasteCut.paste(
      anchorRow,
      anchorColIdx,
      pasteRowCount,
      visualColumns,
      (rowIndex, columnId, value) => {
        // Function-entry translation. `rowIndex` from clipboard iteration
        // is DISPLAY (= `focused.rowIndex + offset`, engine
        // canonical); translate to RAW for consumer-facing dispatches and
        // the `CellTuple.rowIndex` payload (RAW).
        const rawIndex = toRaw(rowIndex);
        const rowRef = typeof rows === 'number' ? undefined : (rows as readonly any[])[rawIndex];
        if (!canEditCell(config, isCellEditableProp, rawIndex, columnId, rowRef)) {
          return;
        }
        // Text that is not a value for the column leaves the cell as it is.
        if (value === undefined) return;
        const prevValue = getCellValue(rawIndex, columnId);
        if (valuesEqual(prevValue, value)) {
          return;
        }
        if (mutationDispatcher) {
          pasteTuples.push({
            rowIndex: rawIndex,
            columnId,
            prevValue,
            nextValue: value,
            prevDirty: isCellChanged ? isCellChanged(rawIndex, columnId) : false,
            rowRef,
          });
        } else {
          // Legacy path: no dispatcher attached (test fixture without engine).
          legacyPastedCount++;
          onCellChange(rawIndex, columnId, value, rowRef);
          addChangedCell(rawIndex, columnId);
        }
      },
      (input, rowIndex, columnId, column) => {
        // Function-entry translation — paste's parser callback receives
        // DISPLAY `rowIndex` from the iteration loop above.
        const rawIndex = toRaw(rowIndex);
        const currentValue = getCellValue(rawIndex, columnId);
        const rowRef = typeof rows === 'number' ? undefined : (rows as readonly any[])[rawIndex];
        // Paste does not go through `commitEdit`: remember a number cell here too.
        rememberNumberCell(numericCells, rawIndex, columnId, currentValue);
        const parser = getParserForColumn(
          column,
          typeValueFor(rawIndex, columnId, currentValue, numericCells),
          config?.formatting?.defaultLocale,
          {
            rowIndex: rawIndex,
            columnId,
            row: rowRef,
            column,
            locale: config?.formatting?.defaultLocale,
          }
        );
        return parser(input);
      }
    );
    void promise.then(() => {
      if (mutationDispatcher && pasteTuples.length > 0) {
        const mutation: GridMutation = {
          kind: 'paste',
          source: 'paste',
          cells: pasteTuples,
        };
        mutationDispatcher.dispatch(mutation);
      }
      const pastedCount = mutationDispatcher ? pasteTuples.length : legacyPastedCount;
      if (pastedCount > 0) {
        announce(gridMessages.pasted(pastedCount));
      }
    });
  }, [
    getFocusedCell,
    projectSelectedRowsToDisplay,
    resolvedColumns,
    unifiedNavColumnIds,
    rowCount,
    getDisplayRowCount,
    rows,
    getCellValue,
    onCellChange,
    addChangedCell,
    config,
    isCellEditableProp,
    clipboardPasteCut,
    announce,
    mutationDispatcher,
    isCellChanged,
    toRaw,
    numericCells,
  ]);

  const tabExitsGrid = config?.navigation?.tabExitsGrid !== false;
  const handleCommitAndNavigate = useCallback(
    (direction: 'up' | 'down' | 'left' | 'right') => {
      if (!editingCell) return;
      if (lastCommitFailedRef.current) {
        lastCommitFailedRef.current = false;
        return;
      }
      const { rowIndex, columnId } = editingCell;
      const colIdx = unifiedNavColumnIds.indexOf(columnId);
      if (colIdx < 0) return;

      let didNavigate = false;
      const onNavigate = (newRow: number, newColId: string) => {
        didNavigate = true;
        const newColIdx = resolvedColumns.findIndex((c, idx) => getColumnId(c, idx) === newColId);
        afterCommitEffectRef.current?.(newRow, newColId, newColIdx >= 0 ? newColIdx : 0);
      };

      if (direction === 'up' || direction === 'down') {
        navigateByEnter(rowIndex, colIdx, { shift: direction === 'up' }, onNavigate);
      } else {
        navigateByTab(rowIndex, colIdx, { shift: direction === 'left' }, onNavigate);
      }

      if (!didNavigate) {
        cancelEdit();
        // Tab at the grid edge commits (above) and then leaves the grid, like
        // Tab on a cell that is not editing. The editor already called preventDefault, so
        // focus is moved here.
        const containerEl = containerRef?.current;
        const from = containerEl?.ownerDocument.activeElement;
        // `focusOutsideGrid` also returns `true` when it kept the key without moving focus
        // so check that focus really moved.
        const left =
          direction !== 'up' &&
          direction !== 'down' &&
          tabExitsGrid &&
          containerEl != null &&
          focusOutsideGrid(containerEl, direction === 'left', unifiedNavColumnIds) &&
          containerEl.ownerDocument.activeElement !== from;
        // Where focus did not leave the grid (Enter at the edge, `tabExitsGrid:
        // false`, or nothing to go to), the editor input unmounts and would drop focus to the
        // page body; put it back on the cell, as Escape does. With nothing after
        // the grid this keeps the cell, while Tab on a cell that is not editing can leave the
        // page when the cell is the grid's last DOM stop.
        if (!left) focusCellDom?.(rowIndex, columnId, { editCancelled: true });
      }
    },
    [
      editingCell,
      unifiedNavColumnIds,
      resolvedColumns,
      navigateByEnter,
      navigateByTab,
      cancelEdit,
      tabExitsGrid,
      containerRef,
      focusCellDom,
    ]
  );

  return {
    getRowRef,
    getCanEditCell,
    commitEditingCellFromInteraction,
    handleValueChange,
    handleLiveValidateValue,
    handleSetEditValue,
    isCellEditableForColumns,
    evaluateCellAtRaw,
    evaluateCellForDisplay,
    getDisplayValueForCopy,
    handleCopy,
    handleCopyFromContextMenu,
    handleCut,
    handlePaste,
    handleCommitAndNavigate,
  };
}
