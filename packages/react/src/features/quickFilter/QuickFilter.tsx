import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { GridRef } from '@gridforge/react-core';

/**
 * Fixed Basic-tier debounce for the quick filter. A Pro feature
 * makes this `config.quickFilter.debounceMs`-configurable.
 */
const QUICK_FILTER_DEBOUNCE_MS = 150;

export interface QuickFilterProps {
  /**
   * The grid's imperative ref — the SAME ref passed to `<GridForge ref={…} />`.
   * The component drives `gridRef.current.setQuickFilterText(...)` with the
   * debounced query. Required. While the ref is unattached (grid not yet
   * mounted) the component is inert.
   */
  gridRef: React.RefObject<GridRef>;
  /** Placeholder text for the input. Default: `'Filter…'`. */
  placeholder?: string;
  /** Class applied to the rendered `<input>`. Default: a `gf-quick-filter` class. */
  className?: string;
  /**
   * Controlled value. When provided, the consumer owns the displayed text and
   * must pair it with `onValueChange`; the component still debounces before
   * pushing the value into the grid's quick-filter state.
   */
  value?: string;
  /**
   * Fires on each keystroke (NOT debounced) so a controlled consumer can mirror
   * the input value. The DEBOUNCED value is what reaches the grid state (and
   * therefore `onQuickFilterChanged`).
   */
  onValueChange?: (text: string) => void;
  /** Uncontrolled initial value. Default: `''`. Ignored when `value` is set. */
  defaultValue?: string;
  /** Accessible label for the input (rendered as `aria-label`). Default: `'Quick filter'`. */
  'aria-label'?: string;
}

/**
 * Reference quick-filter (single global search) input — the FIRST
 * consumer-facing reference INPUT component exported from `@gridforge/react`.
 * It is an unstyled convenience
 * over the headless quick-filter primitive: it takes the grid's `gridRef` (the
 * SAME ref passed to `<GridForge ref={…} />`) and drives
 * `gridRef.current.setQuickFilterText(...)` with the DEBOUNCED query
 * (fixed 150 ms). It uses NO React context and can be mounted anywhere
 * relative to the grid (typically above it).
 *
 * Controlled (`value` + `onValueChange`) or uncontrolled (`defaultValue`); either
 * way the DEBOUNCED query is committed into the grid state. While the `gridRef`
 * is unattached (grid not yet mounted) — or under
 * `config.quickFilter.enabled === false` (the grid's `setQuickFilterText` is
 * itself gated) — the input still renders but its commits are inert no-ops
 * (no throw).
 */
export function QuickFilter({
  gridRef,
  placeholder = 'Filter…',
  className = 'gf-quick-filter',
  value,
  onValueChange,
  defaultValue = '',
  'aria-label': ariaLabel = 'Quick filter',
}: QuickFilterProps): React.ReactElement {
  const isControlled = value !== undefined;

  // Local displayed text. For the uncontrolled component this is the source of
  // truth for what the user sees (seeded from `defaultValue`); for the
  // controlled component `value` is authoritative and this mirrors it.
  const [innerValue, setInnerValue] = useState<string>(
    isControlled ? (value as string) : defaultValue,
  );

  // Keep the displayed text in sync with a controlled `value`.
  useEffect(() => {
    if (isControlled) setInnerValue(value as string);
  }, [isControlled, value]);

  const displayValue = isControlled ? (value as string) : innerValue;

  // Stable handle to the latest `gridRef` so the debounce timer commits against
  // the current grid even if the prop identity changes.
  const gridRefRef = useRef(gridRef);
  gridRefRef.current = gridRef;

  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const commitDebounced = useCallback((text: string) => {
    if (debounceTimerRef.current != null) {
      clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null;
      // Inert when the grid ref is unattached (grid not yet mounted). The grid's
      // own `setQuickFilterText` is additionally gated by
      // `config.quickFilter.enabled`, so a disabled primitive no-ops there too.
      gridRefRef.current.current?.setQuickFilterText(text);
    }, QUICK_FILTER_DEBOUNCE_MS);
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
      // Per-keystroke (NON-debounced) mirror for controlled consumers.
      onValueChange?.(next);
      if (!isControlled) setInnerValue(next);
      // Debounced commit into the grid state.
      commitDebounced(next);
    },
    [isControlled, onValueChange, commitDebounced],
  );

  return (
    <input
      type="text"
      className={className}
      placeholder={placeholder}
      aria-label={ariaLabel}
      value={displayValue}
      onChange={handleChange}
    />
  );
}
