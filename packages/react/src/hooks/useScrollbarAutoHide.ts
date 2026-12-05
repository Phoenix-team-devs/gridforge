import { useEffect } from 'react';
import type { RefObject } from 'react';

/** The bars fade out about 1s after the last scroll. */
export const SCROLLBAR_HIDE_DELAY_MS = 1000;

/**
 * The synthetic scroll bars are hidden at rest. Each bar shows while it scrolls (wheel,
 * keyboard, drag or a programmatic scroll all move the synthetic bar, which fires `scroll`) and while
 * its thumb is being dragged, then hides `SCROLLBAR_HIDE_DELAY_MS` after the last scroll. Hover over
 * the bar's area is pure CSS (`:hover`), except while a press that started elsewhere is held. Classes are
 * written imperatively so a scroll never renders.
 */
export function useScrollbarAutoHide(
  bars: ReadonlyArray<RefObject<HTMLDivElement | null>>,
  layoutKey: unknown
): void {
  useEffect(() => {
    const els = bars.map((r) => r.current).filter((el): el is HTMLDivElement => el != null);
    if (els.length === 0) return;
    const timers = new Map<HTMLDivElement, ReturnType<typeof setTimeout>>();
    const scheduleHide = (bar: HTMLDivElement) => {
      clearTimeout(timers.get(bar));
      timers.set(
        bar,
        setTimeout(() => bar.classList.remove('gf-scrollbar-visible'), SCROLLBAR_HIDE_DELAY_MS)
      );
    };
    const cleanups = els.map((bar) => {
      const onScroll = () => {
        bar.classList.add('gf-scrollbar-visible');
        if (!bar.classList.contains('gf-scrollbar-dragging')) scheduleHide(bar);
      };
      const onPointerUp = () => {
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerUp);
        bar.classList.remove('gf-scrollbar-dragging');
        scheduleHide(bar);
      };
      const onPointerDown = (event: PointerEvent) => {
        if (event.button > 0) return; // a right click on the bar is not a thumb drag
        bar.classList.add('gf-scrollbar-dragging', 'gf-scrollbar-visible');
        clearTimeout(timers.get(bar));
        window.addEventListener('pointerup', onPointerUp);
        window.addEventListener('pointercancel', onPointerUp);
      };
      bar.addEventListener('scroll', onScroll, { passive: true });
      bar.addEventListener('pointerdown', onPointerDown);
      return () => {
        bar.removeEventListener('scroll', onScroll);
        bar.removeEventListener('pointerdown', onPointerDown);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerUp);
        clearTimeout(timers.get(bar));
        bar.classList.remove('gf-scrollbar-visible', 'gf-scrollbar-dragging');
      };
    });
    // While a press that started elsewhere (a range drag, or a fill drag from
    // the handle, which is portalled to <body>) is held, pointing at a bar does not reveal it; only a
    // real scroll does. Document-level, because the fill handle lives outside the grid.
    const onAnyPointerUp = () => {
      document.removeEventListener('pointerup', onAnyPointerUp, true);
      document.removeEventListener('pointercancel', onAnyPointerUp, true);
      for (const bar of els) bar.classList.remove('gf-scrollbar-hover-blocked');
    };
    const onAnyPointerDown = (event: PointerEvent) => {
      // Only a primary-button press starts a drag; a right click may open a native menu and never
      // send pointerup.
      if (event.button > 0) return;
      const target = event.target as Node | null;
      if (target && els.some((bar) => bar.contains(target))) return;
      for (const bar of els) bar.classList.add('gf-scrollbar-hover-blocked');
      document.addEventListener('pointerup', onAnyPointerUp, true);
      document.addEventListener('pointercancel', onAnyPointerUp, true);
    };
    document.addEventListener('pointerdown', onAnyPointerDown, true);
    return () => {
      document.removeEventListener('pointerdown', onAnyPointerDown, true);
      onAnyPointerUp();
      cleanups.forEach((c) => c());
    };
    // The bars are re-created when the layout switches between the pinned and unified paths.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layoutKey]);
}
