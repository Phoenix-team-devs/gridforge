import React, {
  memo,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import ReactDOM from 'react-dom';
import type { CellType, FormatType, ColumnFormat } from '@gridforge/core';
import {
  resolveEffectiveHour12ForPicker,
  resolveColumnEditor,
} from '@gridforge/core';
import type { GridTextOverflowMode, EditorDescriptor } from '@gridforge/react-core';
import { DefaultCellContentContext } from '@gridforge/react-core';
import { resolveBadgeFromValue } from '../formatting/badge';
import { isFormulaText } from '../formatting/formulaText';
import { getGridForgePortalRoot } from '../overlay/getPortalRoot';
import { loadCalendar } from '../datePicker/calendarLoader';
import { CheckboxReadView } from './CheckboxReadView';
import { BaseCell } from './BaseCell';
import { TextEditor } from './TextEditor';
import { DateEditor, resolveDatePickerLocaleKey } from './DateEditor';
import { BooleanEditor } from './BooleanEditor';
import { CustomEditor, type CustomEditorApi } from './CustomEditor';
import {
  appliedInitialSelectionSessions,
  focusedEditSessions,
  selectionBySession,
  nextEditorInstanceId,
} from './editorSessions';
import type { EditorHandle } from './editorSessions';

// ---------------------------------------------------------------------------
// Props — identical to the previous EditableCellProps; public API unchanged.
// ---------------------------------------------------------------------------

export interface EditableCellProps {
  value: any;
  /** Optional pre-resolved display value, e.g. for evaluated formulas. */
  displayValue?: any;
  cellType?: CellType;
  formatter?: (value: any) => string;
  parser?: (value: string) => any;
  formatType?: FormatType;
  formatOptions?: ColumnFormat;
  formatPreset?: string;
  formatPresetOptions?: Record<string, unknown>;
  /** Grid `config.formatting.defaultLocale`; used with `formatOptions` for locale-driven hour display in date editors. */
  formattingDefaultLocale?: string;
  /** date-only commit behavior. Defaults to 'immediate' (commit on day-click). */
  dateCommitMode?: 'immediate' | 'apply';
  /** time-only commit behavior. Defaults to 'immediate' (commit on slot-click). */
  timeCommitMode?: 'immediate' | 'apply';
  isEditable: boolean;
  isEditing: boolean;
  isFocused: boolean;
  isInRange: boolean;
  /** Sheets-style perimeter ring: edge classes this cell contributes. */
  rangeEdgeClassName?: string;
  isChanged?: boolean;
  /** Validation error message for the current edit; when set, cell shows invalid state and message. */
  validationError?: string | null;
  /**
   * When true (default), the active editing cell uses the validation message as its native `title` tooltip.
   * When false, validation does not override the cell title (inline message still renders).
   */
  showValidationTooltips?: boolean;
  textAlign?: 'left' | 'right' | 'center';
  /** Built-in display (non-editing) layout; default truncation. */
  displayTextOverflow?: GridTextOverflowMode;
  onStartEdit: () => void;
  onValueChange: (value: any) => void;
  onLiveValidateValue?: (value: any) => void;
  onFocus: (event?: React.MouseEvent | React.FocusEvent) => void;
  onMouseEnter?: (e: React.MouseEvent) => void;
  onCommitAndNavigate?: (direction: 'up' | 'down' | 'left' | 'right') => void;
  /**
   * Resolved editor descriptor for this column. Drives both the edit-mode editor dispatch
   * and the read-mode checkbox-or-not decision.
   */
  editor?: EditorDescriptor;
  /** A `contextmenu` on this cell; inside the grid `useGridColumns` supplies it. */
  onContextMenu?: (event: React.MouseEvent) => void;
  rowIndex: number;
  columnId: string;
  /**
   * Accessible name for the editor's input element — used as `aria-label` so screen readers
   * announce "edit text, Email, foo@bar.com" instead of "edit text, foo@bar.com" (no column
   * context). Resolved by `useGridColumns` from `column.header` when it's a string, falling
   * back to `column.id`.
   */
  columnAccessibleName?: string;
  editValue: string;
  setEditValue: (value: string) => void;
  /** Updates edit value ref only (no re-render). Used during typing to avoid cursor jump. */
  syncEditValueRef?: (value: string) => void;
  cellStyleOverride?: React.CSSProperties;
  /** Whether Escape cancels editing. Defaults to true. */
  cancelOnEscape?: boolean;
  /** Ref: interaction id when this edit was opened (blur from same interaction is ignored). */
  editOpenedByInteractionIdRef?: React.MutableRefObject<number | null>;
  /** Ref: latest pointer interaction id. */
  interactionIdRef?: React.MutableRefObject<number>;
  /** Activation source for this edit session. */
  editActivationSource?: 'pointer' | 'typing' | 'keyboard' | null;
  /** Monotonic id for this edit session from Grid. */
  editSessionId?: number;
  /** If true, do not render the live editor DOM inline. */
  suppressEditorDom?: boolean;
  /** Whether active editing row exists in virtual rows. */
  editingRowInVirtualItems?: boolean;
  /** Whether active editing row is visible in viewport. */
  editingCellVisibleInViewport?: boolean;
  /**
   * A developer's own editor (`renderEditCell`): called with the edit value and its
   * setter while editing. Returning `null` / `undefined` keeps the built-in editor.
   * @internal Wired by the grid from `renderEditCell`; not a prop to set on `EditableCell` directly.
   */
  customEditor?: (api: CustomEditorApi) => React.ReactNode;
  /**
   * What a `renderCell` that called `renderDefaultCell` returned; it replaces the read view's
   * built-in content, which it draws through `DefaultCellContentContext`.
   * @internal Wired by the grid; not a prop to set on `EditableCell` directly.
   */
  appContent?: React.ReactNode;
  /** Initial caret/selection when edit opens (non-typing only). Default select-all. */
  editStartMode?: 'select-all' | 'caret-end';
  /**
   * True when this edit session was opened by an explicit clearing gesture
   * (Backspace/Delete with `clearBehavior = 'clear'`). Threaded through to TextEditor
   * so its `getCurrentValue` skips the no-op suppression — letting the cleared value
   * persist on commit instead of reverting to the original cell value.
   */
  fromClear?: boolean;
  /**
   * True when this edit session was opened by a single-character typing gesture
   * ('typing' activation). Threaded through to TextEditor so its `getCurrentValue`
   * skips the no-op suppression — letting the typed character commit even when it
   * coincidentally equals the existing buffer.
   */
  fromTyping?: boolean;
}

/**
 * `Ctrl/Cmd+Enter` while editing commits the editor's value into every
 * selected cell (Excel/Sheets). The grid provides the handler; each built-in editor
 * calls it from its Enter branch with the value plain Enter would commit. It returns
 * `true` when it handled the key (filled, or the value failed validation and the
 * editor stays open), `false` to fall back to plain Enter (no range, a 1×1 range,
 * fill inactive, or a range crossing a pinned pane). Provided through context rather
 * than a cell prop so the grid's cell-prop plumbing is untouched.
 * @internal Grid wiring only; not part of the public API.
 */
export const CommitToSelectionContext = React.createContext<((value: unknown) => boolean) | null>(
  null
);

// ---------------------------------------------------------------------------
// EditorHost
// ---------------------------------------------------------------------------

export const EditorHost = memo<EditableCellProps>(
  ({
    value,
    displayValue: displayValueProp,
    cellType = 'number',
    formatter,
    parser,
    formatType,
    formatOptions,
    formatPreset,
    formatPresetOptions,
    formattingDefaultLocale,
    dateCommitMode = 'immediate',
    timeCommitMode = 'immediate',
    isEditable,
    isEditing,
    isFocused,
    isInRange,
    rangeEdgeClassName,
    isChanged,
    validationError,
    showValidationTooltips = true,
    textAlign: textAlignProp,
    displayTextOverflow = 'truncate',
    onStartEdit: _onStartEdit,
    onValueChange,
    onLiveValidateValue,
    onFocus,
    onMouseEnter,
    onCommitAndNavigate,
    onContextMenu,
    editor,
    rowIndex,
    columnId,
    columnAccessibleName,
    editValue,
    setEditValue,
    syncEditValueRef,
    cellStyleOverride,
    cancelOnEscape = true,
    editOpenedByInteractionIdRef,
    interactionIdRef,
    editActivationSource,
    editSessionId,
    suppressEditorDom = false,
    editingCellVisibleInViewport,
    editStartMode = 'select-all',
    fromClear,
    fromTyping,
    customEditor,
    appContent,
  }) => {
    // -----------------------------------------------------------------------
    // Session key
    // -----------------------------------------------------------------------

    const sessionKey =
      editSessionId != null ? `${editSessionId}:${rowIndex}:${columnId}` : null;

    // Resolved `aria-label` for the editor's input element. Falls back to `columnId` when
    // `columnAccessibleName` is not supplied (e.g. legacy consumers using EditorHost directly
    // without going through useGridColumns).
    const editorAriaLabel = columnAccessibleName ?? columnId;

    // Ctrl/Cmd+Enter while editing — commit into the whole selection.
    const commitToSelection = useContext(CommitToSelectionContext);

    // -----------------------------------------------------------------------
    // Refs
    // -----------------------------------------------------------------------

    const editorHandleRef = useRef<EditorHandle | null>(null);
    const hasInitializedForEditRef = useRef(false);
    const skipNextBlurSaveRef = useRef(false);
    const inputHasReceivedFocusRef = useRef(false);
    const editorInstanceIdRef = useRef(nextEditorInstanceId());

    // -----------------------------------------------------------------------
    // State
    // -----------------------------------------------------------------------

    const [validationOverlay, setValidationOverlay] = useState<{
      top: number;
      left: number;
      visible: boolean;
    }>({ top: 0, left: 0, visible: false });

    // What a built-in editor wrapped by `renderDefaultEditor` holds, read through its
    // handle after each change, so `renderEditCell` re-renders with the value being typed. Only the wrapped path
    // reports it (an unwrapped built-in editor does not re-render the cell per key). Cleared when the edit ends.
    const [liveEdit, setLiveEdit] = useState<{ value: any } | null>(null);
    if (!isEditing && liveEdit !== null) setLiveEdit(null);

    // -----------------------------------------------------------------------
    // Derived values
    // -----------------------------------------------------------------------

    const textAlign = textAlignProp ?? (cellType === 'text' ? 'left' : 'right');
    const errorMessageId = useId();
    const showValidationError = Boolean(isEditing && validationError);

    // Editor type drives dispatch (not formatType).
    // `useGridColumns` is the canonical resolution path and passes `editor` explicitly. When
    // EditorHost is rendered standalone (e.g. tests, custom render paths) without `editor`,
    // fall back to deriving from `formatType` via the same resolver — preserves single source
    // of truth for default-editor mapping.
    const resolvedEditor: EditorDescriptor = editor ?? resolveColumnEditor({ format: formatType ? { type: formatType } : undefined } as any);
    const isDateLikeEditor =
      resolvedEditor.type === 'date' || resolvedEditor.type === 'datetime' || resolvedEditor.type === 'time';
    const isCheckboxEditor = resolvedEditor.type === 'checkbox';
    const checkboxConfig = resolvedEditor.type === 'checkbox' ? resolvedEditor : null;
    const shouldRenderEditorDom = isEditing && !suppressEditorDom;

    const pickerRawLocale = formatOptions?.locale ?? formattingDefaultLocale;
    const pickerLocaleKey = resolveDatePickerLocaleKey(pickerRawLocale);
    const pickerUses12Hour = resolveEffectiveHour12ForPicker({
      hour12: formatOptions?.hour12,
      hourCycle: formatOptions?.hourCycle,
      locale: formatOptions?.locale,
      defaultLocale: formattingDefaultLocale,
    });

    // -----------------------------------------------------------------------
    // armSkipNextBlurSave — prevents double-commit after explicit key commits
    // -----------------------------------------------------------------------

    const armSkipNextBlurSave = useCallback(() => {
      skipNextBlurSaveRef.current = true;
      setTimeout(() => {
        skipNextBlurSaveRef.current = false;
      }, 0);
    }, []);

    // -----------------------------------------------------------------------
    // Edit lifecycle effect
    // -----------------------------------------------------------------------

    useLayoutEffect(() => {
      if (isEditing) {
        if (!hasInitializedForEditRef.current) {
          hasInitializedForEditRef.current = true;
          inputHasReceivedFocusRef.current = false;
          // Synchronously initialise the editor's internal state so that the
          // controlled input displays the correct value on the first paint.
          editorHandleRef.current?.initialize({
            value,
            editValue,
            formatter,
            formatType,
          });
          // Focus and selection restoration happens after the DOM has settled.
          setTimeout(() => {
            const snapshot = sessionKey ? selectionBySession.get(sessionKey) : undefined;
            const hasFocusedThisSession = !!(
              sessionKey && focusedEditSessions.has(sessionKey)
            );
            editorHandleRef.current?.focusAndSelect({
              sessionKey,
              snapshot,
              hasFocusedThisSession,
              editActivationSource,
              editingCellVisibleInViewport,
              editStartMode,
            });
            if (sessionKey) focusedEditSessions.add(sessionKey);
          }, 0);
        }
      } else {
        // Edit ended — clean up session singletons and EditorHost-level guards.
        if (sessionKey) {
          appliedInitialSelectionSessions.delete(sessionKey);
          focusedEditSessions.delete(sessionKey);
          selectionBySession.delete(sessionKey);
        }
        hasInitializedForEditRef.current = false;
        inputHasReceivedFocusRef.current = false;
        skipNextBlurSaveRef.current = false;
      }
    }, [
      isEditing,
      value,
      editValue,
      formatter,
      formatType,
      sessionKey,
      editActivationSource,
      editingCellVisibleInViewport,
      editStartMode,
    ]);

    // -----------------------------------------------------------------------
    // Validation overlay positioning
    // -----------------------------------------------------------------------

    useLayoutEffect(() => {
      if (!showValidationError) {
        setValidationOverlay((prev) =>
          prev.visible ? { ...prev, visible: false } : prev
        );
        return;
      }

      const update = () => {
        const anchor = editorHandleRef.current?.getAnchorElement() ?? null;
        if (!anchor) {
          setValidationOverlay((prev) =>
            prev.visible ? { ...prev, visible: false } : prev
          );
          return;
        }
        const rect = anchor.getBoundingClientRect();
        setValidationOverlay({
          top: Math.round(rect.bottom + 6),
          left: Math.round(rect.left),
          visible: rect.width > 0 && rect.height > 0,
        });
      };

      update();
      window.addEventListener('resize', update);
      window.addEventListener('scroll', update, true);
      return () => {
        window.removeEventListener('resize', update);
        window.removeEventListener('scroll', update, true);
      };
    }, [showValidationError, isEditing]);

    // -----------------------------------------------------------------------
    // Event handlers
    // -----------------------------------------------------------------------

    const handleFocus = useCallback(
      (e: React.FocusEvent<HTMLDivElement>) => {
        if (!isEditing) {
          onFocus(e);
        }
      },
      [isEditing, onFocus]
    );

    // Child must not bypass activation: do not start edit here.
    const handleDoubleClick = useCallback((e?: React.MouseEvent) => {
      e?.preventDefault?.();
    }, []);

    const handleBlur = useCallback(
      (e: React.FocusEvent<HTMLElement>) => {
        const relatedTarget = e.relatedTarget as HTMLElement | null;
        const target = e.target as Node | null;

        // Ignore blur from the same interaction that opened edit.
        if (
          editOpenedByInteractionIdRef?.current != null &&
          interactionIdRef &&
          interactionIdRef.current === editOpenedByInteractionIdRef.current
        ) {
          return;
        }

        // Find the cell element that contains this input.
        const cellElement = e.currentTarget.closest('.gf-cell');
        const skipSameCell = Boolean(
          cellElement && relatedTarget && cellElement.contains(relatedTarget)
        );

        // Lifecycle guard: ignore blur when the input was removed from the DOM
        // (e.g. StrictMode unmount). When the user clicks away, the input is
        // still in the document when blur fires.
        if (target && !document.contains(target)) return;

        // If focus is moving to something within the same cell, skip.
        if (skipSameCell) return;

        // If focus moved into the gridforge portal (e.g. the date picker calendar rendered
        // in a portal via popperContainer), the user is still interacting with the editor —
        // do not commit on this blur. Day cells in react-datepicker have tabIndex=-1 so they
        // receive focus on click, and the blur fires with relatedTarget = the day element.
        //
        // `document.activeElement` is checked as well as `relatedTarget`:
        // ↑/↓ with the calendar open makes react-datepicker call `.focus()` on the selected
        // day, and not every browser fills `relatedTarget` for programmatic focus moves. By
        // the time `focusout` handlers run the document's active element IS the day node, so
        // this closes the null-relatedTarget hole without touching the genuine click-away
        // path (there, focus lands on `<body>`, which is never inside the portal).
        const portalRoot = getGridForgePortalRoot();
        if (
          portalRoot &&
          ((relatedTarget && portalRoot.contains(relatedTarget)) ||
            (document.activeElement && portalRoot.contains(document.activeElement)))
        )
          return;

        // Ignore blur before the input ever received focus (e.g. StrictMode
        // unmount before setTimeout(0) focus runs).
        if (!inputHasReceivedFocusRef.current) return;

        // Do not treat blur as "save on blur" when blur is a consequence of an
        // explicit commit+navigate or cancel path (Enter / Tab / Escape).
        if (skipNextBlurSaveRef.current) {
          skipNextBlurSaveRef.current = false;
          return;
        }

        if (isEditing && hasInitializedForEditRef.current) {
          const commitValue = editorHandleRef.current?.getValue() ?? null;
          onValueChange(commitValue);
        }
      },
      [isEditing, onValueChange, editOpenedByInteractionIdRef, interactionIdRef]
    );

    const handleBooleanReadToggle = useCallback(
      (next: boolean) => {
        if (!isEditable || isEditing) return;
        // Toggle writes the configured
        // checkedValue / uncheckedValue (not the raw boolean), so consumers using
        // `'Y'` / `'N'` data get their representation back.
        const written = next
          ? (checkboxConfig?.checkedValue ?? true)
          : (checkboxConfig?.uncheckedValue ?? false);
        onValueChange(written);
      },
      [isEditable, isEditing, onValueChange, checkboxConfig]
    );

    const handleBooleanReadKeyDown = useCallback(
      (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === ' ') {
          e.stopPropagation();
        }
      },
      []
    );

    const handleEditorFocusReceived = useCallback(() => {
      inputHasReceivedFocusRef.current = true;
    }, []);

    // -----------------------------------------------------------------------
    // Display computed values (non-editing read view)
    // -----------------------------------------------------------------------

    // The `.gf-cell` is `display: flex` (base.css), so `text-align` alone only
    // positions text within block-sized children. Intrinsic-width children (badges,
    // checkbox view, etc.) are flex items positioned by `justify-content`. Map the
    // resolved `textAlign` to the matching flex `justify-content` so both align consistently.
    const justifyContent =
      textAlign === 'center' ? 'center' : textAlign === 'right' ? 'flex-end' : 'flex-start';
    const cellStyle: React.CSSProperties = {
      ...cellStyleOverride,
      textAlign,
      justifyContent,
      cursor: isEditable ? 'pointer' : 'default',
    };

    const bodyStateClassName = [
      isChanged && !isEditing ? 'gf-cell-changed' : '',
      suppressEditorDom && isEditing ? 'gf-cell-underlay-hidden' : '',
      // A control the app put next to the built-in content keeps its focus.
      appContent !== undefined && !isEditing ? 'gf-cell-app-content' : '',
    ]
      .filter(Boolean)
      .join(' ');

    const baseValueForDisplay = displayValueProp !== undefined ? displayValueProp : value;

    const isErrorLike =
      typeof baseValueForDisplay === 'string' &&
      (baseValueForDisplay === '#ERROR' || baseValueForDisplay === '#CIRC');

    // Unevaluated formula text skips the built-in formatter.
    const isLiteralFormula = isFormulaText(baseValueForDisplay) && !formatOptions?.display;

    const displayFormattedValue =
      !isErrorLike && !isLiteralFormula && formatter
        ? formatter(baseValueForDisplay)
        : typeof baseValueForDisplay === 'number'
          ? baseValueForDisplay.toLocaleString()
          : baseValueForDisplay?.toString() || '';

    const badge =
      formatPreset === 'badge'
        ? resolveBadgeFromValue(value, {
            badges: (formatPresetOptions as any)?.badges,
            normalizeCase: (formatPresetOptions as any)?.normalizeCase,
          })
        : null;

    // When editor is checkbox, the read view ALWAYS renders the checkbox (checked /
    // unchecked; an out-of-spec value is unchecked). No text fallback.
    const renderCheckboxReadView = checkboxConfig != null;

    const truncateTitle =
      !isEditing &&
      !badge &&
      displayTextOverflow === 'truncate' &&
      String(displayFormattedValue).length > 0 &&
      !renderCheckboxReadView
        ? String(displayFormattedValue)
        : undefined;

    const cellTitle =
      showValidationError && validationError && showValidationTooltips
        ? validationError
        : truncateTitle;

    const displayTextClass =
      displayTextOverflow === 'wrap'
        ? 'gf-cell-text gf-cell-text--wrap'
        : 'gf-cell-text gf-cell-text--truncate';

    // The built-in editor for this column; `extra` comes from `renderDefaultEditor(options)`.
    // `live` (the `renderDefaultEditor` path) also reports each change of the editor's value to `liveEdit`.
    // Only a mounted built-in editor reports: when `renderEditCell` calls `renderDefaultEditor` and returns something
    // else (documented misuse), no editor handle exists and `value` stays the start value (re-check round 3).
    const reportLiveValue = () => {
      const handle = editorHandleRef.current;
      if (handle) setLiveEdit({ value: handle.getValue() });
    };
    const renderBuiltInEditor = (
      extra?: { className?: string; style?: React.CSSProperties },
      live = false
    ) => {
      const sync = live
        ? (v: string) => {
            syncEditValueRef?.(v);
            reportLiveValue();
          }
        : syncEditValueRef;
      const liveValidate = live
        ? (v: any) => {
            onLiveValidateValue?.(v);
            reportLiveValue();
          }
        : onLiveValidateValue;
      return isDateLikeEditor ? (
        <DateEditor
          ref={editorHandleRef}
          className={extra?.className}
          style={extra?.style}
          value={value}
          formatType={resolvedEditor.type as 'date' | 'datetime' | 'time'}
          formatOptions={formatOptions}
          parser={parser}
          dateCommitMode={dateCommitMode}
          timeCommitMode={timeCommitMode}
          pickerLocaleKey={pickerLocaleKey}
          pickerUses12Hour={pickerUses12Hour}
          formattingDefaultLocale={formattingDefaultLocale}
          isEditing={isEditing}
          syncEditValueRef={sync}
          onValueChange={onValueChange}
          onCommitAndNavigate={onCommitAndNavigate}
          onCommitToSelection={commitToSelection ?? undefined}
          onBlur={handleBlur}
          onFocusReceived={handleEditorFocusReceived}
          onArmSkipNextBlurSave={armSkipNextBlurSave}
          cancelOnEscape={cancelOnEscape}
          editOpenedByInteractionIdRef={editOpenedByInteractionIdRef}
          interactionIdRef={interactionIdRef}
          editStartMode={editStartMode}
          ariaLabel={editorAriaLabel}
          showValidationError={showValidationError}
          errorMessageId={errorMessageId}
        />
      ) : isCheckboxEditor && checkboxConfig != null ? (
        <BooleanEditor
          ref={editorHandleRef}
          className={extra?.className}
          style={extra?.style}
          value={value}
          checkboxConfig={checkboxConfig}
          isEditing={isEditing}
          setEditValue={setEditValue}
          onValueChange={onValueChange}
          onLiveValidateValue={liveValidate}
          onCommitAndNavigate={onCommitAndNavigate}
          onCommitToSelection={commitToSelection ?? undefined}
          onBlur={handleBlur}
          onFocusReceived={handleEditorFocusReceived}
          onArmSkipNextBlurSave={armSkipNextBlurSave}
          cancelOnEscape={cancelOnEscape}
          editorInstanceId={editorInstanceIdRef.current}
          showValidationError={showValidationError}
          errorMessageId={errorMessageId}
          ariaLabel={editorAriaLabel}
        />
      ) : (
        <TextEditor
          ref={editorHandleRef}
          className={extra?.className}
          style={extra?.style}
          cellType={cellType}
          formatType={formatType}
          value={value}
          parser={parser}
          formatter={formatter}
          isEditing={isEditing}
          editValue={editValue}
          setEditValue={setEditValue}
          syncEditValueRef={sync}
          onValueChange={onValueChange}
          onLiveValidateValue={liveValidate}
          onCommitAndNavigate={onCommitAndNavigate}
          onCommitToSelection={commitToSelection ?? undefined}
          onBlur={handleBlur}
          onFocusReceived={handleEditorFocusReceived}
          onArmSkipNextBlurSave={armSkipNextBlurSave}
          cancelOnEscape={cancelOnEscape}
          editStartMode={editStartMode}
          editorInstanceId={editorInstanceIdRef.current}
          showValidationError={showValidationError}
          errorMessageId={errorMessageId}
          textAlign={textAlign}
          sessionKey={sessionKey}
          fromClear={fromClear}
          fromTyping={fromTyping}
          ariaLabel={editorAriaLabel}
        />
      );
    };

    // A developer's editor replaces the built-in one unless `renderEditCell` returns
    // nothing for this cell. Probed with the starting value; the frame renders it with the live one.
    // A `renderEditCell` that calls `renderDefaultEditor` gets the built-in editor to wrap or
    // style; its result is rendered as is, without the frame (the built-in editor handles its own keys).
    // On that path `value` is the value the wrapped editor holds (`liveEdit`), the start value until it changes.
    let defaultEditorUsed = false;
    const customEditorNode =
      customEditor && isEditing
        ? customEditor({
            value: liveEdit ? liveEdit.value : value,
            setEditCellValue: () => {},
            renderDefaultEditor: (options) => {
              if (defaultEditorUsed) return null;
              defaultEditorUsed = true;
              return renderBuiltInEditor(options, true);
            },
          })
        : null;
    // The developer's own editor, in the frame; otherwise the built-in editor (wrapped, or plain when
    // `renderEditCell` returned nothing, also after calling `renderDefaultEditor`).
    const useDeveloperFrame = customEditorNode != null && !defaultEditorUsed;

    // A press on content around the wrapped editor leaves focus on the cell. Enter, Tab and Escape
    // there go back to the editor's control, which then handles the same key as if it had kept focus;
    // focus leaving the cell from there is the editor's blur, so a click outside the grid saves.
    const handleWrappedEditorKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.target !== e.currentTarget || !['Enter', 'Tab', 'Escape'].includes(e.key)) return;
      // The built-in editor's own input, not one the developer put around it.
      const control = e.currentTarget.querySelector<HTMLInputElement>(
        '.gf-cell-boolean-checkbox, .gf-datepicker-input, [data-gf-text-editor] > input'
      );
      if (!control) return;
      control.focus({ preventScroll: true });
      e.preventDefault();
      e.stopPropagation();
      control.dispatchEvent(new KeyboardEvent('keydown', e.nativeEvent));
    };
    const handleWrappedEditorBlur = (e: React.FocusEvent<HTMLDivElement>) => {
      if (e.target === e.currentTarget) handleBlur(e);
    };

    // No change event fires when the wrapped editor opens, so an edit started by a
    // typed key or Delete (the editor opens on that key's buffer) would show `renderEditCell` the stored value until
    // the next key. Report the editor's value once, right after the edit lifecycle effect above has initialised it
    // (layout effects run in declaration order), so `value` is the value the editor holds from the first
    // paint. For other starts it is the stored value as the editor holds it; date editors also report from `initialize`.
    // Keyed on the flag and `liveEdit`, so a cell outside the `renderDefaultEditor` path (the flag stays `false`)
    // does no work on its renders (qa-verifier, 2026-11-29).
    useLayoutEffect(() => {
      if (defaultEditorUsed && liveEdit === null) reportLiveValue();
      // eslint-disable-next-line react-hooks/exhaustive-deps -- `reportLiveValue` reads the editor handle ref only
    }, [defaultEditorUsed, liveEdit]);

    // An editable date cell starts the calendar download at edit start, so the first
    // calendar open rarely waits. Focus alone loads nothing: in the grid, body rows are memo'd against
    // pure focus moves, so `isFocused` does not change on a click or arrow key. Does not touch
    // initialize / focusAndSelect. Every built-in date editor loads it (plain, wrapped by
    // `renderDefaultEditor`, or kept because `renderEditCell` returned nothing); only the developer frame does not.
    const preloadCalendar = !useDeveloperFrame;
    useEffect(() => {
      if (isEditing && isDateLikeEditor && isEditable && preloadCalendar) void loadCalendar();
    }, [isEditing, isDateLikeEditor, isEditable, preloadCalendar]);

    // The read view's built-in content; `extra` comes from `renderDefaultCell(options)`.
    const renderReadContent = (extra?: { className?: string; style?: React.CSSProperties }) =>
      renderCheckboxReadView && checkboxConfig != null ? (
          // Editor wins over format preset in read mode in both states (checked /
          // unchecked; an out-of-spec value is unchecked).
          <CheckboxReadView
            value={baseValueForDisplay}
            checkboxConfig={checkboxConfig}
            className={extra?.className}
            style={extra?.style}
            textClassName={displayTextClass}
            textStyle={
              value === null || value === 0
                ? { color: 'var(--gf-text-secondary, #9ca3af)' }
                : undefined
            }
            isInteractive={isEditable && !isEditing}
            onToggle={handleBooleanReadToggle}
            onKeyDown={handleBooleanReadKeyDown}
          />
        ) : badge ? (
          <span
            className={`gf-badge gf-badge--${badge.variant}${extra?.className ? ` ${extra.className}` : ''}`}
            style={extra?.style}
          >
            {badge.label}
          </span>
        ) : (
          <span
            className={extra?.className ? `${displayTextClass} ${extra.className}` : displayTextClass}
            style={
              value === null || value === 0
                ? { color: 'var(--gf-text-secondary, #9ca3af)', ...extra?.style }
                : extra?.style
            }
          >
            {displayFormattedValue}
          </span>
        );

    // -----------------------------------------------------------------------
    // Render
    // -----------------------------------------------------------------------

    return (
      <BaseCell
        className={bodyStateClassName}
        isEditing={isEditing}
        editingChrome={suppressEditorDom && isEditing ? false : undefined}
        focusChrome={suppressEditorDom && isEditing ? false : undefined}
        rangeChrome={suppressEditorDom && isEditing ? false : undefined}
        invalidChrome={suppressEditorDom && showValidationError ? false : undefined}
        isFocused={isFocused}
        isInRange={isInRange}
        rangeEdgeClassName={rangeEdgeClassName}
        isInvalid={showValidationError}
        onFocus={handleFocus}
        onDoubleClick={handleDoubleClick}
        onMouseEnter={onMouseEnter}
        onKeyDown={defaultEditorUsed ? handleWrappedEditorKeyDown : undefined}
        onBlur={defaultEditorUsed ? handleWrappedEditorBlur : undefined}
        onContextMenu={onContextMenu}
        style={cellStyle}
        dataRowIndex={rowIndex}
        dataColumnId={columnId}
        title={cellTitle}
      >
        {shouldRenderEditorDom && useDeveloperFrame ? (
          <CustomEditor
            ref={editorHandleRef}
            render={(api) => customEditor!(api)}
            value={value}
            parser={parser}
            setEditValue={setEditValue}
            syncEditValueRef={syncEditValueRef}
            onValueChange={onValueChange}
            onLiveValidateValue={onLiveValidateValue}
            onCommitAndNavigate={onCommitAndNavigate}
            onCommitToSelection={commitToSelection ?? undefined}
            onBlur={handleBlur}
            onFocusReceived={handleEditorFocusReceived}
            onArmSkipNextBlurSave={armSkipNextBlurSave}
            cancelOnEscape={cancelOnEscape}
          />
        ) : shouldRenderEditorDom && customEditorNode != null ? (
          customEditorNode
        ) : shouldRenderEditorDom ? (
          renderBuiltInEditor()
        ) : appContent !== undefined ? (
          <DefaultCellContentContext.Provider value={renderReadContent}>{appContent}</DefaultCellContentContext.Provider>
        ) : (
          renderReadContent()
        )}

        {shouldRenderEditorDom &&
        showValidationError &&
        validationError &&
        typeof document !== 'undefined'
          ? ReactDOM.createPortal(
              <div
                id={errorMessageId}
                role="alert"
                data-gf-validation-overlay="true"
                className="gf-validation-message-overlay"
                style={{
                  position: 'fixed',
                  top: validationOverlay.top,
                  left: validationOverlay.left,
                  opacity: validationOverlay.visible ? 1 : 0,
                  pointerEvents: 'none',
                }}
              >
                {validationError}
              </div>,
              getGridForgePortalRoot(document) ?? document.body
            )
          : null}
      </BaseCell>
    );
  }
);

EditorHost.displayName = 'EditableCell';
