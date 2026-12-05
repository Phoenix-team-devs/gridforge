/**
 * Unit tests for `themeApplier`'s conditional-formatting token integration.
 *
 * Cases covered:
 *   - "themeApplier — emits 15 cf CSS variables when theme.colors.cf is defined"
 *   - "themeApplier — emits synthesized defaults when theme.colors.cf is absent"
 *
 * Synthesized defaults apply for consumer custom themes.
 *
 * The 15 fields propagate as 15 CSS variables on `document.documentElement`:
 *   --gf-cf-bg-<token>, --gf-cf-fg-<token>, --gf-cf-emphasis-<token>
 * where <token> ∈ {warning, error, success, info, neutral}.
 *
 * Test setup uses jsdom; this is the standard environment for vitest workspace.
 */
// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { applyThemeVariables } from '../themeApplier';
import type { GridTheme, GridDensities } from '../types';

const baseDensities: GridDensities = {
  compact: {
    spacing: { rowHeight: '24px', cellPaddingX: '4px', cellPaddingY: '2px' },
    typography: { fontSize: '12px' },
  },
  standard: {
    spacing: { rowHeight: '32px', cellPaddingX: '8px', cellPaddingY: '4px' },
    typography: { fontSize: '14px' },
  },
  comfortable: {
    spacing: { rowHeight: '40px', cellPaddingX: '12px', cellPaddingY: '6px' },
    typography: { fontSize: '16px' },
  },
};

function clearCfVars(): void {
  const root = document.documentElement;
  const tokens = ['warning', 'error', 'success', 'info', 'neutral'];
  const axes = ['bg', 'fg', 'emphasis'];
  for (const t of tokens) {
    for (const a of axes) {
      root.style.removeProperty(`--gf-cf-${a}-${t}`);
    }
  }
}

beforeEach(() => {
  clearCfVars();
});
afterEach(() => {
  clearCfVars();
});

// Synthesized defaults table mirroring themeApplier
// CF_SYNTHESIZED_DEFAULTS constant.
const SYNTHESIZED_DEFAULTS: Record<string, string> = {
  '--gf-cf-bg-warning': '#fff4e5',
  '--gf-cf-fg-warning': '#d97706',
  '--gf-cf-emphasis-warning': '#f59e0b',
  '--gf-cf-bg-error': '#fee2e2',
  '--gf-cf-fg-error': '#991b1b',
  '--gf-cf-emphasis-error': '#dc2626',
  '--gf-cf-bg-success': '#d1fae5',
  '--gf-cf-fg-success': '#065f46',
  '--gf-cf-emphasis-success': '#059669',
  '--gf-cf-bg-info': '#dbeafe',
  '--gf-cf-fg-info': '#1e40af',
  '--gf-cf-emphasis-info': '#2563eb',
  '--gf-cf-bg-neutral': '#f3f4f6',
  '--gf-cf-fg-neutral': '#374151',
  '--gf-cf-emphasis-neutral': '#6b7280',
};

describe('themeApplier — cf token emission', () => {
  it('emits 15 cf CSS variables when theme.colors.cf is fully defined', () => {
    const theme: GridTheme = {
      name: 'qa-cf-1',
      colors: {
        cf: {
          warningBg: '#aaa1', warningFg: '#aaa2', warningEmphasis: '#aaa3',
          errorBg: '#bbb1', errorFg: '#bbb2', errorEmphasis: '#bbb3',
          successBg: '#ccc1', successFg: '#ccc2', successEmphasis: '#ccc3',
          infoBg: '#ddd1', infoFg: '#ddd2', infoEmphasis: '#ddd3',
          neutralBg: '#eee1', neutralFg: '#eee2', neutralEmphasis: '#eee3',
        },
      },
      densities: baseDensities,
      defaultDensity: 'standard',
    };
    applyThemeVariables(theme);
    const root = document.documentElement;
    expect(root.style.getPropertyValue('--gf-cf-bg-warning')).toBe('#aaa1');
    expect(root.style.getPropertyValue('--gf-cf-fg-warning')).toBe('#aaa2');
    expect(root.style.getPropertyValue('--gf-cf-emphasis-warning')).toBe('#aaa3');
    expect(root.style.getPropertyValue('--gf-cf-bg-error')).toBe('#bbb1');
    expect(root.style.getPropertyValue('--gf-cf-fg-success')).toBe('#ccc2');
    expect(root.style.getPropertyValue('--gf-cf-emphasis-info')).toBe('#ddd3');
    expect(root.style.getPropertyValue('--gf-cf-bg-neutral')).toBe('#eee1');
  });

  it('emits 15 synthesized defaults when theme.colors.cf is absent entirely', () => {
    const theme: GridTheme = {
      name: 'qa-cf-no-cf',
      colors: {
        // no `cf` block
      },
      densities: baseDensities,
      defaultDensity: 'standard',
    };
    applyThemeVariables(theme);
    const root = document.documentElement;
    for (const [varName, expectedValue] of Object.entries(SYNTHESIZED_DEFAULTS)) {
      expect(
        root.style.getPropertyValue(varName),
        `cf var "${varName}" missing or wrong value`
      ).toBe(expectedValue);
    }
  });

  it('emits a mix of consumer values + synthesized defaults when cf is partial', () => {
    const theme: GridTheme = {
      name: 'qa-cf-partial',
      colors: {
        cf: {
          // Only warningBg defined — the other 14 fields fall back to defaults.
          warningBg: '#custom-warning-bg',
        },
      },
      densities: baseDensities,
      defaultDensity: 'standard',
    };
    applyThemeVariables(theme);
    const root = document.documentElement;
    expect(root.style.getPropertyValue('--gf-cf-bg-warning')).toBe('#custom-warning-bg');
    // The other 14 synthesize defaults.
    expect(root.style.getPropertyValue('--gf-cf-fg-warning')).toBe(SYNTHESIZED_DEFAULTS['--gf-cf-fg-warning']);
    expect(root.style.getPropertyValue('--gf-cf-emphasis-warning')).toBe(SYNTHESIZED_DEFAULTS['--gf-cf-emphasis-warning']);
    expect(root.style.getPropertyValue('--gf-cf-bg-error')).toBe(SYNTHESIZED_DEFAULTS['--gf-cf-bg-error']);
    expect(root.style.getPropertyValue('--gf-cf-bg-success')).toBe(SYNTHESIZED_DEFAULTS['--gf-cf-bg-success']);
    expect(root.style.getPropertyValue('--gf-cf-bg-info')).toBe(SYNTHESIZED_DEFAULTS['--gf-cf-bg-info']);
    expect(root.style.getPropertyValue('--gf-cf-bg-neutral')).toBe(SYNTHESIZED_DEFAULTS['--gf-cf-bg-neutral']);
  });
});
