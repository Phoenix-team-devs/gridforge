import React, { createContext, useContext, useCallback, useState, useEffect } from 'react';
import type {
  GridConfig,
  CellPosition,
  RangeSelection,
  GridTheme,
  MinimalLicenseState,
  DensityLevel,
} from './types';
import { basicTheme, resolveBuiltInTheme } from './themeDefaults';
import { applyThemeVariables } from './themeApplier';

const INITIAL_LICENSE_STATE: MinimalLicenseState = {
  status: 'missing',
  warnings: [],
  reason: 'License key is missing',
};

interface GridContextValue<TData = any> {
  config: GridConfig<TData>;
  theme: GridTheme;
  /** Active density level. Resolved as `config.density ?? theme.defaultDensity`. */
  density: DensityLevel;
  licenseVerifyResult: MinimalLicenseState;
  featureViolation: string | null;
  setFeatureViolation: (featureKey: string | null) => void;
  editingCell: CellPosition | null;
  focusedCell: CellPosition | null;
  rangeSelection: RangeSelection | null;
  setEditingCell: (cell: CellPosition | null) => void;
  setFocusedCell: (cell: CellPosition | null) => void;
  setRangeSelection: (selection: RangeSelection | null) => void;
  clearSelection: () => void;
  clearEditing: () => void;
}

const GridContext = createContext<GridContextValue | null>(null);

export function useGridContext<TData = any>(): GridContextValue<TData> {
  const context = useContext(GridContext);
  if (!context) throw new Error('useGridContext must be used within GridProvider');
  return context as GridContextValue<TData>;
}

interface GridProviderProps<TData = any> {
  children: React.ReactNode;
  config: GridConfig<TData>;
  theme?: GridTheme | string;
  /** Injected by commercial package; when not provided, default (missing) state is used. */
  licenseVerifyResult?: MinimalLicenseState;
}

export function GridProvider<TData = any>({
  children,
  config,
  theme: providedTheme,
  licenseVerifyResult = INITIAL_LICENSE_STATE,
}: GridProviderProps<TData>) {
  const [editingCell, setEditingCell] = useState<CellPosition | null>(null);
  const [focusedCell, setFocusedCell] = useState<CellPosition | null>(null);
  const [rangeSelection, setRangeSelection] = useState<RangeSelection | null>(null);
  const [featureViolation, setFeatureViolation] = useState<string | null>(null);

  const rawTheme = providedTheme ?? config.theme;
  const theme: GridTheme =
    typeof rawTheme === 'string'
      ? resolveBuiltInTheme(rawTheme)
      : rawTheme ?? basicTheme;

  // Density resolution: `config.density` overrides; otherwise the theme's `defaultDensity`.
  const density: DensityLevel = config.density ?? theme.defaultDensity;

  // There is no mount-seed `useEffect` re-applying an `initialFeatureViolation`. The
  // canonical `useLicenseViolations` hook in `@gridforge/react` owns all violation
  // emit/clear logic via the epoch-reset pattern, which also prevents a post-mount
  // theme switch from persisting a stale violation.

  useEffect(() => {
    applyThemeVariables(theme, density);
  }, [theme, density]);

  const clearSelection = useCallback(() => setRangeSelection(null), []);
  const clearEditing = useCallback(() => setEditingCell(null), []);

  const value: GridContextValue<TData> = {
    config,
    theme,
    density,
    licenseVerifyResult,
    featureViolation,
    setFeatureViolation,
    editingCell,
    focusedCell,
    rangeSelection,
    setEditingCell,
    setFocusedCell,
    setRangeSelection,
    clearSelection,
    clearEditing,
  };

  return <GridContext.Provider value={value}>{children}</GridContext.Provider>;
}
