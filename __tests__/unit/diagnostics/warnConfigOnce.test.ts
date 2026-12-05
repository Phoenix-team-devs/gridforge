/**
 * `warnConfigOnce` unit tests. This helper lives in `@gridforge/react-core`'s
 * diagnostics module — `@gridforge/core` is DOM-free per the `coreNoDom`
 * invariant and the helper touches `window.sessionStorage`. Tests import
 * through the public package boundary (`@gridforge/react-core`) matching the
 * convention used by `descriptors.test.ts` and `usePinnedColumns.test.tsx`.
 *
 * Covers:
 * - `_emitsOncePerReason` — repeat calls with the same reason produce one warn
 * - `_silentInProduction` — NODE_ENV=production tree-shake-safe gate suppresses
 * - `_storageFallbackOnUnavailable` — sessionStorage missing/throwing falls back
 *   to in-memory dedup, still once per reason
 * - `_doesNotCollideWithWatermarkPrefix` — config and watermark dedup channels
 *   use distinct sessionStorage prefixes so they cannot poison each other
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { warnConfigOnce, __resetConfigWarningForTests } from '@gridforge/react-core';

const CONFIG_PREFIX = 'gridforge:config_warned:';
const WATERMARK_PREFIX = 'gridforge:watermark_warned:';

describe('warnConfigOnce', () => {
  let consoleWarnSpy: ReturnType<typeof vi.spyOn>;
  const originalEnv = process.env.NODE_ENV;

  beforeEach(() => {
    __resetConfigWarningForTests();
    consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      window.sessionStorage.clear();
    } catch {
      /* ignore */
    }
  });

  afterEach(() => {
    consoleWarnSpy.mockRestore();
    process.env.NODE_ENV = originalEnv;
    try {
      window.sessionStorage.clear();
    } catch {
      /* ignore */
    }
  });

  it('sessionWarning_warnConfigOnce_emitsOncePerReason — second call with same reason is suppressed; distinct reasons each warn once', () => {
    process.env.NODE_ENV = 'development';

    warnConfigOnce('first message', 'config:duplicate-column-id:foo');
    warnConfigOnce('first message (repeat)', 'config:duplicate-column-id:foo');
    expect(consoleWarnSpy).toHaveBeenCalledTimes(1);
    expect(consoleWarnSpy).toHaveBeenCalledWith('first message');

    warnConfigOnce('different reason', 'config:unmatched-pinned-id:left:bar');
    expect(consoleWarnSpy).toHaveBeenCalledTimes(2);

    warnConfigOnce('different reason (repeat)', 'config:unmatched-pinned-id:left:bar');
    expect(consoleWarnSpy).toHaveBeenCalledTimes(2);
  });

  it('sessionWarning_warnConfigOnce_silentInProduction — NODE_ENV=production short-circuits before any console.warn or storage write', () => {
    process.env.NODE_ENV = 'production';
    warnConfigOnce('would-warn-in-dev', 'config:duplicate-column-id:foo');
    warnConfigOnce('would-warn-in-dev', 'config:duplicate-column-id:bar');
    expect(consoleWarnSpy).not.toHaveBeenCalled();
  });

  it('sessionWarning_warnConfigOnce_storageFallbackOnUnavailable — when sessionStorage is unavailable, dedup falls back to in-memory and still warns only once', () => {
    process.env.NODE_ENV = 'development';
    const originalSessionStorage = window.sessionStorage;
    try {
      // Force sessionStorage to be unavailable. The helper guards `getStorage()`
      // and falls back to the module-level `memoryWarned` Set.
      Object.defineProperty(window, 'sessionStorage', {
        configurable: true,
        get() {
          throw new Error('sessionStorage unavailable');
        },
      });
      warnConfigOnce('msg', 'config:duplicate-column-id:foo');
      warnConfigOnce('msg', 'config:duplicate-column-id:foo');
      expect(consoleWarnSpy).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(window, 'sessionStorage', {
        configurable: true,
        value: originalSessionStorage,
      });
    }
  });

  it('sessionWarning_warnConfigOnce_doesNotCollideWithWatermarkPrefix — config storage prefix is distinct from the watermark prefix', () => {
    process.env.NODE_ENV = 'development';
    // Pre-seed the watermark slot with the same trailing reason key — config
    // dedup must not consult that slot.
    try {
      window.sessionStorage.setItem(`${WATERMARK_PREFIX}duplicate-column-id:foo`, '1');
    } catch {
      /* ignore */
    }
    warnConfigOnce('first', 'duplicate-column-id:foo');
    expect(consoleWarnSpy).toHaveBeenCalledTimes(1);

    // The config helper should have written to the config-prefixed key, not
    // the watermark-prefixed one.
    let configKeyValue: string | null = null;
    let watermarkKeyValue: string | null = null;
    try {
      configKeyValue = window.sessionStorage.getItem(
        `${CONFIG_PREFIX}duplicate-column-id:foo`
      );
      watermarkKeyValue = window.sessionStorage.getItem(
        `${WATERMARK_PREFIX}duplicate-column-id:foo`
      );
    } catch {
      /* ignore */
    }
    expect(configKeyValue).toBe('1');
    // Pre-seeded value is preserved exactly — config writer did not touch it.
    expect(watermarkKeyValue).toBe('1');
  });
});
