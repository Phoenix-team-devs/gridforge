import { useState, useCallback, useRef } from 'react';
import type {
  CellPosition,
  EditingConfig,
  CellChangeHandler,
  Validator,
  GridColumn,
} from '../types';
import { validateValue } from '@gridforge/core';
import type { GridMutation, MutationDispatcher } from '../engine/mutationDispatcher';
import type { UseGridEngineOptions } from '../engine/types';

const EMPTY_VALIDATORS: Validator[] = [];

interface UseGridEditingOptions<TData = any> {
  config?: EditingConfig;
  /**
   * The row step, run after the column and editing validators (supplied by the grid from its
   * module). Absent, no row validation runs.
   */
  validateRow?: UseGridEngineOptions['validateRow'];
  onCellChange?: CellChangeHandler<TData>;
  validators?: Validator[];
  getColumn?: (columnId: string) => GridColumn<TData> | null;
  /**
   * Undo/redo middleware dispatcher. When
   * supplied, the commit success path builds a `cell-edit` `GridMutation`
   * envelope (capturing `prevValue` via `getCellValue` BEFORE the mutation,
   * `nextValue` = the committed value, `prevDirty` via `isCellChanged`) and
   * routes through `dispatcher.dispatch(...)` instead of calling `onCellChange`
   * directly. When omitted, the legacy path is used (direct `onCellChange`
   * call; no undo recording) so non-Grid consumers of this hook remain
   * unaffected.
   */
  dispatcher?: MutationDispatcher;
  /**
   * Reads the current cell value. Required when `dispatcher` is supplied — the
   * commit success path captures `prevValue` via this function BEFORE invoking
   * the mutation. Omitted with `dispatcher`: the legacy path is used regardless.
   */
  getCellValue?: (rowIndex: number, columnId: string) => any;
  /**
   * Reads the current dirty (changed) state of a cell. Required when
   * `dispatcher` is supplied — the commit success path captures `prevDirty`
   * via this function so undo can reverse the dirty marker.
   */
  isCellChanged?: (rowIndex: number, columnId: string) => boolean;
}

export function useGridEditing<TData = any>(options: UseGridEditingOptions<TData> = {}) {
  const {
    config,
    validateRow,
    onCellChange,
    validators = EMPTY_VALIDATORS,
    getColumn,
    dispatcher,
    getCellValue,
    isCellChanged,
  } = options;
  const [editingCell, setEditingCell] = useState<CellPosition | null>(null);
  const [editValue, setEditValue] = useState<string>('');
  const [previousValue, setPreviousValue] = useState<any>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const editValueRef = useRef<string>('');
  /** Snapshot of the edit buffer string from `startEdit` (matches EditableCell initial input). Used for no-op session detection with custom `format.parse`. */
  const editSessionInitialBufferRef = useRef<string>('');
  /**
   * True when the edit session was opened by an explicit clearing gesture
   * (Backspace/Delete with `clearBehavior = 'clear'`). The empty initial buffer in
   * such sessions represents user intent ("I want this empty"), not "no change."
   * The commit-path no-op suppression must skip when this is true so the cleared
   * value persists on commit.
   */
  const editSessionFromClearRef = useRef<boolean>(false);
  /**
   * True when the edit session was opened by a single-character typing gesture
   * (printable key in 'typing' activation mode). The initial buffer is the typed
   * character, which by coincidence may equal the existing cell value in
   * single-character cells — the commit-path no-op suppression must skip when
   * this is true so the typed character commits as the new value rather than
   * being treated as "no change yet."
   */
  const editSessionFromTypingRef = useRef<boolean>(false);

  const isEditing = editingCell !== null;

  const runValidationPipeline = useCallback(
    (rowIndex: number, columnId: string, row: any, valueToValidate: any) => {
      const column = getColumn?.(columnId) ?? ({ id: columnId } as any);
      const rowForValidation =
        row != null && typeof row === 'object'
          ? { ...(row as any), [columnId]: valueToValidate }
          : row;
      const context: import('@gridforge/core').ValidationContext = {
        rowIndex,
        columnId,
        row: rowForValidation,
        column,
      };
      const columnValidators = (column as any)?.validators ?? [];
      const editingValidators = [...(config?.validators || []), ...validators];
      const run = (vs: Validator[]) => validateValue(valueToValidate, vs, context);

      if (Array.isArray(columnValidators) && columnValidators.length > 0) {
        const result = run(columnValidators);
        if (!result.valid) return { valid: false as const, error: result.error ?? 'Validation failed' };
      }
      if (editingValidators.length > 0) {
        const result = run(editingValidators);
        if (!result.valid) return { valid: false as const, error: result.error ?? 'Validation failed' };
      }
      const rowError = validateRow?.(rowForValidation, context) ?? null;
      if (rowError !== null) return { valid: false as const, error: rowError };
      return { valid: true as const };
    },
    [getColumn, config?.validators, validators, validateRow]
  );

  const startEdit = useCallback(
    (
      rowIndex: number,
      columnId: string,
      initialValue: any,
      options?: { fromClear?: boolean; fromTyping?: boolean }
    ) => {
      if (!config?.enabled) return;
      setValidationError(null);
      const valueStr = initialValue?.toString() || '';
      editSessionInitialBufferRef.current = valueStr;
      editSessionFromClearRef.current = options?.fromClear === true;
      editSessionFromTypingRef.current = options?.fromTyping === true;
      setEditingCell({ rowIndex, columnId });
      setEditValue(valueStr);
      setPreviousValue(initialValue);
      editValueRef.current = valueStr;
    },
    [config]
  );

  const cancelEdit = useCallback(() => {
    if (!isEditing) return;
    setValidationError(null);
    setEditingCell(null);
    setEditValue('');
    setPreviousValue(null);
    editValueRef.current = '';
    editSessionInitialBufferRef.current = '';
    editSessionFromClearRef.current = false;
    editSessionFromTypingRef.current = false;
  }, [isEditing]);

  /**
   * Routes the post-validation commit through the undo dispatcher when one is
   * supplied: build a `cell-edit` `GridMutation` envelope and call
   * `dispatcher.dispatch(...)`, which itself fires `onCellChange` + the dirty
   * marker. When no dispatcher is supplied (test/legacy callers of this hook),
   * fall through to the direct `onCellChange?.(...)` call so existing
   * non-Grid consumers are unaffected.
   */
  const commitThroughDispatchOrLegacy = useCallback(
    (rowIndex: number, columnId: string, row: any, nextValue: any) => {
      if (dispatcher && getCellValue) {
        const prevValue = getCellValue(rowIndex, columnId);
        const prevDirty = isCellChanged ? isCellChanged(rowIndex, columnId) : false;
        const mutation: GridMutation = {
          kind: 'cell-edit',
          source: 'commit',
          cells: [
            {
              rowIndex,
              columnId,
              prevValue,
              nextValue,
              prevDirty,
              rowRef: row,
            },
          ],
        };
        dispatcher.dispatch(mutation);
      } else {
        onCellChange?.(rowIndex, columnId, nextValue, row);
      }
    },
    [dispatcher, getCellValue, isCellChanged, onCellChange]
  );

  const commitEdit = useCallback(
    (rowIndex: number, columnId: string, row: any, committedValue?: any) => {
      if (!isEditing) return false;
      const valueToValidate = committedValue !== undefined ? committedValue : editValueRef.current;
      const result = runValidationPipeline(rowIndex, columnId, row, valueToValidate);
      if (!result.valid) {
        setValidationError(result.error);
        return false;
      }

      if (committedValue !== undefined) {
        setValidationError(null);
        commitThroughDispatchOrLegacy(rowIndex, columnId, row, committedValue);
        setEditingCell(null);
        setEditValue('');
        setPreviousValue(null);
        editValueRef.current = '';
        editSessionInitialBufferRef.current = '';
        editSessionFromClearRef.current = false;
        editSessionFromTypingRef.current = false;
        return true;
      }
      setValidationError(null);
      const currentValue = editValueRef.current;
      const parsedValue = currentValue === '' ? null : currentValue;
      commitThroughDispatchOrLegacy(rowIndex, columnId, row, parsedValue);
      setEditingCell(null);
      setEditValue('');
      setPreviousValue(null);
      editValueRef.current = '';
      editSessionInitialBufferRef.current = '';
      editSessionFromClearRef.current = false;
      editSessionFromTypingRef.current = false;
      return true;
    },
    [isEditing, commitThroughDispatchOrLegacy, runValidationPipeline]
  );

  const validateLiveEdit = useCallback(
    (rowIndex: number, columnId: string, row: any, currentValue: any) => {
      if (!isEditing) return true;
      const result = runValidationPipeline(rowIndex, columnId, row, currentValue);
      setValidationError(result.valid ? null : result.error);
      return result.valid;
    },
    [isEditing, runValidationPipeline]
  );

  const updateEditValue = useCallback((value: string) => {
    setEditValue(value);
    editValueRef.current = value;
  }, []);

  const syncEditValueRef = useCallback((value: string) => {
    editValueRef.current = value;
  }, []);

  const getEditValue = useCallback(() => editValueRef.current, []);

  const getEditInitialBuffer = useCallback(() => editSessionInitialBufferRef.current, []);

  const getEditFromClear = useCallback(() => editSessionFromClearRef.current, []);

  const getEditFromTyping = useCallback(() => editSessionFromTypingRef.current, []);

  return {
    editingCell,
    editValue,
    previousValue,
    validationError,
    isEditing,
    startEdit,
    cancelEdit,
    commitEdit,
    validateLiveEdit,
    updateEditValue,
    syncEditValueRef,
    getEditValue,
    getEditInitialBuffer,
    getEditFromClear,
    getEditFromTyping,
  };
}
