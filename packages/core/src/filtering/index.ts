/**
 * Public filtering surface for `@gridforge/core`.
 *
 * `operatorRegistry` is a public surface in `@gridforge/core`.
 */
export type {
  FilterExpression,
  FilterGroup,
  FilterLeaf,
  FilterOperator,
  FilterLeafValue,
  ColumnFilterConfig,
  HeaderFilterConfig,
  OperatorDefinition,
  OperatorTypeAxis,
  ValueInputKind,
} from './types';
export {
  defineOperator,
  getOperatorDefinition,
  listOperators,
  operatorRegistry,
} from './operatorRegistry';
export {
  evaluateFilterExpression,
  isFilterActive,
  isFilterExpressionEqual,
} from './evaluator';
export type {
  ColumnFilterContext,
  EvaluateFilterExpressionOptions,
} from './evaluator';

// Complete-typed-date resolver consumed by the React header-filter date picker
// Internal package export — not part of the consumer-facing API
// beyond what `@gridforge/react` imports.
export { typedDisplayStringToLocalDate } from './typedDateParser';

// Side-effect import so the built-in operator registrations run at module
// load. This must remain a value import (not a type-only re-export) for the
// side effect to fire.
import './builtins';
