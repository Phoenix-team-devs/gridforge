import React, { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Fixed Basic-tier debounce for the integrated quick-filter bar — matches the
 * standalone `<QuickFilter />` component. A Pro feature
 * makes this `config.quickFilter.debounceMs`-configurable.
 */
const QUICK_FILTER_BAR_DEBOUNCE_MS = 150;

export interface QuickFilterBarProps {
  /**
   * Writer into the grid's quick-filter `quickFilterText` state (the SAME slot
   * the ref method `setQuickFilterText` and the standalone `<QuickFilter />`
   * write into). The bar lives INSIDE the grid, so it needs no `gridRef` — it
   * calls this prop directly with the DEBOUNCED query.
   */
  onCommit: (text: string) => void;
  /** Current committed quick-filter text (drives the input's displayed value). */
  value: string;
}

/**
 * Integrated quick-filter bar — the built-in, grid-rendered UX for the quick
 * filter (Path C, adopted at v1).
 *
 * It is rendered ONCE as a static, full-width row directly above the column
 * header, INSIDE the grid root container (above `.gf-table-wrapper`), so it is
 * render-path-independent — identical under virtual/non-virtual × pinned/
 * unpinned. It does NOT horizontally scroll with the body.
 *
 * The bar contains a single text input (filter icon on the left, placeholder
 * `Filter…`, no label) that drives the grid's existing `quickFilterText` state
 * via `onCommit`, debounced 150 ms — the SAME state the ref API and the
 * standalone `<QuickFilter />` write into. The grid's quick-filter state remains
 * the single source of truth.
 */
export function QuickFilterBar({ onCommit, value }: QuickFilterBarProps): React.ReactElement {
  // Local displayed text — responsive per keystroke; the committed value reaches
  // the grid state only after the debounce.
  const [innerValue, setInnerValue] = useState<string>(value);

  // Keep the displayed text in sync when the committed value changes from
  // outside the bar (e.g. a programmatic `setQuickFilterText` or the standalone
  // component) while the bar is mounted.
  const lastCommittedRef = useRef<string>(value);
  useEffect(() => {
    if (value !== lastCommittedRef.current) {
      lastCommittedRef.current = value;
      setInnerValue(value);
    }
  }, [value]);

  const onCommitRef = useRef(onCommit);
  onCommitRef.current = onCommit;

  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const commitDebounced = useCallback((text: string) => {
    if (debounceTimerRef.current != null) {
      clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null;
      lastCommittedRef.current = text;
      onCommitRef.current(text);
    }, QUICK_FILTER_BAR_DEBOUNCE_MS);
  }, []);

  // Flush any pending debounce on unmount.
  useEffect(() => {
    return () => {
      if (debounceTimerRef.current != null) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, []);

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const next = e.target.value;
      setInnerValue(next);
      commitDebounced(next);
    },
    [commitDebounced],
  );

  return (
    <div className="gf-quick-filter-bar">
      <div className="gf-quick-filter-bar-input-wrap">
        {/* Inline filter (funnel) icon — no external dependency. Decorative;
            the input carries the accessible name. */}
        <svg
          className="gf-quick-filter-bar-icon"
          width="14"
          height="14"
          viewBox="0 0 16 16"
          aria-hidden="true"
          focusable="false"
        >
          <path
            d="M2 3h12l-4.5 5.5V13l-3 1.5V8.5L2 3z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.3"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </svg>
        <input
          type="text"
          className="gf-quick-filter-bar-input"
          placeholder="Filter…"
          aria-label="Quick filter"
          value={innerValue}
          onChange={handleChange}
        />
      </div>
    </div>
  );
}
