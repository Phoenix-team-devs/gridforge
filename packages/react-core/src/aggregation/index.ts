/**
 * Aggregation engine barrel. Public surface:
 *
 *   Public: `Aggregator` (type), `AggregatorBuiltinKey` (type).
 *           `builtinAggregators`, `runAggregation` and
 *           `builtinAggregatorDisplayNames` are exported by `@gridforge/pro`.
 *           (Not exported from this barrel.)
 *
 *   Internal: per-built-in function values (`sum`, `avg`, `count`, etc.) are
 *             NOT exported individually — registry-only.
 */

export type { Aggregator, AggregatorBuiltinKey } from './types';
