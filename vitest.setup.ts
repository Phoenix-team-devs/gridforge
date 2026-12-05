import { afterEach, beforeAll } from 'vitest';
import { cleanup } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';

// The date picker libraries load on first use; preloading them keeps every test on the library
// path from the first render. Tests that cover the cold path reset the loader themselves.
// Imported in `beforeAll`, not at the top: a top-level import would load the grid modules before
// each test file's `vi.mock` calls are registered, and those mocks would silently stop applying.
// The first load per test file compiles the grid; on a loaded machine that can pass the 10 s
// default hook timeout, so this hook gets its own.
beforeAll(async () => {
  const { loadCalendar } = await import('@gridforge/react/datePicker/calendarLoader');
  await loadCalendar();
}, 60_000);

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

afterEach(() => {
  cleanup();
});
