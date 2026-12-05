/**
 * Public conditional-formatting surface for `@gridforge/core`. Pure rule
 * evaluator + types live here; the React-side license gate + DOM rendering
 * live in `@gridforge/react`.
 *
 * Phase B exports (this commit):
 *   - Types: `ConditionalFormattingRule`, `ConditionalFormattingStyle`,
 *     `ConditionalFormattingToken`
 *   - Function: `runRules`
 *
 * Phase C extends this barrel with `ColorScaleSpec`, `ColorScaleStop`,
 * `DataBarSpec`, `IconSetSpec`, `IconStep`, `BuiltinIconName` and the
 * `interpolateColorScale`, `computeDataBarWidth`, `pickIconStep`,
 * `scanColumnDomain` helpers.
 */
export type {
  ConditionalFormattingRule,
  ConditionalFormattingStyle,
  ConditionalFormattingToken,
  ColorScaleSpec,
  ColorScaleStop,
  DataBarSpec,
  IconSetSpec,
  IconStep,
  BuiltinIconName,
} from './types';
// The evaluators (`runRules`, `interpolateColorScale`, `computeDataBarWidth`,
// `pickIconStep`, `scanColumnDomain`) moved to the Pro package; only the types stay here.
