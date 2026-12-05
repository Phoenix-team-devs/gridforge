/**
 * Premium engine composition: useGridPremiumEngine composes base engine + premium
 * contributions; with empty placeholder contribution behavior equals base engine.
 */
import { describe, it, expect } from 'vitest';
import React from 'react';
import { render } from '@testing-library/react';
import { useGridPremiumEngine } from '@gridforge/react';
import { GridProvider, useGridEngine } from '@gridforge/react-core';
import type { GridColumn } from '@gridforge/react-core';

const columns: GridColumn<any>[] = [
  { id: 'a', accessorKey: 'a', header: 'A', size: 100 },
  { id: 'b', accessorKey: 'b', header: 'B', size: 100 },
];
const getCellValue = (rowIndex: number, columnId: string) => `${rowIndex}-${columnId}`;

describe('useGridPremiumEngine', () => {
  it('returns state, commands, and view with same shape as base engine', () => {
    let premiumEngine: ReturnType<typeof useGridPremiumEngine> | null = null;
    function Capture() {
      premiumEngine = useGridPremiumEngine({
        columns,
        rowCount: 5,
        config: {},
        getCellValue,
      });
      return null;
    }
    render(
      <GridProvider config={{}}>
        <Capture />
      </GridProvider>
    );
    expect(premiumEngine).not.toBeNull();
    expect(premiumEngine!.state).toBeDefined();
    expect(premiumEngine!.commands).toBeDefined();
    expect(premiumEngine!.view).toBeDefined();
    expect(premiumEngine!.state.editingCell).toBeNull();
    expect(typeof premiumEngine!.state.getFocusedCell).toBe('function');
    expect(typeof premiumEngine!.commands.focusCell).toBe('function');
    expect(premiumEngine!.view.pinnedColumns).toBeDefined();
    expect(premiumEngine!.view.virtualizationConfig).toBeDefined();
  });

  it('with placeholder premium feature behaves like base engine (no extra state/commands)', () => {
    let baseEngine: ReturnType<typeof useGridEngine> | null = null;
    let premiumEngine: ReturnType<typeof useGridPremiumEngine> | null = null;
    function Capture() {
      baseEngine = useGridEngine({
        columns,
        rowCount: 3,
        config: {},
        getCellValue,
      });
      premiumEngine = useGridPremiumEngine({
        columns,
        rowCount: 3,
        config: {},
        getCellValue,
      });
      return null;
    }
    render(
      <GridProvider config={{}}>
        <Capture />
      </GridProvider>
    );
    expect(baseEngine).not.toBeNull();
    expect(premiumEngine).not.toBeNull();
    expect(Object.keys(premiumEngine!.state).sort()).toEqual(Object.keys(baseEngine!.state).sort());
    expect(Object.keys(premiumEngine!.commands).sort()).toEqual(
      Object.keys(baseEngine!.commands).sort()
    );
    expect(premiumEngine!.state.editingCell).toEqual(baseEngine!.state.editingCell);
    expect(premiumEngine!.state.rangeSelection).toEqual(baseEngine!.state.rangeSelection);
  });

  it('premium engine supports same operations as base (focus, getSelectedCells, isCellChanged)', () => {
    let engine: ReturnType<typeof useGridPremiumEngine> | null = null;
    function Capture() {
      engine = useGridPremiumEngine({
        columns,
        rowCount: 2,
        config: { selection: { cell: 'single', row: 'none' } },
        getCellValue,
      });
      return null;
    }
    render(
      <GridProvider config={{}}>
        <Capture />
      </GridProvider>
    );
    expect(engine!.state.getFocusedCell()).toBeNull();
    expect(engine!.state.getSelectedCells()).toEqual([]);
    expect(engine!.state.isCellChanged(0, 'a')).toBe(false);
    engine!.commands.focusCell(1, 'b', 1);
    expect(engine!.state.getFocusedCell()).toEqual(
      expect.objectContaining({ rowIndex: 1, columnId: 'b' })
    );
  });
});
