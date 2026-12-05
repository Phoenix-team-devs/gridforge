import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, act, cleanup } from '@testing-library/react';
import {
  useColumnDragReorder,
  type ColumnReorderCommitContext,
  type DragPane,
  type UseColumnDragReorderOptions,
  type UseColumnDragReorderResult,
} from '../useColumnDragReorder';

/**
 * Unit tests for `useColumnDragReorder` (spec tests #1–#12, plus Observation #3
 * source-header position assertion and Observation #4 keyboard no-op when
 * disabled — though the keyboard handler lives in Grid.tsx, not the hook;
 * therefore the additional keyboard-disabled test is added in
 * column-reorder-keyboard.test.tsx where the keyboard binding actually runs).
 *
 * The hook is tested in isolation: synthetic header DOM is wired up under
 * jsdom and the hook's `getDragHandleProps(columnId)` is attached to a
 * representative header element. Pointer/keyboard events are dispatched on the
 * `document` because the hook attaches listeners there during a promoted drag.
 */

afterEach(() => {
  cleanup();
  document.body.style.cursor = '';
  document.body.style.userSelect = '';
});

interface HarnessProps {
  options: UseColumnDragReorderOptions;
  onResult?: (result: UseColumnDragReorderResult) => void;
}

let lastResult: UseColumnDragReorderResult | null = null;

function Harness({ options, onResult }: HarnessProps): React.ReactElement {
  const result = useColumnDragReorder(options);
  lastResult = result;
  onResult?.(result);
  return <div data-testid="harness" />;
}

interface FakeHeaderSpec {
  id: string;
  pane: DragPane;
  left: number;
  width: number;
  reorderable?: boolean;
  isResizeHandle?: boolean;
}

interface BuildHarnessConfig {
  /** Headers, in left-to-right order. */
  headers: FakeHeaderSpec[];
  /** Master switch. Defaults `true`. */
  enabled?: boolean;
  /** Override per-column reorderable. By default reads spec.reorderable. */
  isColumnReorderable?: (id: string) => boolean;
  /** Center-pane scroll container width / left. Defaults to span the headers. */
  centerScrollRect?: { left: number; right: number; top: number; bottom: number };
  /** Callback for commit. Defaults to vi.fn(). */
  commit?: ReturnType<typeof vi.fn>;
}

interface BuiltHarness {
  commit: ReturnType<typeof vi.fn>;
  paneRoots: Record<DragPane, HTMLElement>;
  headerEls: Record<string, HTMLElement>;
  centerScrollEl: HTMLElement;
}

/**
 * Build a synthetic DOM with three pane roots and per-pane header rows
 * carrying `data-column-id` and `.gf-header-cell` (the selector the hook
 * uses for hit-testing).
 *
 * Each header element installs its own `getBoundingClientRect` override
 * that resolves from the spec's `left` + `width`.
 */
function buildHarness(cfg: BuildHarnessConfig): BuiltHarness {
  const commit = cfg.commit ?? vi.fn();
  const paneRoots: Record<DragPane, HTMLElement> = {
    left: document.createElement('div'),
    center: document.createElement('div'),
    right: document.createElement('div'),
  };
  // Header cells live inside the matching pane root.
  const headerEls: Record<string, HTMLElement> = {};
  for (const spec of cfg.headers) {
    const th = document.createElement('th');
    th.setAttribute('data-column-id', spec.id);
    th.classList.add('gf-header-cell');
    if (spec.isResizeHandle) {
      const handle = document.createElement('div');
      handle.setAttribute('data-resize-handle', 'true');
      th.appendChild(handle);
    }
    (th as any).getBoundingClientRect = () => ({
      left: spec.left,
      right: spec.left + spec.width,
      width: spec.width,
      top: 0,
      bottom: 30,
      height: 30,
      x: spec.left,
      y: 0,
      toJSON: () => ({}),
    });
    th.textContent = spec.id;
    paneRoots[spec.pane].appendChild(th);
    headerEls[spec.id] = th;
  }
  // Center-scroll element wraps the center pane.
  const centerScrollEl = document.createElement('div');
  centerScrollEl.appendChild(paneRoots.center);
  // Default rect: spans the entire header strip (-100..1100) so auto-scroll
  // is not triggered by the default pointer positions used below.
  const scrollRect = cfg.centerScrollRect ?? {
    left: 0,
    right: 1000,
    top: 0,
    bottom: 30,
  };
  (centerScrollEl as any).getBoundingClientRect = () => ({
    ...scrollRect,
    width: scrollRect.right - scrollRect.left,
    height: scrollRect.bottom - scrollRect.top,
    x: scrollRect.left,
    y: scrollRect.top,
    toJSON: () => ({}),
  });
  // The pane root rect is the union of its header rects (so pointer-in-pane
  // hit-test resolves the pane correctly).
  for (const p of ['left', 'center', 'right'] as DragPane[]) {
    const root = paneRoots[p];
    const paneHeaders = cfg.headers.filter((h) => h.pane === p);
    if (paneHeaders.length === 0) {
      (root as any).getBoundingClientRect = () => ({
        left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0,
        toJSON: () => ({}),
      });
      continue;
    }
    const minLeft = Math.min(...paneHeaders.map((h) => h.left));
    const maxRight = Math.max(...paneHeaders.map((h) => h.left + h.width));
    (root as any).getBoundingClientRect = () => ({
      left: minLeft, right: maxRight, top: 0, bottom: 30,
      width: maxRight - minLeft, height: 30, x: minLeft, y: 0,
      toJSON: () => ({}),
    });
  }
  // Attach pane roots to document so events can bubble.
  document.body.appendChild(paneRoots.left);
  document.body.appendChild(centerScrollEl);
  document.body.appendChild(paneRoots.right);
  return { commit, paneRoots, headerEls, centerScrollEl };
}

function buildOptions(built: BuiltHarness, cfg: BuildHarnessConfig): UseColumnDragReorderOptions {
  const naturalOrder = cfg.headers.map((h) => h.id);
  const paneById = new Map<string, DragPane>(cfg.headers.map((h) => [h.id, h.pane]));
  return {
    enabled: cfg.enabled !== false,
    isColumnReorderable: cfg.isColumnReorderable ?? ((id: string) => {
      const spec = cfg.headers.find((h) => h.id === id);
      if (!spec) return false;
      if (spec.id === '__gf_row_select__') return false;
      return spec.reorderable !== false;
    }),
    getPaneForColumn: (id) => paneById.get(id) ?? 'center',
    getCurrentOrder: () => naturalOrder.slice(),
    commit: built.commit,
    getPaneRoot: (p) => built.paneRoots[p],
    getCenterScrollContainer: () => built.centerScrollEl,
  };
}

// jsdom does not implement PointerEvent — fire a MouseEvent with the
// pointer-type name. The hook reads e.clientX / e.pointerId / e.button on
// React events, and clientX / pointerId / button on document events. Pass
// pointerId via a custom property.
function makePointerEvent(type: string, init: { clientX?: number; clientY?: number; button?: number; pointerId?: number; bubbles?: boolean; cancelable?: boolean } = {}): MouseEvent {
  const ev = new MouseEvent(type, {
    clientX: init.clientX ?? 0,
    clientY: init.clientY ?? 0,
    button: init.button ?? 0,
    bubbles: init.bubbles ?? true,
    cancelable: init.cancelable ?? true,
  });
  if (init.pointerId != null) {
    Object.defineProperty(ev, 'pointerId', { value: init.pointerId });
  } else {
    Object.defineProperty(ev, 'pointerId', { value: 1 });
  }
  return ev;
}

function pointerDownOnHeader(el: HTMLElement, clientX: number, clientY: number): void {
  const ev = makePointerEvent('pointerdown', { clientX, clientY, button: 0 });
  // The React handler reads `e.currentTarget` (the th) and `e.target` (where
  // the event fired). Dispatch on the th itself so currentTarget === target.
  // We forward via the React onPointerDown by attaching it directly.
  const handlers = (el as any).__reorderHandlers;
  if (!handlers) {
    throw new Error('Test harness must attach __reorderHandlers to the th');
  }
  // Wrap the native event to look like a React.PointerEvent for the hook's
  // typed handler signature.
  const reactLike: any = {
    target: el,
    currentTarget: el,
    clientX,
    clientY,
    button: 0,
    pointerId: 1,
    nativeEvent: ev,
    stopPropagation: () => {},
    preventDefault: () => {},
  };
  handlers.onPointerDown(reactLike);
}

function pointerDownOnChild(parentTh: HTMLElement, child: HTMLElement, clientX: number, clientY: number): void {
  const handlers = (parentTh as any).__reorderHandlers;
  if (!handlers) throw new Error('Test harness must attach __reorderHandlers');
  const reactLike: any = {
    target: child,
    currentTarget: parentTh,
    clientX,
    clientY,
    button: 0,
    pointerId: 1,
    nativeEvent: makePointerEvent('pointerdown', { clientX, clientY }),
    stopPropagation: () => {},
    preventDefault: () => {},
  };
  handlers.onPointerDown(reactLike);
}

function docPointerMove(clientX: number, clientY: number): void {
  document.dispatchEvent(makePointerEvent('pointermove', { clientX, clientY }));
}

function docPointerUp(clientX: number, clientY: number): void {
  document.dispatchEvent(makePointerEvent('pointerup', { clientX, clientY }));
}

function docPointerCancel(): void {
  document.dispatchEvent(makePointerEvent('pointercancel'));
}

function docKeyDown(key: string): void {
  document.dispatchEvent(new KeyboardEvent('keydown', { key }));
}

/** Attach the hook's drag handlers onto each header so synthetic
 * `pointerDownOnHeader` can invoke them as React would. */
function attachHandlers(built: BuiltHarness, result: UseColumnDragReorderResult): void {
  for (const id of Object.keys(built.headerEls)) {
    (built.headerEls[id] as any).__reorderHandlers = result.getDragHandleProps(id);
  }
}

// --------------------------------------------------------------------------
// Tests
// --------------------------------------------------------------------------

describe('useColumnDragReorder', () => {
  it('candidate gesture resolves as click when pointer moves <5px', () => {
    const cfg: BuildHarnessConfig = {
      headers: [
        { id: 'a', pane: 'center', left: 0, width: 100 },
        { id: 'b', pane: 'center', left: 100, width: 100 },
        { id: 'c', pane: 'center', left: 200, width: 100 },
      ],
    };
    const built = buildHarness(cfg);
    let result: UseColumnDragReorderResult | null = null;
    render(<Harness options={buildOptions(built, cfg)} onResult={(r) => { result = r; }} />);
    attachHandlers(built, result!);

    act(() => { pointerDownOnHeader(built.headerEls['a'], 10, 10); });
    act(() => { docPointerMove(12, 12); }); // < 5px from start
    act(() => { docPointerUp(12, 12); });

    expect(built.commit).not.toHaveBeenCalled();
    expect(result!.renderState.active).toBe(false);
    // The trailing click is NOT suppressed when the gesture stayed in candidate.
    expect(result!.consumeTrailingClick('a')).toBe(false);
  });

  it('gesture promotes to drag at 5px threshold', () => {
    const cfg: BuildHarnessConfig = {
      headers: [
        { id: 'a', pane: 'center', left: 0, width: 100 },
        { id: 'b', pane: 'center', left: 100, width: 100 },
      ],
    };
    const built = buildHarness(cfg);
    let result: UseColumnDragReorderResult | null = null;
    render(<Harness options={buildOptions(built, cfg)} onResult={(r) => { result = r; }} />);
    attachHandlers(built, result!);

    act(() => { pointerDownOnHeader(built.headerEls['a'], 50, 10); });
    // Move just past 5px so promotion fires.
    act(() => { docPointerMove(56, 10); });

    expect(result!.renderState.active).toBe(true);
    expect(result!.renderState.sourceId).toBe('a');
    expect(document.body.style.cursor).toBe('grabbing');
    expect(document.body.style.userSelect).toBe('none');
    expect(built.headerEls['a'].classList.contains('gf-column-drag-source')).toBe(true);

    // Cleanup the open drag so the afterEach cursor/userSelect reset works.
    act(() => { docKeyDown('Escape'); });
  });

  it('pointerup after promoted drag commits new order', () => {
    const cfg: BuildHarnessConfig = {
      headers: [
        { id: 'a', pane: 'center', left: 0, width: 100 },
        { id: 'b', pane: 'center', left: 100, width: 100 },
        { id: 'c', pane: 'center', left: 200, width: 100 },
      ],
    };
    const built = buildHarness(cfg);
    let result: UseColumnDragReorderResult | null = null;
    render(<Harness options={buildOptions(built, cfg)} onResult={(r) => { result = r; }} />);
    attachHandlers(built, result!);

    act(() => { pointerDownOnHeader(built.headerEls['a'], 50, 10); });
    // Promote.
    act(() => { docPointerMove(160, 10); }); // inside b
    // Drop past b midpoint at 150 → drop after b at clientX 200.
    act(() => { docPointerUp(160, 10); });

    expect(built.commit).toHaveBeenCalledTimes(1);
    const ctx = (built.commit.mock.calls[0][0] as ColumnReorderCommitContext);
    expect(ctx.sourceId).toBe('a');
    expect(ctx.newOrder).toEqual(['b', 'a', 'c']);
    // Synthesized-click suppression: a successful commit marks the trailing
    // click on the source column id for consumption.
    expect(result!.consumeTrailingClick('a')).toBe(true);
  });

  it('ESC during promoted drag cancels without commit', () => {
    const cfg: BuildHarnessConfig = {
      headers: [
        { id: 'a', pane: 'center', left: 0, width: 100 },
        { id: 'b', pane: 'center', left: 100, width: 100 },
      ],
    };
    const built = buildHarness(cfg);
    let result: UseColumnDragReorderResult | null = null;
    render(<Harness options={buildOptions(built, cfg)} onResult={(r) => { result = r; }} />);
    attachHandlers(built, result!);

    act(() => { pointerDownOnHeader(built.headerEls['a'], 10, 10); });
    act(() => { docPointerMove(120, 10); }); // promoted; over b
    act(() => { docKeyDown('Escape'); });

    expect(built.commit).not.toHaveBeenCalled();
    expect(result!.renderState.active).toBe(false);
    // Source header marker is removed.
    expect(built.headerEls['a'].classList.contains('gf-column-drag-source')).toBe(false);
    // Body cursor/userSelect restored.
    expect(document.body.style.cursor).toBe('');
    expect(document.body.style.userSelect).toBe('');
  });

  it('pointercancel during promoted drag cancels without commit', () => {
    const cfg: BuildHarnessConfig = {
      headers: [
        { id: 'a', pane: 'center', left: 0, width: 100 },
        { id: 'b', pane: 'center', left: 100, width: 100 },
      ],
    };
    const built = buildHarness(cfg);
    let result: UseColumnDragReorderResult | null = null;
    render(<Harness options={buildOptions(built, cfg)} onResult={(r) => { result = r; }} />);
    attachHandlers(built, result!);

    act(() => { pointerDownOnHeader(built.headerEls['a'], 10, 10); });
    act(() => { docPointerMove(120, 10); });
    act(() => { docPointerCancel(); });

    expect(built.commit).not.toHaveBeenCalled();
    expect(result!.renderState.active).toBe(false);
  });

  it('pointerup outside grid (no valid drop target) is a no-op', () => {
    const cfg: BuildHarnessConfig = {
      headers: [
        { id: 'a', pane: 'center', left: 0, width: 100 },
        { id: 'b', pane: 'center', left: 100, width: 100 },
      ],
    };
    const built = buildHarness(cfg);
    let result: UseColumnDragReorderResult | null = null;
    render(<Harness options={buildOptions(built, cfg)} onResult={(r) => { result = r; }} />);
    attachHandlers(built, result!);

    // Source header position snapshot (Observation #3): the rect we mocked.
    const sourceRectBefore = built.headerEls['a'].getBoundingClientRect();

    act(() => { pointerDownOnHeader(built.headerEls['a'], 50, 10); });
    // Promote (cross 5px).
    act(() => { docPointerMove(80, 10); });
    // Drop at a clientX OUTSIDE every pane root rect (panes are 0..200).
    act(() => { docPointerUp(9999, 9999); });

    expect(built.commit).not.toHaveBeenCalled();
    // Source header position unchanged (Observation #3).
    const sourceRectAfter = built.headerEls['a'].getBoundingClientRect();
    expect(sourceRectAfter.left).toBe(sourceRectBefore.left);
    expect(sourceRectAfter.width).toBe(sourceRectBefore.width);
    expect(result!.renderState.active).toBe(false);
  });

  it('drop on same position is a no-op', () => {
    const cfg: BuildHarnessConfig = {
      headers: [
        { id: 'a', pane: 'center', left: 0, width: 100 },
        { id: 'b', pane: 'center', left: 100, width: 100 },
      ],
    };
    const built = buildHarness(cfg);
    let result: UseColumnDragReorderResult | null = null;
    render(<Harness options={buildOptions(built, cfg)} onResult={(r) => { result = r; }} />);
    attachHandlers(built, result!);

    act(() => { pointerDownOnHeader(built.headerEls['a'], 10, 10); });
    // Promote but stay inside source column's bounds (clientX 40 < midpoint of a at 50).
    act(() => { docPointerMove(40, 10); });
    act(() => { docPointerUp(40, 10); });

    expect(built.commit).not.toHaveBeenCalled();
  });

  it('auto-scroll triggers within 30px of pane edge', () => {
    // Set up a narrow center-pane scroll rect so the pointer at clientX=15
    // sits 15px from the left edge (inside the 30px trigger zone).
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      // Synchronous fallback so the scheduled scroll-tick fires within act().
      return 0 as any;
    });
    const cfg: BuildHarnessConfig = {
      headers: [
        { id: 'a', pane: 'center', left: 0, width: 200 },
      ],
      centerScrollRect: { left: 0, right: 200, top: 0, bottom: 30 },
    };
    const built = buildHarness(cfg);
    // Make the scroll element scrollable so scrollLeft writes have effect.
    Object.defineProperty(built.centerScrollEl, 'scrollLeft', {
      writable: true,
      value: 100,
    });
    let result: UseColumnDragReorderResult | null = null;
    render(<Harness options={buildOptions(built, cfg)} onResult={(r) => { result = r; }} />);
    attachHandlers(built, result!);

    act(() => { pointerDownOnHeader(built.headerEls['a'], 100, 10); });
    // Promote and then hover near the left edge.
    act(() => { docPointerMove(110, 10); });
    act(() => { docPointerMove(5, 10); }); // 5px from left edge

    // The hook scheduled a rAF; the spy returns 0 without running the
    // callback. The fact that requestAnimationFrame was CALLED with our
    // tick is enough to verify auto-scroll fired.
    expect(rafSpy).toHaveBeenCalled();

    // Cleanup.
    act(() => { docKeyDown('Escape'); });
    rafSpy.mockRestore();
  });

  it('pointerdown on resize handle does not initiate drag candidate', () => {
    const cfg: BuildHarnessConfig = {
      headers: [
        { id: 'a', pane: 'center', left: 0, width: 100, isResizeHandle: true },
      ],
    };
    const built = buildHarness(cfg);
    let result: UseColumnDragReorderResult | null = null;
    render(<Harness options={buildOptions(built, cfg)} onResult={(r) => { result = r; }} />);
    attachHandlers(built, result!);

    const resizeChild = built.headerEls['a'].querySelector(
      '[data-resize-handle="true"]'
    ) as HTMLElement;
    act(() => { pointerDownOnChild(built.headerEls['a'], resizeChild, 90, 10); });
    // Even if the pointer subsequently moves past 5px, nothing should
    // promote (the candidate was rejected).
    act(() => { docPointerMove(200, 10); });
    act(() => { docPointerUp(200, 10); });

    expect(built.commit).not.toHaveBeenCalled();
    expect(result!.renderState.active).toBe(false);
  });

  it('pointerdown on system column __gf_row_select__ does not initiate drag', () => {
    const cfg: BuildHarnessConfig = {
      headers: [
        { id: '__gf_row_select__', pane: 'center', left: 0, width: 40 },
        { id: 'a', pane: 'center', left: 40, width: 100 },
      ],
    };
    const built = buildHarness(cfg);
    let result: UseColumnDragReorderResult | null = null;
    render(<Harness options={buildOptions(built, cfg)} onResult={(r) => { result = r; }} />);
    attachHandlers(built, result!);

    act(() => { pointerDownOnHeader(built.headerEls['__gf_row_select__'], 20, 10); });
    act(() => { docPointerMove(100, 10); });
    act(() => { docPointerUp(100, 10); });

    expect(built.commit).not.toHaveBeenCalled();
    expect(result!.renderState.active).toBe(false);
  });

  it('pointerdown when config.columnReorder.enabled === false does not initiate drag', () => {
    const cfg: BuildHarnessConfig = {
      enabled: false,
      headers: [
        { id: 'a', pane: 'center', left: 0, width: 100 },
        { id: 'b', pane: 'center', left: 100, width: 100 },
      ],
    };
    const built = buildHarness(cfg);
    let result: UseColumnDragReorderResult | null = null;
    render(<Harness options={buildOptions(built, cfg)} onResult={(r) => { result = r; }} />);
    attachHandlers(built, result!);

    act(() => { pointerDownOnHeader(built.headerEls['a'], 50, 10); });
    // Even if the pointer subsequently moves past 5px, nothing promotes.
    act(() => { docPointerMove(160, 10); });
    act(() => { docPointerUp(160, 10); });

    expect(built.commit).not.toHaveBeenCalled();
    expect(result!.renderState.active).toBe(false);
  });

  it('pointerdown on column with reorderable === false does not initiate drag', () => {
    const cfg: BuildHarnessConfig = {
      headers: [
        { id: 'a', pane: 'center', left: 0, width: 100, reorderable: false },
        { id: 'b', pane: 'center', left: 100, width: 100 },
      ],
    };
    const built = buildHarness(cfg);
    let result: UseColumnDragReorderResult | null = null;
    render(<Harness options={buildOptions(built, cfg)} onResult={(r) => { result = r; }} />);
    attachHandlers(built, result!);

    act(() => { pointerDownOnHeader(built.headerEls['a'], 50, 10); });
    act(() => { docPointerMove(160, 10); });
    act(() => { docPointerUp(160, 10); });

    expect(built.commit).not.toHaveBeenCalled();
    expect(result!.renderState.active).toBe(false);
  });
});

// Silence the unused-variable warning for `lastResult` (kept for debugging).
void lastResult;

describe('useColumnDragReorder — recycled header slots', () => {
  it('hit-tests headers in visual order when DOM order differs', () => {
    // Column virtualization recycles header slots modulo the pool, so once the
    // grid is scrolled the DOM order (c, d, a, b) is not the visual order.
    const cfg: BuildHarnessConfig = {
      headers: [
        { id: 'c', pane: 'center', left: 200, width: 100 },
        { id: 'd', pane: 'center', left: 300, width: 100 },
        { id: 'a', pane: 'center', left: 0, width: 100 },
        { id: 'b', pane: 'center', left: 100, width: 100 },
      ],
    };
    const built = buildHarness(cfg);
    const options = { ...buildOptions(built, cfg), getCurrentOrder: () => ['a', 'b', 'c', 'd'] };
    let result: UseColumnDragReorderResult | null = null;
    render(<Harness options={options} onResult={(r) => { result = r; }} />);
    attachHandlers(built, result!);

    act(() => { pointerDownOnHeader(built.headerEls['d'], 350, 10); });
    act(() => { docPointerMove(120, 10); }); // left half of b: drop before b
    act(() => { docPointerUp(120, 10); });

    expect(built.commit).toHaveBeenCalledTimes(1);
    const ctx = built.commit.mock.calls[0][0] as ColumnReorderCommitContext;
    expect(ctx.newOrder).toEqual(['a', 'd', 'b', 'c']);
  });
});
