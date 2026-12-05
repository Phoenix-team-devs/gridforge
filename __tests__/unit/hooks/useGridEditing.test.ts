import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useGridEditing } from '@gridforge/react-core';
import { minValueValidator } from '@gridforge/core';

describe('useGridEditing', () => {
  it('does not set editingCell when config.enabled is false', () => {
    const { result } = renderHook(() =>
      useGridEditing({ config: { enabled: false } })
    );
    act(() => {
      result.current.startEdit(0, 'col1', 'value');
    });
    expect(result.current.editingCell).toBeNull();
    expect(result.current.isEditing).toBe(false);
  });

  it('sets editingCell and isEditing when startEdit called with config.enabled', () => {
    const { result } = renderHook(() =>
      useGridEditing({ config: { enabled: true } })
    );
    act(() => {
      result.current.startEdit(1, 'col2', 'hello');
    });
    expect(result.current.editingCell).toEqual({ rowIndex: 1, columnId: 'col2' });
    expect(result.current.isEditing).toBe(true);
  });

  it('cancelEdit clears editing state', () => {
    const { result } = renderHook(() =>
      useGridEditing({ config: { enabled: true } })
    );
    act(() => {
      result.current.startEdit(0, 'col', 'x');
    });
    act(() => {
      result.current.cancelEdit();
    });
    expect(result.current.editingCell).toBeNull();
    expect(result.current.isEditing).toBe(false);
  });

  it('updateEditValue and commitEdit call onCellChange with final value', () => {
    const onCellChange = vi.fn();
    const { result } = renderHook(() =>
      useGridEditing({
        config: { enabled: true },
        onCellChange,
      })
    );
    act(() => {
      result.current.startEdit(0, 'col', 'initial');
    });
    act(() => {
      result.current.updateEditValue('99');
    });
    act(() => {
      result.current.commitEdit(0, 'col', null);
    });
    expect(onCellChange).toHaveBeenCalledWith(0, 'col', '99', null);
  });

  it('commitEdit does not call onCellChange when validation fails', () => {
    const onCellChange = vi.fn();
    const validator = () => 'Invalid';
    const { result } = renderHook(() =>
      useGridEditing({
        config: { enabled: true, validators: [validator] },
        onCellChange,
        getColumn: () => ({ id: 'col' } as any),
      })
    );
    act(() => {
      result.current.startEdit(0, 'col', 'old');
    });
    act(() => {
      result.current.updateEditValue('bad');
    });
    let committed: boolean;
    act(() => {
      committed = result.current.commitEdit(0, 'col', null);
    });
    expect(committed!).toBe(false);
    expect(onCellChange).not.toHaveBeenCalled();
  });

  it('sets validationError when validation fails and clears when commit succeeds', () => {
    const onCellChange = vi.fn();
    const validator = (val: any) => (val === 'bad' ? 'Value is bad' : true);
    const { result } = renderHook(() =>
      useGridEditing({
        config: { enabled: true, validators: [validator] },
        onCellChange,
        getColumn: () => ({ id: 'col' } as any),
      })
    );
    act(() => {
      result.current.startEdit(0, 'col', 'old');
    });
    expect(result.current.validationError).toBeNull();
    act(() => {
      result.current.updateEditValue('bad');
    });
    act(() => {
      result.current.commitEdit(0, 'col', null);
    });
    expect(result.current.validationError).toBe('Value is bad');
    act(() => {
      result.current.updateEditValue('ok');
    });
    act(() => {
      result.current.commitEdit(0, 'col', null);
    });
    expect(result.current.validationError).toBeNull();
    expect(onCellChange).toHaveBeenCalledWith(0, 'col', 'ok', null);
  });

  it('cancelEdit clears validationError', () => {
    const validator = () => 'Invalid';
    const { result } = renderHook(() =>
      useGridEditing({
        config: { enabled: true, validators: [validator] },
        getColumn: () => ({ id: 'col' } as any),
      })
    );
    act(() => {
      result.current.startEdit(0, 'col', 'old');
    });
    act(() => {
      result.current.updateEditValue('bad');
    });
    act(() => {
      result.current.commitEdit(0, 'col', null);
    });
    expect(result.current.validationError).toBe('Invalid');
    act(() => {
      result.current.cancelEdit();
    });
    expect(result.current.validationError).toBeNull();
  });

  it('startEdit clears validationError', () => {
    const validator = () => 'Invalid';
    const { result } = renderHook(() =>
      useGridEditing({
        config: { enabled: true, validators: [validator] },
        getColumn: () => ({ id: 'col' } as any),
      })
    );
    act(() => {
      result.current.startEdit(0, 'col', 'old');
    });
    act(() => {
      result.current.updateEditValue('bad');
    });
    act(() => {
      result.current.commitEdit(0, 'col', null);
    });
    expect(result.current.validationError).toBe('Invalid');
    act(() => {
      result.current.startEdit(1, 'other', 'x');
    });
    expect(result.current.validationError).toBeNull();
  });

  it('getEditValue returns current edit value', () => {
    const { result } = renderHook(() =>
      useGridEditing({ config: { enabled: true } })
    );
    act(() => {
      result.current.startEdit(0, 'col', 'v1');
    });
    act(() => {
      result.current.updateEditValue('v2');
    });
    expect(result.current.getEditValue()).toBe('v2');
  });

  // The row step is the module's `validateRow`
  // (the removed `validation` option made the old version vacuous).
  it('runs validators in order: column -> editing -> row (first failure wins)', () => {
    const onCellChange = vi.fn();
    const calls: string[] = [];
    const colV = vi.fn(() => {
      calls.push('column');
      return true;
    });
    const editV = vi.fn(() => {
      calls.push('editing');
      return 'Editing failed';
    });
    const validateRow = vi.fn(() => {
      calls.push('row');
      return 'Row failed';
    });

    const { result } = renderHook(() =>
      useGridEditing({
        config: { enabled: true, validators: [editV as any] },
        validateRow,
        onCellChange,
        getColumn: () => ({ id: 'col', validators: [colV] } as any),
      })
    );

    act(() => {
      result.current.startEdit(0, 'col', 'old');
      result.current.updateEditValue('x');
    });
    let committed: boolean;
    act(() => {
      committed = result.current.commitEdit(0, 'col', { r: 1 } as any);
    });
    expect(committed!).toBe(false);
    expect(onCellChange).not.toHaveBeenCalled();
    expect(calls).toEqual(['column', 'editing']);
    expect(validateRow).not.toHaveBeenCalled();
    expect(result.current.validationError).toBe('Editing failed');
  });

  it('runs validators in order: with column and editing passing, the row step runs last', () => {
    const calls: string[] = [];
    const colV = vi.fn(() => {
      calls.push('column');
      return true;
    });
    const editV = vi.fn(() => {
      calls.push('editing');
      return true;
    });
    const validateRow = vi.fn(() => {
      calls.push('row');
      return 'Row failed';
    });
    const { result } = renderHook(() =>
      useGridEditing({
        config: { enabled: true, validators: [editV as any] },
        validateRow,
        onCellChange: vi.fn(),
        getColumn: () => ({ id: 'col', validators: [colV] } as any),
      })
    );
    act(() => {
      result.current.startEdit(0, 'col', 'old');
      result.current.updateEditValue('x');
    });
    act(() => {
      result.current.commitEdit(0, 'col', { r: 1 } as any);
    });
    expect(calls[0]).toBe('column');
    expect(calls.indexOf('editing')).toBeGreaterThan(0);
    expect(calls[calls.length - 1]).toBe('row');
    expect(calls.filter((c) => c === 'row')).toHaveLength(1);
  });

  it('blocks commit when column validator fails (before editing validators)', () => {
    const onCellChange = vi.fn();
    const colV = vi.fn(() => 'Column failed');
    const editV = vi.fn(() => 'Editing failed');
    const { result } = renderHook(() =>
      useGridEditing({
        config: { enabled: true, validators: [editV as any] },
        onCellChange,
        getColumn: () => ({ id: 'col', validators: [colV] } as any),
      })
    );
    act(() => {
      result.current.startEdit(0, 'col', 'old');
      result.current.updateEditValue('x');
    });
    act(() => {
      result.current.commitEdit(0, 'col', { r: 1 } as any);
    });
    expect(colV).toHaveBeenCalled();
    expect(editV).not.toHaveBeenCalled();
    expect(result.current.validationError).toBe('Column failed');
  });

  // `useGridEditing` runs the module's row step
  // (`validateRow`) last, with the candidate row and the context the cell steps received.
  // Editing validators run twice: no test counts their calls.
  describe('T74 useGridEditing runs the module row step last, with the candidate row and the shared context', () => {
    function setupRow(
      validateRow: ((row: any, ctx: any) => string | null) | undefined,
      opts: { colV?: (...a: any[]) => any; editV?: (...a: any[]) => any; extra?: Record<string, unknown> } = {}
    ) {
      const onCellChange = vi.fn();
      const calls: string[] = [];
      const colCtx: unknown[] = [];
      const colV = vi.fn((v: unknown, c: unknown) => {
        calls.push('column');
        colCtx.push(c);
        return opts.colV ? opts.colV(v, c) : true;
      });
      const editV = vi.fn((v: unknown, c: unknown) => {
        calls.push('editing');
        return opts.editV ? opts.editV(v, c) : true;
      });
      const rowStep = validateRow
        ? vi.fn((row: any, c: any) => {
            calls.push('row');
            return validateRow(row, c);
          })
        : undefined;
      const { result } = renderHook(() =>
        useGridEditing({
          config: { enabled: true, validators: [editV as any] },
          ...(rowStep ? { validateRow: rowStep } : {}),
          ...(opts.extra ?? {}),
          onCellChange,
          getColumn: () => ({ id: 'col', validators: [colV] } as any),
        } as any)
      );
      act(() => {
        result.current.startEdit(0, 'col', 'old');
        result.current.updateEditValue('x');
      });
      return { result, onCellChange, calls, colCtx, rowStep };
    }

    it('(a) blocks commit when the row step fails (after column + editing pass)', () => {
      const { result, onCellChange, calls, rowStep } = setupRow(() => 'Row failed');
      let committed: boolean;
      act(() => {
        committed = result.current.commitEdit(0, 'col', { r: 1 } as any);
      });
      expect(committed!).toBe(false);
      expect(rowStep).toHaveBeenCalledTimes(1);
      expect(result.current.validationError).toBe('Row failed');
      expect(onCellChange).not.toHaveBeenCalled();
      expect(calls[0]).toBe('column');
      expect(calls[calls.length - 1]).toBe('row');
    });

    it('(b) the row step receives the candidate row and the context object the column validator received', () => {
      const { result, rowStep, colCtx } = setupRow(() => null);
      act(() => {
        result.current.commitEdit(0, 'col', { r: 1 } as any);
      });
      expect(rowStep).toHaveBeenCalledTimes(1);
      const [row, ctx] = rowStep!.mock.calls[0] as [any, any];
      expect(row).toEqual({ r: 1, col: 'x' });
      expect(ctx.row).toBe(row);
      expect(ctx).toBe(colCtx[0]);
      expect(ctx.rowIndex).toBe(0);
      expect(ctx.columnId).toBe('col');
    });

    it('(c) a row step returning null lets the commit through', () => {
      const { result, onCellChange } = setupRow(() => null);
      const row = { r: 1 };
      let committed: boolean;
      act(() => {
        committed = result.current.commitEdit(0, 'col', row as any);
      });
      expect(committed!).toBe(true);
      expect(onCellChange).toHaveBeenCalledWith(0, 'col', 'x', row);
      expect(result.current.validationError).toBeNull();
    });

    it("(d) a row step returning '' blocks with an empty message", () => {
      const { result, onCellChange } = setupRow(() => '');
      let committed: boolean;
      act(() => {
        committed = result.current.commitEdit(0, 'col', { r: 1 } as any);
      });
      expect(committed!).toBe(false);
      expect(result.current.validationError).toBe('');
      expect(onCellChange).not.toHaveBeenCalled();
    });

    it('(e) a failing column validator stops before the row step', () => {
      const { result, rowStep } = setupRow(() => 'Row failed', { colV: () => 'Column failed' });
      act(() => {
        result.current.commitEdit(0, 'col', { r: 1 } as any);
      });
      expect(rowStep).not.toHaveBeenCalled();
      expect(result.current.validationError).toBe('Column failed');
    });

    it('(e) a failing editing validator stops before the row step', () => {
      const { result, rowStep, calls } = setupRow(() => 'Row failed', { editV: () => 'Editing failed' });
      act(() => {
        result.current.commitEdit(0, 'col', { r: 1 } as any);
      });
      expect(rowStep).not.toHaveBeenCalled();
      expect(calls).not.toContain('row');
      expect(result.current.validationError).toBe('Editing failed');
    });

    it('(f) validateLiveEdit runs the row step: a message sets the error, null clears it, nothing commits', () => {
      let answer: string | null = 'Row failed';
      const { result, onCellChange, rowStep } = setupRow(() => answer);
      act(() => {
        result.current.validateLiveEdit?.(0, 'col', { r: 1 } as any, 'y');
      });
      expect(rowStep).toHaveBeenCalledTimes(1);
      expect(result.current.validationError).toBe('Row failed');
      answer = null;
      act(() => {
        result.current.validateLiveEdit?.(0, 'col', { r: 1 } as any, 'z');
      });
      expect(result.current.validationError).toBeNull();
      expect(onCellChange).not.toHaveBeenCalled();
      expect(result.current.isEditing).toBe(true);
    });

    it('(g) a non-object row is passed as given: the row step receives undefined and ctx.row is undefined', () => {
      const { result, rowStep } = setupRow(() => null);
      act(() => {
        result.current.commitEdit(0, 'col', undefined as any);
      });
      expect(rowStep).toHaveBeenCalledTimes(1);
      const [row, ctx] = rowStep!.mock.calls[0] as [any, any];
      expect(row).toBeUndefined();
      expect(ctx.row).toBeUndefined();
    });

    it('(h) without validateRow, the removed `validation` option is inert: the commit succeeds, no throw', () => {
      const rowV = vi.fn(() => 'Row failed');
      const { result, onCellChange } = setupRow(undefined, {
        extra: { validation: { rowValidators: [rowV] } },
      });
      let committed: boolean;
      expect(() => {
        act(() => {
          committed = result.current.commitEdit(0, 'col', { r: 1 } as any);
        });
      }).not.toThrow();
      expect(committed!).toBe(true);
      expect(rowV).not.toHaveBeenCalled();
      expect(onCellChange).toHaveBeenCalledWith(0, 'col', 'x', { r: 1 });
      expect(result.current.validationError).toBeNull();
    });
  });

  // -------------------------------------------------------------------------
  // `fromTyping` session flag — symmetric to `fromClear`. When
  // startEdit is invoked with `{ fromTyping: true }`, the session-local ref is
  // set so `getEditFromTyping()` returns true; non-typing startEdit calls and
  // any cancelEdit / commitEdit clear it back to false.
  // -------------------------------------------------------------------------

  it('startEdit stores fromTyping and getEditFromTyping reads it', () => {
    const { result } = renderHook(() =>
      useGridEditing({ config: { enabled: true } })
    );
    expect(result.current.getEditFromTyping?.()).toBe(false);
    act(() => {
      result.current.startEdit(0, 'col', 'x', { fromTyping: true });
    });
    expect(result.current.getEditFromTyping?.()).toBe(true);
  });

  it('cancelEdit resets getEditFromTyping to false', () => {
    const { result } = renderHook(() =>
      useGridEditing({ config: { enabled: true } })
    );
    act(() => {
      result.current.startEdit(0, 'col', 'x', { fromTyping: true });
    });
    expect(result.current.getEditFromTyping?.()).toBe(true);
    act(() => {
      result.current.cancelEdit();
    });
    expect(result.current.getEditFromTyping?.()).toBe(false);
  });

  it('a non-typing startEdit after cancel sets getEditFromTyping back to false', () => {
    const { result } = renderHook(() =>
      useGridEditing({ config: { enabled: true } })
    );
    act(() => {
      result.current.startEdit(0, 'col', 'x', { fromTyping: true });
    });
    expect(result.current.getEditFromTyping?.()).toBe(true);
    act(() => {
      result.current.cancelEdit();
    });
    act(() => {
      result.current.startEdit(0, 'col', 'y');
    });
    expect(result.current.getEditFromTyping?.()).toBe(false);
  });

  it('commitEdit clears getEditFromTyping back to false', () => {
    const onCellChange = vi.fn();
    const { result } = renderHook(() =>
      useGridEditing({ config: { enabled: true }, onCellChange })
    );
    act(() => {
      result.current.startEdit(0, 'col', 'x', { fromTyping: true });
    });
    act(() => {
      result.current.updateEditValue('y');
    });
    expect(result.current.getEditFromTyping?.()).toBe(true);
    act(() => {
      result.current.commitEdit(0, 'col', null);
    });
    expect(result.current.getEditFromTyping?.()).toBe(false);
  });

  it('validateLiveEdit updates validationError without committing', () => {
    const onCellChange = vi.fn();
    const { result } = renderHook(() =>
      useGridEditing({
        config: { enabled: true, validators: [minValueValidator(0) as any] },
        onCellChange,
        getColumn: () => ({ id: 'col' } as any),
      })
    );
    act(() => {
      result.current.startEdit(0, 'col', 10);
    });
    act(() => {
      result.current.validateLiveEdit?.(0, 'col', { col: 10 } as any, -1);
    });
    expect(result.current.validationError).toBe('Value must be at least 0');
    expect(onCellChange).not.toHaveBeenCalled();
    act(() => {
      result.current.validateLiveEdit?.(0, 'col', { col: 10 } as any, 5);
    });
    expect(result.current.validationError).toBeNull();
    expect(onCellChange).not.toHaveBeenCalled();
  });
});
