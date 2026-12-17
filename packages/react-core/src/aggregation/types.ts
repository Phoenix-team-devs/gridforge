/**
 * Aggregation engine types (streaming aggregator contract; built-in aggregator keys).
 *
 * The contract is intentionally O(N) and allocation-free for built-in
 * primitives — accumulators for the five built-ins are either a `number` or
 * a single 2-field struct (see `avg`), allocated once per pass.
 */

/**
 * GridForge aggregator contract. A streaming reducer over a row sequence.
 *
 * - `init` is the starting accumulator (read once per aggregation pass).
 * - `reduce(prev, value, rowIndex, row)` is invoked per row in iteration order.
 * - `finalize(acc)` is an optional post-processing step for aggregators whose
 *   accumulator shape differs from their result shape (e.g., `avg` accumulates
 *   `{sum, count}` and finalizes to `sum / count`).
 *
 * The `row: unknown` parameter is the table model's `Row<TData>['original']` reference
 * (the raw row data); it is exposed to the reducer so future aggregators that
 * need sibling-column access (e.g., a weighted-average aggregator that reads
 * `row.weight`) can do so without rewiring the contract. The built-in five do
 * not consume `row` — but exposing it from v1 is the forward-compatible
 * commitment. Type `unknown` (not `TData`) keeps the `Aggregator` interface
 * from leaking the table model's `Row<TData>` shape into the public type signature
 * (engineer-locked OQ4).
 */
export interface Aggregator<T = unknown, Acc = unknown, Result = unknown> {
  readonly init: Acc;
  reduce(prev: Acc, value: T, rowIndex: number, row: unknown): Acc;
  finalize?(acc: Acc): Result;
}

/**
 * Built-in aggregator keys. Each key maps to one of the
 * five GridForge-authored built-in aggregators in `builtinAggregators`.
 */
export type AggregatorBuiltinKey = 'sum' | 'avg' | 'count' | 'min' | 'max';
