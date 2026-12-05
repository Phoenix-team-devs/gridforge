/**
 * Internal feature-module extension contract. Features contribute slices of
 * engine state, commands, or view; the engine composes them with the base.
 * Basic features live in react-core; premium/private features can be composed
 * from react by wrapping useGridEngine and merging additional contributions.
 */
import type {
  GridEngineState,
  GridEngineCommands,
  GridEngineView,
  UseGridEngineOptions,
} from '../types';

/** Partial state a feature can contribute. Only provided keys are merged. */
export type FeatureStateSlice<TData = any> = Partial<GridEngineState<TData>>;

/** Partial commands a feature can contribute. Only provided keys are merged. */
export type FeatureCommandsSlice<TData = any> = Partial<GridEngineCommands<TData>>;

/** Partial view a feature can contribute. Only provided keys are merged. */
export type FeatureViewSlice<TData = any> = Partial<GridEngineView<TData>>;

/** A single feature contribution: optional state, commands, and view slices. */
export interface FeatureContribution<TData = any> {
  state?: FeatureStateSlice<TData>;
  commands?: FeatureCommandsSlice<TData>;
  view?: FeatureViewSlice<TData>;
}

/**
 * Context passed to feature hooks. Base engine is built from core hooks first;
 * features can depend on it for their contribution.
 */
export interface EngineFeatureContext<TData = any> {
  /** Options passed to useGridEngine (columns, rowCount, config, etc.). */
  options: UseGridEngineOptions<TData>;
}

/**
 * A feature module is a hook that receives context and returns a contribution.
 * Used internally by useGridEngine; same pattern allows react to wrap the
 * engine and merge premium contributions.
 */
export type GridEngineFeatureHook<TData = any> = (
  context: EngineFeatureContext<TData>
) => FeatureContribution<TData>;

/** Identifies a feature for ordering and enablement. */
export type GridEngineFeatureId = string;
