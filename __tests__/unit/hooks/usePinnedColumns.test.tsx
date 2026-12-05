import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { usePinnedColumns } from '@gridforge/react-core';
import { __resetConfigWarningForTests } from '@gridforge/react-core';

const columnsWithId = [
  { id: 'id', accessorKey: 'id', size: 80 },
  { id: 'name', accessorKey: 'name', size: 200 },
  { id: 'value', accessorKey: 'value', size: 150 },
];

describe('usePinnedColumns', () => {
  it('returns all columns in scrollable when no pinnedColumns config', () => {
    const { result } = renderHook(() =>
      usePinnedColumns({ columns: columnsWithId })
    );
    expect(result.current.hasPinnedColumns).toBe(false);
    expect(result.current.hasPinnedLeft).toBe(false);
    expect(result.current.hasPinnedRight).toBe(false);
    expect(result.current.scrollable.columns).toHaveLength(3);
    expect(result.current.pinnedLeft.columns).toHaveLength(0);
    expect(result.current.pinnedRight.columns).toHaveLength(0);
  });

  it('splits columns by pinnedColumns.left', () => {
    const { result } = renderHook(() =>
      usePinnedColumns({
        columns: columnsWithId,
        pinnedColumns: { left: ['id'] },
      })
    );
    expect(result.current.hasPinnedColumns).toBe(true);
    expect(result.current.hasPinnedLeft).toBe(true);
    expect(result.current.pinnedLeft.columns).toHaveLength(1);
    expect(result.current.pinnedLeft.columns[0]).toEqual(columnsWithId[0]);
    expect(result.current.scrollable.columns).toHaveLength(2);
  });

  it('splits columns by pinnedColumns.right', () => {
    const { result } = renderHook(() =>
      usePinnedColumns({
        columns: columnsWithId,
        pinnedColumns: { right: ['value'] },
      })
    );
    expect(result.current.hasPinnedRight).toBe(true);
    expect(result.current.pinnedRight.columns).toHaveLength(1);
    expect(result.current.pinnedRight.columns[0]).toEqual(columnsWithId[2]);
    expect(result.current.scrollable.columns).toHaveLength(2);
  });

  it('calculates totalWidth from column size', () => {
    const { result } = renderHook(() =>
      usePinnedColumns({
        columns: columnsWithId,
        pinnedColumns: { left: ['id'] },
      })
    );
    expect(result.current.pinnedLeft.totalWidth).toBe(80);
    expect(result.current.scrollable.totalWidth).toBe(200 + 150);
  });

  it('uses 150 as default size when column has no size', () => {
    const cols = [{ id: 'a', accessorKey: 'a' }];
    const { result } = renderHook(() =>
      usePinnedColumns({ columns: cols, pinnedColumns: { left: ['a'] } })
    );
    expect(result.current.pinnedLeft.totalWidth).toBe(150);
  });

  // ---------------------------------------------------------------------------
  // Row-selection checkbox column is non-pinnable
  //
  // The checkbox column ID `__gf_row_select__` is an internal system-column ID;
  // any attempt to pin it via `pinnedColumns.left/right` (or via the per-column
  // `pinned` field if someone sets it on the system column) is silently ignored.
  // The column always lands in the scrollable group at its natural prepended
  // position.
  // ---------------------------------------------------------------------------

  const checkboxCol = { id: '__gf_row_select__', size: 42 };
  const dataCols = [
    { id: 'id', accessorKey: 'id', size: 80 },
    { id: 'name', accessorKey: 'name', size: 200 },
  ];

  it('checkbox column in pinnedColumns.left is silently ignored (filtered to scrollable)', () => {
    const { result } = renderHook(() =>
      usePinnedColumns({
        columns: [checkboxCol, ...dataCols],
        pinnedColumns: { left: ['__gf_row_select__'] },
      })
    );
    // Checkbox lands in scrollable, NOT in pinnedLeft, despite being in pinnedColumns.left.
    expect(result.current.pinnedLeft.columns).toHaveLength(0);
    expect(result.current.scrollable.columns).toHaveLength(3);
    expect(result.current.scrollable.columns[0]).toBe(checkboxCol);
  });

  it('checkbox column in pinnedColumns.right is silently ignored', () => {
    const { result } = renderHook(() =>
      usePinnedColumns({
        columns: [checkboxCol, ...dataCols],
        pinnedColumns: { right: ['__gf_row_select__'] },
      })
    );
    expect(result.current.pinnedRight.columns).toHaveLength(0);
    expect(result.current.scrollable.columns).toHaveLength(3);
  });

  it('pinning works for OTHER columns even when checkbox is present', () => {
    const { result } = renderHook(() =>
      usePinnedColumns({
        columns: [checkboxCol, ...dataCols],
        pinnedColumns: { left: ['id', '__gf_row_select__'] }, // both attempts; only `id` should pin
      })
    );
    expect(result.current.pinnedLeft.columns).toHaveLength(1);
    expect(result.current.pinnedLeft.columns[0]).toEqual(dataCols[0]); // id
    expect(result.current.scrollable.columns).toHaveLength(2);
    // Checkbox is in scrollable.
    expect(result.current.scrollable.columns).toContain(checkboxCol);
  });

  it('checkbox column with `pinned: "left"` per-column field is also ignored', () => {
    const checkboxColWithFixed = { id: '__gf_row_select__', size: 42, pinned: 'left' };
    const { result } = renderHook(() =>
      usePinnedColumns({
        columns: [checkboxColWithFixed as any, ...dataCols],
      })
    );
    expect(result.current.pinnedLeft.columns).toHaveLength(0);
    expect(result.current.scrollable.columns).toHaveLength(3);
  });
});

// ---------------------------------------------------------------------------
// Dev-only diagnostic: unmatched-pinned-id warn-once detection.
// The warning fires per (side, id) pair when a
// pinnedColumns entry does not match any column's resolved id, and is gated on
// `process.env.NODE_ENV !== 'production'`. System column ids are silent.
// ---------------------------------------------------------------------------
describe('usePinnedColumns — unmatched-pinned-id detection (dev-only)', () => {
  let consoleWarnSpy: ReturnType<typeof vi.spyOn>;
  const originalEnv = process.env.NODE_ENV;

  const baseCols = [
    { id: 'id', accessorKey: 'id', size: 80 },
    { id: 'name', accessorKey: 'name', size: 200 },
  ];

  beforeEach(() => {
    __resetConfigWarningForTests();
    consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      window.sessionStorage.clear();
    } catch {
      /* ignore */
    }
  });

  afterEach(() => {
    consoleWarnSpy.mockRestore();
    process.env.NODE_ENV = originalEnv;
    try {
      window.sessionStorage.clear();
    } catch {
      /* ignore */
    }
  });

  it('usePinnedColumns_warnsOnceOnUnmatchedPinnedId — pinning a non-existent id produces one warn referencing the side and id', () => {
    process.env.NODE_ENV = 'development';
    renderHook(() =>
      usePinnedColumns({
        columns: baseCols,
        pinnedColumns: { left: ['nonexistent'] },
      })
    );
    expect(consoleWarnSpy).toHaveBeenCalledTimes(1);
    const message = consoleWarnSpy.mock.calls[0][0] as string;
    expect(message).toContain('pinnedColumns.left references id "nonexistent"');
  });

  it('usePinnedColumns_silentOnSystemColumnIdInPinned — passing the row-selection system id is silently ignored, no warning', () => {
    process.env.NODE_ENV = 'development';
    const checkboxCol = { id: '__gf_row_select__', size: 42 };
    renderHook(() =>
      usePinnedColumns({
        columns: [checkboxCol, ...baseCols],
        pinnedColumns: { left: ['__gf_row_select__'] },
      })
    );
    // System column ids are excluded from the resolved-id set used for the
    // "unmatched" check, but they are excluded by design (silent ignore), so
    // they do NOT produce an unmatched-id warning.
    const messages = consoleWarnSpy.mock.calls.map((c) => c[0] as string);
    const unmatchedWarns = messages.filter((m) => m.includes('does not match any column'));
    expect(unmatchedWarns).toHaveLength(0);
  });

  it('usePinnedColumns_silentOnAllMatchedPinnedIds — all pinned ids match real columns, no warning', () => {
    process.env.NODE_ENV = 'development';
    renderHook(() =>
      usePinnedColumns({
        columns: baseCols,
        pinnedColumns: { left: ['id'], right: ['name'] },
      })
    );
    expect(consoleWarnSpy).not.toHaveBeenCalled();
  });

  it('usePinnedColumns_warnsPerSidePerUnmatchedId — distinct (side, id) pairs each produce their own warn', () => {
    process.env.NODE_ENV = 'development';
    renderHook(() =>
      usePinnedColumns({
        columns: baseCols,
        pinnedColumns: { left: ['ghostL'], right: ['ghostR'] },
      })
    );
    expect(consoleWarnSpy).toHaveBeenCalledTimes(2);
    const messages = consoleWarnSpy.mock.calls.map((c) => c[0] as string).join(' || ');
    expect(messages).toContain('pinnedColumns.left references id "ghostL"');
    expect(messages).toContain('pinnedColumns.right references id "ghostR"');

    // Re-rendering with the same shape: dedup suppresses both reasons.
    __resetConfigWarningForTests();
    // Even after the in-memory dedup reset, sessionStorage still holds the
    // marks from the prior call, so re-running should still produce zero new
    // warnings (this validates the cross-render dedup boundary).
    renderHook(() =>
      usePinnedColumns({
        columns: baseCols,
        pinnedColumns: { left: ['ghostL'], right: ['ghostR'] },
      })
    );
    expect(consoleWarnSpy).toHaveBeenCalledTimes(2);
  });

  it('usePinnedColumns_silentInProduction — NODE_ENV=production skips the diagnostic entirely', () => {
    process.env.NODE_ENV = 'production';
    renderHook(() =>
      usePinnedColumns({
        columns: baseCols,
        pinnedColumns: { left: ['ghost'] },
      })
    );
    expect(consoleWarnSpy).not.toHaveBeenCalled();
  });
});
