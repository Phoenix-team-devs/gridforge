import { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import type React from 'react';
import { valuesEqual } from '@gridforge/react-core';
import type { EditorHandle, InitializeOpts } from './editorSessions';

/**
 * What a `renderEditCell` editor gets from the frame: the current edit value and the setter
 * (MUI X names).
 */
export interface CustomEditorApi {
  value: any;
  setEditCellValue: (value: any) => void;
  /**
   * The cell's built-in editor with `className` / `style` on its root. Inside this frame (a call
   * made by the developer's own editor) it returns `null`; `EditorHost` handles a call made while
   * `renderEditCell` runs. A `renderEditCell` that switches to it here because the draft changed therefore draws an
   * empty frame (documented in the README).
   */
  renderDefaultEditor: (options?: {
    className?: string;
    style?: React.CSSProperties;
  }) => React.ReactNode;
}

export interface CustomEditorProps {
  /** Calls the developer's `renderEditCell` with the edit value; `EditorHost` checked it is not null. */
  render: (api: CustomEditorApi) => React.ReactNode;
  /** The cell's stored value, the starting edit value unless the edit was opened by typing. */
  value: any;
  parser?: (value: string) => any;
  /** Engine edit buffer, kept in step so a click on another cell commits what the editor holds. */
  setEditValue: (value: string) => void;
  syncEditValueRef?: (value: string) => void;
  onValueChange: (value: any) => void;
  onLiveValidateValue?: (value: any) => void;
  onCommitAndNavigate?: (direction: 'up' | 'down' | 'left' | 'right') => void;
  /**
   * Ctrl/Cmd+Enter commits this value into every selected cell. Returns
   * `true` when handled; `false` falls back to plain Enter. Supplied by EditorHost.
   */
  onCommitToSelection?: (value: unknown) => boolean;
  onBlur: (e: React.FocusEvent<HTMLElement>) => void;
  onFocusReceived: () => void;
  onArmSkipNextBlurSave: () => void;
  cancelOnEscape?: boolean;
}

/**
 * Frame around a developer's own cell editor (`renderEditCell`). It plugs into
 * `EditorHost` through the same `EditorHandle` as the built-in editors, so commit, click-away,
 * validation message and undo are the built-in ones. Enter
 * saves and moves down, Tab saves and moves right, Escape cancels (the engine's cancel; with
 * `cancelOnEscape: false` it saves, as `TextEditor` does). A key the editor stops with
 * `event.stopPropagation()` never reaches this frame or the grid.
 */
export const CustomEditor = forwardRef<EditorHandle, CustomEditorProps>(function CustomEditor(
  {
    render,
    value,
    parser,
    setEditValue,
    syncEditValueRef,
    onValueChange,
    onLiveValidateValue,
    onCommitAndNavigate,
    onCommitToSelection,
    onBlur,
    onFocusReceived,
    onArmSkipNextBlurSave,
    cancelOnEscape = true,
  },
  ref
) {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const draftRef = useRef<any>(value);
  const [draft, setDraft] = useState<any>(value);

  // A string from a text control is parsed by the column's type like a built-in editor's text;
  // any other value (a dropdown's option, a number from a slider) is committed as given.
  // A parser that answers `undefined` ("not a value for the column") keeps the cell's value.
  const toCommit = (v: any) => {
    if (typeof v !== 'string' || !parser) return v;
    const parsed = parser(v);
    return parsed === undefined ? value : parsed;
  };

  const setEditCellValue = (v: any) => {
    draftRef.current = v;
    setDraft(v);
    // Emptying an editor over a stored text leaves ' ', the marker of a deliberate clear (see useEditCallbacks).
    const emptied = (v == null || v === '') && typeof value === 'string' && value !== '';
    const asText = emptied ? ' ' : v == null ? '' : String(v);
    setEditValue(asText);
    syncEditValueRef?.(asText);
    onLiveValidateValue?.(toCommit(v));
  };

  useImperativeHandle(ref, () => ({
    initialize({ value: v }: InitializeOpts) {
      // The editor always starts from the cell value; the key that opened the edit reaches it as
      // `eventKey` and the editor decides (AG Grid model). The engine buffer is set
      // to the same text, so Enter, Tab, a click on another cell and a click outside the grid all
      // commit one value (they used to disagree).
      const start = v;
      draftRef.current = start;
      setDraft(start);
      const asText = start == null ? '' : String(start);
      setEditValue(asText);
      syncEditValueRef?.(asText);
    },
    focusAndSelect() {
      const frame = frameRef.current;
      if (!frame) return;
      // An editor that took focus itself (`autoFocus`) did so before EditorHost reset its
      // focus-received flag for the new session, so report it again: click-away must commit.
      if (frame.contains(document.activeElement)) {
        onFocusReceived();
        return;
      }
      const target = frame.querySelector<HTMLElement>(
        'input, select, textarea, button, [tabindex]:not([tabindex="-1"]), [contenteditable="true"]'
      );
      target?.focus({ preventScroll: true });
    },
    getValue() {
      return toCommit(draftRef.current);
    },
    getAnchorElement() {
      return frameRef.current;
    },
    persistSelection() {},
    blur() {
      const active = document.activeElement as HTMLElement | null;
      if (active && frameRef.current?.contains(active)) active.blur();
    },
  }));

  const commit = () => {
    const next = toCommit(draftRef.current);
    if (!valuesEqual(next, value)) onValueChange(next);
    onArmSkipNextBlurSave();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    // Enter that confirms an IME composition belongs to the editor, as in TextEditor.
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      // Handled here: the grid's document listener must not see it as a new Enter activation once
      // the commit has closed the edit (on the last row it re-opened the editor).
      e.stopPropagation();
      // Ctrl/Cmd+Enter writes the value into the whole selection as one fill (one
      // undo step). No `commit()` first — that would be a second step.
      const d = draftRef.current;
      const notAValue = typeof d === 'string' && !!parser && parser(d) === undefined;
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && onCommitToSelection && !notAValue) {
        onArmSkipNextBlurSave();
        if (onCommitToSelection(toCommit(d))) return;
      }
      commit();
      onCommitAndNavigate?.(
        e.key === 'Enter' ? (e.shiftKey ? 'up' : 'down') : e.shiftKey ? 'left' : 'right'
      );
    } else if (e.key === 'Escape' && !cancelOnEscape) {
      // Same as TextEditor with `cancelOnEscape: false`: save what the editor holds.
      e.preventDefault();
      e.stopPropagation();
      onArmSkipNextBlurSave();
      onValueChange(toCommit(draftRef.current));
    }
  };

  return (
    <div
      ref={frameRef}
      className="gf-cell-editor-custom"
      // Focusable, so a press on the editor's own text focuses the frame and not the cell: the
      // browser's default (text selection, drag) is kept and Enter / Tab / Escape still reach it.
      tabIndex={-1}
      onKeyDown={handleKeyDown}
      onFocus={onFocusReceived}
      onBlur={onBlur}
    >
      {render({ value: draft, setEditCellValue, renderDefaultEditor: () => null })}
    </div>
  );
});
