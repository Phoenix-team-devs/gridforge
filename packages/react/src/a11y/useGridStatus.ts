import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

/**
 * Per-key debounce window for `announce()`. High-frequency emit sites (cell-range
 * extension fires per arrow keypress) pass a `key` so repeated calls collapse to
 * one announcement at the trailing edge. Sites that should always announce (sort,
 * row selection, edit lifecycle) omit the key.
 */
const DEBOUNCE_MS = 200;

/**
 * Setting the same string twice is a React bail-out, so the live region
 * does not change and the screen reader stays silent. A repeated message toggles a
 * trailing no-break space instead: the text node changes, the space is not spoken,
 * and nothing is cleared first (clear-then-set can be read twice). Compared with what
 * is on screen, not pending state, so two identical calls in one render stay one.
 */
const REPEAT_MARK = '\u00A0';

export interface AnnounceOptions {
  /** Route to the assertive (`role="alert"`) region instead of the polite default. */
  assertive?: boolean;
  /**
   * Per-key debounce. Repeated calls with the same key within {@link DEBOUNCE_MS}
   * collapse — only the last message in the burst fires. Keys are independent of
   * each other.
   */
  key?: string;
}

export interface UseGridStatusResult {
  /** Polite `aria-live="polite"` region content. Empty string when nothing pending. */
  politeMessage: string;
  /** Assertive `role="alert"` region content. Empty string when nothing pending. */
  assertiveMessage: string;
  announce: (message: string, options?: AnnounceOptions) => void;
}

/**
 * Hook that owns the grid's screen-reader status channel. One polite + one
 * assertive region per grid instance.
 *
 * Internal hook only. Not exposed on `GridRef`. Consumer-facing `announce()` is a
 * possible future expansion.
 */
export function useGridStatus(): UseGridStatusResult {
  const [politeMessage, setPoliteMessage] = useState('');
  const [assertiveMessage, setAssertiveMessage] = useState('');
  const shown = useRef({ polite: '', assertive: '' });
  useLayoutEffect(() => {
    shown.current = { polite: politeMessage, assertive: assertiveMessage };
  }, [politeMessage, assertiveMessage]);
  const debounceTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const announce = useCallback((message: string, options?: AnnounceOptions) => {
    const channel = options?.assertive ? 'assertive' : 'polite';
    const set = channel === 'assertive' ? setAssertiveMessage : setPoliteMessage;
    const setter = (m: string) =>
      set(m !== '' && shown.current[channel] === m ? m + REPEAT_MARK : m);
    const key = options?.key;
    if (!key) {
      setter(message);
      return;
    }
    const timers = debounceTimers.current;
    const existing = timers.get(key);
    if (existing) clearTimeout(existing);
    const timer = setTimeout(() => {
      setter(message);
      timers.delete(key);
    }, DEBOUNCE_MS);
    timers.set(key, timer);
  }, []);

  useEffect(() => {
    const timers = debounceTimers.current;
    return () => {
      timers.forEach((t) => clearTimeout(t));
      timers.clear();
    };
  }, []);

  return { politeMessage, assertiveMessage, announce };
}
