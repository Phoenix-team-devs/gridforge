import { useEffect, useRef, useState } from 'react';

export interface ElementSize {
  width: number;
  height: number;
}

function toIntPx(n: number | undefined): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.floor(n as number));
}

/**
 * Tracks an element's `clientWidth` / `clientHeight` via ResizeObserver.
 *
 * Backwards-compatible API: accepts a `RefObject` and re-observes whenever
 * `ref.current` is reassigned (e.g., callback-ref reassignment between two
 * sibling layouts). The change-detection effect runs on every render of the
 * consumer; an early `el === observedElRef.current` return makes the no-change
 * case essentially free (one ref read + one identity comparison).
 *
 * The previous implementation used `[ref]` as the effect dependency, which is
 * stable across renders (the RefObject identity never changes), so the effect
 * only fired ONCE on mount. After mount, any `ref.current` swap left the
 * observer attached to the now-detached original element, producing stale
 * (typically zero) sizes.
 */
export function useElementSize<T extends HTMLElement>(
  ref: React.RefObject<T | null>
): ElementSize {
  const [size, setSize] = useState<ElementSize>({ width: 0, height: 0 });
  // The element we're currently observing. When `ref.current` differs from this,
  // we detach from the old element and observe the new one.
  const observedElRef = useRef<T | null>(null);
  // Stores a teardown function for the current observation (works for both the
  // ResizeObserver path and the window-resize fallback path).
  const detachObserverRef = useRef<(() => void) | null>(null);

  // Change-detection effect — runs after every render of the consumer.
  // Early return when the observed element hasn't changed keeps this cheap
  // (Grid.tsx re-renders frequently during scroll; the lookup must stay O(1)).
  useEffect(() => {
    const el = ref.current;
    if (el === observedElRef.current) return;

    // Element changed — tear down the previous observation.
    detachObserverRef.current?.();
    detachObserverRef.current = null;
    observedElRef.current = el;

    if (!el) {
      // Element detached entirely — reset to zero.
      setSize((prev) =>
        prev.width === 0 && prev.height === 0 ? prev : { width: 0, height: 0 }
      );
      return;
    }

    const updateFromElement = () => {
      const next = { width: toIntPx(el.clientWidth), height: toIntPx(el.clientHeight) };
      setSize((prev) => (prev.width === next.width && prev.height === next.height ? prev : next));
    };

    // Initial measurement on the new element.
    updateFromElement();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateFromElement);
      detachObserverRef.current = () => window.removeEventListener('resize', updateFromElement);
      return;
    }

    const ro = new ResizeObserver(() => updateFromElement());
    ro.observe(el);
    detachObserverRef.current = () => ro.disconnect();
  });

  // Unmount-only cleanup so the final observation is torn down even though
  // the change-detection effect doesn't return a cleanup itself.
  useEffect(() => {
    return () => {
      detachObserverRef.current?.();
      detachObserverRef.current = null;
      observedElRef.current = null;
    };
  }, []);

  return size;
}
