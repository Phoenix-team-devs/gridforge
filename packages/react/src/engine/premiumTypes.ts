/**
 * Typed premium composition context and hook contract.
 * Premium/private features in react extend the react-core engine by returning
 * FeatureContribution; this context provides the base engine and options.
 */
import type { GridEngine, UseGridEngineOptions } from '@gridforge/react-core';
// Internal cross-package type — deep-imported.
import type { FeatureContribution } from '@gridforge/react-core/engine/features/types';

/** Context passed to premium feature hooks. Base engine comes from react-core; options are the same as useGridEngine. */
export interface PremiumEngineContext<TData = any> {
  baseEngine: GridEngine<TData>;
  options: UseGridEngineOptions<TData>;
}

/** A premium feature hook returns a typed contribution merged on top of the base engine. */
export type PremiumFeatureHook<TData = any> = (
  context: PremiumEngineContext<TData>
) => FeatureContribution<TData>;
