/**
 * Changed-cells feature module: useChangedCellsFeature contributes state and commands.
 */
import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import React from 'react';
// Internal helper — deep-imported for tests.
import { useChangedCellsFeature } from '@gridforge/react-core/engine/features/changedCells';

const mockContext = {
  options: {
    columns: [],
    rowCount: 10,
    getCellValue: () => '',
  },
};

describe('useChangedCellsFeature', () => {
  it('returns state with isCellChanged and commands with add/clear/remove', () => {
    const { result } = renderHook(() => useChangedCellsFeature(mockContext));
    expect(result.current.state).toBeDefined();
    expect(result.current.commands).toBeDefined();
    expect(typeof result.current.state!.isCellChanged).toBe('function');
    expect(typeof result.current.commands!.addChangedCell).toBe('function');
    expect(typeof result.current.commands!.clearChangedCells).toBe('function');
    expect(typeof result.current.commands!.removeChangedCell).toBe('function');
  });

  it('isCellChanged is false until addChangedCell is called', () => {
    const { result } = renderHook(() => useChangedCellsFeature(mockContext));
    expect(result.current.state!.isCellChanged(0, 'col')).toBe(false);
    act(() => {
      result.current.commands!.addChangedCell!(0, 'col');
    });
    expect(result.current.state!.isCellChanged(0, 'col')).toBe(true);
    expect(result.current.state!.isCellChanged(1, 'col')).toBe(false);
  });

  it('clearChangedCells clears all', () => {
    const { result } = renderHook(() => useChangedCellsFeature(mockContext));
    act(() => {
      result.current.commands!.addChangedCell!(0, 'a');
      result.current.commands!.addChangedCell!(1, 'b');
    });
    expect(result.current.state!.isCellChanged(0, 'a')).toBe(true);
    expect(result.current.state!.isCellChanged(1, 'b')).toBe(true);
    act(() => {
      result.current.commands!.clearChangedCells!();
    });
    expect(result.current.state!.isCellChanged(0, 'a')).toBe(false);
    expect(result.current.state!.isCellChanged(1, 'b')).toBe(false);
  });

  it('removeChangedCell removes single cell', () => {
    const { result } = renderHook(() => useChangedCellsFeature(mockContext));
    act(() => {
      result.current.commands!.addChangedCell!(0, 'a');
      result.current.commands!.addChangedCell!(1, 'b');
    });
    act(() => {
      result.current.commands!.removeChangedCell!(0, 'a');
    });
    expect(result.current.state!.isCellChanged(0, 'a')).toBe(false);
    expect(result.current.state!.isCellChanged(1, 'b')).toBe(true);
  });
});
