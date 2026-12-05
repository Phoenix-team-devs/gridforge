import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import React, { useRef } from 'react';
import { render, act } from '@testing-library/react';
import { useDynamicRowMeasure } from '@gridforge/react-core';

/**
 * Unit coverage for `useDynamicRowMeasure` — the GridForge-native replacement
 * for `useVirtualizer.measureElement`.
 *
 * jsdom mocks ResizeObserver as a no-op, so observer firing is not exercised.
 * The contract under test:
 * - `measureRowElement(node)` records the node's height keyed by `data-index`.
 * - `getMeasuredHeight(rowIndex)` returns the recorded value.
 * - `version` bumps on size change.
 * - Re-calling with the same node but a different `data-index` (slot recycle)
 *   records under the new index too.
 */

interface SpiedRO {
  observed: Element[];
  disconnected: number;
}

let observerInstances: SpiedRO[] = [];

class TrackingResizeObserver {
  private spy: SpiedRO;
  constructor(_callback: ResizeObserverCallback) {
    this.spy = { observed: [], disconnected: 0 };
    observerInstances.push(this.spy);
  }
  observe(target: Element): void {
    this.spy.observed.push(target);
  }
  unobserve(_target: Element): void {}
  disconnect(): void {
    this.spy.disconnected += 1;
  }
}

const originalResizeObserver = globalThis.ResizeObserver;

beforeEach(() => {
  observerInstances = [];
  globalThis.ResizeObserver = TrackingResizeObserver as unknown as typeof ResizeObserver;
});

afterEach(() => {
  // Restore the global so this file's override doesn't leak into integration tests
  // that run later in the same vitest worker.
  globalThis.ResizeObserver = originalResizeObserver;
});

function makeNode(rowIndex: number, height: number): HTMLDivElement {
  const node = document.createElement('div');
  node.setAttribute('data-index', String(rowIndex));
  node.getBoundingClientRect = () =>
    ({ height, width: 100, top: 0, left: 0, bottom: height, right: 100, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
  return node;
}

describe('useDynamicRowMeasure', () => {
  it('records measured height under data-index and bumps version', () => {
    let captured: ReturnType<typeof useDynamicRowMeasure> | null = null;
    function Probe() {
      captured = useDynamicRowMeasure();
      return null;
    }
    render(<Probe />);
    expect(captured!.version).toBe(0);

    const node = makeNode(3, 40);
    act(() => {
      captured!.measureRowElement(node);
    });
    expect(captured!.getMeasuredHeight(3)).toBe(40);
    expect(captured!.version).toBe(1);
  });

  it('does not bump version when the same node is re-measured at the same height', () => {
    let captured: ReturnType<typeof useDynamicRowMeasure> | null = null;
    function Probe() {
      captured = useDynamicRowMeasure();
      return null;
    }
    render(<Probe />);
    const node = makeNode(0, 40);
    act(() => {
      captured!.measureRowElement(node);
    });
    const v1 = captured!.version;
    act(() => {
      captured!.measureRowElement(node);
    });
    expect(captured!.version).toBe(v1);
  });

  it('records under the new index when a slot recycles to a different row', () => {
    let captured: ReturnType<typeof useDynamicRowMeasure> | null = null;
    function Probe() {
      captured = useDynamicRowMeasure();
      return null;
    }
    render(<Probe />);
    const node = makeNode(1, 40);
    act(() => {
      captured!.measureRowElement(node);
    });
    expect(captured!.getMeasuredHeight(1)).toBe(40);

    // Slot reassigns to a different row with a different height.
    node.setAttribute('data-index', '2');
    node.getBoundingClientRect = () =>
      ({ height: 60, width: 100, top: 0, left: 0, bottom: 60, right: 100, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    act(() => {
      captured!.measureRowElement(node);
    });
    expect(captured!.getMeasuredHeight(2)).toBe(60);
  });

  it('observes a node once via ResizeObserver', () => {
    let captured: ReturnType<typeof useDynamicRowMeasure> | null = null;
    function Probe() {
      captured = useDynamicRowMeasure();
      return null;
    }
    render(<Probe />);
    const node = makeNode(0, 40);
    act(() => {
      captured!.measureRowElement(node);
      captured!.measureRowElement(node);
      captured!.measureRowElement(node);
    });
    // Second+third calls should not create new observers; the first observer covers ongoing changes.
    expect(observerInstances).toHaveLength(1);
    expect(observerInstances[0].observed).toContain(node);
  });

  it('ignores nodes without a data-index attribute', () => {
    let captured: ReturnType<typeof useDynamicRowMeasure> | null = null;
    function Probe() {
      captured = useDynamicRowMeasure();
      return null;
    }
    render(<Probe />);
    const node = document.createElement('div');
    node.getBoundingClientRect = () =>
      ({ height: 40, width: 100, top: 0, left: 0, bottom: 40, right: 100, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    act(() => {
      captured!.measureRowElement(node);
    });
    expect(captured!.version).toBe(0);
  });

  it('disconnects all observers on unmount', () => {
    let captured: ReturnType<typeof useDynamicRowMeasure> | null = null;
    function Probe() {
      captured = useDynamicRowMeasure();
      const ref = useRef<HTMLDivElement | null>(null);
      return <div ref={ref} />;
    }
    const { unmount } = render(<Probe />);
    const a = makeNode(0, 40);
    const b = makeNode(1, 50);
    act(() => {
      captured!.measureRowElement(a);
      captured!.measureRowElement(b);
    });
    expect(observerInstances.length).toBe(2);
    expect(observerInstances.every((o) => o.disconnected === 0)).toBe(true);
    unmount();
    expect(observerInstances.every((o) => o.disconnected === 1)).toBe(true);
  });
});
