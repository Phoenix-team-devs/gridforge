/**
 * `calendarLoader.ts` contract (mutants L1 to L8).
 *
 * Red before Implementation: `../calendarLoader`, `../calendarLibrary` and `../calendarLocales` do
 * not exist (module not found).
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import * as realLibrary from '../calendarLibrary';
import { DATE_PICKER_LOCALE_ENTRIES } from '../calendarLocales';
import {
  loadCalendar,
  useCalendarLibrary,
  getCalendarLibrary,
  __resetCalendarLoaderForTests,
} from '../calendarLoader';
import { GRIDFORGE_CALENDAR_WARNING, deferred, restorePreload } from './calendarTestUtils';

type LocaleScope = { __localeData__?: Record<string, unknown> };
const scope = window as unknown as LocaleScope;

const gridForgeWarnings = (spy: ReturnType<typeof vi.spyOn>) =>
  spy.mock.calls.filter((args: unknown[]) => String(args[0]).includes(GRIDFORGE_CALENDAR_WARNING));

let warnSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(async () => {
  warnSpy.mockRestore();
  vi.unstubAllEnvs();
  await restorePreload();
});

describe('loadCalendar: one import, registration before publish', () => {
  it('two calls run the importer once and share one promise (L1)', async () => {
    const importer = vi.fn(() => Promise.resolve(realLibrary));
    __resetCalendarLoaderForTests(importer);
    const first = loadCalendar();
    const second = loadCalendar();
    expect(second).toBe(first);
    const lib = await first;
    await loadCalendar();
    expect(importer).toHaveBeenCalledTimes(1);
    expect(lib).not.toBeNull();
    expect(typeof lib!.DatePicker).not.toBe('undefined');
    expect(Array.isArray(lib!.popperModifiers)).toBe(true);
    expect(lib!.popperModifiers).toHaveLength(2);
    expect(typeof lib!.registerCalendarLocales).toBe('function');
  });

  it('subscribers see all 12 locales registered at the first notification (L2)', async () => {
    delete scope.__localeData__;
    const pending = deferred<typeof realLibrary>();
    __resetCalendarLoaderForTests(() => pending.promise);
    const seenAtPublish: Array<Record<string, unknown> | undefined> = [];
    const { result } = renderHook(() => {
      const lib = useCalendarLibrary();
      if (lib && seenAtPublish.length === 0)
        seenAtPublish.push({ ...(scope.__localeData__ ?? {}) });
      return lib;
    });
    expect(result.current).toBeNull();
    void loadCalendar();
    await act(async () => {
      pending.resolve(realLibrary);
      await loadCalendar();
    });
    expect(result.current).not.toBeNull();
    expect(seenAtPublish).toHaveLength(1);
    const registered = seenAtPublish[0]!;
    expect(DATE_PICKER_LOCALE_ENTRIES).toHaveLength(12);
    for (const [key, localeObject] of DATE_PICKER_LOCALE_ENTRIES) {
      expect(registered[key], key).toBe(localeObject);
    }
  });

  it('registers before it publishes: nothing is published while the locales are being registered (L2)', async () => {
    let publishedDuringRegistration: unknown = 'unset';
    const watching = {
      ...realLibrary,
      registerCalendarLocales: (
        entries: Parameters<typeof realLibrary.registerCalendarLocales>[0]
      ) => {
        publishedDuringRegistration = getCalendarLibrary();
        realLibrary.registerCalendarLocales(entries);
      },
    };
    __resetCalendarLoaderForTests(() => Promise.resolve(watching as typeof realLibrary));
    await loadCalendar();
    expect(publishedDuringRegistration).toBeNull();
    expect(getCalendarLibrary()).not.toBeNull();
  });

  it('keeps the 12 keys in the registered order', () => {
    expect(DATE_PICKER_LOCALE_ENTRIES.map(([key]) => key)).toEqual([
      'en-US',
      'en-GB',
      'de-DE',
      'fr-FR',
      'es-ES',
      'it-IT',
      'nl-NL',
      'pt-BR',
      'tr-TR',
      'ja-JP',
      'zh-CN',
      'ru-RU',
    ]);
  });
});

describe('loadCalendar: failure', () => {
  it('a rejecting import resolves null, never rejects, warns once in test, and is not retried (L3, L5, L6)', async () => {
    vi.stubEnv('NODE_ENV', 'test');
    const importer = vi.fn(() => Promise.reject(new Error('chunk failed')));
    __resetCalendarLoaderForTests(importer);
    await expect(loadCalendar()).resolves.toBeNull();
    await expect(loadCalendar()).resolves.toBeNull();
    expect(importer).toHaveBeenCalledTimes(1);
    expect(gridForgeWarnings(warnSpy)).toHaveLength(1);
  });

  it('warns in development too', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    __resetCalendarLoaderForTests(() => Promise.reject(new Error('chunk failed')));
    await loadCalendar();
    expect(gridForgeWarnings(warnSpy)).toHaveLength(1);
  });

  it('does not warn in production (L4)', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    __resetCalendarLoaderForTests(() => Promise.reject(new Error('chunk failed')));
    await expect(loadCalendar()).resolves.toBeNull();
    expect(gridForgeWarnings(warnSpy)).toHaveLength(0);
  });

  it('a registration failure resolves null, warns once and publishes nothing (L8)', async () => {
    vi.stubEnv('NODE_ENV', 'test');
    const broken = {
      ...realLibrary,
      registerCalendarLocales: () => {
        throw new Error('registration failed');
      },
    };
    __resetCalendarLoaderForTests(() => Promise.resolve(broken as typeof realLibrary));
    const { result } = renderHook(() => useCalendarLibrary());
    let outcome: unknown = 'unset';
    await act(async () => {
      outcome = await loadCalendar();
    });
    expect(outcome).toBeNull();
    expect(result.current).toBeNull();
    expect(gridForgeWarnings(warnSpy)).toHaveLength(1);
  });
});

describe('useCalendarLibrary', () => {
  it('re-renders a mounted subscriber when the library is published', async () => {
    const pending = deferred<typeof realLibrary>();
    __resetCalendarLoaderForTests(() => pending.promise);
    const { result } = renderHook(() => useCalendarLibrary());
    expect(result.current).toBeNull();
    await act(async () => {
      void loadCalendar();
      pending.resolve(realLibrary);
      await loadCalendar();
    });
    expect(result.current).not.toBeNull();
  });

  it('the server snapshot is null even after the library is loaded (L7)', async () => {
    await restorePreload();
    function Probe(): React.ReactElement {
      return React.createElement('span', null, useCalendarLibrary() ? 'library' : 'none');
    }
    expect(renderToString(React.createElement(Probe))).toContain('none');
  });

  it('is never called during render: rendering a subscriber does not start the import', () => {
    const importer = vi.fn(() => new Promise<typeof realLibrary>(() => {}));
    __resetCalendarLoaderForTests(importer);
    renderHook(() => useCalendarLibrary());
    expect(importer).not.toHaveBeenCalled();
  });
});
