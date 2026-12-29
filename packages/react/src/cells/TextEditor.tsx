import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type React from 'react';
import { valuesEqual } from '@gridforge/react-core';
import { parseNumber } from '@gridforge/core';
import {
  appliedInitialSelectionSessions,
  selectionBySession,
} from './editorSessions';
import type {
  EditorHandle,
  FocusSelectOpts,
  InitializeOpts,
  SelectionSnapshot,
} from './editorSessions';

export interface TextEditorProps {
  /** Added to / merged over the editor's root (`renderDefaultEditor`). */
  className?: string;
  style?: React.CSSProperties;
  cellType?: string; // CellType
  formatType?: string; // FormatType — used to detect percent for initial display value
  value: any;
  parser?: (value: string) => any;
  formatter?: (value: any) => string;
  isEditing: boolean;
  editValue: string;
  setEditValue: (v: string) => void;
  syncEditValueRef?: (v: string) => void;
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
  editStartMode?: 'select-all' | 'caret-end';
  editorInstanceId: number;
  showValidationError: boolean;
  errorMessageId: string;
  textAlign: 'left' | 'right' | 'center';
  sessionKey: string | null;
  /**
   * Accessible name applied as `aria-label` on the input.
   */
  ariaLabel?: string;
  /**
   * True when the edit session was opened by an explicit clearing gesture
   * (Backspace/Delete with `clearBehavior = 'clear'`). Skips the no-op suppression
   * in `getCurrentValue` so the empty buffer is correctly parsed and the cleared
   * value persists on commit instead of reverting to the original cell value.
   */
  fromClear?: boolean;
  /**
   * True when the edit session was opened by a single-character typing gesture
   * ('typing' activation). Skips the no-op suppression in `getCurrentValue` so the
   * typed character is parsed and committed even when it coincidentally equals the
   * captured initial buffer — fixes the single-char typing path losing its commit.
   */
  fromTyping?: boolean;
}

// Persist selection to the module-level map so it can be restored if the
// cell is re-entered. Called on unmount (before EditorHost cleans up the
// session singleton).
function persistSelectionSnapshot(
  input: HTMLInputElement | null,
  sessionKey: string | null
): void {
  if (!input || !sessionKey) return;
  const start = input.selectionStart;
  const end = input.selectionEnd;
  if (start == null || end == null) return;
  selectionBySession.set(sessionKey, {
    start,
    end,
    direction: (input.selectionDirection as SelectionSnapshot['direction']) ?? 'none',
    value: input.value,
  });
}

/**
 * An `<input type="text">` strips CR/LF from its value, so the text of a multi-line
 * value reads back flattened even when the user changed nothing. True when `text` is exactly
 * the start value with its line breaks removed (and the start value had some): no edit.
 */
function isFlattenedStartValue(text: string, initial: string): boolean {
  const flat = initial.replace(/[\r\n]/g, '');
  return flat !== initial && text === flat;
}

export const TextEditor = forwardRef<EditorHandle, TextEditorProps>(
  (
    {
      className,
      style,
      cellType = 'number',
      formatType,
      value,
      parser,
      formatter,
      isEditing,
      editValue,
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
      editStartMode = 'select-all',
      editorInstanceId,
      showValidationError,
      errorMessageId,
      textAlign,
      sessionKey,
      fromClear,
      fromTyping,
      ariaLabel,
    },
    ref
  ) => {
    const inputRef = useRef<HTMLInputElement>(null);
    // React nulls JSX refs during the commit's mutation phase — by the time a
    // useEffect cleanup runs at unmount, inputRef.current is already null. So
    // we mirror the element into a separate ref via a callback ref that we
    // explicitly do NOT clear on unmount, letting the unmount-cleanup
    // persistSelectionSnapshot read the (now-detached) input's value and
    // selection state. Detached inputs preserve `selectionStart`/`value` in
    // modern browsers, which is what the snapshot needs.
    const persistedInputRef = useRef<HTMLInputElement | null>(null);
    const setInputRef = useCallback((el: HTMLInputElement | null) => {
      (inputRef as { current: HTMLInputElement | null }).current = el;
      if (el) persistedInputRef.current = el;
    }, []);
    const isComposingRef = useRef(false);

    const displayValueRef = useRef<string>('');
    const lastTypedValueRef = useRef<string>('');
    const initialEditBufferRef = useRef<string>('');
    // What was typed when the number filter removed all of it ("abc"): the input shows nothing, but
    // the parser must still see the text, to tell "not a number" from an emptied input.
    const filteredTextRef = useRef('');
    const cursorPosRef = useRef<{ start: number; end: number } | null>(null);

    const hasAppliedInitialSelectionRef = useRef(false);
    const userAdjustedSelectionRef = useRef(false);
    const applyingProgrammaticSelectionRef = useRef(false);

    const [displayValue, setDisplayValue] = useState<string>('');
    const [previousValue, setPreviousValue] = useState<string>('');

    // Keep a stable props-ref so getValue() and handleKeyDown never capture stale closures.
    // useLayoutEffect ensures this is current before any blur/commit that runs as a passive effect.
    const propsRef = useRef({ value, parser, cellType, fromClear, fromTyping });
    useLayoutEffect(() => {
      propsRef.current = { value, parser, cellType, fromClear, fromTyping };
    });

    // Stable ref to the current sessionKey so the unmount cleanup can read it.
    const sessionKeyRef = useRef(sessionKey);
    sessionKeyRef.current = sessionKey;

    // Persist cursor position before TextEditor unmounts (editing stops, OR the
    // virtual-row pool steals the slot mid-edit and remounts this editor in a
    // different slot). Reads from `persistedInputRef` rather than `inputRef` so
    // the (now-detached) input's selection survives the React-ref-nullification
    // that happens during commit.
    //
    // Gate: only persist after `focusAndSelect` has run (signaled by
    // `hasAppliedInitialSelectionRef.current === true`). React 18 StrictMode in
    // dev double-invokes useEffect (mount → cleanup → mount). The immediate
    // cleanup fires BEFORE the `setTimeout(0)`-scheduled focusAndSelect has had
    // a chance to set `displayValue` and apply the initial selection — so at
    // that moment the input is still empty (`value=''`, selectionStart=0). If
    // we persist there, we clobber the prior instance's good snapshot with
    // `{start:0, end:0, value:''}`. Skipping pre-init unmounts means the prior
    // instance's snapshot survives the StrictMode cycle.
    useEffect(() => {
      return () => {
        if (!hasAppliedInitialSelectionRef.current) return;
        persistSelectionSnapshot(persistedInputRef.current, sessionKeyRef.current);
      };
    }, []); // intentionally empty — runs only on unmount

    // `unparsable`: the typed text is not a value for the column; `value` is then the cell's current
    // value, so nothing changes.
    const readCurrent = useCallback((): { value: any; unparsable: boolean } => {
      const { value: v, parser: p, cellType: ct, fromClear: fc, fromTyping: ft } = propsRef.current;
      const buffer =
        inputRef.current?.value ||
        displayValueRef.current ||
        lastTypedValueRef.current ||
        filteredTextRef.current;
      // Skip the no-op suppression when the session was opened by either a clearing gesture
      // (empty buffer is "user intent: clear", not "no change yet") or a single-character
      // typing gesture (typed buffer that coincidentally equals the captured initial buffer
      // must still commit).
      if (p && buffer === initialEditBufferRef.current && !fc && !ft) {
        return { value: v, unparsable: false };
      }
      // An untouched multi-line value reads back flattened; keep the stored value.
      if (isFlattenedStartValue(buffer, initialEditBufferRef.current)) {
        return { value: v, unparsable: false };
      }
      if (p) {
        const parsed = p(buffer);
        return parsed === undefined
          ? { value: v, unparsable: true }
          : { value: parsed, unparsable: false };
      }
      if (ct === 'text') {
        const s = buffer?.trim() ?? '';
        return { value: s === '' ? null : s, unparsable: false };
      }
      if (buffer.trim() === '') return { value: null, unparsable: false };
      const n = parseNumber(buffer);
      return n === null ? { value: v, unparsable: true } : { value: n, unparsable: false };
    }, []);
    const getCurrentValue = useCallback((): any => readCurrent().value, [readCurrent]);

    useImperativeHandle(
      ref,
      () => ({
        initialize({ value: v, editValue: ev, formatter: fmt, formatType: ft }: InitializeOpts) {
          const rawInitialForEdit =
            ft === 'percent' && fmt
              ? fmt(v)
              : v == null
                ? ''
                : (v?.toString() ?? '');
          const initialValue = ev ?? rawInitialForEdit;
          initialEditBufferRef.current = initialValue;
          filteredTextRef.current = '';
          setPreviousValue(initialValue);
          setDisplayValue(initialValue);
          displayValueRef.current = initialValue;
          lastTypedValueRef.current = initialValue;
        },

        focusAndSelect({
          sessionKey: sk,
          snapshot,
          hasFocusedThisSession,
          editActivationSource,
          editingCellVisibleInViewport,
          editStartMode: startMode = 'select-all',
        }: FocusSelectOpts) {
          const input = inputRef.current;
          if (!input) return;

          const shouldFocus =
            document.activeElement !== input &&
            (!hasFocusedThisSession ||
              document.activeElement === document.body ||
              (!editingCellVisibleInViewport && !!snapshot));

          if (shouldFocus) input.focus({ preventScroll: true });

          // Restore cursor snapshot if the input value matches the saved one.
          if (
            snapshot &&
            snapshot.value === input.value &&
            typeof input.setSelectionRange === 'function'
          ) {
            applyingProgrammaticSelectionRef.current = true;
            input.setSelectionRange(snapshot.start, snapshot.end, snapshot.direction);
            hasAppliedInitialSelectionRef.current = true;
            if (sk) appliedInitialSelectionSessions.add(sk);
            setTimeout(() => {
              applyingProgrammaticSelectionRef.current = false;
            }, 0);
            return;
          }

          if (editActivationSource === 'typing') return;

          if (!hasAppliedInitialSelectionRef.current && !userAdjustedSelectionRef.current) {
            // If a session has already had its initial selection applied (in a
            // previous mount of this editor for the same edit session — e.g.
            // the row-pool stole the slot mid-edit and remounted us here), we
            // must NOT skip this branch: the previous mount may have only
            // recorded the initial select-all, and that snapshot was either
            // persisted (handled above) or lost to React's ref-nulling at
            // unmount. If we get here with `appliedInitialSelectionSessions`
            // already containing `sk`, no snapshot was found, so falling
            // through to the select-all path is the correct restoration.
            applyingProgrammaticSelectionRef.current = true;
            if (startMode === 'select-all') {
              input.select();
            } else {
              const len = input.value.length;
              input.setSelectionRange(len, len);
            }
            hasAppliedInitialSelectionRef.current = true;
            if (sk) {
              appliedInitialSelectionSessions.add(sk);
              // Persist the initial selection synchronously so any future
              // remount (slot recycling) can restore via the snapshot path
              // above, instead of falling through to a focus()-without-select
              // that defaults the caret to end-of-value.
              persistSelectionSnapshot(input, sk);
            }
            setTimeout(() => {
              applyingProgrammaticSelectionRef.current = false;
            }, 0);
          }
        },

        getValue() {
          return getCurrentValue();
        },

        getAnchorElement() {
          return inputRef.current;
        },

        persistSelection() {
          persistSelectionSnapshot(inputRef.current, sessionKeyRef.current);
        },

        blur() {
          inputRef.current?.blur();
        },
      }),
      [getCurrentValue]
    );

    // Restore selection from snapshot after displayValue re-renders — guards against
    // the controlled input resetting the cursor on each keystroke.
    useLayoutEffect(() => {
      if (!isEditing) return;
      const input = inputRef.current;
      if (!input || !sessionKey) return;
      const snapshot = selectionBySession.get(sessionKey);
      if (!snapshot || snapshot.value !== input.value) return;
      if (typeof input.setSelectionRange !== 'function') return;
      applyingProgrammaticSelectionRef.current = true;
      input.setSelectionRange(snapshot.start, snapshot.end, snapshot.direction);
      const t = setTimeout(() => {
        applyingProgrammaticSelectionRef.current = false;
      }, 0);
      return () => clearTimeout(t);
    }, [isEditing, displayValue, sessionKey]);

    // The value live validation sees for the text in the input: empty is `null`, text that is not a
    // number is the cell's current value (it will not be committed).
    const liveValue = (text: string) => {
      const t = text.trim();
      if (t === '') return null;
      const n = parseNumber(t);
      return n === null ? propsRef.current.value : n;
    };

    const handleInputChange = useCallback(
      (e: React.ChangeEvent<HTMLInputElement>) => {
        const target = e.target as HTMLInputElement;
        const rawValue = target.value;
        if (cellType === 'text') {
          cursorPosRef.current = {
            start: target.selectionStart ?? rawValue.length,
            end: target.selectionEnd ?? rawValue.length,
          };
          persistSelectionSnapshot(target, sessionKey);
          setDisplayValue(rawValue);
          displayValueRef.current = rawValue;
          lastTypedValueRef.current = rawValue;
          // Text typed back to the flattened start value hands the grid the start
          // value itself, so a click on another cell sees no edit, like Enter does here.
          const initial = initialEditBufferRef.current;
          syncEditValueRef?.(isFlattenedStartValue(rawValue, initial) ? initial : rawValue);
          const s = rawValue?.trim() ?? '';
          onLiveValidateValue?.(s === '' ? null : s);
          return;
        }
        let cleanedValue = rawValue.replace(/[^\d.,-]/g, '');
        // The box is blanked after each filtered letter, so collect them: the parser gets "na", not "a".
        filteredTextRef.current =
          cleanedValue === '' ? filteredTextRef.current + rawValue.trim() : '';
        if (cleanedValue === '' || cleanedValue === '-') {
          setDisplayValue(cleanedValue);
          displayValueRef.current = cleanedValue;
          lastTypedValueRef.current = cleanedValue;
          // A click on another cell commits the engine buffer, not this input: hand it the typed
          // text when the filter removed all of it, so it reads as "not a number", not as empty.
          syncEditValueRef?.(cleanedValue === '' ? filteredTextRef.current : cleanedValue);
          onLiveValidateValue?.(liveValue(cleanedValue === '' ? filteredTextRef.current : cleanedValue));
          return;
        }
        const isNegative = cleanedValue.startsWith('-');
        let digitsOnly = isNegative ? cleanedValue.slice(1) : cleanedValue;
        if (digitsOnly.length > 0) {
          if (previousValue === '0') {
            digitsOnly = digitsOnly.replace(/^0+/, '');
            if (digitsOnly === '') digitsOnly = '0';
          } else {
            digitsOnly = digitsOnly.replace(/^0+(?=\d)/, '');
            if (digitsOnly === '') digitsOnly = '0';
          }
          cleanedValue = isNegative ? `-${digitsOnly}` : digitsOnly;
        }
        setDisplayValue(cleanedValue);
        displayValueRef.current = cleanedValue;
        lastTypedValueRef.current = cleanedValue;
        syncEditValueRef?.(cleanedValue);
        onLiveValidateValue?.(liveValue(cleanedValue));
      },
      [cellType, previousValue, syncEditValueRef, sessionKey, onLiveValidateValue]
    );

    const handleKeyDown = useCallback(
      (e: React.KeyboardEvent) => {
        if (isComposingRef.current) return;
        // The filter blanked the input, so Backspace/Delete fire no change event: they still mean
        // "empty it", not "keep the text the filter removed".
        if (
          (e.key === 'Backspace' || e.key === 'Delete') &&
          filteredTextRef.current &&
          inputRef.current?.value === ''
        ) {
          filteredTextRef.current = '';
          syncEditValueRef?.('');
          onLiveValidateValue?.(null);
        }
        if (e.key === 'Escape' && isEditing) {
          e.preventDefault();
          if (!cancelOnEscape) {
            const parsedValue = getCurrentValue();
            onValueChange(parsedValue);
            return;
          }
          setDisplayValue(previousValue);
          displayValueRef.current = previousValue;
          lastTypedValueRef.current = previousValue;
          setEditValue(previousValue);
          syncEditValueRef?.(previousValue);
          onArmSkipNextBlurSave();
          onValueChange(propsRef.current.value);
          inputRef.current?.blur();
        } else if (e.key === 'Enter' && isEditing) {
          e.preventDefault();
          const { value: parsedValue, unparsable } = readCurrent();
          // Ctrl/Cmd+Enter writes the value into the whole selection as one
          // fill (one undo step). No `onValueChange` first — that would be a second step.
          // Text that is not a value for the column writes nothing.
          if ((e.ctrlKey || e.metaKey) && onCommitToSelection && !unparsable) {
            onArmSkipNextBlurSave();
            if (onCommitToSelection(parsedValue)) {
              e.stopPropagation();
              return;
            }
          }
          if (!valuesEqual(parsedValue, propsRef.current.value)) {
            onValueChange(parsedValue);
          }
          onArmSkipNextBlurSave();
          onCommitAndNavigate?.(e.shiftKey ? 'up' : 'down');
        } else if (e.key === 'Tab' && isEditing) {
          e.preventDefault();
          const parsedValue = getCurrentValue();
          if (!valuesEqual(parsedValue, propsRef.current.value)) {
            onValueChange(parsedValue);
          }
          onArmSkipNextBlurSave();
          onCommitAndNavigate?.(e.shiftKey ? 'left' : 'right');
        }
      },
      [
        isEditing,
        cancelOnEscape,
        previousValue,
        setEditValue,
        syncEditValueRef,
        onValueChange,
        onCommitAndNavigate,
        onCommitToSelection,
        onArmSkipNextBlurSave,
        getCurrentValue,
        readCurrent,
        onLiveValidateValue,
      ]
    );

    return (
      <div
        data-gf-text-editor=""
        className={className}
        style={{
          display: 'flex',
          flexDirection: 'column',
          width: '100%',
          height: '100%',
          minWidth: 0,
          ...style,
        }}
      >
        <input
          ref={setInputRef}
          type="text"
          value={displayValue}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
          onBlur={onBlur}
          onFocus={() => {
            if (isEditing) onFocusReceived();
          }}
          onSelect={() => {
            if (!isEditing) return;
            if (!hasAppliedInitialSelectionRef.current) return;
            if (applyingProgrammaticSelectionRef.current) return;
            const input = inputRef.current;
            if (!input) return;
            const start = input.selectionStart ?? 0;
            const end = input.selectionEnd ?? 0;
            const fullStart = 0;
            const fullEnd = input.value.length;
            if (editStartMode === 'caret-end' && start === end && start === fullEnd) {
              return;
            }
            if (!(start === fullStart && end === fullEnd)) {
              userAdjustedSelectionRef.current = true;
            }
            persistSelectionSnapshot(input, sessionKey);
          }}
          onCompositionStart={() => {
            isComposingRef.current = true;
          }}
          onCompositionEnd={() => {
            isComposingRef.current = false;
          }}
          data-editor-instance-id={editorInstanceId}
          aria-label={ariaLabel}
          aria-invalid={showValidationError}
          aria-describedby={showValidationError ? errorMessageId : undefined}
          style={{
            border: 'none',
            outline: 'none',
            background: 'transparent',
            width: '100%',
            height: '100%',
            flex: 1,
            minHeight: 0,
            fontSize: 'inherit',
            fontFamily: 'inherit',
            color: 'var(--gf-text, #1f2937)',
            textAlign,
          }}
        />
      </div>
    );
  }
);

TextEditor.displayName = 'TextEditor';
