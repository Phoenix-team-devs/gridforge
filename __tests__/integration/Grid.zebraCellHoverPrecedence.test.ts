import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

// Regression coverage: zebra striping masked cell hover.
//
// base.css declares the precedence `cell hover > row hover > zebra/base`, but the zebra
// fill for odd-row cells carries five `:not(...)` exclusions and so scored (0,10,0), while
// the cell-hover rule scored only (0,9,0). On odd rows zebra therefore won and the pointer
// cell showed no hover feedback at all. Row hover was never affected: both of its rules
// already carry a `.gf-table-row[data-row-hovered='true']` ancestor worth two extra points.
//
// The fix gives the cell-hover rule that same ancestor. It is not a new match condition —
// `data-row-hovered` is written by the same unconditional pointer handlers as
// `data-cell-pointer-hovered` (`useInteractionRefs`), so the row under the pointer always
// carries it, including when `showRowHover` is off.
//
// jsdom does not process external CSS files, so — mirroring
// `Grid.cellFocusNoNativeOutline.test.tsx` — this asserts the property statically against
// the stylesheet source. Specificity is the thing that regressed, so specificity is what is
// asserted rather than the exact selector text.

const css = readFileSync(
  resolve(__dirname, '../../packages/react/src/styles/base.css'),
  'utf8'
);

/**
 * Class-column specificity (the `b` of `a,b,c`) for the selectors in this file: classes,
 * attribute selectors and pseudo-classes each score one, and `:not(...)` contributes its
 * argument. Every selector here is built from those, so counting `.` and `[` tokens is
 * exact — `:not(.gf-cell-editing)` is scored by the `.gf-cell-editing` inside it.
 */
function classSpecificity(selector: string): number {
  return (
    (selector.match(/\.[A-Za-z_-]/g) ?? []).length + (selector.match(/\[/g) ?? []).length
  );
}

/** The selector of the first rule whose block sets `background-color` to `token`. */
function selectorForBackgroundToken(token: string): string {
  const match = css.match(
    new RegExp(`([^{}]+)\\{[^{}]*background-color:[^;{}]*${token}[^;{}]*;`, 'm')
  );
  if (!match) throw new Error(`no rule found painting ${token}`);
  return match[1].replace(/\/\*[\s\S]*?\*\//g, '').trim().replace(/\s+/g, ' ');
}

describe('zebra vs cell hover precedence', () => {
  const zebra = selectorForBackgroundToken('--gf-cell-background-zebra-alternate');
  const cellHover = selectorForBackgroundToken('--gf-cell-pointer-hover');

  it('the cell-hover rule outranks the zebra fill', () => {
    expect(zebra).toContain("[data-show-zebra-rows='true']");
    expect(cellHover).toContain("[data-cell-pointer-hovered='true']");
    // Strictly greater, not equal: a tie would leave the outcome to source order, which is
    // exactly the kind of accident this test exists to catch.
    expect(classSpecificity(cellHover)).toBeGreaterThan(classSpecificity(zebra));
  });

  it('cell hover stays gated behind [data-show-cell-hover] so zebra is untouched when it is off', () => {
    expect(cellHover).toContain("[data-show-cell-hover='true']");
  });

  it('row hover still outranks the zebra fill', () => {
    const rowHoverBand = selectorForBackgroundToken('--gf-cell-row-hover-band');
    expect(classSpecificity(rowHoverBand)).toBeGreaterThan(classSpecificity(zebra));
  });
});
