import type { SelectionConfig } from '../types';

export type NormalizedSelection = {
  cell: 'none' | 'single' | 'multi';
  row: 'none' | 'single' | 'multi';
};

/**
 * Normalizes selection config into a fully-defined, branch-free shape.
 * Defaults:
 * - cell: 'single'
 * - row: 'none'
 */
export function normalizeSelectionConfig(config?: SelectionConfig): NormalizedSelection {
  return {
    cell: config?.cell ?? 'single',
    row: config?.row ?? 'none',
  };
}

