import { describe, it, expect, vi, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn, GridRef, SortModelEntry } from '@gridforge/react-core';

/**
 * Coverage for multi-column sorting:
 * shift+click adds/toggles/removes columns from the sort model, programmatic
 * `setSortModel` / `getSortModel` / `onSortChanged` ref + callback API,
 * priority badge rendering, master/gesture-gate config, per-type comparator
 * defaults, and DivHeaderRows parity (Path 4).
 */

afterEach(() => {
  cleanup();
});

// --------------------------------------------------------------------------
// Fixtures
// --------------------------------------------------------------------------

interface Row {
  id: number;
  name: string;
  value: number;
  active: boolean | null | undefined;
  date: Date;
}

const rows: Row[] = [
  { id: 1, name: 'Charlie', value: 30, active: true, date: new Date('2024-03-01') },
  { id: 2, name: 'Alice', value: 10, active: false, date: new Date('2024-01-01') },
  { id: 3, name: 'Bob', value: 20, active: true, date: new Date('2024-02-01') },
];

// `id` is explicitly opted out of sort via `sortable: false` (per-column opt-out).
// With sortable defaulting to true, columns are sortable unless explicitly opted out;
// keeping `id` non-sortable here lets the filter-non-sortable tests still exercise the
// silent-filter path. `name` and `value` would be sortable by default; the explicit
// `sortable: true` here is redundant but kept for readability.
const columns: GridColumn<Row>[] = [
  { id: 'id', accessorKey: 'id', header: 'ID', size: 60, sortable: false },
  { id: 'name', accessorKey: 'name', header: 'Name', size: 120, sortable: true },
  { id: 'value', accessorKey: 'value', header: 'Value', size: 80, sortable: true },
];

const getCellValue = (rowIndex: number, columnId: string) => {
  const row = rows[rowIndex];
  return row ? (row as Record<string, unknown>)[columnId] : undefined;
};

function getNameCellsInOrder(): string[] {
  const cells = screen.getAllByRole('gridcell');
  // 3 columns: id, name, value — name is index 1 in each row.
  const names = cells.filter((_, i) => i % 3 === 1).map((c) => c.textContent?.trim() ?? '');
  return names.slice(0, 3);
}

function getValueCellsInOrder(): string[] {
  const cells = screen.getAllByRole('gridcell');
  const vals = cells.filter((_, i) => i % 3 === 2).map((c) => c.textContent?.trim() ?? '');
  return vals.slice(0, 3);
}

function getHeader(name: string): HTMLElement {
  // Header text is wrapped in a `.gf-header-text` div; closest th carries data-column-id.
  return screen.getByText(name);
}

function getHeaderCellByColumnId(
  container: HTMLElement,
  columnId: string,
  paneSelector?: string
): HTMLElement {
  const root = paneSelector ? (container.querySelector(paneSelector) as HTMLElement) : container;
  const el = root.querySelector(
    `.gf-header-cell[data-column-id="${columnId}"]`
  ) as HTMLElement | null;
  if (!el) throw new Error(`header cell not found for column ${columnId}`);
  return el;
}

function getPolitePart(container: HTMLElement): HTMLElement | null {
  return container.querySelector('.gf-sr-status[aria-live="polite"]') as HTMLElement | null;
}

// --------------------------------------------------------------------------
// Tests
// --------------------------------------------------------------------------

describe('Grid multi-column sorting', () => {
  it('single-column header click without shift replaces the sort model with that column ascending', () => {
    const onSortChanged = vi.fn();
    render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        onSortChanged={onSortChanged}
        style={{ width: 400, height: 200 }}
      />
    );
    fireEvent.click(getHeader('Name'));
    expect(onSortChanged).toHaveBeenLastCalledWith(
      [{ columnId: 'name', direction: 'asc' }],
      []
    );
    fireEvent.click(getHeader('Value'));
    expect(onSortChanged).toHaveBeenLastCalledWith(
      [{ columnId: 'value', direction: 'asc' }],
      [{ columnId: 'name', direction: 'asc' }]
    );
  });

  it('single-column click cycles asc → desc → unset on the same column', () => {
    const onSortChanged = vi.fn();
    render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        onSortChanged={onSortChanged}
        style={{ width: 400, height: 200 }}
      />
    );
    fireEvent.click(getHeader('Name'));
    expect(onSortChanged).toHaveBeenLastCalledWith(
      [{ columnId: 'name', direction: 'asc' }],
      []
    );
    fireEvent.click(getHeader('Name'));
    expect(onSortChanged).toHaveBeenLastCalledWith(
      [{ columnId: 'name', direction: 'desc' }],
      [{ columnId: 'name', direction: 'asc' }]
    );
    fireEvent.click(getHeader('Name'));
    expect(onSortChanged).toHaveBeenLastCalledWith(
      [],
      [{ columnId: 'name', direction: 'desc' }]
    );
  });

  it('shift+click on a column not in the model appends to the model with asc direction', () => {
    const onSortChanged = vi.fn();
    render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        onSortChanged={onSortChanged}
        style={{ width: 400, height: 200 }}
      />
    );
    fireEvent.click(getHeader('Name'));
    fireEvent.click(getHeader('Value'), { shiftKey: true });
    expect(onSortChanged).toHaveBeenLastCalledWith(
      [
        { columnId: 'name', direction: 'asc' },
        { columnId: 'value', direction: 'asc' },
      ],
      [{ columnId: 'name', direction: 'asc' }]
    );
  });

  it('shift+click on a column already in the model toggles its direction asc → desc', () => {
    const onSortChanged = vi.fn();
    render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        onSortChanged={onSortChanged}
        style={{ width: 400, height: 200 }}
      />
    );
    fireEvent.click(getHeader('Name'));
    fireEvent.click(getHeader('Value'), { shiftKey: true });
    fireEvent.click(getHeader('Value'), { shiftKey: true });
    expect(onSortChanged).toHaveBeenLastCalledWith(
      [
        { columnId: 'name', direction: 'asc' },
        { columnId: 'value', direction: 'desc' },
      ],
      [
        { columnId: 'name', direction: 'asc' },
        { columnId: 'value', direction: 'asc' },
      ]
    );
  });

  it('shift+click on a column already in the model at desc removes it from the model', () => {
    const onSortChanged = vi.fn();
    render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        onSortChanged={onSortChanged}
        style={{ width: 400, height: 200 }}
      />
    );
    fireEvent.click(getHeader('Name'));
    fireEvent.click(getHeader('Value'), { shiftKey: true });
    fireEvent.click(getHeader('Value'), { shiftKey: true });
    fireEvent.click(getHeader('Value'), { shiftKey: true });
    expect(onSortChanged).toHaveBeenLastCalledWith(
      [{ columnId: 'name', direction: 'asc' }],
      [
        { columnId: 'name', direction: 'asc' },
        { columnId: 'value', direction: 'desc' },
      ]
    );
  });

  it('priority badge renders 1, 2, 3 next to sort arrows when model length > 1', () => {
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        style={{ width: 400, height: 200 }}
      />
    );
    fireEvent.click(getHeader('Name'));
    fireEvent.click(getHeader('Value'), { shiftKey: true });
    const nameTh = getHeaderCellByColumnId(container, 'name');
    const valueTh = getHeaderCellByColumnId(container, 'value');
    expect(nameTh.querySelector('.gf-sort-priority')?.textContent?.trim()).toBe('1');
    expect(valueTh.querySelector('.gf-sort-priority')?.textContent?.trim()).toBe('2');
  });

  it('priority badge does not render when model length is exactly 1', () => {
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        style={{ width: 400, height: 200 }}
      />
    );
    fireEvent.click(getHeader('Name'));
    const nameTh = getHeaderCellByColumnId(container, 'name');
    expect(nameTh.querySelector('.gf-sort-priority')).toBeNull();
    // Sort arrow itself still present.
    expect(nameTh.querySelector('.gf-sort-indicator')?.textContent).toContain('↑');
  });

  it('setSortModel commits the supplied model in priority order', () => {
    const ref = React.createRef<GridRef>();
    render(
      <GridForge
        ref={ref}
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        style={{ width: 400, height: 200 }}
      />
    );
    act(() => {
      ref.current!.setSortModel([
        { columnId: 'name', direction: 'asc' },
        { columnId: 'value', direction: 'desc' },
      ]);
    });
    expect(getNameCellsInOrder()).toEqual(['Alice', 'Bob', 'Charlie']);
    expect(ref.current!.getSortModel()).toEqual([
      { columnId: 'name', direction: 'asc' },
      { columnId: 'value', direction: 'desc' },
    ]);
  });

  it('setSortModel filters unknown columnIds silently', () => {
    const ref = React.createRef<GridRef>();
    render(
      <GridForge
        ref={ref}
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        style={{ width: 400, height: 200 }}
      />
    );
    expect(() =>
      act(() => {
        ref.current!.setSortModel([
          { columnId: 'notAColumn', direction: 'asc' },
          { columnId: 'name', direction: 'desc' },
        ] as SortModelEntry[]);
      })
    ).not.toThrow();
    expect(ref.current!.getSortModel()).toEqual([
      { columnId: 'name', direction: 'desc' },
    ]);
  });

  it('setSortModel filters non-sortable column ids silently', () => {
    const ref = React.createRef<GridRef>();
    render(
      <GridForge
        ref={ref}
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        style={{ width: 400, height: 200 }}
      />
    );
    // `id` column has no `sortable: true` — must be silently dropped.
    act(() => {
      ref.current!.setSortModel([
        { columnId: 'id', direction: 'asc' },
        { columnId: 'name', direction: 'asc' },
      ]);
    });
    expect(ref.current!.getSortModel()).toEqual([
      { columnId: 'name', direction: 'asc' },
    ]);
  });

  it('setSortModel with empty array clears the sort and SR announces sortCleared', () => {
    const ref = React.createRef<GridRef>();
    const { container } = render(
      <GridForge
        ref={ref}
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{ contextMenu: { enabled: false } }}
        style={{ width: 400, height: 200 }}
      />
    );
    act(() => {
      ref.current!.setSortModel([{ columnId: 'name', direction: 'asc' }]);
    });
    expect(getNameCellsInOrder()).toEqual(['Alice', 'Bob', 'Charlie']);
    act(() => {
      ref.current!.setSortModel([]);
    });
    // Insertion order restored.
    expect(getNameCellsInOrder()).toEqual(['Charlie', 'Alice', 'Bob']);
    expect(getPolitePart(container)?.textContent).toBe('Sort cleared');
  });

  it('getSortModel returns a fresh array, not a live reference', () => {
    const ref = React.createRef<GridRef>();
    render(
      <GridForge
        ref={ref}
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        style={{ width: 400, height: 200 }}
      />
    );
    act(() => {
      ref.current!.setSortModel([{ columnId: 'name', direction: 'asc' }]);
    });
    const first = ref.current!.getSortModel();
    first.push({ columnId: 'value', direction: 'desc' });
    first[0].direction = 'desc';
    const second = ref.current!.getSortModel();
    expect(second).toEqual([{ columnId: 'name', direction: 'asc' }]);
  });

  it('onSortChanged fires on user gesture with newModel and prevModel', () => {
    const onSortChanged = vi.fn();
    render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        onSortChanged={onSortChanged}
        style={{ width: 400, height: 200 }}
      />
    );
    fireEvent.click(getHeader('Name'));
    expect(onSortChanged).toHaveBeenNthCalledWith(
      1,
      [{ columnId: 'name', direction: 'asc' }],
      []
    );
    fireEvent.click(getHeader('Name'));
    expect(onSortChanged).toHaveBeenNthCalledWith(
      2,
      [{ columnId: 'name', direction: 'desc' }],
      [{ columnId: 'name', direction: 'asc' }]
    );
  });

  it('onSortChanged fires on programmatic setSortModel', () => {
    const ref = React.createRef<GridRef>();
    const onSortChanged = vi.fn();
    render(
      <GridForge
        ref={ref}
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        onSortChanged={onSortChanged}
        style={{ width: 400, height: 200 }}
      />
    );
    act(() => {
      ref.current!.setSortModel([{ columnId: 'name', direction: 'asc' }]);
    });
    expect(onSortChanged).toHaveBeenCalledWith(
      [{ columnId: 'name', direction: 'asc' }],
      []
    );
  });

  it('onSortChanged does not fire when setSortModel produces an identical model after filtering', () => {
    const ref = React.createRef<GridRef>();
    const onSortChanged = vi.fn();
    render(
      <GridForge
        ref={ref}
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        onSortChanged={onSortChanged}
        style={{ width: 400, height: 200 }}
      />
    );
    act(() => {
      ref.current!.setSortModel([{ columnId: 'name', direction: 'asc' }]);
    });
    onSortChanged.mockClear();
    act(() => {
      ref.current!.setSortModel([
        { columnId: 'name', direction: 'asc' },
        { columnId: 'notAColumn', direction: 'desc' },
      ] as SortModelEntry[]);
    });
    expect(onSortChanged).not.toHaveBeenCalled();
  });

  it('onSortChanged does not fire on initial mount', () => {
    const onSortChanged = vi.fn();
    render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        onSortChanged={onSortChanged}
        style={{ width: 400, height: 200 }}
      />
    );
    expect(onSortChanged).not.toHaveBeenCalled();
  });

  it('config.sorting.enabled === false disables header click and ref methods', () => {
    const ref = React.createRef<GridRef>();
    const onSortChanged = vi.fn();
    const { container } = render(
      <GridForge
        ref={ref}
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        onSortChanged={onSortChanged}
        config={{ sorting: { enabled: false } }}
        style={{ width: 400, height: 200 }}
      />
    );
    // Header has no sort role / no aria-sort, click is a no-op.
    const nameTh = getHeaderCellByColumnId(container, 'name');
    expect(nameTh.getAttribute('role')).not.toBe('button');
    expect(nameTh.hasAttribute('aria-sort')).toBe(false);
    fireEvent.click(getHeader('Name'));
    expect(onSortChanged).not.toHaveBeenCalled();

    // setSortModel filters every column (none are sortable when master switch is off)
    // → resulting model is empty.
    act(() => {
      ref.current!.setSortModel([{ columnId: 'name', direction: 'asc' }]);
    });
    expect(ref.current!.getSortModel()).toEqual([]);
  });

  it('config.sorting.multiColumn === false makes shift+click behave like no-shift click', () => {
    const onSortChanged = vi.fn();
    render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        onSortChanged={onSortChanged}
        config={{ sorting: { multiColumn: false } }}
        style={{ width: 400, height: 200 }}
      />
    );
    fireEvent.click(getHeader('Name'));
    fireEvent.click(getHeader('Value'), { shiftKey: true });
    expect(onSortChanged).toHaveBeenLastCalledWith(
      [{ columnId: 'value', direction: 'asc' }],
      [{ columnId: 'name', direction: 'asc' }]
    );
  });

  it('config.sorting.multiColumn === false still accepts multi-entry programmatic models', () => {
    const ref = React.createRef<GridRef>();
    render(
      <GridForge
        ref={ref}
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{ sorting: { multiColumn: false } }}
        style={{ width: 400, height: 200 }}
      />
    );
    act(() => {
      ref.current!.setSortModel([
        { columnId: 'name', direction: 'asc' },
        { columnId: 'value', direction: 'desc' },
      ]);
    });
    expect(ref.current!.getSortModel()).toEqual([
      { columnId: 'name', direction: 'asc' },
      { columnId: 'value', direction: 'desc' },
    ]);
  });

  it('column.sortingFn function override is invoked on sort', () => {
    const reverseAlpha = (a: any, b: any, columnId: string) => {
      const av = String(a.getValue(columnId));
      const bv = String(b.getValue(columnId));
      if (av < bv) return 1;
      if (av > bv) return -1;
      return 0;
    };
    const cols: GridColumn<Row>[] = [
      { id: 'id', accessorKey: 'id', header: 'ID', size: 60 },
      {
        id: 'name',
        accessorKey: 'name',
        header: 'Name',
        size: 120,
        sortable: true,
        sortingFn: reverseAlpha,
      } as any,
      { id: 'value', accessorKey: 'value', header: 'Value', size: 80, sortable: true },
    ];
    render(
      <GridForge
        rows={rows}
        columns={cols}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        style={{ width: 400, height: 200 }}
      />
    );
    fireEvent.click(getHeader('Name'));
    // Custom comparator reverses lexical order when ascending → 'Charlie', 'Bob', 'Alice'.
    expect(getNameCellsInOrder()).toEqual(['Charlie', 'Bob', 'Alice']);
  });

  it('per-type default comparator handles number columns numerically not lexicographically', () => {
    const numericRows = [
      { id: 1, name: 'a', value: 2 },
      { id: 2, name: 'b', value: 10 },
      { id: 3, name: 'c', value: 1 },
    ];
    const numericCols: GridColumn<any>[] = [
      { id: 'id', accessorKey: 'id', header: 'ID', size: 60 },
      { id: 'name', accessorKey: 'name', header: 'Name', size: 120 },
      {
        id: 'value',
        accessorKey: 'value',
        header: 'Value',
        size: 80,
        sortable: true,
        meta: { format: { type: 'number' } } as any,
      } as any,
    ];
    const getVal = (rowIndex: number, columnId: string) =>
      (numericRows[rowIndex] as any)?.[columnId];
    render(
      <GridForge
        rows={numericRows}
        columns={numericCols}
        getCellValue={getVal}
        onCellChange={() => {}}
        style={{ width: 400, height: 200 }}
      />
    );
    fireEvent.click(getHeader('Value'));
    // Numeric ascending: 1, 2, 10 (NOT lexicographic 1, 10, 2).
    expect(getValueCellsInOrder()).toEqual(['1', '2', '10']);
  });

  it('per-type default comparator handles date columns by chronological order', () => {
    const dateRows = [
      { id: 1, when: new Date('2024-03-01') },
      { id: 2, when: new Date('2024-01-01') },
      { id: 3, when: new Date('2024-02-01') },
    ];
    const dateCols: GridColumn<any>[] = [
      { id: 'id', accessorKey: 'id', header: 'ID', size: 60 },
      {
        id: 'when',
        accessorKey: 'when',
        header: 'When',
        size: 200,
        sortable: true,
        meta: { format: { type: 'date' } } as any,
      } as any,
    ];
    const getVal = (rowIndex: number, columnId: string) =>
      (dateRows[rowIndex] as any)?.[columnId];
    render(
      <GridForge
        rows={dateRows}
        columns={dateCols}
        getCellValue={getVal}
        onCellChange={() => {}}
        style={{ width: 400, height: 200 }}
      />
    );
    fireEvent.click(getHeader('When'));
    // 2 columns: id at idx 0, when at idx 1
    const cells = screen.getAllByRole('gridcell');
    const ids = cells.filter((_, i) => i % 2 === 0).map((c) => c.textContent?.trim());
    expect(ids.slice(0, 3)).toEqual(['2', '3', '1']);
  });

  it('per-type default comparator handles boolean columns with false-before-true (nulls last)', () => {
    const boolRows = [
      { id: 1, active: true },
      { id: 2, active: false },
      { id: 3, active: true },
      { id: 4, active: null },
    ];
    const boolCols: GridColumn<any>[] = [
      { id: 'id', accessorKey: 'id', header: 'ID', size: 60 },
      {
        id: 'active',
        accessorKey: 'active',
        header: 'Active',
        size: 120,
        sortable: true,
        meta: { format: { type: 'boolean' } } as any,
      } as any,
    ];
    const getVal = (rowIndex: number, columnId: string) =>
      (boolRows[rowIndex] as any)?.[columnId];
    render(
      <GridForge
        rows={boolRows}
        columns={boolCols}
        getCellValue={getVal}
        onCellChange={() => {}}
        style={{ width: 400, height: 200 }}
      />
    );
    fireEvent.click(getHeader('Active'));
    const cells = screen.getAllByRole('gridcell');
    const ids = cells.filter((_, i) => i % 2 === 0).map((c) => c.textContent?.trim());
    // false (id 2) first, then trues (1, 3 — stable order), null (4) last.
    expect(ids.slice(0, 4)).toEqual(['2', '1', '3', '4']);
  });

  it('multi-sort interleaves correctly with header filter', () => {
    const fRows = [
      { id: 1, group: 'A', score: 30 },
      { id: 2, group: 'A', score: 10 },
      { id: 3, group: 'B', score: 50 },
      { id: 4, group: 'A', score: 20 },
      { id: 5, group: 'B', score: 40 },
    ];
    const fCols: GridColumn<any>[] = [
      { id: 'id', accessorKey: 'id', header: 'ID', size: 60 },
      {
        id: 'group',
        accessorKey: 'group',
        header: 'Group',
        size: 100,
        sortable: true,
        headerFilter: true,
      } as any,
      {
        id: 'score',
        accessorKey: 'score',
        header: 'Score',
        size: 100,
        sortable: true,
        meta: { format: { type: 'number' } } as any,
      } as any,
    ];
    const getVal = (rowIndex: number, columnId: string) =>
      (fRows[rowIndex] as any)?.[columnId];
    render(
      <GridForge
        rows={fRows}
        columns={fCols}
        getCellValue={getVal}
        onCellChange={() => {}}
        style={{ width: 400, height: 200 }}
      />
    );
    // Filter group=A.
    // `.gf-header-filter-input` + `'Filter…'` placeholder
    // retired; the inline floating-row text input commits on blur.
    const filterInput = document.querySelector(
      '.gf-floating-filter-cell input'
    ) as HTMLInputElement;
    expect(filterInput).not.toBeNull();
    fireEvent.change(filterInput, { target: { value: 'A' } });
    act(() => {
      fireEvent.blur(filterInput);
    });
    // Multi-sort: group asc, score desc.
    fireEvent.click(getHeader('Group'));
    fireEvent.click(getHeader('Score'), { shiftKey: true });
    fireEvent.click(getHeader('Score'), { shiftKey: true });
    // Filter applied first → only A rows; then sort by group asc (no-op, all A) and score desc.
    // Body cells only (the filter row's cells are gridcells too).
    const cells = screen.getAllByRole('gridcell').filter((c) => c.hasAttribute('data-row-index'));
    // 3 columns per row; id at idx 0
    const visibleIds = cells.filter((_, i) => i % 3 === 0).map((c) => c.textContent?.trim());
    expect(visibleIds).toEqual(['1', '4', '2']); // scores 30, 20, 10
  });

  it('priority badge renders correctly on pinned-column header (Path 4)', async () => {
    const pinnedCols: GridColumn<Row>[] = [
      { id: 'id', accessorKey: 'id', header: 'ID', size: 60 },
      {
        id: 'name',
        accessorKey: 'name',
        header: 'Name',
        size: 120,
        sortable: true,
        pinned: 'left',
      } as any,
      { id: 'value', accessorKey: 'value', header: 'Value', size: 80, sortable: true },
    ];
    const { container } = render(
      <div style={{ width: 400, height: 200, overflow: 'hidden' }}>
        <GridForge
          rows={rows}
          columns={pinnedCols}
          getCellValue={getCellValue}
          onCellChange={() => {}}
          config={{
            pinnedColumns: { left: ['name'] },
            virtualization: { enabled: false }, layout: { rowHeight: 32 },
          }}
          style={{ height: 180 }}
        />
      </div>
    );
    await act(async () => {
      await Promise.resolve();
    });
    // Click pinned-pane Name header.
    const nameTh = getHeaderCellByColumnId(container, 'name', '.gf-pane-left');
    fireEvent.click(nameTh);
    // Shift+click center-pane Value header.
    const valueHeader = getHeaderCellByColumnId(container, 'value', '.gf-pane-center');
    fireEvent.click(valueHeader, { shiftKey: true });

    expect(nameTh.querySelector('.gf-sort-priority')?.textContent?.trim()).toBe('1');
    expect(valueHeader.querySelector('.gf-sort-priority')?.textContent?.trim()).toBe('2');
  });

  it('DivHeaderRows shift+click parity', async () => {
    // Pinning forces the center pane to use DivHeaderRows; we click headers
    // there to confirm the same shift+click flow.
    const pinnedCols: GridColumn<Row>[] = [
      { id: 'id', accessorKey: 'id', header: 'ID', size: 60, pinned: 'left' } as any,
      { id: 'name', accessorKey: 'name', header: 'Name', size: 120, sortable: true },
      { id: 'value', accessorKey: 'value', header: 'Value', size: 80, sortable: true },
    ];
    const onSortChanged = vi.fn();
    const { container } = render(
      <div style={{ width: 400, height: 200, overflow: 'hidden' }}>
        <GridForge
          rows={rows}
          columns={pinnedCols}
          getCellValue={getCellValue}
          onCellChange={() => {}}
          onSortChanged={onSortChanged}
          config={{
            pinnedColumns: { left: ['id'] },
            virtualization: { enabled: false }, layout: { rowHeight: 32 },
          }}
          style={{ height: 180 }}
        />
      </div>
    );
    await act(async () => {
      await Promise.resolve();
    });
    const nameTh = getHeaderCellByColumnId(container, 'name', '.gf-pane-center');
    const valueTh = getHeaderCellByColumnId(container, 'value', '.gf-pane-center');
    // Confirm we are exercising the div-rendered path: center pane has no <table>
    // around the header.
    const centerHeader = container.querySelector('.gf-pane-center .gf-pane-header') as HTMLElement;
    expect(centerHeader.querySelector('table')).toBeNull();

    fireEvent.click(nameTh);
    fireEvent.click(valueTh, { shiftKey: true });
    expect(onSortChanged).toHaveBeenLastCalledWith(
      [
        { columnId: 'name', direction: 'asc' },
        { columnId: 'value', direction: 'asc' },
      ],
      [{ columnId: 'name', direction: 'asc' }]
    );
  });

  it('setSortModel with null or undefined is a runtime no-op', () => {
    const ref = React.createRef<GridRef>();
    const onSortChanged = vi.fn();
    render(
      <GridForge
        ref={ref}
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        onSortChanged={onSortChanged}
        style={{ width: 400, height: 200 }}
      />
    );
    act(() => {
      ref.current!.setSortModel([{ columnId: 'name', direction: 'asc' }]);
    });
    onSortChanged.mockClear();
    expect(() =>
      act(() => {
        ref.current!.setSortModel(null as any);
      })
    ).not.toThrow();
    expect(() =>
      act(() => {
        ref.current!.setSortModel(undefined as any);
      })
    ).not.toThrow();
    expect(ref.current!.getSortModel()).toEqual([
      { columnId: 'name', direction: 'asc' },
    ]);
    expect(onSortChanged).not.toHaveBeenCalled();
  });

  it('setSortModel filters entries with invalid direction', () => {
    const ref = React.createRef<GridRef>();
    render(
      <GridForge
        ref={ref}
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        style={{ width: 400, height: 200 }}
      />
    );
    act(() => {
      ref.current!.setSortModel([
        { columnId: 'name', direction: 'sideways' as any },
        { columnId: 'value', direction: 'asc' },
      ] as SortModelEntry[]);
    });
    expect(ref.current!.getSortModel()).toEqual([
      { columnId: 'value', direction: 'asc' },
    ]);
  });

  it('aria-sort attribute set per-header in a multi-sort model', () => {
    const ref = React.createRef<GridRef>();
    const { container } = render(
      <GridForge
        ref={ref}
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        style={{ width: 400, height: 200 }}
      />
    );
    act(() => {
      ref.current!.setSortModel([
        { columnId: 'name', direction: 'asc' },
        { columnId: 'value', direction: 'desc' },
      ]);
    });
    const nameTh = getHeaderCellByColumnId(container, 'name');
    const valueTh = getHeaderCellByColumnId(container, 'value');
    const idTh = getHeaderCellByColumnId(container, 'id');
    expect(nameTh.getAttribute('aria-sort')).toBe('ascending');
    expect(valueTh.getAttribute('aria-sort')).toBe('descending');
    expect(idTh.hasAttribute('aria-sort')).toBe(false);
  });

  it('SR announces sortApplied on the most recent gesture column under shift+click append', () => {
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={{ contextMenu: { enabled: false } }}
        style={{ width: 400, height: 200 }}
      />
    );
    fireEvent.click(getHeader('Name'));
    fireEvent.click(getHeader('Value'), { shiftKey: true });
    expect(getPolitePart(container)?.textContent).toBe('Sorted by Value ascending');
  });
});
