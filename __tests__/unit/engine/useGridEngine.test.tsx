/**
 * Engine facade: useGridEngine composes behavior and exposes state/commands/view.
 */
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render, act } from '@testing-library/react';
import { GridProvider, useGridEngine } from '@gridforge/react-core';
import type { GridColumn } from '@gridforge/react-core';

const columns: GridColumn<any>[] = [
  { id: 'a', accessorKey: 'a', header: 'A', size: 100 },
  { id: 'b', accessorKey: 'b', header: 'B', size: 100 },
];
const getCellValue = (rowIndex: number, columnId: string) => `${rowIndex}-${columnId}`;

function Consumer() {
  const engine = useGridEngine({
    columns,
    rowCount: 5,
    config: { editing: { enabled: true }, selection: { cell: 'single', row: 'none' } },
    getCellValue,
    onCellChange: () => {},
  });
  return (
    <span
      data-testid="engine"
      data-has-state={!!engine.state}
      data-has-commands={!!engine.commands}
      data-has-view={!!engine.view}
      data-editing-cell={engine.state.editingCell ? 'set' : 'null'}
      data-fixed-columns={engine.view.pinnedColumns.hasPinnedColumns ? 'yes' : 'no'}
      data-virt-enabled={engine.view.virtualizationConfig.enabled ? 'yes' : 'no'}
    />
  );
}

describe('useGridEngine', () => {
  it('returns state, commands, and view when used inside GridProvider', () => {
    const { getByTestId } = render(
      <GridProvider config={{}}>
        <Consumer />
      </GridProvider>
    );
    const el = getByTestId('engine');
    expect(el.getAttribute('data-has-state')).toBe('true');
    expect(el.getAttribute('data-has-commands')).toBe('true');
    expect(el.getAttribute('data-has-view')).toBe('true');
    expect(el.getAttribute('data-editing-cell')).toBe('null');
    expect(el.getAttribute('data-fixed-columns')).toBe('no');
    expect(el.getAttribute('data-virt-enabled')).toBeDefined();
  });

  it('state exposes editing, selection, focus, and changed-cell APIs', () => {
    let engine: ReturnType<typeof useGridEngine> | null = null;
    function Capture() {
      engine = useGridEngine({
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
    expect(engine).not.toBeNull();
    expect(engine!.state.editingCell).toBeNull();
    expect(engine!.state.isEditing).toBe(false);
    expect(engine!.state.rangeSelection).toBeNull();
    expect(engine!.state.getFocusedCell()).toBeNull();
    expect(engine!.state.getSelectedCells()).toEqual([]);
    expect(engine!.state.isCellChanged(0, 'a')).toBe(false);
  });

  it('commands expose startEdit, focusCell, clearSelection, navigate, etc.', () => {
    let engine: ReturnType<typeof useGridEngine> | null = null;
    function Capture() {
      engine = useGridEngine({
        columns,
        rowCount: 3,
        config: { editing: { enabled: true }, selection: { cell: 'single', row: 'none' } },
        getCellValue,
      });
      return null;
    }
    render(
      <GridProvider config={{}}>
        <Capture />
      </GridProvider>
    );
    expect(engine).not.toBeNull();
    expect(typeof engine!.commands.startEdit).toBe('function');
    expect(typeof engine!.commands.focusCell).toBe('function');
    expect(typeof engine!.commands.clearSelection).toBe('function');
    expect(typeof engine!.commands.navigate).toBe('function');
    expect(typeof engine!.commands.navigateByEnter).toBe('function');
    expect(typeof engine!.commands.navigateByTab).toBe('function');
    expect(typeof engine!.commands.isCellInRange).toBe('function');
  });

  it('changed-cells feature contributes isCellChanged and add/clear/remove via composition', async () => {
    let engine: ReturnType<typeof useGridEngine> | null = null;
    function Capture() {
      engine = useGridEngine({
        columns,
        rowCount: 3,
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
    expect(engine).not.toBeNull();
    expect(engine!.state.isCellChanged(0, 'a')).toBe(false);
    await act(() => {
      engine!.commands.addChangedCell(0, 'a');
    });
    expect(engine!.state.isCellChanged(0, 'a')).toBe(true);
    await act(() => {
      engine!.commands.addChangedCell(1, 'b');
    });
    expect(engine!.state.isCellChanged(1, 'b')).toBe(true);
    await act(() => {
      engine!.commands.removeChangedCell(0, 'a');
    });
    expect(engine!.state.isCellChanged(0, 'a')).toBe(false);
    expect(engine!.state.isCellChanged(1, 'b')).toBe(true);
    await act(() => {
      engine!.commands.clearChangedCells();
    });
    expect(engine!.state.isCellChanged(1, 'b')).toBe(false);
  });

  it('view exposes pinnedColumns and virtualizationConfig', () => {
    let engine: ReturnType<typeof useGridEngine> | null = null;
    function Capture() {
      engine = useGridEngine({
        columns,
        rowCount: 10,
        config: { virtualization: { rowVirtualizationThreshold: 5 } },
        getCellValue,
      });
      return null;
    }
    render(
      <GridProvider config={{}}>
        <Capture />
      </GridProvider>
    );
    expect(engine).not.toBeNull();
    expect(engine!.view.pinnedColumns).toBeDefined();
    expect(engine!.view.pinnedColumns.scrollable.columns).toHaveLength(2);
    expect(engine!.view.virtualizationConfig).toBeDefined();
    expect(engine!.view.virtualizationConfig.rowCount).toBe(10);
    expect(engine!.view.sectionColumnIds).toBeDefined();
    expect(engine!.view.sectionColumnIds.center).toEqual(['a', 'b']);
    expect(engine!.view.sectionColumnIds.left).toEqual([]);
    expect(engine!.view.sectionColumnIds.right).toEqual([]);
  });

  it('virtualizationConfig.rowHeight uses theme spacing when layout.rowHeight omitted', () => {
    let engine: ReturnType<typeof useGridEngine> | null = null;
    function Capture() {
      engine = useGridEngine({
        columns,
        rowCount: 5,
        config: {},
        getCellValue,
      });
      return null;
    }
    render(
      <GridProvider config={{ theme: 'compact' }}>
        <Capture />
      </GridProvider>
    );
    expect(engine!.view.virtualizationConfig.rowHeight).toBe(32);
    expect(engine!.view.virtualizationConfig.headerHeight).toBe(32);
  });

  it('virtualizationConfig.rowHeight prefers explicit layout.rowHeight over theme', () => {
    let engine: ReturnType<typeof useGridEngine> | null = null;
    function Capture() {
      engine = useGridEngine({
        columns,
        rowCount: 5,
        config: { virtualization: {}, layout: { rowHeight: 50, headerHeight: 48 } },
        getCellValue,
      });
      return null;
    }
    render(
      <GridProvider config={{ theme: 'compact' }}>
        <Capture />
      </GridProvider>
    );
    expect(engine!.view.virtualizationConfig.rowHeight).toBe(50);
    expect(engine!.view.virtualizationConfig.headerHeight).toBe(48);
  });

  it('ignores the old virtualization.rowHeight / headerHeight keys (moved to layout, no alias)', () => {
    let engine: ReturnType<typeof useGridEngine> | null = null;
    function Capture() {
      engine = useGridEngine({
        columns,
        rowCount: 5,
        // The old place, as untyped consumer code could still pass it.
        config: { virtualization: { rowHeight: 50, headerHeight: 48 } as Record<string, unknown> },
        getCellValue,
      });
      return null;
    }
    render(
      <GridProvider config={{ theme: 'compact' }}>
        <Capture />
      </GridProvider>
    );
    expect(engine!.view.virtualizationConfig.rowHeight).toBe(32);
    expect(engine!.view.virtualizationConfig.headerHeight).toBe(32);
  });
});

// `commitEdit` / `validateLiveEdit` follow the module's row step
// (`validateRow`) only: not `config` or `config.validation` (R2, V-C10), and the engine passes
// `validateRow` to `useGridEditing` whatever `config.validation` holds (M83, M84).
describe('T80 engine identities follow the row step only', () => {
  type Engine = ReturnType<typeof useGridEngine>;
  const onCellChange = () => {};
  function Probe({
    validateRow,
    config,
    out,
  }: {
    validateRow?: (row: any, ctx: any) => string | null;
    config: Record<string, unknown>;
    out: Engine[];
  }) {
    out.push(
      useGridEngine({
        columns, // one array across every rerender (`getColumn` is keyed on it)
        rowCount: 3,
        config: config as any,
        getCellValue,
        onCellChange,
        ...(validateRow ? { validateRow } : {}),
      })
    );
    return null;
  }
  const last = (out: Engine[]) => out[out.length - 1];
  const el = (
    out: Engine[],
    validateRow: ((r: any, c: any) => string | null) | undefined,
    config: Record<string, unknown>
  ) => (
    <GridProvider config={{}}>
      <Probe out={out} validateRow={validateRow} config={config} />
    </GridProvider>
  );

  it('a new config and validation object with the same validateRow keeps both commands; a new validateRow changes both', () => {
    const out: Engine[] = [];
    const f1 = vi.fn(() => null);
    const f2 = vi.fn(() => null);
    const { rerender } = render(el(out, f1, { editing: { enabled: true } }));
    const a = last(out).commands;
    rerender(el(out, f1, { editing: { enabled: true }, validation: { showTooltips: true } }));
    const b = last(out).commands;
    expect(b.commitEdit).toBe(a.commitEdit);
    expect(b.validateLiveEdit).toBe(a.validateLiveEdit);
    rerender(el(out, f2, { editing: { enabled: true }, validation: { showTooltips: true } }));
    const c = last(out).commands;
    expect(c.commitEdit).not.toBe(b.commitEdit);
    expect(c.validateLiveEdit).not.toBe(b.validateLiveEdit);
    rerender(el(out, undefined, { editing: { enabled: true } }));
    const d = last(out).commands;
    rerender(el(out, undefined, { editing: { enabled: true } }));
    const e = last(out).commands;
    expect(e.commitEdit).toBe(d.commitEdit);
    expect(e.validateLiveEdit).toBe(d.validateLiveEdit);
  });

  it('with no validation key in config, the engine still runs validateRow on commit', () => {
    const out: Engine[] = [];
    const f1 = vi.fn(() => 'x');
    render(el(out, f1, { editing: { enabled: true } }));
    act(() => {
      last(out).commands.startEdit(0, 'a', '0-a');
    });
    act(() => {
      last(out).commands.updateEditValue('new');
    });
    let committed: boolean | undefined;
    act(() => {
      committed = last(out).commands.commitEdit(0, 'a', { a: '0-a' });
    });
    expect(committed).toBe(false);
    expect(f1).toHaveBeenCalled();
    expect(last(out).state.validationError).toBe('x');
  });
});
