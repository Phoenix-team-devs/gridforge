/**
 * Composes base engine with feature contributions. Order: base first, then
 * each contribution merged in sequence so later features override earlier ones
 * when keys overlap.
 */
import type { GridEngineState, GridEngineCommands, GridEngineView } from '../types';
import type { FeatureContribution } from './types';

export function composeState<TData = any>(
  base: GridEngineState<TData>,
  ...contributions: (FeatureContribution<TData> | null | undefined)[]
): GridEngineState<TData> {
  let result = base;
  for (const c of contributions) {
    if (c?.state && typeof c.state === 'object') {
      result = { ...result, ...c.state } as GridEngineState<TData>;
    }
  }
  return result;
}

export function composeCommands<TData = any>(
  base: GridEngineCommands<TData>,
  ...contributions: (FeatureContribution<TData> | null | undefined)[]
): GridEngineCommands<TData> {
  let result = base;
  for (const c of contributions) {
    if (c?.commands && typeof c.commands === 'object') {
      result = { ...result, ...c.commands } as GridEngineCommands<TData>;
    }
  }
  return result;
}

export function composeView<TData = any>(
  base: GridEngineView<TData>,
  ...contributions: (FeatureContribution<TData> | null | undefined)[]
): GridEngineView<TData> {
  let result = base;
  for (const c of contributions) {
    if (c?.view && typeof c.view === 'object') {
      result = { ...result, ...c.view } as GridEngineView<TData>;
    }
  }
  return result;
}
