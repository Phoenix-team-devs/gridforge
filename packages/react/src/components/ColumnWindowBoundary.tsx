import React, { useRef } from 'react';
import { useColumnWindow } from '@gridforge/react-core';
import type { UseColumnWindowOptions, UseColumnWindowResult } from '@gridforge/react-core';

/**
 * Imperative subset of `UseColumnWindowResult` that `Grid` consumes outside
 * the scroll-layout subtree (ref API + pinned-column reservation effect).
 * Both functions are stable for the lifetime of the boundary instance.
 */
export interface ColumnWindowApi {
  ensureColumnWindowCoversCell: UseColumnWindowResult['ensureColumnWindowCoversCell'];
  setPinnedColumnId: UseColumnWindowResult['setPinnedColumnId'];
}

export interface ColumnWindowBoundaryProps {
  options: UseColumnWindowOptions;
  /** Populated during render so Grid's effects (which run after children's) always see it. */
  apiRef: React.MutableRefObject<ColumnWindowApi | null>;
  children: (columnWindow: UseColumnWindowResult) => React.ReactNode;
}

/**
 * Render boundary that owns the column-window state.
 *
 * `useColumnWindow`'s scroll-snapshot state used to live in
 * `useColumnPipeline`, called from `Grid`'s body — so every column-window
 * commit re-rendered the ENTIRE Grid component (~2,000-line render body plus
 * every non-body child), measured as the dominant fixed cost of a commit at
 * 1,000 columns. Moving the CALL SITE here means a commit re-renders only
 * this boundary's children — the scroll-layout subtree that actually consumes
 * the window — while Grid itself stays put. The hook internals (commit
 * policy, transitions, refs) are unchanged.
 *
 * The children render prop is a closure from Grid's most recent render;
 * re-invoking it on a window commit reuses those captured values verbatim,
 * which is correct because nothing else changed — if it had, Grid itself
 * would have re-rendered and supplied a fresh closure.
 */
export function ColumnWindowBoundary({
  options,
  apiRef,
  children,
}: ColumnWindowBoundaryProps): React.ReactElement {
  const columnWindow = useColumnWindow(options);
  const apiHolderRef = useRef<ColumnWindowApi>({
    ensureColumnWindowCoversCell: columnWindow.ensureColumnWindowCoversCell,
    setPinnedColumnId: columnWindow.setPinnedColumnId,
  });
  apiHolderRef.current.ensureColumnWindowCoversCell = columnWindow.ensureColumnWindowCoversCell;
  apiHolderRef.current.setPinnedColumnId = columnWindow.setPinnedColumnId;
  apiRef.current = apiHolderRef.current;
  return <>{children(columnWindow)}</>;
}
