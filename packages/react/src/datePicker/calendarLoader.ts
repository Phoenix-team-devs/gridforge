/**
 * Loads the calendar module on first use.
 *
 * Eager and library-free. Holds the one runtime `import()` of the package's source. The first
 * `loadCalendar()` call imports the module, registers the 12 locales, then publishes; later calls
 * return the same promise (no retry after a failure). Never called during render or on the server.
 */
import { useSyncExternalStore } from 'react';
import { DATE_PICKER_LOCALE_ENTRIES } from './calendarLocales';

export type CalendarLibrary = typeof import('./calendarLibrary');
type Importer = () => Promise<CalendarLibrary>;

const defaultImporter: Importer = () => import('./calendarLibrary');

let importer: Importer = defaultImporter;
let promise: Promise<CalendarLibrary | null> | null = null;
let value: CalendarLibrary | null = null;
let warned = false;
const listeners = new Set<() => void>();

function publish(next: CalendarLibrary | null): void {
  value = next;
  listeners.forEach((listener) => listener());
}

export function loadCalendar(): Promise<CalendarLibrary | null> {
  if (promise) return promise;
  promise = (async () => {
    try {
      const lib = await importer();
      lib.registerCalendarLocales(DATE_PICKER_LOCALE_ENTRIES);
      publish(lib);
      return lib;
    } catch (error) {
      if (!warned && process.env.NODE_ENV !== 'production') {
        warned = true;
        console.warn(
          '[GridForge] The date picker calendar could not be loaded; date cells and filters keep working without the calendar.',
          error
        );
      }
      return null;
    }
  })();
  return promise;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const getSnapshot = (): CalendarLibrary | null => value;
const getServerSnapshot = (): null => null;

/** The published calendar module, or `null` while absent, failed, or on the server. */
export function useCalendarLibrary(): CalendarLibrary | null {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/** The published module outside render (event handlers). */
export function getCalendarLibrary(): CalendarLibrary | null {
  return value;
}

/** Test-only: forget the load; an optional importer replaces the default for cold-path tests. */
export function __resetCalendarLoaderForTests(nextImporter?: Importer): void {
  importer = nextImporter ?? defaultImporter;
  promise = null;
  warned = false;
  publish(null);
}
