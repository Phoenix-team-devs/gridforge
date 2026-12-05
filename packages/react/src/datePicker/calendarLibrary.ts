/**
 * The lazy calendar module.
 *
 * The only file in the package that imports `react-datepicker` and `@floating-ui/react` at runtime.
 * It is reached only through `import('./calendarLibrary')` in `calendarLoader.ts`, so the bundler
 * puts both libraries in their own chunk, out of the first load. Eager files may `import type` from
 * here. No top-level side effect and no CSS import: `react-datepicker.css` stays imported by the
 * eager `DateEditor.tsx` and `DatePickerPrimitive.tsx`, so the stylesheet order is unchanged.
 */
import DatePicker, { registerLocale } from 'react-datepicker';
import { flip, shift } from '@floating-ui/react';
import type { Locale } from 'date-fns';

export { DatePicker };

/** One stable array, same middleware and options both surfaces passed inline before. */
export const popperModifiers = [flip(), shift({ padding: 8 })];

export function registerCalendarLocales(entries: ReadonlyArray<readonly [string, Locale]>): void {
  for (const [key, localeObject] of entries) registerLocale(key, localeObject);
}
