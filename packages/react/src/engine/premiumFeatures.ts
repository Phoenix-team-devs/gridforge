/**
 * Premium-side feature modules. These run in react and contribute state/commands/view
 * on top of the react-core base engine. This module is the canonical place to add
 * future Pro/commercial engine extensions.
 */
// Internal cross-package type — deep-imported.
import type { FeatureContribution } from '@gridforge/react-core/engine/features/types';
import type { PremiumEngineContext } from './premiumTypes';

const EMPTY_CONTRIBUTION: FeatureContribution<any> = {};

/**
 * Placeholder premium feature: returns an empty contribution.
 * Proves the premium composition path without changing behavior.
 * Future premium features (e.g. export capability flags, private view enrichment)
 * can be added as additional hooks and composed in useGridPremiumEngine.
 */
export function usePremiumPlaceholderFeature<TData = any>(
  _context: PremiumEngineContext<TData>
): FeatureContribution<TData> {
  return EMPTY_CONTRIBUTION;
}
