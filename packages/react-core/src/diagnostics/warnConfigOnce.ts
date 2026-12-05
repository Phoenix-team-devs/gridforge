/**
 * Dev-only configuration warning helper. Logs `console.warn` at most once per
 * session per reason key, identifying silent grid-misconfiguration that would
 * otherwise produce confusing render output without diagnostic.
 *
 * Lives in `@gridforge/react-core` (not `@gridforge/core`) because the helper
 * touches `window.sessionStorage` for cross-mount dedup; `@gridforge/core` is
 * DOM-free per the `coreNoDom` invariant. The two warn-once channels
 * (watermark / config) keep separate session-storage prefixes; the
 * cross-channel dedup boundary is intentional.
 *
 * The dev gate is a static `process.env.NODE_ENV !== 'production'` check so
 * consumers' production bundles tree-shake this entire helper away at build
 * time. Do not replace with a runtime check.
 */

const CONFIG_WARN_STORAGE_PREFIX = 'gridforge:config_warned:';

function getStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

const memoryWarned = new Set<string>();

function hasWarned(reason: string): boolean {
  const key = `${CONFIG_WARN_STORAGE_PREFIX}${reason}`;
  const storage = getStorage();
  if (storage) {
    try {
      return storage.getItem(key) === '1';
    } catch {
      return memoryWarned.has(reason);
    }
  }
  return memoryWarned.has(reason);
}

function setWarned(reason: string): void {
  const key = `${CONFIG_WARN_STORAGE_PREFIX}${reason}`;
  const storage = getStorage();
  if (storage) {
    try {
      storage.setItem(key, '1');
    } catch {
      memoryWarned.add(reason);
    }
  } else {
    memoryWarned.add(reason);
  }
}

/**
 * Emit a configuration warning at most once per session per reason. Dev-only:
 * the static NODE_ENV gate tree-shakes the helper body from production builds.
 */
export function warnConfigOnce(message: string, reason: string): void {
  if (process.env.NODE_ENV === 'production') return;
  if (hasWarned(reason)) return;
  setWarned(reason);
  console.warn(message);
}

/**
 * For tests: reset in-memory warned set (does not clear sessionStorage).
 */
export function __resetConfigWarningForTests(): void {
  memoryWarned.clear();
}
