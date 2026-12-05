/**
 * Public operator registry. Allows consumers to register custom operators
 * that integrate with the type-aware popover / inline UI.
 *
 * The registry is a v1 public-API surface in `@gridforge/core`.
 */
import type { OperatorDefinition } from './types';

// Module-level mutable registry. Built-ins register at module load via
// `./builtins.ts`. Consumers extend via `defineOperator(...)`.
const REGISTRY: Map<string, OperatorDefinition> = new Map();

/** Register an operator. Throws if the `key` is already registered. */
export function defineOperator(definition: OperatorDefinition): void {
  if (!definition || typeof definition.key !== 'string' || definition.key.length === 0) {
    throw new Error(
      '[GridForge] defineOperator: definition.key must be a non-empty string'
    );
  }
  if (REGISTRY.has(definition.key)) {
    throw new Error(
      `[GridForge] defineOperator: operator key "${definition.key}" is already registered`
    );
  }
  REGISTRY.set(definition.key, definition);
}

/** Read an operator definition by key. Returns `undefined` for unknown keys. */
export function getOperatorDefinition(
  key: string
): OperatorDefinition | undefined {
  return REGISTRY.get(key);
}

/**
 * Read all registered operators (built-in + custom). Order is registration
 * order.
 */
export function listOperators(): readonly OperatorDefinition[] {
  return Array.from(REGISTRY.values());
}

/**
 * The mutable registry instance. Exposed for advanced consumers; most
 * consumers should use `defineOperator(...)`. `defineOperator` is the safe
 * registration path (collision check + immutability of built-in keys).
 */
export const operatorRegistry: {
  define: typeof defineOperator;
  get: typeof getOperatorDefinition;
  list: typeof listOperators;
} = {
  define: defineOperator,
  get: getOperatorDefinition,
  list: listOperators,
};

/**
 * Internal test helper — clears all registered operators. NOT exported from
 * the public barrel. Reserved for unit tests that need a clean slate
 * between cases. After clearing, the built-ins must be re-registered (the
 * `./builtins.ts` import side-effect performed this initially).
 */
export function __clearOperatorRegistryForTests(): void {
  REGISTRY.clear();
}
