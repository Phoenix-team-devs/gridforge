import React, { createContext, useCallback, useContext, useEffect, useMemo } from 'react';
import type { GridTheme } from '@gridforge/react-core';
import { applyThemeVariables, basicTheme, resolveBuiltInTheme } from '@gridforge/react-core';

interface ThemeContextValue {
  theme: GridTheme;
  applyTheme: (theme: GridTheme) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within ThemeProvider');
  }
  return context;
}

interface ThemeProviderProps {
  children: React.ReactNode;
  /**
   * Applies global `--gf-*` variables. Only **Basic** built-in string ids are resolved here; unknown strings
   * fall back to `basic`. **Pro** built-in string ids are **not** resolved here — use **`GridForge`** for
   * license-aware Pro resolution (theme still applies when ineligible; enforcement matches other premium features),
   * or pass a full **`GridTheme`** object (e.g. from `@gridforge/react` exports).
   */
  theme?: GridTheme | string;
}

export function ThemeProvider({ children, theme: themeProp }: ThemeProviderProps) {
  const theme = useMemo(() => {
    if (themeProp == null || themeProp === '') return basicTheme;
    if (typeof themeProp === 'string') return resolveBuiltInTheme(themeProp);
    return themeProp;
  }, [themeProp]);

  useEffect(() => {
    applyThemeVariables(theme);
  }, [theme]);

  const applyTheme = useCallback((newTheme: GridTheme) => {
    applyThemeVariables(newTheme);
  }, []);

  const value: ThemeContextValue = {
    theme,
    applyTheme,
  };

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
