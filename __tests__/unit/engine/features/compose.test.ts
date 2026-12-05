/**
 * Feature composition: composeState, composeCommands, composeView merge contributions.
 */
import { describe, it, expect } from 'vitest';
// Internal helpers — deep-imported for tests.
import { composeState, composeCommands, composeView } from '@gridforge/react-core/engine/features/compose';

const baseState = {
  editingCell: null as any,
  isEditing: false,
  validationError: null as string | null,
  rangeSelection: null,
  isSelecting: false,
  getFocusedCell: () => null as any,
  getEditValue: () => '',
  getEditInitialBuffer: () => '',
  isCellChanged: () => false,
  getSelectedCells: () => [] as any[],
};

const baseCommands = {
  focusCell: () => {},
  clearSelection: () => {},
  startEdit: () => {},
  cancelEdit: () => {},
} as any;

const baseView = {
  pinnedColumns: { hasPinnedColumns: false },
  virtualizationConfig: { enabled: false },
  sectionColumnIds: { left: [], center: [], right: [] },
} as any;

describe('composeState', () => {
  it('returns base when no contributions', () => {
    const result = composeState(baseState);
    expect(result).toBe(baseState);
  });

  it('merges contribution state over base', () => {
    const isCellChanged = () => true;
    const result = composeState(baseState, { state: { isCellChanged } });
    expect(result.isCellChanged).toBe(isCellChanged);
    expect(result.getFocusedCell).toBe(baseState.getFocusedCell);
  });

  it('ignores null/undefined contributions', () => {
    const result = composeState(baseState, null, undefined, { state: {} });
    expect(result).toEqual(baseState);
  });
});

describe('composeCommands', () => {
  it('merges contribution commands over base', () => {
    const addChangedCell = () => {};
    const result = composeCommands(baseCommands, {
      commands: { addChangedCell },
    });
    expect(result.addChangedCell).toBe(addChangedCell);
    expect(result.focusCell).toBe(baseCommands.focusCell);
  });
});

describe('composeView', () => {
  it('merges contribution view over base', () => {
    const result = composeView(baseView, {
      view: { virtualizationConfig: { enabled: true } as any },
    });
    expect(result.virtualizationConfig.enabled).toBe(true);
    expect(result.pinnedColumns).toBe(baseView.pinnedColumns);
  });
});
