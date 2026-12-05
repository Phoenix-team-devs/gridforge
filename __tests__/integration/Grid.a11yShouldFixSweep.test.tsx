import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

/**
 * Coverage for the a11y "should-fix sweep" (reduced motion and filter input target size).
 *
 * jsdom does not honor `prefers-reduced-motion` media queries or compute pointer
 * target sizes from layout, so these tests assert the rules' static presence in
 * `base.css` (mirrors the pattern in `Grid.cellFocusNoNativeOutline.test.tsx`).
 * Behavioral verification is manual (a tester toggles OS-level reduce-motion and
 * inspects the filter input height in DevTools).
 */
describe('A11y should-fix sweep — base.css regression assertions', () => {
  const css = readFileSync(
    resolve(__dirname, '../../packages/react/src/styles/base.css'),
    'utf8'
  );

  it('`prefers-reduced-motion: reduce` block exists and suppresses transitions/animations/scroll-behavior inside .gf-container', () => {
    // Match the @media block scoped to .gf-container descendants.
    const ruleMatch = css.match(
      /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[^]*?\.gf-container[^]*?\}/
    );
    expect(ruleMatch, 'expected @media (prefers-reduced-motion: reduce) block scoped to .gf-container').toBeTruthy();

    const block = ruleMatch![0];
    expect(block).toMatch(/transition\s*:\s*none\s*!important/);
    expect(block).toMatch(/animation\s*:\s*none\s*!important/);
    expect(block).toMatch(/scroll-behavior\s*:\s*auto\s*!important/);
  });

  it('`.gf-header-filter-input` clears WCAG 2.5.8 24px target height', () => {
    const ruleMatch = css.match(
      /\.gf-header-filter-input\s*\{([^}]*)\}/
    );
    expect(ruleMatch, 'expected .gf-header-filter-input rule').toBeTruthy();

    const block = ruleMatch![1];
    // min-height: 24px is the deterministic guarantee. Padding/font-size are
    // tuned but the min-height is the WCAG-compliance contract.
    const minHeightMatch = block.match(/min-height\s*:\s*(\d+)px/);
    expect(minHeightMatch, 'expected min-height declaration on header filter input').toBeTruthy();
    const minHeight = parseInt(minHeightMatch![1], 10);
    expect(minHeight, 'min-height must be ≥ 24px (WCAG 2.5.8)').toBeGreaterThanOrEqual(24);
  });
});
