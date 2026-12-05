import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

// The date picker's month and year dropdowns sit on the picker header, and
// react-datepicker's own CSS gives them `color: inherit`, which left dark text on dark headers.
// jsdom does not process external CSS, so — like `Grid.rangeOverSelectedRow.test.ts` — this
// asserts against the stylesheet source.

const css = readFileSync(
  resolve(__dirname, '../../packages/react/src/styles/base.css'),
  'utf8'
).replace(/\/\*[\s\S]*?\*\//g, '');

const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
  selectors: m[1].split(',').map((s) => s.trim().replace(/\s+/g, ' ')),
  body: m[2],
}));

const bodiesFor = (selector: string) =>
  rules.filter((r) => r.selectors.includes(selector)).map((r) => r.body);

describe('date picker month/year dropdowns follow the header', () => {
  for (const part of ['month', 'year']) {
    it(`${part} dropdown text uses the header text colour`, () => {
      const bodies = bodiesFor(`.gf-datepicker .react-datepicker__${part}-select`);
      expect(bodies.some((b) => /(^|;)\s*color:\s*var\(\s*--gf-header-text\b/.test(b))).toBe(true);
    });

    it(`${part} dropdown options get a solid themed background`, () => {
      const bodies = bodiesFor(`.gf-datepicker .react-datepicker__${part}-select option`);
      expect(bodies.some((b) => /color:\s*var\(\s*--gf-text\b/.test(b))).toBe(true);
      expect(bodies.some((b) => /background-color:\s*var\(\s*--gf-cell-background\b/.test(b))).toBe(
        true
      );
    });
  }
});

// On dark themes the time column stayed white, the "Time" title
// black, hover states react-datepicker's light grey, and white text sat on the light accent of the
// selected day/time and the Ok button.
const TIME_ITEM =
  '.gf-datepicker .react-datepicker__time-container .react-datepicker__time .react-datepicker__time-box ul.react-datepicker__time-list li.react-datepicker__time-list-item';
const has = (selector: string, decl: RegExp) => bodiesFor(selector).some((b) => decl.test(b));

describe('date picker states follow the theme on dark themes', () => {
  it('time column takes the picker background', () => {
    expect(
      has(
        '.gf-datepicker .react-datepicker__time-container .react-datepicker__time',
        /background:\s*var\(\s*--gf-cell-background\b/
      )
    ).toBe(true);
  });

  it('"Time" title uses the header text colour', () => {
    expect(
      has('.gf-datepicker .react-datepicker-time__header', /color:\s*var\(\s*--gf-header-text\b/)
    ).toBe(true);
  });

  it('day hover matches react-datepicker’s weight and uses the row hover token', () => {
    expect(
      has(
        ".gf-datepicker .react-datepicker__day:not([aria-disabled='true']):hover",
        /background:\s*var\(\s*--gf-row-background-hover\b/
      )
    ).toBe(true);
  });

  it('time item hover and selected beat react-datepicker’s long selectors', () => {
    expect(
      has(`${TIME_ITEM}:hover`, /background-color:\s*var\(\s*--gf-row-background-hover\b/)
    ).toBe(true);
    expect(
      has(`${TIME_ITEM}--selected`, /background-color:\s*var\(\s*--gf-cell-border-focus\b/)
    ).toBe(true);
    expect(has(`${TIME_ITEM}--selected`, /(^|;)\s*color:\s*var\(\s*--gf-cell-background\b/)).toBe(
      true
    );
  });

  it('text on the accent (selected day, Ok button) uses the picker background, not white', () => {
    expect(
      has(
        '.gf-datepicker .react-datepicker__day--selected',
        /(^|;)\s*color:\s*var\(\s*--gf-cell-background\b/
      )
    ).toBe(true);
    expect(
      has('.gf-datepicker-apply-btn-primary', /(^|;)\s*color:\s*var\(\s*--gf-cell-background\b/)
    ).toBe(true);
  });

  it('hovering the selected day or time keeps the accent text colour', () => {
    expect(
      has(
        ".gf-datepicker .react-datepicker__day--selected:not([aria-disabled='true']):hover",
        /(^|;)\s*color:\s*var\(\s*--gf-cell-background\b/
      )
    ).toBe(true);
    expect(
      has(`${TIME_ITEM}--selected:hover`, /background-color:\s*var\(\s*--gf-cell-border-focus\b/)
    ).toBe(true);
  });

  it('a selected day in the next/previous month row keeps the accent text colour', () => {
    expect(
      has(
        '.gf-datepicker .react-datepicker__day--outside-month.react-datepicker__day--selected',
        /(^|;)\s*color:\s*var\(\s*--gf-cell-background\b/
      )
    ).toBe(true);
    expect(
      has(
        '.gf-datepicker .react-datepicker__day--outside-month.react-datepicker__day--keyboard-selected',
        /(^|;)\s*color:\s*var\(\s*--gf-cell-background\b/
      )
    ).toBe(true);
  });
});
