/**
 * Status / aggregation bar feature internal barrel — consumed only by Grid.tsx.
 *
 * NOT re-exported from `@gridforge/react`'s top-level barrel:
 * `StatusBar` and its indicators are internal; the aggregation panels come from the grid module
 * (`GridModule.AggregationPanels`).
 * Only `StatusBarConfig` (the consumer-facing config type) is public, exported
 * via `@gridforge/react-core`'s top-level barrel as part of the type surface.
 */
export { StatusBar } from './StatusBar';
export type { StatusBarProps } from './StatusBar';
