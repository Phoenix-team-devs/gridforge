import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import React from 'react';
import { render, cleanup, act } from '@testing-library/react';
import { useWrappedRowHeights } from '@gridforge/react/hooks/useWrappedRowHeights';

/**
 * Row auto-height for wrapped content.
 *
 * jsdom reports every rect as 0, so heights are driven through `scrollHeight`, which the
 * hook reads deliberately (see its doc comment) and which can be stubbed per element.
 */
afterEach(() => cleanup());

const BASE = 40;
const BASE_HEADER = 40;

function buildDom(rows: Array<{ index: number; spanHeights: number[] }>) {
  const root = document.createElement('div');
  for (const row of rows) {
    const rowEl = document.createElement('div');
    rowEl.setAttribute('data-row-index', String(row.index));
    for (const h of row.spanHeights) {
      // Each cell also carries data-row-index — mirroring the real DOM, where the hook
      // sees several elements per row and must max-merge rather than overwrite.
      const cellWrapper = document.createElement('div');
      cellWrapper.setAttribute('data-row-index', String(row.index));
      const cell = document.createElement('div');
      cell.className = 'gf-cell';
      const span = document.createElement('span');
      span.className = 'gf-cell-text--wrap';
      Object.defineProperty(span, 'scrollHeight', { value: h, configurable: true });
      cell.appendChild(span);
      cellWrapper.appendChild(cell);
      rowEl.appendChild(cellWrapper);
    }
    root.appendChild(rowEl);
  }
  document.body.appendChild(root);
  return root;
}

function harness(root: HTMLElement, enabled: boolean) {
  const seen: Array<(i: number) => number | undefined> = [];
  function Probe() {
    const { getRowHeight } = useWrappedRowHeights(
      { current: root },
      { cell: enabled, header: false },
      BASE,
      BASE_HEADER,
      0
    );
    seen.push(getRowHeight);
    return null;
  }
  render(<Probe />);
  return () => seen[seen.length - 1];
}

describe('useWrappedRowHeights', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('takes the tallest cell in a row, not the last one', () => {
    // The defect this guards: `data-row-index` is on cells as well as rows, so a
    // write-through implementation lets whichever cell comes last decide the height —
    // silently pinning a tall row back to the base height.
    const root = buildDom([{ index: 0, spanHeights: [51, 17] }]);
    const get = harness(root, true);
    expect(get()(0)).toBe(51);
  });

  it('never returns less than the base row height', () => {
    const root = buildDom([{ index: 0, spanHeights: [12] }]);
    const get = harness(root, true);
    expect(get()(0)).toBe(BASE);
  });

  it('measures each row independently', () => {
    const root = buildDom([
      { index: 0, spanHeights: [51] },
      { index: 1, spanHeights: [17] },
      { index: 2, spanHeights: [80, 20] },
    ]);
    const get = harness(root, true);
    expect(get()(0)).toBe(51);
    expect(get()(1)).toBe(BASE);
    expect(get()(2)).toBe(80);
  });

  it('measures nothing when disabled — truncate must stay on the fixed height', () => {
    const root = buildDom([{ index: 0, spanHeights: [51] }]);
    const get = harness(root, false);
    expect(get()(0)).toBeUndefined();
  });

  it('ignores rows with no wrapped span', () => {
    const root = buildDom([{ index: 0, spanHeights: [] }]);
    const get = harness(root, true);
    expect(get()(0)).toBeUndefined();
  });

  it('measures the header title row independently of the body', () => {
    // Header wrap and cell wrap are separate axes: a consumer can wrap one and not the other.
    const root = buildDom([{ index: 0, spanHeights: [51] }]);
    const header = document.createElement('div');
    header.className = 'gf-header-cell';
    const hspan = document.createElement('div');
    hspan.className = 'gf-header-text--wrap';
    Object.defineProperty(hspan, 'scrollHeight', { value: 45, configurable: true });
    header.appendChild(hspan);
    root.appendChild(header);

    let result: ReturnType<typeof useWrappedRowHeights> | undefined;
    function Probe() {
      result = useWrappedRowHeights(
        { current: root },
        { cell: false, header: true },
        BASE,
        BASE_HEADER,
        0
      );
      return null;
    }
    render(<Probe />);
    expect(result!.headerHeight).toBe(45);
    // Body was not requested, so no row height is produced.
    expect(result!.getRowHeight(0)).toBeUndefined();
  });

  it('leaves the header unmeasured when only cells wrap', () => {
    const root = buildDom([{ index: 0, spanHeights: [51] }]);
    let result: ReturnType<typeof useWrappedRowHeights> | undefined;
    function Probe() {
      result = useWrappedRowHeights(
        { current: root },
        { cell: true, header: false },
        BASE,
        BASE_HEADER,
        0
      );
      return null;
    }
    render(<Probe />);
    expect(result!.headerHeight).toBeUndefined();
    expect(result!.getRowHeight(0)).toBe(51);
  });

  it('changes the resolver identity when a measurement changes, so memoized rows re-render', () => {
    // A stable resolver would let a new measurement land in the ref with nothing
    // re-rendering to apply it — the row stays at its old height. Verified against the
    // real renderers, which are `React.memo`'d on this prop.
    const root = buildDom([{ index: 0, spanHeights: [51] }]);
    const seen: Array<(i: number) => number | undefined> = [];
    function Probe() {
      const { getRowHeight } = useWrappedRowHeights(
        { current: root },
        { cell: true, header: false },
        BASE,
        BASE_HEADER,
        0
      );
      seen.push(getRowHeight);
      return null;
    }
    render(<Probe />);
    expect(seen.length).toBeGreaterThan(1);
    expect(seen[0]).not.toBe(seen[seen.length - 1]);
  });
});

// The wrapped header labels the `ResizeObserver` watches follow the
// DOM, including changes `Grid` never re-renders for (column virtualization swaps header cells
// inside its own boundary). Raw DOM edits stand in for those commits.
describe('useWrappedRowHeights: observed header labels follow the DOM', () => {
  let targets: Set<Element>;
  let observeCalls: Map<Element, number>;
  beforeEach(() => {
    document.body.innerHTML = '';
    targets = new Set();
    observeCalls = new Map();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(el: Element) {
          targets.add(el);
          observeCalls.set(el, (observeCalls.get(el) ?? 0) + 1);
        }
        unobserve(el: Element) {
          targets.delete(el);
        }
        disconnect() {
          targets.clear();
        }
      }
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  function label(cls = 'gf-header-text--wrap') {
    const el = document.createElement('div');
    el.className = cls;
    return el;
  }
  function mount(root: HTMLElement) {
    function Probe() {
      useWrappedRowHeights({ current: root }, { cell: false, header: true }, BASE, BASE_HEADER, 0);
      return null;
    }
    render(<Probe />);
  }
  // MutationObserver records arrive in a microtask.
  const flush = () => act(async () => {});

  it('observes the labels present at mount', () => {
    const root = document.createElement('div');
    const a = label();
    root.appendChild(a);
    document.body.appendChild(root);
    mount(root);
    expect(targets.has(a)).toBe(true);
  });

  it('observes a header cell added later, and a label added on its own', async () => {
    const root = document.createElement('div');
    const first = label();
    root.appendChild(first);
    document.body.appendChild(root);
    mount(root);
    const cell = document.createElement('div');
    const inCell = label();
    cell.appendChild(inCell);
    root.appendChild(cell);
    await flush();
    expect(targets.has(inCell)).toBe(true);
    const host = document.createElement('div');
    root.appendChild(host);
    await flush();
    const alone = label();
    host.appendChild(alone);
    await flush();
    expect(targets.has(alone)).toBe(true);
    // A label already observed is not observed again: a browser would report it once more and
    // measure for nothing.
    expect(observeCalls.get(first)).toBe(1);
  });

  it('releases a label removed on its own, or inside its cell', async () => {
    const root = document.createElement('div');
    const alone = label();
    const cell = document.createElement('div');
    const inCell = label();
    cell.appendChild(inCell);
    root.append(alone, cell);
    document.body.appendChild(root);
    mount(root);
    alone.remove();
    await flush();
    expect(targets.has(alone)).toBe(false);
    cell.remove();
    await flush();
    expect(targets.has(inCell)).toBe(false);
  });

  it('follows a header switching between truncate and wrap (class change only)', async () => {
    const root = document.createElement('div');
    const el = label('gf-header-text gf-header-text--truncate');
    root.appendChild(el);
    document.body.appendChild(root);
    mount(root);
    expect(targets.has(el)).toBe(false);
    el.className = 'gf-header-text gf-header-text--wrap';
    await flush();
    expect(targets.has(el)).toBe(true);
    el.className = 'gf-header-text gf-header-text--truncate';
    await flush();
    expect(targets.has(el)).toBe(false);
  });

  it('does not query the header again for DOM changes that hold no label (body scrolling)', async () => {
    const root = document.createElement('div');
    root.appendChild(label());
    document.body.appendChild(root);
    mount(root);
    const spy = vi.spyOn(root, 'querySelectorAll');
    const row = document.createElement('div');
    row.className = 'gf-cell';
    root.appendChild(row);
    row.className = 'gf-cell gf-cell-selected';
    row.remove();
    await flush();
    expect(spy).not.toHaveBeenCalled();
  });

  it('skips records inside a body row without scanning them', async () => {
    const root = document.createElement('div');
    root.appendChild(label());
    const row = document.createElement('div');
    row.setAttribute('data-row-index', '0');
    root.appendChild(row);
    document.body.appendChild(root);
    mount(root);
    const spy = vi.spyOn(root, 'querySelectorAll');
    // Even a node that looks like a label is ignored inside a row: headers never sit there.
    const cell = document.createElement('div');
    cell.appendChild(label());
    row.appendChild(cell);
    await flush();
    expect(spy).not.toHaveBeenCalled();
  });

  it('installs no label watching when only cells wrap', () => {
    let created = 0;
    const Real = globalThis.MutationObserver;
    vi.stubGlobal(
      'MutationObserver',
      class extends Real {
        constructor(cb: MutationCallback) {
          super(cb);
          created += 1;
        }
      }
    );
    const root = document.createElement('div');
    const el = label();
    root.appendChild(el);
    document.body.appendChild(root);
    function Probe() {
      useWrappedRowHeights({ current: root }, { cell: true, header: false }, BASE, BASE_HEADER, 0);
      return null;
    }
    render(<Probe />);
    expect(created).toBe(0);
    expect(targets.has(el)).toBe(false);
    expect(targets.has(root)).toBe(true);
  });

  it('stops watching for labels once unmounted', async () => {
    const root = document.createElement('div');
    root.appendChild(label());
    document.body.appendChild(root);
    function Probe() {
      useWrappedRowHeights({ current: root }, { cell: false, header: true }, BASE, BASE_HEADER, 0);
      return null;
    }
    const { unmount } = render(<Probe />);
    unmount();
    // A MutationObserver left connected would observe this label on the disconnected
    // ResizeObserver and bring it back to life.
    const late = label();
    root.appendChild(late);
    await flush();
    expect(targets.has(late)).toBe(false);
  });

  it('still follows its own labels when the grid sits inside an outer row (nested grid)', async () => {
    // An outer grid's cell, or a consumer wrapper, carries `data-row-index` above this grid.
    const outer = document.createElement('div');
    outer.setAttribute('data-row-index', '3');
    const root = document.createElement('div');
    outer.appendChild(root);
    document.body.appendChild(outer);
    mount(root);
    const cell = document.createElement('div');
    const inCell = label();
    cell.appendChild(inCell);
    root.appendChild(cell);
    await flush();
    expect(targets.has(inCell)).toBe(true);
  });
});
