/**
 * Log a render-error warning at most once per session per reason key. Used by the grid-level
 * error boundary. Fires in both dev and prod: correctness errors warrant a console signal.
 *
 * Moved out of the licence watermark's `sessionWarning` module (now in the Pro package); same storage key prefix, so a tab that already warned stays quiet.
 */
const STORAGE_PREFIX = 'gridforge:watermark_warned:';
const memoryWarned = new Set<string>();

function storage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function warnRenderErrorOnce(error: Error, reason: string): void {
  const key = `${STORAGE_PREFIX}${reason}`;
  const s = storage();
  try {
    if (s ? s.getItem(key) === '1' : memoryWarned.has(reason)) return;
    if (s) s.setItem(key, '1');
    else memoryWarned.add(reason);
  } catch {
    if (memoryWarned.has(reason)) return;
    memoryWarned.add(reason);
  }
  console.warn('[GridForge]', error);
}
