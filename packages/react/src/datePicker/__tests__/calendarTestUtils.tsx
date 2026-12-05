/**
 * Shared helpers for the lazy-calendar tests.
 *
 * The loader is driven through `__resetCalendarLoaderForTests(importer)`: a deferred importer keeps the
 * library absent (the shell renders) until the test resolves it; resolving with the real module (or a
 * counting wrapper of it) is the arrival. `restorePreload()` puts the default importer back and loads
 * the library, so later tests in the file see the preload that `vitest.setup.ts` provides.
 */
import React, { forwardRef } from 'react';
import { vi, type Mock } from 'vitest';
import { act } from '@testing-library/react';
import * as realLibrary from '../calendarLibrary';
import { __resetCalendarLoaderForTests, loadCalendar } from '../calendarLoader';

export type CalendarModule = typeof realLibrary;

export interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason: unknown) => void;
}

export function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/**
 * The real library module with `DatePicker` wrapped so a test can tell the library input from the
 * shell input (both render identical markup by contract). `renders()` counts library renders.
 */
export function countingLibrary(): { module: CalendarModule; renders: () => number } {
  let count = 0;
  const Real = realLibrary.DatePicker as unknown as React.ComponentType<Record<string, unknown>>;
  const Counting = forwardRef<unknown, Record<string, unknown>>(
    function CountingDatePicker(props, ref) {
      count += 1;
      return <Real {...props} ref={ref} />;
    }
  );
  return {
    module: { ...realLibrary, DatePicker: Counting as unknown as CalendarModule['DatePicker'] },
    renders: () => count,
  };
}

/** Library absent: the import is pending until the returned deferred settles. */
export function libraryPending(): {
  importer: Mock;
  pending: Deferred<CalendarModule>;
  arrive: (module?: CalendarModule) => Promise<void>;
  fail: (error?: unknown) => Promise<void>;
} {
  const pending = deferred<CalendarModule>();
  const importer = vi.fn(() => pending.promise);
  __resetCalendarLoaderForTests(importer as unknown as () => Promise<CalendarModule>);
  return {
    importer,
    pending,
    arrive: async (module: CalendarModule = realLibrary) => {
      await act(async () => {
        pending.resolve(module);
        await pending.promise;
        await loadCalendar();
      });
    },
    fail: async (error: unknown = new Error('chunk failed')) => {
      await act(async () => {
        pending.reject(error);
        await loadCalendar();
      });
    },
  };
}

/** Library present before the first render (the preload path). */
export async function libraryPresent(module?: CalendarModule): Promise<void> {
  __resetCalendarLoaderForTests(module ? () => Promise.resolve(module) : undefined);
  await act(async () => {
    await loadCalendar();
  });
}

/** Default importer back and loaded: the state `vitest.setup.ts` gives every test. */
export async function restorePreload(): Promise<void> {
  __resetCalendarLoaderForTests();
  await act(async () => {
    await loadCalendar();
  });
}

export const nextFrame = (): Promise<void> =>
  new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

/** The open calendar popper(s) in the portal root. */
export const openCalendars = (): NodeListOf<Element> =>
  document.querySelectorAll('.react-datepicker-popper');

export const GRIDFORGE_CALENDAR_WARNING =
  '[GridForge] The date picker calendar could not be loaded';
