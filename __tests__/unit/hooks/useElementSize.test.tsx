import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import React, { useRef, useState } from 'react';
import { render, act } from '@testing-library/react';
import { useElementSize } from '@gridforge/react-core';

/**
 * Regression coverage.
 *
 * The original `useElementSize` had `[ref]` as its useEffect dependency. `ref` is a
 * RefObject — its identity is stable across renders — so the effect only fired ONCE
 * on mount, capturing `ref.current` by closure. When the underlying DOM element was
 * swapped (callback-ref reassignment after a layout transition like the playground's
 * pin toggle), the observer kept watching the now-detached original element and the
 * returned size went stale.
 *
 * jsdom's vitest setup mocks ResizeObserver as a no-op, so we can't assert size
 * VALUES change after a swap (the observer never fires and clientWidth/Height for
 * fresh elements is 0). Instead we verify the observable BEHAVIOR: that observe()
 * is called on the new element and disconnect() is called on the old one when
 * `ref.current` is reassigned. This directly tests the bug fix.
 */

// Track ResizeObserver instances so tests can assert observe / disconnect calls.
interface SpiedRO {
  instance: ResizeObserver;
  observed: Element[];
  disconnected: number;
}

let observerInstances: SpiedRO[] = [];

class TrackingResizeObserver {
  private spy: SpiedRO;
  constructor(_callback: ResizeObserverCallback) {
    this.spy = { instance: this as unknown as ResizeObserver, observed: [], disconnected: 0 };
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

beforeEach(() => {
  observerInstances = [];
  // Override the no-op global mock from vitest.setup.ts with our tracking version.
  globalThis.ResizeObserver = TrackingResizeObserver as unknown as typeof ResizeObserver;
});

afterEach(() => {
  vi.restoreAllMocks();
});

interface ProbeProps {
  /** Force the inner div to be a different element instance when toggled. */
  variant: 'a' | 'b';
}

function SizeProbe({ variant }: ProbeProps) {
  const ref = useRef<HTMLDivElement>(null);
  useElementSize(ref);
  // Render a different element instance per variant. Both attach the SAME ref.
  // The `key` prop forces React to treat them as DIFFERENT elements (otherwise
  // React's reconciler would reuse the same DOM node and just swap attributes,
  // making this test a no-op for the bug we're trying to catch).
  return variant === 'a' ? (
    <div key="a" data-testid="variant-a" ref={ref} />
  ) : (
    <div key="b" data-testid="variant-b" ref={ref} />
  );
}

describe('useElementSize', () => {
  it('observes the initial element on mount', () => {
    const { container } = render(<SizeProbe variant="a" />);
    const elA = container.querySelector('[data-testid="variant-a"]') as HTMLDivElement;
    expect(elA).toBeInTheDocument();
    // One ResizeObserver was created and is observing elA.
    expect(observerInstances).toHaveLength(1);
    expect(observerInstances[0].observed[0]).toBe(elA);
    expect(observerInstances[0].disconnected).toBe(0);
  });

  it('re-observes after the underlying element is swapped via callback-ref reassignment', () => {
    function Wrapper() {
      const [variant, setVariant] = useState<'a' | 'b'>('a');
      (Wrapper as any)._setVariant = setVariant;
      return <SizeProbe variant={variant} />;
    }

    const { container } = render(<Wrapper />);

    // Initial mount — observer #0 is watching elA.
    const elA = container.querySelector('[data-testid="variant-a"]') as HTMLDivElement;
    expect(observerInstances).toHaveLength(1);
    expect(observerInstances[0].observed[0]).toBe(elA);

    // Toggle to variant 'b' — React swaps the DOM element. The hook's
    // change-detection effect should fire, disconnect from elA, and observe elB.
    act(() => {
      (Wrapper as any)._setVariant('b');
    });

    const elB = container.querySelector('[data-testid="variant-b"]') as HTMLDivElement;
    expect(elB).toBeInTheDocument();
    expect(elB).not.toBe(elA);

    // Old observer is disconnected.
    expect(
      observerInstances[0].disconnected,
      'expected old observer to disconnect after element swap'
    ).toBeGreaterThan(0);

    // A new observer was created and is watching elB.
    expect(
      observerInstances.length,
      'expected a new ResizeObserver to be created for the new element'
    ).toBeGreaterThanOrEqual(2);
    const newObserver = observerInstances[observerInstances.length - 1];
    expect(
      newObserver.observed[0],
      'expected new observer to be watching the new element (elB), not elA'
    ).toBe(elB);
  });

  it('disconnects observer when the element becomes null (conditional unmount)', () => {
    function ConditionalProbe({ show }: { show: boolean }) {
      const ref = useRef<HTMLDivElement>(null);
      useElementSize(ref);
      return show ? <div data-testid="probe-target" ref={ref} /> : null;
    }

    const { rerender } = render(<ConditionalProbe show={true} />);
    expect(observerInstances).toHaveLength(1);
    expect(observerInstances[0].disconnected).toBe(0);

    // Element unmounts via conditional, but the hook (and so the observer
    // teardown logic) lives on inside ConditionalProbe.
    rerender(<ConditionalProbe show={false} />);

    expect(
      observerInstances[0].disconnected,
      'expected observer to disconnect when ref.current becomes null'
    ).toBeGreaterThan(0);
  });

  it('handles re-attaching after null (element appears again)', () => {
    function ConditionalProbe({ show }: { show: boolean }) {
      const ref = useRef<HTMLDivElement>(null);
      useElementSize(ref);
      return show ? <div data-testid="probe-target" ref={ref} /> : null;
    }

    const { rerender, container } = render(<ConditionalProbe show={true} />);
    const initialEl = container.querySelector('[data-testid="probe-target"]');

    // Unmount the element.
    rerender(<ConditionalProbe show={false} />);
    // Re-mount — different element identity.
    rerender(<ConditionalProbe show={true} />);

    const newEl = container.querySelector('[data-testid="probe-target"]');
    expect(newEl).toBeInTheDocument();
    expect(newEl).not.toBe(initialEl);

    // A second observer should now be watching the new element.
    expect(observerInstances.length).toBeGreaterThanOrEqual(2);
    const latestObserver = observerInstances[observerInstances.length - 1];
    expect(latestObserver.observed).toContain(newEl);
  });
});
