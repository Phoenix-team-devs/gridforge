import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import {
  clampWidth,
  getEffectiveMinMax,
  getBaseColumnWidth,
  getEffectiveWidth,
  applyColumnWidthOverrides,
  useColumnResize,
} from '@gridforge/react/features/columnResize';
import { useColumnPipeline } from '@gridforge/react/hooks/useColumnPipeline';
import * as columnResizeModule from '@gridforge/react/features/columnResize';
import type { GridColumn } from '@gridforge/react-core';

describe('columnResize utils', () => {
  describe('clampWidth', () => {
    it('clamps to min', () => {
      expect(clampWidth(20, 40, undefined)).toBe(40);
      expect(clampWidth(30, 40, 100)).toBe(40);
    });
    it('clamps to max when provided', () => {
      expect(clampWidth(150, 40, 100)).toBe(100);
    });
    it('returns value within range', () => {
      expect(clampWidth(80, 40, 100)).toBe(80);
    });
    it('rounds to integer', () => {
      expect(clampWidth(50.7, 0, 200)).toBe(51);
    });
  });

  describe('getEffectiveMinMax', () => {
    it('uses config minWidth when column has no minSize', () => {
      const col = { accessorKey: 'a', header: 'A', size: 100 };
      expect(getEffectiveMinMax(col as any, 0, { minWidth: 50 })).toEqual({
        min: 50,
        max: undefined,
      });
    });
    it('uses column minSize when greater than config', () => {
      const col = { accessorKey: 'a', header: 'A', size: 100, minSize: 80 };
      expect(getEffectiveMinMax(col as any, 0, { minWidth: 40 })).toEqual({
        min: 80,
        max: undefined,
      });
    });
    it('returns column maxSize when set', () => {
      const col = { accessorKey: 'a', header: 'A', size: 100, maxSize: 300 };
      expect(getEffectiveMinMax(col as any, 0, null)).toEqual({
        min: 40,
        max: 300,
      });
    });
  });

  describe('getBaseColumnWidth', () => {
    it('returns column size when number', () => {
      const col = { accessorKey: 'a', header: 'A', size: 120 };
      expect(getBaseColumnWidth(col as any, 0)).toBe(120);
    });
    it('returns 150 when size missing', () => {
      const col = { accessorKey: 'a', header: 'A' };
      expect(getBaseColumnWidth(col as any, 0)).toBe(150);
    });
  });

  describe('getEffectiveWidth', () => {
    it('uses override when present and clamps to min/max', () => {
      const col = { accessorKey: 'a', header: 'A', size: 100, minSize: 40, maxSize: 200 };
      expect(getEffectiveWidth(col as any, 0, 250, { minWidth: 40 })).toBe(200);
      expect(getEffectiveWidth(col as any, 0, 20, { minWidth: 40 })).toBe(40);
    });
    it('uses base column size when no override', () => {
      const col = { accessorKey: 'a', header: 'A', size: 100 };
      expect(getEffectiveWidth(col as any, 0, undefined, null)).toBe(100);
    });
  });

  // -----------------------------------------------------------------------
  // useColumnResize — autosize (`onAutoFitRequest`) wiring
  // -----------------------------------------------------------------------

  describe('useColumnResize — onAutoFitRequest wiring', () => {
    const cols: GridColumn<any>[] = [
      { accessorKey: 'name', header: 'Name', size: 100, minSize: 50, maxSize: 200 } as GridColumn<any>,
    ];

    it('wires onDoubleClick on the resize handle when onAutoFitRequest is supplied AND config.enabled !== false', () => {
      const { result } = renderHook(() =>
        useColumnResize({
          columns: cols,
          config: { enabled: true },
          onAutoFitRequest: () => 120,
        })
      );
      const handleProps = result.current.getResizeHandleProps('name', cols[0], 0);
      expect(typeof handleProps.onDoubleClick).toBe('function');
    });

    it('does NOT wire onDoubleClick when onAutoFitRequest is omitted', () => {
      const { result } = renderHook(() =>
        useColumnResize({ columns: cols, config: { enabled: true } })
      );
      const handleProps = result.current.getResizeHandleProps('name', cols[0], 0);
      expect(handleProps.onDoubleClick).toBeUndefined();
    });

    it('Position 2: WIRES onDoubleClick when config.enabled === false but onAutoFitRequest is supplied', () => {
      // Position 2: `enabled` gates pointerdown (drag); `onAutoFitRequest` presence
      // gates dblclick (autosize). Independent gates allow autosize-without-drag.
      const { result } = renderHook(() =>
        useColumnResize({
          columns: cols,
          config: { enabled: false },
          onAutoFitRequest: () => 120,
        })
      );
      const handleProps = result.current.getResizeHandleProps('name', cols[0], 0);
      expect(handleProps.onDoubleClick).toBeDefined();
    });

    it('handleAutoFit clamps the measured width via clampWidth (above maxSize)', () => {
      // onAutoFitRequest returns 999 — well above the column's maxSize of 200.
      const { result } = renderHook(() =>
        useColumnResize({
          columns: cols,
          config: { enabled: true, minWidth: 40 },
          onAutoFitRequest: () => 999,
        })
      );
      const handleProps = result.current.getResizeHandleProps('name', cols[0], 0);
      const dblClick = handleProps.onDoubleClick;
      expect(dblClick).toBeDefined();

      act(() => {
        dblClick!({
          preventDefault: () => {},
          stopPropagation: () => {},
        } as unknown as React.MouseEvent);
      });

      // The override must be clamped to the column's maxSize (200), not the raw 999.
      expect(result.current.columnWidthOverrides.name).toBe(200);
    });

    it('handleAutoFit clamps the measured width via clampWidth (below minSize)', () => {
      // onAutoFitRequest returns 10 — well below the column's minSize of 50.
      const { result } = renderHook(() =>
        useColumnResize({
          columns: cols,
          config: { enabled: true, minWidth: 40 },
          onAutoFitRequest: () => 10,
        })
      );
      const handleProps = result.current.getResizeHandleProps('name', cols[0], 0);
      act(() => {
        handleProps.onDoubleClick!({
          preventDefault: () => {},
          stopPropagation: () => {},
        } as unknown as React.MouseEvent);
      });
      // Clamped up to minSize (50), not the raw 10.
      expect(result.current.columnWidthOverrides.name).toBe(50);
    });
  });

  // -----------------------------------------------------------------------
  // useColumnPipeline — `config.columnResize.autoSize` opt-out flag (FD revision).
  //
  // Tests at the pipeline level — `useColumnResize` itself is unaware of the
  // `autoSize` flag; the merge default and the three early-return guards live in
  // `useColumnPipeline` (`onAutoFitRequest`, `autoSizeColumn`, `autoSizeColumns`).
  // The fixture spies on `measureColumnNaturalWidth` to assert the no-call invariant.
  // -----------------------------------------------------------------------

  describe('useColumnPipeline — config.columnResize.autoSize flag', () => {
    const cols: GridColumn<any>[] = [
      { accessorKey: 'name', header: 'Name', size: 100, minSize: 50, maxSize: 200 } as GridColumn<any>,
    ];

    let measureSpy: ReturnType<typeof vi.spyOn>;
    let paneRoot: HTMLElement;

    beforeEach(() => {
      paneRoot = document.createElement('div');
      // The pipeline's onAutoFitRequest passes paneRoot to measureColumnNaturalWidth.
      // Spy returns null so the success path doesn't write to overrides — we're
      // asserting on call count and synchronous return shape, not on width math.
      measureSpy = vi.spyOn(columnResizeModule, 'measureColumnNaturalWidth').mockReturnValue(null);
    });

    afterEach(() => {
      measureSpy.mockRestore();
    });

    it('autoSize defaults to true when config.columnResize.autoSize is undefined', () => {
      const { result } = renderHook(() =>
        useColumnPipeline({
          resolvedColumns: cols,
          config: { columnResize: { enabled: true } }, // autoSize not specified
          selectionRow: 'none',
          getPaneRootForColumn: () => paneRoot,
          getEditingCell: () => null,
        })
      );
      expect(result.current.effectiveColumnResizeConfig.autoSize).toBe(true);
    });

    it('effectiveColumnResizeConfig surfaces explicit autoSize: false', () => {
      const { result } = renderHook(() =>
        useColumnPipeline({
          resolvedColumns: cols,
          config: { columnResize: { enabled: true, autoSize: false } },
          selectionRow: 'none',
          getPaneRootForColumn: () => paneRoot,
          getEditingCell: () => null,
        })
      );
      expect(result.current.effectiveColumnResizeConfig.autoSize).toBe(false);
    });

    it('autoSizeColumn early-returns synchronously when autoSize === false (measureColumnNaturalWidth is not called)', () => {
      const { result } = renderHook(() =>
        useColumnPipeline({
          resolvedColumns: cols,
          config: { columnResize: { enabled: true, autoSize: false } },
          selectionRow: 'none',
          getPaneRootForColumn: () => paneRoot,
          getEditingCell: () => null,
        })
      );
      act(() => {
        const ret = result.current.autoSizeColumn('name');
        // autoSizeColumn returns void; verify it does not throw and returns undefined.
        expect(ret).toBeUndefined();
      });
      expect(measureSpy).not.toHaveBeenCalled();
    });

    it('autoSizeColumns early-returns synchronously when autoSize === false (measureColumnNaturalWidth is not called)', () => {
      const { result } = renderHook(() =>
        useColumnPipeline({
          resolvedColumns: cols,
          config: { columnResize: { enabled: true, autoSize: false } },
          selectionRow: 'none',
          getPaneRootForColumn: () => paneRoot,
          getEditingCell: () => null,
        })
      );
      act(() => {
        const ret = result.current.autoSizeColumns();
        expect(ret).toBeUndefined();
      });
      expect(measureSpy).not.toHaveBeenCalled();
    });

    it('autoSizeColumn invokes measureColumnNaturalWidth when autoSize === true (default path is wired)', () => {
      const { result } = renderHook(() =>
        useColumnPipeline({
          resolvedColumns: cols,
          config: { columnResize: { enabled: true } }, // autoSize defaults to true
          selectionRow: 'none',
          getPaneRootForColumn: () => paneRoot,
          getEditingCell: () => null,
        })
      );
      act(() => {
        result.current.autoSizeColumn('name');
      });
      expect(measureSpy).toHaveBeenCalledTimes(1);
    });
  });

  describe('applyColumnWidthOverrides', () => {
    it('merges overrides into column size', () => {
      const columns = [
        { id: 'a', accessorKey: 'a', header: 'A', size: 100 },
        { id: 'b', accessorKey: 'b', header: 'B', size: 150 },
      ];
      const overrides = { a: 180 };
      const result = applyColumnWidthOverrides(columns as any, overrides, { minWidth: 40 });
      expect(result[0].size).toBe(180);
      expect(result[1].size).toBe(150);
    });
    it('clamps overrides to min/max', () => {
      const columns = [
        { id: 'a', accessorKey: 'a', header: 'A', size: 100, minSize: 50, maxSize: 200 },
      ];
      const result = applyColumnWidthOverrides(columns as any, { a: 30 }, { minWidth: 40 });
      expect(result[0].size).toBe(50);
      const result2 = applyColumnWidthOverrides(columns as any, { a: 300 }, null);
      expect(result2[0].size).toBe(200);
    });
    it('preserves other column properties', () => {
      const columns = [
        { id: 'x', accessorKey: 'x', header: 'X', size: 80, meta: { format: { type: 'number' } } },
      ];
      const result = applyColumnWidthOverrides(columns as any, { x: 90 }, null);
      expect(result[0].accessorKey).toBe('x');
      expect((result[0] as any).meta?.format?.type).toBe('number');
      expect(result[0].size).toBe(90);
    });
  });
});
