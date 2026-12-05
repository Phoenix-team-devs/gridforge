import { useMemo } from 'react';
import { GridProvider, basicTheme, resolveBuiltInTheme } from '@gridforge/react-core';
import type { GridModuleProviderProps } from './gridModule';

/**
 * The grid's provider when no Pro module is registered: resolves the theme and
 * nothing else. No licence key is read or verified.
 */
export function CommunityGridProvider({ config, theme, children }: GridModuleProviderProps) {
  const raw = theme !== undefined ? theme : config.theme;
  const resolvedConfig = useMemo(
    () => ({
      ...config,
      theme:
        raw == null || raw === ''
          ? basicTheme
          : typeof raw === 'object'
            ? raw
            : resolveBuiltInTheme(raw),
    }),
    [config, raw]
  );
  return <GridProvider config={resolvedConfig}>{children}</GridProvider>;
}
