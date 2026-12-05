/**
 * Render descriptors: getColumnId, getColumnIdsFromGroup, getSectionColumnIds, getCellRenderFlags.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  getColumnId,
  getColumnIdsFromGroup,
  getSectionColumnIds,
  getCellRenderFlags,
} from '@gridforge/react-core';
import { __resetConfigWarningForTests } from '@gridforge/react-core';
import type { GridColumn } from '@gridforge/react-core';

const columns: GridColumn<any>[] = [
  { id: 'id', accessorKey: 'id', header: 'ID', size: 80 },
  { id: 'name', accessorKey: 'name', header: 'Name', size: 200 },
];

describe('getColumnId', () => {
  it('returns id when present', () => {
    expect(getColumnId(columns[0], 0)).toBe('id');
    expect(getColumnId(columns[1], 1)).toBe('name');
  });

  it('falls back to accessorKey when id is absent', () => {
    const col = { accessorKey: 'foo', header: 'Foo' } as GridColumn<any>;
    expect(getColumnId(col, 0)).toBe('foo');
  });

  it('falls back to col-{index} when neither id nor accessorKey present', () => {
    const col = { header: 'Bar' } as GridColumn<any>;
    expect(getColumnId(col, 0)).toBe('col-0');
    expect(getColumnId(col, 2)).toBe('col-2');
  });
});

describe('getColumnIdsFromGroup', () => {
  it('returns ordered column ids from a column group', () => {
    const ids = getColumnIdsFromGroup(columns);
    expect(ids).toEqual(['id', 'name']);
  });

  it('falls back to accessorKey or col-{idx} when id missing', () => {
    const noId = [{ accessorKey: 'foo' }, { header: 'Bar' }] as GridColumn<any>[];
    const ids = getColumnIdsFromGroup(noId);
    expect(ids).toEqual(['foo', 'col-1']);
  });
});

// ---------------------------------------------------------------------------
// Dev-only diagnostic: duplicate-column-id warn-once detection.
// The warning is gated on
// `process.env.NODE_ENV !== 'production'` (static gate, tree-shake-safe) and
// dedups via `warnConfigOnce` per distinct duplicate-id reason key.
// ---------------------------------------------------------------------------
describe('getColumnIdsFromGroup — duplicate-id detection (dev-only)', () => {
  let consoleWarnSpy: ReturnType<typeof vi.spyOn>;
  const originalEnv = process.env.NODE_ENV;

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

  it('descriptors_getColumnIdsFromGroup_warnsOnceOnDuplicateResolvedId — two columns resolving to the same id produce one warn', () => {
    process.env.NODE_ENV = 'development';
    const cols: GridColumn<any>[] = [
      { id: 'foo', accessorKey: 'foo', size: 100 },
      { id: 'foo', accessorKey: 'foo2', size: 100 },
    ];
    getColumnIdsFromGroup(cols);
    expect(consoleWarnSpy).toHaveBeenCalledTimes(1);
    const message = consoleWarnSpy.mock.calls[0][0] as string;
    expect(message).toContain('Duplicate column id "foo"');
    expect(message).toContain('[0, 1]');
  });

  it('descriptors_getColumnIdsFromGroup_silentOnUniqueIds — unique ids do not warn', () => {
    process.env.NODE_ENV = 'development';
    const cols: GridColumn<any>[] = [
      { id: 'a', size: 100 },
      { id: 'b', size: 100 },
      { id: 'c', size: 100 },
    ];
    getColumnIdsFromGroup(cols);
    expect(consoleWarnSpy).not.toHaveBeenCalled();
  });

  it('descriptors_getColumnIdsFromGroup_warnsOncePerDistinctDuplicateId — two separate duplicate sets produce two warns; repeat call still produces zero additional warns', () => {
    process.env.NODE_ENV = 'development';
    const cols: GridColumn<any>[] = [
      { id: 'a', size: 100 },
      { id: 'a', size: 100 },
      { id: 'b', size: 100 },
      { id: 'b', size: 100 },
      { id: 'c', size: 100 },
    ];
    getColumnIdsFromGroup(cols);
    expect(consoleWarnSpy).toHaveBeenCalledTimes(2);
    const allMessages = consoleWarnSpy.mock.calls.map((c) => c[0] as string).join(' || ');
    expect(allMessages).toContain('Duplicate column id "a"');
    expect(allMessages).toContain('Duplicate column id "b"');
    expect(allMessages).not.toContain('Duplicate column id "c"');

    // Second invocation with the same shape: dedup suppresses both.
    getColumnIdsFromGroup(cols);
    expect(consoleWarnSpy).toHaveBeenCalledTimes(2);
  });

  it('descriptors_getColumnIdsFromGroup_silentInProduction — NODE_ENV=production skips the diagnostic entirely', () => {
    process.env.NODE_ENV = 'production';
    const cols: GridColumn<any>[] = [
      { id: 'foo', size: 100 },
      { id: 'foo', size: 100 },
    ];
    getColumnIdsFromGroup(cols);
    expect(consoleWarnSpy).not.toHaveBeenCalled();
  });
});

describe('getSectionColumnIds', () => {
  it('returns left/center/right ids from pinned columns result', () => {
    const fixed = {
      pinnedLeft: { columns: [columns[0]], startIndex: 0, totalWidth: 80 },
      pinnedRight: { columns: [], startIndex: 2, totalWidth: 0 },
      scrollable: { columns: [columns[1]], startIndex: 1, totalWidth: 200 },
      hasPinnedLeft: true,
      hasPinnedRight: false,
      hasPinnedColumns: true,
    };
    const section = getSectionColumnIds(fixed);
    expect(section.left).toEqual(['id']);
    expect(section.center).toEqual(['name']);
    expect(section.right).toEqual([]);
  });

  it('when no pinned columns, center has all column ids', () => {
    const fixed = {
      pinnedLeft: { columns: [], startIndex: 0, totalWidth: 0 },
      pinnedRight: { columns: [], startIndex: 2, totalWidth: 0 },
      scrollable: { columns },
      hasPinnedLeft: false,
      hasPinnedRight: false,
      hasPinnedColumns: false,
    };
    const section = getSectionColumnIds(fixed);
    expect(section.left).toEqual([]);
    expect(section.center).toEqual(['id', 'name']);
    expect(section.right).toEqual([]);
  });
});

describe('getCellRenderFlags', () => {
  it('returns canEdit false when editing disabled', () => {
    const state = {
      editingCell: null,
      isEditing: false,
      validationError: null,
      rangeSelection: null,
      isSelecting: false,
      getFocusedCell: () => null,
      getEditValue: () => '',
      getEditInitialBuffer: () => '',
      isCellChanged: () => false,
      getSelectedCells: () => [],
    };
    const commands = { isCellInRange: () => false };
    const flags = getCellRenderFlags(
      state,
      commands,
      { editing: { enabled: false } },
      0,
      'id',
      0,
      () => true
    );
    expect(flags.canEdit).toBe(false);
    expect(flags.isEditing).toBe(false);
    expect(flags.isFocused).toBe(false);
    expect(flags.isInRange).toBe(false);
    expect(flags.isChanged).toBe(false);
  });

  it('returns isEditing true when state.editingCell matches cell', () => {
    const state = {
      editingCell: { rowIndex: 1, columnId: 'name', colIdx: 1 },
      isEditing: true,
      validationError: null,
      rangeSelection: null,
      isSelecting: false,
      getFocusedCell: () => ({ rowIndex: 1, columnId: 'name', colIdx: 1 }),
      getEditValue: () => '',
      getEditInitialBuffer: () => '',
      isCellChanged: () => false,
      getSelectedCells: () => [],
    };
    const commands = { isCellInRange: () => true };
    const flags = getCellRenderFlags(state, commands, {}, 1, 'name', 1);
    expect(flags.isEditing).toBe(true);
    expect(flags.isFocused).toBe(true);
    expect(flags.isInRange).toBe(true);
  });

  it('uses isCellEditable when provided', () => {
    const state = {
      editingCell: null,
      isEditing: false,
      validationError: null,
      rangeSelection: null,
      isSelecting: false,
      getFocusedCell: () => null,
      getEditValue: () => '',
      getEditInitialBuffer: () => '',
      isCellChanged: () => false,
      getSelectedCells: () => [],
    };
    const commands = { isCellInRange: () => false };
    const flags = getCellRenderFlags(
      state,
      commands,
      { editing: { enabled: true } },
      0,
      'id',
      0,
      (row, col) => col === 'name'
    );
    expect(flags.canEdit).toBe(false);
    const flagsName = getCellRenderFlags(
      state,
      commands,
      { editing: { enabled: true } },
      0,
      'name',
      1,
      (row, col) => col === 'name'
    );
    expect(flagsName.canEdit).toBe(true);
  });

  it('returns canEdit true when editing enabled and predicate absent (Option B: all cells editable)', () => {
    const state = {
      editingCell: null,
      isEditing: false,
      validationError: null,
      rangeSelection: null,
      isSelecting: false,
      getFocusedCell: () => null,
      getEditValue: () => '',
      getEditInitialBuffer: () => '',
      isCellChanged: () => false,
      getSelectedCells: () => [],
    };
    const commands = { isCellInRange: () => false };
    const flags = getCellRenderFlags(
      state,
      commands,
      { editing: { enabled: true } },
      0,
      'id',
      0,
      undefined
    );
    expect(flags.canEdit).toBe(true);
  });
});
