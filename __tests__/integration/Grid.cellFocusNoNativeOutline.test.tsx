import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

// Regression coverage for the black ring on
// keyboard interaction with focused cell.
//
// Cells use tabIndex={0} (BaseCell.tsx:81). When the user presses Enter / Tab /
// Backspace / Delete on a focused cell and the grid handler intentionally
// returns early (no preventDefault), the browser registers the keyboard event
// as a :focus-visible trigger and renders its default outline (typically a
// 2-3px dark ring) on top of the grid's own focus chrome.
//
// The original CSS suppression rule was gated by [data-cell-selection='none']
// (base.css:542), so the suppression only applied in selection-disabled mode.
// In all other modes the native outline showed through.
//
// Fix: a global outline-suppression rule that applies in all selection modes,
// covering both :focus and :focus-visible. GridForge owns the focus chrome via
// .gf-cell-focused and :focus-within (intended blue chrome); the native
// outline is unwanted in every mode, not just 'none'.
//
// jsdom does not process external CSS files and does not implement
// :focus-visible matching. Test asserts the rule's static presence in base.css.

describe('Cell focus — native outline suppressed in all selection modes', () => {
  const css = readFileSync(
    resolve(__dirname, '../../packages/react/src/styles/base.css'),
    'utf8'
  );

  it('global outline-suppression rule exists for .gf-cell:focus and :focus-visible', () => {
    // Match the rule block. Allow the two selectors in any order joined by `,`.
    const ruleMatch = css.match(
      /\.gf-cell:focus(?:-visible)?:not\(\.gf-cell-editing\)\s*,\s*\.gf-cell:focus(?:-visible)?:not\(\.gf-cell-editing\)\s*\{([^}]*)\}/
    );
    expect(ruleMatch, 'expected combined :focus + :focus-visible rule').toBeTruthy();

    const block = ruleMatch![1];
    expect(block).toMatch(/outline\s*:\s*none/);
  });

  it('rule applies in all selection modes — NOT gated by [data-cell-selection]', () => {
    // The new rule's selector must NOT contain a [data-cell-selection='...'] prefix.
    // Find every line that targets `.gf-cell:focus` or `:focus-visible` with
    // outline: none, and confirm at least one is unscoped (i.e., no attribute prefix
    // on the same selector).
    const focusRules = [
      ...css.matchAll(
        /([^\n{}]*\.gf-cell:focus(?:-visible)?:not\(\.gf-cell-editing\)[^\n{}]*)\s*\{[^}]*outline\s*:\s*none/g
      ),
    ];

    expect(
      focusRules.length,
      'expected at least one outline:none rule on .gf-cell:focus(-visible)'
    ).toBeGreaterThan(0);

    const unscoped = focusRules.find(
      (m) => !/\[data-cell-selection/.test(m[1])
    );
    expect(
      unscoped,
      'at least one .gf-cell:focus(-visible) outline:none rule must apply WITHOUT a [data-cell-selection] prefix — otherwise the black ring returns in default selection modes'
    ).toBeTruthy();
  });

  it('the [data-cell-selection=none] mouse-focus outline-suppression rule is preserved (no regression on mouse clicks)', () => {
    // The gated rule was
    // refined to scope outline-suppression to *mouse* focus only (`:focus:not(:focus-visible)`)
    // so keyboard focus can paint a visible 2px outline (a separate `:focus-visible` rule
    // was added). The mouse-focus suppression behavior is preserved — the selector now
    // includes a `:not(:focus-visible)` qualifier to leave keyboard focus alone.
    const gatedMatch = css.match(
      /\[data-cell-selection='none'\]\s+\.gf-cell:focus(?::not\(:focus-visible\))?:not\(\.gf-cell-editing\)\s*\{([^}]*)\}/
    );
    expect(gatedMatch, 'gated [data-cell-selection=none] mouse-focus outline rule must remain').toBeTruthy();
    expect(gatedMatch![1]).toMatch(/outline\s*:\s*none/);
  });

  it('keyboard focus in [data-cell-selection=none] mode paints a visible :focus-visible outline (WCAG 2.4.7)', () => {
    // Keyboard focus must be
    // visible in every selection mode. This rule adds the WCAG-required outline.
    const focusVisibleMatch = css.match(
      /\[data-cell-selection='none'\]\s+\.gf-cell:focus-visible:not\(\.gf-cell-editing\)\s*\{([^}]*)\}/
    );
    expect(focusVisibleMatch, 'keyboard focus outline rule must exist for WCAG 2.4.7').toBeTruthy();
    expect(focusVisibleMatch![1]).toMatch(/outline\s*:\s*\d+px\s+solid/);
  });
});
