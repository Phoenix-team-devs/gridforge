import { describe, it, expect, beforeEach } from 'vitest';
import { applyThemeVariables, basicTheme } from '@gridforge/react-core';
import type { GridTheme } from '@gridforge/react-core';

/**
 * Coverage for the `--gf-header-border` public theme token Feature Spec:
 * `themeApplier` emits the variable when `theme.colors.headerBorder` is set
 * and omits it when the field is undefined, preserving the CSS fallback chain
 * to `--gf-cell-border` declared at `packages/react/src/styles/base.css:683-684`.
 */
describe('themeApplier — headerBorder token', () => {
  beforeEach(() => {
    document.documentElement.style.removeProperty('--gf-header-border');
  });

  it('emits --gf-header-border when theme.colors.headerBorder is set', () => {
    const theme: GridTheme = {
      ...basicTheme,
      colors: { ...basicTheme.colors, headerBorder: '#0f172a' },
    };
    applyThemeVariables(theme);
    expect(document.documentElement.style.getPropertyValue('--gf-header-border')).toBe('#0f172a');
  });

  it('omits --gf-header-border when theme.colors.headerBorder is undefined', () => {
    const theme: GridTheme = {
      ...basicTheme,
      colors: { ...basicTheme.colors, headerBorder: undefined },
    };
    applyThemeVariables(theme);
    expect(document.documentElement.style.getPropertyValue('--gf-header-border')).toBe('');
  });
});
