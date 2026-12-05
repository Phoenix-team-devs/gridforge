import { describe, it, expect } from 'vitest';
import {
  basicTheme,
  builtInThemeIds,
  resolveBuiltInTheme,
  themeMap,
} from '@gridforge/react-core';

describe('themeDefaults / built-in themes', () => {
  it('lists six built-in theme ids', () => {
    expect(builtInThemeIds).toEqual([
      'basic',
      'basic-dark',
      'spreadsheet',
      'spreadsheet-dark',
      'compact',
      'compact-dark',
    ]);
  });

  it('themeMap resolves each id to a theme with matching name', () => {
    for (const id of builtInThemeIds) {
      expect(themeMap[id]?.name).toBe(id);
    }
  });

  it('resolveBuiltInTheme returns the preset for known strings', () => {
    expect(resolveBuiltInTheme('spreadsheet').name).toBe('spreadsheet');
    expect(resolveBuiltInTheme('compact-dark').name).toBe('compact-dark');
  });

  it('resolveBuiltInTheme falls back to basic for unknown strings', () => {
    expect(resolveBuiltInTheme('not-a-theme').name).toBe('basic');
    expect(resolveBuiltInTheme('not-a-theme')).toBe(basicTheme);
  });
});
