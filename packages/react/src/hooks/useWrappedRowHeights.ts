import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

/** A header label in wrap mode. Only wrapped headers carry this class. */
const WRAPPED_LABEL = '.gf-header-text--wrap';
/** A body row or cell. Header elements never carry `data-row-index`. */
const BODY_ROW = '[data-row-index]';

/**
 * Content-driven row heights for `textOverflow: 'wrap'` .
 *
 * **Why this measures content and not the row.** The sibling `useDynamicRowMeasure`
 * observes the row element's own box. That cannot work here: every body cell is an
 * absolutely-positioned slot (`position: absolute; top: 0; height: 100%`) so it is out of
 * flow and contributes nothing to its row's height, and the row therefore sits permanently
 * on `--gf-row-height`. Observing it would report 40px forever.
 *
 * `.gf-cell-text--wrap`, by contrast, is in normal flow inside `.gf-cell` and is
 * unconstrained — it already reports the height the content actually wants (measured: 51px
 * inside a 39px cell inside a 40px row). So the natural height of a row is the tallest such
 * span it contains, plus the cell's vertical padding.
 *
 * **Invalidation.** Measuring is a forced layout read, so it runs only when something that
 * can change wrapping changes: the rendered rows (`revision`), the container's width, or the
 * box of a wrapped header label.
 * It deliberately does *not* run per frame or per scroll — the constraint is
 * "no per-frame measurement of rows that have not changed".
 */
export interface UseWrappedRowHeightsOptions {
  /** Measure body rows — `config.textOverflow.cell === 'wrap'`. */
  cell: boolean;
  /** Measure the header title row — `config.textOverflow.header === 'wrap'`. */
  header: boolean;
}

export interface UseWrappedRowHeightsResult {
  /** Natural height for a row, or `undefined` when unmeasured / not wrapping. */
  getRowHeight: (rowIndex: number) => number | undefined;
  /** Natural header title-row height, or `undefined` when the header is not wrapping. */
  headerHeight: number | undefined;
  /** Bumps whenever any measured height changes. Use as a render/effect dependency. */
  version: number;
}

export function useWrappedRowHeights(
  containerRef: { readonly current: HTMLElement | null },
  options: UseWrappedRowHeightsOptions,
  baseRowHeight: number,
  baseHeaderHeight: number,
  revision: unknown
): UseWrappedRowHeightsResult {
  const [version, setVersion] = useState(0);
  const heightsRef = useRef<Map<number, number>>(new Map());
  const headerHeightRef = useRef<number | undefined>(undefined);
  const { cell: cellEnabled, header: headerEnabled } = options;
  const enabled = cellEnabled || headerEnabled;

  const measure = useCallback(() => {
    const root = containerRef.current;
    if (!enabled || !root) {
      if (heightsRef.current.size > 0 || headerHeightRef.current !== undefined) {
        heightsRef.current.clear();
        headerHeightRef.current = undefined;
        setVersion((v) => v + 1);
      }
      return;
    }

    let changed = false;

    // Header title row. Same mechanism as the body: `.gf-header-text--wrap` is in normal flow
    // inside a fixed-height `.gf-header-cell`, so it reports the height the header text wants
    // while its ancestors report the configured header height. One height for the whole row —
    // header cells sit side by side, so the row is as tall as its tallest label.
    if (headerEnabled) {
      let tallest = 0;
      for (const span of root.querySelectorAll<HTMLElement>('.gf-header-text--wrap')) {
        // Padding lives on `.gf-header-cell`, not on the inner `.gf-header-content` flex box —
        // measuring the inner box reports 0 and the row ends up exactly one padding short.
        const box = span.closest<HTMLElement>('.gf-header-cell');
        let padding = 0;
        if (box) {
          const cs = getComputedStyle(box);
          padding = parseFloat(cs.paddingTop || '0') + parseFloat(cs.paddingBottom || '0');
        }
        tallest = Math.max(tallest, Math.ceil(span.scrollHeight + padding));
      }
      const next = tallest > 0 ? Math.max(baseHeaderHeight, tallest) : undefined;
      if (headerHeightRef.current !== next) {
        headerHeightRef.current = next;
        changed = true;
      }
    } else if (headerHeightRef.current !== undefined) {
      headerHeightRef.current = undefined;
      changed = true;
    }

    if (!cellEnabled) {
      if (heightsRef.current.size > 0) {
        heightsRef.current.clear();
        changed = true;
      }
      if (changed) setVersion((v) => v + 1);
      return;
    }

    // `data-row-index` is carried by BOTH row containers and individual cells, so a single
    // pass sees several elements per row. Heights are therefore max-merged into a scratch
    // map — writing straight through would let whichever cell happened to come last decide
    // the row's height, which silently pins tall rows back to the base height.
    const natural = new Map<number, number>();

    for (const el of root.querySelectorAll<HTMLElement>('[data-row-index]')) {
      const rowIndex = Number(el.getAttribute('data-row-index'));
      if (!Number.isFinite(rowIndex) || rowIndex < 0) continue;

      for (const span of el.querySelectorAll<HTMLElement>('.gf-cell-text--wrap')) {
        const cell = span.closest<HTMLElement>('.gf-cell');
        let padding = 0;
        if (cell) {
          const cs = getComputedStyle(cell);
          padding = parseFloat(cs.paddingTop || '0') + parseFloat(cs.paddingBottom || '0');
        }
        // `scrollHeight`, not the rect: the span is unconstrained today, but a consumer
        // stylesheet could cap it and scrollHeight still reports the full wrapped content.
        const wanted = Math.ceil(span.scrollHeight + padding);
        natural.set(rowIndex, Math.max(natural.get(rowIndex) ?? 0, wanted));
      }
    }

    for (const [rowIndex, wanted] of natural) {
      // A row whose content fits keeps exactly `--gf-row-height`, so single-line rows stay
      // pixel-identical to today and the theme-density row-height assertions in
      // `Grid.test.tsx` remain meaningful.
      const height = Math.max(baseRowHeight, wanted);
      if (heightsRef.current.get(rowIndex) !== height) {
        heightsRef.current.set(rowIndex, height);
        changed = true;
      }
    }

    // Rows that scrolled out of the pool keep their last measurement — dropping them would
    // make offsets jump when they scroll back in before re-measurement lands.
    if (changed) setVersion((v) => v + 1);
  }, [containerRef, enabled, cellEnabled, headerEnabled, baseRowHeight, baseHeaderHeight]);

  useLayoutEffect(() => {
    measure();
  }, [measure, revision]);

  // Cell content changes without `revision` changing: a sort or filter reorders the rows
  // under the same display indexes, and an edit or new data at the same length changes a
  // cell's text. Heights are keyed by display index, so they must be re-read after every
  // commit while cells wrap ("measure on content identity change"). Cell auto-height
  // only runs on the non-virtual paths (at most the row threshold, 50 rows), and `measure`
  // re-renders only when a height actually changed, so this settles in one extra pass.
  useLayoutEffect(() => {
    if (cellEnabled) measure();
  });

  // Width changes re-wrap the text, so they change every row's natural height.
  //
  // A header label also re-wraps when its own box narrows while the container and every column
  // width stay the same: sorting fills the sort arrow (and the priority badge) in the same flex
  // row, and a new `column.header` text changes the label. None of that is in `revision`, so each
  // wrapped header label is observed too; its box changes exactly when its wrapping can.
  // Header cells also mount and unmount without any revision change, and without `Grid`
  // re-rendering at all: column virtualization swaps them inside `ColumnWindowBoundary` while
  // scrolling sideways. So a `MutationObserver` on the container brings the observed set up to
  // date whenever a wrapped label is added or removed or a header's class turns wrap on or off:
  // new labels are observed, detached or unwrapped ones released. It reads no layout; an
  // observed label reports once when first observed, then only when its box changes.
  useEffect(() => {
    const root = containerRef.current;
    if (!enabled || !root || typeof ResizeObserver === 'undefined') return;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    });
    observer.observe(root);

    // Header labels: only when the header wraps. Cell wrap alone needs none of this.
    let mutations: MutationObserver | undefined;
    if (headerEnabled) {
      const labels = new Set<Element>();
      const syncLabels = () => {
        for (const label of labels) {
          if (!label.isConnected || !label.matches(WRAPPED_LABEL)) {
            observer.unobserve(label);
            labels.delete(label);
          }
        }
        for (const label of root.querySelectorAll(WRAPPED_LABEL)) {
          if (!labels.has(label)) {
            observer.observe(label);
            labels.add(label);
          }
        }
      };
      syncLabels();

      // Body scrolling adds and removes nodes every frame; only a change that adds or removes a
      // wrapped header label, or turns wrap on or off on one (a class change), needs a sync.
      const touchesLabel = (nodes: NodeList) => {
        for (const node of nodes) {
          if (
            node instanceof Element &&
            (node.matches(WRAPPED_LABEL) || node.querySelector(WRAPPED_LABEL) !== null)
          ) {
            return true;
          }
        }
        return false;
      };
      mutations = new MutationObserver((records) => {
        const relevant = records.some((r) => {
          // Inside a body row or cell (only those carry `data-row-index`; no header element
          // does on any render path): never a header label, skip without scanning its nodes.
          // `closest` can climb past `root` (this grid inside another grid's cell, or a consumer
          // wrapper carrying the attribute), so the row must be inside this grid.
          const row = r.target instanceof Element ? r.target.closest(BODY_ROW) : null;
          if (row && root.contains(row)) return false;
          return r.type === 'attributes'
            ? r.target instanceof Element &&
                (r.target.matches(WRAPPED_LABEL) || labels.has(r.target))
            : touchesLabel(r.addedNodes) || touchesLabel(r.removedNodes);
        });
        if (relevant) syncLabels();
      });
      mutations.observe(root, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['class'],
      });
    }
    return () => {
      cancelAnimationFrame(frame);
      mutations?.disconnect();
      observer.disconnect();
    };
  }, [containerRef, enabled, headerEnabled, measure]);

  // Identity is deliberately tied to `version`: the row renderers are memoized, and a stable
  // resolver would let a new measurement land in the ref without anything re-rendering to
  // apply it. Re-creating it on each version change is what makes the measured heights
  // reach the DOM.
  const getRowHeight = useCallback(
    (rowIndex: number) => heightsRef.current.get(rowIndex),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [version]
  );

  return { getRowHeight, headerHeight: headerHeightRef.current, version };
}
