import React, { forwardRef, useCallback, useImperativeHandle, useRef, useState } from 'react';
import { isChecked } from '@gridforge/core';
import type { CheckboxEditorConfig } from '@gridforge/core';
import { valuesEqual } from '@gridforge/react-core';
import type {
  EditorHandle,
  FocusSelectOpts,
  InitializeOpts,
} from './editorSessions';

/**
 * A click on another cell commits the engine edit buffer, not the editor's own state, so the editor writes one of
 * these tokens there when the user toggles. A token never equals a cell's own text and does not depend on how
 * `checkedValue` / `uncheckedValue` stringify (objects, `''`), so an untouched editor leaves the buffer alone.
 */
const CHECKED_TOKEN = '\u0000gf-checkbox-checked';
const UNCHECKED_TOKEN = '\u0000gf-checkbox-unchecked';

export const checkboxBufferToken = (checked: boolean): string =>
  checked ? CHECKED_TOKEN : UNCHECKED_TOKEN;

/** The configured value a buffer token stands for, or `null` when the buffer is not a token (not toggled). */
export function checkboxValueFromBuffer(
  buffer: string | undefined,
  config: CheckboxEditorConfig
): { value: unknown } | null {
  if (buffer === CHECKED_TOKEN) return { value: config.checkedValue };
  if (buffer === UNCHECKED_TOKEN) return { value: config.uncheckedValue };
  return null;
}

export interface BooleanEditorProps {
  /** Added to / merged over the editor's root (`renderDefaultEditor`). */
  className?: string;
  style?: React.CSSProperties;
  value: any;
  /**
   * Resolved checkbox config from `meta.editor`. Drives initial-checked detection (via
   * `isChecked`) and the value emitted on toggle (`checkedValue` / `uncheckedValue`).
   */
  checkboxConfig: CheckboxEditorConfig;
  isEditing: boolean;
  /** Engine edit buffer, kept in step so a click on another cell commits the toggle. */
  setEditValue: (value: string) => void;
  onValueChange: (v: any) => void;
  onLiveValidateValue?: (v: any) => void;
  onCommitAndNavigate?: (direction: 'up' | 'down' | 'left' | 'right') => void;
  /**
   * Ctrl/Cmd+Enter commits this value into every selected cell. Returns
   * `true` when handled; `false` falls back to plain Enter. Supplied by EditorHost.
   */
  onCommitToSelection?: (value: unknown) => boolean;
  onBlur: (e: React.FocusEvent<HTMLInputElement>) => void;
  onFocusReceived: () => void;
  onArmSkipNextBlurSave: () => void;
  cancelOnEscape?: boolean;
  editorInstanceId: number;
  showValidationError: boolean;
  errorMessageId: string;
  /**
   * Accessible name applied as `aria-label` on the checkbox input.
   */
  ariaLabel?: string;
}

export const BooleanEditor = forwardRef<EditorHandle, BooleanEditorProps>(
  (
    {
      className,
      style,
      value,
      checkboxConfig,
      isEditing,
      setEditValue,
      onValueChange,
      onLiveValidateValue,
      onCommitAndNavigate,
      onCommitToSelection,
      onBlur,
      onFocusReceived,
      onArmSkipNextBlurSave,
      cancelOnEscape = true,
      editorInstanceId,
      showValidationError,
      errorMessageId,
      ariaLabel,
    },
    ref
  ) => {
    const booleanCheckboxRef = useRef<HTMLInputElement | null>(null);
    const boolCheckedRef = useRef(false);
    const [boolChecked, setBoolChecked] = useState(false);
    const isComposingRef = useRef(false);

    // Keep a stable ref to value so imperative handle methods read the latest.
    const valueRef = useRef(value);
    valueRef.current = value;
    // Keep a stable ref to checkboxConfig too — toggle handlers read it after the
    // initial render, so closures need the latest config without re-creation.
    const checkboxConfigRef = useRef(checkboxConfig);
    checkboxConfigRef.current = checkboxConfig;

    const writtenValueForChecked = (next: boolean): any =>
      next ? checkboxConfigRef.current.checkedValue : checkboxConfigRef.current.uncheckedValue;

    useImperativeHandle(
      ref,
      () => ({
        initialize({ value: v, editValue }: InitializeOpts) {
          // Initial checked state uses strict-equality
          // matching against `checkedValue` (not the legacy classifier). Tristate raw-text
          // fallback is unused here since the editor only opens for cells with
          // recognized checked/unchecked values.
          // A remount during the session (virtualised row) shows the toggle the buffer still holds.
          const initialChecked =
            editValue === CHECKED_TOKEN ||
            (editValue !== UNCHECKED_TOKEN && isChecked(v, checkboxConfigRef.current));
          setBoolChecked(initialChecked);
          boolCheckedRef.current = initialChecked;
        },

        focusAndSelect({
          snapshot,
          hasFocusedThisSession,
          editingCellVisibleInViewport,
        }: FocusSelectOpts) {
          const cb = booleanCheckboxRef.current;
          if (!cb) return;
          const shouldFocus =
            document.activeElement !== cb &&
            (!hasFocusedThisSession ||
              document.activeElement === document.body ||
              (!editingCellVisibleInViewport && !!snapshot));
          if (shouldFocus) cb.focus({ preventScroll: true });
        },

        getValue() {
          return writtenValueForChecked(boolCheckedRef.current);
        },

        getAnchorElement() {
          return booleanCheckboxRef.current;
        },

        persistSelection() {
          /* no-op: boolean editor has no cursor position to persist */
        },

        blur() {
          booleanCheckboxRef.current?.blur();
        },
      }),
      [] // all deps are refs or stable setters
    );

    const handleBooleanKeyDown = useCallback(
      (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (isComposingRef.current) return;
        if (e.key === 'Escape' && isEditing) {
          e.preventDefault();
          if (!cancelOnEscape) {
            onValueChange(boolCheckedRef.current ? true : false);
            return;
          }
          onArmSkipNextBlurSave();
          onValueChange(valueRef.current);
          booleanCheckboxRef.current?.blur();
          return;
        }
        if (e.key === 'Enter' && isEditing) {
          e.preventDefault();
          const v = writtenValueForChecked(boolCheckedRef.current);
          // Ctrl/Cmd+Enter writes the value into the whole selection (one undo step).
          if ((e.ctrlKey || e.metaKey) && onCommitToSelection) {
            onArmSkipNextBlurSave();
            if (onCommitToSelection(v)) {
              e.stopPropagation();
              return;
            }
          }
          if (!valuesEqual(v, valueRef.current)) onValueChange(v);
          onArmSkipNextBlurSave();
          onCommitAndNavigate?.(e.shiftKey ? 'up' : 'down');
          return;
        }
        if (e.key === 'Tab' && isEditing) {
          e.preventDefault();
          const v = writtenValueForChecked(boolCheckedRef.current);
          if (!valuesEqual(v, valueRef.current)) onValueChange(v);
          onArmSkipNextBlurSave();
          onCommitAndNavigate?.(e.shiftKey ? 'left' : 'right');
          return;
        }
        if (e.key === ' ') {
          // Prevent space from bubbling to document-level grid keyboard handler.
          e.stopPropagation();
        }
      },
      [
        isEditing,
        cancelOnEscape,
        onValueChange,
        onCommitAndNavigate,
        onCommitToSelection,
        onArmSkipNextBlurSave,
      ]
    );

    return (
      <div
        className={className ? `gf-cell-boolean-editor ${className}` : 'gf-cell-boolean-editor'}
        style={style}
      >
        <input
          ref={booleanCheckboxRef}
          type="checkbox"
          className="gf-cell-boolean-checkbox"
          checked={boolChecked}
          onChange={(ev) => {
            const next = ev.target.checked;
            setBoolChecked(next);
            boolCheckedRef.current = next;
            setEditValue(checkboxBufferToken(next));
            onLiveValidateValue?.(writtenValueForChecked(next));
          }}
          onKeyDown={handleBooleanKeyDown}
          onBlur={onBlur}
          onFocus={() => {
            if (isEditing) onFocusReceived();
          }}
          onCompositionStart={() => {
            isComposingRef.current = true;
          }}
          onCompositionEnd={() => {
            isComposingRef.current = false;
          }}
          aria-label={ariaLabel}
          aria-invalid={showValidationError}
          aria-describedby={showValidationError ? errorMessageId : undefined}
          data-editor-instance-id={editorInstanceId}
        />
      </div>
    );
  }
);

BooleanEditor.displayName = 'BooleanEditor';
